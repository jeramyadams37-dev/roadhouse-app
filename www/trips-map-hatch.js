/* RoadHouse Trips — HatchMaps MapProvider (in-app build).
   Registers a provider with trips-map.js that draws through the
   app's bundled Meta map runtime — assets-maps/hatch-maps.js +
   map_helpers.js, the exact runtime and lazy-load pattern
   sharing.js already uses for its in-panel map (Phase 4). No
   Leaflet, no third-party map library or tiles are loaded: the
   runtime and its base style come from the app's own bundle/CDN.

   How it maps onto the MapProvider adapter: MapHelpers.mountMap
   takes the whole scene at once (places + GeoJSON overlays) and
   its handle offers no incremental add/remove, so this provider
   buffers the core's draw calls and (re)mounts on fit():
     drawTrack    -> GeoJSON LineString, line layer
                     (#2f81f7, width 4 — his Trip Toggle styling)
     drawPoints   -> GeoJSON points, circle layer (#79c0ff, r3)
     drawBusiness -> GeoJSON circle polygon, fill + outline layers
                     (#d29922 when hit in the period, else #8b949e —
                     the same active/idle colours as his file)
     drawDwell    -> a named place pin (label in the pin popup)
   Camera: centre + zoom computed from the drawn bounds.

   If the runtime is missing, unsupported on this device, or its
   base style can't load, mountMap reports through onUnavailable;
   the provider then raises "tripsmap:unavailable" and trips-map.js
   falls back to the list with a note — the same graceful
   degradation sharing.js uses. */
(function () {
  "use strict";
  if (!window.TripsMap || !window.TripsMap.registerProvider) return;

  /* Lazy runtime load — sharing.js's loadMapRuntime pattern. */
  var loadState = 0; // 0 idle, 1 loading, 2 ready, 3 failed
  function loadRuntime(cb) {
    if (window.MapHelpers && window.HatchMaps) { loadState = 2; cb(true); return; }
    if (loadState === 3) { cb(false); return; }
    if (loadState === 1) { setTimeout(function () { loadRuntime(cb); }, 300); return; }
    loadState = 1;
    var link = document.createElement("link");
    link.rel = "stylesheet"; link.href = "assets-maps/hatch-maps.css";
    document.head.appendChild(link);
    var files = ["assets-maps/hatch-maps.js", "assets-maps/map_helpers.js"];
    (function next(i) {
      if (i >= files.length) {
        var ok = !!(window.MapHelpers && window.HatchMaps);
        if (ok) {
          try { ok = !!window.HatchMaps.isMetaMapSupported().supported; } catch (e) { ok = false; }
        }
        loadState = ok ? 2 : 3;
        cb(ok);
        return;
      }
      var s = document.createElement("script");
      s.src = files[i];
      s.onload = function () { next(i + 1); };
      s.onerror = function () { loadState = 3; cb(false); };
      document.head.appendChild(s);
    })(0);
  }

  function circlePolygon(lat, lon, radiusMi) {
    var pts = [];
    var d = (radiusMi * 1609.344) / 6371000; // angular radius
    var latR = lat * Math.PI / 180, lonR = lon * Math.PI / 180;
    for (var i = 0; i <= 48; i++) {
      var brg = (i / 48) * 2 * Math.PI;
      var la = Math.asin(Math.sin(latR) * Math.cos(d) + Math.cos(latR) * Math.sin(d) * Math.cos(brg));
      var lo = lonR + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(latR), Math.cos(d) - Math.sin(latR) * Math.sin(la));
      pts.push([lo * 180 / Math.PI, la * 180 / Math.PI]);
    }
    return pts;
  }

  window.TripsMap.registerProvider({
    name: "hatch-maps",
    load: function (cb) { loadRuntime(cb); },
    create: function (container) {
      var tracks = [], pts = [], biz = [], dwells = [];
      var bounds = null;
      var mapHandle = null;
      function note(lat, lon) {
        if (!bounds) bounds = { minLat: lat, maxLat: lat, minLon: lon, maxLon: lon };
        else {
          bounds.minLat = Math.min(bounds.minLat, lat);
          bounds.maxLat = Math.max(bounds.maxLat, lat);
          bounds.minLon = Math.min(bounds.minLon, lon);
          bounds.maxLon = Math.max(bounds.maxLon, lon);
        }
      }
      function fatal() {
        try { window.dispatchEvent(new Event("tripsmap:unavailable")); } catch (e) {}
      }
      return {
        clear: function () { tracks = []; pts = []; biz = []; dwells = []; bounds = null; },
        drawTrack: function (t) {
          tracks.push(t);
          t.forEach(function (p) { note(p.lat, p.lon); });
        },
        drawPoints: function (p) {
          pts = pts.concat(p);
          p.forEach(function (q) { note(q.lat, q.lon); });
        },
        drawBusiness: function (b, active) {
          biz.push({ biz: b, active: active });
          note(b.lat, b.lon);
        },
        drawDwell: function (d) {
          dwells.push(d);
          note(d.lat, d.lon);
        },
        fit: function () {
          var places = dwells.map(function (d) { return { name: d.label, lat: d.lat, lng: d.lon }; })
            .concat(biz.map(function (x) { return { name: x.biz.name, lat: x.biz.lat, lng: x.biz.lon }; }));
          var overlays = [];
          if (tracks.length) overlays.push({
            id: "rhtm-tracks",
            data: {
              type: "FeatureCollection",
              features: tracks.map(function (t) {
                return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.map(function (p) { return [p.lon, p.lat]; }) } };
              })
            },
            layers: [{ id: "rhtm-tracks-line", type: "line", source: "rhtm-tracks", paint: { "line-color": "#2f81f7", "line-width": 4, "line-opacity": 0.85 } }]
          });
          if (pts.length) overlays.push({
            id: "rhtm-points",
            data: {
              type: "FeatureCollection",
              features: pts.map(function (p) {
                return { type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } };
              })
            },
            layers: [{ id: "rhtm-points-circle", type: "circle", source: "rhtm-points", paint: { "circle-radius": 3, "circle-color": "#79c0ff", "circle-opacity": 0.8 } }]
          });
          if (biz.length) overlays.push({
            id: "rhtm-biz",
            data: {
              type: "FeatureCollection",
              features: biz.map(function (x) {
                return {
                  type: "Feature",
                  properties: { color: x.active ? "#d29922" : "#8b949e", opacity: x.active ? 0.25 : 0.06 },
                  geometry: { type: "Polygon", coordinates: [circlePolygon(x.biz.lat, x.biz.lon, x.biz.radiusMi || 0.12)] }
                };
              })
            },
            layers: [
              { id: "rhtm-biz-fill", type: "fill", source: "rhtm-biz", paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"] } },
              { id: "rhtm-biz-line", type: "line", source: "rhtm-biz", paint: { "line-color": ["get", "color"], "line-width": 1.5 } }
            ]
          });
          var opts = { places: places, baseStyle: "light", overlays: overlays };
          if (bounds) {
            var latSpan = Math.max((bounds.maxLat - bounds.minLat) * 1.3, 0.004);
            var lonSpan = Math.max((bounds.maxLon - bounds.minLon) * 1.3, 0.004);
            var w = container.clientWidth || 660, h = container.clientHeight || 420;
            var zLon = Math.log2(w * 360 / (256 * lonSpan));
            var zLat = Math.log2(h * 360 / (256 * latSpan * 1.35));
            opts.center = [(bounds.minLat + bounds.maxLat) / 2, (bounds.minLon + bounds.maxLon) / 2];
            opts.zoom = Math.max(3, Math.min(16, Math.floor(Math.min(zLon, zLat))));
          }
          container.innerHTML = "";
          try {
            mapHandle = window.MapHelpers.mountMap(container, opts, fatal);
          } catch (e) {
            return false;
          }
          return !!mapHandle;
        },
        invalidate: function () {},
        destroy: function () {
          if (mapHandle && typeof mapHandle.destroy === "function") {
            try { mapHandle.destroy(); } catch (e) {}
          }
          mapHandle = null;
          container.innerHTML = "";
        }
      };
    }
  });
})();
