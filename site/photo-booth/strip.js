// The printed outputs, ported 1:1 from the conference booth's branding.py:
//   composeStrip -> 2 x 6 in print strip, 1200 x 3600 px
//   composeCard  -> one photo as a 4 x 5 in share card, 1200 x 1500 px
// Badge language: white card, giant accent letters set vertically and bleeding
// off the edge, a black tab label over a thin black frame, mono caps labels,
// a stacked title "by roboflow", and the circle mark. Words come from the theme.
//
// Fonts: the conference Mac used Avenir Next, Helvetica Neue and Menlo. Macs
// still render exactly that; other systems fall back to look-alikes.

export const FONTS = {
  avenir: '"Avenir Next", "Nunito Sans", sans-serif', // weight 800 (Heavy)
  helv: '"Helvetica Neue", "Inter", Arial, sans-serif',
  menlo: 'Menlo, "Geist Mono", ui-monospace, monospace',
};
const PAPER = "#ffffff";
const INK = "#121212";

/** Make sure the canvas fonts are ready before drawing. */
export async function loadFonts() {
  const specs = [`800 100px ${FONTS.avenir}`, `500 100px ${FONTS.helv}`, `400 100px ${FONTS.helv}`, `400 40px ${FONTS.menlo}`];
  await Promise.all(specs.map((s) => document.fonts.load(s).catch(() => {})));
}

const logos = {};
async function logo(file = "roboflow-logo-black.svg") {
  if (!logos[file]) {
    logos[file] = new Image();
    logos[file].src = new URL(`../assets/${file}`, import.meta.url).href;
    await logos[file].decode().catch(() => {});
  }
  return logos[file];
}
const LOGO_ASPECT = 22 / 120;

function canvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Text with extra letter spacing; x is the left, centre or right edge. Returns the width. */
function tracked(g, text, x, y, fill, tracking = 0, align = "left") {
  const widths = [...text].map((ch) => g.measureText(ch).width);
  const total = widths.reduce((a, b) => a + b, 0) + tracking * (text.length - 1);
  x = align === "center" ? x - total / 2 : align === "right" ? x - total : x;
  g.fillStyle = fill;
  g.textBaseline = "top";
  g.textAlign = "left";
  [...text].forEach((ch, i) => {
    g.fillText(ch, x, y);
    x += widths[i] + tracking;
  });
  return total;
}

/** A photo centre-cropped to w:h with rounded corners, drawn at (x, y). */
function photo(g, src, x, y, w, h, radius) {
  const sw = src.width, sh = src.height;
  let cx = 0, cy = 0, cw = sw, ch = sh;
  if (sw / sh > w / h) { cw = Math.round(sh * w / h); cx = (sw - cw) / 2; }
  else { ch = Math.round(sw * h / w); cy = (sh - ch) / 2; }
  g.save();
  g.beginPath();
  g.roundRect(x, y, w, h, radius);
  g.clip();
  g.imageSmoothingQuality = "high";
  g.drawImage(src, cx, cy, cw, ch, x, y, w, h);
  g.restore();
}

/** The VIS circle mark, centre (cx, cy), radius r. */
function mark(g, cx, cy, r) {
  g.save();
  g.fillStyle = INK;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  // Two interlocking swirls (PIL arcs: box, start and end degrees, width).
  const wid = r * 0.26;
  g.strokeStyle = PAPER;
  g.lineWidth = wid;
  const arc = (x0, y0, x1, y1, a0, a1) => {
    const rx = (x1 - x0) / 2 - wid / 2, ry = (y1 - y0) / 2 - wid / 2;
    g.beginPath();
    g.ellipse(cx - r + (x0 + x1) / 2, cy - r + (y0 + y1) / 2, rx, ry, 0, (a0 * Math.PI) / 180, (a1 * Math.PI) / 180);
    g.stroke();
  };
  arc(r - r * 0.62, r - r * 0.66, r + r * 0.30, r + r * 0.28, 150, 400);
  arc(r - r * 0.30, r - r * 0.28, r + r * 0.62, r + r * 0.66, 330, 220 + 360);
  g.restore();
}

/** The theme's accent letters set vertically (reading bottom to top), as a canvas. */
function letters(text, capH, color) {
  const probe = canvas(1, 1).getContext("2d");
  probe.font = `800 ${Math.round(capH / 0.70)}px ${FONTS.avenir}`;
  const m = probe.measureText(text);
  const tw = Math.ceil(m.actualBoundingBoxLeft + m.actualBoundingBoxRight);
  const th = Math.ceil(m.actualBoundingBoxAscent + m.actualBoundingBoxDescent);
  const c = canvas(th, tw);
  const g = c.getContext("2d");
  g.translate(0, tw);
  g.rotate(-Math.PI / 2);
  g.font = probe.font;
  g.fillStyle = color;
  g.textBaseline = "alphabetic";
  g.fillText(text, m.actualBoundingBoxLeft, m.actualBoundingBoxAscent);
  return c;
}

/** Black label tab on the top-left corner of a thin black frame; returns the frame's top. */
function tabAndFrame(g, x, y, x2, y2, label, size, line = 4, color = INK) {
  g.font = `400 ${size}px ${FONTS.menlo}`;
  const padX = 22, tabH = Math.round(size * 1.9), track = size * 0.12;
  const w = g.measureText(label).width + track * (label.length - 1) + 2 * padX;
  g.fillStyle = color;
  g.fillRect(x, y, w, tabH);
  tracked(g, label, x + padX, y + (tabH - size) / 2 - track, PAPER, track);
  const top = y + tabH;
  g.fillStyle = color;
  g.fillRect(x, top, x2 - x, line);
  g.fillRect(x, y2 - line, x2 - x, line);
  g.fillRect(x, top, line, y2 - top);
  g.fillRect(x2 - line, top, line, y2 - top);
  return top;
}

/** The stacked title plus "by roboflow", left-aligned; returns the bottom y. */
async function titleStack(g, theme, x, y, size) {
  g.font = `500 ${size}px ${FONTS.helv}`;
  g.fillStyle = INK;
  g.textBaseline = "top";
  g.textAlign = "left";
  theme.title.forEach((word, i) => g.fillText(word, x, y + i * size * 1.06));
  const n = theme.title.length;
  if (!theme.byRoboflow) return y + n * size * 1.06;
  const byY = y + n * size * 1.06 + size * 0.22;
  g.font = `400 ${Math.round(size * 0.62)}px ${FONTS.helv}`;
  g.fillText("by", x, byY);
  const lw = Math.round(size * 3.3);
  const lx = x + g.measureText("by ").width;
  g.drawImage(await logo(), Math.round(lx), Math.round(byY + size * 0.10), lw, lw * LOGO_ASPECT);
  return byY + size * 0.62 * 1.2;
}

const stamp = (d) => `${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}.${d.getFullYear()}`;

// ---------------------------------------------------------------- cobrand layout

/** Day before a spelled-out month, so it can't be misread outside the US. */
const longDate = (d) => `${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" }).slice(0, 3)} ${d.getFullYear()}`.toUpperCase();

const rgb = (c) => c.match(/\d+/g).slice(0, 3).map(Number);
const mix = (a, b, t) => `rgb(${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t)).join(",")})`;

/** Largest size up to `size` at which `text` fits in maxW; leaves g.font set. */
function fit(g, weight, family, text, maxW, size) {
  g.font = `${weight} ${size}px ${family}`;
  const w = g.measureText(text).width;
  if (w > maxW) g.font = `${weight} ${Math.floor((size * maxW) / w)}px ${family}`;
}

/** The "roboflow x partner" lockup within maxW x maxH, top-left (or centred on) x. Returns its height. */
async function lockup(g, theme, x, y, maxW, maxH, centred) {
  const art = await logo("roboflow-logo.svg");
  // laid out with the wordmark 1 unit tall, then scaled
  const lw = 1 / LOGO_ASPECT, gap = 0.42, arm = theme.partner ? 0.34 : 0, em = 1.30;
  g.font = `700 100px ${FONTS.avenir}`;
  const pw = theme.partner ? (g.measureText(theme.partner).width / 100) * em : 0;
  const total = lw + (theme.partner ? gap + arm + gap + pw : 0);
  const k = Math.min(maxW / total, maxH / 1.12);
  if (centred) x -= (total * k) / 2;
  g.drawImage(art, x, y, lw * k, k);
  if (theme.partner) {
    const cx = x + (lw + gap) * k, cy = y + (1 - arm - 0.14) * k, a = arm * k;
    g.strokeStyle = INK;
    g.lineWidth = a * 0.15;
    g.beginPath();
    g.moveTo(cx, cy); g.lineTo(cx + a, cy + a);
    g.moveTo(cx, cy + a); g.lineTo(cx + a, cy);
    g.stroke();
    g.font = `700 ${em * k}px ${FONTS.avenir}`;
    g.fillStyle = INK;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillText(theme.partner, x + (lw + gap + arm + gap) * k, y + 0.98 * k);
  }
  return k;
}

// Opera House shells, back to front: [pedestal x, apex, foot x], 0-1, y = 1 on the podium.
const SHELLS = [
  [0.335, [0.275, 0.00], 0.625], [0.590, [0.700, 0.38], 0.455], [0.190, [0.130, 0.27], 0.455],
  [0.075, [0.020, 0.55], 0.270], [0.810, [0.765, 0.40], 0.975], [0.725, [0.680, 0.66], 0.865],
];
const curve = (p0, p1, p2, n) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n;
  return p0.map((a, k) => (1 - t) ** 2 * a + 2 * t * (1 - t) * p1[k] + t * t * p2[k]);
});

/** The Sydney Opera House as a keypoint graph: each shell's ribs fan out from one keypoint. */
function sydney(g, x, y, w, h, color, accent) {
  const pad = 0.045, podium = 0.90;
  const at = ([px, py]) => [x + w * (pad + px * (1 - 2 * pad)), y + h * (pad + py * (podium - pad))];
  const path = (pts) => { g.beginPath(); pts.forEach((p, i) => g[i ? "lineTo" : "moveTo"](...at(p))); };
  const unit = Math.min(w, h * 2) / 900, line = Math.max(2, 4 * unit), node = Math.max(3, 8 * unit);
  g.lineJoin = "round";
  for (const [ped, a, foot] of SHELLS) {
    const p = [ped, 1], f = [foot, 1];
    const ridge = curve(a, [a[0] + (f[0] - a[0]) * 0.80, a[1] + 0.04], f, 24);
    const mouth = curve(p, [p[0] + (f[0] - p[0]) * 0.10, 0.55 + a[1] * 0.45], a, 12);
    path([...mouth, ...ridge]);
    g.fillStyle = mix(color, accent, 0.20);
    g.fill();
    const ribs = [4, 8, 12, 16, 20].map((i) => ridge[i]);
    g.strokeStyle = mix(color, accent, 0.62);
    g.lineWidth = Math.max(2, line * 0.6);
    for (const q of ribs) { path([p, q]); g.stroke(); }
    path([...mouth, ...ridge, p]);
    g.strokeStyle = accent;
    g.lineWidth = line;
    g.stroke();
    g.fillStyle = PAPER;
    for (const q of [a, ...ribs]) { g.beginPath(); g.arc(...at(q), node, 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = accent;
  g.fillRect(x + w * 0.01, y + h * podium, w * 0.98, line * 1.2);
}

/** Text with its letters' top edge at y; returns the letters' height. */
function headline(g, text, x, y) {
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const m = g.measureText(text);
  g.fillText(text, x, y + m.actualBoundingBoxAscent);
  return m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
}

async function cobrandStrip(shots, theme, date) {
  const W = 1200, H = 3600, M = 70;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);

  const lh = await lockup(g, theme, W / 2, 84, W - 2 * M, 130, true);
  let y = 84 + lh + 48;
  g.font = `400 44px ${FONTS.menlo}`;
  if (theme.place) {
    tracked(g, theme.place, M, y, INK, 5);
    tracked(g, longDate(date), W - M, y, INK, 5, "right");
  } else {
    tracked(g, longDate(date), W / 2, y, INK, 5, "center");
  }

  const frameBot = 2500, inset = 32;
  const top = tabAndFrame(g, M, y + 96, W - M, frameBot, theme.boothLabel, 40, 6, theme.color);
  const pw = W - 2 * M - 2 * inset;
  const ph = Math.min(Math.floor((pw * 2) / 3), Math.floor((frameBot - top - 6 - 4 * 28) / 3));
  const gap = Math.floor((frameBot - top - 6 - 3 * ph) / 4);
  shots.slice(0, 3).forEach((s, i) => photo(g, s, M + inset, top + 6 + gap + i * (ph + gap), pw, ph, 18));

  const foot = 2580, head = theme.headline || theme.partner || theme.name;
  g.fillStyle = theme.color;
  g.fillRect(0, foot, W, H - foot);
  fit(g, 800, FONTS.avenir, head, W - 2 * M, 290);
  g.fillStyle = PAPER;
  y = foot + 78 + headline(g, head, (W - g.measureText(head).width) / 2, foot + 78) + 52;
  if (theme.dates) {
    fit(g, 500, FONTS.helv, theme.dates, W - 2 * M, 52);
    tracked(g, theme.dates, W / 2, y, theme.accent, 0, "center");
    y += 92;
  }
  if (theme.motif === "sydney") sydney(g, 40, y, W - 80, H - 140 - y, theme.color, theme.accent);
  g.font = `400 42px ${FONTS.menlo}`;
  tracked(g, theme.site, W / 2, H - 110, PAPER, 6, "center");
  return c;
}

async function cobrandCard(shot, index, theme, date) {
  const W = 1200, H = 1500, M = 64;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);

  const lh = await lockup(g, theme, M, 60, 640, 84, false);
  g.font = `400 34px ${FONTS.menlo}`;
  tracked(g, longDate(date), W - M, 60 + lh / 2 - 17, INK, 4, "right");

  const frameBot = 1000;
  const top = tabAndFrame(g, M, 180, W - M, frameBot, `${theme.boothLabel}  ${index}/3`, 32, 5, theme.color);
  const pw = W - 2 * M - 48, ph = Math.min(Math.floor((pw * 2) / 3), frameBot - top - 48);
  photo(g, shot, M + 24, top + Math.floor((frameBot - top - ph) / 2), pw, ph, 14);

  const foot = 1060, head = theme.headline || theme.partner || theme.name;
  g.fillStyle = theme.color;
  g.fillRect(0, foot, W, H - foot);
  if (theme.motif === "sydney") sydney(g, W - 640 - 24, foot + 60, 640, 330, theme.color, theme.accent);
  fit(g, 800, FONTS.avenir, head, 460, 130);
  g.fillStyle = PAPER;
  let y = foot + 78 + headline(g, head, M, foot + 78) + 34;
  for (const part of (theme.dates || "").split("|").map((p) => p.trim()).filter(Boolean)) {
    fit(g, 500, FONTS.helv, part, 460, 36);
    tracked(g, part, M, y, theme.accent);
    y += 48;
  }
  g.font = `400 34px ${FONTS.menlo}`;
  tracked(g, theme.site, M, H - 88, PAPER, 4);
  return c;
}

// ---------------------------------------------------------------- outputs

/** 2 x 6 in print strip from three photos (canvases). */
export async function composeStrip(shots, theme, date = new Date()) {
  await loadFonts();
  if (theme.layout === "cobrand") return cobrandStrip(shots, theme, date);
  const W = 1200, H = 3600, M = 70;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);

  const big = letters(theme.letters, 760, theme.accent);
  g.drawImage(big, W - Math.round(big.width * 0.70), H - Math.round(big.height * 0.82));

  const lw = 400, lh = lw * LOGO_ASPECT;
  g.drawImage(await logo(), M, 90, lw, lh);
  g.font = `400 46px ${FONTS.menlo}`;
  tracked(g, stamp(date), M, 90 + lh + 34, INK, 5);
  if (theme.place) tracked(g, theme.place, W - M, 90 + (lh - 46) / 2, INK, 5, "right");

  const frameBot = 2480;
  const top = tabAndFrame(g, M, 300, W - M, frameBot, theme.boothLabel, 40);
  const pw = W - 2 * M - 64, ph = Math.floor(pw * 2 / 3);
  const gap = Math.floor((frameBot - top - 3 * ph) / 4);
  shots.slice(0, 3).forEach((s, i) => photo(g, s, M + 32, top + gap + i * (ph + gap), pw, ph, 18));

  const bottom = await titleStack(g, theme, M, 2660, 120);
  if (theme.mark === "vis") mark(g, W - M - 170, Math.round((2660 + bottom) / 2), 170);
  g.font = `400 38px ${FONTS.menlo}`;
  tracked(g, theme.site, M, H - 120, INK, 4);
  return c;
}

/** One photo as a 4 x 5 in share card. */
export async function composeCard(shot, index, theme, date = new Date()) {
  await loadFonts();
  if (theme.layout === "cobrand") return cobrandCard(shot, index, theme, date);
  const W = 1200, H = 1500, M = 64;
  const c = canvas(W, H);
  const g = c.getContext("2d");
  g.fillStyle = PAPER;
  g.fillRect(0, 0, W, H);

  const big = letters(theme.letters, 700, theme.accent);
  g.drawImage(big, W - Math.round(big.width * 0.66), Math.floor((H - big.height) / 2) + 40);

  const lw = 300, lh = lw * LOGO_ASPECT;
  g.drawImage(await logo(), M, 62, lw, lh);
  g.font = `400 34px ${FONTS.menlo}`;
  if (theme.place) tracked(g, theme.place, W - M, 62 + (lh - 34) / 2, INK, 4, "right");

  const frameBot = 1000;
  const top = tabAndFrame(g, M, 170, W - M, frameBot, `${theme.boothLabel}  ${index}/3`, 32);
  const pw = W - 2 * M - 48, ph = Math.min(Math.floor(pw * 2 / 3), frameBot - top - 48);
  photo(g, shot, M + 24, top + Math.floor((frameBot - top - ph) / 2), pw, ph, 14);

  await titleStack(g, theme, M, 1050, 74);
  if (theme.mark === "vis") mark(g, W - M - 2 * 108 - 20 + 108, 1100 + 108, 108);
  g.font = `400 34px ${FONTS.menlo}`;
  tracked(g, theme.site, M, H - 82, INK, 4);
  tracked(g, stamp(date), W - M, H - 82, INK, 4, "right");
  return c;
}
