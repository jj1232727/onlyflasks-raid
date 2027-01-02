// What a raider is holding, and the limits on it.

// Every upgrade rank costs the same this season.
export const CRESTS_PER_RANK = 20;

// The season's cap on EARNING a crest so far, from WoWAudit's season metadata:
//   number  a cap is in force
//   null    Blizzard has lifted it
//   undefined  the metadata does not say
// It limits what has been earned, not what is held, and a /simc paste only
// carries what is held. The two must not be shown as a fraction of each other.
export function crestCap(metadata, currencyId, period) {
  if (metadata?.crests_uncapped === true) return null;
  const crest = (metadata?.crests || []).find((row) => Number(row.currency_id) === Number(currencyId));
  const weekly = Number(crest?.weekly_increase), first = Number(crest?.first_period), now = Number(period);
  if (!weekly || !first || !now || now < first) return undefined;
  return weekly * (now - first + 1);
}

// Crests earned this season, from WoWAudit's per-character totals.
//   earned   everything, which is what matters once the cap is gone
//   counted  the part that counts toward a cap: some sources ignore it
export function crestsEarned(audit, name) {
  const earned = audit?.earned?.[name];
  if (!Number.isFinite(earned)) return null;
  const free = Object.values(audit.uncapped?.[name] || {}).reduce((sum, n) => sum + (Number(n) || 0), 0);
  return { earned, counted: Math.max(0, earned - free) };
}

// The unlocked vault slots in one row, each against the best that row can give
// this season. `best` is 0 when the season data does not say, and then nothing
// is called low: unknown is not the same as falling short.
export function vaultRow(options, rewards) {
  const best = Math.max(0, ...Object.values(rewards || {}).map((reward) => Number(reward?.ilvl) || 0));
  const slots = Object.values(options || {}).map(Number).filter((level) => level > 0)
    .sort((a, b) => b - a)
    .map((level) => ({ level, low: level < best }));
  return { best, slots };
}
