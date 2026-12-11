/**
 * ShowUp Score for Google Sheets.
 *
 * Adds a "ShowUp Score" menu to a sheet of applicants or attendees:
 *   - Score selected rows: writes tier, score, confidence and summary columns.
 *   - Record attendance for selected rows: posts attended / no_show from a check-in column.
 *   - Score new form responses automatically (optional trigger).
 *
 * Only the email, phone and NIC columns (and the check-in value) are sent.
 * The API URL and community key are kept in your user properties, never in
 * the sheet, so people you share the sheet with cannot see the key.
 */

var BATCH = 1000;
var OUT_COLUMNS = ['ShowUp tier', 'ShowUp score', 'ShowUp confidence', 'ShowUp summary'];
var RECORDED_COLUMN = 'ShowUp recorded';
var NAMES = {
  email: ['email', 'emailaddress', 'mail', 'emailid'],
  phone: ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'contactnumber', 'whatsapp', 'whatsappnumber', 'telephone'],
  nic: ['nic', 'nicnumber', 'nicno', 'nationalidentitycard', 'nationalidentitycardnumber', 'nationalid'],
  checkedIn: ['checkedin', 'checkin', 'checkedinstatus', 'attended', 'present', 'attendance']
};
var YES = ['yes', 'y', 'true', '1', 'x', 'checkedin', 'checked', 'attended', 'present'];
var NO = ['no', 'n', 'false', '0', '', 'notcheckedin', 'absent', 'noshow', 'notattended'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ShowUp Score')
    .addItem('Score selected rows', 'scoreSelectedRows')
    .addItem('Record attendance for selected rows', 'recordSelectedRows')
    .addSeparator()
    .addItem('Score new form responses automatically', 'installFormTrigger')
    .addItem('Stop scoring new form responses', 'removeFormTrigger')
    .addSeparator()
    .addItem('Settings', 'showSettings')
    .addToUi();
}

function onInstall() {
  onOpen();
}

// ---------------------------------------------------------------- settings

function showSettings() {
  var ui = SpreadsheetApp.getUi();
  var props = PropertiesService.getUserProperties();
  var url = ui.prompt('ShowUp Score: API URL', 'For example https://showup.example.org (current: ' + (props.getProperty('SHOWUP_URL') || 'not set') + ')', ui.ButtonSet.OK_CANCEL);
  if (url.getSelectedButton() !== ui.Button.OK) return;
  var key = ui.prompt('ShowUp Score: community key', 'Paste the key your maintainer gave you. It is stored in your user properties only.', ui.ButtonSet.OK_CANCEL);
  if (key.getSelectedButton() !== ui.Button.OK) return;
  var u = url.getResponseText().trim().replace(/\/$/, '');
  var k = key.getResponseText().trim();
  if (!/^https:\/\//.test(u) && !/^http:\/\/localhost/.test(u)) return ui.alert('The URL must start with https://');
  if (u) props.setProperty('SHOWUP_URL', u);
  if (k) props.setProperty('SHOWUP_KEY', k);
  ui.alert('Saved.');
}

function settings_() {
  var props = PropertiesService.getUserProperties();
  var url = props.getProperty('SHOWUP_URL');
  var key = props.getProperty('SHOWUP_KEY');
  if (!url || !key) throw new Error('Open ShowUp Score > Settings and add the API URL and your community key first.');
  return { url: url, key: key };
}

// ---------------------------------------------------------------- sheet helpers

function norm_(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

function columns_(headers) {
  var map = {};
  Object.keys(NAMES).forEach(function (kind) {
    for (var i = 0; i < headers.length; i++) {
      if (NAMES[kind].indexOf(norm_(headers[i])) >= 0) { map[kind] = i; break; }
    }
  });
  return map;
}

function ensureColumn_(sheet, headers, name) {
  var i = headers.indexOf(name);
  if (i >= 0) return i + 1;
  var col = sheet.getLastColumn() + 1;
  sheet.getRange(1, col).setValue(name).setFontWeight('bold');
  headers.push(name);
  return col;
}

function identifiers_(row, map) {
  var ids = {};
  ['email', 'phone', 'nic'].forEach(function (kind) {
    if (map[kind] === undefined) return;
    var v = String(row[map[kind]] == null ? '' : row[map[kind]]).trim();
    if (v) ids[kind] = v;
  });
  return ids;
}

/** Data rows (2..n) covered by the current selection. */
function selectedRows_(sheet) {
  var list = sheet.getActiveRangeList();
  var rows = {};
  (list ? list.getRanges() : []).forEach(function (r) {
    for (var i = r.getRow(); i <= r.getLastRow(); i++) if (i >= 2) rows[i] = true;
  });
  return Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
}

function post_(path, payload) {
  var s = settings_();
  for (var attempt = 0; attempt < 5; attempt++) {
    var res = UrlFetchApp.fetch(s.url + path, {
      method: 'post',
      contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + s.key },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    var code = res.getResponseCode();
    if (code === 429) {
      var wait = Number(res.getHeaders()['Retry-After'] || res.getHeaders()['retry-after'] || 30);
      Utilities.sleep(Math.min(wait, 60) * 1000);
      continue;
    }
    var body = {};
    try { body = JSON.parse(res.getContentText()); } catch (e) { /* not JSON */ }
    if (code >= 400) throw new Error('ShowUp Score API returned ' + code + ': ' + (body.error || 'request failed'));
    return body;
  }
  throw new Error('Rate limited. Try again later.');
}

// ---------------------------------------------------------------- scoring

function scoreSelectedRows() {
  var sheet = SpreadsheetApp.getActiveSheet();
  var rows = selectedRows_(sheet);
  if (!rows.length) return SpreadsheetApp.getUi().alert('Select the applicant rows to score (not the header).');
  var n = scoreRows_(sheet, rows);
  SpreadsheetApp.getActive().toast(n + ' rows scored. Use the tier to sort and prioritise; a person makes the final decision.', 'ShowUp Score', 8);
}

function scoreRows_(sheet, rows) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  var map = columns_(headers);
  if (map.email === undefined && map.phone === undefined && map.nic === undefined) throw new Error('No email, phone or NIC column found in row 1.');
  var outCols = OUT_COLUMNS.map(function (name) { return ensureColumn_(sheet, headers, name); });

  var applicants = [];
  rows.forEach(function (r) {
    var values = sheet.getRange(r, 1, 1, headers.length).getValues()[0];
    var ids = identifiers_(values, map);
    if (Object.keys(ids).length) { ids.ref = String(r); applicants.push(ids); }
    else writeScore_(sheet, r, outCols, ['', '', '', 'no email, phone or NIC']);
  });

  for (var i = 0; i < applicants.length; i += BATCH) {
    var body = post_('/api/v1/score/batch', { applicants: applicants.slice(i, i + BATCH) });
    body.results.forEach(function (res) {
      var r = Number(res.ref);
      if (res.error) writeScore_(sheet, r, outCols, ['', '', '', res.error]);
      else writeScore_(sheet, r, outCols, [res.tier, res.score, res.confidence, res.summary]);
    });
  }
  return applicants.length;
}

function writeScore_(sheet, row, cols, values) {
  for (var i = 0; i < cols.length; i++) sheet.getRange(row, cols[i]).setValue(values[i]);
}

// ---------------------------------------------------------------- attendance

function recordSelectedRows() {
  var ui = SpreadsheetApp.getUi();
  var sheet = SpreadsheetApp.getActiveSheet();
  var rows = selectedRows_(sheet);
  if (!rows.length) return ui.alert('Select the rows of people who were selected for the event (not the header).');

  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
  var map = columns_(headers);
  if (map.checkedIn === undefined) return ui.alert('No check-in column found in row 1 (for example "Checked in" with yes/no).');
  if (map.email === undefined && map.phone === undefined && map.nic === undefined) return ui.alert('No email, phone or NIC column found in row 1.');

  var idResp = ui.prompt('Event id', 'Letters, digits, "-", "_" or ".", for example devfest-2026', ui.ButtonSet.OK_CANCEL);
  if (idResp.getSelectedButton() !== ui.Button.OK) return;
  var dateResp = ui.prompt('Event date', 'YYYY-MM-DD', ui.ButtonSet.OK_CANCEL);
  if (dateResp.getSelectedButton() !== ui.Button.OK) return;
  var eventId = idResp.getResponseText().trim();
  var eventDate = dateResp.getResponseText().trim();
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(eventId)) return ui.alert('Invalid event id.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return ui.alert('Invalid date. Use YYYY-MM-DD.');

  var outCol = ensureColumn_(sheet, headers, RECORDED_COLUMN);
  var records = [];
  rows.forEach(function (r) {
    var values = sheet.getRange(r, 1, 1, headers.length).getValues()[0];
    var ids = identifiers_(values, map);
    var c = norm_(values[map.checkedIn]);
    var checked = YES.indexOf(c) >= 0 ? true : NO.indexOf(c) >= 0 ? false : null;
    if (!Object.keys(ids).length) return sheet.getRange(r, outCol).setValue('no email, phone or NIC');
    if (checked === null) return sheet.getRange(r, outCol).setValue('unknown check-in value');
    ids.ref = String(r);
    ids.event_id = eventId;
    ids.event_date = eventDate;
    ids.outcome = checked ? 'attended' : 'no_show';
    records.push(ids);
  });

  var recorded = 0;
  for (var i = 0; i < records.length; i += BATCH) {
    var body = post_('/api/v1/attendance/batch', { records: records.slice(i, i + BATCH) });
    recorded += body.counts.recorded;
    body.results.forEach(function (res) {
      sheet.getRange(Number(res.ref), outCol).setValue(res.error ? res.error : eventId + ': ' + records[res.index].outcome);
    });
  }
  ui.alert(recorded + ' of ' + rows.length + ' rows recorded for ' + eventId + '.');
}

// ---------------------------------------------------------------- form trigger

function installFormTrigger() {
  removeFormTrigger(true);
  ScriptApp.newTrigger('onFormSubmitScore').forSpreadsheet(SpreadsheetApp.getActive()).onFormSubmit().create();
  SpreadsheetApp.getUi().alert('New form responses will be scored as they arrive.');
}

function removeFormTrigger(quiet) {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onFormSubmitScore') ScriptApp.deleteTrigger(t);
  });
  if (quiet !== true) SpreadsheetApp.getUi().alert('Stopped scoring new form responses.');
}

function onFormSubmitScore(e) {
  var range = e && e.range;
  if (!range) return;
  scoreRows_(range.getSheet(), [range.getRow()]);
}
