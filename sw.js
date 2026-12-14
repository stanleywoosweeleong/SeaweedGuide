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
/* refresh every other shell file; resolves true only if none failed */
function refreshOthers(){
  return Promise.all(OTHERS.map(refresh)).then(function(st){ return st.indexOf("fail") < 0; });
}

/* When the other files were last all re-checked, kept as a tiny entry in our
   own cache (a service worker has no localStorage). Icons, the manifest and
   og.png can change without index.html changing, so they are re-checked about
   once a day as well. */
var DAY = 24 * 60 * 60 * 1000;
var STAMP = new URL("./__last-full-check", self.registration.scope).href;
function lastFull(){
  return caches.open(CACHE).then(function(c){ return c.match(STAMP); })
    .then(function(r){ return r ? r.text().then(Number) : 0; }).catch(function(){ return 0; });
}
/* An install that brought a new index.html leaves this marker, so that once
   the new worker is active it can still tell open windows to offer a reload
   (the worker may be stopped between install and activate, so it is kept in
   the cache, not in a variable). */
var PENDING = new URL("./__pending-update", self.registration.scope).href;
function setPending(){
  return caches.open(CACHE).then(function(c){ return c.put(PENDING, new Response("1")); }).catch(function(){});
}
function takePending(){
  return caches.open(CACHE).then(function(c){
    return c.match(PENDING).then(function(hit){ return hit ? c.delete(PENDING).then(function(){ return true; }) : false; });
  }).catch(function(){ return false; });
}
function tellWindows(){
  return self.clients.matchAll({ type: "window" }).then(function(list){
    list.forEach(function(c){ c.postMessage("updated"); });
  });
}
/* store a copy in our cache and keep the event alive until it is written */
function keep(e, key, res){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.put(key, res); }).catch(function(){}));
}

/* after a full re-check: record the time if every file came back; if any
   failed, forget the time so the next check tries them all again */
function markFull(ok){
  return caches.open(CACHE).then(function(c){
    return ok ? c.put(STAMP, new Response(String(Date.now()))) : c.delete(STAMP);
  }).catch(function(){});
}

/* Small page shown when another page of this folder is opened offline and
   was never saved, instead of silently showing the app in its place. */
function offlinePage(){
  var html = '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Offline</title></head><body style="font:20px/1.5 system-ui,sans-serif;background:#FBF8F1;color:#161616;padding:1.5rem;max-width:32rem;margin:auto">' +
    '<p><b>这个页面没有存在手机里，要上网才能打开。</b></p>' +
    '<p><b>This page isn’t saved on this phone. Connect to the internet to open it.</b></p>' +
    '<p><b>Halaman ini tidak disimpan dalam telefon ini. Sambung ke internet untuk membukanya.</b></p>' +
    '<p><a href="./" style="color:#14696E">海藻精指南 · Seaweed Guide · Panduan Rumpai Laut</a></p></body></html>';
  return new Response(html, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}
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
      if (st === "changed") return setPending();
      if (st === "fail") return fromCache(INDEX).then(function(hit){ if (!hit) throw new Error("index.html not cached"); });
    }).then(refreshOthers).then(markFull).then(function(){ return self.skipWaiting(); })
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
      .then(takePending).then(function(had){ if (had) return tellWindows(); })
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
    /* any other page in this folder (e.g. the dated copy): network (saving a
       good copy), then its own saved copy, then a short offline message */
    e.respondWith(
      fetch(req).then(function(res){
        if (res && res.ok && res.type === "basic") keep(e, req.url.split(/[?#]/)[0], res.clone());
        return res;
      }).catch(function(){
        return fromCache(req.url.split(/[?#]/)[0]).then(function(hit){ return hit || offlinePage(); });
      })
    );
    return;
  }
  if (req.mode === "navigate"){
    e.respondWith(
      fromCache(INDEX).then(function(hit){
        if (hit) return hit;
        return fetch(req).then(function(res){
          if (res.ok) keep(e, INDEX, res.clone());
          return res;
        }).catch(offlinePage);
      })
    );
    return;
  }

  e.respondWith(
    fromCache(req).then(function(hit){
      if (hit) return hit;
      return fetch(req).then(function(res){
        if (res && res.status === 200 && res.type === "basic") keep(e, req, res.clone());
        return res;
      });
    })
  );
});

/* "check" from a page: fetch only index.html. If it changed, refresh the
   other shell files too (a new deploy) and tell every open window so each can
   offer a reload. Otherwise re-check the other files if that hasn't been done
   for a day, or else just fill in any file missing from the cache.
   Several open windows can ask at once; they all share one run. */
var running = null;
function check(){
  return refresh(INDEX).then(function(st){
    if (st === "changed"){
      return refreshOthers().then(markFull).then(tellWindows);
    }
    return lastFull().then(function(t){
      if (Date.now() - t > DAY) return refreshOthers().then(markFull);
      return fillMissing();
    });
  });
}
self.addEventListener("message", function(e){
  if (e.data !== "check") return;
  if (!running){
    running = check().then(function(){ running = null; }, function(){ running = null; });
  }
  e.waitUntil(running);
});
