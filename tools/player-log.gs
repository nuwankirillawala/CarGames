// Player log: receives a row each time someone starts a game and adds it to this Google Sheet.
// Setup (about 5 minutes, free):
//  1. Create a Google Sheet (any name). Extensions > Apps Script.
//  2. Replace the code there with this file. Save.
//  3. Deploy > New deployment > type "Web app". Execute as: Me. Who has access: Anyone. Deploy, allow access.
//  4. Copy the Web app URL (ends in /exec) into LOG_URL in app/src/main/assets/players.js, then push.
// Rows appear in the "Plays" tab: Time, Name, Game, Device.
function doPost(e) {
  var rows = [];
  try { rows = JSON.parse(e.postData.contents); } catch (err) { return ContentService.createTextOutput('bad'); }
  if (!Array.isArray(rows)) rows = [rows];
  var sh = sheet_(), lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    rows.slice(0, 50).forEach(function (r) {
      var t = new Date(r.at); if (isNaN(t)) t = new Date();
      sh.appendRow([t, clean_(r.name, 30), clean_(r.game, 30), clean_(r.device, 20)]);
    });
  } finally { lock.releaseLock(); }
  return ContentService.createTextOutput('ok');
}
function clean_(v, n) { v = String(v == null ? '' : v).slice(0, n); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Plays');
  if (!sh) { sh = ss.insertSheet('Plays'); sh.appendRow(['Time', 'Name', 'Game', 'Device']); sh.setFrozenRows(1); }
  return sh;
}
