// The live booth screen, ported from the conference booth's OpenCV drawing
// (photobooth.py: draw_header, draw_gear_row, draw_center_text, draw_hotspot,
// draw_big_number, draw_restart_button). Same colours, positions and sizes on
// a 1280 x 720 frame. OpenCV's Hershey font has no web version, so text uses
// Helvetica Neue (or a look-alike) at the same size.

import { FONTS } from "./strip.js";

export const C = {
  purple: "rgb(131, 21, 249)", // RF_PURPLE
  green: "rgb(90, 200, 110)",
  red: "rgb(235, 70, 70)",
  amber: "rgb(250, 170, 50)",
  white: "rgb(245, 245, 245)",
  dim: "rgb(190, 190, 190)",
  grey: "rgb(110, 110, 110)",
  panel: "22, 26, 30",
  powered: "rgb(255, 150, 200)",
  lav: "rgb(196, 169, 244)",
  resultBg: "rgb(20, 12, 24)",
};

// OpenCV font scale -> px. TITLE ~ FONT_HERSHEY_DUPLEX, BODY ~ FONT_HERSHEY_SIMPLEX.
const px = (scale) => Math.round(scale * 30);
const TITLE = (scale) => `600 ${px(scale)}px ${FONTS.helv}`;
const BODY = (scale) => `400 ${px(scale)}px ${FONTS.helv}`;

export function fill(g, x1, y1, x2, y2, rgb, alpha) {
  g.fillStyle = `rgba(${rgb}, ${alpha})`;
  g.fillRect(x1, y1, x2 - x1, y2 - y1);
}

function text(g, s, x, y, font, color) {
  g.font = font;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.fillStyle = color;
  g.fillText(s, x, y);
}

const textW = (g, s, font) => ((g.font = font), g.measureText(s).width);

/** Centred text with a black outline (cv2 thickness 5 under 2). */
export function centerText(g, s, y, scale = 1.1, color = C.white, title = true) {
  const font = title ? TITLE(scale) : BODY(scale);
  const x = (g.canvas.width - textW(g, s, font)) / 2;
  g.font = font;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.lineJoin = "round";
  g.lineWidth = 4;
  g.strokeStyle = "#000";
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}

export function header(g, title, powered) {
  const w = g.canvas.width;
  fill(g, 0, 0, w, 52, C.panel, 0.85);
  g.fillStyle = "rgba(131, 21, 249, 0.9)";
  g.fillRect(0, 52, w, 3);
  text(g, title, 18, 33, TITLE(0.75), C.white);
  text(g, powered, 24 + textW(g, title, TITLE(0.75)) + 10, 32, BODY(0.45), C.powered);
}

export function gearRow(g, status, required, y) {
  const chips = required.map((item) => [item.toUpperCase(), { OK: C.green, MISSING: C.red }[status[item]] ?? C.grey]);
  const f = BODY(0.55);
  const total = chips.reduce((a, [t]) => a + textW(g, t, f) + 34, 0) + 10 * (chips.length - 1);
  let x = (g.canvas.width - total) / 2;
  for (const [t, color] of chips) {
    const w = textW(g, t, f) + 34;
    fill(g, x, y, x + w, y + 30, C.panel, 0.75);
    g.fillStyle = color;
    g.beginPath();
    g.arc(x + 14, y + 15, 5, 0, Math.PI * 2);
    g.fill();
    text(g, t, x + 26, y + 21, f, C.white);
    x += w + 10;
  }
}

export function hotspot(g, zone, active, progress, t) {
  const [x1, y1, x2, y2] = zone.map(Math.round);
  const color = active ? C.green : C.purple;
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.setLineDash([14, 10]);
  g.strokeRect(x1, y1, x2 - x1, y2 - y1);
  g.restore();
  fill(g, x1, y1, x2, y2, active ? "90, 200, 110" : "131, 21, 249", active ? 0.12 : 0.10 + 0.06 * Math.sin(t * 4));
  const label = "HOLD HAND HERE";
  text(g, label, x1 + (x2 - x1 - textW(g, label, BODY(0.5))) / 2, y1 + 24, BODY(0.5), C.white);
  if (progress > 0) {
    const r = Math.min(x2 - x1, y2 - y1) / 2 - 14;
    g.beginPath();
    g.arc((x1 + x2) / 2, (y1 + y2) / 2, r, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
    g.strokeStyle = C.green;
    g.lineWidth = 4;
    g.stroke();
  }
}

/** Big countdown number, top-right under the header: lavender Avenir Next Heavy, dark outline. */
export function bigNumber(g, s, heightFrac = 0.5) {
  const { width: w, height: h } = g.canvas;
  const size = Math.round((h * heightFrac) / 0.72);
  const stroke = Math.max(4, Math.floor(size / 22));
  g.font = `800 ${size}px ${FONTS.avenir}`;
  const m = g.measureText(s);
  const tw = m.actualBoundingBoxLeft + m.actualBoundingBoxRight + 2 * stroke;
  const margin = Math.floor(h / 30);
  const x = Math.max(0, w - tw - margin) + stroke + m.actualBoundingBoxLeft;
  const y = 56 + margin + stroke + m.actualBoundingBoxAscent;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  g.lineJoin = "round";
  g.lineWidth = stroke * 2;
  g.strokeStyle = "rgba(20, 18, 17, 0.92)";
  g.strokeText(s, x, y);
  g.fillStyle = C.lav;
  g.fillText(s, x, y);
}

/** Staff RESTART button, bottom-left; returns its rect. */
export function restartButton(g) {
  const h = g.canvas.height;
  const label = "RESTART";
  const x1 = 16, y2 = h - 16;
  const x2 = x1 + textW(g, label, TITLE(0.6)) + 36, y1 = y2 - 40;
  fill(g, x1, y1, x2, y2, C.panel, 0.85);
  g.strokeStyle = C.purple;
  g.lineWidth = 2;
  g.strokeRect(x1, y1, x2 - x1, y2 - y1);
  text(g, label, x1 + 18, y2 - 13, TITLE(0.6), C.white);
  return [x1, y1, x2, y2];
}

/** The finished strip on the dark result screen, as at the conference. */
export function resultScreen(g, strip, note) {
  const { width: w, height: h } = g.canvas;
  g.fillStyle = C.resultBg;
  g.fillRect(0, 0, w, h);
  const sh = Math.floor(h * 0.88), sw = Math.floor((strip.width * sh) / strip.height);
  g.drawImage(strip, (w - sw) / 2, (h - sh) / 2, sw, sh);
  centerText(g, note, h - 18, 0.7, C.green);
}
