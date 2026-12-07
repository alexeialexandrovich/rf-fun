import { test } from "node:test";
import assert from "node:assert/strict";
import { gearStatus, allOk, handInZone, Hold, missingGear, OK, MISSING, UNKNOWN } from "../site/photo-booth/gear.js";

const P = (cls, box, score = 0.9) => ({ cls, box, score });

test("one geared person passes even next to a bare-headed neighbour", () => {
  const dets = [
    P("person", [0.05, 0.1, 0.4, 0.95]), P("head_nohelmet", [0.15, 0.1, 0.3, 0.25]),
    P("person", [0.55, 0.1, 0.95, 0.95]), P("head_helmet", [0.65, 0.1, 0.8, 0.25]), P("vest", [0.6, 0.35, 0.9, 0.7]),
  ];
  const { status } = gearStatus(dets, ["hardhat", "vest"]);
  assert.deepEqual(status, { hardhat: OK, vest: OK });
  assert.ok(allOk(status, ["hardhat", "vest"]));
});

test("missing vest is MISSING, unseen head is UNKNOWN", () => {
  const { status } = gearStatus([P("person", [0, 0, 1, 1])], ["hardhat", "vest"]);
  assert.deepEqual(status, { hardhat: UNKNOWN, vest: MISSING });
});

test("no people -> empty status", () => {
  assert.deepEqual(gearStatus([P("vest", [0, 0, 1, 1])], ["vest"]).status, {});
});

test("hand in zone uses the box centre", () => {
  const zone = [0.7, 0, 1, 0.4];
  assert.ok(handInZone([P("hand_noglove", [0.75, 0.1, 0.85, 0.2])], zone));
  assert.ok(!handInZone([P("hand_noglove", [0.1, 0.1, 0.2, 0.2])], zone));
  assert.ok(!handInZone([P("head_helmet", [0.75, 0.1, 0.85, 0.2])], zone));
});

test("Hold forgives short dropouts and resets on long ones", () => {
  const h = new Hold(1.0, 0.4);
  assert.equal(h.update(true, 0), 0);
  assert.equal(h.update(false, 0.3), 0.3);
  assert.equal(h.update(true, 1.0), 1);
  h.update(false, 2.0);
  assert.equal(h.update(true, 2.1), 0);
});

test("missingGear: needs 3 recent results, 30% OK, and under 40% bare head", () => {
  const req = ["hardhat", "vest"];
  const h = (t, hardhat, vest) => ({ t, status: { hardhat, vest } });
  assert.deepEqual([...missingGear([h(0, OK, OK), h(0.1, OK, OK)], 0.2, req)], ["hardhat", "vest"]);
  // a flickering hard hat (seen 1 in 3) still passes; the vest is never seen
  const flicker = [h(0, OK, MISSING), h(0.1, UNKNOWN, MISSING), h(0.2, UNKNOWN, MISSING)];
  assert.deepEqual([...missingGear(flicker, 0.3, req)], ["vest"]);
  // a clearly bare head in 2 of 4 fails the hard hat even though it was seen
  const bare = [h(0, OK, OK), h(0.1, MISSING, OK), h(0.2, MISSING, OK), h(0.3, OK, OK)];
  assert.deepEqual([...missingGear(bare, 0.4, req)], ["hardhat"]);
  // results older than the window don't count
  assert.equal(missingGear([h(0, OK, OK), h(0.1, OK, OK), h(0.2, OK, OK)], 5, req).size, 2);
});
