// Shared footer for every page in this repo. Include it at the end of <body>:
//   root pages:        <script src="footer.js"></script>
//   exam subfolders:   <script src="../footer.js"></script>
// To change the text or link, edit it here once and every page updates.
(function () {
  var style = document.createElement("style");
  style.textContent =
    ".site-footer{max-width:720px;margin:0 auto;padding:12px 16px 40px;text-align:center;font:500 .9rem system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--muted,#52656e)}" +
    ".site-footer a{color:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px}" +
    ".site-footer a:hover,.site-footer a:focus-visible{color:var(--accent,#0b6f7a)}";
  document.head.appendChild(style);
  var f = document.createElement("footer");
  f.className = "site-footer";
  var a = document.createElement("a");
  a.href = "https://eyadaty-app.web.app/";
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = "Made with love by A7medovic";
  f.appendChild(a);
  document.body.appendChild(f);
})();
