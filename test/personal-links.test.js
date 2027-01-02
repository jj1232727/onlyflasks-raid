import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import { startScript } from "../google-apps-script/fake-google.js";
import { keyFromHash, personalLink, readIdentity, withAccess } from "../src/raider-link.js";

const RAIDERS = [{ id: 1, name: "Aerenn" }, { id: 2, name: "Bo" }];
const wishlist = (id, extra = {}) => ({ characterId: id, characterName: RAIDERS[id - 1].name, characterClass: "Mage", lootSpec: "Frost Mage", wishlist: [{ itemId: 5 }], ...extra });
const simc = "x".repeat(200);

function guild({ locked = true } = {}) {
  const script = startScript({
    properties: { OFFICER_PASSPHRASE_HASH: createHash("sha256").update("pw").digest("hex"), WOWAUDIT_API_KEY: "wow" },
    fetch: (url) => (url.includes("wowaudit") ? [200, { created: true }] : [200, { simId: "abcdefgh1234", jobId: "1" }]),
  });
  script.run("createWorkerKey");
  const workerKey = script.props.get("QE_WORKER_KEY");
  const { token } = script.post({ action: "officerLogin", passphrase: "pw" });
  const { links } = script.post({ action: "getRaiderLinks", token, characters: RAIDERS });
  const keys = Object.fromEntries(links.map((link) => [link.characterId, link.key]));
  if (locked) {
    script.post({ action: "getQePending", workerKey });
    assert.equal(script.post({ action: "setRaiderLock", token, locked: true }).raiderLock, true);
  }
  return { script, token, keys, workerKey };
}

// Every request that changes one raider's data.
const writes = (id) => ({
  wishlist: wishlist(id),
  "unknown action": wishlist(id, { action: "somethingNew" }),
  setLootSpec: { action: "setLootSpec", characterId: id, characterName: "x", lootSpec: "Frost Mage" },
  logSimcAttempt: { action: "logSimcAttempt", characterId: id, characterName: "x", step: "s", ok: false, simc },
  saveSimcSnapshot: { action: "saveSimcSnapshot", characterId: id, characterName: "x", lootSpec: "Frost Mage", simc, snapshot: { character: "x", capturedAt: new Date().toISOString(), bags: [], vault: [] } },
  queueQeRun: { action: "queueQeRun", characterId: id, characterName: "x", lootSpec: "Holy Priest", simc },
  saveQeReport: { action: "saveQeReport", characterId: id, characterName: "x", report: { id: "r", difficulties: { heroic: {} } } },
  setQeQueueState: { action: "setQeQueueState", characterId: id, state: "running" },
  submitDroptimizer: { action: "submitDroptimizer", characterId: id, payload: { type: "droptimizer", text: simc } },
  uploadDroptimizer: { action: "checkDroptimizer", simId: "abcdefgh1234", reportReady: true, upload: true, characterId: id, characterName: "x" },
});

test("unlocked, everything still saves with no key at all", () => {
  const { script } = guild({ locked: false });
  for (const [name, body] of Object.entries(writes(1))) assert.equal(script.post(body).ok, true, name);
  assert.equal(script.get().raiderLock, false);
});

test("locked, a write needs the right raider's key", () => {
  const { script, token, keys } = guild();
  for (const [name, body] of Object.entries(writes(1))) {
    const before = JSON.stringify([...script.sheets].map(([sheet, { rows }]) => [sheet, rows])), calls = script.fetched.length;
    for (const access of [{}, { raiderKey: keys[2] }, { raiderKey: "k" + "0".repeat(32) }, { raiderKey: "" }, { token: "nope" }, { workerKey: "" }])
      assert.equal(script.post({ ...body, ...access }).ok, false, `${name} with ${JSON.stringify(access)}`);
    assert.equal(JSON.stringify([...script.sheets].map(([sheet, { rows }]) => [sheet, rows])), before, `${name} wrote something while refusing`);
    assert.equal(script.fetched.length, calls, `${name} called out while refusing`);
    assert.equal(script.post({ ...body, raiderKey: keys[1] }).ok, true, `${name} with their own key`);
    assert.equal(script.post({ ...body, token }).ok, true, `${name} as an officer`);
  }
});

test("refusals say what to do next", () => {
  const { script, keys } = guild();
  assert.match(script.post(wishlist(1)).error, /Open your personal link/);
  assert.match(script.post(wishlist(1, { raiderKey: keys[2] })).error, /link is for Bo/);
  assert.match(script.post(wishlist(1, { raiderKey: "old" })).error, /no longer works/);
  assert.match(script.post(wishlist(1, { token: "old" })).error, /Officer session expired/);
});

test("a raider's upload goes to WoWAudit under their own name", () => {
  const { script, keys } = guild();
  script.post({ ...writes(1).uploadDroptimizer, characterName: "Bo", raiderKey: keys[1] });
  const sent = JSON.parse(script.fetched.at(-1).options.payload);
  assert.deepEqual([sent.character_id, sent.character_name], [1, "Aerenn"]);
});

test("the healer worker can do its own job and nothing else", () => {
  const { script, keys, workerKey } = guild();
  script.post({ ...writes(2).queueQeRun, raiderKey: keys[2] });
  assert.equal(script.post({ action: "getQePending", workerKey }).pending.length, 1);
  assert.equal(script.post({ ...writes(2).saveQeReport, workerKey }).ok, true);
  assert.equal(script.post({ ...writes(2).wishlist, workerKey }).ok, false);
  // The queue holds other people's exports.
  assert.equal(script.post({ action: "getQePending", characterId: 2, raiderKey: keys[2] }).ok, false);
  assert.equal(script.post({ action: "getQePending" }).ok, false);
});

test("it will not lock until the worker has used the current key", () => {
  const { script, token, workerKey } = guild({ locked: false });
  const lock = () => script.post({ action: "setRaiderLock", token, locked: true });
  assert.match(lock().error, /Healer sims/);
  script.post({ action: "getQePending", workerKey: "wrong" });
  assert.equal(lock().ok, false);
  script.post({ action: "getQePending", workerKey });
  script.run("createWorkerKey");
  assert.equal(lock().ok, false);
  script.post({ action: "getQePending", workerKey: script.props.get("QE_WORKER_KEY") });
  assert.equal(lock().raiderLock, true);
  assert.equal(script.get().raiderLock, true);
  assert.equal(script.post({ action: "setRaiderLock", token, locked: false }).raiderLock, false);
  assert.equal(script.post(wishlist(1)).ok, true);
});

test("only officers can list, replace or lock", () => {
  const { script, keys, workerKey } = guild({ locked: false });
  for (const action of ["getRaiderLinks", "resetRaiderLink", "setRaiderLock"])
    for (const access of [{}, { raiderKey: keys[1] }, { workerKey }, { token: "x" }])
      assert.equal(script.post({ action, characterId: 1, characters: RAIDERS, locked: false, ...access }).ok, false, action);
});

test("links stay the same until replaced, and the old one then stops", () => {
  const { script, token, keys } = guild();
  const again = script.post({ action: "getRaiderLinks", token, characters: [...RAIDERS, { id: 3, name: "Cy" }] });
  assert.deepEqual(again.links.slice(0, 2).map((link) => link.key), [keys[1], keys[2]]);
  assert.equal(new Set(again.links.map((link) => link.key)).size, 3);
  const { key } = script.post({ action: "resetRaiderLink", token, characterId: 1 });
  assert.equal(script.post(wishlist(1, { raiderKey: keys[1] })).ok, false);
  assert.equal(script.post(wishlist(1, { raiderKey: key })).ok, true);
  assert.equal(script.post(wishlist(2, { raiderKey: keys[2] })).ok, true);
});

test("the public board never carries a key", () => {
  const { script, token, keys, workerKey } = guild();
  for (const body of Object.values(writes(1))) script.post({ ...body, token, raiderKey: keys[1] });
  const board = JSON.stringify(script.get());
  for (const secret of [keys[1], keys[2], workerKey, token]) assert.equal(board.includes(secret), false);
});

test("whoAmI names the raider, and nobody for a bad key", () => {
  const { script, keys } = guild();
  assert.deepEqual(readIdentity(script.post({ action: "whoAmI", raiderKey: keys[2] })), { state: "known", raider: { id: 2, name: "Bo" } });
  for (const raiderKey of ["", "key", undefined, "k".repeat(33), { length: 33 }])
    assert.deepEqual(readIdentity(script.post({ action: "whoAmI", raiderKey })), { state: "unknown" });
});

test("a script from before personal links is told apart from a bad key", () => {
  assert.equal(readIdentity({ ok: false, error: "A valid characterId is required." }).state, "unsupported");
  assert.equal(readIdentity({ ok: true, wishlists: [] }).state, "unreachable");
  assert.equal(readIdentity(undefined).state, "unreachable");
});

test("reads a key from a link and leaves page links alone", () => {
  const key = "k" + "a1".repeat(16);
  assert.equal(keyFromHash(new URL(personalLink("https://x.io/board/#/history", key)).hash), key);
  assert.equal(keyFromHash(`#/wishlist?key=${key}`), key);
  assert.equal(keyFromHash(`#key=${key}).`), key);
  for (const hash of ["", "#/wishlist", "#/monkey=1", "#key="]) assert.equal(keyFromHash(hash), "");
});

test("sends only the proof it has", () => {
  assert.deepEqual(withAccess({ a: 1 }), { a: 1 });
  assert.deepEqual(withAccess({ a: 1 }, { raiderKey: "k", token: "t" }), { raiderKey: "k", token: "t", a: 1 });
});
