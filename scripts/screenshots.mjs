// Refresh the card screenshots in site/media/ for experiences we don't host.
//
//   node scripts/screenshots.mjs            # every job in scripts/screenshots.json
//   node scripts/screenshots.mjs cows-know  # just one
//
// Drives headless Chrome over the DevTools protocol with the GPU on, so WebGL
// scenes render; a job can click a button by its text (to close a welcome
// popup) before the shot. Writes PNGs to a temp folder, then site/media/<name>.jpg
// at 1280x800 (the cards' 16:10). Needs Google Chrome and macOS `sips`.
//
// jobs: [{name, url, wait (ms), clickText?, after (ms)?}]
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
// fileURLToPath, not .pathname: the project folder has a space ("RF Fun"), which .pathname leaves as %20.
const root = fileURLToPath(new URL("..", import.meta.url));
const only = process.argv.slice(2);
const jobs = JSON.parse(readFileSync(new URL("screenshots.json", import.meta.url), "utf8"))
  .filter((j) => !only.length || only.includes(j.name));
const outDir = mkdtempSync(`${tmpdir()}/rf-fun-shots-`);
const CH = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9333;
const proc = spawn(CH, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${outDir}/cdp-profile`,
  "--hide-scrollbars", "--mute-audio", "--window-size=1280,800", "--enable-gpu", "--ignore-gpu-blocklist",
  "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver;
for (let i = 0; i < 40 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(250); } }
const ws = new WebSocket(ver.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0; const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}, sessionId) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
for (const job of jobs) {
  const { result: { targetId } } = await send("Target.createTarget", { url: "about:blank" });
  const { result: { sessionId } } = await send("Target.attachToTarget", { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s("Page.enable");
  await s("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await s("Page.navigate", { url: job.url });
  await sleep(job.wait ?? 8000);
  if (job.clickText) {
    const r = await s("Runtime.evaluate", { expression: `(() => { const el = [...document.querySelectorAll("button,a,[role=button]")].find(b => b.textContent.trim().toLowerCase().includes(${JSON.stringify(job.clickText.toLowerCase())})); if (el) { el.click(); return true } return false })()`, returnByValue: true });
    console.log(job.name, "click", job.clickText, r.result?.result?.value);
    await sleep(job.after ?? 3000);
  }
  if (job.eval) { const r = await s("Runtime.evaluate", { expression: job.eval, returnByValue: true, awaitPromise: true }); console.log(job.name, "eval", JSON.stringify(r.result?.result?.value)); await sleep(job.after ?? 2000); }
  const shot = await s("Page.captureScreenshot", { format: "png" });
  writeFileSync(`${outDir}/${job.name}.png`, Buffer.from(shot.result.data, "base64"));
  execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "78", `${outDir}/${job.name}.png`, "--out", `${root}site/media/${job.name}.jpg`], { stdio: "ignore" });
  console.log("saved", `site/media/${job.name}.jpg`);
  await send("Target.closeTarget", { targetId });
}
ws.close(); proc.kill();
