import test from "node:test";
import assert from "node:assert/strict";
import { APPEARANCE_SLOTS, appearanceCopy, statProfile, statsMatch } from "../src/catalyst.js";

const MYTH = 12854; // Myth 6/6, the BiS ceiling
const HERO = 12846;
const stats = (pairs) => pairs.map(([type, value]) => ({ type, value }));

// Nova's real gear. The BiS numbers are the tooltip's, which Wowhead renders at
// a different level than the item is worn at - hence the slight differences.
const bisCloak = stats([["HASTE_RATING", 35], ["MASTERY_RATING", 83]]);
const wornCloak = {
  itemId: 271559, slot: "BACK", itemLevel: 334, bonusList: [MYTH],
  name: "Spellcloak of the Primal Leywarden",
  secondaryStats: stats([["HASTE_RATING", 33], ["MASTERY_RATING", 80]]),
};
const target = { itemId: 268253, slot: "Cloak", name: "Silken Voodoo Drape" };

test("stat shape ignores the level a tooltip happened to render at", () => {
  // 29.7% haste against 29.2% haste: the same item, read at two levels.
  assert.equal(statsMatch(wornCloak, { secondaryStats: bisCloak }), true);
  assert.equal(statProfile({ secondaryStats: bisCloak }).size, 2);
});

test("no stats on either side is unknown, not a mismatch", () => {
  // Crafted gear lands here - stats are chosen with missives. Returning false
  // would call every craft a wrong-stats conversion.
  assert.equal(statsMatch(wornCloak, { secondaryStats: [] }), null);
  assert.equal(statsMatch({ secondaryStats: [] }, { secondaryStats: bisCloak }), null);
  assert.equal(statProfile({ secondaryStats: [] }), null);
  assert.equal(statProfile(undefined), null);
});

test("a different stat split is a mismatch", () => {
  assert.equal(statsMatch(wornCloak, { secondaryStats: stats([["CRIT_RATING", 35], ["MASTERY_RATING", 83]]) }), false);
  assert.equal(statsMatch(wornCloak, { secondaryStats: stats([["MASTERY_RATING", 83]]) }), false);
  // Same stats, inverted split.
  assert.equal(statsMatch(wornCloak, { secondaryStats: stats([["HASTE_RATING", 83], ["MASTERY_RATING", 35]]) }), false);
});

test("the BiS item worn under a set skin counts as owned", () => {
  // Nova catalyzed the cloak for its looks: same slot, same item level, same
  // secondaries, new item id. Matching on item id alone called this missing.
  const found = appearanceCopy({ equipment: [wornCloak] }, target, bisCloak);
  assert.equal(found?.itemId, 271559);
});

test("it will not reach outside the slots the Catalyst converts", () => {
  assert.deepEqual([...APPEARANCE_SLOTS].sort(), ["BACK", "FEET", "WAIST", "WRIST"]);
  // A weapon with a matching split is a different weapon, not a conversion -
  // the Catalyst does not touch weapons, trinkets, rings or necks.
  const weapon = { ...wornCloak, itemId: 999, slot: "MAIN_HAND" };
  const found = appearanceCopy({ equipment: [weapon] }, { itemId: 271092, slot: "Main Hand" }, bisCloak);
  assert.equal(found, undefined);
});

test("it will not match the target against itself, or off-season gear", () => {
  // The exact item is handled by the id check; this path is only for the case
  // where the ids differ.
  const itself = { ...wornCloak, itemId: 268253 };
  assert.equal(appearanceCopy({ equipment: [itself] }, target, bisCloak), undefined);
  // Nothing on a current-season track is not a conversion of this season's BiS.
  const offSeason = { ...wornCloak, itemId: 271559, bonusList: [11111], itemLevel: 311 };
  assert.equal(appearanceCopy({ equipment: [offSeason] }, target, bisCloak), undefined);
});

test("a lower-track copy is still found, so the caller decides the difficulty", () => {
  // appearanceCopy answers "is this the item"; whether Hero is good enough for
  // the selected difficulty is the caller's call.
  const heroic = { ...wornCloak, bonusList: [HERO], itemLevel: 321 };
  assert.equal(appearanceCopy({ equipment: [heroic] }, target, bisCloak)?.itemLevel, 321);
});

test("no stats for the target means the check cannot run", () => {
  // Saved wishlists are trimmed and carry no stats. The caller looks them up by
  // item id; when even that misses, this must not guess.
  assert.equal(appearanceCopy({ equipment: [wornCloak] }, target, undefined), undefined);
  assert.equal(appearanceCopy({ equipment: [wornCloak] }, target, []), undefined);
});
