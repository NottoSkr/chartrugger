// How it looks: the season comes from the date, the mascot changes every few rounds.
// All drawings here are original.

// ---------- memecoin themes ----------
const hound = `<path d="M14 24q-9 3-8 20q7 3 10-6zM50 24q9 3 8 20q-7 3-10-6z" fill="#7a4524"/><ellipse cx="32" cy="35" rx="20" ry="19" fill="#c98144"/><path d="M32 17q-5 10-3 18h6q2-8-3-18z" fill="#f7e2c4"/><ellipse cx="32" cy="44" rx="12" ry="9" fill="#f7e2c4"/><circle cx="23" cy="32" r="3.4" fill="#22130c"/><circle cx="41" cy="32" r="3.4" fill="#22130c"/><circle cx="24" cy="31" r="1.1" fill="#fff"/><circle cx="42" cy="31" r="1.1" fill="#fff"/><ellipse cx="32" cy="39.500" rx="4.200" ry="3" fill="#22130c"/><path d="M28 46q4 4 8 0v5q-4 5-8 0z" fill="#ff7d8b"/>`;
const frog = `<ellipse cx="32" cy="40" rx="23" ry="16" fill="#2fb7a0"/><circle cx="17" cy="25" r="9" fill="#2fb7a0"/><circle cx="47" cy="25" r="9" fill="#2fb7a0"/><circle cx="17" cy="24" r="6" fill="#ff8a2b"/><circle cx="47" cy="24" r="6" fill="#ff8a2b"/><rect x="15.500" y="19" width="3" height="10" rx="1.500" fill="#1b1410"/><rect x="45.500" y="19" width="3" height="10" rx="1.500" fill="#1b1410"/><path d="M16 42q16 11 32 0" stroke="#0e5a50" stroke-width="2.600" fill="none" stroke-linecap="round"/><path d="M12 47q20 13 40 0q-6 9-20 9t-20-9z" fill="#d8f5c9"/><g fill="#ff8a2b"><circle cx="11" cy="55" r="3"/><circle cx="16" cy="58" r="3"/><circle cx="53" cy="55" r="3"/><circle cx="48" cy="58" r="3"/></g>`;
const cat = `<path d="M17 28l2-15 11 9zM47 28l-2-15-11 9z" fill="#8c86b8"/><ellipse cx="32" cy="36" rx="17" ry="15" fill="#a9a3d6"/><path d="M27 23v6M32 22v7M37 23v6" stroke="#6b659b" stroke-width="2.200" stroke-linecap="round"/><ellipse cx="25" cy="35" rx="3.200" ry="4" fill="#ffe25a"/><ellipse cx="39" cy="35" rx="3.200" ry="4" fill="#ffe25a"/><rect x="24.200" y="32" width="1.600" height="6" fill="#1a1626"/><rect x="38.200" y="32" width="1.600" height="6" fill="#1a1626"/><path d="M30 41h4l-2 2.500z" fill="#ff9bb0"/><path d="M27 46q2.500 2 5-1q2.500 3 5 1" stroke="#3b3560" stroke-width="1.600" fill="none"/><circle cx="32" cy="34" r="24" fill="#bfe6ff" fill-opacity=".17" stroke="#e9f6ff" stroke-width="2.600"/><path d="M15 23q5-8 13-10" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".8"/><rect x="16" y="53" width="32" height="8" rx="4" fill="#f1f1f6"/><rect x="28" y="55" width="8" height="4" rx="2" fill="#ff5d5d"/>`;
const goose = `<path d="M10 50q4-14 22-13q16 1 22 9q-4 14-22 14t-22-10z" fill="#f4f1ea"/><path d="M26 44q-3-14 1-22q3-8 11-7q9 2 8 10q-1 6-7 7q-2 8 0 14z" fill="#f4f1ea"/><path d="M45 20l14 3-13 6z" fill="#ff9a2e"/><path d="M46 25l10-1" stroke="#b55f0c" stroke-width="1.200"/><circle cx="39" cy="21" r="2.300" fill="#1b1410"/><path d="M34 16l8 3" stroke="#1b1410" stroke-width="2.200" stroke-linecap="round"/><path d="M16 48q8 7 20 3" stroke="#cbc4b4" stroke-width="2.200" fill="none" stroke-linecap="round"/>`;
export const THEMES = [
  { id: 'hound', name: 'Diamond Hound', art: hound, hat: [32, 15, -8], colors: { bg: '#1a1012', card: '#281a1c', edge: '#4a3236', gold: '#e8b04a', rug: '#a3283a' } },
  { id: 'frog', name: 'Turbo Tree Frog', art: frog, hat: [32, 21, 6], colors: { bg: '#0c1716', card: '#142523', edge: '#2c4a46', gold: '#ffa04d', rug: '#1f6f63' } },
  { id: 'cat', name: 'Orbit Cat', art: cat, hat: [32, 11, 10], colors: { bg: '#100f1d', card: '#1c1a30', edge: '#3b3760', gold: '#ffd84f', rug: '#5a3fa0' } },
  { id: 'goose', name: 'Unhinged Goose', art: goose, hat: [35, 13, -14], colors: { bg: '#0e141c', card: '#18222e', edge: '#33465b', gold: '#ffad42', rug: '#a8442a' } },
];
export const ROUNDS_EACH = 4;
// Add ?mascot=2 or ?season=halloween to the address to preview one.
const forced = THEMES[new URLSearchParams(location.search).get('mascot') ?? -1];
export const themeFor = (n) => forced || THEMES[Math.floor(n / ROUNDS_EACH) % THEMES.length];
const HATS = {
  santa: `<path d="M-13 1q2-17 15-17q9 0 13 11l-5 1q-2-3-4-3l2 8z" fill="#e23a3a"/><circle cx="13" cy="-4" r="4" fill="#fff"/><rect x="-15" y="-2" width="27" height="7" rx="3.500" fill="#fff"/>`,
  party: `<path d="M-10 3L0-18L10 3z" fill="#7d5cff"/><path d="M-7-3h14M-4-9h8" stroke="#ffd84f" stroke-width="3"/><circle cy="-18" r="3.500" fill="#ff5d8f"/>`,
  witch: `<ellipse cy="2" rx="17" ry="4" fill="#3a2a5c"/><path d="M-10 1L3-20L10 1z" fill="#3a2a5c"/><path d="M-9-2h18l1 3h-20z" fill="#ff8a2b"/>`,
};
const imgs = {};
export function mascot(th, hat) {
  const k = th.id + (hat || '');
  if (!imgs[k]) {
    const [x, y, r] = th.hat || [], i = imgs[k] = new Image();
    i.src = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="168" height="168" viewBox="-2 -6 70 70">${th.art}${hat ? `<g transform="translate(${x} ${y}) rotate(${r})">${HATS[hat]}</g>` : ''}</svg>`);
  }
  return imgs[k];
}

// ---------- seasons ----------
const XMAS = ['#ff4b45', '#35c98b', '#ffd84f', '#4fb4ff'];
const SEASONS = {
  christmas: { label: 'Snow and lights', cls: 'snowy', fall: 'flake', lights: XMAS, hat: 'santa' },
  newyear: { label: 'Party mode', cls: 'snowy', fall: 'confetti', lights: ['#ffd84f', '#ff5d8f', '#7d5cff', '#4fb4ff'], hat: 'party' },
  winter: { label: 'Snow', cls: 'snowy', fall: 'flake' },
  spring: { label: 'Blossoms', fall: 'petal' },
  summer: { label: 'Fireflies', fall: 'firefly', lights: ['#ffe9a8', '#ffd84f'] },
  halloween: { label: 'Spooky mode', fall: 'bat', lights: ['#ff8a2b', '#9b5cff'], hat: 'witch' },
  fall: { label: 'Falling leaves', fall: 'leaf' },
};
export function seasonOn(d) {
  const m = d.getMonth() + 1, day = d.getDate();
  if ((m === 12 && day >= 30) || (m === 1 && day <= 2)) return 'newyear';
  if (m === 12) return 'christmas';
  if (m <= 2) return 'winter';
  if (m <= 5) return 'spring';
  if (m <= 8) return 'summer';
  return m === 10 ? 'halloween' : 'fall';
}
const DRAW = {
  flake(g, p) { g.fillStyle = '#fff'; g.beginPath(); g.arc(0, 0, p.s, 0, 7); g.fill(); },
  confetti(g, p) { g.fillStyle = ['#ffd84f', '#ff5d8f', '#7d5cff', '#35c98b'][p.k % 4]; g.rotate(p.a); g.fillRect(-p.s, -p.s / 2, p.s * 2, p.s); },
  petal(g, p) { g.fillStyle = '#ffb7cf'; g.rotate(p.a); g.beginPath(); g.ellipse(0, 0, p.s * 1.7, p.s, 0, 0, 7); g.fill(); },
  leaf(g, p) { g.fillStyle = ['#d9752b', '#b8432a', '#e0a93b'][p.k % 3]; g.rotate(p.a); g.beginPath(); g.moveTo(-p.s * 2, 0); g.quadraticCurveTo(0, -p.s * 1.6, p.s * 2, 0); g.quadraticCurveTo(0, p.s * 1.6, -p.s * 2, 0); g.fill(); },
  firefly(g, p, t) { g.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(t / 700 + p.k)); g.fillStyle = '#e8ff8a'; g.beginPath(); g.arc(0, 0, p.s, 0, 7); g.fill(); },
  bat(g, p, t) { const f = Math.sin(t / 90 + p.k) * p.s; g.fillStyle = '#6b4a8c'; g.beginPath(); g.moveTo(0, p.s); g.quadraticCurveTo(-p.s * 2, -f, -p.s * 4, -f); g.quadraticCurveTo(-p.s * 2, p.s, 0, 0); g.quadraticCurveTo(p.s * 2, p.s, p.s * 4, -f); g.quadraticCurveTo(p.s * 2, -f, 0, p.s); g.fill(); },
};
export function startLook({ calm, on }) {
  const want = new URLSearchParams(location.search).get('season');
  const s = SEASONS[want in SEASONS ? want : seasonOn(new Date())];
  const bar = document.getElementById('lights'), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.id = 'weather'; cv.setAttribute('aria-hidden', 'true'); document.body.append(cv);
  if (s.lights) for (let i = 0; i < 13; i++) { const b = document.createElement('i'); b.style.cssText = `--c:${s.lights[i % s.lights.length]};--d:${((i * 7) % 13) / 6}s;--y:${[0, 4, 6, 4][i % 4]}px`; bar.append(b); }
  let W = 0, H = 0, last = 0, ps = [];
  const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); };
  size(); addEventListener('resize', size);
  const n = s.fall === 'bat' ? 6 : s.fall === 'firefly' ? 16 : s.fall === 'flake' ? 46 : 20;
  for (let k = 0; k < n; k++) ps.push({ k, x: Math.random(), y: Math.random(), s: 1.2 + Math.random() * 2.2, v: 0.6 + Math.random(), a: Math.random() * 6 });
  const api = {
    label: s.label, on, get hat() { return api.on ? s.hat : undefined; },
    set(v) {
      api.on = v;
      document.body.classList.toggle('snowy', v && s.cls === 'snowy');
      document.body.classList.toggle('lit', v && !!s.lights);
      cv.hidden = !v || calm;
      if (v && !calm) { last = performance.now(); requestAnimationFrame(tick); }
    },
  };
  let queued = false;
  function tick(t) {
    if (queued || !api.on) return;
    const dt = Math.min(60, t - last) / 1000; last = t;
    if (!document.hidden) {
      g.clearRect(0, 0, W, H);
      for (const p of ps) {
        p.y += (s.fall === 'firefly' ? -0.01 : 0.045) * p.v * dt * (s.fall === 'confetti' ? 1.8 : 1);
        p.x += Math.sin(t / 1500 + p.k) * 0.012 * dt + (s.fall === 'bat' ? 0.05 * dt : 0); p.a += dt * p.v;
        if (p.y > 1.03) p.y = -0.03; if (p.y < -0.04) p.y = 1.02; if (p.x > 1.05) p.x = -0.05;
        g.save(); g.globalAlpha = 0.62; g.translate(p.x * W, p.y * H); DRAW[s.fall](g, p, t); g.restore();
      }
    }
    queued = true;
    requestAnimationFrame((t2) => { queued = false; tick(t2); });
  }
  api.set(on);
  return api;
}
