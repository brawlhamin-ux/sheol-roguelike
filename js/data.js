'use strict';
/* =========================================================
   SHEOL // 심연 기록 — 게임 데이터
   외부 의존성 없음. 모든 수치는 여기서 조정한다.
   ========================================================= */

const CONFIG = {
  MAP_W: 46,
  MAP_H: 32,
  MAX_FLOOR: 6,
  FOV_BASE: 8,
  PLAYER_NAME: '월광',
};

const FLOORS = [
  { name: 'B1F · 봉쇄 수용실', sub: '기록 개시 — 관측팀 생존 확인', tint: '#b0343c' },
  { name: 'B2F · 기록 복도', sub: '봉인된 관측 기록이 복도를 따라 흐른다', tint: '#b4612f' },
  { name: 'B3F · 관측실', sub: '관측의 순간, 그리고 퇴역군인', tint: '#c9a04a', boss: 'veteran_boss' },
  { name: 'B4F · 폐기 구역', sub: '폐기된 것들이 출구를 찾아 헤맨다', tint: '#4e8a94' },
  { name: 'B5F · 다아트 심부', sub: '세피라의 심장이 뛰는 소리', tint: '#7a5aa8' },
  { name: 'B6F · 관측팀 중심', sub: '쉐올 — 환상, 범접할 수 없는 무언가', tint: '#d8d4e0', boss: 'embrace' },
];

/* ---------- 스킬 ---------- */
const SKILLS = {
  dash: {
    name: '차원 도약', short: '도약', key: 'Q', cd: 4, sp: 1, icon: '»',
    desc: '전방 3칸을 도약한다. 지나친 적을 베고, 다음 적 턴 동안 회피한다.',
  },
  cleave: {
    name: '범위 참격', short: '참격', key: 'E', cd: 4, sp: 2, icon: '✶',
    desc: '인접 8칸의 모든 적을 140% 피해로 벤다.',
  },
  guard: {
    name: '방어 태세', short: '방어', key: 'R', cd: 3, sp: 1, icon: '◈',
    desc: '다음 적 턴 피해 70% 감소. 생명력 4% 회복.',
  },
  heal: {
    name: '관측자 회복', short: '회복', key: 'F', cd: 7, sp: 3, icon: '✚',
    desc: '최대 생명력의 30%를 회복한다.',
  },
};
const SKILL_ORDER = ['dash', 'cleave', 'guard', 'heal'];

/* ---------- 소비 아이템 ---------- */
const ITEMS = {
  red_tonic: { name: '붉은 물약', icon: '🜂', desc: '생명력 30% 회복', price: 26, use: 'heal30' },
  silver_tonic: { name: '은빛 물약', icon: '🜄', desc: '생명력 55% 회복', price: 46, use: 'heal55' },
  bomb: { name: '관측 폭약', icon: '◉', desc: '주변 3x3에 14 피해', price: 38, use: 'bomb' },
  ward: { name: '결계 부적', icon: '⌘', desc: '3턴간 받는 피해 45% 감소', price: 34, use: 'ward' },
  rewinder: { name: '되감기 회중시계', icon: '⏱', desc: '생명력 45% 회복, 상태이상 정화', price: 62, use: 'rewinder' },
  sp_ampoule: { name: '이성 앰풀', icon: '✧', desc: '이성 4 회복', price: 30, use: 'sp' },
};

/* ---------- 유물 (3지선다 카드) ---------- */
const RELICS = [
  { id: 'red_oath', name: '붉은 서약', grade: '일반', desc: '공격력 +3', mods: { atk: 3 } },
  { id: 'silver_armor', name: '은빛 갑주', grade: '일반', desc: '방어력 +2, 최대 생명력 +12', mods: { def: 2, maxHp: 12 } },
  { id: 'twin_edge', name: '쌍날의 각인', grade: '정예', desc: '기본 공격 시 인접한 다른 적 1명에게 50% 피해', tags: ['splash'] },
  { id: 'vampire_fang', name: '흡혈의 이빨', grade: '일반', desc: '적 처치 시 생명력 3 회복', tags: ['lifesteal'] },
  { id: 'overclock', name: '과충전 회로', grade: '정예', desc: '모든 스킬 쿨다운 -1', mods: { cdr: 1 } },
  { id: 'keen_sense', name: '예리한 감각', grade: '일반', desc: '치명타 확률 +20%', mods: { crit: 0.2 } },
  { id: 'gambler_dice', name: '도박꾼의 주사위', grade: '정예', desc: '15% 확률로 피해 2배', tags: ['dice'] },
  { id: 'resonance', name: '잔향', grade: '일반', desc: '제자리에서 대기한 뒤 첫 공격 피해 +60%', tags: ['echo'] },
  { id: 'berserk', name: '폭주', grade: '정예', desc: '생명력 35% 이하일 때 공격력 +60%', tags: ['berserk'] },
  { id: 'guardian_sigil', name: '수호의 인장', grade: '정예', desc: '방어 중 피격 시 공격력 60%로 반격', tags: ['counter'] },
  { id: 'hunter_eye', name: '사냥꾼의 눈', grade: '일반', desc: '3칸 이상 떨어진 적에게 피해 +30%', tags: ['ranged_bonus'] },
  { id: 'flame_heart', name: '불꽃 심장', grade: '정예', desc: '공격 시 30% 확률로 3턴 화상 부여', tags: ['burn'] },
  { id: 'shadow_step', name: '그림자 걸음', grade: '일반', desc: '차원 도약 쿨다운 -2, 도약 후 1턴 회피', mods: { dashCdr: 2 }, tags: ['dash_stealth'] },
  { id: 'grail', name: '성배', grade: '일반', desc: '모든 회복량 +50%', mods: { healMult: 0.5 } },
  { id: 'greed_hand', name: '탐욕의 손', grade: '일반', desc: '골드 획득 +50%, 상점 가격 -20%', mods: { goldMult: 0.5, shopMult: -0.2 } },
  { id: 'wide_vision', name: '넓은 시야', grade: '일반', desc: '시야 +2', mods: { fov: 2 } },
  { id: 'regen_rune', name: '재생의 룬', grade: '일반', desc: '매 5턴마다 생명력 3 회복', tags: ['regen'] },
  { id: 'reflex', name: '반사 신경', grade: '정예', desc: '피격 시 25% 확률로 피해의 60% 반사', tags: ['thorns'] },
  { id: 'chain_blast', name: '연쇄 폭발', grade: '정예', desc: '적 처치 시 40% 확률로 주변 3x3에 7 피해', tags: ['chain'] },
  { id: 'embrace_set', name: '【영원한 포옹】', grade: '특수', desc: '모든 능력치 상승: 공격력 +3, 방어력 +1, 최대 생명력 +10', mods: { atk: 3, def: 1, maxHp: 10 } },
  { id: 'rewind_watch', name: '【되감기의 대가】', grade: '특수', desc: '사망 시 1회, 생명력 50%로 되감는다', tags: ['revive'] },
  { id: 'formless_set', name: '【무형】', grade: '특수', desc: '받는 모든 피해 15% 감소', mods: { dmgReduce: 0.15 } },
  { id: 'ash_gap', name: '【잿빛 틈새】', grade: '특수', desc: '공격할 때마다 고정 피해 3 추가', tags: ['flat_dmg'] },
  { id: 'abyss_gaze', name: '【심연의 직시】', grade: '특수', desc: '치명타 피해 +60%', mods: { critDmg: 0.6 } },
  { id: 'obsidian_shard', name: '흑요석 파편', grade: '일반', desc: '방어력 +1, 이성 최대치 +2', mods: { def: 1, maxSp: 2 } },
];

/* ---------- 적 ---------- */
const ENEMIES = {
  apostle: {
    name: '어린 사도', code: 'O-04-77', hp: 10, atk: 3, def: 0, exp: 5, gold: [1, 3],
    ai: 'melee', r: 0.32, color: '#d6cdb8', quote: '“우에에”',
    tip: 'ZAYIN. 작고 약하지만, 백야가 뜨면 달라진다.',
  },
  dog: {
    name: '깃털 달린 하얀 개', code: 'O-02-??', hp: 15, atk: 4, def: 0, exp: 7, gold: [2, 5],
    ai: 'fast', r: 0.36, color: '#efece4', quote: '“미안해. 내가 너무 가벼웠던 걸까.”',
    tip: 'WAW. 가볍고 빠르다. 한 턴에 두 번 움직인다.',
  },
  bird: {
    name: '대지에 묶인 검은 새', code: 'O-03-??', hp: 34, atk: 8, def: 3, exp: 15, gold: [6, 10],
    ai: 'tank', r: 0.44, color: '#2a2730', quote: '“너무 둔한 나머지 모든 것을 보지 못했다.”',
    tip: 'WAW. 느리지만 단단하다. 발톱이 바닥을 긁으면 지진이 온다.',
  },
  exit: {
    name: '거짓된 비상구', code: 'O-08-??', hp: 22, atk: 6, def: 1, exp: 9, gold: [3, 6],
    ai: 'lure', r: 0.42, color: '#3f7f4a', quote: '“출구”',
    tip: 'WAW. 움직이지 않는다. 문틈으로 새어 나오는 것을 믿지 마라.',
  },
  camera: {
    name: '관측의 순간', code: 'O-09-88', hp: 18, atk: 7, def: 0, exp: 10, gold: [4, 7],
    ai: 'sniper', r: 0.4, color: '#c9a04a', quote: '“관측의 순간”',
    tip: 'HE. 시야가 닿으면 조준한다. 붉게 물든 칸에서 벗어나라.',
  },
  veteran: {
    name: '퇴역군인', code: 'O-12-??', hp: 26, atk: 7, def: 1, exp: 12, gold: [5, 9],
    ai: 'gunner', r: 0.4, color: '#8a8f7a', quote: '“허허허. 옛날 이야기 해줄까?”',
    tip: 'WAW. 이야기를 들려준 뒤 모니터 너머로 발포한다.',
  },
  mirror: {
    name: '흑요석 거울', code: 'O-01-??', hp: 20, atk: 7, def: 1, exp: 11, gold: [4, 8],
    ai: 'charger', r: 0.4, color: '#5b5566', quote: '“나 자신을 돌아보자 심연을 마주했다.”',
    tip: 'WAW. 너의 그림자를 복제해 곧장 돌진한다.',
  },
  formless: {
    name: '무형', code: 'O-16-00', hp: 40, atk: 9, def: 2, exp: 20, gold: [8, 14],
    ai: 'shifter', r: 0.44, color: '#b9c2cf', elite: true, quote: '“나는 그 무엇도 되며 그 무엇도 아니다”',
    tip: 'ALEPH. 형태를 바꿀 때마다 약점도 바뀐다.',
  },
  advent: {
    name: '나님 강림', code: 'O-11-??', hp: 18, atk: 0, def: 0, exp: 11, gold: [4, 8],
    ai: 'bomber', r: 0.36, color: '#d8b45a', quote: '“나님 강림”',
    tip: 'WAW. 다가와서 터진다. 터지기 전에 베어라.',
  },
  believer: {
    name: '신도', code: 'O-13-??', hp: 52, atk: 10, def: 2, exp: 26, gold: [10, 16],
    ai: 'summoner', r: 0.48, color: '#6b6a7a', elite: true, quote: '“거짓된 신이 나타나자 신은 분노하였다.”',
    tip: 'ALEPH. 로브 속의 손이 사도를 불러낸다.',
  },
  veteran_boss: {
    name: '퇴역군인 · 격리 위반', code: 'O-12-Ω', hp: 190, atk: 10, def: 3, exp: 90, gold: [40, 55],
    ai: 'boss_veteran', r: 0.66, color: '#9aa07f', boss: true, quote: '“허허허. 옛날 이야기 해줄까?”',
    tip: '관측실의 봉인이 풀렸다. 총성이 네 이름을 부른다.',
  },
  heart_core: {
    name: '하얀 깃털의 심장', code: '부위 1', hp: 70, atk: 0, def: 1, exp: 15, gold: [0, 0],
    ai: 'core', r: 0.3, color: '#f2eee6', core: true, tip: '파괴하면 비통의 합창이 봉인된다.',
  },
  claw_core: {
    name: '검은 발톱의 족쇄', code: '부위 2', hp: 70, atk: 0, def: 1, exp: 15, gold: [0, 0],
    ai: 'core', r: 0.3, color: '#3a3446', core: true, tip: '파괴하면 대지 분쇄가 봉인된다.',
  },
  embrace: {
    name: '흑백의 포옹', code: 'O-02-03-F', hp: 340, atk: 13, def: 4, exp: 200, gold: [80, 120],
    ai: 'boss_embrace', r: 0.85, color: '#8e8794', boss: true, quote: '“이제는 영원히, 너를 놓지 않을 테니.”',
    tip: 'ALEPH. 두 부위를 먼저 끊어내야 살이 드러난다.',
  },
};

/* 층별 출현 풀 */
const SPAWN_POOL = [
  [['apostle', 5], ['dog', 3]],
  [['apostle', 4], ['dog', 4], ['exit', 2], ['camera', 2]],
  [['dog', 3], ['camera', 3], ['veteran', 2], ['mirror', 2], ['apostle', 2]],
  [['exit', 3], ['camera', 3], ['mirror', 3], ['advent', 2], ['bird', 2]],
  [['mirror', 3], ['advent', 2], ['bird', 3], ['believer', 2], ['formless', 1]],
  [['believer', 3], ['bird', 3], ['advent', 2], ['formless', 2]],
];

/* ---------- 바닥에 떨어진 것들 ---------- */
const PICKUP_ITEMS = ['red_tonic', 'bomb', 'ward', 'silver_tonic', 'sp_ampoule'];

/* ---------- 상점 ---------- */
const SHOP_STOCK = [
  { kind: 'item', id: 'red_tonic', price: 30 },
  { kind: 'item', id: 'silver_tonic', price: 52 },
  { kind: 'item', id: 'sp_ampoule', price: 34 },
  { kind: 'item', id: 'bomb', price: 40 },
  { kind: 'item', id: 'ward', price: 38 },
  { kind: 'item', id: 'rewinder', price: 66 },
  { kind: 'maxhp', price: 55 },
  { kind: 'relic', price: 85 },
];

/* ---------- 문구 ---------- */
const TEXT = {
  title: 'SHEOL',
  subtitle: '심연 기록',
  intro: [
    '관측팀의 기록이 끊겼다.',
    'B1F부터 B6F까지, 봉인이 하나씩 풀리고 있다.',
    '너는 마지막 남은 5등급 에이스 — 월광.',
    '기록을 남겨라. 살아서, 혹은 기록으로.',
  ],
  death: [
    '기록이 여기서 멈췄다.',
    '관측팀은 너를 기억하지 못한다.',
    '그래도 기록은 남는다.',
  ],
};
