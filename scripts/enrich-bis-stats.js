// Secondary stats for every BiS target.
//
//   npm run bis:stats
//
// The board needs these to tell a catalyst conversion from a different item.
// In a non-tier slot the Catalyst is an appearance change: same slot, same item
// level, same secondaries, new item id. So the only way to recognise "they
// already have this, it just looks like the raid set now" is to compare the
// stat split of what they wear against the stat split of the BiS item - and
// until now we had the first half and not the second.
//
// Blizzard's static item endpoint answers with the item's stats at its BASE
// level, which for this season's raid gear is nothing at all; the stats come
// with the bonus ids. import-season-loot already worked around that with a
// Wowhead tooltip read, but only for catalyst source items, so 151 of the 160
// BiS targets had no stats. This fills all of them.
//
// Cached by item id. A BiS list changes a few items at a time, so a rerun costs
// a handful of requests rather than 160.
import { readFile, writeFile } from "node:fs/promises";
import { fetchSecondaryStats } from "../src/wowhead.js";

const listPath = "data/bis/icy-veins-midnight-s2.json";
const cachePath = "data/tooltip-stats.json";

const readJson = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT" && fallback !== undefined) return fallback;
    throw error;
  }
};

const bis = await readJson(listPath);
const cache = await readJson(cachePath, {});
const items = Object.values(bis.lists).flatMap((list) => list.items || []);
const unique = [...new Map(items.map((item) => [Number(item.itemId), item])).values()];
const pending = unique.filter((item) => !(String(item.itemId) in cache));

let cursor = 0;
let failures = 0;
const worker = async () => {
  while (cursor < pending.length) {
    const item = pending[cursor++];
    try {
      cache[String(item.itemId)] = await fetchSecondaryStats(item.itemId);
    } catch (error) {
      // A miss is not fatal: the slot simply keeps its exact-id-only check,
      // which is what it did before this script existed.
      failures += 1;
      console.warn(`${item.name}: ${error.message}`);
    }
  }
};
await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(cachePath, `${JSON.stringify(cache, null, 2)}\n`, "utf8");

// Write onto every occurrence, not just the unique ones - the same item can sit
// in several specs' lists.
let applied = 0;
for (const item of items) {
  const stats = cache[String(item.itemId)];
  if (!stats?.length) continue;
  item.secondaryStats = stats;
  applied += 1;
}
await writeFile(listPath, `${JSON.stringify(bis, null, 2)}\n`, "utf8");

const resolved = unique.filter((item) => cache[String(item.itemId)]?.length).length;
console.log(
  `Resolved secondary stats for ${resolved}/${unique.length} unique BiS items ` +
    `(${pending.length} newly fetched, ${failures} failed), applied to ${applied} list entries.`,
);
