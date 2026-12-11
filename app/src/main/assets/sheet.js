// Online sheet shared by the menu and the racers: one Google Apps Script web app (tools/player-log.gs)
// keeps the play log, players with their secret codes, race results, points and leaderboards.
// Player identity on this phone: name `cargames-name`, secret code `cargames-code`.
// Race results wait in `cargames-races` until they are sent; the last leaderboard is kept in `cargames-board`.
window.SHEET = (() => {
  const URL = 'https://script.google.com/macros/s/AKfycbxRrWA_XF-EJjjpiN2xh5JqP9gyr7FxVPHnIuIs-K-QvwLxL7qYYt61bZvVUJ8TgXQ/exec';
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const list = k => { try { return JSON.parse(read(k) || '[]'); } catch (e) { return []; } };
  const url = () => read('cargames-sheet') || URL;          // tests point this at a local server
  const code = () => read('cargames-code') || '';
  const name = () => (read('cargames-name') || '').trim();
  const normCode = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const rid = () => Math.random().toString(36).slice(2, 8);
  const listeners = [];

  // POST {op,...} as plain text (no CORS preflight); the web app answers with JSON
  async function call(op, data, ms) {
    const ctl = window.AbortController ? new AbortController() : null, tm = setTimeout(() => ctl && ctl.abort(), ms || 15000);
    try {
      const r = await fetch(url(), { method: 'POST', body: JSON.stringify(Object.assign({ op }, data || {})), signal: ctl && ctl.signal, redirect: 'follow' });
      return await r.json();
    } finally { clearTimeout(tm); }
  }

  // Finished race: kept until the sheet confirms it. Points are worked out by the sheet (online races only).
  function race(r) {
    const row = Object.assign({ id: rid() + rid(), at: new Date().toISOString(), code: code(), name: name() }, r);
    store('cargames-races', JSON.stringify([...list('cargames-races'), row].slice(-200)));
    flush();
    return row.id;
  }
  let busy = false;
  async function flush() {
    const rows = list('cargames-races').slice(0, 20);
    if (busy || !rows.length || navigator.onLine === false) return;
    busy = true;
    try {
      const res = await call('race', { rows });
      if (res && res.ok) {
        const done = new Set((res.results || []).map(x => x.id));
        store('cargames-races', JSON.stringify(list('cargames-races').filter(x => !done.has(x.id))));
        for (const x of res.results || []) if (x.pts != null) for (const f of listeners) try { f(x); } catch (e) {}
        if (rows.length === 20) setTimeout(flush, 500);
      }
    } catch (e) {} finally { busy = false; }
  }

  async function board() {
    const r = await fetch(url() + (url().includes('?') ? '&' : '?') + 'op=board', { redirect: 'follow' });
    const b = await r.json();
    if (b && b.ok) store('cargames-board', JSON.stringify(b));
    return b;
  }
  const cachedBoard = () => { try { return JSON.parse(read('cargames-board') || 'null'); } catch (e) { return null; } };

  window.addEventListener('online', flush);
  setTimeout(flush, 3000);
  return { url, code, name, normCode, call, race, flush, board, cachedBoard, onResult: f => listeners.push(f) };
})();
