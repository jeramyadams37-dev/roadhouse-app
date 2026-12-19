/* RoadHouse Overlay link card — injected, bundle untouched.
   Open: Android intent to installed Overlay, fallback = download.
   Download: stable GitHub Release asset URL (always latest). */
(function () {
  var PKG = "com.atothei.roadhouse.overlay.groq";
  var DL = "https://github.com/jeramyadams37-dev/roadhouse-overlay-groq/releases/latest/download/RoadHouse-Overlay.apk";
  var OPEN = "intent://#Intent;package=" + PKG +
    ";action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER" +
    ";S.browser_fallback_url=" + encodeURIComponent(DL) + ";end";
  var isAndroid = /Android/i.test(navigator.userAgent);

  var css = document.createElement("style");
  css.textContent =
    "#rh-overlay-fab{position:fixed;right:14px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:9998;" +
    "background:#1c1206;color:#f5b942;border:1px solid #f5b942;border-radius:999px;padding:10px 16px;" +
    "font:600 14px system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.45);cursor:pointer}" +
    "#rh-overlay-sheet{position:fixed;inset:auto 12px calc(84px + env(safe-area-inset-bottom)) 12px;z-index:9999;" +
    "background:#171310;color:#f3ede4;border:1px solid #3a2f22;border-radius:16px;padding:18px;" +
    "font:400 15px/1.45 system-ui,sans-serif;box-shadow:0 8px 32px rgba(0,0,0,.6);display:none}" +
    "#rh-overlay-sheet h3{margin:0 0 6px;font-size:18px;color:#f5b942}" +
    "#rh-overlay-sheet p{margin:0 0 14px;color:#cfc6b8}" +
    "#rh-overlay-sheet a{display:block;text-align:center;text-decoration:none;border-radius:12px;" +
    "padding:14px;margin:8px 0;font-weight:700}" +
    "#rh-ov-open{background:#f5b942;color:#1c1206}" +
    "#rh-ov-dl{background:transparent;color:#f5b942;border:1px solid #f5b942}" +
    "#rh-ov-close{background:none;border:none;color:#9a8f7d;width:100%;padding:8px;font-size:14px;cursor:pointer}";
  document.head.appendChild(css);

  var fab = document.createElement("button");
  fab.id = "rh-overlay-fab";
  fab.textContent = "🎙 Overlay";
  fab.setAttribute("aria-label", "RoadHouse Overlay: open or download");

  var sheet = document.createElement("div");
  sheet.id = "rh-overlay-sheet";
  sheet.innerHTML =
    "<h3>RoadHouse Overlay</h3>" +
    "<p>Voice offer checker for Spark, DoorDash &amp; Instacart: speaks base + tip + incentive + grand total, miles to store + delivery + total, and a take/skip verdict. Never auto-accepts. Android only.</p>" +
    (isAndroid
      ? '<a id="rh-ov-open" href="' + OPEN + '">Open Overlay</a>' +
        '<a id="rh-ov-dl" href="' + DL + '">Download Overlay (APK)</a>' +
        "<p style='font-size:13px'>First time? Download, install, open once — the tutorial walks you through setup and saving your stores.</p>"
      : "<p>Overlay is an Android app. Open RoadHouse on your Android phone to download it.</p>") +
    '<button id="rh-ov-close">Close</button>';

  function mount() {
    document.body.appendChild(fab);
    document.body.appendChild(sheet);
    fab.onclick = function () { sheet.style.display = "block"; fab.style.display = "none"; };
    document.getElementById("rh-ov-close").onclick = function () {
      sheet.style.display = "none"; fab.style.display = "block";
    };
  }
  if (document.body) mount();
  else document.addEventListener("DOMContentLoaded", mount);
})();
