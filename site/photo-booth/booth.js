// Safety Photo Booth: the web edition of the VIS 2026 conference booth.
//
// Same screen, flow and outputs as photobooth.py, minus the conference-only
// parts (badge scan, attendee list, email):
//   GEAR -> READY (hand in the corner box) -> COUNTDOWN -> CAPTURE -> RESULT
// Unlike the conference booth, a shoot that has started always finishes, even
// if gear comes off.
// and the same badge-style strip and photo cards (strip.js), with event text
// from themes.js (?event=<id>). Everything runs on the device: frames and
// photos never leave the browser unless the guest emails them (mail.js).
//
// URL options: ?event=<theme id>, ?kiosk (start straight away and return to the
// gear check 30 s after each strip).
// Keys: R restart, F fullscreen, Esc back to the start screen.

import { gearStatus, handInZone, missingGear } from "./gear.js";
import { themeFromUrl } from "./themes.js";
import { savedPassword, savePassword, checkPassword, validEmail, canShare, sendMail } from "./mail.js";
import { composeStrip, composeCard, loadFonts } from "./strip.js";
import { C, header, gearRow, centerText, hotspot, bigNumber, restartButton, resultScreen, fill } from "./screen.js";

// Timings, as photobooth.py.
const HOLD_TO_ARM_S = 1.2;
const HAND_GRACE_S = 0.4;
const GEAR_GRACE_S = 2.5;
const SHOT_GAP_S = 2.6;
const RESULT_SHOW_S = 30; // kiosk: time to save or email the photos (12 at the conference)
const MAIL_IDLE_S = 60; // kiosk: an abandoned email form closes after this
const FLASH_S = 0.18;

const $ = (s) => document.querySelector(s);
const ui = {
  video: $("[data-video]"), canvas: $("[data-canvas]"), perf: $("[data-perf]"),
  intro: $("[data-intro]"), start: $("[data-start]"), progress: $("[data-progress]"),
  progressFill: $("[data-progress-fill]"), progressText: $("[data-progress-text]"), error: $("[data-error]"),
  result: $("[data-result]"), downloads: $("[data-downloads]"), again: $("[data-again]"),
  gate: $("[data-gate]"), gateForm: $("[data-gate-form]"), gatePw: $("[data-gate-pw]"), gateGo: $("[data-gate-go]"), gateNote: $("[data-gate-note]"),
  email: $("[data-email]"), mail: $("[data-mail]"), mailForm: $("[data-mail-form]"), mailTo: $("[data-mail-to]"),
  mailSend: $("[data-mail-send]"), mailCancel: $("[data-mail-cancel]"), mailNote: $("[data-mail-note]"),
};
const g = ui.canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const kiosk = params.has("kiosk");
const theme = themeFromUrl();
let password = theme.locked ? savedPassword() : "";

const S = {
  state: "INTRO", since: 0,
  required: ["hardhat", "vest"],
  countdown: 3,
  dets: [], person: null, status: {},
  history: [], missing: new Set(["hardhat", "vest"]), gearLostSince: null,
  handSince: null, handSeenAt: 0,
  shots: [], nextShotAt: 0, flashUntil: 0,
  strip: null, urls: [], files: [], session: 0, mailTouched: 0,
  restartRect: null,
  worker: null, busy: false, ep: "", frames: 0, fpsT: 0,
  manifest: null,
};
const now = () => performance.now() / 1000;

function goto(next) {
  S.state = next;
  S.since = now();
  ui.result.hidden = next !== "RESULT";
  document.body.classList.toggle("live", next !== "INTRO");
}

function resetSession() {
  S.session++;
  closeMail();
  S.files = []; // the next guest must never see or send these
  S.strip = null;
  S.handSince = null;
  S.gearLostSince = null;
  S.shots = [];
  S.history = [];
  S.missing = new Set(S.required); // nothing is verified until the model has seen it
  S.person = null;
  S.status = {};
  S.flashUntil = 0;
  goto("GEAR");
}

// --------------------------------------------------------------- model

async function loadModel(onProgress) {
  const base = new URL("models/", import.meta.url);
  const res = await fetch(new URL("manifest.json", base), { cache: "no-cache" });
  if (!res.ok) throw new Error(`could not load the model manifest (${res.status})`);
  const man = await res.json();
  const cacheName = `rf-booth-${man.sha256.slice(0, 16)}`;
  let cache = null;
  try {
    cache = await caches.open(cacheName);
    for (const k of await caches.keys()) if (k.startsWith("rf-booth-") && k !== cacheName) await caches.delete(k);
  } catch { cache = null; }

  const out = new Uint8Array(man.bytes);
  let off = 0;
  let cached = true;
  for (const part of man.parts) {
    const url = new URL(part, base).href;
    let r = cache ? await cache.match(url) : null;
    if (!r) {
      cached = false;
      r = await fetch(url);
      if (!r.ok) throw new Error(`model download failed: ${part} (${r.status})`);
      if (cache) { try { await cache.put(url, r.clone()); } catch { /* quota: skip caching */ } }
    }
    const reader = r.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      out.set(value, off);
      off += value.length;
      onProgress(off / man.bytes, cached, man.bytes);
    }
  }
  if (off !== man.bytes) throw new Error("model download incomplete, reload to try again");
  return { buffer: out.buffer, manifest: man };
}

function startWorker(buffer, manifest) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL("./detector-worker.js", import.meta.url), { type: "module" });
    w.onmessage = (e) => {
      const m = e.data;
      if (m.type === "ready") { S.ep = m.ep; resolve(w); }
      else if (m.type === "dets") onDets(m);
      else if (m.type === "error") {
        if (m.phase === "init") reject(new Error(m.message));
        else { console.error("[detector]", m.message); S.busy = false; }
      }
    };
    w.onerror = (e) => reject(new Error(e.message || "detector failed to start"));
    w.postMessage({ type: "init", model: buffer, manifest }, [buffer]);
  });
}

// --------------------------------------------------------------- camera + detections

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use a camera here. Try Chrome, Edge or Safari over https.");
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
  });
  ui.video.srcObject = stream;
  await ui.video.play();
  ui.canvas.width = ui.video.videoWidth;
  ui.canvas.height = ui.video.videoHeight;
}

const inferCanvas = document.createElement("canvas");
const inferCtx = inferCanvas.getContext("2d", { willReadFrequently: true });
const mirror = document.createElement("canvas"); // the current camera frame, mirrored

function sendFrame() {
  if (S.busy || !S.worker) return;
  const res = S.manifest.resolution;
  if (inferCanvas.width !== res) { inferCanvas.width = res; inferCanvas.height = res; }
  // Stretch-resized, as the model was trained; mirrored so boxes match the view.
  inferCtx.drawImage(mirror, 0, 0, res, res);
  const px = inferCtx.getImageData(0, 0, res, res).data.buffer;
  S.busy = true;
  S.worker.postMessage({ type: "infer", pixels: px }, [px]);
}

function onDets(m) {
  S.busy = false;
  S.dets = m.dets;
  const t = now();
  const { person, status } = gearStatus(S.dets, S.required);
  S.person = person;
  S.status = status;
  S.history.push({ t, status });
  while (S.history.length && t - S.history[0].t > 3) S.history.shift();
  S.missing = missingGear(S.history, t, S.required);
  if (S.missing.size === 0) S.gearLostSince = null;
  else if (S.gearLostSince == null) S.gearLostSince = t;

  S.frames++;
  const ms = performance.now();
  if (ms - S.fpsT > 1000) {
    ui.perf.textContent = `${S.ep.toUpperCase()} · ${((S.frames * 1000) / (ms - S.fpsT)).toFixed(0)} fps`;
    S.frames = 0;
    S.fpsT = ms;
  }
}

// --------------------------------------------------------------- the screen, every frame

function frame() {
  requestAnimationFrame(frame);
  if (S.state === "INTRO" || !ui.video.videoWidth) return;
  const t = now();
  const w = ui.canvas.width, h = ui.canvas.height;
  if (mirror.width !== w) { mirror.width = w; mirror.height = h; }
  const mg = mirror.getContext("2d");
  mg.setTransform(-1, 0, 0, 1, w, 0);
  mg.drawImage(ui.video, 0, 0, w, h);
  mg.setTransform(1, 0, 0, 1, 0, 0);

  if (S.state !== "RESULT") {
    g.drawImage(mirror, 0, 0);
    if (S.state === "GEAR" || S.state === "READY") sendFrame(); // once started, gear no longer matters
  }
  const allOk = S.missing.size === 0;
  const gearHolding = allOk || (S.gearLostSince != null && t - S.gearLostSince < GEAR_GRACE_S);
  const zone = [w * 0.74, 66, w * 0.97, 66 + h * 0.30];
  const passed = Object.fromEntries(S.required.map((i) => [i, "OK"]));

  if (S.state === "GEAR") {
    gearRow(g, Object.fromEntries(S.required.map((i) => [i, S.missing.has(i) ? (S.status[i] ?? "MISSING") : "OK"])), S.required, h - 96);
    if (!S.person) centerText(g, "STEP INTO FRAME", h - 34, 0.8);
    else if (allOk) goto("READY");
    else centerText(g, `PUT ON YOUR GEAR: ${[...S.missing].sort().join(", ").toUpperCase()}`, h - 34, 0.8, C.amber);
  } else if (S.state === "READY") {
    if (handInZone(S.dets, [zone[0] / w, zone[1] / h, zone[2] / w, zone[3] / h])) {
      S.handSeenAt = t;
      if (S.handSince == null) S.handSince = t;
    } else if (S.handSince != null && t - S.handSeenAt > HAND_GRACE_S) {
      S.handSince = null;
    }
    const progress = S.handSince != null ? Math.min(1, (t - S.handSince) / HOLD_TO_ARM_S) : 0;
    hotspot(g, zone, S.handSince != null, progress, t);
    gearRow(g, passed, S.required, h - 96);
    centerText(g, S.required.length ? "GEAR CHECK PASSED - HAND IN THE BOX TO START" : "HAND IN THE BOX TO START", h - 34, 0.8, C.green);
    if (S.required.length && !gearHolding) { S.handSince = null; goto("GEAR"); }
    else if (progress >= 1) goto("COUNTDOWN");
  } else if (S.state === "COUNTDOWN") {
    const remaining = S.countdown - (t - S.since);
    if (remaining <= 0) {
      S.shots = [];
      S.nextShotAt = t;
      goto("CAPTURE");
    } else {
      bigNumber(g, String(Math.floor(remaining) + 1));
      gearRow(g, passed, S.required, h - 96);
    }
  }
  if (S.state === "CAPTURE") {
    const n = S.shots.length;
    if (t >= S.nextShotAt) {
      const shot = document.createElement("canvas");
      shot.width = w;
      shot.height = h;
      shot.getContext("2d").drawImage(mirror, 0, 0);
      S.shots.push(shot);
      S.flashUntil = t + FLASH_S;
      S.nextShotAt = t + SHOT_GAP_S;
      if (S.shots.length === 3) finish();
    }
    if (S.state === "CAPTURE") {
      centerText(g, `SHOT ${Math.min(n + 1, 3)} OF 3`, 100, 0.9, C.white);
      const left = Math.max(0, S.nextShotAt - t);
      if (left > 0.15) bigNumber(g, String(Math.ceil(left)), 0.38);
    }
  } else if (S.state === "RESULT" && S.strip) {
    resultScreen(g, S.strip, "YOUR PHOTOS ARE READY");
    if (ui.mail.open) { if (kiosk && !ui.mailSend.disabled && t - S.mailTouched > MAIL_IDLE_S) resetSession(); }
    else if (kiosk && t - S.since > RESULT_SHOW_S) resetSession();
  } else if (S.state === "SAVING") {
    centerText(g, "DEVELOPING...", h / 2, 1.0);
  }

  if (t < S.flashUntil) fill(g, 0, 0, w, h, "255, 255, 255", 0.75);
  S.restartRect = restartButton(g);
  header(g, theme.header, theme.poweredBy);
}

async function finish() {
  goto("SAVING");
  const session = S.session;
  const date = new Date();
  const shots = S.shots.slice(0, 3);
  const strip = await composeStrip(shots, theme, date);
  const cards = await Promise.all(shots.map((s, i) => composeCard(s, i + 1, theme, date)));
  if (S.session !== session) return; // restarted meanwhile
  S.urls.forEach(URL.revokeObjectURL);
  const blob = (c) => new Promise((r) => c.toBlob(r, "image/jpeg", 0.95));
  const files = [[`${theme.filePrefix}-strip.jpg`, "Strip", strip], ...cards.map((c, i) => [`${theme.filePrefix}-photo${i + 1}.jpg`, `Photo ${i + 1}`, c])];
  const made = await Promise.all(files.map(async ([name, label, c]) => [label, new File([await blob(c)], name, { type: "image/jpeg" })]));
  if (S.session !== session) return;
  S.urls = [];
  S.files = made.map(([, f]) => f);
  ui.downloads.replaceChildren(...made.map(([label, f]) => {
    const url = URL.createObjectURL(f);
    S.urls.push(url);
    const a = document.createElement("a");
    a.className = "rf-btn";
    a.href = url;
    a.download = f.name;
    a.textContent = label;
    return a;
  }));
  ui.email.hidden = !password && !canShare(S.files);
  S.strip = strip;
  goto("RESULT");
}

// --------------------------------------------------------------- email

async function email() {
  if (password) {
    ui.mailForm.hidden = false;
    S.mailTouched = now();
    ui.mail.showModal();
    ui.mailTo.focus();
    return;
  }
  // The share sheet: the guest picks Mail and the photos are already attached.
  await navigator.share({ files: S.files, title: "Roboflow photo booth" }).catch((err) => {
    if (err.name !== "AbortError") console.warn("share:", err);
  });
}

function closeMail() {
  if (ui.mail.open) ui.mail.close();
  ui.mailForm.reset();
  ui.mailNote.textContent = "";
  ui.mailSend.disabled = false;
  ui.mailSend.textContent = "Send";
  S.since = now(); // kiosk: a fresh look at the result screen
}

async function submitMail(e) {
  e.preventDefault();
  const to = ui.mailTo.value.trim();
  if (!validEmail(to)) {
    ui.mailNote.textContent = "That email address doesn't look right.";
    return ui.mailTo.focus();
  }
  const session = S.session;
  ui.mailSend.disabled = true;
  ui.mailSend.textContent = "Sending…";
  ui.mailNote.textContent = "";
  let error = "";
  try {
    await sendMail({ password, to, event: theme.name, files: S.files });
  } catch (err) {
    console.error("mail:", err);
    error = err instanceof TypeError || err.name === "TimeoutError"
      ? "Couldn't reach the mail server. Try again, or download your photos." : err.message;
  }
  if (S.session !== session || !ui.mail.open) return; // moved on meanwhile
  ui.mailSend.disabled = false;
  ui.mailSend.textContent = "Send";
  S.mailTouched = now();
  if (error) { ui.mailNote.textContent = error; return; }
  ui.mailForm.hidden = true;
  ui.mailNote.textContent = "Sent! Check your inbox (and spam).";
  setTimeout(() => { if (S.session === session) closeMail(); }, 4000);
}

ui.email.addEventListener("click", email);
ui.mailForm.addEventListener("submit", submitMail);
ui.mailCancel.addEventListener("click", closeMail);
ui.mail.addEventListener("close", closeMail); // Esc
ui.mailTo.addEventListener("input", () => { S.mailTouched = now(); });

// --------------------------------------------------------------- start / controls

async function start() {
  S.required = (document.querySelector('input[name="gear"]:checked')?.value ?? "hardhat,vest").split(",").filter(Boolean);
  S.countdown = Number(document.querySelector('input[name="countdown"]:checked')?.value) || 3;
  ui.start.disabled = true;
  ui.error.hidden = true;
  ui.progress.hidden = false;
  try {
    const [model] = await Promise.all([
      S.worker ? null : loadModel((f, cached, bytes) => {
        ui.progressFill.style.width = `${(f * 100).toFixed(1)}%`;
        ui.progressText.textContent = cached
          ? "Loading the model from cache…"
          : `Downloading the model, ${Math.round((f * bytes) / 1e6)} of ${Math.round(bytes / 1e6)} MB (once only)`;
      }),
      ui.video.srcObject ? null : startCamera(),
      loadFonts(),
    ]);
    if (model) {
      ui.progressText.textContent = "Warming up the model on your device…";
      S.manifest = model.manifest;
      S.worker = await startWorker(model.buffer, model.manifest);
    }
    ui.intro.hidden = true;
    S.fpsT = performance.now();
    resetSession();
  } catch (err) {
    console.error(err);
    const denied = err && (err.name === "NotAllowedError" || err.name === "SecurityError");
    ui.error.textContent = denied
      ? "Camera access was blocked. Allow the camera for this site in your browser settings, then try again."
      : err.name === "NotFoundError" ? "No camera found. Plug one in and try again." : `Something went wrong: ${err.message || err}`;
    ui.error.hidden = false;
  } finally {
    ui.start.disabled = false;
    ui.progress.hidden = true;
  }
}

function toIntro() {
  goto("INTRO");
  ui.intro.hidden = false;
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

ui.start.addEventListener("click", start);
ui.again.addEventListener("click", resetSession);
ui.canvas.addEventListener("click", (e) => {
  const r = ui.canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) * ui.canvas.width) / r.width;
  const y = ((e.clientY - r.top) * ui.canvas.height) / r.height;
  const b = S.restartRect;
  if (b && S.state !== "INTRO" && x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) resetSession();
});
document.addEventListener("keydown", (e) => {
  if (ui.mail.open || e.target.closest?.("input, button, a")) return;
  const k = e.key.toLowerCase();
  if (k === "r" && S.state !== "INTRO") resetSession();
  else if (k === "f") toggleFullscreen();
  else if (e.key === "Escape" && S.state !== "INTRO") toIntro();
});

document.title = theme.id === "roboflow" ? document.title : `${theme.name} Photo Booth`;
requestAnimationFrame(frame);

// --------------------------------------------------------------- password

function openBooth() {
  ui.gate.hidden = true;
  ui.intro.hidden = false;
  if (kiosk) start();
}

ui.gateForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = ui.gatePw.value.trim();
  if (!pw) return;
  ui.gateGo.disabled = true;
  ui.gateNote.hidden = true;
  try {
    await checkPassword(pw);
    password = pw;
    savePassword(pw);
    openBooth();
  } catch (err) {
    ui.gateNote.textContent = err instanceof TypeError || err.name === "TimeoutError"
      ? "Couldn't check the password. Is this device online?" : err.message;
    ui.gateNote.hidden = false;
    ui.gatePw.select();
  } finally {
    ui.gateGo.disabled = false;
  }
});

if (theme.locked && !password) {
  ui.gate.hidden = false;
  ui.gatePw.focus();
} else {
  openBooth();
}
