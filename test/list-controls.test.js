import test from "node:test";
import assert from "node:assert/strict";
import { matchesQuery, slotWords, sortRows } from "../src/list-controls.js";

test("search ignores accents, case and apostrophes", () => {
  assert.ok(matchesQuery("nova", ["Nóva"]));
  assert.ok(matchesQuery("molton", ["Moltøn"]));
  assert.ok(matchesQuery("ULATEK", ["Ula'tek"]));
});
test("every word must match, across fields", () => {
  assert.ok(matchesQuery("hunter old", ["Orchuntarded", "Hunter", "Old sim"]));
  assert.ok(!matchesQuery("hunter mage", ["Orchuntarded", "Hunter"]));
  assert.ok(matchesQuery("  ", []));
});
test("a search matches the start of a word, not the middle of one", () => {
  assert.ok(!matchesQuery("hunt", ["Orchuntarded", "Shaman"]));
  assert.ok(matchesQuery("hunt", ["Nova", "Demon Hunter"]));
  assert.ok(!matchesQuery("ring", ["Lingering Shadow"]));
  assert.ok(matchesQuery("simc", ["No /simc capture"]));
  assert.ok(matchesQuery("12/17", ["12/17/2026"]));
});
test("slots answer to their everyday names", () => {
  assert.ok(matchesQuery("weapon", [slotWords("Two_hand")]));
  assert.ok(matchesQuery("two-hand", [slotWords("Two_hand")]));
  assert.ok(matchesQuery("ring", [slotWords("FINGER")]));
  assert.ok(matchesQuery("cloak", [slotWords("Back")]));
  assert.equal(slotWords(undefined), "");
});
test("unknown values stay last in both directions", () => {
  const rows = [{ v: null }, { v: 5 }, { v: 0 }, { v: 9 }];
  assert.deepEqual(sortRows(rows, (x) => x.v).map((x) => x.v), [0, 5, 9, null]);
  assert.deepEqual(sortRows(rows, (x) => x.v, true).map((x) => x.v), [9, 5, 0, null]);
});
test("ties keep their order and the input is left alone", () => {
  const rows = [{ n: "b", v: 1 }, { n: "a", v: 1 }];
  assert.deepEqual(sortRows(rows, (x) => x.v, true).map((x) => x.n), ["b", "a"]);
  assert.equal(rows[0].n, "b");
});
