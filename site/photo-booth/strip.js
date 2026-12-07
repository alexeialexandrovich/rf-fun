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

let logoImg = null;
async function logo() {
  if (!logoImg) {
    logoImg = new Image();
    logoImg.src = new URL("../assets/roboflow-logo-black.svg", import.meta.url).href;
    await logoImg.decode().catch(() => {});
  }
  return logoImg;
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
function tabAndFrame(g, x, y, x2, y2, label, size, line = 4) {
  g.font = `400 ${size}px ${FONTS.menlo}`;
  const padX = 22, tabH = Math.round(size * 1.9), track = size * 0.12;
  const w = g.measureText(label).width + track * (label.length - 1) + 2 * padX;
  g.fillStyle = INK;
  g.fillRect(x, y, w, tabH);
  tracked(g, label, x + padX, y + (tabH - size) / 2 - track, PAPER, track);
  const top = y + tabH;
  g.fillStyle = INK;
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

/** 2 x 6 in print strip from three photos (canvases). */
export async function composeStrip(shots, theme, date = new Date()) {
  await loadFonts();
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
