// Multiplayer for Globe Racer and Phantom (cockpit.html).
// One phone hosts a race and gets a 4-letter code; friends join with the code over the internet.
// Phones talk directly over WebRTC (PeerJS); the free PeerJS cloud server only introduces them.
// The host relays every car's position to everyone (star network, up to 4 players).
// Other players' cars go into the game's `ais` list in place of the AI rivals, marked with `net`.
(function () {
  'use strict';
  const MAXP = 4, SEND_MS = 66, PING_MS = 2000, DROP_MS = 15000, LOBBY_DROP_MS = 60000, JOIN_MS = 25000, PROTO = 1;
  const PREFIX = 'cargames-race-';
  const SLOTS = [[40, 26], [40, -26], [110, 26], [110, -26]];   // grid: [track distance, lateral offset]
  const GAME = /cockpit/.test(location.pathname) ? 'Phantom' : 'Globe Racer';
  const RIVAL_PAINTS = ['#2f6fe0', '#ffbe0b', '#06d6a0', '#8338ec', '#ff006e', '#f2f2f2'];
  const CODE_ABC ='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const ordn = n => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
  const rnd = (n, abc) => { let s = ''; for (let i = 0; i < n; i++) s += abc[Math.floor(Math.random() * abc.length)]; return s; };
  const store = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };

  const MP = window.MP = {
    racing: false,      // true while a multiplayer race is loaded in the game
    role: null,         // 'host' | 'client' | null
    drive: driveNet,    // the game's update() calls this for each network car
    loaded() { if (MP.racing && race) placeGrid(); },          // end of the game's load()
    hide() { if (ov) ov.classList.remove('show'); },           // start of the game's show()
    menu() { if (!MP.role) return false; view = MP.role; openLobby(); return true; },   // start of openMenu(): in a session, go to the lobby
  };

  let peer = null, hostConn = null, conns = new Map(), myId = null, code = '', view = 'home', msg = '';
  let players = [];     // [{id,name,game,nt,cfg,st,seen,host}]
  let race = null;      // {track, players:[{id,name,cfg}], slots:{id:slot}}
  // session leaderboard: the host keeps it (sess) and shares the table; fin collects finishing times of the current race
  const PLACE_PTS = [10, 6, 4, 2], FIN_WAIT_MS = 60000;
  let sess = null, fin = null, sessTable = [], lastRes = null;
  let pickTrack = 0, myDone = 0, doneSeen = {}, savedLaps = null, sendT = 0, pingT = 0, connT = 0;
  let name = (read('cargames-name') || '').slice(0, 14);
  let ov = null, G = null;   // G = window.GAME, the bridge each racer exposes

  // ---------- helpers that read the game's globals ----------
  const myCfg = () => Object.assign({}, G.car);
  const nTracks = () => G.TRACKS.length;
  const myStatus = () => MP.racing ? (G.state === 'done' ? 'finished' : 'racing') : 'in lobby';
  const displayName = () => name || 'Player';
  const peerOpts = () => {
    // STUN finds a direct route; the TURN relays (PeerJS's free ones) carry the race when phones can't
    // reach each other directly (mobile data, different Wi-Fi networks, carrier NAT).
    const o = { debug: 0, config: { iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      // Own relay: Metered free plan (20 GB a month, account "titan-phantom"). Ports 80/443 and TCP/TLS get through strict networks.
      { urls: ['turn:standard.relay.metered.ca:80', 'turn:standard.relay.metered.ca:80?transport=tcp', 'turn:standard.relay.metered.ca:443', 'turns:standard.relay.metered.ca:443?transport=tcp'],
        username: 'ced052d8a668b2635af3ea79', credential: 'bv1Y10LvJxGUajOb' },
      // Backup: PeerJS's free relays (no uptime guarantee)
      { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }
    ], sdpSemantics: 'unified-plan' } };
    try { const s = JSON.parse(read('cargames-mpserver') || 'null'); if (s) Object.assign(o, s); } catch (e) {}
    return o;
  };

  // ---------- network: sending ----------
  function send(c, m) { try { if (c && c.open) c.send(m); } catch (e) {} }
  function toAll(m) { for (const c of conns.values()) send(c, m); }
  function lobbyMsg() {
    return { t: 'lobby', code, track: pickTrack, racing: !!race, table: sessTable, res: lastRes,
      players: players.map(p => ({ id: p.id, name: p.name, game: p.game, nt: p.nt, st: p.st, host: !!p.host })) };
  }
  function myState() {
    if (MP.racing && G.state === 'done' && !myDone) { myDone = Math.max(0.001, G.time); if (fin && MP.role === 'host' && !fin.done) fin.times[myId] = myDone; }
    const r = v => Math.round(v * 10) / 10, me = G.me;
    return [r(me.x), r(me.y), Math.round(me.a * 1000) / 1000, r(me.v), r(me.sd), r(me.lat), me.laps, myDone];
  }

  function tick() {
    const now = performance.now();
    if (MP.role === 'host' && fin && !fin.done) checkFinish(now);
    if (MP.racing && G.T && G.me && now - sendT >= SEND_MS) {
      sendT = now;
      if (MP.role === 'host') {
        const all = {}; all[myId] = myState();
        for (const a of G.ais) if (a.net && a.raw) all[a.net] = a.raw;
        toAll({ t: 's', p: all });
      } else send(hostConn, { t: 's', v: myState() });
    }
    if (now - pingT >= PING_MS && MP.role) {
      pingT = now;
      if (MP.role === 'host') {
        const me0 = players[0]; if (me0) { me0.st = myStatus(); me0.cfg = myCfg(); me0.name = displayName(); }
        for (const p of players.slice(1)) if (now - p.seen > dropMs()) { const c = conns.get(p.id); if (c) c.close(); dropPlayer(p.id); }
        toAll(lobbyMsg()); if (view === 'host') render();
      } else {
        send(hostConn, { t: 'p', name: displayName(), cfg: myCfg(), st: myStatus() });
        if (hostConn && view !== 'connecting' && now - connT > dropMs()) { fail('Lost the connection to the host.'); }
      }
    }
  }
  setInterval(tick, 33);
  const SIGNAL_ERR = new Set(['network', 'socket-error', 'socket-closed', 'server-error', 'disconnected']);
  const dropMs = () => MP.racing ? DROP_MS : LOBBY_DROP_MS;   // the lobby waits longer: the host may be away sharing the code
  // Phones freeze a page in the background (sharing the code in a chat app, a locked screen).
  // Coming back, give everyone a fresh grace period instead of dropping them all at once.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !MP.role) return;
    const now = performance.now(); connT = now; pingT = 0;
    for (const p of players) p.seen = now;
    if (peer && peer.disconnected && !peer.destroyed) { try { peer.reconnect(); } catch (e) {} }
  });

  // ---------- network: receiving ----------
  function onStates(p) {
    for (const id in p) if (id !== myId) applyState(id, p[id]);
  }
  function applyState(id, v) {
    if (!MP.racing || !Array.isArray(v)) return;
    const a = G.ais.find(x => x.net === id); if (!a) return;
    a.raw = v;
    a.tgt = { x: v[0], y: v[1], a: v[2], v: v[3], s: v[4], off: v[5], l: v[6], d: v[7], t: performance.now() };
    if (!a.seen) { a.seen = 1; a.x = v[0]; a.y = v[1]; a.a = v[2]; }
  }

  // Called from the game's update() instead of the AI driver.
  function driveNet(a, dt) {
    const k = a.tgt; if (!k) return;
    if (performance.now() - k.t < 500) { k.x += Math.cos(k.a) * k.v * dt; k.y += Math.sin(k.a) * k.v * dt; }
    const dx = k.x - a.x, dy = k.y - a.y;
    if (dx * dx + dy * dy > 250 * 250) { a.x = k.x; a.y = k.y; a.a = k.a; }
    else {
      const f = Math.min(1, dt * 8); let da = k.a - a.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      a.x += dx * f; a.y += dy * f; a.a += da * f;
    }
    a.v = k.v; a.s = k.s; a.off = k.off; a.lap = k.l;
    if (k.d && !a.done) {
      a.done = k.d;
      if (!doneSeen[a.net]) { doneSeen[a.net] = 1; const n = Object.keys(doneSeen).length + (myDone ? 1 : 0); G.toast(a.name + ' finished ' + ordn(n)); }
    }
  }

  // ---------- host ----------
  function host() {
    leave(true); MP.role = 'host'; view = 'connecting'; msg = 'Starting a race…'; render();
    code = rnd(4, CODE_ABC); myId = PREFIX + code;
    sess = { id: code + '-' + Date.now().toString(36), n: 0, tbl: {} }; sessTable = []; lastRes = null; fin = null;
    peer = new Peer(myId, peerOpts());
    peer.on('open', () => {
      players = [{ id: myId, name: displayName(), game: GAME, nt: nTracks(), cfg: myCfg(), st: 'in lobby', seen: performance.now(), host: true }];
      pickTrack = Math.min(pickTrack, nTracks() - 1); view = 'host'; msg = ''; render();
    });
    peer.on('connection', c => {
      c.on('open', () => { c.peerId = c.peer; });
      c.on('data', m => hostData(c, m));
      c.on('close', () => dropPlayer(c.peer));
      c.on('error', () => dropPlayer(c.peer));
    });
    peer.on('error', e => {
      if (e.type === 'unavailable-id') { host(); return; }      // code already taken: pick another
      // Once the race is open, losing the PeerJS server only stops new joins: players already in stay
      // connected phone to phone. Reconnect quietly instead of closing the race.
      if (view !== 'connecting' && SIGNAL_ERR.has(e.type)) { setTimeout(() => { if (peer && peer.disconnected && !peer.destroyed) try { peer.reconnect(); } catch (x) {} }, 2000); return; }
      if (view === 'connecting' || view === 'host') fail(netErr(e));
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });   // keep the code reachable
  }
  function hostData(c, m) {
    if (!m || typeof m !== 'object') return;
    let p = players.find(x => x.id === c.peer);
    if (m.t === 'hi') {
      if (m.v !== PROTO) { send(c, { t: 'no', why: 'Update the app: this race uses a different version.' }); setTimeout(() => c.close(), 300); return; }
      if (!p && players.length >= MAXP) { send(c, { t: 'no', why: 'That race is full (4 players).' }); setTimeout(() => c.close(), 300); return; }
      if (!p) { p = { id: c.peer }; players.push(p); conns.set(c.peer, c); G.toast(String(m.name || 'Player').slice(0, 14) + ' joined'); }
      Object.assign(p, { name: String(m.name || 'Player').slice(0, 14), game: String(m.game || '').slice(0, 20), nt: +m.nt || 7, cfg: m.cfg || {}, st: 'in lobby', seen: performance.now() });
      toAll(lobbyMsg()); render(); return;
    }
    if (!p) return;
    p.seen = performance.now();
    if (m.t === 'p') { p.name = String(m.name || 'Player').slice(0, 14); if (m.cfg) p.cfg = m.cfg; p.st = String(m.st || ''); }
    else if (m.t === 's') { if (fin && !fin.done && Array.isArray(m.v) && m.v[7] > 0 && fin.ids.includes(c.peer)) fin.times[c.peer] = +m.v[7]; applyState(c.peer, m.v); }
    else if (m.t === 'bye') { c.close(); dropPlayer(c.peer); }
  }
  function dropPlayer(id) {
    const i = players.findIndex(p => p.id === id); if (i < 1) return;
    const p = players[i]; players.splice(i, 1); conns.delete(id);
    G.toast(p.name + ' left');
    if (MP.racing) G.ais = G.ais.filter(a => a.net !== id);
    toAll(lobbyMsg()); render();
  }
  function hostStart() {
    if (players.length < 2) return;
    const nt = Math.min(...players.map(p => p.nt || 7));
    const track = Math.min(pickTrack, nt - 1), slots = {};
    players.forEach((p, i) => { slots[p.id] = i; });
    players[0].cfg = myCfg(); players[0].name = displayName();
    if (fin && !fin.done) finalize();      // the last race still had someone driving: close it first
    sess.n++;
    const r = { t: 'go', track, slots, sess: sess.id, n: sess.n, players: players.map(p => ({ id: p.id, name: p.name, cfg: p.cfg })) };
    fin = { n: sess.n, track, ids: r.players.map(p => p.id), names: Object.fromEntries(r.players.map(p => [p.id, p.name])), times: {}, first: 0, done: false };
    toAll(r); beginRace(r);
  }

  // ---------- race results and the session leaderboard (host) ----------
  function checkFinish(now) {
    const ids = fin.ids.filter(id => id === myId || players.some(p => p.id === id));   // players who left don't hold the race up
    const got = ids.filter(id => fin.times[id] > 0);
    if (got.length && !fin.first) fin.first = now;
    if (got.length && (got.length === ids.length || now - fin.first > FIN_WAIT_MS)) finalize();
  }
  function finalize() {
    fin.done = true;
    const order = fin.ids.filter(id => fin.times[id] > 0).sort((a, b) => fin.times[a] - fin.times[b]);
    const rows = fin.ids.map(id => {
      const place = order.indexOf(id) + 1, time = fin.times[id] || 0, pts = place ? (PLACE_PTS[place - 1] || 0) + 3 : 0;
      const nm = (players.find(p => p.id === id) || {}).name || fin.names[id] || 'Player';
      const e = sess.tbl[id] || (sess.tbl[id] = { id, name: nm, pts: 0, wins: 0, races: 0 });
      e.name = nm; e.pts += pts; e.races++; if (place === 1) e.wins++;
      return { id, name: nm, place, time, pts };
    }).sort((a, b) => (a.place || 99) - (b.place || 99));
    sessTable = Object.values(sess.tbl).sort((a, b) => b.pts - a.pts || b.wins - a.wins);
    const m = { t: 'res', sess: sess.id, n: fin.n, track: fin.track, rows, table: sessTable };
    toAll(m); onResults(m); toAll(lobbyMsg());
  }
  // Everyone (host too): show the results and send my own row to the online sheet (points: online races only)
  function onResults(m) {
    if (!m || !Array.isArray(m.rows)) return;
    const first = !lastRes || lastRes.sess !== m.sess || lastRes.n !== m.n;
    lastRes = { sess: m.sess, n: m.n, track: m.track, rows: m.rows }; if (Array.isArray(m.table)) sessTable = m.table;
    if (!first) return;
    G.toast('Results: ' + m.rows.filter(r => r.place).map(r => ordn(r.place) + ' ' + r.name).join(', '));
    const me = m.rows.find(r => r.id === myId), T = G.TRACKS[m.track];
    if (me && me.place && me.time > 0 && T && window.SHEET)
      SHEET.race({ game: GAME, track: T.n, car: G.car.body, place: me.place, players: m.rows.length, laps: 3, time: Math.round(me.time * 100) / 100,
        online: 1, session: m.sess, id: m.sess + '-r' + m.n + '-' + String(myId).replace(/[^a-z0-9]/gi, '').slice(-8) });
    render();
  }
  function tableHtml() {
    if (!sessTable.length) return '';
    let h = '<div class="gl">Session leaderboard</div><div class="mp-pl">' + sessTable.map((e, i) => '<div><b>' + (i + 1) + '. ' + esc(e.name) + (e.id === myId ? ' (you)' : '') + '</b><span>' +
      e.wins + ' win' + (e.wins === 1 ? '' : 's') + ' · ' + e.races + ' race' + (e.races === 1 ? '' : 's') + ' · <b style="color:var(--y)">' + e.pts + ' pts</b></span></div>').join('') + '</div>';
    if (lastRes && G.TRACKS[lastRes.track]) h += '<p class="note">Last race (' + esc(G.TRACKS[lastRes.track].n) + '): ' +
      lastRes.rows.map(r => r.place ? ordn(r.place) + ' ' + esc(r.name) + ' ' + fmtT(r.time) : esc(r.name) + ' did not finish').join(' · ') + '. Session points: place + 3 for the laps; the leaderboard also adds best-time and record bonuses.</p>';
    return h;
  }
  const fmtT = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };

  // ---------- client ----------
  function join(c) {
    c = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    if (c.length !== 4) { msg = 'Type the 4-letter code from the host.'; render(); return; }
    leave(true); MP.role = 'client'; code = c; view = 'connecting'; msg = 'Joining race ' + c + '…'; render();
    myId = PREFIX + 'p-' + rnd(10, 'abcdefghijklmnopqrstuvwxyz0123456789');
    peer = new Peer(myId, peerOpts());
    const giveUp = setTimeout(() => {
      if (view !== 'connecting') return;
      const pc = hostConn && hostConn.peerConnection, ice = pc ? pc.iceConnectionState : '';
      if (!peer || !peer.open) fail('Couldn’t reach the multiplayer service. Check your internet connection and try again.');
      else if (ice === 'checking' || ice === 'failed' || ice === 'disconnected')
        fail('Found race ' + c + ', but the two phones couldn’t link up. Try again, or put both phones on the same Wi-Fi.');
      else fail('Couldn’t reach race ' + c + '. Check the code, and ask the host to keep the game open on the lobby screen.');
    }, JOIN_MS);
    peer.on('open', () => {
      hostConn = peer.connect(PREFIX + c, { reliable: true, serialization: 'json' });
      hostConn.on('open', () => {
        clearTimeout(giveUp); connT = performance.now();
        send(hostConn, { t: 'hi', v: PROTO, name: displayName(), game: GAME, nt: nTracks(), cfg: myCfg() });
      });
      hostConn.on('data', clientData);
      hostConn.on('close', () => { if (MP.role === 'client') fail('The host ended the race session.'); });
      hostConn.on('error', () => { if (MP.role === 'client') fail('Lost the connection to the host.'); });
    });
    setTimeout(() => { if (view === 'connecting' && MP.role === 'client') { msg = 'Still joining race ' + c + '… this can take up to 20 seconds on mobile data.'; render(); } }, 7000);
    peer.on('error', e => {
      if (view !== 'connecting' && SIGNAL_ERR.has(e.type)) return;   // already linked to the host: the server isn't needed any more
      clearTimeout(giveUp); if (MP.role === 'client') fail(e.type === 'peer-unavailable' ? 'No race found with code ' + c + '. Check the code, and ask the host to keep the game open on the lobby screen.' : netErr(e)); });
  }
  function clientData(m) {
    if (!m || typeof m !== 'object') return;
    connT = performance.now();
    if (m.t === 'lobby') {
      players = m.players || []; pickTrack = m.track | 0; if (Array.isArray(m.table)) sessTable = m.table;
      if (m.res && (!lastRes || lastRes.sess !== m.res.sess || lastRes.n !== m.res.n)) onResults(Object.assign({ table: m.table }, m.res));
      if (view === 'connecting') { view = 'client'; msg = ''; G.toast('Joined race ' + code); }
      if (view === 'client') render();
    } else if (m.t === 'go') { if (m.slots && myId in m.slots) beginRace(m); }
    else if (m.t === 's') onStates(m.p || {});
    else if (m.t === 'res') onResults(m);
    else if (m.t === 'no') fail(m.why || 'The host turned the request down.');
  }

  // ---------- race ----------
  function beginRace(r) {
    race = r; MP.racing = true; myDone = 0; doneSeen = {};
    if (G.LAPS !== 3) { if (savedLaps === null) savedLaps = G.LAPS; G.LAPS = 3; }   // same race length in both games
    setRestart(false);
    G.start(r.track);                  // the game's load() calls MP.loaded(), which puts real players on the grid
    G.toast('Race on! ' + r.players.map(p => p.name).join(' vs '));
  }
  function placeGrid() {
    const slot = race.slots[myId] | 0, [s0, l0] = SLOTS[slot], T = G.T, [x, y, a] = G.at(T, s0);
    Object.assign(G.me, { x: x - Math.sin(a) * l0, y: y + Math.cos(a) * l0, sd: s0, lat: l0, idx: Math.round(s0 / T.ds) });
    const used = new Set([String(G.car.paint).toLowerCase()]);
    G.ais = race.players.filter(p => p.id !== myId).map(p => {
      const [s, off] = SLOTS[race.slots[p.id] | 0], cfg = Object.assign({}, G.car, p.cfg || {});
      if (!G.BODY[cfg.body]) cfg.body = 'sports';          // a vehicle only the other game has
      // Same colour as you or another rival? Repaint it on this phone so every car is easy to tell apart.
      if (used.has(String(cfg.paint).toLowerCase())) cfg.paint = RIVAL_PAINTS.find(c => !used.has(c)) || cfg.paint;
      used.add(String(cfg.paint).toLowerCase());
      const ai = { net: p.id, name: p.name, s, off, ot: off, otT: 1, v: 0, lap: 0, vmax: G.BODY[cfg.body].vmax, wait: 0, cfg,
        x: 0, y: 0, a: 0, done: 0, dmg: [], broken: {}, kv: 0, yaw: 0, slowT: 0, tgt: null };
      G.placeAI(ai); return ai;
    });
  }
  function endRace() {
    if (!MP.racing) return;
    MP.racing = false; race = null;
    if (savedLaps !== null) { G.LAPS = savedLaps; savedLaps = null; }
  }
  function setRestart(on) { const b = $('pRestart'); if (b) b.style.display = on ? '' : 'none'; }

  // ---------- session ----------
  function leave(quiet) {
    if (MP.role === 'client') send(hostConn, { t: 'bye' });
    endRace(); setRestart(true);
    try { if (peer) peer.destroy(); } catch (e) {}
    peer = null; hostConn = null; conns = new Map(); players = []; MP.role = null; code = ''; myId = null;
    sess = null; fin = null; sessTable = []; lastRes = null;
    if (!quiet) { view = 'home'; msg = ''; }
  }
  function fail(text) { leave(true); view = 'home'; msg = text; openLobby(); }
  function netErr(e) {
    if (e && (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error' || e.type === 'socket-closed'))
      return 'Couldn’t reach the multiplayer service. Check your internet connection and try again.';
    if (e && e.type === 'browser-incompatible') return 'This phone’s browser can’t do multiplayer.';
    return 'Connection problem' + (e && e.type ? ' (' + e.type + ')' : '') + '. Try again.';
  }

  // ---------- lobby screen ----------
  function openLobby() {
    endRace();
    G.state = 'menu'; G.show(null); ov.classList.add('show'); render();
  }
  function render() {
    if (!ov || !ov.classList.contains('show')) return;
    const b = $('mpBody'); let h = '';
    const list = () => '<div class="gl">Players (' + players.length + '/' + MAXP + ')</div><div class="mp-pl">' +
      players.map(p => '<div><b>' + esc(p.name) + (p.id === myId ? ' (you)' : '') + (p.host ? ' ★' : '') + '</b><span>' + esc(p.game || '') + (p.st ? ' · ' + esc(p.st) : '') + '</span></div>').join('') + '</div>';
    if (view === 'home') {
      h = '<p>Race friends on their own phones, over the internet. Android and iPhone, Globe Racer and Phantom can all race together. One person hosts and shares the code.</p>' +
        '<div class="gl">Your name</div><input id="mpName" class="mp-in" maxlength="14" placeholder="Player" value="' + esc(name) + '" autocomplete="off">' +
        '<button class="btn primary mp-w" id="mpHost">Host a race</button>' +
        '<div class="gl">Join a friend’s race</div><div class="row"><input id="mpCode" class="mp-in mp-code-in" maxlength="4" placeholder="CODE" autocomplete="off" autocapitalize="characters" spellcheck="false"><button class="btn ghost" id="mpJoin">Join</button></div>' +
        (msg ? '<p class="note mp-msg">' + esc(msg) + '</p>' : '') +
        '<button class="btn ghost mp-w" id="mpBack">Back</button>';
    } else if (view === 'connecting') {
      h = '<p>' + esc(msg) + '</p><button class="btn ghost mp-w" id="mpLeave">Cancel</button>';
    } else if (view === 'host') {
      const nt = Math.min(...players.map(p => p.nt || 7));
      if (pickTrack >= nt) pickTrack = nt - 1;
      h = '<div class="mp-code">Race code<b>' + esc(code) + '</b></div><button class="btn ghost mp-w" id="mpShare">Share code</button>' + list() +
        tableHtml() + '<div class="gl">Track' + (nt < nTracks() ? ' (tracks in both games)' : '') + '</div><div class="mp-tk">' +
        G.TRACKS.slice(0, nt).map((d, i) => '<button class="tk' + (i === pickTrack ? ' mp-sel' : '') + '" data-i="' + i + '"><span class="flag" style="background:' + d.flag + '"></span><b>' + esc(d.n) + '</b><span>' + esc(d.sub || '') + '</span></button>').join('') + '</div>' +
        '<button class="btn primary mp-w" id="mpStart"' + (players.length < 2 ? ' disabled' : '') + '>' + (players.length < 2 ? 'Waiting for friends to join…' : 'Start race: ' + esc(G.TRACKS[pickTrack].n)) + '</button>' +
        '<p class="note">3 laps. Everyone races the same track; no AI rivals.</p>' +
        '<button class="btn ghost mp-w" id="mpLeave">End session</button>';
    } else if (view === 'client') {
      const hp = players.find(p => p.host), t = G.TRACKS[pickTrack];
      h = '<div class="mp-code">Race code<b>' + esc(code) + '</b></div>' + list() + tableHtml() +
        '<p class="note">Waiting for ' + esc(hp ? hp.name : 'the host') + ' to start' + (t ? ' (track: ' + esc(t.n) + ')' : '') + '. Use the Garage on the main menu before joining to change your car.</p>' +
        '<button class="btn ghost mp-w" id="mpLeave">Leave race</button>';
    }
    b.innerHTML = h;
  }
  function onClick(e) {
    const t = e.target.closest('button'); if (!t) return;
    const nm = $('mpName'); if (nm) { name = nm.value.trim().slice(0, 14); store('cargames-name', name); }
    if (t.id === 'mpHost') host();
    else if (t.id === 'mpJoin') join($('mpCode').value);
    else if (t.id === 'mpBack') { ov.classList.remove('show'); G.openMenu(); }
    else if (t.id === 'mpLeave') { leave(); render(); }
    else if (t.id === 'mpStart') hostStart();
    else if (t.id === 'mpShare') share();
    else if (t.classList.contains('tk')) { pickTrack = +t.dataset.i; toAll(lobbyMsg()); render(); }
  }
  function share() {
    const text = 'Race me in Car Games! Open Globe Racer or Phantom, tap Multiplayer and join with code ' + code;
    if (navigator.share) navigator.share({ text }).catch(() => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => G.toast('Invite copied: send it to your friends'), () => G.toast('Code: ' + code));
    else G.toast('Code: ' + code);
  }

  // ---------- wire into the game ----------
  function init() {
    G = window.GAME;
    if (!G || !$('garageB')) return;     // not a racer page
    const css = document.createElement('style');
    css.textContent =
      '.mp-w{width:100%;margin-top:10px}.mp-in{width:100%;min-height:48px;border-radius:14px;border:1px solid var(--edge);background:#2a2d33;color:var(--ink);font:600 17px Rubik,sans-serif;padding:0 14px}' +
      '.mp-code-in{flex:1.4;text-transform:uppercase;letter-spacing:4px;text-align:center;font-family:"Russo One",sans-serif}.row .mp-in{min-width:0}' +
      '.mp-code{margin:6px 0 2px;color:var(--mut);font-size:13px}.mp-code b{display:block;font:400 44px "Russo One",sans-serif;letter-spacing:8px;color:var(--y)}' +
      '.mp-pl{display:grid;gap:6px}.mp-pl div{display:flex;justify-content:space-between;gap:8px;background:#2a2d33;border:1px solid var(--edge);border-radius:12px;padding:9px 12px;text-align:left}' +
      '.mp-pl span{color:var(--mut);font-size:12px;align-self:center;text-align:right}.mp-tk{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}' +
      '.mp-tk .tk{min-height:52px}.mp-tk .tk.mp-sel{border-color:var(--y);box-shadow:inset 0 0 0 1px var(--y)}.mp-msg{color:var(--y)}.btn[disabled]{opacity:.55}';
    document.head.appendChild(css);
    ov = document.createElement('div'); ov.className = 'ov'; ov.id = 'mpov';
    ov.innerHTML = '<div class="card"><h2>Multiplayer</h2><div id="mpBody"></div></div>';
    $('menu').parentNode.appendChild(ov);
    ov.addEventListener('click', onClick);
    ov.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'mpCode') join(e.target.value); });

    const btn = document.createElement('button');
    btn.className = 'btn primary'; btn.id = 'mpB'; btn.textContent = 'Multiplayer: race friends';
    btn.style.cssText = 'width:100%;margin-bottom:10px';
    $('garageB').parentNode.insertBefore(btn, $('garageB'));
    btn.addEventListener('click', () => { view = MP.role || 'home'; openLobby(); });

    // After a race, "Race again", "Next country" and "Quit to menu" go back to the lobby.
    for (const id of ['againB', 'nextB', 'pQuit']) {
      const b = $(id);
      if (b) b.addEventListener('click', e => { if (!MP.role) return; e.stopImmediatePropagation(); view = MP.role; openLobby(); }, true);
    }
    window.addEventListener('pagehide', () => leave(true));
    if (window.SHEET) SHEET.onResult(x => { if (x.pts > 0) G.toast('+' + x.pts + ' leaderboard points' + (x.rec ? ': new track record!' : x.pb ? ': personal best!' : '')); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
