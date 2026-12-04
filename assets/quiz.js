/* Shared quiz engine. A page loads ../config.js, its own exam.js (window.EXAM), then this file.
   Results are posted to window.QUIZ_CONFIG.endpoint (Google Apps Script, source in apps-script/Code.gs)
   and land in the sheet tab named E.sheetTab.
   One attempt per doctor: the doctor starts with name + phone, the script refuses a phone that already has an
   attempt in that tab, and this browser keeps the attempt (answers, timer, result) so a reload resumes it instead of restarting. */
(function () {
  var E = window.EXAM, QUIZ = E.questions, N = QUIZ.length, L = "ABCDEFG";
  var EXAM_NAME = E.sheetTab || E.title, KEY = "quiz:" + EXAM_NAME;
  var $ = function (id) { return document.getElementById(id); };
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  [["preconnect", "https://fonts.googleapis.com"], ["preconnect", "https://fonts.gstatic.com", true],
   ["stylesheet", "https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap"]
  ].forEach(function (x) { var l = document.createElement("link"); l.rel = x[0]; l.href = x[1]; if (x[2]) l.crossOrigin = ""; document.head.appendChild(l); });

  var facts = '<li><b>' + N + '</b> questions</li><li><b>1</b> point each</li>' +
    (E.minutes ? '<li><b>' + E.minutes + '</b> minutes</li>' : "") + '<li><b>1</b> attempt only</li><li>Score and answer review at the end</li>';
  var rule = "You can take this exam only once. Your phone number is used to check that." +
    (E.minutes ? " Once you start, the timer keeps running even if you close the page." : "");

  document.body.insertAdjacentHTML("afterbegin",
    '<header class="band"><div class="band-in"><h1>' + esc(E.title) + '</h1>' +
    (E.subtitle ? '<p>' + esc(E.subtitle) + '</p>' : "") + (E.by ? '<div class="by">' + esc(E.by) + '</div>' : "") + '</div></header>' +
    '<main>' +
    '<section id="start" class="card"><ul class="facts">' + facts + '</ul>' +
    '<p class="banner hidden" id="closedMsg" role="status">This exam is closed right now. Please contact your instructor.</p>' +
    '<form id="infoForm" novalidate>' +
    '<label class="f" for="fName"><span>Full name</span><input id="fName" type="text" autocomplete="name" required></label>' +
    '<label class="f" for="fPhone"><span>Phone number</span><input id="fPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" placeholder="01xxxxxxxxx" required></label>' +
    '<p class="note">' + rule + '</p>' +
    '<p class="err" id="infoErr" role="alert"></p><button class="btn" id="startBtn" type="submit">Start the exam</button></form></section>' +
    '<section id="quiz" class="hidden">' +
    '<div class="topbar"><span>Question <b id="curNo">1</b> of <span id="totNo">' + N + '</span></span>' +
    '<span class="timer hidden" id="timer">Time left <b id="timerVal"></b></span>' +
    '<span><span id="ansNo">0</span> answered</span></div>' +
    '<div class="bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="' + N + '" id="pbar"><i id="pfill"></i></div>' +
    '<div class="card" id="qcard"></div>' +
    '<div class="nav"><button class="btn ghost" id="prevBtn" type="button">Previous</button><button class="btn" id="nextBtn" type="button">Next</button></div>' +
    '<details class="map"><summary>Jump to a question</summary><div class="grid" id="grid"></div></details></section>' +
    '<section id="result" class="hidden"><div class="card">' +
    '<div class="score"><div class="ring"><span id="sScore">0</span><small>/<span id="sTot">' + N + '</span></small></div><div class="pct" id="sPct"></div></div>' +
    '<p class="pct" id="saveMsg" role="status" style="margin:10px 0 0"></p><div id="timeBanner"></div>' +
    '<dl class="meta"><dt>Name</dt><dd id="rName"></dd><dt>Phone</dt><dd id="rPhone" dir="ltr"></dd><dt>Date</dt><dd id="rDate"></dd></dl>' +
    '<div class="tally" id="tally"></div>' +
    '<div class="actions"><button class="btn" id="copyBtn" type="button">Copy my result</button><button class="btn ghost hidden" id="resendBtn" type="button">Send again</button></div></div>' +
    '<div class="tabs" role="group" aria-label="Filter review"><button class="tab" data-f="all" aria-pressed="true" type="button">All</button>' +
    '<button class="tab" data-f="no" aria-pressed="false" type="button">Wrong</button><button class="tab" data-f="ok" aria-pressed="false" type="button">Correct</button></div>' +
    '<div id="review"></div></section></main>' +
    '<dialog id="dlgUn"><p id="unMsg" style="margin-top:0"></p><div class="actions" style="margin-top:8px"><button class="btn" id="unGo" type="button">Go to first unanswered</button><button class="btn ghost" id="unFinish" type="button">Finish anyway</button></div></dialog>' +
    '<dialog id="dlgZoom" class="zoom"><img id="zoomImg" alt=""><button class="btn" id="zoomClose" type="button">Close</button></dialog>');

  // The attempt. sent: null while sending, then "ok", "taken" (the script already has an attempt for this phone) or "fail".
  var ans = new Array(N).fill(null), cur = 0, info = { name: "", phone: "", date: "" }, attempt = "";
  var deadline = 0, tick = null, finished = false, timeUp = false, sent = null, filter = "all", busy = false, closedNow = false;

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify({ info: info, attempt: attempt, ans: ans, cur: cur, deadline: deadline, finished: finished, timeUp: timeUp, sent: sent })); } catch (e) {}
  }
  function load() { try { return JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { return null; } }

  function show(id) { ["start", "quiz", "result"].forEach(function (x) { $(x).classList.toggle("hidden", x !== id); }); window.scrollTo(0, 0); }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  // Digits only (Arabic-Indic digits too), and +20 / 0020 Egyptian mobiles in local form, so one phone always matches itself.
  // apps-script/Code.gs normalizes the same way.
  function normPhone(s) {
    var d = String(s || "").replace(/[٠-٩۰-۹]/g, function (c) { return String(c.charCodeAt(0) & 15); }).replace(/\D/g, "");
    if (d.indexOf("00") === 0) d = d.slice(2);
    if (/^201\d{9}$/.test(d)) d = "0" + d.slice(2);
    return d;
  }
  function newId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }

  function figure(it) {
    if (!it.img) return "";
    var src = (E.imgBase || "img/") + it.img + ".jpg";
    return '<button type="button" class="figure" data-zoom="' + src + '" aria-label="Enlarge image"><img src="' + src + '" alt="Ultrasound image for this question"></button>';
  }
  function tableHtml(t) {
    if (!t) return "";
    return '<div class="tbl"><table class="vals"><thead><tr>' + t.h.map(function (x) { return "<th>" + esc(x) + "</th>"; }).join("") + "</tr></thead><tbody><tr>" + t.r.map(function (x) { return "<td>" + esc(x) + "</td>"; }).join("") + "</tr></tbody></table></div>";
  }

  function renderQ() {
    var it = QUIZ[cur];
    var h = '<p class="qno">Q' + (cur + 1) + "</p>" + (it.section ? '<p class="sect">' + esc(it.section) + "</p>" : "") + figure(it) + (it.img ? '<p class="hint">Tap the image to enlarge it.</p>' : "") + tableHtml(it.table) +
      '<fieldset><legend>Question ' + (cur + 1) + ": " + esc(it.q) + '</legend><p class="qtext">' + esc(it.q) + '</p><div class="opts">';
    it.o.forEach(function (t, i) {
      h += '<label class="opt"><input type="radio" name="q" value="' + i + '"' + (ans[cur] === i ? " checked" : "") + '><span class="k">' + L[i] + '</span><span class="t">' + esc(t) + "</span></label>";
    });
    h += "</div></fieldset>";
    $("qcard").innerHTML = h;
    $("qcard").querySelectorAll("input[name=q]").forEach(function (r) { r.addEventListener("change", function () { ans[cur] = +r.value; updateTop(); save(); }); });
    updateTop(); save();
    $("prevBtn").disabled = cur === 0;
    $("nextBtn").textContent = cur === N - 1 ? "Finish" : "Next";
    window.scrollTo(0, 0);
  }
  function updateTop() {
    var done = ans.filter(function (x) { return x !== null; }).length;
    $("curNo").textContent = cur + 1; $("ansNo").textContent = done;
    $("pfill").style.width = (done / N * 100) + "%"; $("pbar").setAttribute("aria-valuenow", done);
    $("grid").innerHTML = ans.map(function (a, i) {
      return '<button type="button" class="chip' + (a !== null ? " done" : "") + (i === cur ? " cur" : "") + '" data-i="' + i + '" aria-label="Question ' + (i + 1) + (a !== null ? ", answered" : ", not answered") + '">' + (i + 1) + "</button>";
    }).join("");
  }
  $("grid").addEventListener("click", function (e) { var b = e.target.closest(".chip"); if (b) { cur = +b.dataset.i; renderQ(); } });

  function fmt(s) { return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0"); }
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }
  function updateTimer() {
    var left = Math.max(0, deadline - Date.now()), s = Math.ceil(left / 1000);
    $("timerVal").textContent = fmt(s);
    $("timer").classList.toggle("low", s <= 300);
    if (left <= 0) { finish(true); }
  }
  function runTimer() {
    stopTimer();
    if (!deadline) { $("timer").classList.add("hidden"); return; }
    $("timer").classList.remove("hidden");
    updateTimer(); if (!finished) tick = setInterval(updateTimer, 1000);
  }

  // The instructor can close and open an exam (admin page). The script refuses new doctors while it is closed;
  // this only tells the doctor early. No answer (offline, older script) counts as open, since the script checks again at start.
  function setClosed(v) {
    closedNow = v; $("closedMsg").classList.toggle("hidden", !v); $("startBtn").disabled = v || busy;
  }
  function checkStatus() {
    var cfg = window.QUIZ_CONFIG || {};
    if (!cfg.endpoint) return;
    fetch(cfg.endpoint + "?action=status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && Array.isArray(d.closed)) setClosed(d.closed.indexOf(EXAM_NAME) >= 0); })
      .catch(function () {});
  }

  // Ask the script to register this attempt. "taken" only when the script says this phone already has one;
  // "closed" when the instructor closed the exam;
  // no connection or the older script (which cannot answer) lets the doctor start: the script checks again when the result is sent.
  function register(c, id) {
    var cfg = window.QUIZ_CONFIG || {};
    if (!cfg.endpoint) return Promise.resolve("ok");
    var q = new URLSearchParams({ action: "start", exam: EXAM_NAME, name: c.name, phone: c.phone, date: c.date, attempt: id });
    var ctl = window.AbortController ? new AbortController() : null, t = ctl && setTimeout(function () { ctl.abort(); }, 20000);
    return fetch(cfg.endpoint + "?" + q, { cache: "no-store", signal: ctl ? ctl.signal : undefined })
      .then(function (r) { return r.json(); })
      .then(function (d) { return d && d.closed ? "closed" : d && d.taken ? "taken" : "ok"; })
      .catch(function () { return "ok"; })
      .then(function (r) { if (t) clearTimeout(t); return r; });
  }
  function begin(c, id) {
    info = c; attempt = id; ans = new Array(N).fill(null); cur = 0;
    finished = false; timeUp = false; sent = null;
    deadline = E.minutes ? Date.now() + E.minutes * 60000 : 0;
    show("quiz"); renderQ(); runTimer();
  }

  $("infoForm").addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy || closedNow) return;
    var n = $("fName").value.trim().replace(/\s+/g, " "), p = normPhone($("fPhone").value), btn = $("startBtn");
    if (n.length < 3) { $("infoErr").textContent = "Enter your full name."; $("fName").focus(); return; }
    if (!/^\d{8,15}$/.test(p)) { $("infoErr").textContent = "Enter a valid phone number."; $("fPhone").focus(); return; }
    $("infoErr").textContent = "";
    var c = { name: n, phone: p, date: today() }, id = newId();
    busy = true; btn.disabled = true; btn.textContent = "Checking...";
    register(c, id).then(function (r) {
      busy = false; btn.disabled = closedNow; btn.textContent = "Start the exam";
      if (r === "closed") { setClosed(true); return; }
      if (r === "taken") { $("infoErr").textContent = "This phone number has already been used for this exam. Each doctor can take it only once. If this is a mistake, contact your instructor."; return; }
      begin(c, id);
    });
  });
  $("prevBtn").addEventListener("click", function () { if (cur > 0) { cur--; renderQ(); } });
  $("nextBtn").addEventListener("click", function () {
    if (cur < N - 1) { cur++; renderQ(); return; }
    var un = ans.map(function (a, i) { return a === null ? i + 1 : null; }).filter(Boolean);
    if (un.length) {
      $("unMsg").textContent = "You have not answered " + (un.length === 1 ? "question " : "questions ") + un.join(", ") + ". Unanswered questions score 0.";
      $("dlgUn").showModal();
    } else finish(false);
  });
  $("unGo").addEventListener("click", function () { $("dlgUn").close(); cur = ans.findIndex(function (a) { return a === null; }); renderQ(); });
  $("unFinish").addEventListener("click", function () { $("dlgUn").close(); finish(false); });

  function scoreNow() { return ans.reduce(function (s, a, i) { return s + (a === QUIZ[i].a ? 1 : 0); }, 0); }
  function finish(late) {
    if (finished) return;
    finished = true; timeUp = late; sent = null; stopTimer();
    if ($("dlgUn").open) $("dlgUn").close();
    save(); showResult(); sendResult();
  }
  function showResult() {
    var s = scoreNow(), sk = ans.filter(function (a) { return a === null; }).length, wrong = N - s - sk;
    $("sScore").textContent = s; $("sTot").textContent = N; $("sPct").textContent = Math.round(s / N * 100) + "% correct";
    $("rName").textContent = info.name; $("rPhone").textContent = info.phone; $("rDate").textContent = info.date;
    $("tally").innerHTML = '<span class="pill g">' + s + ' correct</span><span class="pill b">' + wrong + ' wrong</span>' + (sk ? '<span class="pill s">' + sk + " unanswered</span>" : "");
    $("timeBanner").innerHTML = timeUp ? '<p class="banner">Time is up. Your answers were submitted automatically.</p>' : "";
    filter = "all"; document.querySelectorAll(".tab").forEach(function (t) { t.setAttribute("aria-pressed", t.dataset.f === "all"); });
    renderReview(); sentMsg(); show("result");
  }
  function sentMsg() {
    var cfg = window.QUIZ_CONFIG || {};
    $("saveMsg").textContent = !cfg.endpoint ? "" :
      sent === "ok" ? "Your result was sent to your instructor." :
      sent === "closed" ? "This exam was closed before your result could be saved. Use Copy my result and send it to your instructor." :
      sent === "taken" ? "This phone number already has an attempt recorded for this exam, so this result was not saved." :
      sent === "fail" ? "We could not confirm that your result was received. Tap Send again, or use Copy my result and send it to your instructor." :
      "Sending your result...";
    $("resendBtn").classList.toggle("hidden", sent !== "fail");
  }
  function sendResult() {
    var cfg = window.QUIZ_CONFIG || {};
    if (!cfg.endpoint) return;
    var s = scoreNow();
    var payload = { action: "submit", exam: EXAM_NAME, attempt: attempt, name: info.name, phone: info.phone,
      level: "Phone " + info.phone, // only read by the older script, which has a Level column and no Phone column
      date: info.date, score: s, total: N, percent: Math.round(s / N * 100),
      missed: ans.map(function (a, i) { return a !== QUIZ[i].a ? (i + 1) : null; }).filter(Boolean).join(", "),
      answers: ans.map(function (a) { return a === null ? "-" : L[a]; }).join("") };
    sent = null; sentMsg();
    fetch(cfg.endpoint, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(payload) })
      .then(function (r) { return r.ok ? r.text() : Promise.reject(r.status); })
      .then(function (t) { var d = null; try { d = JSON.parse(t); } catch (e) {} sent = d && d.closed ? "closed" : d && d.taken ? "taken" : d && d.ok === false ? "fail" : "ok"; })
      .catch(function () { sent = "fail"; })
      .then(function () { save(); sentMsg(); });
  }
  $("resendBtn").addEventListener("click", sendResult);
  function renderReview() {
    var h = "";
    QUIZ.forEach(function (it, i) {
      var a = ans[i], st = a === null ? "sk" : (a === it.a ? "ok" : "no");
      if (filter !== "all" && filter !== st) return;
      var label = st === "ok" ? "CORRECT" : st === "no" ? "WRONG" : "NOT ANSWERED";
      h += '<article class="card rev ' + st + '"><p class="status">Q' + (i + 1) + " &middot; " + label + "</p>" + (it.section ? '<p class="sect">' + esc(it.section) + "</p>" : "") + figure(it) + tableHtml(it.table) + '<p class="qtext">' + esc(it.q) + "</p>";
      it.o.forEach(function (t, j) {
        var cls = "", tag = "";
        if (j === it.a) { cls = " right"; tag = (a === j) ? "Your answer, correct" : "Correct answer"; }
        else if (j === a) { cls = " wrong"; tag = "Your answer"; }
        h += '<div class="ropt' + cls + '"><span class="k">' + L[j] + "</span><span>" + esc(t) + '</span><span class="tag">' + tag + "</span></div>";
      });
      h += "</article>";
    });
    $("review").innerHTML = h || '<div class="card">Nothing to show in this filter.</div>';
  }
  document.querySelectorAll(".tab").forEach(function (t) {
    t.addEventListener("click", function () {
      filter = t.dataset.f; document.querySelectorAll(".tab").forEach(function (x) { x.setAttribute("aria-pressed", x === t); }); renderReview();
    });
  });

  function toast(m) { var t = document.createElement("div"); t.className = "toast"; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2200); }
  $("copyBtn").addEventListener("click", async function () {
    var s = scoreNow();
    var wrongList = ans.map(function (a, i) { return a !== QUIZ[i].a ? "Q" + (i + 1) : null; }).filter(Boolean).join(", ") || "none";
    var txt = E.title + "\nName: " + info.name + "\nPhone: " + info.phone + "\nDate: " + info.date + "\nScore: " + s + "/" + N + " (" + Math.round(s / N * 100) + "%)\nMissed or unanswered: " + wrongList;
    try { await navigator.clipboard.writeText(txt); toast("Result copied"); } catch (e) { toast("Copy is blocked here. Take a screenshot instead."); }
  });

  document.addEventListener("click", function (e) {
    var f = e.target.closest("[data-zoom]");
    if (f) { $("zoomImg").src = f.dataset.zoom; $("dlgZoom").showModal(); }
  });
  $("zoomClose").addEventListener("click", function () { $("dlgZoom").close(); });
  $("dlgZoom").addEventListener("click", function (e) { if (e.target === $("dlgZoom")) $("dlgZoom").close(); });

  document.addEventListener("keydown", function (e) {
    if ($("quiz").classList.contains("hidden") || document.querySelector("dialog[open]") || (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== "radio")) return;
    var k = e.key.toUpperCase(), i = L.indexOf(k);
    if (k.length === 1 && i >= 0 && i < QUIZ[cur].o.length) { ans[cur] = i; renderQ(); }
  });

  // Coming back to the page: show the result of a finished attempt, or resume the one in progress (the timer kept running).
  var was = load();
  if (was && was.info && was.info.phone && Array.isArray(was.ans) && was.ans.length === N) {
    info = was.info; attempt = was.attempt || ""; ans = was.ans; cur = Math.min(Math.max(was.cur | 0, 0), N - 1);
    deadline = was.deadline || 0; finished = !!was.finished; timeUp = !!was.timeUp; sent = was.sent || null;
    if (finished) { showResult(); if (sent === null) sendResult(); }
    else if (deadline && Date.now() >= deadline) finish(true);
    else { show("quiz"); renderQ(); runTimer(); }
  } else checkStatus();
})();
