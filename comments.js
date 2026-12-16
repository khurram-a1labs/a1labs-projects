/*
  Prototype comments
  Figma-style comments pinned to any spot on an HTML page.

  Add it to a page once, just before </body>:
    <script src="comments.js" data-page="Landing Page" data-page-id="ironmodus-landing-page" data-accent="#023531" defer></script>

  Script tag options
    data-page           Name shown in the comment list. Default: the page title.
    data-page-id        Stable id for the page, usually the file name without .html.
    data-accent         Colour for pins and buttons. Default: #2563EB.
    data-routes="hash"  Use this when the page switches screens with #addresses (like #about).
    data-default-route  The screen to assume when the address has no #part.

  A page that switches screens without changing its address can describe its screens
  before this script runs:
    window.prototypeCommentsScreen = { key: () => 'screen-id', go: key => { ...show that screen... } };
*/
(function () {
  'use strict';

  /* ================================================================
     BACKEND SETTINGS: the only part you need to edit.
     Fill in Supabase OR Firebase to share comments with everyone.
     Leave both empty and comments are saved in each viewer's browser only.
     Setup steps are in SETUP.md.
     ================================================================ */
  var CONFIG = {
    project: 'aerial-titans-ironmodus', // groups the comments of every page in this folder

    supabase: {
      url: '',      // e.g. https://abcdefgh.supabase.co
      anonKey: '',  // Project settings > API keys: the publishable key (or the older anon key)
      table: 'prototype_comments'
    },

    firebase: {
      apiKey: '',
      authDomain: '',
      projectId: '',
      appId: '',
      collection: 'prototype_comments'
    }
  };
  /* ================================================================ */

  if (window.__prototypeComments) return;
  window.__prototypeComments = true;

  var FIREBASE_SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  var me = document.currentScript || document.querySelector('script[src*="comments.js"]');
  var attr = function (n, d) { var v = me && me.getAttribute(n); return v == null || v === '' ? d : v; };
  var fileName = decodeURIComponent(location.pathname.split('/').pop() || '');
  var PAGE = {
    id: attr('data-page-id', fileName.replace(/\.html?$/i, '') || 'index'),
    name: attr('data-page', document.title || 'Page'),
    accent: attr('data-accent', '#2563EB'),
    hash: attr('data-routes', '') === 'hash',
    defRoute: attr('data-default-route', '')
  };
  PAGE.file = attr('data-file', PAGE.id + '.html');

  /* ---------- small helpers ---------- */
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var narrowMQ = matchMedia('(max-width: 600px)');
  var coarse = matchMedia('(pointer: coarse)').matches;
  var narrow = function () { return narrowMQ.matches; };
  var clamp = function (v, a, b) { return Math.min(b, Math.max(a, v)); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var frames = function (n) { return new Promise(function (r) { var k = function () { if (--n <= 0) r(); else requestAnimationFrame(k); }; requestAnimationFrame(k); }); };
  var clip = function (s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1).trim() + '…' : s; };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    sget: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    sset: function (k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) {} }
  };
  function uid() {
    if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch (e) {} }
    var b = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(b) : b.forEach(function (_, i) { b[i] = Math.random() * 256 | 0; });
    b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128;
    var h = Array.prototype.map.call(b, function (x) { return (x + 256).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }
  function rgba(hex, a) {
    var m = String(hex).replace('#', '');
    if (m.length === 3) m = m.split('').map(function (c) { return c + c; }).join('');
    var n = parseInt(m.slice(0, 6), 16);
    if (isNaN(n)) return 'rgba(37,99,235,' + a + ')';
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function ago(iso) {
    var t = Date.parse(iso); if (isNaN(t)) return '';
    var s = Math.max(0, (Date.now() - t) / 1000);
    if (s < 45) return 'just now';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    if (s < 7 * 86400) return Math.round(s / 86400) + 'd ago';
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }
  var fullDate = function (iso) { var t = Date.parse(iso); return isNaN(t) ? '' : new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }); };
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.async = true;
      s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + src)); };
      document.head.appendChild(s);
    });
  }

  /* ---------- which screen is showing ---------- */
  var hook = function () { return window.prototypeCommentsScreen; };
  var hasScreens = function () { var h = hook(); return PAGE.hash || !!(h && typeof h.key === 'function'); };
  function screenKey() {
    var h = hook();
    if (h && typeof h.key === 'function') { try { return String(h.key() || ''); } catch (e) { return ''; } }
    if (PAGE.hash) { var r = location.hash.slice(1); try { r = decodeURIComponent(r); } catch (e) {} return r || PAGE.defRoute; }
    return '';
  }
  function screenLabel() {
    if (!hasScreens()) return '';
    var levels = ['h1', 'h2'];
    for (var l = 0; l < levels.length; l++) {
      var hs = document.querySelectorAll(levels[l]);
      for (var i = 0; i < hs.length; i++) {
        var b = hs[i].getBoundingClientRect();
        if (b.width > 2 && b.height > 2 && hs[i].getClientRects().length) { var t = clip(hs[i].textContent, 60); if (t) return t; }
      }
    }
    return '';
  }
  var hrefFor = function (screen) { return PAGE.file + (PAGE.hash && screen ? '#' + encodeURI(screen) : ''); };

  /* ================================================================
     BACKENDS. Each one reports the full list of records through emit().
     ================================================================ */
  function memoryAdapter() {
    var rows = [], emit;
    return { name: 'memory', shared: false, start: function (e) { emit = e; emit(rows.slice()); }, refresh: function () { emit(rows.slice()); },
      add: function (r) { rows.push(r); }, update: function (id, p) { rows.forEach(function (r) { if (r.id === id) Object.assign(r, p); }); } };
  }
  function localAdapter() {
    var KEY = 'prototype-comments:' + CONFIG.project, emit;
    try { localStorage.setItem(KEY + ':test', '1'); localStorage.removeItem(KEY + ':test'); } catch (e) { return memoryAdapter(); }
    var read = function () { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
    var write = function (rows) { localStorage.setItem(KEY, JSON.stringify(rows)); };
    return {
      name: 'local', shared: false,
      start: function (e) { emit = e; emit(read()); addEventListener('storage', function (ev) { if (ev.key === KEY) emit(read()); }); },
      refresh: function () { emit(read()); },
      add: function (rec) { var rows = read(); rows.push(rec); write(rows); },
      update: function (id, patch) { var rows = read(); rows.forEach(function (r) { if (r.id === id) Object.assign(r, patch); }); write(rows); }
    };
  }
  function supabaseAdapter(c) {
    var base = c.url.replace(/\/+$/, '') + '/rest/v1/' + encodeURIComponent(c.table || 'prototype_comments');
    var H = { apikey: c.anonKey, 'Content-Type': 'application/json' };
    if (/^eyJ/.test(c.anonKey)) H.Authorization = 'Bearer ' + c.anonKey; // older anon keys are JWTs; newer publishable keys go in apikey only
    var emit;
    var toRow = function (r) {
      return { id: r.id, project: r.project, parent_id: r.parentId || null, page: r.page, screen: r.screen || '', page_name: r.pageName, screen_name: r.screenName || '',
        href: r.href, anchor: r.anchor || null, author: r.author, body: r.body, status: r.status, created_at: r.createdAt, resolved_at: r.resolvedAt || null };
    };
    var fromRow = function (w) {
      return { id: w.id, project: w.project, parentId: w.parent_id || null, page: w.page, screen: w.screen || '', pageName: w.page_name, screenName: w.screen_name || '',
        href: w.href, anchor: w.anchor, author: w.author, body: w.body, status: w.status || 'open', createdAt: w.created_at, resolvedAt: w.resolved_at || null };
    };
    var patchRow = function (p) { var o = {}; if ('status' in p) o.status = p.status; if ('resolvedAt' in p) o.resolved_at = p.resolvedAt; return o; };
    function req(url, opt) {
      return fetch(url, opt).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error('Supabase ' + r.status + ' ' + t.slice(0, 160)); });
        return r.status === 204 || r.status === 201 ? null : r.json();
      });
    }
    function pull() {
      return req(base + '?select=*&project=eq.' + encodeURIComponent(CONFIG.project) + '&order=created_at.asc', { headers: H })
        .then(function (rows) { emit((rows || []).map(fromRow)); });
    }
    return {
      name: 'supabase', shared: true, poll: true,
      start: function (e) { emit = e; return pull(); },
      refresh: pull,
      add: function (rec) { return req(base, { method: 'POST', headers: Object.assign({ Prefer: 'return=minimal' }, H), body: JSON.stringify(toRow(rec)) }); },
      update: function (id, patch) { return req(base + '?id=eq.' + encodeURIComponent(id), { method: 'PATCH', headers: Object.assign({ Prefer: 'return=minimal' }, H), body: JSON.stringify(patchRow(patch)) }); }
    };
  }
  function firebaseAdapter(c) {
    var col;
    var KEYS = ['project', 'parentId', 'page', 'screen', 'pageName', 'screenName', 'href', 'anchor', 'author', 'body', 'status', 'createdAt', 'resolvedAt'];
    var toDoc = function (r) { var o = {}; KEYS.forEach(function (k) { o[k] = r[k] === undefined ? null : r[k]; }); return o; };
    return {
      name: 'firebase', shared: true,
      start: function (emit) {
        return loadScript(FIREBASE_SDK + 'firebase-app-compat.js')
          .then(function () { return loadScript(FIREBASE_SDK + 'firebase-firestore-compat.js'); })
          .then(function () {
            var fb = window.firebase;
            var app = fb.apps.length ? fb.app() : fb.initializeApp({ apiKey: c.apiKey, authDomain: c.authDomain, projectId: c.projectId, appId: c.appId });
            col = app.firestore().collection(c.collection || 'prototype_comments');
            return new Promise(function (res, rej) {
              var first = true;
              col.where('project', '==', CONFIG.project).onSnapshot(function (snap) {
                emit(snap.docs.map(function (d) { var o = d.data(); o.id = d.id; o.screen = o.screen || ''; o.status = o.status || 'open'; return o; }));
                if (first) { first = false; res(); }
              }, function (err) { if (first) { first = false; rej(err); } else setStatus('error'); });
            });
          });
      },
      refresh: function () {},
      add: function (rec) { return col.doc(rec.id).set(toDoc(rec)); },
      update: function (id, patch) { return col.doc(id).update(patch); }
    };
  }
  function pickBackend() {
    var s = CONFIG.supabase || {}, f = CONFIG.firebase || {};
    if (s.url && s.anonKey) return supabaseAdapter(s);
    if (f.apiKey && f.projectId) return firebaseAdapter(f);
    return localAdapter();
  }

  /* ================================================================
     STATE
     ================================================================ */
  var NAME_KEY = 'prototype-comments:name';
  var state = {
    server: [], items: [], byId: {}, num: {},
    panel: false, tab: 'open', onlyHere: false, menu: false,
    mode: false, draft: null, openId: null, focusId: null,
    name: store.get(NAME_KEY) || '', status: 'connecting'
  };
  var pending = { adds: {}, patches: {} };
  var backend = pickBackend();

  function rebuild() {
    var map = {};
    state.server.forEach(function (r) { map[r.id] = Object.assign({}, r); });
    Object.keys(pending.adds).forEach(function (id) { if (!map[id]) map[id] = Object.assign({}, pending.adds[id]); });
    Object.keys(pending.patches).forEach(function (id) { if (map[id]) Object.assign(map[id], pending.patches[id]); });
    var all = Object.keys(map).map(function (k) { return map[k]; });
    var t = function (r) { var v = Date.parse(r.createdAt); return isNaN(v) ? 0 : v; };
    all.sort(function (a, b) { return t(a) - t(b) || (a.id < b.id ? -1 : 1); });
    state.items = all; state.byId = map; state.num = {};
    var n = 0;
    all.forEach(function (r) { if (!r.parentId) state.num[r.id] = ++n; });
    renderAll();
  }
  var tops = function () { return state.items.filter(function (r) { return !r.parentId; }); };
  var repliesOf = function (id) { return state.items.filter(function (r) { return r.parentId === id; }); };
  var isHere = function (r) { return r.page === PAGE.id && (r.screen || '') === screenKey(); };

  function write(kind, a, b) {
    if (kind === 'add') pending.adds[a.id] = a;
    else pending.patches[a] = Object.assign({}, pending.patches[a] || {}, b);
    rebuild();
    return Promise.resolve()
      .then(function () { return kind === 'add' ? backend.add(a) : backend.update(a, b); })
      .then(function () { return backend.refresh && backend.refresh(); })
      .then(function () { if (kind === 'add') delete pending.adds[a.id]; else delete pending.patches[a]; rebuild(); return true; })
      .catch(function (err) {
        console.warn('[comments]', err);
        if (kind === 'add') delete pending.adds[a.id]; else delete pending.patches[a];
        rebuild();
        toast('Couldn’t save that. Check your connection and try again.');
        return false;
      });
  }

  /* ================================================================
     ANCHORS: a CSS path to the clicked element plus the spot inside it
     ================================================================ */
  var host, shadowRef;
  function ours(el) { return !!el && (el === host || (el.getRootNode && el.getRootNode() === shadowRef) || (!!host && host.contains(el))); }
  function pathFor(el, useIds) {
    var parts = [];
    while (el && el.nodeType === 1 && el !== document.documentElement) {
      if (el === document.body) { parts.unshift('body'); break; }
      if (useIds && el.id && document.querySelectorAll('#' + CSS.escape(el.id)).length === 1) { parts.unshift('#' + CSS.escape(el.id)); break; }
      var tag = el.localName, i = 1, s = el;
      while ((s = s.previousElementSibling)) if (s.localName === tag) i++;
      parts.unshift(CSS.escape(tag) + ':nth-of-type(' + i + ')');
      el = el.parentElement;
    }
    return parts.join(' > ');
  }
  function selectorFor(el) {
    var s = pathFor(el, true);
    try { if (document.querySelector(s) === el) return s; } catch (e) {}
    return pathFor(el, false);
  }
  function pickTarget(x, y) {
    var list = document.elementsFromPoint(x, y);
    for (var i = 0; i < list.length; i++) {
      var el = list[i];
      if (ours(el)) continue;
      if (el === document.documentElement) return document.body;
      if (el instanceof SVGElement) { var top = el.ownerSVGElement || el; while (top.ownerSVGElement) top = top.ownerSVGElement; el = top; }
      return el;
    }
    return document.body;
  }
  var docW = function () { return Math.max(document.documentElement.scrollWidth, innerWidth); };
  function anchorAt(el, x, y) {
    var b = el.getBoundingClientRect();
    return {
      sel: selectorFor(el),
      rx: +clamp((x - b.left) / (b.width || 1), 0, 1).toFixed(4),
      ry: +clamp((y - b.top) / (b.height || 1), 0, 1).toFixed(4),
      px: +((x + scrollX) / docW()).toFixed(4), py: Math.round(y + scrollY), vw: innerWidth
    };
  }
  function findEl(a) {
    if (!a || !a.sel) return null;
    try { return document.querySelector(a.sel); } catch (e) { return null; }
  }
  // Where a record's pin goes right now: viewport x/y and whether it sits on its element.
  function locate(a) {
    var el = findEl(a);
    if (el) {
      var b = el.getBoundingClientRect();
      if ((b.width > 0 || b.height > 0) && el.getClientRects().length) return { x: b.left + a.rx * b.width, y: b.top + a.ry * b.height, el: el, exact: true };
    }
    if (!a) return null;
    return { x: a.px * docW() - scrollX, y: a.py - scrollY, el: null, exact: false };
  }
  // Hidden when its element is scrolled out of a clipping box or covered by something else.
  function unobstructed(p) {
    if (!p.el) return true;
    var n = p.el.parentElement;
    while (n && n !== document.body && n !== document.documentElement) {
      var cs = getComputedStyle(n);
      if (/(hidden|auto|scroll|clip)/.test(cs.overflowX + cs.overflowY)) {
        var r = n.getBoundingClientRect();
        if (p.x < r.left - 1 || p.x > r.right + 1 || p.y < r.top - 1 || p.y > r.bottom + 1) return false;
      }
      if (cs.position === 'fixed') break;
      n = n.parentElement;
    }
    if (p.x < 0 || p.y < 0 || p.x > innerWidth || p.y > innerHeight) return true;
    var hits = document.elementsFromPoint(p.x, p.y);
    for (var i = 0; i < hits.length; i++) {
      var h = hits[i];
      if (ours(h)) continue;
      if (h === document.documentElement || h === document.body) return true;
      return h === p.el || p.el.contains(h) || h.contains(p.el);
    }
    return true;
  }

  /* ================================================================
     UI
     ================================================================ */
  var ICONS = {
    add: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M12 7v6"/><path d="M9 10h6"/>',
    list: '<path d="M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z"/><path d="M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    reopen: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
    send: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    file: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"/><path d="M14 2v5a1 1 0 0 0 1 1h5"/>',
    reply: '<path d="m15 10 5 5-5 5"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>'
  };
  var icon = function (n, s) { return '<svg viewBox="0 0 24 24" width="' + (s || 18) + '" height="' + (s || 18) + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[n] + '</svg>'; };
  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) {
      var v = props[k]; if (v == null || v === false) return;
      if (k === 'class') el.className = v; else if (k === 'text') el.textContent = v; else if (k === 'html') el.innerHTML = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) { var c = arguments[i]; if (c == null || c === false) continue; el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }
    return el;
  }

  var CURSOR = 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><path d="M3 25V8a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 8v8M10 12h8" stroke="#111" stroke-width="1.8" stroke-linecap="round"/></svg>') + '") 3 25, crosshair';

  var CSS_TEXT = [
    ':host{all:initial}',
    '*{box-sizing:border-box}[hidden]{display:none!important}',
    '.root{--ink:#15171c;--mut:#5d6370;--line:#e4e6eb;--soft:#f3f4f6;--bg:#fff;--grey:#8a909c;--ease:cubic-bezier(.22,1,.36,1);font:14px/1.45 var(--font);color:var(--ink);-webkit-font-smoothing:antialiased;letter-spacing:normal;text-align:left}',
    'button,input,textarea{font:inherit;color:inherit;letter-spacing:normal}',
    'button{cursor:pointer}',
    ':focus-visible{outline:2px solid var(--ac);outline-offset:2px}',
    '.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}',
    /* floating button */
    '.fab{position:fixed;right:20px;bottom:calc(20px + var(--lift,0px));display:flex;align-items:center;gap:2px;padding:4px;background:var(--bg);border:1px solid rgba(16,24,40,.08);border-radius:999px;box-shadow:0 1px 2px rgba(16,24,40,.08),0 10px 28px -8px rgba(16,24,40,.28);pointer-events:auto;transition:bottom .3s var(--ease),right .3s var(--ease),opacity .2s}',
    '.fab button{height:40px;display:inline-flex;align-items:center;gap:8px;padding:0 14px;border:0;border-radius:999px;background:transparent;font-weight:600;font-size:14px;transition:background-color .2s var(--ease),color .2s var(--ease)}',
    '.fab button:hover{background:var(--soft)}',
    '.fab .add[aria-pressed=true]{background:var(--ac);color:#fff}',
    '.fab .list{padding:0 10px}.fab .list[aria-expanded=true]{background:var(--soft)}',
    '.fab .sep{width:1px;height:22px;background:var(--line)}',
    '.badge{min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--ac);color:#fff;font-size:11.5px;font-weight:700;line-height:20px;text-align:center}',
    '.root.panel-on .fab{right:392px}',
    /* comment mode */
    '.shield{position:fixed;inset:0;pointer-events:auto;cursor:' + CURSOR + ';touch-action:manipulation}',
    '.hover{position:fixed;left:0;top:0;border:1.5px dashed var(--ac);border-radius:6px;background:var(--ac-a08);pointer-events:none;transition:transform .12s var(--ease),width .12s var(--ease),height .12s var(--ease)}',
    '.hint{position:fixed;top:16px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;padding:6px 6px 6px 16px;background:var(--ink);color:#fff;border-radius:999px;box-shadow:0 10px 28px -8px rgba(16,24,40,.4);pointer-events:auto;white-space:nowrap;font-weight:500;animation:fadeDown .25s var(--ease)}',
    '.hint button{height:30px;padding:0 12px;border:0;border-radius:999px;background:rgba(255,255,255,.14);color:#fff;font-weight:600;font-size:13px}',
    '.hint button:hover{background:rgba(255,255,255,.24)}',
    '.hint kbd{font:inherit;font-size:12px;padding:1px 6px;border-radius:5px;background:rgba(255,255,255,.14)}',
    /* pins */
    '.layer{position:fixed;inset:0;pointer-events:none;overflow:hidden}',
    '.pin{position:absolute;left:0;top:0;width:30px;height:30px;margin:0;padding:0;border:0;background:none;pointer-events:auto;will-change:transform}',
    '.pin .pi{position:absolute;inset:0;display:grid;place-items:center;border-radius:15px 15px 15px 3px;background:var(--ac);color:#fff;font-size:12px;font-weight:700;border:2px solid #fff;box-shadow:0 2px 8px rgba(16,24,40,.3);transform-origin:0 100%;animation:drop .28s var(--ease);transition:background-color .2s,box-shadow .2s}',
    '.pin:hover .pi{box-shadow:0 0 0 4px var(--ac-a25),0 2px 8px rgba(16,24,40,.3)}',
    '.pin.sel .pi{box-shadow:0 0 0 4px var(--ac-a35),0 2px 8px rgba(16,24,40,.3)}',
    '.pin.res .pi{background:var(--grey)}',
    '.pin.res.sel .pi{box-shadow:0 0 0 4px rgba(138,144,156,.35),0 2px 8px rgba(16,24,40,.3)}',
    '.pin.approx .pi{border-style:dashed}',
    '.pin.draft .pi{background:var(--ac)}',
    '.pin.pulse .pi::after{content:"";position:absolute;inset:-2px;border-radius:inherit;animation:pulse .4s ease-out 3}',
    '.pin.res.pulse .pi::after{--pc:rgba(138,144,156,.6)}',
    '@keyframes drop{from{opacity:0;transform:translateY(-10px) scale(.6)}}',
    '@keyframes pulse{from{box-shadow:0 0 0 0 var(--pc,var(--ac-a60))}to{box-shadow:0 0 0 14px rgba(0,0,0,0)}}',
    '@keyframes fadeDown{from{opacity:0;transform:translate(-50%,-6px)}}',
    '@keyframes popIn{from{opacity:0;transform:translateY(4px) scale(.98)}}',
    '@keyframes sheetIn{from{transform:translateY(100%)}}',
    /* popovers */
    '.pop{position:fixed;left:0;top:0;width:320px;max-width:calc(100vw - 24px);max-height:min(460px,calc(100vh - 24px));display:flex;flex-direction:column;background:var(--bg);border:1px solid var(--line);border-radius:14px;box-shadow:0 18px 40px -12px rgba(16,24,40,.32),0 2px 6px rgba(16,24,40,.06);pointer-events:auto;animation:popIn .22s var(--ease);overflow:hidden}',
    '.pop form,.pop .bd{padding:14px}',
    '.pop:focus{outline:none}',
    '.fld{display:grid;gap:6px;margin-bottom:10px}',
    '.fld span{font-size:12.5px;font-weight:600;color:var(--mut)}',
    'input.in,textarea.in{width:100%;border:1px solid #cfd3da;border-radius:9px;background:#fff;padding:9px 11px;font-size:14px;outline:none;transition:border-color .15s,box-shadow .15s}',
    'textarea.in{resize:vertical;min-height:76px;display:block}',
    'input.in:focus,textarea.in:focus{border-color:var(--ac);box-shadow:0 0 0 3px var(--ac-a20)}',
    '.who{display:flex;align-items:center;gap:6px;margin-bottom:8px;font-size:12.5px;color:var(--mut)}',
    '.who b{color:var(--ink);font-weight:600}',
    '.lnk{border:0;background:none;padding:2px;color:var(--ac);font-weight:600;font-size:12.5px}',
    '.lnk:hover{text-decoration:underline;text-underline-offset:3px}',
    '.acts{display:flex;justify-content:flex-end;gap:8px;margin-top:10px}',
    '.btn{height:36px;display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 14px;border-radius:9px;border:1px solid transparent;font-weight:600;font-size:13.5px;transition:background-color .15s,border-color .15s,opacity .15s}',
    '.btn.pri{background:var(--ac);color:#fff}.btn.pri:hover{filter:brightness(1.08)}',
    '.btn.pri:disabled{opacity:.45;cursor:not-allowed;filter:none}',
    '.btn.ghost{background:#fff;border-color:#d5d9e0}.btn.ghost:hover{background:var(--soft)}',
    '.btn.sm{height:32px;padding:0 11px;font-size:13px}',
    '.ib{width:32px;height:32px;display:inline-grid;place-items:center;border:0;border-radius:8px;background:transparent;color:var(--mut);flex:none;transition:background-color .15s,color .15s}',
    '.ib:hover{background:var(--soft);color:var(--ink)}',
    '.ib.ok:hover{color:#16794a;background:#ecf7f0}',
    '.num{flex:none;min-width:22px;height:22px;padding:0 6px;display:inline-grid;place-items:center;border-radius:11px 11px 11px 3px;background:var(--ac);color:#fff;font-size:11.5px;font-weight:700}',
    '.num.res{background:var(--grey)}',
    /* thread */
    '.th-h{display:flex;align-items:center;gap:8px;padding:10px 8px 10px 14px;border-bottom:1px solid var(--line)}',
    '.th-h .where{flex:1;min-width:0;font-size:12.5px;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.tag{display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:6px;background:#ecf7f0;color:#0f5132;font-size:12px;font-weight:600}',
    '.msgs{list-style:none;margin:0;padding:6px 14px;overflow:auto;flex:1}',
    '.msgs li{padding:8px 0}.msgs li+li{border-top:1px solid var(--soft)}',
    '.mh{display:flex;align-items:baseline;gap:8px;margin-bottom:2px}',
    '.mh b{font-weight:600;font-size:13.5px}',
    '.mh time,.meta time{font-size:12px;color:var(--mut)}',
    '.msgs p{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}',
    '.note{margin:0 14px 10px;padding:8px 10px;border-radius:8px;background:var(--soft);font-size:12.5px;color:var(--mut)}',
    '.rep{padding:10px 14px 12px;border-top:1px solid var(--line)}',
    '.rep .row{display:flex;gap:8px;align-items:flex-end}',
    '.rep textarea.in{min-height:40px;height:40px;resize:none}',
    '.send{width:40px;height:40px;flex:none;display:grid;place-items:center;border:0;border-radius:9px;background:var(--ac);color:#fff}',
    '.send:disabled{opacity:.4;cursor:not-allowed}',
    /* panel */
    '.panel{position:fixed;top:0;right:0;bottom:0;width:372px;max-width:100vw;display:flex;flex-direction:column;background:var(--bg);border-left:1px solid var(--line);box-shadow:-18px 0 40px -24px rgba(16,24,40,.35);pointer-events:auto;transform:translateX(100%);visibility:hidden;transition:transform .3s var(--ease),visibility 0s linear .3s}',
    '.panel.on{transform:none;visibility:visible;transition:transform .3s var(--ease),visibility 0s}',
    '.p-h{display:flex;align-items:center;gap:6px;padding:14px 12px 10px 18px}',
    '.p-h h2{flex:1;margin:0;font-size:16px;font-weight:650;letter-spacing:-.01em}',
    '.tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0 16px;padding:4px;border-radius:10px;background:var(--soft)}',
    '.tabs button{height:32px;border:0;border-radius:7px;background:transparent;font-weight:600;font-size:13px;color:var(--mut);transition:background-color .2s,color .2s}',
    '.tabs button[aria-selected=true]{background:#fff;color:var(--ink);box-shadow:0 1px 2px rgba(16,24,40,.1)}',
    '.tabs button span{margin-left:4px;color:var(--mut);font-weight:500}',
    '.tools{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:12px 16px 8px}',
    '.chk{display:inline-flex;align-items:center;gap:8px;font-size:13px;color:var(--mut);cursor:pointer}',
    '.chk input{width:16px;height:16px;margin:0;accent-color:var(--ac)}',
    '.list{list-style:none;margin:0;padding:4px 8px 12px;overflow:auto;flex:1}',
    '.it{position:relative;border-radius:10px;transition:background-color .15s}',
    '.it:hover,.it.cur{background:var(--soft)}',
    '.itb{display:flex;gap:10px;width:100%;padding:11px 44px 11px 10px;border:0;background:none;text-align:left;border-radius:10px}',
    '.itb .tx{min-width:0;flex:1;display:grid;gap:3px}',
    '.meta{display:flex;align-items:baseline;gap:8px}',
    '.meta b{font-weight:600;font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.body{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere;font-size:13.5px}',
    '.pg{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--mut);min-width:0}',
    '.pg span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.rc{display:inline-flex;align-items:center;gap:4px;flex:none;font-size:12px;color:var(--mut)}',
    '.it .ib{position:absolute;top:7px;right:6px}',
    '.empty{padding:28px 18px;text-align:center;color:var(--mut);font-size:13.5px}',
    '.empty b{display:block;color:var(--ink);font-weight:600;margin-bottom:4px}',
    '.foot{display:flex;align-items:flex-start;gap:8px;padding:12px 18px;border-top:1px solid var(--line);font-size:12.5px;color:var(--mut)}',
    '.dot{width:8px;height:8px;border-radius:50%;flex:none;margin-top:5px;background:#d4a017}',
    '.dot.ok{background:#16a34a}.dot.err{background:#dc2626}',
    '.menu{position:absolute;top:50px;right:48px;min-width:200px;padding:6px;background:#fff;border:1px solid var(--line);border-radius:12px;box-shadow:0 18px 40px -12px rgba(16,24,40,.32);animation:popIn .18s var(--ease);z-index:2}',
    '.menu button{display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;border:0;border-radius:8px;background:none;font-size:13.5px;text-align:left;color:var(--ink)}',
    '.menu button:hover{background:var(--soft)}',
    '.menu svg{color:var(--mut)}',
    /* toast */
    '.toast{position:fixed;left:50%;bottom:calc(84px + var(--lift,0px));transform:translateX(-50%);display:flex;align-items:center;gap:12px;max-width:calc(100vw - 32px);padding:10px 10px 10px 16px;border-radius:12px;background:var(--ink);color:#fff;font-size:13.5px;box-shadow:0 10px 28px -8px rgba(16,24,40,.45);pointer-events:auto;animation:popIn .2s var(--ease)}',
    '.toast:not(:has(button)){padding-right:16px}',
    '.toast button{height:28px;padding:0 10px;border:0;border-radius:7px;background:rgba(255,255,255,.16);color:#fff;font-weight:600;font-size:13px}',
    /* phones */
    '@media (max-width:600px){',
    '.fab{right:12px;bottom:calc(12px + var(--lift,0px))}',
    '.fab .add .lbl{display:none}.fab .add{padding:0 12px}',
    '.root.panel-on .fab,.root.sheet-on .fab{opacity:0;pointer-events:none}',
    '.hint{top:auto;bottom:calc(76px + var(--lift,0px));animation:none}',
    '.toast{top:calc(12px + env(safe-area-inset-top,0px));bottom:auto}',
    '.pop{left:8px!important;right:8px;top:auto!important;bottom:8px;width:auto;max-width:none;max-height:72vh;border-radius:16px;animation:sheetIn .3s var(--ease)}',
    '.panel{top:auto;left:0;width:auto;height:86vh;border-left:0;border-top:1px solid var(--line);border-radius:18px 18px 0 0;transform:translateY(100%)}',
    'input.in,textarea.in{font-size:16px}',
    '.itb{padding-top:12px;padding-bottom:12px}',
    '}',
    '@media (prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}'
  ].join('\n');

  var root, fab, addBtn, listBtn, badge, shield, hoverBox, hint, layer, layerTop, panel, listEl, tabsEl, footEl, menuEl, chkEl, popC, popT, toastEl;
  var pinEls = {}, draftPin = null;

  function buildUI() {
    host = document.createElement('prototype-comments');
    host.style.cssText = 'position:fixed!important;inset:0!important;z-index:2147483000!important;pointer-events:none!important;display:block!important;margin:0!important;padding:0!important;border:0!important;background:none!important;transform:none!important;filter:none!important;opacity:1!important';
    var shadow = shadowRef = host.attachShadow({ mode: 'open' });
    var style = document.createElement('style'); style.textContent = CSS_TEXT; shadow.appendChild(style);
    var font = getComputedStyle(document.body).fontFamily || '';
    root = h('div', { class: 'root' });
    root.style.setProperty('--font', (font ? font + ',' : '') + 'Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif');
    root.style.setProperty('--ac', PAGE.accent);
    [['--ac-a08', .08], ['--ac-a20', .2], ['--ac-a25', .25], ['--ac-a35', .35], ['--ac-a60', .6]].forEach(function (p) { root.style.setProperty(p[0], rgba(PAGE.accent, p[1])); });
    shadow.appendChild(root);

    layer = h('div', { class: 'layer' });
    layerTop = h('div', { class: 'layer' }); // the selected pin, drawn above the panel so it never hides under it
    shield = h('div', { class: 'shield', hidden: true });
    hoverBox = h('div', { class: 'hover', hidden: true });
    hint = h('div', { class: 'hint', hidden: true, role: 'status' },
      h('span', { text: (coarse ? 'Tap' : 'Click') + ' anywhere to leave a comment' }),
      coarse ? null : h('kbd', { text: 'Esc' }),
      h('button', { type: 'button', text: 'Cancel', onclick: function () { setMode(false); } }));

    addBtn = h('button', { type: 'button', class: 'add', 'aria-pressed': 'false', title: 'Add a comment (C)', html: icon('add') + '<span class="lbl">Comment</span>', onclick: function () { setMode(!state.mode); } });
    badge = h('span', { class: 'badge', hidden: true });
    listBtn = h('button', { type: 'button', class: 'list', 'aria-expanded': 'false', 'aria-controls': 'pc-panel', title: 'All comments', html: icon('list'), onclick: function () { setPanel(!state.panel); } });
    listBtn.appendChild(badge);
    listBtn.appendChild(h('span', { class: 'sr', text: 'Show comments' }));
    fab = h('div', { class: 'fab' }, addBtn, h('span', { class: 'sep' }), listBtn);

    tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Comment status' });
    ['open', 'resolved'].forEach(function (t) {
      tabsEl.appendChild(h('button', { type: 'button', role: 'tab', 'data-t': t, onclick: function () { state.tab = t; state.focusId = null; closeThread(); renderPanel(); kick(); } }));
    });
    chkEl = h('input', { type: 'checkbox', onchange: function () { state.onlyHere = chkEl.checked; renderPanel(); } });
    listEl = h('ul', { class: 'list' });
    footEl = h('div', { class: 'foot', role: 'status' });
    menuEl = h('div', { class: 'menu', role: 'menu', hidden: true },
      h('button', { type: 'button', role: 'menuitem', html: icon('copy', 16) + 'Copy as text', onclick: function () { closeMenu(); exportText(); } }),
      h('button', { type: 'button', role: 'menuitem', html: icon('file', 16) + 'Download CSV', onclick: function () { closeMenu(); exportFile('csv'); } }),
      h('button', { type: 'button', role: 'menuitem', html: icon('file', 16) + 'Download JSON', onclick: function () { closeMenu(); exportFile('json'); } }));
    var expBtn = h('button', { type: 'button', class: 'ib', 'aria-label': 'Export comments', 'aria-haspopup': 'menu', title: 'Export comments', html: icon('download'), onclick: function () { state.menu ? closeMenu() : openMenu(); } });
    panel = h('aside', { class: 'panel', id: 'pc-panel', role: 'complementary', 'aria-label': 'Comments' },
      h('div', { class: 'p-h' }, h('h2', { text: 'Comments' }), expBtn,
        h('button', { type: 'button', class: 'ib', 'aria-label': 'Close comments', title: 'Close', html: icon('x'), onclick: function () { setPanel(false); } })),
      menuEl, tabsEl,
      h('div', { class: 'tools' }, h('label', { class: 'chk' }, chkEl, 'This page only'),
        h('button', { type: 'button', class: 'btn pri sm', html: icon('plus', 16) + 'Add comment', onclick: function () { if (narrow()) setPanel(false); setMode(true); } })),
      listEl, footEl);

    popC = h('div', { class: 'pop', hidden: true, role: 'dialog', 'aria-label': 'New comment' });
    popT = h('div', { class: 'pop', hidden: true, role: 'dialog', tabindex: '-1' });
    toastEl = h('div', { class: 'toast', hidden: true, role: 'status', 'aria-live': 'polite' });

    root.append(layer, shield, hoverBox, panel, layerTop, fab, popT, popC, hint, toastEl);
    // keep typing inside the comment UI away from the page's own keyboard shortcuts
    ['keydown', 'keyup', 'keypress'].forEach(function (t) { shadow.addEventListener(t, function (e) { if (e.key !== 'Escape') e.stopPropagation(); }); });
    document.body.appendChild(host);

    shield.addEventListener('click', function (e) {
      e.preventDefault(); e.stopPropagation();
      var el = pickTarget(e.clientX, e.clientY);
      startDraft(el, e.clientX, e.clientY);
    });
    shield.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') showHover(e.clientX, e.clientY); });
    shield.addEventListener('pointerleave', function () { hoverBox.hidden = true; });
    shield.addEventListener('wheel', function () { hoverBox.hidden = true; }, { passive: true });
  }

  var hoverRaf = 0;
  function showHover(x, y) {
    if (hoverRaf) cancelAnimationFrame(hoverRaf);
    hoverRaf = requestAnimationFrame(function () {
      hoverRaf = 0;
      var el = pickTarget(x, y), b = el.getBoundingClientRect();
      if (el === document.body || b.width * b.height > innerWidth * innerHeight * 0.7) { hoverBox.hidden = true; return; }
      hoverBox.hidden = false;
      hoverBox.style.transform = 'translate(' + (b.left - 3) + 'px,' + (b.top - 3) + 'px)';
      hoverBox.style.width = b.width + 6 + 'px'; hoverBox.style.height = b.height + 6 + 'px';
    });
  }

  /* ---------- comment mode ---------- */
  var returnFocus = null;
  function setMode(on) {
    if (on && state.draft) cancelDraft(true);
    state.mode = !!on;
    shield.hidden = hint.hidden = !on;
    hoverBox.hidden = true;
    addBtn.setAttribute('aria-pressed', String(!!on));
    if (on) { closeThread(); closeMenu(); }
  }

  /* ---------- new comment ---------- */
  function startDraft(el, x, y) {
    state.draft = { anchor: anchorAt(el, x, y), screen: screenKey(), screenName: screenLabel() };
    setMode(false);
    renderDraftPin();
    openComposer();
    keepAboveSheet(state.draft.anchor);
    kick();
  }
  // on phones the box opens as a bottom sheet, so keep the pin in the top part of the screen
  function keepAboveSheet(a) {
    if (!narrow() || !a) return;
    var p = locate(a);
    if (p && p.y > innerHeight * 0.42) window.scrollBy({ top: p.y - innerHeight * 0.28, behavior: reduced.matches ? 'auto' : 'smooth' });
  }
  function renderDraftPin() {
    if (draftPin) { draftPin.remove(); draftPin = null; }
    if (!state.draft) return;
    draftPin = h('button', { type: 'button', class: 'pin draft', tabindex: '-1', 'aria-hidden': 'true' }, h('span', { class: 'pi', text: String(tops().length + 1) }));
    layerTop.appendChild(draftPin);
  }
  function cancelDraft(silent) {
    state.draft = null; popC.hidden = true; popC.textContent = ''; syncSheet();
    if (draftPin) { draftPin.remove(); draftPin = null; }
    if (!silent && returnFocus) { try { returnFocus.focus({ preventScroll: true }); } catch (e) {} }
  }
  function nameFields(form) {
    var nameIn = null;
    if (state.name) {
      form.appendChild(h('div', { class: 'who' }, 'Posting as', h('b', { text: state.name }),
        h('button', { type: 'button', class: 'lnk', text: 'Change', onclick: function (e) {
          var who = e.currentTarget.parentNode; var f = nameInput(); who.replaceWith(f.wrap); f.input.focus(); form._name = f.input;
        } })));
    } else { var f = nameInput(); form.appendChild(f.wrap); nameIn = f.input; }
    form._name = nameIn;
  }
  function nameInput() {
    var input = h('input', { class: 'in', name: 'n', autocomplete: 'name', maxlength: '60', value: state.name || '', required: true });
    return { input: input, wrap: h('label', { class: 'fld' }, h('span', { text: 'Your name' }), input) };
  }
  function openComposer() {
    returnFocus = addBtn;
    popC.textContent = '';
    var form = h('form', { novalidate: true });
    nameFields(form);
    var ta = h('textarea', { class: 'in', name: 't', rows: '3', maxlength: '2000', placeholder: 'Add a comment', 'aria-label': 'Comment' });
    var post = h('button', { type: 'submit', class: 'btn pri', text: 'Post', disabled: true });
    var sync = function () { post.disabled = !ta.value.trim() || (form._name && !form._name.value.trim()); };
    form.addEventListener('input', sync);
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (!post.disabled) form.requestSubmit(); } });
    form.appendChild(ta);
    form.appendChild(h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn ghost', text: 'Cancel', onclick: function () { cancelDraft(); } }), post));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = (form._name ? form._name.value : state.name).trim(), text = ta.value.trim();
      if (!text || !name) { (form._name && !name ? form._name : ta).focus(); return; }
      saveName(name);
      var d = state.draft;
      var rec = { id: uid(), project: CONFIG.project, parentId: null, page: PAGE.id, screen: d.screen, pageName: PAGE.name, screenName: d.screenName,
        href: hrefFor(d.screen), anchor: d.anchor, author: name, body: text, status: 'open', createdAt: new Date().toISOString(), resolvedAt: null };
      cancelDraft();
      write('add', rec).then(function (ok) { if (ok) toast('Comment posted', 'View', function () { setPanel(true); focusComment(rec.id); }); });
    });
    popC.appendChild(form);
    popC.hidden = false; syncSheet();
    placePop(popC, state.draft.anchor);
    (form._name || ta).focus({ preventScroll: true });
  }
  function saveName(n) { state.name = n; store.set(NAME_KEY, n); }
  function syncSheet() { root.classList.toggle('sheet-on', !popC.hidden || !popT.hidden); }

  /* ---------- thread bubble ---------- */
  function openThread(id, opts) {
    var r = state.byId[id]; if (!r) return;
    state.openId = id; state.focusId = id;
    renderThread(true);
    popT.hidden = false; syncSheet();
    kick();
    if (!(opts && opts.noFocus)) popT.focus({ preventScroll: true });
    if (opts && opts.pulse) pulse(id);
    keepAboveSheet(r.anchor);
    renderPanel();
  }
  function closeThread() {
    if (!state.openId && !state.focusId) return;
    state.openId = null; state.focusId = null;
    popT.hidden = true; popT.textContent = ''; popT._sig = ''; syncSheet();
    renderPanel(); kick();
  }
  function renderThread(force) {
    var r = state.byId[state.openId];
    if (!r) { popT.hidden = true; state.openId = null; syncSheet(); return; }
    var sig = r.id + r.status + (r.resolvedAt || '') + repliesOf(r.id).map(function (x) { return x.id; }).join(',') + (state.name ? 1 : 0);
    if (!force && popT._sig === sig) return;
    popT._sig = sig;
    var keep = popT.querySelector('textarea'), keepVal = keep ? keep.value : '', hadFocus = keep && root.getRootNode().activeElement === keep;
    var resolved = r.status === 'resolved', n = state.num[r.id];
    popT.textContent = '';
    popT.setAttribute('aria-label', 'Comment ' + n + ' by ' + r.author);
    var head = h('div', { class: 'th-h' }, h('span', { class: 'num' + (resolved ? ' res' : ''), text: String(n) }),
      h('span', { class: 'where', text: whereText(r), title: whereText(r) }),
      resolved
        ? h('button', { type: 'button', class: 'ib', 'aria-label': 'Reopen comment ' + n, title: 'Reopen', html: icon('reopen'), onclick: function () { setStatus2(r.id, 'open'); } })
        : h('button', { type: 'button', class: 'ib ok', 'aria-label': 'Resolve comment ' + n, title: 'Resolve', html: icon('check'), onclick: function () { setStatus2(r.id, 'resolved'); } }),
      h('button', { type: 'button', class: 'ib', 'aria-label': 'Close', title: 'Close', html: icon('x'), onclick: function () { closeThread(); } }));
    var msgs = h('ol', { class: 'msgs' });
    [r].concat(repliesOf(r.id)).forEach(function (m) {
      msgs.appendChild(h('li', null, h('div', { class: 'mh' }, h('b', { text: m.author }), h('time', { datetime: m.createdAt, title: fullDate(m.createdAt), text: ago(m.createdAt) })), h('p', { text: m.body })));
    });
    popT.append(head);
    if (resolved) popT.appendChild(h('p', { class: 'note', style: 'margin-top:10px', html: '' }, h('span', { class: 'tag', html: icon('check', 14) + 'Resolved' }), ' ' + (r.resolvedAt ? ago(r.resolvedAt) : '')));
    var a = r.anchor, p = a && locate(a);
    if (p && !p.exact && isHere(r)) popT.appendChild(h('p', { class: 'note', style: 'margin-top:10px', text: 'The part of the page this was left on isn’t showing right now, so the pin marks roughly where it was.' }));
    popT.appendChild(msgs);
    var form = h('form', { class: 'rep', novalidate: true });
    var ta = h('textarea', { class: 'in', rows: '1', maxlength: '2000', placeholder: 'Reply', 'aria-label': 'Reply' });
    ta.value = keepVal;
    var send = h('button', { type: 'submit', class: 'send', 'aria-label': 'Send reply', html: icon('send') });
    if (!state.name) { var f = nameInput(); f.wrap.style.marginBottom = '8px'; form.appendChild(f.wrap); form._name = f.input; }
    var sync = function () { send.disabled = !ta.value.trim() || (form._name && !form._name.value.trim()); };
    form.addEventListener('input', sync); sync();
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (!send.disabled) form.requestSubmit(); } });
    form.appendChild(h('div', { class: 'row' }, ta, send));
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = (form._name ? form._name.value : state.name).trim(), text = ta.value.trim();
      if (!name || !text) return;
      saveName(name);
      ta.value = '';
      write('add', { id: uid(), project: CONFIG.project, parentId: r.id, page: r.page, screen: r.screen, pageName: r.pageName, screenName: r.screenName, href: r.href,
        anchor: null, author: name, body: text, status: 'open', createdAt: new Date().toISOString(), resolvedAt: null }).then(function () {
        var t = popT.querySelector('textarea'); if (t) t.focus({ preventScroll: true }); var l = popT.querySelector('.msgs'); if (l) l.scrollTop = l.scrollHeight;
      });
    });
    popT.appendChild(form);
    if (hadFocus) ta.focus({ preventScroll: true });
    placePop(popT, r.anchor);
  }
  function whereText(r) { return r.screenName ? r.pageName + ' / ' + r.screenName : r.pageName; }

  function setStatus2(id, status) {
    var n = state.num[id];
    var patch = status === 'resolved' ? { status: 'resolved', resolvedAt: new Date().toISOString() } : { status: 'open', resolvedAt: null };
    if (status === 'resolved' && state.openId === id && state.tab === 'open') closeThread();
    write('update', id, patch).then(function (ok) {
      if (!ok) return;
      if (status === 'resolved') toast('Comment ' + n + ' resolved', 'Undo', function () { setStatus2(id, 'open'); });
      else toast('Comment ' + n + ' reopened');
    });
  }

  /* ---------- panel ---------- */
  function setPanel(on) {
    state.panel = !!on;
    panel.classList.toggle('on', state.panel);
    root.classList.toggle('panel-on', state.panel);
    listBtn.setAttribute('aria-expanded', String(state.panel));
    if (!on) { closeMenu(); if (!state.openId) state.focusId = null; }
    if (on) { setMode(false); renderPanel(); if (backend.refresh && backend.poll) backend.refresh().catch(function () {}); }
    store.sset('prototype-comments:panel', on ? state.tab : null);
    kick();
  }
  function renderPanel() {
    var all = tops(), open = all.filter(function (r) { return r.status !== 'resolved'; }), res = all.filter(function (r) { return r.status === 'resolved'; });
    badge.hidden = !open.length; badge.textContent = String(open.length);
    listBtn.setAttribute('aria-label', 'Show comments, ' + open.length + ' open');
    Array.prototype.forEach.call(tabsEl.children, function (b) {
      var t = b.getAttribute('data-t');
      b.setAttribute('aria-selected', String(state.tab === t));
      b.textContent = t === 'open' ? 'Open' : 'Resolved';
      b.appendChild(h('span', { text: String(t === 'open' ? open.length : res.length) }));
    });
    var rows = (state.tab === 'open' ? open : res).slice().reverse();
    if (state.onlyHere) rows = rows.filter(isHere);
    var sig = [state.tab, state.onlyHere, state.focusId, rows.map(function (r) { return r.id + r.status + repliesOf(r.id).length; }).join(',')].join('|');
    renderStatus();
    if (sig === lastPanelSig) return;
    lastPanelSig = sig;
    var act = shadowRef.activeElement, keepId = act && act.closest && act.closest('.it') ? act.closest('.it').getAttribute('data-id') : null, keepRes = act && act.classList.contains('ib');
    listEl.textContent = '';
    if (!rows.length) {
      listEl.appendChild(h('li', { class: 'empty' },
        h('b', { text: state.tab === 'open' ? 'No open comments' + (state.onlyHere ? ' on this page' : '') : 'Nothing resolved yet' }),
        state.tab === 'open' ? 'Select Add comment, then ' + (coarse ? 'tap' : 'click') + ' the spot you want to talk about.' : 'Resolved comments show up here.'));
    }
    rows.forEach(function (r) {
      var n = state.num[r.id], reps = repliesOf(r.id).length, res2 = r.status === 'resolved';
      var item = h('li', { class: 'it' + (state.focusId === r.id ? ' cur' : ''), 'data-id': r.id },
        h('button', { type: 'button', class: 'itb', onclick: function () { focusComment(r.id); } },
          h('span', { class: 'num' + (res2 ? ' res' : ''), text: String(n) }),
          h('span', { class: 'tx' },
            h('span', { class: 'meta' }, h('b', { text: r.author }), h('time', { datetime: r.createdAt, title: fullDate(r.createdAt), text: ago(r.createdAt) }),
              reps ? h('span', { class: 'rc', html: icon('reply', 13) }, reps + (reps === 1 ? ' reply' : ' replies')) : null),
            h('span', { class: 'body', text: r.body }),
            h('span', { class: 'pg' }, h('span', { text: whereText(r), title: whereText(r) })))),
        res2
          ? h('button', { type: 'button', class: 'ib', 'aria-label': 'Reopen comment ' + n, title: 'Reopen', html: icon('reopen'), onclick: function () { setStatus2(r.id, 'open'); } })
          : h('button', { type: 'button', class: 'ib ok', 'aria-label': 'Resolve comment ' + n, title: 'Resolve', html: icon('check'), onclick: function () { setStatus2(r.id, 'resolved'); } }));
      listEl.appendChild(item);
    });
    chkEl.checked = state.onlyHere;
    if (keepId) { var back = listEl.querySelector('[data-id="' + keepId + '"] ' + (keepRes ? '.ib' : '.itb')) || listEl.querySelector('.itb'); if (back) back.focus({ preventScroll: true }); }
  }
  var lastPanelSig = '';
  function renderStatus() {
    var dot = 'dot', text;
    if (state.status === 'connecting') text = 'Connecting to comments…';
    else if (state.status === 'ok' && backend.shared) { dot += ' ok'; text = 'Shared with everyone who opens this link.'; }
    else if (state.status === 'error') { dot += ' err'; text = 'Couldn’t reach the comment server, so new comments are saved in this browser only for now.'; }
    else text = 'Saved in this browser only. Add Firebase or Supabase keys in comments.js to share comments with everyone.';
    footEl.textContent = '';
    footEl.append(h('span', { class: dot }), h('span', { text: text }));
  }
  function setStatus(s) { state.status = s; renderStatus(); }
  function openMenu() { state.menu = true; menuEl.hidden = false; var b = menuEl.querySelector('button'); if (b) b.focus(); }
  function closeMenu() { state.menu = false; if (menuEl) menuEl.hidden = true; }

  /* ---------- jump to a comment ---------- */
  var FOCUS_KEY = 'prototype-comments:focus';
  function focusComment(id) {
    var r = state.byId[id]; if (!r) return Promise.resolve();
    if (r.page !== PAGE.id) {
      store.sset(FOCUS_KEY, id);
      store.sset('prototype-comments:panel', state.panel ? state.tab : null);
      location.href = r.href || (r.page + '.html');
      return Promise.resolve();
    }
    if (r.status === 'resolved' && state.tab !== 'resolved') state.tab = 'resolved';
    if (r.status !== 'resolved' && state.tab !== 'open') state.tab = 'open';
    var go = Promise.resolve();
    if ((r.screen || '') !== screenKey()) go = goScreen(r.screen || '');
    return go.then(function () {
      if (narrow() && state.panel) setPanel(false);
      state.focusId = id; renderPanel(); kick();
      var p = locate(r.anchor);
      if (!p) return;
      if (p.el) { try { p.el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} p = locate(r.anchor); }
      var vh = innerHeight * (narrow() ? 0.32 : 0.45);
      if (p.y < 80 || p.y > innerHeight - 120) window.scrollBy({ top: p.y - vh, behavior: reduced.matches ? 'auto' : 'smooth' });
      return wait(reduced.matches ? 30 : 380);
    }).then(function () { openThread(id, { pulse: true }); });
  }
  function goScreen(screen) {
    var hk = hook();
    if (hk && typeof hk.go === 'function') { try { hk.go(screen); } catch (e) { console.warn('[comments]', e); } }
    else if (PAGE.hash) { var target = screen || PAGE.defRoute; if (('#' + target) !== location.hash) location.hash = target; }
    return wait(260).then(function () { return frames(2); });
  }
  var pulseTimer = {};
  function pulse(id) {
    kick();
    requestAnimationFrame(function () {
      var el = pinEls[id]; if (!el) return;
      el.classList.remove('pulse'); void el.offsetWidth; el.classList.add('pulse');
      clearTimeout(pulseTimer[id]); pulseTimer[id] = setTimeout(function () { el.classList.remove('pulse'); }, 1400);
    });
  }

  /* ---------- pins and positions ---------- */
  function shownPins() {
    var out = [];
    if (state.panel) tops().forEach(function (r) { if (isHere(r) && (state.tab === 'open' ? r.status !== 'resolved' : r.status === 'resolved')) out.push(r); });
    [state.focusId, state.openId].forEach(function (id) { var r = id && state.byId[id]; if (r && isHere(r) && out.indexOf(r) < 0) out.push(r); });
    return out;
  }
  var raf = 0, tick = 0, visCache = {};
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0; tick++;
    var list = shownPins(), keep = {};
    list.forEach(function (r) {
      keep[r.id] = 1;
      var el = pinEls[r.id];
      if (!el) {
        el = h('button', { type: 'button', class: 'pin', onclick: function () { state.openId === r.id ? closeThread() : openThread(r.id); } }, h('span', { class: 'pi' }));
        pinEls[r.id] = el; layer.appendChild(el);
      }
      var n = state.num[r.id];
      el.firstChild.textContent = String(n);
      el.setAttribute('aria-label', 'Comment ' + n + ' by ' + r.author);
      el.classList.toggle('res', r.status === 'resolved');
      var isSel = state.openId === r.id || state.focusId === r.id;
      el.classList.toggle('sel', isSel);
      var want = isSel ? layerTop : layer;
      if (el.parentNode !== want) want.appendChild(el);
      var p = locate(r.anchor);
      var focused = state.focusId === r.id || state.openId === r.id;
      if (!p || (!p.exact && !focused)) { el.hidden = true; return; }
      el.classList.toggle('approx', !p.exact);
      if (tick % 6 === 1 || visCache[r.id] == null) visCache[r.id] = unobstructed(p);
      el.hidden = !visCache[r.id] && !focused;
      el.style.transform = 'translate(' + Math.round(p.x) + 'px,' + Math.round(p.y - 30) + 'px)';
    });
    Object.keys(pinEls).forEach(function (id) { if (!keep[id]) { pinEls[id].remove(); delete pinEls[id]; delete visCache[id]; } });
    if (state.draft && draftPin) {
      var d = locate(state.draft.anchor);
      if (d) draftPin.style.transform = 'translate(' + Math.round(d.x) + 'px,' + Math.round(d.y - 30) + 'px)';
      placePop(popC, state.draft.anchor);
    }
    var o = state.openId && state.byId[state.openId];
    if (o && !popT.hidden) placePop(popT, o.anchor);
    if (list.length || state.draft) kick();
  }
  function placePop(pop, a) {
    if (pop.hidden || narrow()) { pop.style.transform = ''; return; }
    var p = a && locate(a);
    var w = pop.offsetWidth || 320, hh = pop.offsetHeight || 200;
    var x, y;
    if (p) { x = p.x + 22; y = p.y - 40; if (x + w > innerWidth - 12) x = p.x - w - 12; }
    else { x = innerWidth - w - 24; y = 80; }
    if (state.panel && !narrow() && x + w > innerWidth - 384) x = Math.min(x, innerWidth - 384 - w - 8);
    x = clamp(x, 12, innerWidth - w - 12); y = clamp(y, 12, innerHeight - hh - 12);
    pop.style.left = '0px'; pop.style.top = '0px';
    pop.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
  }

  /* keep the button above sticky or fixed bars at the bottom of the page */
  function measureLift() {
    if (!fab) return;
    var w = innerWidth, hgt = innerHeight, lift = 0;
    [[w - 40, hgt - 18], [w - 140, hgt - 18], [w - 40, hgt - 50]].forEach(function (pt) {
      var hits = document.elementsFromPoint(pt[0], pt[1]);
      for (var i = 0; i < hits.length; i++) {
        if (ours(hits[i])) continue;
        var n = hits[i];
        while (n && n !== document.body && n !== document.documentElement) {
          var cs = getComputedStyle(n);
          if (cs.position === 'fixed' || cs.position === 'sticky') {
            var r = n.getBoundingClientRect();
            if (r.bottom >= hgt - 6 && r.top > hgt * 0.45 && r.height < hgt * 0.5) lift = Math.max(lift, hgt - r.top);
            break;
          }
          n = n.parentElement;
        }
        break;
      }
    });
    root.style.setProperty('--lift', Math.round(lift) + 'px');
  }

  /* ---------- toast ---------- */
  var toastTimer;
  function toast(msg, action, fn) {
    toastEl.textContent = '';
    toastEl.appendChild(h('span', { text: msg }));
    if (action) toastEl.appendChild(h('button', { type: 'button', text: action, onclick: function () { toastEl.hidden = true; fn(); } }));
    toastEl.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { toastEl.hidden = true; }, action ? 5000 : 3200);
  }

  /* ---------- export ---------- */
  function exportRows() {
    return tops().map(function (r) {
      return { number: state.num[r.id], status: r.status, page: r.pageName, screen: r.screenName || '', author: r.author, comment: r.body, created: r.createdAt, resolved: r.resolvedAt || '',
        link: r.href, replies: repliesOf(r.id).map(function (x) { return { author: x.author, comment: x.body, created: x.createdAt }; }) };
    });
  }
  function exportText() {
    var rows = exportRows();
    if (!rows.length) { toast('There are no comments to copy yet.'); return; }
    var text = rows.map(function (r) {
      return '#' + r.number + ' [' + (r.status === 'resolved' ? 'Resolved' : 'Open') + '] ' + r.page + (r.screen ? ' / ' + r.screen : '') + '\n' +
        r.author + ', ' + fullDate(r.created) + '\n' + r.comment +
        r.replies.map(function (x) { return '\n  Reply from ' + x.author + ', ' + fullDate(x.created) + ': ' + x.comment; }).join('');
    }).join('\n\n');
    var done = function () { toast('Copied ' + rows.length + (rows.length === 1 ? ' comment' : ' comments')); };
    var fail = function () { toast('Couldn’t copy. Use Download CSV instead.'); };
    try { navigator.clipboard.writeText(text).then(done, fail); } catch (e) { fail(); }
  }
  function exportFile(kind) {
    var rows = exportRows();
    if (!rows.length) { toast('There are no comments to download yet.'); return; }
    var data, type;
    if (kind === 'json') { data = JSON.stringify({ project: CONFIG.project, exported: new Date().toISOString(), comments: rows }, null, 2); type = 'application/json'; }
    else {
      var q = function (v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
      var head = ['Number', 'Status', 'Page', 'Screen', 'Author', 'Comment', 'Created', 'Resolved', 'Replies', 'Link'];
      data = '\ufeff' + [head].concat(rows.map(function (r) {
        return [r.number, r.status, r.page, r.screen, r.author, r.comment, r.created, r.resolved, r.replies.map(function (x) { return x.author + ': ' + x.comment; }).join(' | '), r.link];
      })).map(function (l) { return l.map(q).join(','); }).join('\n');
      type = 'text/csv';
    }
    try {
      var url = URL.createObjectURL(new Blob([data], { type: type + ';charset=utf-8' }));
      var a = document.createElement('a'); a.href = url; a.download = 'prototype-comments-' + new Date().toISOString().slice(0, 10) + '.' + kind;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      toast('Downloaded ' + rows.length + (rows.length === 1 ? ' comment' : ' comments'));
    } catch (e) { toast('Couldn’t download here. Use Copy as text instead.'); }
  }

  /* ---------- render everything after data changes ---------- */
  function renderAll() {
    if (!root) return;
    renderPanel();
    if (state.openId) { if (state.byId[state.openId]) renderThread(); else closeThread(); }
    kick();
  }

  /* ---------- keyboard ---------- */
  function typingIn(e) {
    var t = e.composedPath ? e.composedPath()[0] : e.target;
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }
  addEventListener('keydown', function (e) {
    if (!root) return;
    if (e.key === 'Escape') {
      if (state.menu) closeMenu();
      else if (state.draft) cancelDraft();
      else if (state.openId) closeThread();
      else if (state.mode) setMode(false);
      else if (state.panel) setPanel(false);
      else return;
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (state.mode && (e.key === 'Enter' || e.key === ' ')) {
      var t = e.composedPath()[0];
      if (t && !ours(t) && t !== document.body && t.getBoundingClientRect) {
        e.preventDefault(); e.stopImmediatePropagation();
        var b = t.getBoundingClientRect();
        startDraft(t, b.left + b.width / 2, b.top + b.height / 2);
      }
      return;
    }
    if ((e.key === 'c' || e.key === 'C') && !e.metaKey && !e.ctrlKey && !e.altKey && !typingIn(e) && !state.draft) {
      e.preventDefault(); setMode(!state.mode);
    }
  }, true);

  /* ================================================================
     START
     ================================================================ */
  function start() {
    buildUI();
    renderPanel();
    var timer = 0, mo = new MutationObserver(function () {
      clearTimeout(timer);
      timer = setTimeout(function () { measureLift(); visCache = {}; kick(); if (state.panel && state.onlyHere) renderPanel(); }, 120);
    });
    mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'class', 'style', 'open'] });
    var lastScroll = 0;
    addEventListener('scroll', function () { kick(); var now = Date.now(); if (now - lastScroll > 150) { lastScroll = now; measureLift(); } }, { capture: true, passive: true });
    addEventListener('resize', function () { visCache = {}; measureLift(); kick(); });
    addEventListener('hashchange', function () { visCache = {}; if (state.openId && !isHere(state.byId[state.openId] || {})) closeThread(); renderPanel(); measureLift(); kick(); });
    measureLift(); setTimeout(measureLift, 600);
    document.addEventListener('pointerdown', function (e) { if (state.openId && !state.draft && !ours(e.target)) closeThread(); }, true);

    // refresh every minute so "2m ago" stays true, and poll when the backend needs it
    var last = Date.now(), secs = 0;
    setInterval(function () {
      if (++secs % 30 === 0) Array.prototype.forEach.call(root.querySelectorAll('time[datetime]'), function (t) { t.textContent = ago(t.getAttribute('datetime')); });
      if (!backend.poll || document.hidden || state.status === 'connecting') return;
      if (Date.now() - last > (state.panel ? 4000 : 20000)) { last = Date.now(); backend.refresh().then(function () { if (state.status === 'error') setStatus('ok'); }).catch(function () {}); }
    }, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden && backend.poll) backend.refresh().catch(function () {}); });

    var emit = function (rows) { state.server = rows || []; rebuild(); };
    Promise.resolve()
      .then(function () { return backend.start(emit); })
      .then(function () { setStatus(backend.shared ? 'ok' : 'local'); })
      .catch(function (err) {
        console.warn('[comments] Falling back to this browser only:', err);
        backend = localAdapter(); backend.start(emit); setStatus('error');
      })
      .then(function () {
        var t = store.sget('prototype-comments:panel');
        if (t) { state.tab = t === 'resolved' ? 'resolved' : 'open'; if (!narrow()) setPanel(true); }
        var id = store.sget(FOCUS_KEY);
        if (id) { store.sset(FOCUS_KEY, null); setTimeout(function () { focusComment(id); }, 350); }
      });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
