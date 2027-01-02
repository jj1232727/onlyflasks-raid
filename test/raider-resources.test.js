import test from "node:test";
import assert from "node:assert/strict";
import { crestCap, crestsEarned, vaultRow } from "../src/raider-resources.js";

const crests = [{ currency_id: 3446, weekly_increase: 100, first_period: 1077 }];

test("a lifted cap is null, even though the weekly numbers are still there", () => {
  assert.equal(crestCap({ crests_uncapped: true, crests }, 3446, 1096), null);
});

test("a cap in force grows by the weekly amount, counting the first week", () => {
  assert.equal(crestCap({ crests_uncapped: false, crests }, 3446, 1077), 100);
  assert.equal(crestCap({ crests }, 3446, 1096), 2000);
});

test("missing metadata is unknown, not uncapped", () => {
  assert.equal(crestCap(undefined, 3446, 1096), undefined);
  assert.equal(crestCap({ crests }, 3445, 1096), undefined);
  assert.equal(crestCap({ crests }, 3446, undefined), undefined);
});

test("crests from sources that ignore the cap do not count toward it", () => {
  const audit = { earned: { Myth: 520, Hero: 300 }, uncapped: { Myth: { "/quest=1": 20, "/achievement=2": 30 } } };
  assert.deepEqual(crestsEarned(audit, "Myth"), { earned: 520, counted: 470 });
  assert.deepEqual(crestsEarned(audit, "Hero"), { earned: 300, counted: 300 });
});

test("earned nothing is zero, and no data is unknown", () => {
  assert.deepEqual(crestsEarned({ earned: { Myth: 0 } }, "Myth"), { earned: 0, counted: 0 });
  assert.equal(crestsEarned(undefined, "Myth"), null);
  assert.equal(crestsEarned({ earned: {} }, "Myth"), null);
});

const dungeonRewards = { "-1": { ilvl: null }, 2: { ilvl: 305 }, 9: { ilvl: 311 }, 10: { ilvl: 318 } };

test("an unlocked vault slot below the row's best is low; locked slots are not listed", () => {
  assert.deepEqual(vaultRow({ option_1: 318, option_2: 311, option_3: null }, dungeonRewards), {
    best: 318, slots: [{ level: 318, low: false }, { level: 311, low: true }],
  });
});

test("without season rewards nothing is called low", () => {
  assert.deepEqual(vaultRow({ option_1: 305 }, undefined), { best: 0, slots: [{ level: 305, low: false }] });
  assert.deepEqual(vaultRow(undefined, dungeonRewards).slots, []);
});
