// Gear and gesture checks, ported from the VIS 2026 booth (photobooth.py).
// Pure functions over detections: [{cls, score, box: [x1, y1, x2, y2]}].

export const OK = "OK";
export const MISSING = "MISSING";
export const UNKNOWN = "UNKNOWN";

// item -> [classes that mean "wearing it", classes that mean "not wearing it"]
export const PPE_CLASSES = {
  hardhat: [["head_helmet"], ["head_nohelmet"]],
  vest: [["vest"], []],
  gloves: [["hand_glove"], ["hand_noglove"]],
  mask: [["face_mask"], ["face_nomask"]],
  glasses: [["glasses"], []],
  boots: [["boots"], []],
};
export const LABELS = { hardhat: "Hard hat", vest: "Vest", gloves: "Gloves", mask: "Mask", glasses: "Glasses", boots: "Boots" };
export const HAND_CLASSES = new Set(["hand_glove", "hand_noglove"]);

const area = (b) => Math.max(0, b[2] - b[0]) * Math.max(0, b[3] - b[1]);

/** Share of the item's box that lies inside the person's box. */
export function overlapRatio(item, person) {
  const ix = Math.max(0, Math.min(item[2], person[2]) - Math.max(item[0], person[0]));
  const iy = Math.max(0, Math.min(item[3], person[3]) - Math.max(item[1], person[1]));
  return (ix * iy) / Math.max(1e-9, area(item));
}

/**
 * PPE status of the best-equipped person in frame: {person, status} where
 * status maps each required item to OK / MISSING / UNKNOWN. Each item goes to
 * the one person it sits inside (nearest centre line), so a bare-headed
 * neighbour can't fail someone who is geared up.
 */
export function gearStatus(dets, required) {
  const people = dets.filter((d) => d.cls === "person");
  if (!people.length) return { person: null, status: {} };
  const worn = new Map(people.map((p) => [p, []]));
  for (const d of dets) {
    if (d.cls === "person") continue;
    const owners = people.filter((p) => overlapRatio(d.box, p.box) > 0.5);
    if (!owners.length) continue;
    const cx = (d.box[0] + d.box[2]) / 2;
    const owner = owners.reduce((a, b) =>
      Math.abs((a.box[0] + a.box[2]) / 2 - cx) <= Math.abs((b.box[0] + b.box[2]) / 2 - cx) ? a : b);
    worn.get(owner).push(d.cls);
  }
  let best = null;
  for (const p of people) {
    const have = worn.get(p);
    const status = {};
    for (const item of required) {
      const [pos, neg] = PPE_CLASSES[item];
      if (have.some((c) => neg.includes(c))) status[item] = MISSING;
      else if (have.some((c) => pos.includes(c))) status[item] = OK;
      else status[item] = item === "vest" ? MISSING : UNKNOWN;
    }
    const rank = [Object.values(status).filter((v) => v === OK).length, area(p.box)];
    if (!best || rank[0] > best.rank[0] || (rank[0] === best.rank[0] && rank[1] > best.rank[1])) {
      best = { rank, person: p, status };
    }
  }
  return { person: best.person, status: best.status };
}

export const allOk = (status, required) => required.every((item) => status[item] === OK);

/** Is a hand's centre inside the zone [x1, y1, x2, y2]? */
export function handInZone(dets, zone) {
  return dets.some((d) => {
    if (!HAND_CLASSES.has(d.cls)) return false;
    const cx = (d.box[0] + d.box[2]) / 2;
    const cy = (d.box[1] + d.box[3]) / 2;
    return cx >= zone[0] && cx <= zone[2] && cy >= zone[1] && cy <= zone[3];
  });
}

/**
 * Gear judged over a look-back window, as at the conference: small, distant
 * heads flicker in and out of detection, so each required item must be OK in
 * 30% of recent results, and a clearly bare head in 40% of them fails the
 * hard hat. `history` is [{t, status}], newest last. Returns the missing items.
 */
export function missingGear(history, now, required, windowS = 1.5) {
  const recent = history.filter((h) => now - h.t <= windowS && Object.keys(h.status).length).map((h) => h.status);
  const missing = new Set();
  for (const item of required) {
    const votes = recent.map((st) => st[item] ?? UNKNOWN);
    if (votes.length < 3) {
      missing.add(item);
      continue;
    }
    const share = (v) => votes.filter((x) => x === v).length / votes.length;
    const bare = PPE_CLASSES[item][1].length ? share(MISSING) : 0;
    if (share(OK) < 0.3 || bare >= 0.4) missing.add(item);
  }
  return missing;
}

/**
 * A condition that must hold for `need` seconds, forgiving dropouts shorter
 * than `grace` (a missed detection for a frame or two doesn't reset it).
 */
export class Hold {
  constructor(need, grace) { this.need = need; this.grace = grace; this.reset(); }
  reset() { this.since = null; this.lastSeen = -Infinity; }
  /** Feed one observation at time t (s); returns progress 0..1. */
  update(on, t) {
    if (on) {
      this.lastSeen = t;
      if (this.since == null) this.since = t;
    } else if (t - this.lastSeen > this.grace) {
      this.since = null;
    }
    return this.since == null ? 0 : Math.min(1, (t - this.since) / this.need);
  }
}
