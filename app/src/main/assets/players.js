// Player log for the game menu (index.html).
// Asks for the player's name once, then records every game they start: name, game, time, device.
// The record is always kept on this phone (Play history). If LOG_URL is set, each record is also
// sent to a Google Sheet (see tools/player-log.gs for the 5-minute setup), so you can see everyone who played.
(() => {
  const LOG_URL = 'https://script.google.com/macros/s/AKfycbxRrWA_XF-EJjjpiN2xh5JqP9gyr7FxVPHnIuIs-K-QvwLxL7qYYt61bZvVUJ8TgXQ/exec'; // paste the Google Apps Script web app URL here (ends in /exec)

  const KEY_NAME = 'cargames-name', KEY_PLAYS = 'cargames-plays', KEY_PENDING = 'cargames-pending';
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const list = k => { try { return JSON.parse(read(k) || '[]'); } catch (e) { return []; } };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const device = () => location.protocol === 'file:' ? 'Android app' : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android web' : 'Web';
  const name = () => (read(KEY_NAME) || '').trim();

  function send() {
    if (!LOG_URL) return;
    const rows = list(KEY_PENDING);
    if (!rows.length || !navigator.onLine) return;
    const body = JSON.stringify(rows.slice(0, 50));
    let ok = false;
    try { ok = navigator.sendBeacon && navigator.sendBeacon(LOG_URL, new Blob([body], { type: 'text/plain' })); } catch (e) {}
    if (ok) { store(KEY_PENDING, JSON.stringify(rows.slice(50))); return; }
    fetch(LOG_URL, { method: 'POST', mode: 'no-cors', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body })
      .then(() => store(KEY_PENDING, JSON.stringify(list(KEY_PENDING).slice(rows.length)))).catch(() => {});
  }

  function record(game) {
    const row = { name: name(), game, at: new Date().toISOString(), device: device() };
    store(KEY_PLAYS, JSON.stringify([row, ...list(KEY_PLAYS)].slice(0, 300)));
    if (LOG_URL) { store(KEY_PENDING, JSON.stringify([...list(KEY_PENDING), row].slice(-500))); send(); }
  }

  const css = `
  #plBar{display:flex;align-items:center;gap:10px;margin:-10px 0 16px;font:600 14px system-ui,sans-serif;color:#cbd2dc}
  #plBar .who{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #plBar .who b{color:#ffcf33;font-family:"Russo One",sans-serif;font-weight:400;font-size:16px}
  #plBar button{border:0;border-radius:12px;padding:9px 12px;background:#1f2530;color:#fff;font:600 13px system-ui,sans-serif}
  #plDlg{position:fixed;inset:0;background:rgba(5,7,10,.82);display:none;align-items:center;justify-content:center;padding:20px;z-index:50}
  #plDlg.on{display:flex}
  #plDlg .box{width:100%;max-width:380px;max-height:86vh;overflow:auto;background:#161b23;border-radius:22px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)}
  #plDlg h2{font:400 24px "Russo One",sans-serif;margin-bottom:6px}
  #plDlg p{color:#9aa3af;font:500 13.5px/1.4 system-ui,sans-serif;margin-bottom:14px}
  #plDlg input{width:100%;border:2px solid #2c3442;background:#0e1116;color:#fff;border-radius:14px;padding:13px 14px;font:600 17px system-ui,sans-serif;outline:none}
  #plDlg input:focus{border-color:#ffcf33}
  #plDlg .row{display:flex;gap:10px;margin-top:14px}
  #plDlg .row button{flex:1;border:0;border-radius:14px;padding:13px;font:400 16px "Russo One",sans-serif;background:#2a3240;color:#fff}
  #plDlg .row button.go{background:#ffcf33;color:#111}
  #plDlg table{width:100%;border-collapse:collapse;font:500 13px system-ui,sans-serif}
  #plDlg td{padding:8px 4px;border-bottom:1px solid #262d39;vertical-align:top}
  #plDlg td:first-child{color:#ffcf33;font-weight:700}
  #plDlg td.t{color:#9aa3af;white-space:nowrap;text-align:right}
  #plDlg .note{margin-top:12px;font:500 12px system-ui,sans-serif;color:#6b7280}`;

  let dlg, onDone = null;
  function askName(first) {
    dlg.innerHTML = `<div class="box"><h2>${first ? 'Who is playing?' : 'Change player'}</h2>
      <p>Your name is saved with the time you play each game.</p>
      <input id="plName" maxlength="14" placeholder="Your name" autocomplete="off" value="${esc(name())}">
      <div class="row">${first ? '' : '<button id="plCancel">Cancel</button>'}<button class="go" id="plOk">Let's go</button></div></div>`;
    dlg.classList.add('on');
    const inp = dlg.querySelector('#plName'), ok = dlg.querySelector('#plOk');
    const done = () => {
      const v = inp.value.trim().replace(/\s+/g, ' ').slice(0, 14);
      if (!v) { inp.focus(); inp.style.borderColor = '#ff6b6b'; return; }
      store(KEY_NAME, v); dlg.classList.remove('on'); bar();
      if (onDone) { const f = onDone; onDone = null; f(); }
    };
    ok.onclick = done; inp.onkeydown = e => { if (e.key === 'Enter') done(); };
    const c = dlg.querySelector('#plCancel'); if (c) c.onclick = () => { onDone = null; dlg.classList.remove('on'); };
    setTimeout(() => inp.focus(), 50);
  }

  function history() {
    const rows = list(KEY_PLAYS).slice(0, 60), fmt = iso => { const d = new Date(iso); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
    dlg.innerHTML = `<div class="box"><h2>Play history</h2><p>Games started on this ${device() === 'Web' ? 'browser' : 'phone'}.</p>
      ${rows.length ? `<table>${rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.game)}</td><td class="t">${fmt(r.at)}</td></tr>`).join('')}</table>` : '<p>No games played yet.</p>'}
      <div class="note">${LOG_URL ? 'Every game is also sent to the online player sheet.' : 'Kept on this device only.'}</div>
      <div class="row"><button class="go" id="plClose">Close</button></div></div>`;
    dlg.classList.add('on');
    dlg.querySelector('#plClose').onclick = () => dlg.classList.remove('on');
  }

  function bar() { const w = document.querySelector('#plBar .who'); if (w) w.innerHTML = 'Player: <b>' + esc(name() || '?') + '</b>'; }

  document.addEventListener('DOMContentLoaded', () => {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    dlg = document.createElement('div'); dlg.id = 'plDlg'; document.body.appendChild(dlg);
    const b = document.createElement('div'); b.id = 'plBar';
    b.innerHTML = '<span class="who"></span><button id="plHist">History</button><button id="plChg">Change</button>';
    const anchor = document.querySelector('.list'); anchor.parentNode.insertBefore(b, anchor);
    b.querySelector('#plChg').onclick = () => askName(false);
    b.querySelector('#plHist').onclick = history;
    bar();
    document.querySelectorAll('a.card').forEach(a => a.addEventListener('click', e => {
      const game = (a.querySelector('b') || a).textContent.trim(), go = () => { record(game); setTimeout(() => { location.href = a.getAttribute('href'); }, 120); };
      e.preventDefault();
      if (!name()) { onDone = go; askName(true); } else go();
    }));
    if (!name()) askName(true);
    send(); window.addEventListener('online', send);
  });
})();
