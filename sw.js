/* Self-updating service worker — template.

   No version number to bump. The app opens instantly from the cache, then the
   page sends "check": every shell file is re-fetched, the cache is refreshed,
   and if index.html came back different every open window is sent "updated"
   so it can show its "new version" toast.

   Adapt three things: CACHE_PREFIX, CACHE and SHELL. */
"use strict";

var CACHE_PREFIX = "seaweedguide-";        /* unique to THIS app — see activate */
var CACHE = "seaweedguide-shell";          /* fixed name; never changes between deploys */
var INDEX = "./index.html";

var SHELL = [
  INDEX,
  "./manifest.webmanifest",
  "./icons/seaweed-guide-icon-192.png",
  "./icons/seaweed-guide-icon-512.png",
  "./icons/seaweed-guide-icon-maskable-512.png",
  "./icons/seaweed-guide-apple-touch-icon.png",
  "./og.png"
];

/* Only this app's own folder and own cache: several apps share the
   stanleywoosweeleong.github.io origin, and a plain cache lookup would search all of them. */
var SCOPE = self.registration.scope;
function fromCache(req){ return caches.open(CACHE).then(function(c){ return c.match(req); }); }

function sameBytes(a, b){
  if (a.byteLength !== b.byteLength) return false;
  var x = new Uint8Array(a), y = new Uint8Array(b);
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}

/* Fetch one file past the HTTP cache and store it. Resolves "changed" when a
   copy was already cached and the new one differs, "same" when it was stored,
   "fail" on any error. Errors and non-200 responses leave the cache alone, so
   a 404/503 can never replace the app. */
function refresh(url){
  return fetch(url, { cache: "no-cache" }).then(function(res){
    if (!res || !res.ok) return "fail";
    return caches.open(CACHE).then(function(c){
      return c.match(url).then(function(old){
        return Promise.all([
          old ? old.arrayBuffer() : null,
          res.clone().arrayBuffer()
        ]).then(function(b){
          var changed = !!b[0] && !sameBytes(b[0], b[1]);
          return c.put(url, res).then(function(){ return changed ? "changed" : "same"; });
        });
      });
    });
  }).catch(function(){ return "fail"; });
}

var OTHERS = SHELL.filter(function(u){ return u !== INDEX; });
function refreshOthers(){ return Promise.all(OTHERS.map(refresh)); }
/* only files not yet in the cache (e.g. after an install that lost one) */
function fillMissing(){
  return caches.open(CACHE).then(function(c){
    return Promise.all(OTHERS.map(function(u){ return c.match(u).then(function(hit){ return hit ? null : refresh(u); }); }));
  });
}

/* install: the app itself must be in the cache before this worker is allowed
   to take over; if index.html can't be fetched, installing fails and the
   browser simply tries again on the next visit. Safe to take over at once
   because the cache name is stable. */
self.addEventListener("install", function(e){
  e.waitUntil(
    refresh(INDEX).then(function(st){
      if (st === "fail") return fromCache(INDEX).then(function(hit){ if (!hit) throw new Error("index.html not cached"); });
    }).then(refreshOthers).then(function(){ return self.skipWaiting(); })
  );
});

/* activate: delete only THIS app's other caches (e.g. old versioned ones).
   Cache Storage is shared by the whole origin — on <user>.github.io that is
   every project page — so never delete caches without our prefix. */
self.addEventListener("activate", function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.map(function(k){
        return (k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE) ? caches.delete(k) : null;
      }));
    }).then(function(){ return self.clients.claim(); })
  );
});

/* fetch:
   - navigations  → the cached app, instantly; network only if nothing is cached
   - same-origin  → cache first, then network, and cache what comes back
   - cross-origin → left alone (API calls etc. are the page's business)
   Freshness is handled by the "check" message, not here. */
self.addEventListener("fetch", function(e){
  var req = e.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  if (req.url.indexOf(SCOPE) !== 0) return;

  /* the app itself: the root of this folder and index.html */
  var appPage = (req.url.split(/[?#]/)[0] === SCOPE || req.url.split(/[?#]/)[0] === SCOPE + "index.html");
  if (req.mode === "navigate" && !appPage){
    /* any other page in this folder (e.g. the dated copy): network, then its own saved copy */
    e.respondWith(fetch(req).catch(function(){ return fromCache(req).then(function(hit){ return hit || fromCache(INDEX); }); }));
    return;
  }
  if (req.mode === "navigate"){
    e.respondWith(
      fromCache(INDEX).then(function(hit){
        if (hit) return hit;
        return fetch(req).then(function(res){
          if (res.ok){
            var copy = res.clone();
            caches.open(CACHE).then(function(c){ c.put(INDEX, copy); });
          }
          return res;
        });
      })
    );
    return;
  }

  e.respondWith(
    fromCache(req).then(function(hit){
      if (hit) return hit;
      return fetch(req).then(function(res){
        if (res && res.status === 200 && res.type === "basic"){
          var copy = res.clone();
          caches.open(CACHE).then(function(c){ c.put(req, copy); });
        }
        return res;
      });
    })
  );
});

/* "check" from a page: fetch only index.html. If it changed, refresh the
   other shell files too (a new deploy) and tell every open window so each can
   offer a reload; otherwise just fill in any file missing from the cache. */
self.addEventListener("message", function(e){
  if (e.data !== "check") return;
  e.waitUntil(
    refresh(INDEX).then(function(st){
      if (st !== "changed") return fillMissing();
      return refreshOthers().then(function(){
        return self.clients.matchAll({ type: "window" }).then(function(list){
          list.forEach(function(c){ c.postMessage("updated"); });
        });
      });
    })
  );
});
