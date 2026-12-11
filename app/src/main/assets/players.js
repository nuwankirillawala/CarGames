// Players on the game menu (index.html): name + secret player code, play log, and the leaderboards.
// - First visit: asks the player's name and a secret code (4 digits suggested, or their own 4-12 letters/numbers).
//   The online sheet (sheet.js, tools/player-log.gs) checks the code is free. Typing the code on another phone
//   brings the player's name and points back.
// - Every game started is kept on this phone (Play history) and sent to the sheet.
// - Leaderboard: overall points (online races only), recent online sessions, fastest times per track.
(() => {
  const KEY_NAME = 'cargames-name', KEY_CODE = 'cargames-code', KEY_PLAYS = 'cargames-plays', KEY_PENDING = 'cargames-pending', KEY_LATER = 'cargames-code-later';
  const S = window.SHEET;
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const list = k => { try { return JSON.parse(read(k) || '[]'); } catch (e) { return []; } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const device = () => location.protocol === 'file:' ? 'Android app' : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android web' : 'Web';
  const name = () => (read(KEY_NAME) || '').trim();
  const code = () => read(KEY_CODE) || '';
  const cleanName = v => String(v || '').trim().replace(/\s+/g, ' ').slice(0, 14);
  const fourDigits = () => String(Math.floor(Math.random() * 10000)).padStart(4, '0');

  // ---------- play log ----------
  let sending = false;
  function send() {
    const rows = list(KEY_PENDING);
    if (sending || !rows.length || navigator.onLine === false) return;
    const batch = rows.slice(0, 50), body = JSON.stringify({ op: 'plays', rows: batch });
    let ok = false;
    try { ok = navigator.sendBeacon && navigator.sendBeacon(S.url(), new Blob([body], { type: 'text/plain' })); } catch (e) {}
    if (ok) { store(KEY_PENDING, JSON.stringify(list(KEY_PENDING).slice(batch.length))); return; }
    sending = true;
    fetch(S.url(), { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body })
      .then(() => store(KEY_PENDING, JSON.stringify(list(KEY_PENDING).slice(batch.length)))).catch(() => {}).finally(() => { sending = false; });
  }
  function record(game) {
    const row = { name: name(), code: code(), game, at: new Date().toISOString(), device: device() };
    store(KEY_PLAYS, JSON.stringify([row, ...list(KEY_PLAYS)].slice(0, 300)));
    store(KEY_PENDING, JSON.stringify([...list(KEY_PENDING), row].slice(-500))); send();
  }

  const css = `
  #plBar{display:flex;align-items:center;gap:8px;margin:-10px 0 16px;font:600 14px system-ui,sans-serif;color:#cbd2dc;flex-wrap:wrap}
  #plBar .who{flex:1 1 120px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #plBar .who b{color:#ffcf33;font-family:"Russo One",sans-serif;font-weight:400;font-size:16px}
  #plBar button{border:0;border-radius:12px;padding:9px 11px;background:#1f2530;color:#fff;font:600 13px system-ui,sans-serif}
  #plBar button.lb{background:#ffcf33;color:#111}
  #plDlg{position:fixed;inset:0;background:rgba(5,7,10,.82);display:none;align-items:center;justify-content:center;padding:20px;z-index:50}
  #plDlg.on{display:flex}
  #plDlg .box{width:100%;max-width:400px;max-height:88vh;overflow:auto;background:#161b23;border-radius:22px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  #plDlg h2{font:400 24px "Russo One",sans-serif;margin-bottom:6px}
  #plDlg h3{font:400 15px "Russo One",sans-serif;margin:16px 0 6px;color:#ffcf33}
  #plDlg p{color:#9aa3af;font:500 13.5px/1.4 system-ui,sans-serif;margin-bottom:12px}
  #plDlg label{display:block;margin:12px 0 6px;font:600 12px system-ui,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:#9aa3af}
  #plDlg input{width:100%;border:2px solid #2c3442;background:#0e1116;color:#fff;border-radius:14px;padding:13px 14px;font:600 17px system-ui,sans-serif;outline:none}
  #plDlg input.code{font-family:"Russo One",sans-serif;letter-spacing:4px;text-transform:uppercase}
  #plDlg input:focus{border-color:#ffcf33}
  #plDlg .row{display:flex;gap:10px;margin-top:14px}
  #plDlg .row button{flex:1;border:0;border-radius:14px;padding:13px;font:400 15px "Russo One",sans-serif;background:#2a3240;color:#fff}
  #plDlg .row button.go{background:#ffcf33;color:#111}
  #plDlg .row button:disabled{opacity:.5}
  #plDlg .link{display:block;width:100%;margin-top:12px;border:0;background:none;color:#8fb8ff;font:600 13.5px system-ui,sans-serif;text-decoration:underline}
  #plDlg .msg{min-height:18px;margin-top:10px;color:#ff8a8a;font:600 13px system-ui,sans-serif}
  #plDlg .msg.ok{color:#7ee2a8}
  #plDlg .mycode{display:flex;align-items:center;gap:10px;background:#0e1116;border-radius:14px;padding:12px 14px}
  #plDlg .mycode b{flex:1;font:400 22px "Russo One",sans-serif;letter-spacing:4px;color:#ffcf33}
  #plDlg .mycode button{border:0;border-radius:10px;padding:7px 10px;background:#2a3240;color:#fff;font:600 12px system-ui,sans-serif}
  #plDlg table{width:100%;border-collapse:collapse;font:500 13px system-ui,sans-serif}
  #plDlg td{padding:7px 4px;border-bottom:1px solid #262d39;vertical-align:top}
  #plDlg td:first-child{color:#ffcf33;font-weight:700}
  #plDlg td.t,#plDlg td.n{color:#9aa3af;white-space:nowrap;text-align:right}
  #plDlg td.n b{color:#fff}
  #plDlg .tabs{display:flex;gap:6px;margin:6px 0 10px}
  #plDlg .tabs button{flex:1;border:0;border-radius:12px;padding:9px 4px;background:#222936;color:#cbd2dc;font:600 13px system-ui,sans-serif}
  #plDlg .tabs button.on{background:#ffcf33;color:#111}
  #plDlg .sess{background:#10141b;border-radius:14px;padding:10px 12px;margin-bottom:10px}
  #plDlg .sess .h{font:600 12px system-ui,sans-serif;color:#9aa3af;margin-bottom:4px}
  #plDlg .note{margin-top:12px;font:500 12px system-ui,sans-serif;color:#6b7280}`;

  let dlg, onDone = null;
  const open = h => { dlg.innerHTML = '<div class="box">' + h + '</div>'; dlg.classList.add('on'); };
  const close = () => dlg.classList.remove('on');
  const q = s => dlg.querySelector(s);
  const finish = () => { close(); bar(); if (onDone) { const f = onDone; onDone = null; f(); } };

  // ---------- name and code ----------
  // mode: 'first' (nobody yet), 'code' (named player without a code), 'new' (another player on this phone)
  function askPlayer(mode) {
    const first = mode === 'first';
    open(`<h2>${mode === 'code' ? 'Your player code' : 'Who is playing?'}</h2>
      <p>${mode === 'code' ? 'Pick a secret code to join the leaderboard.' : 'Your name shows on the leaderboard.'} Your secret code keeps your points yours: type it on another phone to bring them back. Don't share it.</p>
      <label>Name</label><input id="plName" maxlength="14" placeholder="Your name" autocomplete="off" value="${esc(mode === 'new' ? '' : name())}">
      <label>Secret code (4 to 12 letters or numbers)</label><input id="plCode" class="code" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${fourDigits()}">
      <div class="msg" id="plMsg"></div>
      <div class="row">${first ? '' : `<button id="plCancel">${mode === 'code' ? 'Later' : 'Cancel'}</button>`}<button class="go" id="plOk">Let's go</button></div>
      <button class="link" id="plHave">I already have a code</button>`);
    const ok = q('#plOk'), msg = q('#plMsg');
    const go = async () => {
      const n = cleanName(q('#plName').value), c = S.normCode(q('#plCode').value);
      if (!n) { q('#plName').focus(); msg.textContent = 'Type your name.'; return; }
      if (c.length < 4 || c.length > 12) { q('#plCode').focus(); msg.textContent = 'The code needs 4 to 12 letters or numbers.'; return; }
      ok.disabled = true; msg.className = 'msg ok'; msg.textContent = 'Checking the code…';
      try {
        const r = await S.call('reg', { code: c, name: n });
        if (r && r.ok) { store(KEY_NAME, n); store(KEY_CODE, c); finish(); return; }
        msg.className = 'msg'; msg.textContent = r && r.err === 'taken' ? 'That code is taken. Pick another one.' : 'Something went wrong. Try again.';
      } catch (e) {
        msg.className = 'msg';
        msg.innerHTML = 'Can’t reach the leaderboard (no internet?). <button class="link" id="plNoCode">Play without a code for now</button>';
        q('#plNoCode').onclick = () => { store(KEY_NAME, n); if (mode === 'new') store(KEY_CODE, ''); store(KEY_LATER, String(Date.now())); finish(); };
      }
      ok.disabled = false;
    };
    ok.onclick = go;
    dlg.querySelectorAll('input').forEach(i => i.onkeydown = e => { if (e.key === 'Enter') go(); });
    const c = q('#plCancel'); if (c) c.onclick = () => { if (mode === 'code') store(KEY_LATER, String(Date.now())); onDone = null; close(); };
    q('#plHave').onclick = () => restore(mode);
    setTimeout(() => q('#plName').focus(), 50);
  }

  function restore(back) {
    open(`<h2>Welcome back</h2><p>Type your secret code to bring back your name and points.</p>
      <label>Secret code</label><input id="plCode" class="code" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">
      <div class="msg" id="plMsg"></div>
      <div class="row"><button id="plBack">Back</button><button class="go" id="plOk">Continue</button></div>`);
    const ok = q('#plOk'), msg = q('#plMsg');
    const go = async () => {
      const c = S.normCode(q('#plCode').value);
      if (c.length < 4) { msg.textContent = 'Type your 4 to 12 letter code.'; return; }
      ok.disabled = true; msg.className = 'msg ok'; msg.textContent = 'Looking up your code…';
      try {
        const r = await S.call('restore', { code: c });
        if (r && r.ok) { store(KEY_NAME, cleanName(r.name)); store(KEY_CODE, c); msg.textContent = 'Hi ' + r.name + '! ' + (r.points || 0) + ' points.'; setTimeout(finish, 900); return; }
        msg.className = 'msg'; msg.textContent = 'No player has that code. Check it and try again.';
      } catch (e) { msg.className = 'msg'; msg.textContent = 'Can’t reach the leaderboard. Check your internet and try again.'; }
      ok.disabled = false;
    };
    ok.onclick = go; q('#plCode').onkeydown = e => { if (e.key === 'Enter') go(); };
    q('#plBack').onclick = () => askPlayer(back || 'new');
    setTimeout(() => q('#plCode').focus(), 50);
  }

  function player() {
    if (!code()) { askPlayer('code'); return; }   // (history is reachable from there too: see askPlayer)
    open(`<h2>Player</h2>
      <label>Name</label><input id="plName" maxlength="14" autocomplete="off" value="${esc(name())}">
      <label>Your secret code</label><div class="mycode"><b id="plMy">••••</b><button id="plShow">Show</button></div>
      <p class="note">Keep it secret. Type it on another phone (I already have a code) to play as you there.</p>
      <div class="msg" id="plMsg"></div>
      <div class="row"><button id="plCancel">Close</button><button class="go" id="plOk">Save name</button></div>
      <button class="link" id="plSwitch">Switch to another player</button><button class="link" id="plHist">Play history on this phone</button>`);
    q('#plHist').onclick = history;
    q('#plShow').onclick = () => { const b = q('#plMy'), on = b.textContent.startsWith('•'); b.textContent = on ? code() : '••••'; q('#plShow').textContent = on ? 'Hide' : 'Show'; };
    q('#plCancel').onclick = close;
    q('#plSwitch').onclick = () => askPlayer('new');
    q('#plOk').onclick = () => {
      const n = cleanName(q('#plName').value), msg = q('#plMsg');
      if (!n) { msg.textContent = 'Type your name.'; return; }
      store(KEY_NAME, n); bar();
      S.call('rename', { code: code(), name: n }).catch(() => {});
      msg.className = 'msg ok'; msg.textContent = 'Saved.';
    };
  }

  // ---------- leaderboards ----------
  const fmtT = t => { t = +t || 0; const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
  const fmtD = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
  const CAR = { sports: 'Sports', sedan: 'Sedan', suv: 'SUV', pickup: 'Pickup', tuk: 'Tuk-tuk', moto: 'Bike', bug: 'Beetle', super: 'Supercar', f1: 'Formula', truck: 'Truck' };
  let tab = 'points';
  function leaderboard() {
    const draw = (b, note) => {
      let h = '';
      if (!b) h = '<p>' + (note || 'Loading…') + '</p>';
      else if (tab === 'points') {
        h = b.players && b.players.length
          ? '<table>' + b.players.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="n">${p.wins} win${p.wins === 1 ? '' : 's'} · ${p.races} race${p.races === 1 ? '' : 's'}</td><td class="n"><b>${p.pts}</b> pts</td></tr>`).join('') + '</table>'
          : '<p>No online races yet. Race friends in Multiplayer to earn points.</p>';
        h += '<p class="note">Points come from online races only: 1st 10, 2nd 6, 3rd 4, 4th 2, +1 per lap, +5 for beating your best time, +10 for a new track record.</p>';
      } else if (tab === 'sessions') {
        h = b.sessions && b.sessions.length ? b.sessions.map(s => `<div class="sess"><div class="h">${fmtD(s.at)} · ${s.races} race${s.races === 1 ? '' : 's'}</div><table>` +
          s.table.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="n">${p.wins} win${p.wins === 1 ? '' : 's'}</td><td class="n"><b>${p.pts}</b> pts</td></tr>`).join('') + '</table></div>').join('')
          : '<p>No online sessions yet.</p>';
      } else {
        const g = (b.records || []).slice().sort((x, y) => x.game.localeCompare(y.game) || x.track.localeCompare(y.track) || x.laps - y.laps);
        h = g.length ? g.map(r => `<h3>${esc(r.track)} <span style="color:#9aa3af;font:600 12px system-ui">${esc(r.game)} · ${r.laps} lap${r.laps === 1 ? '' : 's'}</span></h3><table>` +
          r.top.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td class="n">${esc(CAR[p.car] || p.car || '')}</td><td class="n"><b>${fmtT(p.time)}</b></td></tr>`).join('') + '</table>').join('')
          : '<p>No race times yet.</p>';
      }
      open(`<h2>Leaderboard</h2><div class="tabs"><button data-t="points"${tab === 'points' ? ' class="on"' : ''}>Points</button><button data-t="sessions"${tab === 'sessions' ? ' class="on"' : ''}>Sessions</button><button data-t="times"${tab === 'times' ? ' class="on"' : ''}>Fastest</button></div>
        ${h}${note && b ? '<p class="note">' + esc(note) + '</p>' : ''}<div class="row"><button class="go" id="plClose">Close</button></div>`);
      dlg.querySelectorAll('.tabs button').forEach(x => x.onclick = () => { tab = x.dataset.t; draw(b, note); });
      q('#plClose').onclick = close;
    };
    const cached = S.cachedBoard();
    draw(cached, cached ? 'Updating…' : 'Loading…');
    S.board().then(b => { if (dlg.classList.contains('on') && q('.tabs')) draw(b && b.ok ? b : cached, b && b.ok ? '' : 'Could not load the latest board.'); })
      .catch(() => { if (dlg.classList.contains('on') && q('.tabs')) draw(cached, cached ? 'Offline: showing the last board seen.' : 'Can’t reach the leaderboard. Check your internet.'); });
  }

  function history() {
    const rows = list(KEY_PLAYS).slice(0, 60);
    open(`<h2>Play history</h2><p>Games started on this ${device() === 'Web' ? 'browser' : 'phone'}.</p>
      ${rows.length ? `<table>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.game)}</td><td class="t">${fmtD(r.at)}</td></tr>`).join('')}</table>` : '<p>No games played yet.</p>'}
      <div class="row"><button class="go" id="plClose">Close</button></div>`);
    q('#plClose').onclick = close;
  }

  function bar() { const w = document.querySelector('#plBar .who'); if (w) w.innerHTML = 'Player: <b>' + esc(name() || '?') + '</b>'; }

  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    dlg = document.createElement('div'); dlg.id = 'plDlg'; document.body.appendChild(dlg);
    const b = document.createElement('div'); b.id = 'plBar';
    b.innerHTML = '<span class="who"></span><button class="lb" id="plLb">Leaderboard</button><button id="plChg">Player</button>';
    const anchor = document.querySelector('.list'); anchor.parentNode.insertBefore(b, anchor);
    b.querySelector('#plChg').onclick = player;
    b.querySelector('#plLb').onclick = leaderboard;
    bar();
    document.querySelectorAll('a.card').forEach(a => a.addEventListener('click', e => {
      const game = (a.querySelector('b') || a).textContent.trim(), go = () => { record(game); setTimeout(() => { location.href = a.getAttribute('href'); }, 120); };
      e.preventDefault();
      if (!name()) { onDone = go; askPlayer('first'); } else go();
    }));
    if (!name()) askPlayer('first');
    else if (!code() && Date.now() - (+read(KEY_LATER) || 0) > 864e5) askPlayer('code');   // existing players: offer a code (again a day after "Later")
    send(); window.addEventListener('online', send);
  });
})();
