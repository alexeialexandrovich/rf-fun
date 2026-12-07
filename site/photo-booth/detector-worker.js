// PPE detector worker: owns the ONNX Runtime session for the RF-DETR nano PPE
// model (ppe-compliance-m8dqs-z8dcg/2, 384x384, stretch resize), so the
// camera loop on the main thread never waits on the model.
//
// In:  {type: "init", model: ArrayBuffer, manifest}
//      {type: "infer", pixels: ArrayBuffer (RGBA, res x res), seq}
// Out: {type: "ready", ep, warmupMs}
//      {type: "dets", dets: [{cls, score, box: [x1,y1,x2,y2] normalised 0..1}], seq, inferMs}
//      {type: "error", message}

// Same pin as the arcade games (1.22 broke RF-DETR on WebGPU).
import * as ort from "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.29.0/dist/ort.webgpu.min.mjs";

let session = null;
let input = null;
let man = null;

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === "init") await init(msg);
    else if (msg.type === "infer") await infer(msg);
  } catch (err) {
    self.postMessage({ type: "error", message: String(err?.message ?? err), phase: msg.type });
  }
};

async function init({ model, manifest }) {
  man = manifest;
  const res = man.resolution;
  input = new Float32Array(3 * res * res);
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(navigator.hardwareConcurrency || 4, 8) : 1;
  ort.env.logLevel = "error";

  let adapter = null;
  try { adapter = "gpu" in navigator ? await navigator.gpu.requestAdapter() : null; } catch { adapter = null; }
  const plans = adapter ? ["webgpu", "wasm"] : ["wasm"];
  let lastErr = null;
  for (const ep of plans) {
    try {
      session = await ort.InferenceSession.create(model, { executionProviders: [ep], graphOptimizationLevel: "all" });
      const t0 = performance.now();
      await run();
      await run();
      self.postMessage({ type: "ready", ep, warmupMs: Math.round(performance.now() - t0) });
      return;
    } catch (err) {
      lastErr = err;
      session = null;
    }
  }
  throw lastErr ?? new Error("no execution provider worked");
}

function run() {
  const res = man.resolution;
  return session.run({ input: new ort.Tensor("float32", input, [1, 3, res, res]) });
}

async function infer({ pixels, seq }) {
  const res = man.resolution;
  const px = new Uint8ClampedArray(pixels);
  const { mean, std } = man.normalize;
  const plane = res * res;
  for (let i = 0, p = 0; i < plane; i++, p += 4) {
    input[i] = (px[p] / 255 - mean[0]) / std[0];
    input[plane + i] = (px[p + 1] / 255 - mean[1]) / std[1];
    input[2 * plane + i] = (px[p + 2] / 255 - mean[2]) / std[2];
  }
  const t0 = performance.now();
  const out = await run();
  const inferMs = performance.now() - t0;
  self.postMessage({ type: "dets", dets: decode(out.dets.data, out.labels.data, out.labels.dims[2]), seq, inferMs });
}

// RF-DETR: 300 queries, boxes as normalised (cx, cy, w, h), per-class logits
// (sigmoid). Index 0 is the background class, so class i is classes[i - 1].
function decode(boxes, logits, nCls) {
  const dets = [];
  const nq = boxes.length / 4;
  for (let q = 0; q < nq; q++) {
    let best = -Infinity;
    let bi = 0;
    for (let c = man.label_offset; c < nCls; c++) {
      const v = logits[q * nCls + c];
      if (v > best) { best = v; bi = c; }
    }
    const score = 1 / (1 + Math.exp(-best));
    const cls = man.classes[bi - man.label_offset];
    if (score < (man.confidence[cls] ?? man.confidence.default)) continue;
    const cx = boxes[q * 4], cy = boxes[q * 4 + 1], w = boxes[q * 4 + 2], h = boxes[q * 4 + 3];
    dets.push({ cls, score, box: [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2] });
  }
  return dets;
}
