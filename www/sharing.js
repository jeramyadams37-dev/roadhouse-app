/* RoadHouse location features panel — Phase 3 stub UI, Phase 4
   additions (general push-token registration + in-panel map).
   Additive injected script, bundle untouched — same pattern as
   overlay-link.js. Talks to the real backend POST /actions
   protocol (location.mjs, Phases 1-3). Identity comes from the
   app's own on-device account store (roadhouse.auth.v1 ->
   sessionDriverId). Earnings / mileage / tax data are never read
   or sent here.

   Covers ALL Phase 1+2 features: consent, friends + fleet share
   toggles with precision, share session (start / End Now / pause /
   resume / two-step extend), Who can see me, Who viewed me,
   home-zone setting, SOS (press-and-hold) + SOS friends picker,
   check-in timer, help pins, hazard pins (all categories, crowd
   confirm/clear), trip share, ETA share, parked-car pin
   (ON-DEVICE localStorage only — never sent anywhere), and the
   mechanics + tow directory (price menus, job pins, job messages,
   job status, reviews, self-listing + availability).

   Viewer points render as a LIST with coordinates links, and
   (Phase 4) on an in-panel MAP: the bundled Meta map runtime
   (assets-maps/hatch-maps.js + map_helpers.js, copied locally —
   no third-party map library or tiles are loaded) mounted via
   MapHelpers.mountMap over exactly the points the existing
   actions already returned. Where the map control cannot run
   (e.g. inside the Capacitor shell), its onUnavailable callback
   leaves the list as the view — list-only fallback, no new
   location exposure. Full map integration in the REAL app
   source is still the builder-route item in PHASE1-NOTES.md.

   Tour + How-To (Dec 20, 2026): a step-by-step guided tour
   (TOUR_STEPS) and a permanent How-To section (HOWTO cards,
   plus Your safety / Your privacy) — see the block above
   mainUi(). First-visit tour prompt fires once only.

   Phase 4 push: the panel registers this device's FCM token
   with locRegisterPushToken (general registration, keyed by
   driverId — no fleet membership needed) whenever a token is
   available: one the native shell hands over via
   window.rhLocSetPushToken(token), one already granted through
   the Capacitor PushNotifications plugin, or one stored from an
   earlier registration. The stub never prompts for permission
   itself; without a token the poll drain above stays the path. */
(function () {
  "use strict";
  var FALLBACK_API = "https://roadhouse-backend-2dda4nvcwq-uc.a.run.app";
  var CONSENT_VERSION = "v1-draft-2026-12-20";
  var apiBase = FALLBACK_API;
  var driverId = null, displayName = "";
  var watchId = null, sharing = false;
  var MECH_SERVICES = ["flat-tire", "battery", "lockout", "fuel", "belt-hose",
    "alternator-starter", "brakes", "diagnostics", "tow-decision", "other"];
  var TOW_SERVICES = ["flatbed-tow", "winch-out", "long-distance-tow", "lockout",
    "fuel", "jump", "tire-change"];
  var HAZARDS = ["hazard", "closure", "construction", "safety", "accident",
    "debris", "police", "flooding", "ice", "closed-drive-thru"];
  var sosSel = {}, ciFriends = {}, ciFleets = {}, listServices = {};

  function auth() {
    try {
      var raw = localStorage.getItem("roadhouse.auth.v1");
      if (!raw) return;
      var a = JSON.parse(raw);
      driverId = a.sessionDriverId || null;
      var me = (a.accounts || []).filter(function (x) { return x.id === driverId; })[0];
      displayName = me ? (me.displayName || me.username || "") : "";
    } catch (e) { /* signed out */ }
  }
  function act(action, args) {
    args = args || {};
    if (driverId && !args.driverId) args.driverId = driverId;
    return fetch(apiBase + "/actions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: action, args: args, actionCallId: "sh" + Date.now() + Math.random().toString(36).slice(2, 7) })
    }).then(function (r) {
      return r.json().then(function (j) {
        if (r.status !== 200) throw new Error(j.error || ("HTTP " + r.status));
        return j.data;
      });
    });
  }
  function el(tag, css, text) {
    var n = document.createElement(tag);
    if (css) n.style.cssText = css;
    if (text != null) n.textContent = text;
    return n;
  }
  function lsGet(k, dflt) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } }
  function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var BTN = "display:block;width:100%;margin:6px 0;padding:12px;border:0;border-radius:10px;font-size:16px;min-height:48px;cursor:pointer;";
  var BTN2 = "display:inline-block;margin:4px 4px 4px 0;padding:9px 12px;border:0;border-radius:8px;font-size:14px;min-height:40px;cursor:pointer;";
  var INP = "width:100%;padding:10px;font-size:16px;border-radius:8px;border:1px solid #888;box-sizing:border-box;margin:4px 0;";
  var panel, body;

  function line(t) { body.appendChild(el("div", "margin:6px 0;font-size:14px;line-height:1.35;", t)); }
  function err(t) { body.appendChild(el("div", "margin:6px 0;font-size:14px;color:#ff9c9c;", t)); }
  function head(t) { body.appendChild(el("div", "margin-top:16px;font-weight:700;font-size:16px;border-top:1px solid #3a4a3f;padding-top:10px;", t)); }
  function btn(label, color, fn) { var b = el("button", BTN + "background:" + color + ";color:#fff;", label); b.onclick = fn; body.appendChild(b); return b; }
  function mapsLink(lat, lng, label) {
    var a = el("a", "color:#8fd18f;font-size:14px;", label || "Open in Maps");
    a.href = "https://www.google.com/maps?q=" + lat + "," + lng;
    a.target = "_blank"; a.rel = "noopener";
    return a;
  }
  var mapPts = [];
  function pointRow(name, lat, lng, sub) {
    // Every point the panel renders from an existing action's
    // response is also collected for the Phase 4 map — same
    // coordinates, no extra fetch, no extra exposure.
    if (typeof lat === "number" && typeof lng === "number")
      mapPts.push({ name: String(name), lat: lat, lng: lng });
    var d = el("div", "margin:6px 0;font-size:14px;line-height:1.4;");
    d.appendChild(document.createTextNode(name + " — " + lat.toFixed(4) + ", " + lng.toFixed(4) + (sub ? " · " + sub : "") + " "));
    d.appendChild(mapsLink(lat, lng));
    body.appendChild(d);
  }

  /* -------- Phase 4: general push-token registration -------- */
  function registerPushToken(token, platform) {
    if (!token || !driverId) return;
    lsSet("rh.loc.pushToken", token);
    act("locRegisterPushToken", { token: token, platform: platform || "" }).catch(function () {});
  }
  // Native-shell hook: the app shell calls this with the device
  // token whenever it (re)registers with FCM.
  window.rhLocSetPushToken = function (token, platform) { registerPushToken(token, platform); };
  function tryRegisterPushToken() {
    if (!driverId) return;
    var stored = lsGet("rh.loc.pushToken", null);
    if (stored) { registerPushToken(stored); return; }
    try {
      var P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.PushNotifications;
      if (!P || !P.addListener) return;
      P.addListener("registration", function (tok) {
        if (tok && tok.value)
          registerPushToken(tok.value, (window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : ""));
      });
      // Register ONLY if permission was already granted (the real
      // app asks); the stub never prompts on its own.
      if (P.checkPermissions && P.register) {
        P.checkPermissions().then(function (r) {
          if (r && r.receive === "granted") P.register();
        }).catch(function () {});
      }
    } catch (e) { /* web/PWA context — poll drain remains */ }
  }

  /* -------- Phase 4: in-panel map (Meta runtime, local) -------- */
  var mapRuntimeState = 0; // 0 idle, 1 loading, 2 ready, 3 failed
  function loadMapRuntime(cb) {
    if (window.MapHelpers && window.HatchMaps) { mapRuntimeState = 2; cb(true); return; }
    if (mapRuntimeState === 3) { cb(false); return; }
    if (mapRuntimeState === 1) { setTimeout(function () { loadMapRuntime(cb); }, 300); return; }
    mapRuntimeState = 1;
    var link = document.createElement("link");
    link.rel = "stylesheet"; link.href = "assets-maps/hatch-maps.css";
    document.head.appendChild(link);
    var files = ["assets-maps/hatch-maps.js", "assets-maps/map_helpers.js"];
    (function next(i) {
      if (i >= files.length) {
        var ok = !!(window.MapHelpers && window.HatchMaps);
        mapRuntimeState = ok ? 2 : 3;
        cb(ok);
        return;
      }
      var s = document.createElement("script");
      s.src = files[i];
      s.onload = function () { next(i + 1); };
      s.onerror = function () { mapRuntimeState = 3; cb(false); };
      document.head.appendChild(s);
    })(0);
  }
  function showMap(container) {
    if (!mapPts.length) { err("No points to put on the map yet."); return; }
    container.style.height = "320px";
    loadMapRuntime(function (ok) {
      if (!ok) {
        container.style.height = "auto";
        err("Map unavailable here — the list still shows every point.");
        return;
      }
      try {
        var places = mapPts.map(function (p) { return { name: p.name, lat: p.lat, lng: p.lng }; });
        var handle = window.MapHelpers.mountMap(container, { places: places, baseStyle: "light" }, function () {
          container.style.height = "auto";
          err("Map unavailable here — the list still shows every point.");
        });
        if (!handle) container.style.height = "auto";
      } catch (e) {
        container.style.height = "auto";
        err("Map unavailable here — the list still shows every point.");
      }
    });
  }
  function withPos(cb) {
    if (!navigator.geolocation) { err("No GPS on this device"); return; }
    navigator.geolocation.getCurrentPosition(cb, function (e) { err("GPS: " + e.message); },
      { enableHighAccuracy: true, timeout: 10000 });
  }
  function speedOf(pos) { return pos.coords.speed ? pos.coords.speed * 2.23694 : 0; }

  function render() {
    body.innerHTML = "";
    mapPts = [];
    if (!driverId) { line("Sign in to RoadHouse first, then reopen this panel."); return; }
    line("Signed in as " + (displayName || driverId));
    tourEntry();
    tryRegisterPushToken();
    act("locMyConsent", {}).then(function (r) {
      if (!r.consent) {
        line("Location sharing is OFF. Before it can turn on: you choose exactly who sees you (befriended drivers or your fleet — never the public), you can stop instantly, and RoadHouse is not an emergency service — call 911 in an emergency.");
        btn("I understand — enable sharing setup", "#2e7d32", function () {
          act("locRecordConsent", { version: CONSENT_VERSION, appVersion: "phase3-stub" })
            .then(render).catch(function (e) { err(e.message); });
        });
        return;
      }
      mainUi();
    }).catch(function (e) { err("Backend: " + e.message); });
  }

  /* ================= Guided tour + How-To (Dec 20, 2026) ======
     Jeramy's requirement: the tour must really DETAIL and INFORM,
     with clear, easy how-to steps in plain driver language (the
     legal wording stays in the consent screens, not here).
     - "❓ How it works / Take the tour" entry sits at the TOP of
       the panel (added in render(), before everything else).
     - First visit only: a one-time banner offers the tour.
       Dismiss it once and it never comes back (rh.loc.tourPrompted).
     - The tour is one step per screen: headline + 2-3 plain
       sentences + the REAL button named, with a "Show me the
       button" action that hides the tour card, scrolls to that
       button in the panel and flashes it, then brings the tour
       back. Next / Back / Skip + progress dots throughout.
     - The permanent How-To section (howToUi, top of mainUi) is
       one expandable card per feature with numbered steps, plus
       "Your safety" and "Your privacy" cards. */
  var TOUR_STEPS = [
    { icon: "👋", title: "Welcome to RoadHouse Sharing",
      text: "Sharing lets drivers you trust see where you are while you're out working — your fleet, or drivers you've befriended here. Nothing is on until you turn it on, and you stay in control the whole time.",
      target: null },
    { icon: "🔒", title: "Only your people — never public",
      text: "There are no public pins and no strangers on a map. Only befriended drivers you've switched on, and fleets you've switched on, can ever see you. If somebody isn't on your list, they see nothing.",
      target: "Who can see me right now" },
    { icon: "🎯", title: "You pick how exact",
      text: "For each friend you choose Approximate (they see the general area, about a mile) or Exact (they see your real spot). Fleets are exact by default, friends approximate — and you can change either one any time.",
      target: "Precision for" },
    { icon: "🏠", title: "Your home zone stays private",
      text: "Set a home zone of about a mile around your house. Inside it, nobody ever sees your exact spot — viewers just see the area marked private, so your home address stays yours.",
      target: "Set home zone to where I am now" },
    { icon: "⏱️", title: "Sharing runs on a clock",
      text: "A sharing session lasts 3 hours. You'll get a reminder before it ends, and at 3 and a half hours it stops on its own — no selection, no sharing. Need longer? Extend it with the extend button: tap once, then tap again to confirm, so it never happens by accident.",
      target: "Extend +2.5 hours" },
    { icon: "🛑", title: "End Now — anytime, instantly",
      text: "The same big button that starts sharing becomes End Now while you're sharing. One tap and your location point is deleted and everyone loses sight of you — no waiting, no asking anyone.",
      target: "End now" },
    { icon: "👀", title: "See who looked at your location",
      text: "RoadHouse keeps a list of who viewed your location, when, and how exact it was. If a name on that list ever surprises you, turn their sharing off or block them — blocking cuts their access instantly.",
      target: "Who viewed my location" },
    { icon: "🚨", title: "SOS — help from your people, fast",
      text: "Press and hold the red SOS button and your exact location goes once to your fleet and the SOS friends you picked. Sent it by mistake? Tap “I'm OK” to call it off. In real danger always call 911 first — RoadHouse is not an emergency service.",
      target: "HOLD FOR SOS" },
    { icon: "✅", title: "Check-in timer — a quiet safety net",
      text: "Start the timer and RoadHouse asks you to tap “I'm OK” every 30 minutes (you can change the timing). Miss a check-in and, after a 10-minute grace period, your chosen friends or fleet get an alert with your last shared spot. Nobody — not even a fleet owner — can make you run it.",
      target: "Start check-in timer" },
    { icon: "⚠️", title: "Hazard pins — drivers warning drivers",
      text: "See a closure, debris, ice, or a wreck? Drop a hazard pin where you are (parked — the app won't let you do it while moving). Other drivers nearby tap “Still there” or “It's clear”, and pins that are cleared or expire come down on their own.",
      target: "Drop hazard pin where I am" },
    { icon: "🆘", title: "Help pins — a jump, a tire, a gallon of fuel",
      text: "Broken down? Drop a help pin — only your friends and fleet can see it. When somebody offers help and you accept them, they alone get your exact vehicle spot. The pin dies on its own after 2 hours, or end it the moment you're rolling.",
      target: "Drop help pin where my vehicle is" },
    { icon: "🔧", title: "Mechanics & tow — verified help",
      text: "The directory lists mobile mechanics and tow operators who carry the badge “ID, business & insurance verified”. Established businesses earn it with their business website and reviews — no background check. New and individual operators earn it with ID, business and insurance checks plus a background check. Share a breakdown pin with ONE of them, message inside the app, and follow their “on my way / arrived / done” updates. You pay them directly; RoadHouse just makes the connection.",
      target: "Find verified help near me" },
    { icon: "🚗", title: "Parked-car pin — only on your phone",
      text: "Big lot, long day? Save where you parked. That pin never leaves this phone — it's not uploaded, not shared, not logged. It stays until you clear it or save a new one.",
      target: "Save where I parked" },
    { icon: "🧭", title: "Trip share & ETA share",
      text: "Trip share lets signed-in friends or fleet you've enabled follow just one trip, then it dies at the trip's end — links don't work for anyone else. In a hurry? ETA share sends only “about 12 minutes away”, figured on your phone — no location goes anywhere at all.",
      target: "Start a trip share" },
    { icon: "✅", title: "You're in control",
      text: "Quick recap: you choose who, you choose how exact, it stops on its own, and End Now always works. RoadHouse stores no route history — just your current point while you share, deleted when the session ends — and your location is never sold. Now you're ready.",
      target: null }
  ];
  var HOWTO = [
    { title: "📍 How to share your location", steps: [
      "Open the 📍 Sharing panel (the green pill, bottom right).",
      "First time only: read the short explanation and tap “I understand — enable sharing setup”.",
      "Under “Befriended drivers & fleets”, switch on each friend or fleet you want to see you.",
      "Tap “Start sharing (3 hours)”. Your session runs 3 hours, reminds you before it ends, and hard-stops at 3.5 hours.",
      "Tap “End now” whenever you're done — your point is deleted on the spot."] },
    { title: "👥 How to choose who sees you (friends & fleets)", steps: [
      "To add a friend: type their Driver ID under “Befriended drivers & fleets” and tap “Send friend request”. They must accept — nobody can add you one-way.",
      "Tap a friend's “Share with…” button to switch sharing on or off for just that person.",
      "Tap the “Precision for…” button under a friend to switch them between Approximate and Exact.",
      "Fleets work the same way: one tap on the fleet button switches it on or off.",
      "Check the live answer any time with “Who can see me right now”."] },
    { title: "🏠 How to set your home zone", steps: [
      "Stand at home (or wherever you want the private circle) and tap “Set home zone to where I am now”.",
      "The zone is about a mile wide and is stored on this phone.",
      "Start (or restart) sharing — inside the zone, viewers see only the private area, never your exact spot.",
      "Changed your mind? Tap “Clear home zone”."] },
    { title: "⏱️ How to extend a session", steps: [
      "While sharing, tap “Extend +2.5 hours (tap, then confirm)”.",
      "The button changes to “Tap again to CONFIRM extension” — tap it a second time.",
      "That two-tap rule is on purpose: an extension can never happen from one stray touch, and everyone who can see you is told."] },
    { title: "🚨 How to send an SOS", steps: [
      "Pick your SOS friends first: under the SOS heading, tap the “SOS:” buttons for the friends who should get your alerts (your fleet always gets them).",
      "In trouble: press and HOLD the red “HOLD FOR SOS” button for a full second until it says your SOS was sent.",
      "Your exact location goes once to those people — it does not start a sharing session.",
      "Safe again, or sent it by accident? Tap “I'm OK — cancel my SOS (false alarm)” so everyone knows.",
      "In real danger, call 911 first. RoadHouse is not an emergency service."] },
    { title: "✅ How to use the check-in timer", steps: [
      "Under “Check-in timer”, set how often you'll check in (30 minutes is the standard) and the grace period (10 minutes).",
      "Tap the friends and/or fleets who should be alerted if you miss one.",
      "Tap “Start check-in timer”.",
      "Each time it asks, tap “✅ I'm OK — check in”. That's the whole job.",
      "Miss one? After the grace period your people get an alert with your last shared spot. Tap “Stop check-in timer” when you no longer need it."] },
    { title: "⚠️ How to drop & confirm hazard pins", steps: [
      "Park first — hazard pins are locked out while you're moving, for your safety.",
      "Pick the type (closure, accident, debris, ice, police, flooding…) under “Hazard pins”.",
      "Tap “Drop hazard pin where I am”.",
      "Driving past someone else's pin? Tap “Show hazard pins”, then “Still there” if it's real or “It's clear” if it's gone. Enough “clear” votes take a pin down.",
      "Pins also expire on their own, so the map never fills with old news."] },
    { title: "🆘 How to ask for help (help pin)", steps: [
      "Under “Help pins”, pick what you need: jump, tire, or fuel — and add a short note if it helps.",
      "Tap “Drop help pin where my vehicle is”. Only your friends and fleet can see it, and only roughly until you accept someone.",
      "When offers come in, they're listed under your pin. Tap “Accept help from…” for the one you want — only that person gets your exact vehicle spot.",
      "Tap “End my help pin” when you're rolling again. It also expires by itself after 2 hours."] },
    { title: "🤝 How to offer help to another driver", steps: [
      "Tap “Show help pins near me” to see requests from your friends and fleet.",
      "Tap “Offer to help with pin #…” on the one you can handle.",
      "Wait for the driver to accept you — that's when their exact vehicle spot opens to you, and only to you.",
      "Head over, help out, done. The pin closes when they end it."] },
    { title: "🔧 How to get a mechanic or tow truck", steps: [
      "Tap “Find verified help near me” under “Mobile mechanics & tow”.",
      "Look for the badge: “ID, business & insurance verified”. An established business earns it with its website and reviews; a new or individual operator earns it with ID, business and insurance checks plus a background check. Prices on a profile are set by the mechanic/tow operator themselves.",
      "Tap “Share my breakdown pin with…” on the one you pick. Only that business gets your vehicle spot.",
      "Message them right here in the app (your real number is never shown), and watch for “on my way”, “arrived”, “done”.",
      "When the job's done, tap “End job pin”. You can leave a review after a real job."] },
    { title: "🧭 How to share a trip or an ETA", steps: [
      "Trip share: tap “Start a trip share (signed-in friends/fleet only)”. Only drivers you've enabled, signed in, can open it — forwarding the token to a stranger does nothing.",
      "End it any time with “End trip share”, or let it die at its set end.",
      "ETA share: type the minutes (work it out on your phone — a maps app can tell you) and tap “Send ETA share”.",
      "ETA share sends the minutes and a label only. No location leaves your phone, ever."] },
    { title: "🚗 How to save where you parked", steps: [
      "Tap “Save where I parked” under “Parked-car pin”.",
      "When you need it, open this panel — the pin is listed with an “Open in Maps” link.",
      "Tap “Clear parked pin” when you drive off, or just save a new spot next time.",
      "This pin lives only on this phone. Nobody else can see it — not friends, not fleet, not RoadHouse."] }
  ];
  var tourIdx = 0, tourCard = null, tourTitle = null, tourText = null,
      tourBtnLine = null, tourDots = null, tourNext = null, tourBack = null;

  function tourEntry() {
    // One-time first-visit offer — shown once, never nags.
    if (!lsGet("rh.loc.tourPrompted", false)) {
      var banner = el("div", "margin:8px 0;padding:12px;border:1px solid #2e7d32;border-radius:10px;background:#223028;");
      banner.appendChild(el("div", "font-size:15px;font-weight:700;margin-bottom:4px;", "New here? Take the 2-minute tour 👋"));
      banner.appendChild(el("div", "font-size:14px;line-height:1.4;", "It walks you through every button in this panel — who can see you, the 3-hour clock, SOS, check-ins, hazard pins, and getting a mechanic — in plain language."));
      var take = el("button", BTN2 + "background:#2e7d32;color:#fff;", "Take the tour");
      take.onclick = function () { lsSet("rh.loc.tourPrompted", true); startTour(); };
      var skip = el("button", BTN2 + "background:#37474f;color:#fff;", "Not now");
      skip.onclick = function () { lsSet("rh.loc.tourPrompted", true); render(); };
      banner.appendChild(take); banner.appendChild(skip);
      body.appendChild(banner);
    }
    var done = lsGet("rh.loc.tourDone", false);
    btn(done ? "❓ How it works — replay the tour" : "❓ How it works / Take the tour", "#2e7d32", function () { startTour(); });
  }
  function startTour() {
    tourIdx = 0;
    if (tourCard) { tourShowStep(); return; }
    tourCard = el("div", "position:fixed;left:0;right:0;bottom:0;z-index:10001;background:#141a16;color:#e8f0e8;padding:18px 16px calc(18px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0;box-shadow:0 -6px 24px rgba(0,0,0,.65);border-top:2px solid #2e7d32;");
    tourDots = el("div", "text-align:center;font-size:12px;letter-spacing:3px;margin-bottom:10px;color:#8fd18f;");
    tourTitle = el("div", "font-size:19px;font-weight:700;margin-bottom:8px;line-height:1.25;");
    tourText = el("div", "font-size:16px;line-height:1.5;");
    tourBtnLine = el("div", "font-size:14px;line-height:1.4;margin-top:10px;color:#c8e6c9;");
    var nav = el("div", "display:flex;gap:8px;margin-top:14px;");
    tourBack = el("button", "flex:1;padding:12px;border:0;border-radius:10px;font-size:16px;min-height:48px;cursor:pointer;background:#37474f;color:#fff;", "‹ Back");
    tourBack.onclick = function () { if (tourIdx > 0) { tourIdx--; tourShowStep(); } };
    tourNext = el("button", "flex:2;padding:12px;border:0;border-radius:10px;font-size:16px;min-height:48px;cursor:pointer;background:#2e7d32;color:#fff;font-weight:700;", "Next ›");
    tourNext.onclick = function () {
      if (tourIdx >= TOUR_STEPS.length - 1) { endTour(true); return; }
      tourIdx++; tourShowStep();
    };
    var skipB = el("button", "flex:1;padding:12px;border:0;border-radius:10px;font-size:16px;min-height:48px;cursor:pointer;background:none;color:#aebfb0;", "Skip");
    skipB.onclick = function () { endTour(false); };
    nav.appendChild(tourBack); nav.appendChild(tourNext); nav.appendChild(skipB);
    tourCard.appendChild(tourDots); tourCard.appendChild(tourTitle);
    tourCard.appendChild(tourText); tourCard.appendChild(tourBtnLine);
    tourCard.appendChild(nav);
    panel.appendChild(tourCard);
    tourShowStep();
  }
  function tourShowStep() {
    var s = TOUR_STEPS[tourIdx];
    tourDots.textContent = TOUR_STEPS.map(function (_, i) { return i <= tourIdx ? "●" : "○"; }).join("");
    tourTitle.textContent = s.icon + " " + s.title + "  (" + (tourIdx + 1) + " of " + TOUR_STEPS.length + ")";
    tourText.textContent = s.text;
    tourBtnLine.innerHTML = "";
    if (s.target) {
      tourBtnLine.appendChild(document.createTextNode("Look for this button: “" + s.target + "”  "));
      var show = el("button", "padding:8px 12px;border:1px solid #8fd18f;border-radius:8px;font-size:14px;min-height:40px;cursor:pointer;background:none;color:#8fd18f;", "👀 Show me");
      show.onclick = function () { tourFlashTarget(s.target); };
      tourBtnLine.appendChild(show);
    }
    tourBack.style.visibility = tourIdx === 0 ? "hidden" : "visible";
    tourNext.textContent = tourIdx === TOUR_STEPS.length - 1 ? "Done ✓" : "Next ›";
    tourCard.scrollTop = 0;
  }
  function tourFlashTarget(fragment) {
    // Hide the tour, find the real button in the panel, scroll to
    // it and flash it, then bring the tour back. If the button
    // isn't on screen right now (e.g. "End now" while sharing is
    // off), say so plainly instead of failing silently.
    tourCard.style.display = "none";
    var found = null;
    var bs = panel.querySelectorAll("button");
    for (var i = 0; i < bs.length; i++) {
      if (bs[i] !== tourNext && bs[i] !== tourBack && bs[i].textContent.indexOf(fragment) >= 0) { found = bs[i]; break; }
    }
    if (!found) {
      line("That button (“" + fragment + "”) appears when it's needed — it isn't on screen right now.");
      setTimeout(function () { tourCard.style.display = "block"; }, 1600);
      return;
    }
    found.scrollIntoView({ block: "center", behavior: "smooth" });
    var old = found.style.cssText;
    found.style.cssText = old + ";outline:4px solid #ffd54f;outline-offset:2px;box-shadow:0 0 0 6px rgba(255,213,79,.35);";
    setTimeout(function () { found.style.cssText = old; tourCard.style.display = "block"; }, 2600);
  }
  function endTour(finished) {
    if (finished) lsSet("rh.loc.tourDone", true);
    lsSet("rh.loc.tourPrompted", true);
    if (tourCard) { tourCard.remove(); tourCard = null; }
    render();
  }
  function howCard(title, lines, numbered) {
    var wrap = el("div", "margin:6px 0;border:1px solid #3a4a3f;border-radius:10px;overflow:hidden;");
    var hd = el("button", "display:block;width:100%;text-align:left;padding:12px;border:0;background:#263129;color:#e8f0e8;font-size:15px;font-weight:700;cursor:pointer;min-height:48px;", title + "  ▾");
    var bd = el("div", "display:none;padding:10px 12px;");
    lines.forEach(function (t, i) {
      bd.appendChild(el("div", "font-size:14px;line-height:1.45;margin:5px 0;", numbered ? (i + 1) + ". " + t : "• " + t));
    });
    hd.onclick = function () {
      var open = bd.style.display !== "none";
      bd.style.display = open ? "none" : "block";
      hd.textContent = title + (open ? "  ▾" : "  ▴");
    };
    wrap.appendChild(hd); wrap.appendChild(bd);
    body.appendChild(wrap);
  }
  function howToUi() {
    head("📖 How-to guides — every feature, step by step");
    line("Tap a guide to open it. Plain steps, no fine print — the safety and privacy cards at the bottom are worth one read.");
    HOWTO.forEach(function (c) { howCard(c.title, c.steps, true); });
    howCard("🛡️ Your safety", [
      "Blocking a driver cuts their access to your location instantly — the moment you block, they stop seeing you, everywhere in RoadHouse.",
      "Use “End now” any time, for any reason. You never owe anyone your location.",
      "Something wrong with another driver, a pin, or a listing? Use the report option on it — reports are how bad actors get removed.",
      "Meet a mechanic or helper somewhere public when you can, and tell a friend where you are.",
      "RoadHouse is NOT an emergency service. In danger, call 911 first — then use SOS to alert your people."], false);
    howCard("🔐 Your privacy", [
      "No route history. RoadHouse never stores where you've been — only your current point, and only while a session is running.",
      "When a session ends (you end it, or the clock does), your point is deleted.",
      "Approximate means approximate: for friends on Approximate, the point is roughened to about a mile BEFORE it's stored — the exact spot never reaches the server for them.",
      "Inside your home zone your exact spot is never stored at all.",
      "Your location is never sold or shared with advertisers or data brokers. Earnings, mileage and tax data never leave your phone — this panel doesn't even read them."], false);
  }

  function mainUi() {
    howToUi();
    // Notices first (poll drain — also the push fallback record)
    act("locPollNotices", {}).then(function (r) {
      (r.notices || []).forEach(function (n) { line("🔔 " + n.text); });
    }).catch(function () {});

    /* ---------- Drivers sharing with me (list rendering) ---------- */
    head("Drivers sharing with you");
    act("locVisibleToMe", {}).then(function (r) {
      if (!r.drivers.length) line("Nobody is sharing with you right now.");
      r.drivers.forEach(function (d) {
        pointRow(d.name || d.driverId, d.lat, d.lng, d.label + " · " + new Date(d.updatedAt).toLocaleTimeString());
      });
    }).catch(function (e) { err(e.message); });
    act("locSosForMe", {}).then(function (r) {
      r.alerts.forEach(function (a) { pointRow("🚨 SOS " + (a.name || a.driverId), a.lat, a.lng, a.label); });
    }).catch(function () {});
    act("locCheckinAlertsForMe", {}).then(function (r) {
      r.alerts.forEach(function (a) { pointRow("⚠️ Missed check-in " + (a.name || a.driverId), a.lat, a.lng, a.label); });
    }).catch(function () {});
    // Phase 4 in-panel map: mounts over every point collected
    // above (and by the help / hazard / job sections as they
    // load). If the map control can't run here, the list above
    // remains the view — nothing else changes.
    var mapBox = el("div", "width:100%;border-radius:10px;overflow:hidden;margin:6px 0;");
    body.appendChild(mapBox);
    btn("🗺 Show these points on a map", "#455a64", function () { showMap(mapBox); });

    /* ---------- My session ---------- */
    head("My location sharing");
    act("locMyStatus", {}).then(function (s) {
      line(s.sharing ? "Sharing is ON until " + new Date(s.endsAt).toLocaleTimeString()
        : (s.paused ? "Sharing is PAUSED (new device or manual pause)." : "Sharing is off."));
      btn(sharing || s.sharing ? "End now" : "Start sharing (3 hours)", "#2e7d32", function () {
        if (sharing || s.sharing) {
          stopGps();
          act("locEndSession", {}).then(render).catch(function (e) { err(e.message); });
        } else { startSharing(); }
      });
      if (s.sharing || s.paused) {
        btn(s.paused ? "Resume sharing" : "Pause sharing (60 min)", "#455a64", function () {
          if (s.paused) act("locResumeSession", { deviceId: deviceTag() }).then(render).catch(function (e) { err(e.message); });
          else act("locPauseSession", { minutes: 60 }).then(render).catch(function (e) { err(e.message); });
        });
      }
      var ext = btn("Extend +2.5 hours (tap, then confirm)", "#455a64", function () {
        act("locExtendRequest", {}).then(function () {
          ext.textContent = "Tap again to CONFIRM extension";
          ext.onclick = function () { act("locExtendConfirm", {}).then(render).catch(function (e) { err(e.message); }); };
        }).catch(function (e) { err(e.message); });
      });
      btn("Who can see me right now", "#37474f", function () {
        act("locWhoCanSeeMe", {}).then(function (r) {
          line(r.viewers.length
            ? r.viewers.map(function (v) { return (v.name || v.driverId) + " (" + v.precision + ")"; }).join(", ")
            : "Nobody can see you.");
        }).catch(function (e) { err(e.message); });
      });
      btn("Who viewed my location", "#37474f", function () {
        act("locViewLog", {}).then(function (r) {
          if (!r.views.length) { line("Nobody has viewed your location."); return; }
          r.views.slice(0, 20).forEach(function (v) {
            line((v.viewerName || v.viewer) + " · " + v.source + " · " + v.precision + " · " + new Date(v.at).toLocaleString());
          });
        }).catch(function (e) { err(e.message); });
      });
    }).catch(function (e) { err(e.message); });

    // Home zone
    var hz = lsGet("rh.loc.homeZone", null);
    line(hz ? "Home zone is set (about 1 mile — your exact spot stays private there). It applies when you start sharing." : "No home zone set.");
    btn("Set home zone to where I am now", "#37474f", function () {
      withPos(function (pos) {
        lsSet("rh.loc.homeZone", { lat: pos.coords.latitude, lng: pos.coords.longitude });
        line("Home zone saved on this phone. Start (or restart) sharing to apply it.");
      });
    });
    if (hz) btn("Clear home zone", "#5d4037", function () { lsSet("rh.loc.homeZone", null); render(); });

    /* ---------- SOS ---------- */
    head("SOS — emergency alert to my people");
    line("Press and HOLD the SOS button. It sends your exact location once to your fleet and your chosen SOS friends. Not an emergency service — call 911 first in danger.");
    var sosBtn = el("button", BTN + "background:#b71c1c;color:#fff;font-weight:700;", "HOLD FOR SOS");
    var holdTimer = null;
    sosBtn.addEventListener("pointerdown", function () {
      sosBtn.textContent = "Keep holding…";
      holdTimer = setTimeout(function () {
        withPos(function (pos) {
          act("locSosSend", { lat: pos.coords.latitude, lng: pos.coords.longitude }).then(function (r) {
            lsSet("rh.loc.sosId", r.sosId);
            sosBtn.textContent = "SOS SENT to " + r.recipients.length + " people";
            line("SOS sent. If you are in danger, call 911.");
          }).catch(function (e) { err(e.message); sosBtn.textContent = "HOLD FOR SOS"; });
        });
      }, 1200);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) {
      sosBtn.addEventListener(ev, function () { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; if (sosBtn.textContent === "Keep holding…") sosBtn.textContent = "HOLD FOR SOS"; } });
    });
    body.appendChild(sosBtn);
    var mySos = lsGet("rh.loc.sosId", null);
    if (mySos) btn("I'm OK — cancel my SOS (false alarm)", "#2e7d32", function () {
      act("locSosCancel", { sosId: mySos }).then(function () { lsSet("rh.loc.sosId", null); render(); })
        .catch(function (e) { err(e.message); });
    });
    line("SOS friends (tap to choose who gets your SOS):");
    act("locFriendList", {}).then(function (r) {
      (r.friends || []).forEach(function (f) {
        var b = el("button", BTN2 + "background:" + (sosSel[f.driverId] ? "#b71c1c" : "#37474f") + ";color:#fff;",
          (sosSel[f.driverId] ? "✓ SOS: " : "SOS: ") + f.driverId);
        b.onclick = function () {
          sosSel[f.driverId] = !sosSel[f.driverId];
          var ids = Object.keys(sosSel).filter(function (k) { return sosSel[k]; });
          act("locSetSosFriends", { friendIds: ids }).then(render).catch(function (e) { err(e.message); });
        };
        body.appendChild(b);
      });
      // stash friend/fleet data for the sections below
      friendsUi(r);
      checkinUi(r);
    }).catch(function (e) { err(e.message); });

    helpUi();
    hazardUi();
    tripEtaUi();
    parkedUi();
    mechUi();
  }

  /* ---------- Friends + fleets ---------- */
  function friendsUi(r) {
    head("Befriended drivers & fleets");
    var inp = el("input", INP); inp.placeholder = "Driver ID to befriend"; body.appendChild(inp);
    btn("Send friend request", "#455a64", function () {
      act("locFriendRequest", { toDriverId: inp.value.trim() }).then(render).catch(function (e) { err(e.message); });
    });
    (r.incoming || []).forEach(function (q) {
      btn("Accept friend request from " + q.from, "#6a1b9a", function () {
        act("locFriendRespond", { requestId: q.id, accept: true }).then(render).catch(function (e) { err(e.message); });
      });
    });
    (r.friends || []).forEach(function (f) {
      btn(f.shareEnabled ? "Sharing ON with " + f.driverId + " (" + (f.precision || "approx") + ") — tap to stop"
                         : "Share with " + f.driverId, f.shareEnabled ? "#2e7d32" : "#37474f", function () {
        act("locSetSharePref", { kind: "friend", targetId: f.driverId, enabled: !f.shareEnabled, precision: f.precision || "approx" })
          .then(render).catch(function (e) { err(e.message); });
      });
      if (f.shareEnabled) {
        var pb = el("button", BTN2 + "background:#455a64;color:#fff;",
          "Precision for " + f.driverId + ": " + (f.precision || "approx") + " — tap to switch");
        pb.onclick = function () {
          act("locSetSharePref", { kind: "friend", targetId: f.driverId, enabled: true,
            precision: f.precision === "exact" ? "approx" : "exact" })
            .then(render).catch(function (e) { err(e.message); });
        };
        body.appendChild(pb);
      }
    });
    (r.myFleets || []).forEach(function (fl) {
      btn(fl.shareEnabled ? "Sharing ON with fleet " + fl.fleetId + " (" + (fl.precision || "exact") + ") — tap to stop"
                          : "Share with fleet " + fl.fleetId, fl.shareEnabled ? "#2e7d32" : "#37474f", function () {
        act("locSetSharePref", { kind: "fleet", targetId: fl.fleetId, enabled: !fl.shareEnabled, precision: fl.precision || "exact" })
          .then(render).catch(function (e) { err(e.message); });
      });
    });
  }

  /* ---------- Check-in timer ---------- */
  function checkinUi(r) {
    head("Check-in timer");
    act("locCheckinStatus", {}).then(function (s) {
      line(s.timer ? "Timer running: every " + s.timer.intervalMin + " min, " + s.timer.graceMin + " min grace. State: " + s.timer.state + ". Next due " + new Date(s.timer.nextDueAt).toLocaleTimeString()
                   : "No timer running. If you miss a check-in, your chosen people are alerted (no response — not confirmed danger). Fleets can never require this.");
      if (s.timer) {
        btn("✅ I'm OK — check in", "#2e7d32", function () { act("locCheckinOk", {}).then(render).catch(function (e) { err(e.message); }); });
        btn("Stop check-in timer", "#5d4037", function () { act("locCheckinStop", {}).then(render).catch(function (e) { err(e.message); }); });
        return;
      }
      var iv = el("input", INP); iv.type = "number"; iv.value = "30"; iv.placeholder = "Check in every (minutes)"; body.appendChild(iv);
      var gr = el("input", INP); gr.type = "number"; gr.value = "10"; gr.placeholder = "Grace before alert (minutes)"; body.appendChild(gr);
      line("Alert these friends:");
      (r.friends || []).forEach(function (f) {
        var b = el("button", BTN2 + "background:" + (ciFriends[f.driverId] ? "#ef6c00" : "#37474f") + ";color:#fff;", (ciFriends[f.driverId] ? "✓ " : "") + f.driverId);
        b.onclick = function () { ciFriends[f.driverId] = !ciFriends[f.driverId]; b.style.background = ciFriends[f.driverId] ? "#ef6c00" : "#37474f"; b.textContent = (ciFriends[f.driverId] ? "✓ " : "") + f.driverId; };
        body.appendChild(b);
      });
      line("…or these fleets:");
      (r.myFleets || []).forEach(function (fl) {
        var b = el("button", BTN2 + "background:" + (ciFleets[fl.fleetId] ? "#ef6c00" : "#37474f") + ";color:#fff;", (ciFleets[fl.fleetId] ? "✓ " : "") + fl.fleetId);
        b.onclick = function () { ciFleets[fl.fleetId] = !ciFleets[fl.fleetId]; b.style.background = ciFleets[fl.fleetId] ? "#ef6c00" : "#37474f"; b.textContent = (ciFleets[fl.fleetId] ? "✓ " : "") + fl.fleetId; };
        body.appendChild(b);
      });
      btn("Start check-in timer", "#ef6c00", function () {
        act("locCheckinStart", {
          intervalMin: parseInt(iv.value, 10) || 30, graceMin: parseInt(gr.value, 10) || 10,
          friendIds: Object.keys(ciFriends).filter(function (k) { return ciFriends[k]; }),
          fleetIds: Object.keys(ciFleets).filter(function (k) { return ciFleets[k]; })
        }).then(render).catch(function (e) { err(e.message); });
      });
    }).catch(function (e) { err(e.message); });
  }

  /* ---------- Help pins ---------- */
  function helpUi() {
    head("Help pins — jump, tire, fuel (friends & fleet only)");
    var cat = el("select", INP);
    ["jump", "tire", "fuel"].forEach(function (c) { var o = el("option", "", c); o.value = c; cat.appendChild(o); });
    body.appendChild(cat);
    var note = el("input", INP); note.placeholder = "Note (optional)"; body.appendChild(note);
    btn("Drop help pin where my vehicle is", "#ef6c00", function () {
      withPos(function (pos) {
        act("locHelpDrop", { category: cat.value, note: note.value, lat: pos.coords.latitude, lng: pos.coords.longitude, speedMph: speedOf(pos) })
          .then(function (r) {
            var mine = lsGet("rh.loc.myHelp", []); mine.push(r.helpPinId); lsSet("rh.loc.myHelp", mine);
            line("Help pin dropped — it expires in 2 hours. The exact spot opens only to the responder you accept.");
            render();
          }).catch(function (e) { err(e.message); });
      });
    });
    btn("Show help pins near me", "#37474f", function () {
      act("locHelpList", {}).then(function (r) {
        if (!r.pins.length) line("No active help pins from your friends or fleet.");
        r.pins.forEach(function (p) {
          pointRow((p.category || "help") + " — " + p.driverId, p.lat, p.lng, p.precision + " · " + p.responders + " offered");
          btn("Offer to help with pin #" + p.id, "#2e7d32", function () {
            withPos(function (pos) {
              act("locHelpRespond", { pinId: p.id, speedMph: speedOf(pos) }).then(function () { line("Offer sent."); })
                .catch(function (e) { err(e.message); });
            });
          });
        });
      }).catch(function (e) { err(e.message); });
    });
    // My own pins: responders + accept + end
    lsGet("rh.loc.myHelp", []).forEach(function (pinId) {
      act("locHelpView", { pinId: pinId }).then(function (r) {
        var p = r.pin;
        if (!p || p.status === "ended" || p.status === "expired") return;
        line("My help pin #" + p.id + " (" + p.category + ", " + p.status + ") — responders: " +
          (p.responders.length ? p.responders.map(function (x) { return x.driverId; }).join(", ") : "none yet"));
        (p.responders || []).forEach(function (resp) {
          if (p.status !== "active") return;
          btn("Accept help from " + resp.driverId + " (opens my exact pin to them)", "#2e7d32", function () {
            act("locHelpAccept", { pinId: p.id, responderId: resp.driverId }).then(render).catch(function (e) { err(e.message); });
          });
        });
        btn("End my help pin #" + p.id, "#5d4037", function () {
          act("locHelpEnd", { pinId: p.id }).then(render).catch(function (e) { err(e.message); });
        });
      }).catch(function () {});
    });
  }

  /* ---------- Hazard pins ---------- */
  function hazardUi() {
    head("Hazard pins (driver reports — not verified by RoadHouse)");
    var cat = el("select", INP);
    HAZARDS.forEach(function (c) { var o = el("option", "", c); o.value = c; cat.appendChild(o); });
    body.appendChild(cat);
    btn("Drop hazard pin where I am", "#ef6c00", function () {
      withPos(function (pos) {
        act("locDropHazard", { category: cat.value, lat: pos.coords.latitude, lng: pos.coords.longitude, speedMph: speedOf(pos) })
          .then(function () { line("Hazard pin dropped."); })
          .catch(function (e) { err(e.message); });
      });
    });
    btn("Show hazard pins", "#37474f", function () {
      act("locListHazards", {}).then(function (r) {
        if (!r.pins.length) line("No active hazard pins.");
        r.pins.forEach(function (p) {
          pointRow(p.category, p.lat, p.lng, p.confirms + " confirmed · until " + new Date(p.expiresAt).toLocaleTimeString());
          var still = el("button", BTN2 + "background:#2e7d32;color:#fff;", "Still there");
          still.onclick = function () { confirmHazard(p.id, "still"); };
          var clear = el("button", BTN2 + "background:#5d4037;color:#fff;", "It's clear");
          clear.onclick = function () { confirmHazard(p.id, "clear"); };
          body.appendChild(still); body.appendChild(clear);
        });
      }).catch(function (e) { err(e.message); });
    });
    function confirmHazard(pinId, verdict) {
      withPos(function (pos) {
        act("locConfirmHazard", { pinId: pinId, verdict: verdict, lat: pos.coords.latitude, lng: pos.coords.longitude, speedMph: speedOf(pos) })
          .then(function (r) { line(r.cleared ? "Pin cleared — enough drivers said it's gone." : "Thanks — recorded."); })
          .catch(function (e) { err(e.message); });
      });
    }
  }

  /* ---------- Trip + ETA share ---------- */
  function tripEtaUi() {
    head("Trip share & ETA share");
    btn("Start a trip share (signed-in friends/fleet only)", "#455a64", function () {
      act("locTripStart", { precision: "approx" }).then(function (r) {
        lsSet("rh.loc.tripToken", r.token);
        line("Trip share started. Token: " + r.token + " — it only works for signed-in drivers you've enabled, and dies at " + new Date(r.expiresAt).toLocaleTimeString());
        render();
      }).catch(function (e) { err(e.message); });
    });
    act("locTripMine", {}).then(function (r) {
      r.trips.forEach(function (t) {
        line("Trip " + t.token.slice(0, 8) + "… (" + t.precision + ") until " + new Date(t.expiresAt).toLocaleTimeString());
        btn("End trip share " + t.token.slice(0, 8) + "…", "#5d4037", function () {
          act("locTripEnd", { token: t.token }).then(render).catch(function (e) { err(e.message); });
        });
      });
    }).catch(function () {});
    var tok = el("input", INP); tok.placeholder = "Trip token to view"; body.appendChild(tok);
    btn("View a trip shared with me", "#37474f", function () {
      act("locTripView", { token: tok.value.trim() }).then(function (r) {
        if (r.trip) pointRow(r.trip.name || r.trip.driverId, r.trip.lat, r.trip.lng, r.trip.precision);
        else line(r.note || "Nothing to show.");
      }).catch(function (e) { err(e.message); });
    });
    var mins = el("input", INP); mins.type = "number"; mins.placeholder = "Minutes away (figured on this phone)"; body.appendChild(mins);
    var lab = el("input", INP); lab.placeholder = "Where to (label, optional)"; body.appendChild(lab);
    btn("Send ETA share — no location, just the minutes", "#455a64", function () {
      act("locEtaShare", { etaMinutes: parseInt(mins.value, 10) || 0, label: lab.value }).then(function (r) {
        var mine = lsGet("rh.loc.myEta", []); mine.push(r.etaId); lsSet("rh.loc.myEta", mine);
        line("ETA shared with your enabled friends/fleet.");
      }).catch(function (e) { err(e.message); });
    });
    act("locEtaForMe", {}).then(function (r) {
      r.shares.forEach(function (s) {
        line("⏱ " + (s.name || s.driverId) + " is about " + s.etaMinutes + " min away" + (s.label ? " — " + s.label : ""));
      });
    }).catch(function () {});
    lsGet("rh.loc.myEta", []).forEach(function (etaId) {
      btn("End my ETA share #" + etaId, "#5d4037", function () {
        act("locEtaEnd", { etaId: etaId }).then(render).catch(function (e) { err(e.message); });
      });
    });
  }

  /* ---------- Parked-car pin (on-device only) ---------- */
  function parkedUi() {
    head("Parked-car pin (stays on this phone only)");
    var p = lsGet("rh.loc.parked", null);
    if (p) {
      pointRow("🚗 Parked", p.lat, p.lng, new Date(p.at).toLocaleString());
      btn("Clear parked pin", "#5d4037", function () { lsSet("rh.loc.parked", null); render(); });
    }
    btn("Save where I parked", "#37474f", function () {
      withPos(function (pos) {
        lsSet("rh.loc.parked", { lat: pos.coords.latitude, lng: pos.coords.longitude, at: new Date().toISOString() });
        render();
      });
    });
  }

  /* ---------- Mechanics + tow ---------- */
  function mechUi() {
    head("Mobile mechanics & tow — verified directory");
    btn("Find verified help near me", "#37474f", function () {
      withPos(function (pos) {
        act("mechList", { lat: pos.coords.latitude, lng: pos.coords.longitude }).then(function (r) {
          if (!r.mechanics.length) line("No verified mechanics or tow operators in range yet.");
          r.mechanics.forEach(function (m) { mechCard(m); });
        }).catch(function (e) { err(e.message); });
      });
    });
    // Jobs where I am the mechanic
    act("jobPinsForMechanic", {}).then(function (r) {
      r.pins.forEach(function (p) {
        pointRow("🔧 Job #" + p.id + " — " + (p.driverName || "driver"), p.lat, p.lng, p.note || "");
        jobThread(p.id, true);
      });
    }).catch(function () {});
    // Jobs I created as a driver
    lsGet("rh.loc.myJobs", []).forEach(function (j) {
      line("My job pin #" + j.pinId + " with " + (j.name || "mechanic"));
      jobThread(j.pinId, false);
      btn("End job pin #" + j.pinId, "#5d4037", function () {
        act("jobEndPin", { jobPinId: j.pinId }).then(render).catch(function (e) { err(e.message); });
      });
    });
    listingForm();
  }
  function mechCard(m) {
    var prices = Object.keys(m.priceMenu || {}).map(function (k) { return k + " $" + m.priceMenu[k]; }).join(", ");
    line((m.trade === "tow" ? "🚛 " : "🔧 ") + m.businessName + " — " + m.badge +
      (m.available ? " · Available now" : "") + (m.nightsWeekends ? " · nights/weekends" : ""));
    line("Services: " + m.services.join(", ") + (prices ? " · Prices (self-reported): " + prices : "") +
      (m.avgRating ? " · ★ " + m.avgRating + " (" + m.reviewCount + ")" : ""));
    btn("Share my breakdown pin with " + m.businessName, "#b71c1c", function () {
      withPos(function (pos) {
        act("jobCreatePin", { mechanicId: m.id, lat: pos.coords.latitude, lng: pos.coords.longitude, speedMph: speedOf(pos) })
          .then(function (r) {
            var mine = lsGet("rh.loc.myJobs", []); mine.push({ pinId: r.jobPinId, name: m.businessName, mechId: m.id });
            lsSet("rh.loc.myJobs", mine);
            line("Breakdown pin shared with " + m.businessName + " only. It expires on its own; end it any time below.");
            render();
          }).catch(function (e) { err(e.message); });
      });
    });
    var rating = el("select", INP);
    ["5", "4", "3", "2", "1"].forEach(function (v) { var o = el("option", "", v + " ★"); o.value = v; rating.appendChild(o); });
    body.appendChild(rating);
    var rt = el("input", INP); rt.placeholder = "Review (after a real job)"; body.appendChild(rt);
    btn("Leave review for " + m.businessName, "#455a64", function () {
      act("mechAddReview", { mechanicId: m.id, rating: parseInt(rating.value, 10), text: rt.value })
        .then(function () { line("Review saved."); }).catch(function (e) { err(e.message); });
    });
  }
  function jobThread(pinId, asMechanic) {
    btn("Messages for job #" + pinId, "#37474f", function () {
      act("jobListMessages", { jobPinId: pinId }).then(function (r) {
        r.messages.forEach(function (msg) { line((msg.from === driverId ? "Me: " : "Them: ") + msg.body); });
      }).catch(function (e) { err(e.message); });
      act("jobGetStatus", { jobPinId: pinId }).then(function (r) {
        line("Job #" + pinId + " status: " + r.jobStatus + " (" + r.status + ")");
      }).catch(function () {});
    });
    var inp = el("input", INP); inp.placeholder = "Message about job #" + pinId; body.appendChild(inp);
    btn("Send message (job #" + pinId + ")", "#455a64", function () {
      act("jobSendMessage", { jobPinId: pinId, body: inp.value }).then(function () { line("Sent."); inp.value = ""; })
        .catch(function (e) { err(e.message); });
    });
    if (asMechanic) {
      ["on-my-way", "arrived", "done"].forEach(function (st) {
        var b = el("button", BTN2 + "background:" + (st === "done" ? "#b71c1c" : "#2e7d32") + ";color:#fff;",
          "Job #" + pinId + ": " + st);
        b.onclick = function () {
          act("jobSetStatus", { jobPinId: pinId, status: st }).then(function () { line("Status set: " + st + (st === "done" ? " — pin closed." : "")); render(); })
            .catch(function (e) { err(e.message); });
        };
        body.appendChild(b);
      });
    }
  }
  function listingForm() {
    head("List my mechanic / tow business");
    line("Two ways to get listed — pick the one that fits you. Established business with a website and reviews? You're verified on that proof: we check your business website and your reviews, and the background check is waived. New or an individual operator? Verification is a government ID, proof of your business, current liability insurance, and a background check (with your written consent). An established business with no website or no findable reviews uses the individual path.");
    var myId = lsGet("rh.loc.myMechId", null);
    if (myId) {
      line("Your listing ID is " + myId + " (your badge — “ID, business & insurance verified” — appears once you're verified. Established business? We verify you from your business website and reviews, and the background check is waived. New or individual operator? Verification is your ID, business and insurance documents plus a background check. Either way, your listing goes live once verification is done).");
      btn("Set myself AVAILABLE now", "#2e7d32", function () {
        act("mechSetAvailability", { mechanicId: myId, status: "available" }).then(function () { line("You're shown as available (self-reported, expires in 4h)."); })
          .catch(function (e) { err(e.message); });
      });
      btn("Set myself unavailable", "#5d4037", function () {
        act("mechSetAvailability", { mechanicId: myId, status: "unavailable" }).then(function () { line("Unavailable."); })
          .catch(function (e) { err(e.message); });
      });
    }
    var biz = el("input", INP); biz.placeholder = "Business name"; body.appendChild(biz);
    var trade = el("select", INP);
    ["mechanic", "tow"].forEach(function (t) { var o = el("option", "", t); o.value = t; trade.appendChild(o); });
    body.appendChild(trade);
    line("Are you an established business with a website & reviews?");
    var track = el("select", INP);
    [["established", "Yes — established business (verify me by my website & reviews, no background check)"],
     ["individual", "No — new / individual operator (ID, business & insurance checks + background check)"]
    ].forEach(function (pair) { var o = el("option", "", pair[1]); o.value = pair[0]; track.appendChild(o); });
    body.appendChild(track);
    var website = el("input", INP); website.placeholder = "Business website (established businesses)"; body.appendChild(website);
    line("Where are your reviews? (established businesses)");
    var reviewSrc = el("select", INP);
    ["Google", "Facebook", "Yelp", "Other", "No reviews yet"].forEach(function (t) { var o = el("option", "", t); o.value = t; reviewSrc.appendChild(o); });
    body.appendChild(reviewSrc);
    line("Services (tap all you offer):");
    MECH_SERVICES.concat(TOW_SERVICES).filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (s) {
      var b = el("button", BTN2 + "background:" + (listServices[s] ? "#2e7d32" : "#37474f") + ";color:#fff;", s);
      b.onclick = function () { listServices[s] = !listServices[s]; b.style.background = listServices[s] ? "#2e7d32" : "#37474f"; };
      body.appendChild(b);
    });
    var rad = el("input", INP); rad.type = "number"; rad.value = "25"; rad.placeholder = "Service radius (miles)"; body.appendChild(rad);
    var area = el("input", INP); area.placeholder = "Area label (e.g. Springfield area)"; body.appendChild(area);
    var prices = el("input", INP); prices.placeholder = "Prices: flat-tire=60, jump=45 (self-reported)"; body.appendChild(prices);
    btn("Create listing at my current location (centre stays private)", "#455a64", function () {
      var menu = {};
      prices.value.split(",").forEach(function (pair) {
        var kv = pair.split("="); if (kv.length === 2) { var n = parseFloat(kv[1]); if (!isNaN(n)) menu[kv[0].trim()] = n; }
      });
      withPos(function (pos) {
        act("mechCreateListing", {
          businessName: biz.value, displayName: displayName || biz.value, trade: trade.value,
          verificationTrack: track.value, website: website.value, reviewSource: reviewSrc.value,
          services: Object.keys(listServices).filter(function (k) { return listServices[k]; }),
          baseLat: pos.coords.latitude, baseLng: pos.coords.longitude,
          radiusMi: parseFloat(rad.value) || 25, areaLabel: area.value, priceMenu: menu
        }).then(function (r) {
          lsSet("rh.loc.myMechId", r.mechanicId);
          if (track.value === "established") {
            line("Listing created. We'll verify your business from your website and reviews — no background check — and it appears in the directory once that check is done.");
          } else {
            line("Listing created, verification pending. It appears in the directory once your ID, business and insurance are verified and your background check is complete.");
          }
          render();
        }).catch(function (e) { err(e.message); });
      });
    });
    if (myId) {
      btn("Update my price menu from the Prices box above", "#455a64", function () {
        var menu = {};
        prices.value.split(",").forEach(function (pair) {
          var kv = pair.split("="); if (kv.length === 2) { var n = parseFloat(kv[1]); if (!isNaN(n)) menu[kv[0].trim()] = n; }
        });
        act("mechSetPriceMenu", { mechanicId: myId, priceMenu: menu }).then(function () { line("Price menu updated."); })
          .catch(function (e) { err(e.message); });
      });
    }
  }

  function startSharing() {
    withPos(function () {
      var args = { deviceId: deviceTag() };
      var hz = lsGet("rh.loc.homeZone", null);
      if (hz) args.homeZone = hz;
      act("locStartSession", args).then(function () {
        sharing = true;
        var send = function () {
          navigator.geolocation.getCurrentPosition(function (pos) {
            act("locUpdateLocation", { foreground: true, deviceId: deviceTag(),
              lat: pos.coords.latitude, lng: pos.coords.longitude }).catch(function () {});
          }, function () {}, { enableHighAccuracy: true });
        };
        send();
        watchId = setInterval(send, 60000); // foreground page timer only
        render();
      }).catch(function (e) { err(e.message); });
    });
  }
  function stopGps() { sharing = false; if (watchId) { clearInterval(watchId); watchId = null; } }
  function deviceTag() {
    var k = "rh.loc.device";
    var v = localStorage.getItem(k);
    if (!v) { v = "dev-" + Math.random().toString(36).slice(2, 10); localStorage.setItem(k, v); }
    return v;
  }

  function boot() {
    auth();
    fetch("./rh-config.json").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) { if (c && c.sharedApiUrl) apiBase = c.sharedApiUrl; })
      .catch(function () {})
      .then(mount);
  }
  function mount() {
    var pill = el("button",
      "position:fixed;right:12px;bottom:184px;z-index:9998;padding:10px 14px;border:0;border-radius:999px;background:#2e7d32;color:#fff;font-size:15px;box-shadow:0 2px 8px rgba(0,0,0,.4);cursor:pointer;",
      "📍 Sharing");
    panel = el("div",
      "position:fixed;inset:auto 0 0 0;max-height:75vh;overflow:auto;z-index:9999;background:#1c2420;color:#e8f0e8;padding:16px;border-radius:16px 16px 0 0;box-shadow:0 -4px 16px rgba(0,0,0,.5);display:none;");
    var headEl = el("div", "display:flex;justify-content:space-between;align-items:center;");
    headEl.appendChild(el("div", "font-size:18px;font-weight:700;", "Location sharing"));
    var x = el("button", "background:none;border:0;color:#fff;font-size:22px;cursor:pointer;", "✕");
    x.onclick = function () { panel.style.display = "none"; };
    headEl.appendChild(x);
    body = el("div", "");
    panel.appendChild(headEl); panel.appendChild(body);
    pill.onclick = function () {
      panel.style.display = panel.style.display === "none" ? "block" : "none";
      if (panel.style.display === "block") render();
    };
    document.body.appendChild(pill);
    document.body.appendChild(panel);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
