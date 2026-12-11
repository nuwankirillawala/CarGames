// Car Games online sheet: player log, players with secret codes, race results, points and leaderboards.
//
// First setup (about 5 minutes, free):
//  1. Create a Google Sheet (any name). Extensions > Apps Script.
//  2. Replace the code there with this file. Save.
//  3. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy, allow access.
//  4. Copy the Web app URL (ends in /exec) into URL in app/src/main/assets/sheet.js, then push.
//
// Updating to a new version of this file (keeps the same URL, so the app needs no change):
//  Replace the code, Save, then Deploy > Manage deployments > pencil (Edit) > Version: "New version" > Deploy.
//
// Tabs (created automatically):
//  Plays   : Time, Name, Game, Device, Player code      one row per game started
//  Players : Code, Name, Joined, Last seen, Points, Online races, Wins, Best place
//            Code is the player's secret code: hide the column if other people can see the sheet.
//  Races   : one row per finished race (online and solo). Points are only given for online races:
//            place (1st 10, 2nd 6, 3rd 4, 4th 2) + 1 per lap + 5 for beating your own best time
//            + 10 for a new track record. Times are compared on the same game, track and number of laps.
//
// The game reads the leaderboards with GET ?op=board and sends everything else with POST (JSON text).

var PLACE_PTS = [10, 6, 4, 2], LAP_PT = 1, PB_PTS = 5, REC_PTS = 10;
var HEAD = {
  Plays: ['Time', 'Name', 'Game', 'Device', 'Player code'],
  Players: ['Code', 'Name', 'Joined', 'Last seen', 'Points', 'Online races', 'Wins', 'Best place'],
  Races: ['Time', 'Session', 'Game', 'Track', 'Car', 'Code', 'Name', 'Online', 'Place', 'Players', 'Laps',
    'Race time (s)', 'Place pts', 'Lap pts', 'PB bonus', 'Record bonus', 'Points', 'Row id']
};
var CODE_COL = { Plays: 5, Players: 1, Races: 6 };   // kept as plain text so a code like 0042 keeps its zeros

function doPost(e) {
  var d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out_({ ok: false, err: 'bad' }); }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    if (Array.isArray(d)) return out_(plays_(d));          // older app versions send a bare list of plays
    switch (d && d.op) {
      case 'plays': return out_(plays_(d.rows || []));
      case 'reg': return out_(reg_(d));
      case 'restore': return out_(restore_(d));
      case 'rename': return out_(rename_(d));
      case 'race': return out_(race_(d.rows || []));
    }
    return out_({ ok: false, err: 'op' });
  } finally { lock.releaseLock(); }
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  if (p.op === 'board') return out_(board_());
  return out_({ ok: true, app: 'car-games' });
}

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ---------- helpers ----------
function clean_(v, n) { v = String(v == null ? '' : v).slice(0, n); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function name_(v) { return clean_(String(v == null ? '' : v).replace(/\s+/g, ' ').trim(), 14); }
function code_(c) { c = String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]/g, ''); return c.length >= 4 && c.length <= 12 ? c : ''; }
function date_(v) { var t = new Date(v); return isNaN(t) ? new Date() : t; }
function sheet_(n) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(n);
  if (!sh) {
    sh = ss.insertSheet(n); sh.appendRow(HEAD[n]); sh.setFrozenRows(1);
    sh.getRange(1, CODE_COL[n], sh.getMaxRows(), 1).setNumberFormat('@');
  } else if (n === 'Plays' && sh.getLastColumn() < HEAD.Plays.length) {   // sheet from the first version
    sh.getRange(1, 5).setValue('Player code'); sh.getRange(1, 5, sh.getMaxRows(), 1).setNumberFormat('@');
  }
  return sh;
}
function values_(sh) { var v = sh.getDataRange().getValues(); v.shift(); return v; }
function findPlayer_(sh, c) {
  var v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]).toUpperCase() === c) return { row: i + 1, v: v[i] };
  return null;
}

// ---------- plays ----------
function plays_(rows) {
  var sh = sheet_('Plays');
  rows.slice(0, 50).forEach(function (r) {
    sh.appendRow([date_(r.at), name_(r.name), clean_(r.game, 30), clean_(r.device, 20), code_(r.code)]);
  });
  return { ok: true };
}

// ---------- players and codes ----------
function reg_(d) {
  var c = code_(d.code), n = name_(d.name);
  if (!c) return { ok: false, err: 'code' };
  if (!n) return { ok: false, err: 'name' };
  var sh = sheet_('Players');
  if (findPlayer_(sh, c)) return { ok: false, err: 'taken' };
  sh.appendRow([c, n, new Date(), new Date(), 0, 0, 0, '']);
  return { ok: true, code: c, name: n };
}
function restore_(d) {
  var c = code_(d.code), p = c && findPlayer_(sheet_('Players'), c);
  if (!p) return { ok: false, err: 'notfound' };
  return { ok: true, code: c, name: String(p.v[1]), points: +p.v[4] || 0, races: +p.v[5] || 0, wins: +p.v[6] || 0 };
}
function rename_(d) {
  var c = code_(d.code), n = name_(d.name), sh = sheet_('Players'), p = c && findPlayer_(sh, c);
  if (!p || !n) return { ok: false, err: 'notfound' };
  sh.getRange(p.row, 2).setValue(n);
  return { ok: true };
}

// ---------- races and points ----------
function race_(rows) {
  var R = sheet_('Races'), P = sheet_('Players'), past = values_(R), seen = {}, out = [];
  past.forEach(function (x) { seen[String(x[17])] = 1; });
  rows.slice(0, 20).forEach(function (r) {
    var id = String(r.id || '').slice(0, 60);
    if (!id || seen[id]) { out.push({ id: id, dup: true }); return; }
    var t = +r.time, laps = Math.max(1, Math.min(20, +r.laps | 0)), game = clean_(r.game, 20), track = clean_(r.track, 30);
    if (!(t > 0 && t < 36000) || !game || !track) { out.push({ id: id, err: 'bad' }); return; }
    var c = code_(r.code), nm = name_(r.name), online = !!r.online, place = Math.max(0, +r.place | 0);
    // earlier best times on the same game, track and lap count
    var pb = Infinity, rec = Infinity;
    past.forEach(function (x) {
      if (x[2] !== game || x[3] !== track || +x[10] !== laps) return;
      var tt = +x[11]; if (!(tt > 0)) return;
      if (tt < rec) rec = tt;
      if (c && String(x[5]).toUpperCase() === c && tt < pb) pb = tt;
    });
    var pp = 0, lp = 0, pbB = 0, rcB = 0;
    if (online && c && place >= 1) {
      pp = PLACE_PTS[place - 1] || 0; lp = laps * LAP_PT;
      if (pb < Infinity && t < pb) pbB = PB_PTS;
      if (t < rec) rcB = REC_PTS;
    }
    var pts = pp + lp + pbB + rcB;
    var row = [date_(r.at), clean_(r.session, 40), game, track, clean_(r.car, 12), c, nm, online ? 'yes' : 'no', place || '',
      Math.max(0, +r.players | 0) || '', laps, Math.round(t * 100) / 100, pp, lp, pbB, rcB, pts, id];
    R.appendRow(row); past.push(row); seen[id] = 1;
    if (c) {
      var p = findPlayer_(P, c);
      if (!p) { P.appendRow([c, nm || 'Player', new Date(), new Date(), 0, 0, 0, '']); p = findPlayer_(P, c); }
      var v = p.v, best = +v[7] || 0;
      P.getRange(p.row, 4, 1, 5).setValues([[new Date(),
        (+v[4] || 0) + pts,
        (+v[5] || 0) + (online ? 1 : 0),
        (+v[6] || 0) + (online && place === 1 ? 1 : 0),
        online && place >= 1 && (!best || place < best) ? place : (best || '')]]);
    }
    out.push({ id: id, pts: pts, pb: !!pbB, rec: !!rcB });
  });
  return { ok: true, results: out };
}

// ---------- leaderboards for the game ----------
function board_() {
  var players = values_(sheet_('Players')).filter(function (p) { return (+p[5] || 0) > 0; })
    .map(function (p) { return { name: String(p[1]), pts: +p[4] || 0, races: +p[5] || 0, wins: +p[6] || 0 }; })
    .sort(function (a, b) { return b.pts - a.pts || b.wins - a.wins || a.races - b.races; }).slice(0, 50);
  var races = values_(sheet_('Races')), groups = {}, sessions = {}, order = [];
  races.forEach(function (x) {
    var t = +x[11]; if (!(t > 0)) return;
    var key = x[2] + '|' + x[3] + '|' + x[10], g = groups[key] || (groups[key] = { game: x[2], track: x[3], laps: +x[10], top: {} });
    var who = String(x[5] || x[6]);          // best time per player (by code, or by name for players without one)
    if (!g.top[who] || t < g.top[who].time) g.top[who] = { name: String(x[6]), car: String(x[4]), time: t };
    if (x[7] === 'yes' && x[1]) {
      var s = sessions[x[1]];
      if (!s) { s = sessions[x[1]] = { id: String(x[1]), at: x[0], races: {}, tbl: {} }; order.push(s); }
      s.at = x[0]; s.races[String(x[17]).replace(/-[^-]*$/, '')] = 1;   // row id = <session>-r<race no>-<player>: count each race once
      var k = String(x[5] || x[6]), e = s.tbl[k] || (s.tbl[k] = { name: String(x[6]), pts: 0, wins: 0, races: 0 });
      e.pts += +x[16] || 0; e.races++; if (+x[8] === 1) e.wins++;
    }
  });
  var records = Object.keys(groups).map(function (k) {
    var g = groups[k], top = Object.keys(g.top).map(function (w) { return g.top[w]; }).sort(function (a, b) { return a.time - b.time; }).slice(0, 5);
    return { game: g.game, track: g.track, laps: g.laps, top: top };
  });
  var recent = order.sort(function (a, b) { return new Date(b.at) - new Date(a.at); }).slice(0, 8).map(function (s) {
    return { id: s.id, at: new Date(s.at).toISOString(), races: Object.keys(s.races).length,
      table: Object.keys(s.tbl).map(function (k) { return s.tbl[k]; }).sort(function (a, b) { return b.pts - a.pts || b.wins - a.wins; }) };
  });
  return { ok: true, at: new Date().toISOString(), players: players, records: records, sessions: recent };
}
