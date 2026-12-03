export type HeroFxChoiceValue = 'hibrido' | 'constelacao' | 'grade3d' | 'aurora' | 'estatico';

export function parseHexToRgb(hex: string, fallback: [number, number, number] = [56, 189, 248]): [number, number, number] {
  const clean = typeof hex === 'string' ? hex.trim() : '';
  const match = /^#([0-9a-fA-F]{6})$/.exec(clean);
  if (!match) return fallback;
  const num = parseInt(match[1], 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export const HERO_FX_INLINE_SCRIPT = `(function(){
  if (window.__amHeroFxInit) return;
  window.__amHeroFxInit = true;
  var hero = document.querySelector('.hero');
  var canvas = document.getElementById('hero-fx');
  if (!hero || !canvas || !canvas.getContext) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;

  var VALID_MODES = ['hibrido', 'constelacao', 'grade3d', 'aurora', 'estatico'];
  var state = {
    mode: 'hibrido',
    rgb: null,
    w: 0,
    h: 0,
    rafId: 0,
    inView: true,
    pts: [],
    streaks: []
  };

  function isDark() {
    return document.documentElement.getAttribute('data-color-mode') !== 'light';
  }

  function isReduced() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function parseHex(hex) {
    if (typeof hex !== 'string') return null;
    var m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function brightenForDark(rgb) {
    return [
      Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * 0.35)),
      Math.min(255, Math.round(rgb[1] + (255 - rgb[1]) * 0.35)),
      Math.min(255, Math.round(rgb[2] + (255 - rgb[2]) * 0.35))
    ];
  }

  function getColor(alpha) {
    var base = state.rgb;
    if (!base) {
      var attrHex = canvas.getAttribute('data-accent-hex');
      if (attrHex) base = parseHex(attrHex);
    }
    if (!base) {
      var attrRgb = canvas.getAttribute('data-accent-rgb');
      if (attrRgb) {
        var parts = attrRgb.split(',').map(function(v){ return Number(v.trim()); });
        if (parts.length === 3 && parts.every(function(n){ return Number.isFinite(n); })) {
          base = parts;
        }
      }
    }
    if (!base && window.getComputedStyle) {
      try {
        var acVal = getComputedStyle(document.documentElement).getPropertyValue('--ac').trim();
        if (acVal) base = parseHex(acVal);
      } catch (_e) {}
    }
    if (!base) {
      base = isDark() ? [56, 189, 248] : [3, 105, 161];
    } else if (isDark()) {
      base = brightenForDark(base);
    }
    return 'rgba(' + base[0] + ',' + base[1] + ',' + base[2] + ',' + alpha.toFixed(3) + ')';
  }

  function seedParticles() {
    state.pts = [];
    state.streaks = [];
    var count = state.w < 768 ? 18 : 34;
    for (var i = 0; i < count; i++) {
      state.pts.push({
        x: Math.random() * state.w,
        y: Math.random() * state.h,
        vx: (Math.random() - 0.5) * 0.42,
        vy: (Math.random() - 0.5) * 0.42,
        r: Math.random() * 1.9 + 0.9,
        ph: Math.random() * Math.PI * 2
      });
    }
    for (var s = 0; s < 6; s++) {
      state.streaks.push({
        lane: (s - 2.5) * 0.36,
        p: Math.random(),
        sp: 0.004 + Math.random() * 0.004
      });
    }
  }

  function resize() {
    var rect = hero.getBoundingClientRect ? hero.getBoundingClientRect() : { width: 0, height: 0 };
    var w = Math.round(rect.width || hero.clientWidth || 0);
    var h = Math.round(rect.height || hero.clientHeight || 0);
    if (w < 2 || h < 2) return false;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    state.w = w;
    state.h = h;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seedParticles();
    draw(typeof performance !== 'undefined' && performance.now ? performance.now() : 0);
    return true;
  }

  function draw(ts) {
    var l = state.w;
    var u = state.h;
    if (!l || !u) return;
    ctx.clearRect(0, 0, l, u);
    if (state.mode === 'estatico') return;

    var mode = state.mode;
    var t = (ts || 0) * 0.001;
    var reduced = isReduced();

    if (mode === 'aurora') {
      for (var o = 0; o < 3; o++) {
        var rx = l * (0.28 + o * 0.24 + Math.sin(t * 0.35 + o * 2) * 0.12);
        var ry = u * (0.35 + Math.cos(t * 0.28 + o * 1.7) * 0.18);
        var rad = Math.max(l, u) * (0.34 + o * 0.06);
        var grad = ctx.createRadialGradient(rx, ry, 0, rx, ry, rad);
        grad.addColorStop(0, getColor(0.24 - o * 0.03));
        grad.addColorStop(1, getColor(0));
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, l, u);
      }
    }

    if (mode === 'grade3d') {
      var horizon = u * 0.32;
      var vpX = l * 0.5 + Math.sin(t * 0.5) * 18;
      var lineGrad = ctx.createLinearGradient(0, horizon, 0, u);
      lineGrad.addColorStop(0, getColor(0));
      lineGrad.addColorStop(0.25, getColor(0.22));
      lineGrad.addColorStop(1, getColor(0.38));
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1;
      for (var g = -8; g <= 8; g++) {
        ctx.beginPath();
        ctx.moveTo(vpX + g * 14, horizon);
        ctx.lineTo(vpX + g * (l * 0.16), u);
        ctx.stroke();
      }
      for (var row = 0; row < 10; row++) {
        var prog = ((row / 10) + ((t * 0.18) % 0.1)) % 1;
        var yRow = horizon + Math.pow(prog, 2.2) * (u - horizon);
        ctx.strokeStyle = getColor(0.08 + prog * 0.28);
        ctx.beginPath();
        ctx.moveTo(0, yRow);
        ctx.lineTo(l, yRow);
        ctx.stroke();
      }
      for (var k = 0; k < state.streaks.length; k++) {
        var st = state.streaks[k];
        if (!reduced) st.p = (st.p + st.sp) % 1;
        var p0 = Math.max(0, st.p - 0.12);
        var p1 = st.p;
        var y0 = horizon + Math.pow(p0, 2.2) * (u - horizon);
        var y1 = horizon + Math.pow(p1, 2.2) * (u - horizon);
        var x0 = vpX + st.lane * (l * 0.08 + Math.pow(p0, 2.2) * l * 1.15);
        var x1 = vpX + st.lane * (l * 0.08 + Math.pow(p1, 2.2) * l * 1.15);
        ctx.strokeStyle = getColor(0.75);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    var connectDist = 116;
    for (var i = 0; i < state.pts.length; i++) {
      var p = state.pts[i];
      if (!reduced) {
        if (mode === 'hibrido' || mode === 'aurora') {
          p.x += p.vx * 0.45 + Math.sin(t + p.ph) * 0.18;
          p.y -= 0.28 + p.r * 0.12;
        } else {
          p.x += p.vx;
          p.y += p.vy;
        }
        if (p.x < -10) p.x = l + 10;
        if (p.x > l + 10) p.x = -10;
        if (p.y < -10) p.y = u + 10;
        if (p.y > u + 10) p.y = -10;
      }
      if (mode === 'grade3d' && i % 2 === 1) continue;
      var pulse = 0.55 + 0.45 * Math.sin(t * 1.6 + p.ph);
      var alpha = (mode === 'constelacao' ? 0.68 : mode === 'aurora' ? 0.38 : 0.56) * pulse;
      if (mode === 'hibrido' || mode === 'aurora') {
        ctx.fillStyle = getColor(alpha * 0.28);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = getColor(alpha);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();

      if (mode === 'constelacao' || (mode === 'hibrido' && i % 2 === 0)) {
        var maxD = mode === 'constelacao' ? connectDist : connectDist * 0.72;
        for (var j = i + 1; j < state.pts.length; j++) {
          var q = state.pts[j];
          var d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < maxD) {
            ctx.strokeStyle = getColor((1 - d / maxD) * (mode === 'constelacao' ? 0.32 : 0.14));
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }
      }
    }

    if (mode === 'hibrido') {
      var ox = l * (0.5 + Math.sin(t * 0.25) * 0.35);
      var oy = u * (0.4 + Math.cos(t * 0.2) * 0.22);
      var orb = ctx.createRadialGradient(ox, oy, 0, ox, oy, Math.max(l, u) * 0.36);
      orb.addColorStop(0, getColor(0.12));
      orb.addColorStop(1, getColor(0));
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, l, u);
    }
  }

  function frame(ts) {
    if (!state.inView || document.hidden || isReduced() || state.mode === 'estatico') {
      state.rafId = 0;
      return;
    }
    draw(ts);
    state.rafId = requestAnimationFrame(frame);
  }

  function syncLoop() {
    if (state.mode === 'estatico') {
      canvas.style.display = 'none';
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      if (state.w && state.h) ctx.clearRect(0, 0, state.w, state.h);
      return;
    }
    canvas.style.display = '';
    if (!state.w || !state.h) resize();
    if (isReduced() || !state.inView || document.hidden) {
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      if (state.inView && state.w && state.h) draw(0);
      return;
    }
    if (!state.rafId) {
      state.rafId = requestAnimationFrame(frame);
    }
  }

  function applyConfig(nextMode, nextAccentHex) {
    var m = VALID_MODES.indexOf(nextMode) !== -1 ? nextMode : 'hibrido';
    state.mode = m;
    hero.setAttribute('data-fx', m);
    canvas.setAttribute('data-fx', m);
    if (nextAccentHex) {
      var parsed = parseHex(nextAccentHex);
      if (parsed) {
        state.rgb = parsed;
        canvas.setAttribute('data-accent-hex', nextAccentHex.trim());
        canvas.setAttribute('data-accent-rgb', parsed.join(','));
      }
    }
    resize();
    syncLoop();
  }

  window.__amUpdateHeroFx = applyConfig;

  var initialMode = hero.getAttribute('data-fx') || canvas.getAttribute('data-fx') || 'hibrido';
  var initialHex = canvas.getAttribute('data-accent-hex') || '';
  applyConfig(initialMode, initialHex);

  if ('ResizeObserver' in window) {
    var ro = new ResizeObserver(function(){ resize(); });
    ro.observe(hero);
  }
  window.addEventListener('resize', resize);
  window.addEventListener('load', function(){ resize(); syncLoop(); });
  document.addEventListener('visibilitychange', syncLoop);
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        state.inView = en.isIntersecting;
        syncLoop();
      });
    }, { threshold: 0.02 });
    io.observe(hero);
  }
  requestAnimationFrame(function(){
    if (!state.w || !state.h) {
      resize();
      syncLoop();
    }
  });
  setTimeout(function(){
    if (!state.w || !state.h) {
      resize();
      syncLoop();
    }
  }, 80);
})();`;
