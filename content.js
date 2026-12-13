(() => {
  'use strict';

  // ---------- settings ----------
  const DEFAULTS = {
    enabled: true,
    intensity: 70,   // glow opacity, %
    size: 30,        // how far the glow spreads beyond the video, %
    blur: 60,        // px
    saturation: 140, // %
    smooth: 55,      // temporal smoothing, % (0 = raw frames)
    fps: 30,         // max glow updates per second
    darkOnly: false, // only glow when YouTube is in dark theme
    showButton: true // button in the player control bar
  };
  const CW = 64, CH = 36;                 // tiny sampling canvas = cheap + free blur
  const SVGNS = 'http://www.w3.org/2000/svg';

  let cfg = { ...DEFAULTS };
  let player = null, video = null, wrap = null, canvas = null, ctx = null, btn = null;
  let frameHandle = null, frameKind = null, lastDraw = 0, hasFrame = false, layoutQueued = false;
  let resizeObs = null;
  let cleanups = [];

  // ---------- helpers ----------
  const isWatchPage = () => location.pathname === '/watch';
  const isDark = () => document.documentElement.hasAttribute('dark');
  const wanted = () =>
    cfg.enabled && !document.fullscreenElement && !(cfg.darkOnly && !isDark());

  const on = (target, type, fn, opts) => {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };

  // ---------- frame loop ----------
  function schedule() {
    if (!video) return;
    if (typeof video.requestVideoFrameCallback === 'function') {
      frameKind = 'video';
      frameHandle = video.requestVideoFrameCallback(tick);
    } else {
      frameKind = 'raf';
      frameHandle = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    if (frameHandle === null || !video) { frameHandle = null; return; }
    if (frameKind === 'video') video.cancelVideoFrameCallback(frameHandle);
    else cancelAnimationFrame(frameHandle);
    frameHandle = null;
  }

  function kick() {
    if (!wrap || document.hidden || !wanted()) return;
    if (frameHandle === null) schedule();
  }

  function tick(now) {
    frameHandle = null;
    if (!wrap || document.hidden || !wanted()) return;
    if (now - lastDraw >= 1000 / cfg.fps - 4) {
      lastDraw = now;
      paint(false);
    }
    schedule();
  }

  function paint(force) {
    if (!ctx || video.readyState < 2 || !video.videoWidth) return;
    if (!force && video.paused && hasFrame) return;
    try {
      // Blending each new frame over the previous one = smooth colour transitions
      ctx.globalAlpha = force || !hasFrame ? 1 : Math.max(0.08, 1 - cfg.smooth / 100);
      ctx.drawImage(video, 0, 0, CW, CH);
      hasFrame = true;
    } catch (_) { /* tainted / DRM frame: skip */ }
  }

  // ---------- layout + style ----------
  function applyStyle() {
    if (!canvas) return;
    canvas.style.opacity = String(cfg.intensity / 100);
    canvas.style.filter = `blur(${cfg.blur}px) saturate(${cfg.saturation}%)`;
  }

  function queueLayout() {
    if (layoutQueued) return;
    layoutQueued = true;
    requestAnimationFrame(layout);
  }

  function layout() {
    layoutQueued = false;
    if (!wrap || !video) return;
    const vr = video.getBoundingClientRect();
    if (!vr.width || !vr.height) return;
    const wr = wrap.getBoundingClientRect();
    const k = 1 + cfg.size / 100;
    const w = vr.width * k, h = vr.height * k;
    const s = canvas.style;
    s.width = w + 'px';
    s.height = h + 'px';
    s.left = vr.left - wr.left - (w - vr.width) / 2 + 'px';
    s.top = vr.top - wr.top - (h - vr.height) / 2 + 'px';
  }

  // ---------- player button ----------
  function buildIcon() {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    svg.setAttribute('aria-hidden', 'true');
    const outer = document.createElementNS(SVGNS, 'rect');
    outer.setAttribute('class', 'ag-outer');
    Object.entries({ x: 7, y: 9, width: 22, height: 18, rx: 5, fill: 'none',
      stroke: 'currentColor', 'stroke-width': 2 }).forEach(([k, v]) => outer.setAttribute(k, v));
    const inner = document.createElementNS(SVGNS, 'rect');
    inner.setAttribute('class', 'ag-inner');
    Object.entries({ x: 12, y: 14, width: 12, height: 8, rx: 2, fill: 'currentColor' })
      .forEach(([k, v]) => inner.setAttribute(k, v));
    svg.append(outer, inner);
    return svg;
  }

  function ensureButton() {
    const ctrls = player && player.querySelector('.ytp-right-controls');
    if (!cfg.showButton || !ctrls) {
      if (btn) { btn.remove(); btn = null; }
      return;
    }
    if (btn && btn.isConnected) return;
    btn = document.createElement('button');
    btn.className = 'ytp-button ag-btn';
    btn.type = 'button';
    btn.title = 'Ambient glow (Alt+Shift+G)';
    btn.setAttribute('aria-label', 'Ambient glow');
    btn.appendChild(buildIcon());
    btn.addEventListener('click', () => {
      try { chrome.storage.local.set({ enabled: !cfg.enabled }); } catch (_) {}
    });
    ctrls.insertBefore(btn, ctrls.firstChild);
    syncButton();
  }

  function syncButton() {
    if (!btn) return;
    btn.classList.toggle('ag-off', !cfg.enabled);
    btn.setAttribute('aria-pressed', String(cfg.enabled));
  }

  // ---------- lifecycle ----------
  function build(p, v) {
    player = p;
    video = v;
    wrap = document.createElement('div');
    wrap.className = 'ag-wrap';
    wrap.setAttribute('aria-hidden', 'true');
    canvas = document.createElement('canvas');
    canvas.className = 'ag-canvas';
    canvas.width = CW;
    canvas.height = CH;
    ctx = canvas.getContext('2d', { alpha: false });
    wrap.appendChild(canvas);
    p.parentElement.insertBefore(wrap, p);

    on(v, 'play', kick);
    on(v, 'pause', () => paint(true));
    on(v, 'seeked', () => paint(true));
    on(v, 'emptied', () => { hasFrame = false; });
    on(v, 'loadeddata', () => { hasFrame = false; paint(true); kick(); });
    on(window, 'resize', queueLayout);

    resizeObs = new ResizeObserver(queueLayout);
    resizeObs.observe(p);
    resizeObs.observe(v);
  }

  function detach() {
    stopLoop();
    cleanups.forEach((fn) => fn());
    cleanups = [];
    if (resizeObs) { resizeObs.disconnect(); resizeObs = null; }
    if (wrap) wrap.remove();
    if (btn) btn.remove();
    wrap = canvas = ctx = video = player = btn = null;
    hasFrame = false;
    document.documentElement.classList.remove('ag-active');
  }

  function update() {
    if (!wrap) return;
    const active = wanted();
    wrap.style.display = active ? '' : 'none';
    document.documentElement.classList.toggle('ag-active', active);
    syncButton();
    if (active) {
      applyStyle();
      queueLayout();
      kick();
    } else {
      stopLoop();
    }
  }

  function attach() {
    const p = isWatchPage() ? document.querySelector('ytd-watch-flexy #movie_player') : null;
    const v = p ? p.querySelector('video.html5-main-video') : null;
    if (!p || !v || !p.parentElement) {
      if (wrap || btn) detach();
      return;
    }
    if (v !== video || p !== player || !wrap || !wrap.isConnected ||
        wrap.parentElement !== p.parentElement) {
      detach();
      build(p, v);
    }
    ensureButton();
    update();
  }

  // ---------- boot ----------
  function init() {
    attach();
    document.addEventListener('yt-navigate-finish', attach);
    document.addEventListener('yt-page-data-updated', attach);
    document.addEventListener('fullscreenchange', () => { update(); });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopLoop(); else { kick(); }
    });
    new MutationObserver(() => update())
      .observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] });
    // YouTube re-renders parts of the player now and then; cheap safety net.
    setInterval(attach, 1500);
  }

  chrome.storage.local.get(DEFAULTS, (items) => {
    cfg = { ...DEFAULTS, ...items };
    init();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const key of Object.keys(changes)) {
      if (key in DEFAULTS) cfg[key] = changes[key].newValue ?? DEFAULTS[key];
    }
    if (wrap) { ensureButton(); update(); }
  });
})();
