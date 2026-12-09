// the film: silent looping preview while on screen; click opens it with sound in the player, growing out of its frame
(function () {
  var sec = document.getElementById('film'); if (!sec) return;
  var frame = sec.querySelector('.reel-frame'), pv = frame.querySelector('video');
  var lb = document.getElementById('lb'), stage = lb.querySelector('.lb-stage'), v = stage.querySelector('video');
  var pp = lb.querySelector('.lb-pp'), bar = lb.querySelector('.lb-bar'), tEl = lb.querySelector('.lb-t'), snd = lb.querySelector('.lb-snd'),
      fs = lb.querySelector('.lb-fs'), xb = lb.querySelector('.lb-x');
  var rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  var conn = navigator.connection, lite = !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || '')));
  var FULL = 'media/promo-full.mp4?v=4';

  // ---- reveal (same wipe as the work images)
  if ('IntersectionObserver' in window) {
    var ro = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { sec.classList.add('in'); ro.disconnect(); } }); }, { threshold: 0 });
    ro.observe(sec);
  } else sec.classList.add('in');

  // ---- preview: size from the real pixel width, plays only while visible and the player is closed
  var inView = false, isOpen = false;
  function previewSrc() {
    var w = frame.getBoundingClientRect().width * Math.min(window.devicePixelRatio || 1, 2);
    return 'media/promo-' + (w > 1100 ? 1600 : 960) + '.mp4?v=4';
  }
  pv.muted = true;
  var played = false, inAt = 0, img = null;
  pv.addEventListener('playing', function () { played = true; pv.classList.add('on'); });
  // browsers that refuse to autoplay any video (LibreWolf by default, iOS low-power mode): animated AVIF loop instead
  var BLOCKED = !!(navigator.getAutoplayPolicy && navigator.getAutoplayPolicy('mediaelement') === 'disallowed');
  function toImage() {
    if (img) return;
    img = document.createElement('img');
    img.className = 'anim'; img.alt = ''; img.decoding = 'async'; img.setAttribute('aria-hidden', 'true');
    img.onload = function () { img.classList.add('on'); };
    img.src = 'media/promo.avif?v=12';
    pv.parentNode.insertBefore(img, pv);
    if (!pv.paused) pv.pause();
    pv.removeAttribute('src'); pv.load(); pv.style.display = 'none';
  }
  function syncPreview() {
    if (lite || img) return;
    if (BLOCKED) { if (inView) toImage(); return; }
    if (inView && !isOpen && !document.hidden) {
      if (!pv.getAttribute('src')) { pv.src = previewSrc(); pv.preload = 'auto'; }
      var p = pv.play(); if (p && p.catch) p.catch(function (e) { if (e && e.name === 'NotAllowedError') toImage(); });
    } else if (!pv.paused) pv.pause();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { if (es[0].isIntersecting && !inView) inAt = performance.now(); inView = es[0].isIntersecting; syncPreview(); }, { threshold: 0 }).observe(frame);
    new IntersectionObserver(function (es) { if (es[0].isIntersecting && !lite && !pv.getAttribute('src')) { pv.src = previewSrc(); pv.preload = 'auto'; } },
      { rootMargin: '120% 0px 120% 0px' }).observe(frame);
  }
  document.addEventListener('visibilitychange', syncPreview);
  // watchdog: restart the preview if it should be playing but isn't (interrupted play request, stalled stream, decode error)
  var lastT = -1, stuck = 0;
  setInterval(function () {
    if (lite || img || !inView || isOpen || document.hidden) { stuck = 0; return; }
    if (!played && pv.paused && pv.readyState >= 2 && performance.now() - inAt > 3000) { toImage(); return; }   // blocked silently
    if (pv.error || (!pv.paused && pv.currentTime === lastT && pv.readyState < 3 && ++stuck >= 3)) {
      var at = pv.currentTime || 0; stuck = 0;
      pv.addEventListener('loadedmetadata', function seek() { pv.removeEventListener('loadedmetadata', seek); if (at > 0 && at < pv.duration) pv.currentTime = at; });
      pv.load();
    } else if (pv.currentTime !== lastT) stuck = 0;
    lastT = pv.currentTime;
    if (pv.paused) syncPreview();
  }, 1000);

  // ---- player geometry: the film fitted in the viewport, leaving room for the controls
  function target() {
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    var mw = W * (W < 640 ? 1 : 0.86), mh = H - (W < 640 ? 150 : 190);
    var w = Math.min(mw, mh * 16 / 9), h = w * 9 / 16;
    return { x: (W - w) / 2, y: (H - h) / 2 - (W < 640 ? 0 : 8), w: w, h: h };
  }
  function place(t) { stage.style.left = t.x + 'px'; stage.style.top = t.y + 'px'; stage.style.width = t.w + 'px'; stage.style.height = t.h + 'px'; }
  function fromFrame(t) {
    var r = frame.getBoundingClientRect();
    return 'translate(' + (r.left - t.x) + 'px,' + (r.top - t.y) + 'px) scale(' + (r.width / t.w) + ',' + (r.height / t.h) + ')';
  }

  var lastFocus = null, idleT = 0;
  function open() {
    if (isOpen) return;
    isOpen = true; lastFocus = document.activeElement;
    var t = target(); place(t);
    lb.hidden = false;
    stage.style.transition = 'none'; stage.style.transform = fromFrame(t);
    if (!v.getAttribute('src')) v.src = FULL;
    var at = pv.currentTime || 0;
    function seek() { if (at > 0.2 && at < (v.duration || 30) - 1) v.currentTime = at; }
    if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
    v.muted = false; v.volume = 1;
    var p = v.play(); if (p && p.catch) p.catch(function () { v.muted = true; v.play().catch(function () {}); });
    syncPreview();
    document.documentElement.style.overflow = 'hidden';
    void stage.offsetWidth;
    stage.style.transition = ''; stage.style.transform = 'none';
    lb.classList.add('open');
    xb.focus({ preventScroll: true });
    ui(); poke();
  }
  function close() {
    if (!isOpen) return;
    var t = target();
    stage.style.transform = fromFrame(t);
    lb.classList.remove('open', 'idle');
    try { if (document.fullscreenElement) document.exitFullscreen(); } catch (e) {}
    v.pause();
    var done = function () {
      lb.hidden = true; isOpen = false;
      document.documentElement.style.overflow = '';
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
      syncPreview();
    };
    if (rm.matches) done(); else setTimeout(done, 700);
  }
  frame.addEventListener('click', open);
  xb.addEventListener('click', close);
  lb.querySelector('.lb-bg').addEventListener('click', close);
  window.addEventListener('resize', function () { if (isOpen) place(target()); });

  // ---- controls
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function ui() {
    var d = v.duration || 30, c = v.currentTime || 0;
    bar.style.setProperty('--p', Math.min(1, c / d));
    if (v.buffered.length) bar.style.setProperty('--b', Math.min(1, v.buffered.end(v.buffered.length - 1) / d));
    tEl.innerHTML = '<em>' + fmt(c) + '</em> / ' + fmt(d);
    bar.setAttribute('aria-valuenow', Math.round(c)); bar.setAttribute('aria-valuemax', Math.round(d)); bar.setAttribute('aria-valuetext', fmt(c));
    pp.textContent = v.paused ? 'Play' : 'Pause';
    snd.textContent = v.muted ? 'Sound on' : 'Sound off';
  }
  ['timeupdate', 'progress', 'play', 'pause', 'volumechange', 'loadedmetadata'].forEach(function (e) { v.addEventListener(e, ui); });
  v.addEventListener('ended', function () { v.currentTime = 0; ui(); poke(); });
  (function raf() { if (isOpen && !v.paused) bar.style.setProperty('--p', Math.min(1, v.currentTime / (v.duration || 30))); requestAnimationFrame(raf); })();
  function toggle() { if (v.paused) v.play(); else v.pause(); poke(); }
  pp.addEventListener('click', toggle);
  stage.addEventListener('click', toggle);
  snd.addEventListener('click', function () { v.muted = !v.muted; poke(); });
  fs.addEventListener('click', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else if (lb.requestFullscreen) lb.requestFullscreen().catch(function () {});
    else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen();
  });
  document.addEventListener('fullscreenchange', function () { fs.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; if (isOpen) setTimeout(function () { place(target()); }, 60); });
  // scrubbing
  function seekTo(e) { var r = bar.getBoundingClientRect(); v.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (v.duration || 30); ui(); }
  bar.addEventListener('pointerdown', function (e) { bar.setPointerCapture(e.pointerId); bar.classList.add('drag'); seekTo(e); });
  bar.addEventListener('pointermove', function (e) { if (bar.classList.contains('drag')) seekTo(e); });
  bar.addEventListener('pointerup', function () { bar.classList.remove('drag'); });
  bar.addEventListener('pointercancel', function () { bar.classList.remove('drag'); });
  // controls fade out while it plays and nothing moves
  function poke() {
    lb.classList.remove('idle'); clearTimeout(idleT);
    idleT = setTimeout(function () { if (isOpen && !v.paused) lb.classList.add('idle'); }, 2600);
  }
  lb.addEventListener('pointermove', poke);
  lb.addEventListener('pointerdown', poke);
  // keyboard: Esc closes, space or K plays/pauses, arrows seek, M sound, F full screen; Tab stays inside the player
  lb.addEventListener('keydown', function (e) {
    poke();
    var k = e.key;
    if (k === 'Escape') { if (!document.fullscreenElement) { e.preventDefault(); close(); } return; }
    if ((k === ' ' || k === 'k' || k === 'K') && !(e.target.tagName === 'BUTTON' && k === ' ')) { e.preventDefault(); toggle(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { e.preventDefault(); v.currentTime = Math.max(0, Math.min(v.duration || 30, v.currentTime + (k === 'ArrowLeft' ? -5 : 5))); return; }
    if (k === 'm' || k === 'M') { v.muted = !v.muted; return; }
    if (k === 'f' || k === 'F') { fs.click(); return; }
    if (k === 'Tab') {
      var f = Array.prototype.filter.call(lb.querySelectorAll('button, [tabindex="0"]'), function (el) { return el.offsetParent !== null; });
      var i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
})();
