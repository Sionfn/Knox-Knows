/* Knox Knows landing page (December 2026): the hero tour, live previews of
   every mode, every grade and the iPhone app. Pairs with landing.css.
   Nothing here talks to a server; every preview is drawn on the page. */
(function () {
  'use strict';

  // The App Store link (Knox Knows, app id 6833644500). Every App Store button
  // uses it. Emptying it turns the buttons back into "Coming soon to the App Store".
  // Live on the App Store since December 2026.
  var APP_STORE_URL = 'https://apps.apple.com/app/id6833644500';

  // Opening the page always starts at the top, so the hero is never half under the
  // header (browsers bring back an old scroll spot on reload). Links to a section
  // (#pricing…) and coming back from Privacy/Terms keep their place.
  try {
    if (!location.hash && sessionStorage.getItem('knoxLandingReturnPending') !== '1') {
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      window.scrollTo(0, 0);
    }
  } catch (_) {}

  var reduced = document.documentElement.classList.contains('knox-reduce-motion');
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var cssVar = function (name, fallback) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; };

  // ── App Store buttons ──────────────────────────────────────────────────
  $$('[data-appstore]').forEach(function (a) {
    if (APP_STORE_URL) { a.href = APP_STORE_URL; a.target = '_blank'; a.rel = 'noopener'; a.setAttribute('aria-label', 'Download Knox Knows on the App Store'); }
    else {
      a.classList.add('soon');
      var small = a.querySelector('small'); if (small) small.textContent = 'Coming soon to the';
      a.setAttribute('aria-label', 'Knox Knows for iPhone, coming soon to the App Store');
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var app = document.getElementById('get-the-app');
        if (app && !app.contains(a)) { if (window.smoothScroll) window.smoothScroll('get-the-app', e); else app.scrollIntoView({ behavior: 'smooth' }); }
      });
    }
  });

  // Plays a demo when it scrolls into view (and stops it when it leaves).
  function whenSeen(el, onIn, onOut, threshold) {
    if (!el) return;
    if (!('IntersectionObserver' in window)) { onIn(); return; }
    new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) onIn(); else if (onOut) onOut(); });
    }, { threshold: threshold || 0.35 }).observe(el);
  }

  // Start recordings just before they enter the viewport.
  // A looping image covers rejected or stalled playback without a gesture.
  // Shared by every recording: whether this browser blocks autoplay (iPhone Low
  // Power Mode does) and which kind of preview it shows (Safari: the mp4), so
  // the next preview is already downloaded when it's needed (Dec 9 2026).
  var autoplayBlocked = false, previewKind = null, prefetched = {};
  function prefetch(url) {
    if (!url || prefetched[url] || typeof fetch !== 'function') return;
    prefetched[url] = true;
    try { fetch(url, { priority: 'low' }).catch(function () {}); } catch (e) {}
  }
  // iPhones and iPads (Dec 9 2026): the recordings play as moving pictures
  // (the same clip, shown as an image) instead of as a video. Low Power Mode
  // can't stop them, a tap never freezes them, nothing flashes black, and
  // leaving Safari and coming back keeps your place. Other phones and
  // computers keep the video.
  var nav = typeof navigator === 'object' && navigator ? navigator : {}, ua = nav.userAgent || '';
  var appleTouch = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
  function setupRecording(video, showChapters, lead) {
    var frame = video.parentElement;
    var poster = video.getAttribute('poster');
    if (poster) video.style.backgroundImage = 'url("' + poster + '")';
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('webkit-playsinline', '');
    video.setAttribute('disablepictureinpicture', '');
    video.setAttribute('disableremoteplayback', '');
    video.setAttribute('aria-hidden', 'true');

    var nearby = false, visible = false, attempt = 0;
    var preview = null, stopChapters = null, stallTimer = 0;
    // Phones (Dec 9 2026): a recording more than a screen and a half away lets
    // go of its video, so the page doesn't hold nine of them at once (on iPhones
    // that much memory made Safari reload the page or flash white during the
    // tour). Closer than that it only pauses, so scrolling back is instant.
    var src = video.getAttribute('src'), unloaded = false, keptTime = 0, pendingTime = null;
    var phone = !!(typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 768px), (hover: none) and (pointer: coarse)').matches);
    // Counts as close until the browser says otherwise, so the first check on
    // page load never throws away a video that's just below the screen.
    var far = phone;
    var clipsOnly = phone && appleTouch;
    if (clipsOnly) {
      // The video is never used here, so it doesn't download either.
      video.removeAttribute('autoplay');
      video.preload = 'none';
      if (video.getAttribute('src')) { video.removeAttribute('src'); try { video.load(); } catch (e) {} }
    }
    function unload() {
      if (!phone || unloaded || !video.getAttribute('src')) return;
      keptTime = video.currentTime || 0;
      unloaded = true;
      video.removeAttribute('src');
      video.load();
    }
    function reload() {
      if (!unloaded) return;
      unloaded = false;
      pendingTime = keptTime || null; // picks up where it was once it loads
      video.setAttribute('src', src);
      video.load();
    }
    // A jump asked for before the video has loaded lands once it has.
    video.addEventListener('loadedmetadata', function () {
      if (pendingTime === null) return;
      var t = pendingTime; pendingTime = null;
      try { video.currentTime = t; } catch (e) {}
    });

    function previewUrl(kind) {
      return kind === 'mp4' ? src : poster.replace('/landing/', '/landing/previews/').replace(/\.jpg$/, '.' + kind);
    }
    function active() { return (visible || nearby) && !document.hidden; }
    function hidePreview() {
      clearTimeout(stallTimer);
      if (stopChapters) stopChapters();
      stopChapters = null;
      if (preview) preview.remove();
      preview = null;
    }
    // Just off screen: hidden, but kept, so it's there again the moment it's back.
    function tuckPreview() {
      clearTimeout(stallTimer);
      if (preview && preview.style) preview.style.display = 'none';
    }
    function showPreview() {
      clearTimeout(stallTimer);
      if (!active()) return;
      if (preview) { if (preview.style) preview.style.display = ''; return; }
      preview = document.createElement('picture');
      var source = document.createElement('source');
      var image = document.createElement('img');
      source.type = 'video/mp4';
      image.alt = '';
      image.className = 'kl-rec-preview';
      image.onerror = function () {
        if (source.parentNode) source.remove();
        else if (image.src.endsWith('.avif')) image.src = image.src.replace(/\.avif$/, '.webp');
      };
      preview.appendChild(source);
      preview.appendChild(image);
      function selectClip(mp4, avif) {
        source.srcset = mp4;
        image.src = avif;
      }
      if (showChapters) stopChapters = showChapters(image, selectClip, clipsOnly);
      else selectClip(src, previewUrl('avif'));
      var shown = image.onload;
      image.onload = function () {
        var at = image.currentSrc || image.src || '';
        previewKind = /\.mp4(\?|$)/.test(at) ? 'mp4' : /\.webp(\?|$)/.test(at) ? 'webp' : 'avif';
        if (shown) return shown.apply(this, arguments);
      };
      frame.appendChild(preview);
    }
    function watchForStall() {
      clearTimeout(stallTimer);
      if (!active() || preview) return;
      var position = video.currentTime;
      stallTimer = setTimeout(function () {
        if (video.currentTime === position) showPreview();
      }, 6000);
    }
    function play(start) {
      if (clipsOnly) {
        if (start !== undefined && stopChapters && stopChapters.jump) stopChapters.jump(start);
        else showPreview();
        return;
      }
      reload();
      if (start !== undefined) {
        hidePreview();
        if (video.readyState === 0) pendingTime = start;
        video.currentTime = start;
      }
      if (!video.paused) return;
      var request = ++attempt;
      watchForStall();
      var result = video.play();
      if (result && result.catch) result.catch(function () {
        autoplayBlocked = true;
        if (request === attempt && active() && video.paused) showPreview();
      });
    }
    function sync() {
      if (clipsOnly) {
        // In the background it's left exactly as it is, so coming back shows
        // the same step (no jump back to step 1, no black frame). Off screen
        // Safari stops the clip by itself; far away it's let go of.
        if (document.hidden) return;
        if (active()) showPreview();
        else if (!far) hidePreview();
        return;
      }
      if (active()) play();
      else {
        attempt++;
        video.pause();
        if (phone && far && !document.hidden) tuckPreview();
        else { hidePreview(); unload(); }
      }
    }

    if (!clipsOnly) {
      video.addEventListener('playing', hidePreview);
      video.addEventListener('waiting', watchForStall);
      video.addEventListener('pause', function () { if (video.paused) showPreview(); });
      video.addEventListener('error', showPreview);
    }
    document.addEventListener('visibilitychange', sync);
    window.addEventListener('pageshow', function (event) { if (event.persisted) sync(); });
    // The loading screen hides the page; iPhones can refuse to start a video
    // that isn't showing yet. Try again the moment the page appears.
    window.addEventListener('knox-landing-shown', sync);
    if ('IntersectionObserver' in window) {
      // Clips start just before they show (they're already downloaded), so
      // the tour always starts at step 1 when you reach it.
      new IntersectionObserver(function (entries) {
        nearby = entries[entries.length - 1].isIntersecting;
        sync();
      }, { rootMargin: (clipsOnly ? '' : lead) || '96px 0px' }).observe(video);
      // Retry at the first visible pixel if the browser deferred the early attempt.
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        sync();
      }).observe(video);
      // Phones: coming within a screen and a half keeps it loaded, and when
      // autoplay is blocked its preview downloads before it scrolls into view.
      if (phone) new IntersectionObserver(function (entries) {
        far = entries[entries.length - 1].isIntersecting;
        if (far && clipsOnly && !showChapters) prefetch(src);
        else if (far && autoplayBlocked && previewKind && !showChapters) prefetch(previewUrl(previewKind));
        sync();
      }, { rootMargin: '150% 0px' }).observe(video);
    } else {
      visible = true;
      sync();
    }
    play.clipsOnly = clipsOnly;
    return play;
  }

  // ── HERO TOUR (one real recording of the iPhone app) ───────────────────
  // A single continuous video; each step is a stretch of it (data-start, in
  // seconds). The highlighted step and its progress bar follow the video, and
  // clicking a step (or Next step) jumps the video there. No gaps between
  // clips, so nothing freezes between steps.
  var tour = document.getElementById('klTour');
  if (tour) {
    var tv = $('#klTourVideo', tour), steps = $$('.kl-step', tour), nextBtn = $('#klNext'), caption = $('.kl-caption', tour);
    var starts = steps.map(function (b) { return +b.dataset.start || 0; });
    var at = -1, raf = 0;
    var endOf = function (k) { return k + 1 < starts.length ? starts[k + 1] : (tv.duration || starts[k] + 9); };
    var stepAt = function (t) { var k = 0; for (var i = 0; i < starts.length; i++) if (t >= starts[i] - 0.04) k = i; return k; };
    var mark = function (k) {
      if (k === at) return;
      if (at >= 0) steps[at].style.setProperty('--p', 0);
      at = k;
      steps.forEach(function (b, i) { b.classList.toggle('on', i === k); b.setAttribute('aria-current', i === k ? 'step' : 'false'); });
      var mode = Array.prototype.find.call(steps[k].classList, function (c) { return c.indexOf('m-') === 0; });
      nextBtn.className = 'kl-next ' + mode;
      caption.textContent = $('strong', steps[k]).textContent + ' — ' + $('em', steps[k]).textContent;
    };
    var paintProgress = function (t) {
      var k = stepAt(t); mark(k);
      steps[k].style.setProperty('--p', Math.max(0, Math.min(1, (t - starts[k]) / Math.max(0.1, endOf(k) - starts[k]))));
    };
    var clipStep = 0; // the step whose clip is showing (iPhones play the steps as clips)
    var playTour = setupRecording(tv, function (image, selectClip, clipsOnly) {
      var timer = 0, began = 0, length = 0, away = 0;
      var chapter = clipsOnly ? clipStep : stepAt(tv.currentTime || 0);
      function loadChapter() {
        clearTimeout(timer); began = 0; away = 0;
        clipStep = chapter;
        mark(chapter);
        var clip = '/media/landing/previews/tour-' + chapter;
        selectClip(clip + '.mp4', clip + '.avif'); // same picture, new clip: the last frame stays until it's ready
      }
      function advance() {
        if (!began || away) return;
        var elapsed = (performance.now() - began) / 1000;
        if (elapsed >= length) {
          chapter = (chapter + 1) % starts.length;
          loadChapter();
        } else {
          paintProgress(starts[chapter] + elapsed);
          timer = setTimeout(advance, 125);
        }
      }
      image.onload = function () {
        began = performance.now();
        length = endOf(chapter) - starts[chapter];
        // The next step's clip downloads now, so the switch is instant.
        if (previewKind) prefetch('/media/landing/previews/tour-' + ((chapter + 1) % starts.length) + '.' + previewKind);
        if (document.hidden) away = began;
        advance();
      };
      // Another app or the lock screen pauses the step; coming back carries on
      // from the same spot instead of skipping ahead.
      function onVisibility() {
        if (!began) return;
        if (document.hidden) { if (!away) { away = performance.now(); clearTimeout(timer); } }
        else if (away) { began += performance.now() - away; away = 0; advance(); }
      }
      document.addEventListener('visibilitychange', onVisibility);
      loadChapter();
      var stop = function () { image.onload = null; clearTimeout(timer); began = 0; document.removeEventListener('visibilitychange', onVisibility); };
      // A tapped step (or Next step) swaps the clip in the same picture.
      stop.jump = function (t) {
        var k = stepAt(t);
        if (k === chapter) return;
        chapter = k;
        loadChapter();
      };
      return stop;
    }, '100% 0px'); // On phones the tour sits just below the first screen: it starts a screen early, so it's already playing when you reach it.
    if (playTour.clipsOnly) prefetch('/media/landing/previews/tour-0.mp4'); // step 1 is ready before you reach it
    var tick = function () {
      paintProgress(tv.currentTime || 0);
      raf = !tv.paused ? requestAnimationFrame(tick) : 0;
    };
    tv.addEventListener('play', function () { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
    tv.addEventListener('seeked', function () { if (!raf) tick(); });
    var go = function (k) {
      k = (k + starts.length) % starts.length;
      clipStep = k;
      playTour(starts[k] + 0.02);
      mark(k);
      if (!playTour.clipsOnly && !raf) tick();
    };
    // It starts playing a screen early, so it's ready; the moment it comes into
    // view it goes back to step 1 (already downloaded), so you see it from the
    // start. Not if you've already picked a step.
    var firstLook = null;
    var pick = function (k) { if (firstLook) firstLook.disconnect(); firstLook = null; go(k); };
    steps.forEach(function (b, k) { b.addEventListener('click', function () { pick(k); }); });
    nextBtn.addEventListener('click', function () { pick(at + 1); });
    mark(0);
    if ('IntersectionObserver' in window) {
      firstLook = new IntersectionObserver(function (entries) {
        if (!firstLook || !entries[entries.length - 1].isIntersecting) return;
        firstLook.disconnect(); firstLook = null;
        if (!tv.paused && tv.currentTime > 0.3) go(0);
      });
      firstLook.observe(tv);
    }
  }

  // ── ASK, LEARN, SNAP, FLASHCARDS: real recordings of the website and the iPhone app ──
  $$('.kl-feature .kl-rec-stage video, .kl-feature .kl-duo video').forEach(function (video) { setupRecording(video); });

  // ── CALCULATOR GRAPH ───────────────────────────────────────────────────
  function canvasLoop(canvas, draw) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d'), raf = 0, t0 = 0;
    var size = function () {
      var r = window.devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
      ctx.setTransform(r, 0, 0, r, 0, 0);
      return { w: w, h: h };
    };
    var frame = function (now) { if (!t0) t0 = now; var s = size(); draw(ctx, s.w, s.h, (now - t0) / 1000); if (!reduced) raf = requestAnimationFrame(frame); };
    var go = function () { if (!raf) { t0 = 0; raf = requestAnimationFrame(frame); } };
    var stop = function () { cancelAnimationFrame(raf); raf = 0; };
    if (reduced) { var s = size(); draw(ctx, s.w, s.h, 99); return { restart: function () { var s2 = size(); draw(ctx, s2.w, s2.h, 99); } }; }
    whenSeen(canvas, go, stop, 0.2);
    return { restart: function () { t0 = 0; } };
  }
  canvasLoop(document.getElementById('klGraph'), function (ctx, w, h, t) {
    var text = cssVar('--text', '#3C3C3C'), line = cssVar('--border', '#E5E5E5'), blue = '#1CB0F6';
    ctx.clearRect(0, 0, w, h);
    var cx = w / 2, cy = h * 0.68, sx = w / 9, sy = h / 9.5;
    ctx.strokeStyle = line; ctx.lineWidth = 1;
    for (var gx = -4; gx <= 4; gx++) { ctx.beginPath(); ctx.moveTo(cx + gx * sx, 0); ctx.lineTo(cx + gx * sx, h); ctx.stroke(); }
    for (var gy = -2; gy <= 6; gy++) { ctx.beginPath(); ctx.moveTo(0, cy - gy * sy); ctx.lineTo(w, cy - gy * sy); ctx.stroke(); }
    ctx.strokeStyle = text; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(w, cy); ctx.moveTo(cx, 0); ctx.lineTo(cx, h); ctx.stroke(); ctx.globalAlpha = 1;
    var cycle = t % 7, p = Math.min(1, cycle / 1.6), x0 = -3.2, x1 = 3.2, xe = x0 + (x1 - x0) * p;
    ctx.strokeStyle = blue; ctx.lineWidth = 3.5; ctx.lineCap = 'round'; ctx.beginPath();
    for (var x = x0; x <= xe; x += 0.04) { var y = x * x - 4, X = cx + x * sx, Y = cy - y * sy; if (x === x0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.stroke();
    if (cycle > 1.6) {
      var u = Math.sin((cycle - 1.6) * 1.2) * 2.6, py = u * u - 4, PX = cx + u * sx, PY = cy - py * sy;
      ctx.fillStyle = '#fff'; ctx.strokeStyle = blue; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(PX, PY, 6, 0, 7); ctx.fill(); ctx.stroke();
      ctx.font = '800 12px Nunito, sans-serif'; ctx.fillStyle = text;
      ctx.fillText('(' + u.toFixed(1) + ', ' + py.toFixed(1) + ')', Math.min(w - 70, PX + 10), Math.max(16, PY - 10));
    }
    ctx.font = '900 13px Nunito, sans-serif'; ctx.fillStyle = blue; ctx.fillText('y = x² − 4', 12, 20);
  });

  // ── SIMULATION (projectile with an angle slider) ───────────────────────
  var angleIn = document.getElementById('klSimAngle'), angleOut = document.getElementById('klSimAngleOut');
  var sim = canvasLoop(document.getElementById('klSim'), function (ctx, w, h, t) {
    var text = cssVar('--text', '#3C3C3C'), line = cssVar('--border', '#E5E5E5');
    var ang = (+(angleIn && angleIn.value) || 45) * Math.PI / 180, v = 20, g = 9.8;
    var flight = 2 * v * Math.sin(ang) / g, range = v * v * Math.sin(2 * ang) / g;
    var maxRange = v * v / g, ground = h - 26, sx = (w - 40) / maxRange, sy = (ground - 16) / (v * v / (2 * g));
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = line; ctx.fillRect(0, ground, w, 3);
    var tt = reduced ? flight : Math.min(flight, (t % (flight + 1.2)) * 1.5);
    ctx.setLineDash([4, 6]); ctx.strokeStyle = '#F2B705'; ctx.lineWidth = 2.5; ctx.beginPath();
    for (var s = 0; s <= tt; s += 0.02) { var X = 20 + v * Math.cos(ang) * s * sx, Y = ground - (v * Math.sin(ang) * s - g * s * s / 2) * sy; if (s === 0) ctx.moveTo(X, Y); else ctx.lineTo(X, Y); }
    ctx.stroke(); ctx.setLineDash([]);
    var bx = 20 + v * Math.cos(ang) * tt * sx, by = ground - (v * Math.sin(ang) * tt - g * tt * tt / 2) * sy;
    ctx.fillStyle = '#FF6B00'; ctx.strokeStyle = '#CC5500'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(bx, by - 7, 7, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = '800 12px Nunito, sans-serif'; ctx.fillStyle = text;
    ctx.fillText('Lands at ' + range.toFixed(1) + ' m', 12, 20);
  });
  if (angleIn) angleIn.addEventListener('input', function () { angleOut.textContent = angleIn.value + '°'; if (sim) sim.restart(); });

  // ── PLANS: Free is always the smallest card, Plus bigger, Mega the biggest ──
  // Side by side, the tops step up like stairs. A narrow window wraps Free's
  // narrow column onto more lines, which could make it as tall as Plus, so
  // Plus (and Mega) grow to stay at least a step taller. Stacked (phones), the
  // CSS also makes the cards step out in width.
  (function plansStairs() {
    var free = $$('#pricing .pt-free')[0], plus = $$('#pricing .pt-plus')[0], mega = $$('#pricing .pt-mega')[0];
    if (!free || !plus || !mega) return;
    var STEP = 18, busy = false;
    function fit() {
      busy = true;
      plus.style.minHeight = mega.style.minHeight = '';
      var f = free.offsetHeight; if (plus.offsetHeight < f + STEP) plus.style.minHeight = (f + STEP) + 'px';
      var p = plus.offsetHeight; if (mega.offsetHeight < p + STEP) mega.style.minHeight = (p + STEP) + 'px';
      requestAnimationFrame(function () { busy = false; });
    }
    var queued = 0;
    function later() { if (busy) return; cancelAnimationFrame(queued); queued = requestAnimationFrame(fit); }
    fit();
    if (window.ResizeObserver) new ResizeObserver(later).observe(free); // window size, Monthly/Yearly, fonts
    window.addEventListener('resize', later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
  })();

  // ── EVERY GRADE ────────────────────────────────────────────────────────
  var GRADES = {
    elementary: [['Math', 'orange', 'How do I add 3/8 + 1/4?'], ['Science', 'green', 'Why does the moon change shape?'], ['Reading', 'purple', 'What is the main idea of a story?'], ['Social studies', 'blue', 'What are the three branches of government?']],
    middle: [['Math', 'orange', 'What is 3/4 + 2/3?'], ['Science', 'green', 'What’s the difference between weather and climate?'], ['English', 'purple', 'What is a metaphor? Give me an example.'], ['History', 'blue', 'Why did the colonies want independence from Britain?']],
    high: [['Algebra', 'orange', 'How do I solve x² − 5x + 6 = 0?'], ['Chemistry', 'green', 'How do I balance H₂ + O₂ → H₂O?'], ['English', 'purple', 'Help me write a thesis about The Great Gatsby.'], ['Spanish', 'blue', 'When do I use ser and when do I use estar?']],
    ap: [['AP Calculus', 'orange', 'Find the derivative of sin(x²).'], ['AP Biology', 'green', 'How does the electron transport chain make ATP?'], ['AP US History', 'blue', 'What were the causes and effects of the New Deal?'], ['AP Lang', 'purple', 'How do I analyze rhetorical choices in a speech?']],
    college: [['Statistics', 'orange', 'When do I use a t-test instead of a z-test?'], ['Organic Chem', 'green', 'Why are SN2 reactions fastest at primary carbons?'], ['Economics', 'blue', 'What happens to the price when supply falls?'], ['Psychology', 'purple', 'Classical vs. operant conditioning: what’s the difference?']]
  };
  var gradeBox = document.getElementById('klGrades'), gradeTabs = $$('.kl-grade-tabs button');
  if (gradeBox) {
    var showGrade = function (g) {
      gradeTabs.forEach(function (b) { b.classList.toggle('on', b.dataset.grade === g); b.setAttribute('aria-selected', b.dataset.grade === g); });
      gradeBox.innerHTML = GRADES[g].map(function (q, k) {
        return '<a class="kl-card kl-q m-' + q[1] + ' swap" style="animation-delay:' + (k * 60) + 'ms" href="/app"><span class="kl-tag">' + q[0] + '</span><p></p><span class="go">Ask Knox →</span></a>';
      }).join('');
      $$('.kl-q p', gradeBox).forEach(function (p, k) { p.textContent = GRADES[g][k][2]; });
    };
    // Plays through every grade on its own while the section is on screen
    // (pausing while the pointer is over it). Clicking a grade stops it there.
    var order = gradeTabs.map(function (b) { return b.dataset.grade; }), gAt = 0, gTimer = 0, gPicked = false, gSeen = false, gHover = false;
    var GRADE_MS = 4200;
    var gradeTick = function () {
      clearTimeout(gTimer);
      gradeTabs.forEach(function (b) { b.classList.remove('auto'); });
      if (gPicked || reduced || !gSeen || gHover || document.hidden) return;
      var on = gradeTabs[gAt]; void on.offsetWidth; on.style.setProperty('--gdur', GRADE_MS + 'ms'); on.classList.add('auto');
      gTimer = setTimeout(function () { gAt = (gAt + 1) % order.length; showGrade(order[gAt]); gradeTick(); }, GRADE_MS);
    };
    gradeTabs.forEach(function (b, k) { b.addEventListener('click', function () { gPicked = true; gAt = k; showGrade(b.dataset.grade); gradeTick(); }); });
    var gradeArea = gradeBox.parentElement;
    gradeArea.addEventListener('mouseenter', function () { gHover = true; gradeTick(); });
    gradeArea.addEventListener('mouseleave', function () { gHover = false; gradeTick(); });
    document.addEventListener('visibilitychange', gradeTick);
    showGrade(order[0]);
    whenSeen(gradeBox, function () { gSeen = true; gradeTick(); }, function () { gSeen = false; gradeTick(); }, 0.3);
  }

  // ── THE IPHONE APP (two phones playing real recordings) ───────────────
  var phones = document.getElementById('klAppPhones');
  if (phones) {
    var phone = function (clip, cls) {
      var p = document.createElement('div');
      p.className = 'kl-phone kl-rec-phone ' + cls;
      p.innerHTML = '<div class="kl-screen"><video class="kl-rec" muted playsinline loop preload="none" poster="/media/landing/' + clip + '.jpg" src="/media/landing/' + clip + '.mp4"></video></div>';
      phones.appendChild(p);
      return $('video', p);
    };
    var backClip = phone('learn-full', 'back'), frontClip = phone('app-home', 'front');
    var widget = document.createElement('div');
    widget.className = 'kl-widget';
    widget.setAttribute('role', 'img');
    widget.setAttribute('aria-label', 'The Knox Knows streak widget on an iPhone home screen: 18 day streak, done today');
    // The real iPhone widget (the orange Streak widget), with the same galaxy flame as the
    // Home screen in the phone beside it (18 days).
    var galaxy = document.querySelector('.kl-flamecard .galaxy-flame');
    widget.innerHTML = '<span class="kw-brand"><img src="/knox-logo-square.jpg" alt="">Knox Knows</span>' +
      '<span class="kw-row"><span class="kw-tile"><span class="kl-emoji-flame kl-widget-flame" aria-hidden="true"></span></span><span class="kw-count"><b>18</b><small>day streak</small></span></span>' +
      '<span class="kw-note">Done today ✓</span>';
    if (galaxy) $('.kl-widget-flame', widget).appendChild(galaxy.cloneNode(true)); else $('.kl-widget-flame', widget).textContent = '🔥';
    phones.appendChild(widget);
    setupRecording(backClip); setupRecording(frontClip);
  }
})();
