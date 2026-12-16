const starSeed = 834;
const randomMultiplier = 16807;
const uint32Range = 4294967296;
const ridgeSteps = 160;
const ridges = [
  { center: 0.76, gap: 0.005, height: 0.47, paint: '#3c536988' },
  { center: 0.76, gap: 0.064, height: 0.34, paint: '#1d364bcc' },
  { center: 0.75, gap: 0.112, height: 0.25, paint: '#0b2334' },
];
const waveCount = 1250;
const reflectionCount = 190;

// Original illustration. Repaint on a mood change or resize only.
export function sea(canvas: HTMLCanvasElement, color: string) {
  const g = canvas.getContext('2d');
  if (!g) return;
  const w = canvas.clientWidth,
    h = canvas.clientHeight,
    d = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = w * d;
  canvas.height = h * d;
  g.scale(d, d);
  let s = starSeed;
  const rng = () => (s = Math.imul(s, randomMultiplier) >>> 0) / uint32Range;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#07192c');
  sky.addColorStop(0.46, color + '8a');
  sky.addColorStop(0.68, color);
  sky.addColorStop(1, '#142d45');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const horizon = h * 0.655,
    x = w * 0.766,
    y = h * 0.38,
    r = Math.min(w * 0.071, h * 0.142);
  for (let i = 0; i < w * 0.33; i++) {
    g.fillStyle = 'rgba(230,251,255,' + (0.15 + rng() * 0.75) + ')';
    const size = 0.35 + 1.55 * rng();
    g.fillRect(rng() * w, rng() * h * 0.53, size, size);
  }
  const sun = g.createRadialGradient(x, y, r * 0.5, x, y, r * 3.8);
  sun.addColorStop(0, '#fff7d9ad');
  sun.addColorStop(0.4, color + '53');
  sun.addColorStop(1, color + '00');
  g.fillStyle = sun;
  g.fillRect(0, 0, w, horizon);
  g.fillStyle = '#fff9df';
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
  for (const { center, gap, height, paint } of ridges) {
    g.fillStyle = paint;
    g.beginPath();
    g.moveTo(0, horizon + 2);
    for (let t = 0; t <= ridgeSteps; t++) {
      const u = t / ridgeSteps,
        q = Math.max(0, Math.abs(u - center) - gap);
      const z = 0.63 + 0.18 * Math.cos(t * 0.24) + 0.12 * Math.sin(t * 0.83) + rng() * 0.085;
      g.lineTo(w * u, horizon + 2 - h * Math.min(1, 4 * q) * height * z);
    }
    g.lineTo(w, horizon + 2);
    g.closePath();
    g.fill();
  }
  const lake = g.createLinearGradient(0, horizon, 0, h);
  lake.addColorStop(0, '#27475a');
  lake.addColorStop(1, '#071827');
  g.fillStyle = lake;
  g.fillRect(0, horizon, w, h - horizon);
  for (let i = 0; i < waveCount; i++) {
    const level = rng(),
      waveX = rng() * w;
    g.fillStyle = color + (rng() < 0.2 ? '43' : '1b');
    g.fillRect(waveX, horizon + (h - horizon) * level, rng() * 34 + 0.2, level * 1.35 + 0.24);
  }
  for (let i = 0; i < reflectionCount; i++) {
    const level = rng(),
      breadth = r * 0.78 + level * r * 0.94;
    const len = rng() * breadth * 0.8;
    g.fillStyle = 'rgba(255,246,207,' + (1 - level) * rng() * 0.93 + ')';
    g.fillRect(
      x + (rng() + rng() - 1) * breadth - len * 0.5,
      horizon + (h - horizon) * level,
      len,
      level * 1.8 + 0.6,
    );
  }
  // A listening station on the far headland.
  const px = w * 0.906,
    py = horizon - h * 0.024;
  g.fillStyle = '#071c2b';
  g.beginPath();
  g.moveTo(px - w * 0.071, horizon + 6);
  g.lineTo(px - 7, py);
  g.lineTo(px + 5, py);
  g.lineTo(px + 21, py - 3);
  g.lineTo(w, horizon - 13);
  g.lineTo(w, horizon + 6);
  g.fill();
  g.beginPath();
  g.moveTo(px - 5, py + 2);
  g.lineTo(px - 2, py - 21);
  g.lineTo(px + 2, py - 21);
  g.lineTo(px + 5, py + 2);
  g.fill();
  g.fillRect(px - 4, py - 20, 8, 2);
  g.fillRect(px - 3, py - 24, 6, 2);
  g.fillStyle = '#ffd68d';
  g.shadowColor = '#ffce67';
  g.shadowBlur = 9;
  g.fillRect(px - 2, py - 22, 4, 3);
}
