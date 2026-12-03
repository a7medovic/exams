/* Results endpoint for every exam in this repo.
   It lives in the results Google Sheet (Extensions > Apps Script) and is deployed as a web app; its /exec URL is in ../config.js.
   After changing it: Deploy > Manage deployments > Edit (pencil) > Version: New version > Deploy, so the URL stays the same.

   Each exam writes to the tab named by its `exam` field (created on first use). Columns are found by their header,
   so they can be moved; missing ones are added at the end of row 1.

   One attempt per phone number per exam:
     GET  ?action=start&exam&name&phone&date&attempt
          registers the attempt when the doctor starts, or answers {taken: true} if that phone already has a row in the tab.
     POST {action: "submit", exam, attempt, name, phone, date, score, total, percent, missed, answers}
          fills in that attempt's row; a result from another attempt with the same phone is refused with {taken: true}.
   To let a doctor retake an exam, delete their row in its tab. */

var HEADERS = ["Timestamp", "Name", "Phone", "Date", "Status", "Score", "Out of", "Percent", "Missed", "Answers", "Attempt"];

function doGet(e) { return reply_((e && e.parameter) || {}); }

function doPost(e) {
  var d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) {}
  d.action = d.action || "submit"; // pages from before the one-attempt rule send no action
  return reply_(d);
}

function reply_(d) {
  var out, lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
    out = d.action === "start" ? start_(d) : d.action === "submit" ? submit_(d) : { ok: false, error: "unknown action" };
  } catch (err) {
    out = { ok: false, error: String(err) };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function start_(d) {
  var phone = normPhone_(d.phone), name = String(d.name || "").trim();
  if (!phone || !name || !d.attempt) return { ok: false, error: "name, phone and attempt are required" };
  var t = table_(d.exam), rows = rowsFor_(t, phone);
  if (mine_(rows, d.attempt)) return { ok: true }; // the same start sent twice
  if (rows.length) return { ok: false, taken: true };
  write_(t, 0, { Timestamp: new Date(), Name: name, Phone: "'" + phone, Date: d.date, Status: "Started", Attempt: d.attempt });
  return { ok: true };
}

function submit_(d) {
  var t = table_(d.exam), phone = normPhone_(d.phone);
  var v = { Timestamp: new Date(), Name: d.name, Date: d.date, Status: "Done", Score: d.score, "Out of": d.total,
            Percent: d.percent, Missed: d.missed, Answers: d.answers };
  if (!phone) { v.Level = d.level; write_(t, 0, v); return { ok: true }; } // page from before the one-attempt rule
  v.Phone = "'" + phone; v.Attempt = d.attempt;
  var rows = rowsFor_(t, phone), mine = mine_(rows, d.attempt);
  if (mine && mine.status === "Done") return { ok: true }; // the same result sent twice
  if (!mine && rows.length) return { ok: false, taken: true };
  write_(t, mine ? mine.row : 0, v);
  return { ok: true };
}

// The exam's tab and where each header is.
function table_(exam) {
  var ss = SpreadsheetApp.getActive(), name = String(exam || "Results").slice(0, 99);
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var last = sh.getLastColumn();
  var head = last ? sh.getRange(1, 1, 1, last).getValues()[0].map(String) : [];
  var missing = HEADERS.filter(function (h) { return head.indexOf(h) < 0; });
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
    if (!last) sh.setFrozenRows(1);
    head = head.concat(missing);
  }
  var col = {};
  head.forEach(function (h, i) { if (h && col[h] == null) col[h] = i; });
  return { sh: sh, head: head, col: col };
}

// Rows of this phone. Rows sent while the older script was live have it in Level as "Phone 01...".
function rowsFor_(t, phone) {
  var n = t.sh.getLastRow() - 1, out = [];
  if (n < 1) return out;
  t.sh.getRange(2, 1, n, t.head.length).getValues().forEach(function (r, i) {
    var lv = t.col.Level == null ? "" : String(r[t.col.Level]);
    var p = normPhone_(r[t.col.Phone]) || (/^Phone /.test(lv) ? normPhone_(lv) : "");
    if (p === phone) out.push({ row: i + 2, attempt: String(r[t.col.Attempt] || ""), status: String(r[t.col.Status] || "") });
  });
  return out;
}

function mine_(rows, attempt) {
  if (!attempt) return null;
  for (var i = 0; i < rows.length; i++) if (rows[i].attempt === String(attempt)) return rows[i];
  return null;
}

// Writes the given columns of one row (row 0 = a new row at the end). Text that Sheets would read as a formula is kept as text.
function write_(t, row, v) {
  var r = row || t.sh.getLastRow() + 1;
  Object.keys(v).forEach(function (k) {
    var x = v[k];
    if (t.col[k] == null || x == null || x === "") return;
    if (!(x instanceof Date) && typeof x !== "number") { x = String(x); if (/^[=+\-@]/.test(x)) x = "'" + x; }
    t.sh.getRange(r, t.col[k] + 1).setValue(x);
  });
}

// Same rule as normPhone in ../assets/quiz.js: digits only (Arabic-Indic too), +20 / 0020 Egyptian mobiles in local form.
function normPhone_(s) {
  var d = String(s == null ? "" : s)
    .replace(/[٠-٩۰-۹]/g, function (c) { return String(c.charCodeAt(0) & 15); })
    .replace(/\D/g, "");
  if (d.indexOf("00") === 0) d = d.slice(2);
  if (/^201\d{9}$/.test(d)) d = "0" + d.slice(2);
  return /^\d{8,15}$/.test(d) ? d : "";
}
