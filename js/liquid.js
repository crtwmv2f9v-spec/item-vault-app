// ItemVault optical Liquid Glass water-droplet physics:
// - Convex refractive water-bead lens on selected tabs, gemstone domain chips, segments & location rows.
// - Switching items detaches a satellite micro-droplet, bridges via SVG metaball surface tension,
//   coalesces with caustic shimmer, and rebounds elastically — surviving full innerHTML re-renders.

const MOTION_MQL = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null;
const prefersReducedMotion = () => Boolean(MOTION_MQL?.matches);

const TRACK_SPECS = [
  { key: 'tabbar', sel: '.tabbar-inner', itemMatch: '.tab-btn', activeSel: '.active', variant: 'crystal', goo: 'md' },
  { key: 'dom-row', sel: '.dom-row', itemMatch: '.dom-chip', activeSel: '.active', variant: 'domain', goo: 'md' },
  { key: 'subcat-row', sel: '.subcat-row', itemMatch: '.sub-chip', activeSel: '.active', variant: 'crystal', goo: 'sm' },
  { key: 'space-row', sel: '.space-row', itemMatch: '.filter-chip', activeSel: '.active', variant: 'crystal', goo: 'sm' },
  { key: 'seg-tabs', sel: '.seg-tabs', itemMatch: 'button', activeSel: '.active', variant: 'crystal', goo: 'md' },
  { key: 'theme-seg', sel: '.theme-seg', itemMatch: '.theme-opt', activeSel: '.active', variant: 'crystal', goo: 'md' },
  { key: 'spot-list', sel: '.spot-list', itemMatch: '.spot-btn', activeSel: '.active', variant: 'crystal', goo: 'md' },
];

const STANDALONE_POP_SEL = '.btn-add, .btn-primary, .btn-chip, .btn-danger, .calm-pill:not(.is-ok), .icon-btn, .sync-pill:not(.demo)';

const groupMemory = new Map();
const trackState = new WeakMap();
const trackedEls = new Set();
let initialized = false;
let syncRaf = 0;
let resizeObserver = null;

function ensureSvgDefs() {
  if (document.getElementById('lg-svg-defs')) return;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.id = 'lg-svg-defs';
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none;';
  const defs = document.createElementNS(ns, 'defs');
  const makeFilter = (id, blur, slope, intercept) => {
    const f = document.createElementNS(ns, 'filter');
    f.id = id;
    f.setAttribute('x', '-35%');
    f.setAttribute('y', '-60%');
    f.setAttribute('width', '170%');
    f.setAttribute('height', '220%');
    f.setAttribute('color-interpolation-filters', 'sRGB');
    const g = document.createElementNS(ns, 'feGaussianBlur');
    g.setAttribute('in', 'SourceGraphic');
    g.setAttribute('stdDeviation', String(blur));
    g.setAttribute('result', 'blur');
    const m = document.createElementNS(ns, 'feColorMatrix');
    m.setAttribute('in', 'blur');
    m.setAttribute('mode', 'matrix');
    m.setAttribute('values', `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${slope} ${intercept}`);
    m.setAttribute('result', 'goo');
    f.append(g, m);
    return f;
  };
  defs.append(
    makeFilter('lg-goo-sm', 4.4, 21, -8.5),
    makeFilter('lg-goo-md', 6.2, 23, -9.5),
  );
  svg.append(defs);
  document.body.append(svg);
}

function isDarkTheme() {
  const t = document.documentElement.dataset.theme;
  if (t === 'dark') return true;
  if (t === 'light') return false;
  return Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

function resolveTint(item, spec) {
  const cs = getComputedStyle(item);
  if (spec.variant === 'domain') {
    const dDot = cs.getPropertyValue('--d-dot').trim();
    if (dDot) return dDot;
  }
  return cs.getPropertyValue('--accent').trim() || '#2563eb';
}

function trackItems(track, spec) {
  return [...track.children].filter((el) => el.matches(spec.itemMatch));
}

function measureInTrack(track, el) {
  if (!track?.isConnected || !el?.isConnected) return null;
  const tr = track.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  if (er.width < 2 || er.height < 2) return null;
  const cs = getComputedStyle(el);
  const rawR = parseFloat(cs.borderTopLeftRadius);
  const maxR = Math.min(er.width, er.height) / 2;
  const r = Number.isFinite(rawR) ? Math.min(rawR, maxR) : maxR;
  return {
    x: er.left - tr.left - track.clientLeft + track.scrollLeft,
    y: er.top - tr.top - track.clientTop + track.scrollTop,
    w: er.width,
    h: er.height,
    r,
  };
}

function stopAnims(st) {
  if (!st) return;
  for (const a of st.anims) {
    try { a.cancel(); } catch { /* ignore */ }
  }
  st.anims.length = 0;
  if (st.hideTimer) { clearTimeout(st.hideTimer); st.hideTimer = 0; }
  if (st.shimmerTimer) { clearTimeout(st.shimmerTimer); st.shimmerTimer = 0; }
  st.gooWrap.style.display = 'none';
  st.lens.classList.remove('is-fusing');
}

function getOrCreateLayer(track, spec) {
  const prev = trackState.get(track);
  if (prev && prev.layer.isConnected && prev.layer.parentElement === track) return prev;
  if (prev) stopAnims(prev);

  const layer = document.createElement('div');
  layer.className = 'lg-layer';
  layer.setAttribute('aria-hidden', 'true');

  const gooWrap = document.createElement('div');
  gooWrap.className = 'lg-goo-wrap';
  const gooStage = document.createElement('div');
  gooStage.className = `lg-goo-stage lg-goo-${spec.goo}`;
  const mother = document.createElement('div');
  mother.className = 'lg-blob lg-blob-mother';
  const traveler = document.createElement('div');
  traveler.className = 'lg-blob lg-blob-traveler';
  const seed = document.createElement('div');
  seed.className = 'lg-blob lg-blob-seed';
  gooStage.append(mother, traveler, seed);
  gooWrap.append(gooStage);

  const lens = document.createElement('div');
  lens.className = `lg-lens lg-lens-${spec.variant}`;
  const ripple = document.createElement('div');
  ripple.className = 'lg-ripple';

  layer.append(gooWrap, ripple, lens);
  track.prepend(layer);
  track.classList.add('lg-managed', `lg-${spec.variant}`);

  const st = {
    layer,
    gooWrap,
    gooStage,
    mother,
    traveler,
    seed,
    lens,
    ripple,
    spec,
    anims: [],
    hideTimer: 0,
    shimmerTimer: 0,
    lastActive: null,
    lastRect: null,
    lastTint: '',
  };
  trackState.set(track, st);
  if (resizeObserver) resizeObserver.observe(track);
  trackedEls.add(track);
  return st;
}

function placeLensStatic(st, rect, tint) {
  const { lens, layer } = st;
  layer.style.setProperty('--lg-tint', tint);
  lens.style.opacity = '1';
  lens.style.width = `${rect.w.toFixed(2)}px`;
  lens.style.height = `${rect.h.toFixed(2)}px`;
  lens.style.borderRadius = `${rect.r.toFixed(1)}px`;
  lens.style.transform = `translate3d(${rect.x.toFixed(2)}px, ${rect.y.toFixed(2)}px, 0)`;
}

function triggerRipple(st, rect, tint) {
  if (prefersReducedMotion()) return;
  const { ripple } = st;
  ripple.style.setProperty('--lg-tint', tint);
  ripple.style.width = `${rect.w.toFixed(2)}px`;
  ripple.style.height = `${rect.h.toFixed(2)}px`;
  ripple.style.borderRadius = `${rect.r.toFixed(1)}px`;
  const anim = ripple.animate([
    { transform: `translate3d(${rect.x.toFixed(2)}px, ${rect.y.toFixed(2)}px, 0) scale(0.92)`, opacity: 0.72 },
    { transform: `translate3d(${rect.x.toFixed(2)}px, ${rect.y.toFixed(2)}px, 0) scale(1.16, 1.24)`, opacity: 0 },
  ], { duration: 420, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'none' });
  st.anims.push(anim);
}

function animateBloom(st, rect, tint) {
  stopAnims(st);
  placeLensStatic(st, rect, tint);
  if (prefersReducedMotion()) return;
  const tx = rect.x.toFixed(2);
  const ty = rect.y.toFixed(2);
  const anim = st.lens.animate([
    { transform: `translate3d(${tx}px, ${ty}px, 0) scale(0.90, 1.09)`, offset: 0 },
    { transform: `translate3d(${tx}px, ${ty}px, 0) scale(1.06, 0.945)`, offset: 0.38 },
    { transform: `translate3d(${tx}px, ${ty}px, 0) scale(0.985, 1.018)`, offset: 0.72 },
    { transform: `translate3d(${tx}px, ${ty}px, 0) scale(1, 1)`, offset: 1 },
  ], { duration: 380, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'none' });
  st.anims.push(anim);
  st.lens.classList.add('is-fusing');
  st.shimmerTimer = setTimeout(() => { st.lens.classList.remove('is-fusing'); }, 440);
  triggerRipple(st, rect, tint);
}

function animateDropletFlight(st, from, to, fromTint, toTint) {
  stopAnims(st);
  placeLensStatic(st, to, toTint);
  if (prefersReducedMotion()) return;

  const cx0 = from.x + from.w / 2;
  const cy0 = from.y + from.h / 2;
  const cx1 = to.x + to.w / 2;
  const cy1 = to.y + to.h / 2;
  const dx = cx1 - cx0;
  const dy = cy1 - cy0;
  const dist = Math.hypot(dx, dy);
  if (dist < 3) {
    animateBloom(st, to, toTint);
    return;
  }

  const dur = Math.round(Math.min(580, Math.max(430, 395 + dist * 0.42)));
  const u = Math.min(1, dist / 180);
  const angle = Math.atan2(dy, dx);
  const ux = dx / dist;
  const uy = dy / dist;
  const isHoriz = Math.abs(dx) >= Math.abs(dy);

  const flyLong = 1.15 + 0.17 * u;
  const flyThin = 1 / Math.sqrt(flyLong * 1.22);
  const hitLong = 0.90 - 0.03 * u;
  const hitPlump = 1.11 + 0.045 * u;
  const reb1Long = 1.055 + 0.02 * u;
  const reb1Perp = 0.955 - 0.01 * u;
  const sx = (long, perp) => (isHoriz ? long : perp);
  const sy = (long, perp) => (isHoriz ? perp : long);

  const pad = 26;
  const minX = Math.min(from.x, to.x) - pad;
  const minY = Math.min(from.y, to.y) - pad;
  const maxX = Math.max(from.x + from.w, to.x + to.w) + pad;
  const maxY = Math.max(from.y + from.h, to.y + to.h) + pad;
  const stageW = maxX - minX;
  const stageH = maxY - minY;

  const { gooWrap, gooStage, mother, traveler, seed, lens } = st;
  gooWrap.style.display = 'block';
  gooWrap.style.transform = `translate3d(${minX.toFixed(2)}px, ${minY.toFixed(2)}px, 0)`;
  gooWrap.style.width = `${stageW.toFixed(2)}px`;
  gooWrap.style.height = `${stageH.toFixed(2)}px`;
  gooStage.style.width = `${stageW.toFixed(2)}px`;
  gooStage.style.height = `${stageH.toFixed(2)}px`;

  const fx = from.x - minX;
  const fy = from.y - minY;
  const tx = to.x - minX;
  const ty = to.y - minY;

  const dropDia = Math.max(14, Math.min(Math.min(from.h, to.h) * 0.76, 32));
  const midW = isHoriz ? Math.min(Math.max(from.w, to.w) * 0.62, dropDia * 2.1) : dropDia * 0.92;
  const midH = isHoriz ? dropDia * 0.92 : Math.min(Math.max(from.h, to.h) * 0.62, dropDia * 2.1);
  const midX = (cx0 + cx1) * 0.5 - minX - midW / 2;
  const midY = (cy0 + cy1) * 0.5 - minY - midH / 2;

  const satDia = Math.max(11, Math.min(Math.min(from.h, to.h) * 0.58, 22));
  const leaveEdgeX = (cx0 + ux * Math.min(from.w * 0.34, dist * 0.22)) - minX - satDia / 2;
  const leaveEdgeY = (cy0 + uy * Math.min(from.h * 0.34, dist * 0.22)) - minY - satDia / 2;
  const lagX = (cx0 + dx * 0.34) - minX - satDia / 2;
  const lagY = (cy0 + dy * 0.34) - minY - satDia / 2;
  const catchX = (cx0 + dx * 0.84) - minX - satDia / 2;
  const catchY = (cy0 + dy * 0.84) - minY - satDia / 2;
  const dstCenterX = cx1 - minX - satDia / 2;
  const dstCenterY = cy1 - minY - satDia / 2;

  const budDia = Math.max(14, Math.min(Math.min(to.h, to.w) * 0.66, 26));
  const budEdgeX = (cx1 - ux * Math.min(to.w * 0.30, dist * 0.20)) - minX - budDia / 2;
  const budEdgeY = (cy1 - uy * Math.min(to.h * 0.30, dist * 0.20)) - minY - budDia / 2;

  const isDiagonal = Math.abs(dx) > 12 && Math.abs(dy) > 12;
  const rotDeg = isDiagonal ? (angle * 180) / Math.PI : 0;
  const rotCss = isDiagonal ? ` rotate(${rotDeg.toFixed(1)}deg)` : '';

  const gooPeak = isDarkTheme() ? 0.64 : 0.52;
  const aWrap = gooWrap.animate([
    { opacity: gooPeak * 0.88, offset: 0 },
    { opacity: gooPeak, offset: 0.22 },
    { opacity: gooPeak, offset: 0.56 },
    { opacity: 0, offset: 0.72 },
    { opacity: 0, offset: 1 },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });

  const aMother = mother.animate([
    {
      transform: `translate3d(${fx.toFixed(2)}px, ${fy.toFixed(2)}px, 0) scale(1)`,
      width: `${from.w.toFixed(2)}px`,
      height: `${from.h.toFixed(2)}px`,
      borderRadius: `${from.r.toFixed(1)}px`,
      backgroundColor: fromTint,
      offset: 0,
      easing: 'cubic-bezier(0.35, 0, 0.25, 1)',
    },
    {
      transform: `translate3d(${leaveEdgeX.toFixed(2)}px, ${leaveEdgeY.toFixed(2)}px, 0) scale(1.12, 0.90)`,
      width: `${satDia.toFixed(2)}px`,
      height: `${satDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: fromTint,
      offset: 0.24,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    },
    {
      transform: `translate3d(${lagX.toFixed(2)}px, ${lagY.toFixed(2)}px, 0)${rotCss} scale(${sx(1.26, 0.80).toFixed(3)}, ${sy(1.26, 0.80).toFixed(3)})`,
      width: `${satDia.toFixed(2)}px`,
      height: `${satDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.44,
      easing: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
    },
    {
      transform: `translate3d(${catchX.toFixed(2)}px, ${catchY.toFixed(2)}px, 0)${rotCss} scale(${sx(1.18, 0.84).toFixed(3)}, ${sy(1.18, 0.84).toFixed(3)})`,
      width: `${satDia.toFixed(2)}px`,
      height: `${satDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.58,
      easing: 'ease-in',
    },
    {
      transform: `translate3d(${dstCenterX.toFixed(2)}px, ${dstCenterY.toFixed(2)}px, 0) scale(0.45)`,
      width: `${satDia.toFixed(2)}px`,
      height: `${satDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.67,
    },
    {
      transform: `translate3d(${dstCenterX.toFixed(2)}px, ${dstCenterY.toFixed(2)}px, 0) scale(0.1)`,
      width: `${satDia.toFixed(2)}px`,
      height: `${satDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 1,
    },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });

  const aTraveler = traveler.animate([
    {
      transform: `translate3d(${fx.toFixed(2)}px, ${fy.toFixed(2)}px, 0) scale(1)`,
      width: `${from.w.toFixed(2)}px`,
      height: `${from.h.toFixed(2)}px`,
      borderRadius: `${from.r.toFixed(1)}px`,
      backgroundColor: fromTint,
      offset: 0,
      easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
    },
    {
      transform: `translate3d(${(fx + (midX - fx) * 0.50).toFixed(2)}px, ${(fy + (midY - fy) * 0.50).toFixed(2)}px, 0)${rotCss} scale(${sx(1.18, 0.85).toFixed(3)}, ${sy(1.18, 0.85).toFixed(3)})`,
      width: `${((from.w + midW) * 0.5).toFixed(2)}px`,
      height: `${((from.h + midH) * 0.5).toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: fromTint,
      offset: 0.20,
      easing: 'linear',
    },
    {
      transform: `translate3d(${midX.toFixed(2)}px, ${midY.toFixed(2)}px, 0)${rotCss} scale(${sx(flyLong, flyThin).toFixed(3)}, ${sy(flyLong, flyThin).toFixed(3)})`,
      width: `${midW.toFixed(2)}px`,
      height: `${midH.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.42,
      easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)',
    },
    {
      transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sx(hitLong, hitPlump).toFixed(3)}, ${sy(hitLong, hitPlump).toFixed(3)})`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      backgroundColor: toTint,
      offset: 0.62,
    },
    {
      transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(1)`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      backgroundColor: toTint,
      offset: 1,
    },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });

  const aSeed = seed.animate([
    {
      transform: `translate3d(${budEdgeX.toFixed(2)}px, ${budEdgeY.toFixed(2)}px, 0) scale(0.01)`,
      width: `${budDia.toFixed(2)}px`,
      height: `${budDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0,
    },
    {
      transform: `translate3d(${budEdgeX.toFixed(2)}px, ${budEdgeY.toFixed(2)}px, 0) scale(0.01)`,
      width: `${budDia.toFixed(2)}px`,
      height: `${budDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.40,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
    {
      transform: `translate3d(${budEdgeX.toFixed(2)}px, ${budEdgeY.toFixed(2)}px, 0) scale(0.95)`,
      width: `${budDia.toFixed(2)}px`,
      height: `${budDia.toFixed(2)}px`,
      borderRadius: '999px',
      backgroundColor: toTint,
      offset: 0.52,
      easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)',
    },
    {
      transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${sx(hitLong, hitPlump).toFixed(3)}, ${sy(hitLong, hitPlump).toFixed(3)})`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      backgroundColor: toTint,
      offset: 0.62,
    },
    {
      transform: `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(1)`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      backgroundColor: toTint,
      offset: 1,
    },
  ], { duration: dur, easing: 'linear', fill: 'forwards' });

  const aLens = lens.animate([
    {
      transform: `translate3d(${from.x.toFixed(2)}px, ${from.y.toFixed(2)}px, 0) scale(1, 1)`,
      width: `${from.w.toFixed(2)}px`,
      height: `${from.h.toFixed(2)}px`,
      borderRadius: `${from.r.toFixed(1)}px`,
      opacity: 0.96,
      offset: 0,
      easing: 'cubic-bezier(0.32, 0, 0.2, 1)',
    },
    {
      transform: `translate3d(${(from.x + (midX + minX - from.x) * 0.50).toFixed(2)}px, ${(from.y + (midY + minY - from.y) * 0.50).toFixed(2)}px, 0)${rotCss} scale(${sx(1.18, 0.85).toFixed(3)}, ${sy(1.18, 0.85).toFixed(3)})`,
      width: `${((from.w + midW) * 0.5).toFixed(2)}px`,
      height: `${((from.h + midH) * 0.5).toFixed(2)}px`,
      borderRadius: '999px',
      opacity: 0.82,
      offset: 0.20,
      easing: 'linear',
    },
    {
      transform: `translate3d(${(midX + minX).toFixed(2)}px, ${(midY + minY).toFixed(2)}px, 0)${rotCss} scale(${sx(flyLong, flyThin).toFixed(3)}, ${sy(flyLong, flyThin).toFixed(3)})`,
      width: `${midW.toFixed(2)}px`,
      height: `${midH.toFixed(2)}px`,
      borderRadius: '999px',
      opacity: 0.78,
      offset: 0.42,
      easing: 'cubic-bezier(0.22, 0.8, 0.28, 1)',
    },
    {
      transform: `translate3d(${to.x.toFixed(2)}px, ${to.y.toFixed(2)}px, 0) scale(${sx(hitLong, hitPlump).toFixed(3)}, ${sy(hitLong, hitPlump).toFixed(3)})`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      opacity: 1,
      offset: 0.62,
      easing: 'cubic-bezier(0.34, 1.35, 0.64, 1)',
    },
    {
      transform: `translate3d(${to.x.toFixed(2)}px, ${to.y.toFixed(2)}px, 0) scale(${sx(reb1Long, reb1Perp).toFixed(3)}, ${sy(reb1Long, reb1Perp).toFixed(3)})`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      opacity: 1,
      offset: 0.76,
      easing: 'ease-in-out',
    },
    {
      transform: `translate3d(${to.x.toFixed(2)}px, ${to.y.toFixed(2)}px, 0) scale(${sx(0.984, 1.018).toFixed(3)}, ${sy(0.984, 1.018).toFixed(3)})`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      opacity: 1,
      offset: 0.89,
      easing: 'ease-out',
    },
    {
      transform: `translate3d(${to.x.toFixed(2)}px, ${to.y.toFixed(2)}px, 0) scale(1, 1)`,
      width: `${to.w.toFixed(2)}px`,
      height: `${to.h.toFixed(2)}px`,
      borderRadius: `${to.r.toFixed(1)}px`,
      opacity: 1,
      offset: 1,
    },
  ], { duration: dur, easing: 'linear', fill: 'none' });

  st.anims.push(aWrap, aMother, aTraveler, aSeed, aLens);

  st.shimmerTimer = setTimeout(() => {
    if (!st.lens.isConnected) return;
    st.lens.classList.add('is-fusing');
    triggerRipple(st, to, toTint);
    st.shimmerTimer = setTimeout(() => { st.lens.classList.remove('is-fusing'); }, 420);
  }, Math.round(dur * 0.56));

  st.hideTimer = setTimeout(() => {
    gooWrap.style.display = 'none';
    st.anims.length = 0;
  }, dur + 40);
}

function findTrackSpec(track) {
  for (const spec of TRACK_SPECS) {
    if (track.matches(spec.sel)) return spec;
  }
  return null;
}

function syncTrack(track, spec, { allowAnimate = true } = {}) {
  if (!track?.isConnected) return;
  const items = trackItems(track, spec);
  if (!items.length) return;
  const actives = items.filter((el) => el.matches(spec.activeSel));
  if (actives.length !== 1) {
    const st = trackState.get(track);
    if (st) {
      stopAnims(st);
      st.lens.style.opacity = '0';
      track.classList.remove('lg-managed');
    }
    return;
  }

  const active = actives[0];
  const rect = measureInTrack(track, active);
  if (!rect) return;

  const key = spec.key;
  const tint = resolveTint(active, spec);
  const st = getOrCreateLayer(track, spec);
  const mem = groupMemory.get(key);
  const now = performance.now();

  let didAnimate = false;
  if (allowAnimate && !prefersReducedMotion()) {
    if (st.lastRect && st.lastActive !== active) {
      const moved = Math.hypot((rect.x + rect.w / 2) - (st.lastRect.x + st.lastRect.w / 2), (rect.y + rect.h / 2) - (st.lastRect.y + st.lastRect.h / 2));
      if (moved >= 3) {
        const liveFrom = st.anims.length ? (measureInTrack(track, st.lens) || st.lastRect) : st.lastRect;
        animateDropletFlight(st, liveFrom, rect, st.lastTint || tint, tint);
        didAnimate = true;
      } else if (mem?.sameClick && (now - mem.at) < 350) {
        animateBloom(st, rect, tint);
        didAnimate = true;
      }
    } else if (!st.lastRect && mem && (now - mem.at) < 550) {
      const moved = Math.hypot((rect.x + rect.w / 2) - (mem.rect.x + mem.rect.w / 2), (rect.y + rect.h / 2) - (mem.rect.y + mem.rect.h / 2));
      if (moved >= 3) {
        animateDropletFlight(st, mem.rect, rect, mem.tint || tint, tint);
        didAnimate = true;
      } else if (mem.sameClick) {
        animateBloom(st, rect, tint);
        didAnimate = true;
      }
    } else if (st.lastActive === active && mem?.sameClick && (now - mem.at) < 250) {
      animateBloom(st, rect, tint);
      didAnimate = true;
    }
  }

  if (!didAnimate) {
    if (!st.anims.length) placeLensStatic(st, rect, tint);
    else st.layer.style.setProperty('--lg-tint', tint);
  }

  st.lastActive = active;
  st.lastRect = rect;
  st.lastTint = tint;
  groupMemory.set(key, { rect, tint, at: now, sameClick: false });
}

export function syncLiquidTracks({ allowAnimate = true } = {}) {
  if (!document.body) return;
  ensureSvgDefs();
  for (const spec of TRACK_SPECS) {
    for (const track of document.querySelectorAll(spec.sel)) {
      syncTrack(track, spec, { allowAnimate });
    }
  }
  for (const el of trackedEls) {
    if (!el.isConnected) trackedEls.delete(el);
  }
}

function scheduleSync(allowAnimate = true) {
  if (syncRaf) return;
  syncRaf = requestAnimationFrame(() => {
    syncRaf = 0;
    syncLiquidTracks({ allowAnimate });
  });
}

function snapshotTrackBeforeChange(target) {
  if (!target?.closest) return;
  for (const spec of TRACK_SPECS) {
    const track = target.closest(spec.sel);
    if (!track) continue;
    const clickedItem = target.closest(spec.itemMatch);
    const items = trackItems(track, spec);
    const active = items.find((el) => el.matches(spec.activeSel));
    if (!active) return;
    const st = trackState.get(track);
    const liveRect = (st?.anims?.length ? measureInTrack(track, st.lens) : null) || measureInTrack(track, active);
    if (!liveRect) return;
    const tint = resolveTint(active, spec);
    groupMemory.set(spec.key, {
      rect: liveRect,
      tint,
      at: performance.now(),
      sameClick: Boolean(clickedItem && clickedItem === active),
    });
    if (st) {
      st.lastRect = liveRect;
      st.lastTint = tint;
    }
    return;
  }
}

function popStandaloneDroplet(el) {
  if (!el?.isConnected || prefersReducedMotion()) return;
  if (el.closest('.lg-managed')) return;
  const isOrb = el.classList.contains('icon-btn');
  el.animate(isOrb ? [
    { transform: 'scale(1.07, 0.91)' },
    { transform: 'scale(0.94, 1.07)' },
    { transform: 'scale(1.02, 0.985)' },
    { transform: 'scale(1, 1)' },
  ] : [
    { transform: 'scale(1.038, 0.945)' },
    { transform: 'scale(0.978, 1.028)' },
    { transform: 'scale(1.01, 0.993)' },
    { transform: 'scale(1, 1)' },
  ], { duration: 350, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}

export function initLiquidGlass() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;
  ensureSvgDefs();

  document.addEventListener('pointerdown', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    snapshotTrackBeforeChange(target);
  }, { capture: true, passive: true });

  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!(target instanceof Element)) return;
    snapshotTrackBeforeChange(target);
    const popEl = target.closest(STANDALONE_POP_SEL);
    if (popEl) {
      queueMicrotask(() => {
        if (popEl.isConnected) popStandaloneDroplet(popEl);
      });
    }
    queueMicrotask(() => scheduleSync(true));
  }, { capture: true, passive: true });

  const obs = new MutationObserver((records) => {
    let relevant = false;
    for (const rec of records) {
      const node = rec.target;
      if (node instanceof Element && node.closest('.lg-layer, #lg-svg-defs')) continue;
      relevant = true;
      break;
    }
    if (relevant) scheduleSync(true);
  });
  const root = document.getElementById('app') || document.body;
  obs.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'aria-pressed'],
  });

  if (typeof ResizeObserver === 'function') {
    resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const track = entry.target;
        const spec = findTrackSpec(track);
        if (spec) syncTrack(track, spec, { allowAnimate: false });
      }
    });
  }

  window.addEventListener('resize', () => scheduleSync(false), { passive: true });
  scheduleSync(false);
}
