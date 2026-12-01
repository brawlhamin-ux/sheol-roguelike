'use strict';
/* =========================================================
   UI — HUD · 로그 · 모달 · 터치 패드
   ========================================================= */

const UI = (() => {
  const $ = (s) => document.querySelector(s);
  let h = {};
  let els = {};
  let overlayOpen = false;
  let closable = false;
  let logs = [];
  let lastSkills = '';
  let lastItems = '';

  function init(handlers) {
    h = handlers || {};
    els = {
      app: $('#app'),
      hpFill: $('#hp-fill'), hpText: $('#hp-text'),
      spFill: $('#sp-fill'), spText: $('#sp-text'),
      expFill: $('#exp-fill'),
      lvl: $('#lvl'), gold: $('#gold'), kills: $('#kills'),
      floorName: $('#floor-name'), floorSub: $('#floor-sub'),
      skills: $('#skills'), inventory: $('#inventory'),
      log: $('#log'), bossHint: $('#boss-hint'),
      bossBar: $('#boss-bar'), bossName: $('#boss-name'), bossFill: $('#boss-fill'),
      overlay: $('#overlay'), overlayCard: $('#overlay-card'),
      btnMute: $('#btn-mute'), btnHelp: $('#btn-help'),
      dpad: $('#dpad'), btnAttack: $('#btn-attack'), btnWait: $('#btn-wait'),
      stage: $('#stage'),
    };
    buildSkillButtons();
    bindControls();
    window.addEventListener('keydown', onModalKey);
  }

  /* ---------- 스킬 / 인벤토리 ---------- */
  function buildSkillButtons() {
    els.skills.innerHTML = SKILL_ORDER.map((id) => {
      const s = SKILLS[id];
      return `<button class="skill" data-skill="${id}" aria-label="${s.name}">
        <span class="sk-icon">${s.icon}</span>
        <span class="sk-name">${s.short || s.name}</span>
        <span class="sk-key">${s.key}</span>
        <span class="sk-cost">${s.sp}</span>
        <span class="sk-cool"></span>
      </button>`;
    }).join('');
    els.skills.addEventListener('click', (e) => {
      const b = e.target.closest('[data-skill]');
      if (b && h.skill) h.skill(b.dataset.skill);
    });
  }

  function renderInventory(items) {
    const key = JSON.stringify(items);
    if (key === lastItems) return;
    lastItems = key;
    let html = '';
    for (let i = 0; i < 4; i++) {
      const it = items[i];
      if (it) {
        const def = ITEMS[it.id];
        html += `<button class="slot filled" data-slot="${i}" title="${def.name} — ${def.desc}">
          <span class="slot-icon">${def.icon}</span>
          <span class="slot-count">${it.count}</span>
          <span class="slot-key">${i + 1}</span>
        </button>`;
      } else {
        html += `<button class="slot" data-slot="${i}" disabled><span class="slot-icon">·</span></button>`;
      }
    }
    els.inventory.innerHTML = html;
  }

  /* ---------- HUD ---------- */
  function updateHUD(G) {
    if (!G || !G.player) return;
    const p = G.player;
    const hpPct = Math.max(0, p.hp / p.maxHp) * 100;
    els.hpFill.style.width = hpPct + '%';
    els.hpFill.classList.toggle('low', hpPct < 30);
    els.hpText.textContent = `${Math.max(0, Math.ceil(p.hp))} / ${p.maxHp}`;
    const spPct = Math.max(0, p.sp / p.maxSp) * 100;
    els.spFill.style.width = spPct + '%';
    els.spText.textContent = `${p.sp} / ${p.maxSp}`;
    els.lvl.textContent = p.lvl;
    els.gold.textContent = p.gold;
    els.kills.textContent = G.stats.kills;
    els.floorName.textContent = FLOORS[G.floor - 1].name;
    if (els.floorSub) els.floorSub.textContent = FLOORS[G.floor - 1].sub;
    const need = p.expNext;
    els.expFill.style.width = Math.min(100, (p.exp / need) * 100) + '%';

    // 스킬 쿨다운
    for (const id of SKILL_ORDER) {
      const btn = els.skills.querySelector(`[data-skill="${id}"]`);
      if (!btn) continue;
      const st = p.skills[id];
      const s = SKILLS[id];
      btn.classList.toggle('cooling', st.cd > 0);
      btn.classList.toggle('no-sp', p.sp < s.sp);
      btn.querySelector('.sk-cool').textContent = st.cd > 0 ? st.cd : '';
    }
    renderInventory(p.items);

    if (G.isBossFloor && G.bossAlive) {
      const boss = G.enemies.find((e) => e.boss && e.hp > 0);
      if (boss) {
        els.bossName.textContent = boss.name;
        els.bossFill.style.width = Math.max(0, (boss.hp / boss.maxHp) * 100) + '%';
        els.bossBar.classList.add('show');
      } else {
        els.bossBar.classList.remove('show');
      }
    } else {
      els.bossBar.classList.remove('show');
    }
  }

  /* ---------- 로그 ---------- */
  function log(msg, kind) {
    const node = document.createElement('div');
    node.className = 'log-line ' + (kind || '');
    node.textContent = msg;
    els.log.appendChild(node);
    logs.push(node);
    while (logs.length > 4) {
      const old = logs.shift();
      if (old.parentNode) old.parentNode.removeChild(old);
    }
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => { if (node.parentNode) node.parentNode.removeChild(node); }, 700);
    }, 6000);
  }

  function clearLog() {
    els.log.innerHTML = '';
    logs = [];
  }

  /* ---------- 모달 공통 ---------- */
  function open(html, opts) {
    opts = opts || {};
    overlayOpen = true;
    closable = !!opts.closable;
    els.overlay.classList.remove('hidden');
    els.overlayCard.className = 'card-shell ' + (opts.cls || '');
    els.overlayCard.innerHTML = html;
    els.overlayCard.scrollTop = 0;
    const focusTarget = els.overlayCard.querySelector('[data-action="start"],[data-choice="0"],button');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function close() {
    overlayOpen = false;
    closable = false;
    els.overlay.classList.add('hidden');
    els.overlayCard.innerHTML = '';
  }

  function isOpen() { return overlayOpen; }
  function isClosable() { return closable; }

  function onModalKey(e) {
    if (!overlayOpen) return;
    if (e.key === 'Escape' && closable) { e.preventDefault(); close(); return; }
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= 9) {
      const btn = els.overlayCard.querySelector(`[data-choice="${n - 1}"]`);
      if (btn) { e.preventDefault(); btn.click(); }
    }
  }

  function bindControls() {
    els.overlayCard.addEventListener('click', (ev) => {
      const el = ev.target.closest('[data-action],[data-choice],[data-buy],[data-altar]');
      if (!el) return;
      if (el.dataset.action) {
        const a = el.dataset.action;
        if (a === 'start' && h.start) h.start();
        else if (a === 'restart' && h.restart) h.restart();
        else if (a === 'close') close();
        else if (a === 'leave' && h.leaveShop) h.leaveShop();
        else if (a === 'help' && h.help) h.help();
        else if (a === 'mute' && h.mute) h.mute();
      } else if (el.dataset.choice !== undefined && h.chooseRelic) {
        h.chooseRelic(parseInt(el.dataset.choice, 10));
      } else if (el.dataset.buy !== undefined && h.buy) {
        h.buy(parseInt(el.dataset.buy, 10));
      } else if (el.dataset.altar !== undefined && h.altar) {
        h.altar(parseInt(el.dataset.altar, 10));
      }
    });

    els.btnHelp.addEventListener('click', () => h.help && h.help());
    els.btnMute.addEventListener('click', () => h.mute && h.mute());
    els.btnAttack.addEventListener('click', () => h.attack && h.attack());
    if (els.btnWait) els.btnWait.addEventListener('click', () => h.wait && h.wait());

    // 터치 방향 패드 (꾹 누르면 게임 루프가 반복 처리)
    for (const b of els.dpad.querySelectorAll('[data-dir]')) {
      const dir = b.dataset.dir;
      const start = (ev) => {
        ev.preventDefault();
        b.classList.add('down');
        if (dir === 'wait') { if (h.wait) h.wait(); return; }
        if (h.moveStart) h.moveStart(dir);
      };
      const end = (ev) => {
        if (ev) ev.preventDefault();
        b.classList.remove('down');
        if (dir !== 'wait' && h.moveStop) h.moveStop();
      };
      b.addEventListener('pointerdown', start);
      b.addEventListener('pointerup', end);
      b.addEventListener('pointercancel', end);
      b.addEventListener('pointerleave', end);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    els.inventory.addEventListener('click', (e) => {
      const b = e.target.closest('[data-slot]');
      if (b && h.item) h.item(parseInt(b.dataset.slot, 10));
    });
  }

  /* ---------- 타이틀 ---------- */
  function showTitle(best) {
    const bestLine = best
      ? `<div class="best">최고 기록 · <b>${best.floor}F</b> · ${best.kills} 처치 · LV.${best.lvl}</div>`
      : '<div class="best">최고 기록 · 아직 없음</div>';
    open(`
      <div class="title-screen">
        <div class="title-kicker">OBSERVATION TEAM RECORD</div>
        <h1 class="title-mark">SHEOL</h1>
        <div class="title-sub">심연 기록</div>
        <p class="title-desc">
          관측팀의 기록이 끊겼다.<br>
          B1F부터 B6F까지, 봉인이 하나씩 풀리고 있다.<br>
          마지막 남은 5등급 에이스 — <b>월광</b>.
        </p>
        <button class="btn primary big" data-action="start">던전 입장</button>
        ${bestLine}
        <div class="title-keys">
          <span><b>WASD</b> 이동</span><span><b>Space</b> 공격</span>
          <span><b>Q E R F</b> 스킬</span><span><b>1~4</b> 아이템</span><span><b>M</b> 음소거</span>
        </div>
        <div class="title-foot">터치 조작 지원 · 노션 임베드 최적화</div>
      </div>
    `, { cls: 'title-shell' });
  }

  /* ---------- 레벨업 / 유물 ---------- */
  function showRelicChoice(choices, lvl, reason) {
    const cards = choices.map((r, i) => `
      <button class="relic-card grade-${gradeClass(r.grade)}" data-choice="${i}">
        <span class="grade">${r.grade}</span>
        <span class="relic-name">${r.name}</span>
        <span class="relic-desc">${r.desc}</span>
        <span class="pick">선택 <b>${i + 1}</b></span>
      </button>`).join('');
    open(`
      <div class="modal-head">
        <span class="kicker">관측 기록 갱신</span>
        <h2>${reason || '유물을 선택하라'}</h2>
        <p class="sub">LV.${lvl} — 하나만 가져갈 수 있다.</p>
      </div>
      <div class="cards">${cards}</div>
    `, { cls: 'relic-shell' });
  }

  function gradeClass(g) {
    if (g === '특수') return 'special';
    if (g === '정예') return 'elite';
    return 'normal';
  }

  /* ---------- 상점 ---------- */
  function showShop(offers, G) {
    const rows = offers.map((o, i) => {
      const affordable = G.player.gold >= o.price;
      const sold = o.sold;
      let name, desc, icon;
      if (o.kind === 'item') {
        const def = ITEMS[o.id];
        name = def.name; desc = def.desc; icon = def.icon;
      } else if (o.kind === 'maxhp') {
        name = '관측자 수술'; desc = '최대 생명력 +12, 즉시 회복'; icon = '✚';
      } else {
        name = o.relic.name; desc = o.relic.desc; icon = '◈';
      }
      return `<div class="shop-row ${sold ? 'sold' : ''}">
        <span class="shop-icon">${icon}</span>
        <span class="shop-info"><b>${name}</b><i>${desc}</i></span>
        <button class="btn small ${affordable ? '' : 'dim'}" data-buy="${i}" ${sold || !affordable ? 'disabled' : ''}>
          ${sold ? '판매됨' : `${o.price} ◆`}
        </button>
      </div>`;
    }).join('');
    open(`
      <div class="modal-head">
        <span class="kicker">봉인된 물자</span>
        <h2>상점</h2>
        <p class="sub">소지금 <b>${G.player.gold}</b> ◆</p>
      </div>
      <div class="shop-list">${rows}</div>
      <button class="btn ghost wide" data-action="leave">떠난다</button>
    `, { cls: 'shop-shell', closable: true });
  }

  /* ---------- 제단 ---------- */
  function showAltar() {
    open(`
      <div class="modal-head">
        <span class="kicker">관측 기록 · 제단</span>
        <h2>붉은 제단</h2>
        <p class="sub">무언가가 대가를 요구한다.</p>
      </div>
      <div class="altar-list">
        <button class="altar-row" data-altar="0">
          <span class="altar-icon">◈</span>
          <span><b>피의 계약</b><i>최대 생명력의 30%를 바친다 — 유물 1개</i></span>
        </button>
        <button class="altar-row" data-altar="1">
          <span class="altar-icon">✧</span>
          <span><b>이성의 대가</b><i>이성을 모두 바친다 — 골드 50</i></span>
        </button>
        <button class="altar-row" data-altar="2">
          <span class="altar-icon">·</span>
          <span><b>떠난다</b><i>아무것도 바치지 않는다</i></span>
        </button>
      </div>
    `, { cls: 'altar-shell', closable: true });
  }

  /* ---------- 사망 / 승리 ---------- */
  function summaryRows(s) {
    return `<div class="summary-grid">
      <div><span>도달</span><b>${s.floor}F · ${s.floorName.replace(/^B\dF · /, '')}</b></div>
      <div><span>처치</span><b>${s.kills}</b></div>
      <div><span>턴</span><b>${s.turns}</b></div>
      <div><span>레벨</span><b>LV.${s.lvl}</b></div>
      <div><span>골드</span><b>${s.gold}</b></div>
      <div><span>유물</span><b>${s.relics.length}</b></div>
    </div>`;
  }

  function showDeath(s, best) {
    const relics = s.relics.length
      ? s.relics.map((r) => `<span class="chip">${r}</span>`).join('')
      : '<span class="chip dim">없음</span>';
    open(`
      <div class="end-screen death">
        <span class="kicker">RECORD TERMINATED</span>
        <h2>기록이 여기서 멈췄다</h2>
        <p class="sub">${s.cause || '심연'} — 관측팀은 너를 기억하지 못한다.</p>
        ${summaryRows(s)}
        <div class="build"><span class="build-label">최종 빌드</span><div class="chips">${relics}</div></div>
        ${best ? `<div class="best-line">최고 기록 · ${best.floor}F · ${best.kills} 처치</div>` : ''}
        <button class="btn primary big" data-action="restart">다시 도전</button>
      </div>
    `, { cls: 'end-shell' });
  }

  function showVictory(s) {
    const relics = s.relics.map((r) => `<span class="chip">${r}</span>`).join('');
    open(`
      <div class="end-screen victory">
        <span class="kicker">RECORD COMPLETE</span>
        <h2>쉐올의 기록이 닫혔다</h2>
        <p class="sub">B6F · 관측팀 중심 — 흑백의 포옹이 풀려났다.</p>
        ${summaryRows(s)}
        <div class="build"><span class="build-label">최종 빌드</span><div class="chips">${relics || '<span class="chip dim">없음</span>'}</div></div>
        <button class="btn primary big" data-action="restart">다시 도전</button>
      </div>
    `, { cls: 'end-shell victory-shell' });
  }

  /* ---------- 도움말 ---------- */
  function showHelp() {
    open(`
      <div class="modal-head">
        <span class="kicker">조작 · 규칙</span>
        <h2>관측팀 지침</h2>
      </div>
      <div class="help-grid">
        <div><b>이동</b><span>WASD / 방향키 / 화면 패드</span></div>
        <div><b>공격</b><span>Space · 적에게 걸어가기 · 공격 버튼</span></div>
        <div><b>스킬</b><span>Q 도약 · E 참격 · R 방어 · F 회복</span></div>
        <div><b>아이템</b><span>1~4 · 하단 슬롯</span></div>
        <div><b>이동 클릭</b><span>바닥을 누르면 자동으로 걸어간다</span></div>
        <div><b>계단</b><span>보스 층은 보스를 잡아야 열린다</span></div>
        <div><b>유물</b><span>레벨업·보스 격파 시 3지선다</span></div>
        <div><b>음소거</b><span>M</span></div>
      </div>
      <p class="help-note">적이 붉게 물든 칸은 다음 턴 공격이 떨어진다. 미리 피하라.<br>적을 쓰러뜨리면 이성과 골드를 얻고, 층이 깊어질수록 강해진다.</p>
      <button class="btn wide" data-action="close">닫기</button>
    `, { cls: 'help-shell', closable: true });
  }

  /* ---------- 층 안내 토스트 ---------- */
  let toastTimer = null;
  function showFloorToast(name, sub) {
    const box = $('#floor-toast');
    if (!box) return;
    box.querySelector('.ft-name').textContent = name;
    box.querySelector('.ft-sub').textContent = sub || '';
    box.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove('show'), 2400);
  }

  return {
    init, updateHUD, log, clearLog,
    showTitle, showRelicChoice, showShop, showAltar, showDeath, showVictory, showHelp,
    showFloorToast,
    close, isOpen, isClosable,
  };
})();
