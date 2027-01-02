import { readFile, writeFile } from "node:fs/promises";
import { loadEnv } from "../src/env.js";
import { WowauditClient } from "../src/wowaudit.js";
const OUT = "data/wowaudit-audit.json";
await loadEnv();
const client = new WowauditClient({ apiKey: process.env.WOWAUDIT_API_KEY, baseUrl: process.env.WOWAUDIT_BASE_URL });
const [period, activity] = await Promise.all([client.getPeriod(), client.getHistoricalData()]);

// Crests earned this season only come from the per-character endpoint. A few at
// a time, and never fatal: a raider it fails for keeps their last known numbers,
// because one bad lookup must not stop the whole refresh.
const previous = await readFile(OUT, "utf8").then((text) => JSON.parse(text).crests || {}, () => ({}));
const crests = {}, missed = [], queue = [...(activity.characters || [])];
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let c = queue.shift(); c; c = queue.shift()) {
    try {
      const detail = await client.getCharacter(c.id);
      if (!detail.crests) throw new Error("no crests in the response");
      crests[c.id] = { earned: detail.crests, uncapped: detail.uncapped_crests || {} };
    } catch (error) {
      missed.push(`${c.name} (${error.message})`);
      if (previous[c.id]) crests[c.id] = previous[c.id];
    }
  }
}));

await writeFile(OUT, `${JSON.stringify({ fetchedAt: new Date().toISOString(), periodInfo: period, ...activity, crests }, null, 2)}\n`, { mode: 0o600 });
console.log(`Saved weekly audit activity for ${activity.characters?.length || 0} characters (period ${activity.period}), crests for ${Object.keys(crests).length}.`);
if (missed.length) console.warn(`Warning: no fresh crest totals for ${missed.join(", ")}.`);
