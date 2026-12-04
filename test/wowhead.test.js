import assert from "node:assert/strict";
import test from "node:test";
import { parseSecondaryStats, parseUpgradeTrack } from "../src/wowhead.js";

test("parses an exact upgrade track and rank from a tooltip", () => {
  const tooltip = '<span>Item Level 308</span><br><span>Upgrade Level: Champion <!--uindex-->6/6</span>';
  assert.deepEqual(parseUpgradeTrack(tooltip), { track: "Champion", rank: "6/6" });
});

test("returns null for items without an upgrade track", () => {
  assert.equal(parseUpgradeTrack("<span>Item Level 1</span>"), null);
});

// Secondary stats come off the tooltip because Blizzard's static item endpoint
// reports this season's raid gear at its base level, with no stats at all.
test("reads secondary stats off a tooltip", () => {
  const tooltip =
    '<span><!--rtg32-->35 Haste</span><span><!--rtg49-->83 Mastery</span>';
  assert.deepEqual(parseSecondaryStats(tooltip), [
    { type: "HASTE_RATING", value: 35 },
    { type: "MASTERY_RATING", value: 83 },
  ]);
});

test("normalises critical strike and strips thousands separators", () => {
  const tooltip = '<span><!--rtg32-->1,204 Critical Strike</span>';
  assert.deepEqual(parseSecondaryStats(tooltip), [{ type: "CRIT_RATING", value: 1204 }]);
});

test("ignores primary stats and armour, and survives an empty tooltip", () => {
  const tooltip =
    '<span>+812 Intellect</span><span>2,145 Armor</span><span><!--rtg40-->99 Versatility</span>';
  assert.deepEqual(parseSecondaryStats(tooltip), [{ type: "VERSATILITY_RATING", value: 99 }]);
  assert.deepEqual(parseSecondaryStats(""), []);
  assert.deepEqual(parseSecondaryStats(undefined), []);
});
