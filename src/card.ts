// The keepsake: a specimen plate with the pot, its section drawing and its data.
import { N, WALL, BASE, type Clay } from './clay';

export const GLAZE_INFO = [
  { name: 'Sea-glass celadon', short: 'Celadon', note: 'Pale jade that pools deep green in every groove and crazes as it cools.', swatch: ['#c9d6c3', '#55836d'] },
  { name: "Hare's-fur tenmoku", short: 'Tenmoku', note: 'Glossy black that breaks to rust on the rim and runs in long drips.', swatch: ['#1c120d', '#93502a'] },
  { name: 'Carbon-trap shino', short: 'Shino', note: 'Thick white satin with orange flashing and freckles of trapped carbon.', swatch: ['#efe7db', '#d2763f'] },
  { name: 'Moonlight jun', short: 'Jun', note: 'Milky blue that turns olive where it thins, with a splash of purple.', swatch: ['#93aacb', '#7a3f66'] },
];

const INK = '#1d1814', PAPER = '#efe7dc', MUTED = '#6b5d52', EMBER = '#b8401d';
const SERIF = '"Fraunces Variable", Georgia, serif', SANS = '"Instrument Sans Variable", system-ui, sans-serif';

export function shapeName(c: Clay): string {
  const max = Math.max(...c.r), rim = c.r[N - 1], mid = c.r[Math.floor(N * 0.4)];
  const w = max * 2;
  if (w > c.H * 1.7) return rim >= max * 0.92 ? 'Bowl' : 'Low jar';
  if (rim < max * 0.62) return c.H > 1.6 ? 'Bottle' : 'Jar';
  if (rim > mid * 1.18 && c.H > 1.2) return 'Vase';
  return c.H > w * 1.3 ? 'Tall cylinder' : 'Cup';
}

export function figNumber(c: Clay, glaze: number, dip: number): string {
  let h = 7;
  for (let i = 0; i < N; i += 4) h = (h * 31 + Math.round(c.r[i] * 100)) % 9973;
  return String(((h * 7 + glaze * 131 + Math.round(dip * 100)) % 9000) + 1000);
}

export async function drawCard(o: { snap: HTMLCanvasElement; clay: Clay; dip: number; glaze: number; name: string; date: Date }) {
  await Promise.all([document.fonts.load(`400 40px ${SERIF}`), document.fonts.load(`500 20px ${SANS}`)]).catch(() => {});
  const W = 1200, H = 1500;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  const c = o.clay, info = GLAZE_INFO[o.glaze];
  const fig = figNumber(c, o.glaze, o.dip);

  // paper with a little grain
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '60,40,30' : '255,255,255'},${Math.random() * 0.05})`;
    g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5);
  }
  g.strokeStyle = INK;
  g.lineWidth = 1.5;
  g.strokeRect(40, 40, W - 80, H - 80);

  const small = (t: string, x: number, y: number, align: CanvasTextAlign = 'left', col = MUTED) => {
    g.font = `600 19px ${SANS}`;
    g.letterSpacing = '3px';
    g.fillStyle = col;
    g.textAlign = align;
    g.fillText(t.toUpperCase(), x, y);
    g.letterSpacing = '0px';
  };
  small('Tidemark Clay Studio', 80, 100, 'left', INK);
  small(`Fig. ${fig}`, W - 80, 100, 'right', INK);
  g.beginPath();
  g.moveTo(80, 124);
  g.lineTo(W - 80, 124);
  g.stroke();

  const title = `${shapeName(c)} in ${info.name.toLowerCase()}`;
  g.fillStyle = INK;
  g.textAlign = 'left';
  let size = 66;
  g.font = `380 ${size}px ${SERIF}`;
  while (g.measureText(title).width > W - 160 && size > 40) g.font = `380 ${(size -= 2)}px ${SERIF}`;
  g.fillText(title, 78, 210);

  // the pot itself, trimmed to its pixels, standing on a soft contact shadow
  const sb = bounds(o.snap);
  const px = 440, pw = 680, top = 250, bottom = 1090;
  const k0 = Math.min(pw / sb.w, (bottom - top) / sb.h);
  const dw = sb.w * k0, dh = sb.h * k0, dx0 = px + (pw - dw) / 2, dy0 = (top + bottom) / 2 - dh / 2 + 20;
  const baseY = dy0 + (Number(o.snap.dataset.base || 1) * o.snap.height - sb.y) * k0;
  g.save();
  g.translate(px + pw / 2, Math.min(bottom, baseY) - 4);
  g.scale(1, 0.12);
  const sh = g.createRadialGradient(0, 0, 10, 0, 0, dw * 0.62);
  sh.addColorStop(0, 'rgba(40,25,15,0.36)');
  sh.addColorStop(1, 'rgba(40,25,15,0)');
  g.fillStyle = sh;
  g.beginPath();
  g.arc(0, 0, dw * 0.62, 0, Math.PI * 2);
  g.fill();
  g.restore();
  g.drawImage(o.snap, sb.x, sb.y, sb.w, sb.h, dx0, dy0, dw, dh);

  // section drawing: half the wall in cross-section, centre line, dimensions
  const box = { x: 90, y: 300, w: 290, h: 720 };
  const maxR = Math.max(...c.r) + WALL;
  const k = Math.min(box.w / maxR, box.h / (c.H + 0.1));
  const ax = box.x + 18, by = Math.min(box.y + box.h, Math.max(box.y + (c.H + 0.1) * k, baseY - 4)); // axis x, base y on the pot's base line
  const X = (r: number) => ax + r * k, Y = (y: number) => by - y * k;
  g.save();
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(X(0), Y(0));
  for (let i = 0; i < N; i++) g.lineTo(X(c.r[i]), Y((c.H * i) / (N - 1)));
  for (let i = N - 1; i >= 0; i--) {
    const y = BASE + ((c.H - BASE) * i) / (N - 1);
    const f = (y / c.H) * (N - 1), j = Math.min(N - 2, Math.floor(f));
    g.lineTo(X(Math.max(0.06, c.r[j] + (c.r[j + 1] - c.r[j]) * (f - j) - WALL)), Y(y));
  }
  g.lineTo(X(0), Y(BASE));
  g.closePath();
  g.fillStyle = 'rgba(29,24,20,0.08)';
  g.fill();
  g.stroke();
  // hatch the section
  g.save();
  g.clip();
  g.lineWidth = 1;
  g.strokeStyle = 'rgba(29,24,20,0.35)';
  for (let d = -box.h; d < box.w + box.h; d += 9) {
    g.beginPath();
    g.moveTo(box.x + d, by + 10);
    g.lineTo(box.x + d + box.h + 20, by - box.h - 10);
    g.stroke();
  }
  g.restore();
  // centre line
  g.setLineDash([14, 6, 3, 6]);
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(X(0), Y(-0.05));
  g.lineTo(X(0), Y(c.H + 0.12));
  g.stroke();
  // tidemark
  g.setLineDash([6, 6]);
  g.strokeStyle = EMBER;
  g.lineWidth = 1.5;
  const ty = Y(o.dip * c.H);
  g.beginPath();
  g.moveTo(X(0), ty);
  g.lineTo(box.x + box.w + 10, ty);
  g.stroke();
  g.setLineDash([]);
  g.restore();
  g.font = `italic 400 22px ${SERIF}`;
  g.fillStyle = EMBER;
  g.textAlign = 'right';
  g.fillText('tidemark', box.x + box.w + 10, ty - 10);
  // height dimension
  g.strokeStyle = INK;
  g.lineWidth = 1;
  const dx = box.x + box.w - 6;
  g.beginPath();
  g.moveTo(dx, Y(0));
  g.lineTo(dx, Y(c.H));
  g.moveTo(dx - 8, Y(0));
  g.lineTo(dx + 8, Y(0));
  g.moveTo(dx - 8, Y(c.H));
  g.lineTo(dx + 8, Y(c.H));
  g.stroke();
  g.font = `500 20px ${SANS}`;
  g.fillStyle = INK;
  g.textAlign = 'right';
  g.fillText(`${(c.H * 10).toFixed(1)} cm`, dx - 12, Y(c.H) + 28);
  g.textAlign = 'left';
  g.fillText(`Ø ${(c.r[N - 1] * 20).toFixed(1)} cm rim`, box.x, Y(c.H + 0.1) - 14);
  small('Section', box.x, by + 46);

  // the data
  const rows: [string, string][] = [
    ['Clay', 'Buff stoneware, 1.7 kg'],
    ['Glaze', `${info.name}, dipped to ${Math.round(o.dip * 100)}%`],
    ['Firing', 'Cone 10 reduction, 1,285 °C'],
    ['Thrown by', o.name.trim() || 'You, in the browser'],
    ['Date', o.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })],
  ];
  let y = 1170;
  g.lineWidth = 1;
  for (const [k2, v] of rows) {
    g.strokeStyle = 'rgba(29,24,20,0.25)';
    g.beginPath();
    g.moveTo(80, y - 34);
    g.lineTo(W - 80, y - 34);
    g.stroke();
    small(k2, 80, y);
    g.font = `400 30px ${SERIF}`;
    g.fillStyle = INK;
    g.textAlign = 'left';
    g.fillText(v, 330, y + 2);
    y += 52;
  }
  g.font = `500 17px ${SANS}`;
  g.fillStyle = MUTED;
  g.fillText('A Yuki Works concept. Tidemark is a fictional studio; this pot was thrown in a browser.', 80, H - 64);
  return { canvas: cv, fig, title };
}

/** Bounding box of the non-transparent pixels. */
function bounds(c: HTMLCanvasElement) {
  const { width: w, height: h } = c;
  const d = c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2)
      if (d[(y * w + x) * 4 + 3] > 8) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 <= x0) return { x: 0, y: 0, w, h };
  return { x: x0, y: y0, w: x1 - x0 + 2, h: y1 - y0 + 2 };
}
