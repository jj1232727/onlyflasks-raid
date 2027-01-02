// What WoWAudit knows about one simmed item beyond its percentage.
import { norm } from "./gear-slots.js";

// `hit` is an encounter item from GET /v1/wishlists. Null when this spec has no
// wish for it, because another spec's warnings say nothing about this one.
export function wishDetails(hit, specName) {
  const wish = (hit?.wishes || []).find((x) => norm(x.specialization) === norm(specName));
  if (!wish) return null;
  const { old: before, new: now } = wish.outdated || {};
  return {
    percentage: Number.isFinite(Number(wish.percentage)) ? Number(wish.percentage) : null,
    simmedAt: wish.timestamp || null,
    // WoWAudit names the stronger simmed item for the slot, or nothing when this
    // one is the strongest. That absence is its "best in slot" tick.
    bestInSlot: !hit.alternative,
    better: hit.alternative
      ? { itemId: +hit.alternative.item, percentage: Number(hit.alternative.percentage), itemLevel: hit.alternative.item_level ?? null }
      : null,
    // Worn when the droptimizer ran, and worn now.
    outdated: wish.outdated
      ? {
          before: before ? { itemId: +before.id, itemLevel: before.item_level ?? null } : null,
          now: now ? { itemId: +now.id, itemLevel: now.item_level ?? null } : null,
        }
      : null,
    edited: Boolean(wish.manually_edited),
    comment: wish.comment || "",
  };
}
