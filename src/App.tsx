import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  CircleAlert,
  ClipboardCheck,
  Gavel,
  HeartPulse,
  History,
  LayoutDashboard,
  RefreshCw,
  Search,
  Shield,
  Skull,
  Sparkles,
  Star,
  Swords,
  TrendingUp,
} from "lucide-react";
import { isBeforeReset, lastWeeklyReset, simStatus, simTimestamps } from "./raid-week.js";
import {
  BIS_RANK,
  tierIdsForClass,
  tierSetStatus,
  trackLetter,
  trackName as currentSeasonTrackName,
  trackOrder as currentSeasonTrackOrder,
  trackRank as currentSeasonTrackRank,
} from "./tier-set.js";
import {
  assignReplacements,
  displayItemLevel,
  equipped,
  equippedGroup,
  filledSlotCount,
  keptForOwnTargets,
  norm,
  slot,
} from "./gear-slots.js";
import { catalyzedCopy, statsMatch as catalystStatsMatch } from "./catalyst.js";
import { bossGain, dropGain, stillNeeds, topItemLevel } from "./loot-needs.js";
import { tierSources, type TierSourceKind } from "./tier-sources.js";
import { wishDetails } from "./wish-details.js";
import { isKeyItem, keyColumn, type KeyColumn } from "./key-items.js";
import { WISHLIST_GROUPS, samePick, unsavedChanges, wishlistSlots, withoutDuplicates } from "./wishlist-view.js";
import { crestCap, crestsEarned, CRESTS_PER_RANK, vaultRow } from "./raider-resources.js";
import { matchesQuery, slotWords, sortRows, type SortValue } from "./list-controls.js";
import { playedSpec, simmedSpecsOf } from "./loot-specs.js";
import { keyFromHash, personalLink, readIdentity, withAccess, type LinkedRaider } from "./raider-link.js";
import { classIds, droptimizerPayload, raidbotDifficulty, simcValue, specIds } from "./raidbots.js";
import { qeReportId, qeReportSummary, qeReportUrl } from "./qe-report.js";
import {
  CATALYST_CURRENCIES,
  MIDNIGHT_S2_CATALYST,
  BONUS_ROLL_CURRENCIES,
  bonusRollBalance,
  MIDNIGHT_S2_CRESTS,
  hasCurrencyData,
  inspectSimcExport,
  catalystUnknownReason,
  currentCatalystBalance,
  parseSimcSnapshot,
} from "./simc-snapshot.js";
type Item = {
  itemId: number;
  name: string;
  slot: string;
  armorType?: string;
  icon?: string;
  track?: string;
  trackRank?: string;
  itemLevel?: number;
  tierToken?: boolean;
  isWeapon?: boolean;
  sourceItemId?: number;
  catalyst?: boolean;
  embellished?: boolean;
  embellishmentName?: string;
  drop?: string;
  crafted?: boolean;
  classIds?: number[];
  secondaryStats?: { type: string; value: number }[];
  source?: string;
  sourceType?: string;
  encounter?: string;
  specialEffect?: boolean;
  effectText?: string;
  bonusList?: number[];
};
type Raider = {
  id: number;
  name: string;
  class: string;
  role: string;
  defaultSpec: string;
  equipment: Item[];
  rosterStatus?: RosterStatus;
};
// Alt is a roster slot, not a ranking: an alt still takes loot, so it stays in
// the decision views. What it must not do is inflate the planning numbers -
// "who needs this boss" and tier progress are questions about the raid team,
// and an alt brought for one fight is not part of that answer.
type RosterStatus = "Main" | "Trial" | "Fill" | "Alt";
// raid and levels are set only for bosses outside the main instance's ladder —
// see bossLevel and the EXTRA_RAIDS merge in scripts/build-app-data.js.
type Boss = {
  name: string;
  encounterId?: number;
  items: Item[];
  raid?: string;
  levels?: Record<Difficulty, number>;
};
type Data = {
  raid: { raid: string; bosses: Boss[] };
  characters: Raider[];
  bis: { lists: Record<string, { items: Item[] }> };
  seasonLoot?: { items: Item[] };
  sims: any;
  lootHistory: { history_items?: any[]; seasonId?: number; fetchedAt?: string };
  auditActivity?: {
    fetchedAt?: string;
    period?: number;
    periodInfo?: any;
    crests?: Record<string, { earned: Record<string, number>; uncapped: Record<string, Record<string, number>> }>;
    characters?: any[];
  };
  raiderio?: { fetchedAt?: string; characters?: any[] };
  // characterId -> QE Live report summary, for healers.
  qeReports?: Record<string, any>;
  // itemId -> icon, for bag/vault items that appear nowhere else.
  itemIcons?: Record<string, string>;
  specs: string[];
  refreshedAt?: string;
};
const colors: Record<string, string> = {
    "Death Knight": "#C41E3A",
    "Demon Hunter": "#A330C9",
    Druid: "#FF7C0A",
    Evoker: "#33937F",
    Hunter: "#AAD372",
    Mage: "#3FC7EB",
    Monk: "#00FF98",
    Paladin: "#F48CBA",
    Priest: "#FFFFFF",
    Rogue: "#FFF468",
    Shaman: "#0070DD",
    Warlock: "#8788EE",
    Warrior: "#C69B6D",
  },
  levels = {
    normal: [292, 295, 298, 295, 298, 298, 302, 302],
    heroic: [305, 308, 311, 308, 311, 311, 315, 315],
    mythic: [318, 321, 324, 321, 324, 324, 327, 327],
  },
  tracks = { normal: "Champion", heroic: "Hero", mythic: "Myth" };
type Difficulty = keyof typeof levels;
// What a boss actually drops at. The table above is the ladder inside The
// Venomous Abyss, so it only means anything for a boss's position in that raid.
// A boss from another instance — The Tidebound Grotto is one boss on its own
// lockout — carries its own levels, because it is not the ninth rung of a ladder
// it was never on. The builder refuses to publish such a boss without them.
const bossLevel = (boss: any, difficulty: Difficulty, index: number): number =>
  boss?.levels?.[difficulty] ?? levels[difficulty][index];
type SimState = "idle" | "submitting" | "running" | "refreshing" | "uploaded" | "stale" | "error";
type SimReport = { difficulty: Difficulty; url: string; state: "queued" | "running" | "uploaded" | "error"; error?: string };
const specIcons: Record<string, string> = {
  "Arcane Mage": "spell_holy_magicalsentry", "Arms Warrior": "ability_warrior_savageblow", "Assassination Rogue": "ability_rogue_deadliness",
  "Balance Druid": "spell_nature_starfall", "Beast Mastery Hunter": "ability_hunter_bestialdiscipline",
  "Blood Death Knight": "spell_deathknight_bloodpresence", "Destruction Warlock": "spell_shadow_rainoffire",
  "Frost Death Knight": "spell_deathknight_frostpresence", "Fury Warrior": "ability_warrior_innerrage",
  "Holy Paladin": "spell_holy_holybolt", "Holy Priest": "spell_holy_guardianspirit",
  "Mistweaver Monk": "spell_monk_mistweaver_spec", "Preservation Evoker": "classicon_evoker_preservation",
  "Devourer Demon Hunter": "classicon_demonhunter",
  "Protection Warrior": "ability_warrior_defensivestance", "Restoration Druid": "spell_nature_healingtouch",
  "Restoration Shaman": "spell_nature_magicimmunity", "Retribution Paladin": "spell_holy_auraoflight",
  "Survival Hunter": "ability_hunter_camouflage",
  "Unholy Death Knight": "spell_deathknight_unholypresence",
  "Havoc Demon Hunter": "ability_demonhunter_specdps",
  "Vengeance Demon Hunter": "ability_demonhunter_spectank",
  "Feral Druid": "ability_druid_catform",
  "Guardian Druid": "ability_racial_bearform",
  "Augmentation Evoker": "classicon_evoker_augmentation",
  "Devastation Evoker": "classicon_evoker_devastation",
  "Marksmanship Hunter": "ability_hunter_focusedaim",
  "Fire Mage": "spell_fire_firebolt02",
  "Frost Mage": "spell_frost_frostbolt02",
  "Brewmaster Monk": "spell_monk_brewmaster_spec",
  "Windwalker Monk": "spell_monk_windwalker_spec",
  "Protection Paladin": "ability_paladin_shieldofthetemplar",
  "Discipline Priest": "spell_holy_powerwordshield",
  "Shadow Priest": "spell_shadow_shadowwordpain",
  "Outlaw Rogue": "ability_rogue_waylay",
  "Subtlety Rogue": "ability_stealth",
  "Elemental Shaman": "spell_nature_lightning",
  "Enhancement Shaman": "spell_shaman_improvedstormstrike",
  "Affliction Warlock": "spell_shadow_deathcoil",
  "Demonology Warlock": "spell_shadow_metamorphosis",
};
const specIconUrl = (spec: string) =>
  `https://wow.zamimg.com/images/wow/icons/medium/${specIcons[spec] || "inv_misc_questionmark"}.jpg`;
const simSpecName = (c: Raider, selectedSpec: string) =>
  selectedSpec.replace(new RegExp(`\\s+${c.class}$`, "i"), "");
// "Did the paste land" across every raid, not one of them.
//
// This watched instance 80 - The Venomous Abyss - so a raider whose sim came
// back for a different raid saw the board keep waiting on a sim that had already
// arrived. simInstanceFor stopped pinning 80 for reading scores; this is the
// same pin on the other side, where it reads as the paste having failed.
//
// Folding every instance into one string per difficulty keeps the comparison in
// allSimDifficultiesChanged intact: it strips the separators to ask "is there
// any value at all", so the join must carry values and nothing else - no
// instance ids, or an empty roster of sims would look populated.
const simFreshness = (sims: any, characterId: number, specName: string) => {
  const character = (sims?.characters || []).find((entry: any) => +entry.id === +characterId),
    instances = character?.instances || [],
    result = {} as Record<Difficulty, string>;
  for (const difficulty of ["normal", "heroic", "mythic"] as Difficulty[]) {
    result[difficulty] = instances
      .map((instance: any) => {
        const wishlist = instance?.difficulties?.find((entry: any) => entry.difficulty === difficulty)?.wishlist;
        return [wishlist?.report_id?.[specName], wishlist?.updated_at?.[specName], wishlist?.report_uploaded_at?.[specName]]
          .map((value) => String(value || ""))
          .join("|");
      })
      .join("|");
  }
  return result;
};
const allSimDifficultiesChanged = (
  before: Record<Difficulty, string>,
  after: Record<Difficulty, string>,
) => (["normal", "heroic", "mythic"] as Difficulty[]).every(
  (difficulty) => Boolean(after[difficulty].replace(/\|/g, "")) && after[difficulty] !== before[difficulty],
);
const wishlistSignature = (items: Item[]) => items.map((item) => [
  slot(item.slot),
  +item.itemId,
  +(item.sourceItemId || 0),
  Boolean(item.catalyst),
  Boolean(item.crafted),
].join(":"));
const wishlistIsCustomized = (items: Item[], baseline: Item[]) => {
  const selected = wishlistSignature(items), fallback = wishlistSignature(baseline);
  return selected.length !== fallback.length || selected.some((value, index) => value !== fallback[index]);
};
// Only these five slots turn into a tier set piece in the Catalyst.
const TIER_SLOTS = ["HEAD", "SHOULDER", "CHEST", "HANDS", "LEGS"],
  TIER_SLOT_SET = new Set(TIER_SLOTS);
const TIER_VERDICT_ORDER: Record<string, number> = { drop: 0, charge: 1, self: 2, done: 3 };
const TIER_ROUTE_LABEL: Record<TierSourceKind, string> = {
  token: "Tier token", curio: "Tier curio (any slot)", catalyst: "Catalyst into tier",
};
const TIER_SLOT_HELP: Record<string, string> = {
  tier: "Tier equipped — slot satisfied",
  stored: "Tier piece is in their bags — they just need to put it on",
  ready: "Not tier, but convertible — they hold a catalyst charge",
  waiting: "Convertible base, but no catalyst charge in hand",
  unknown: "Convertible base — charge balance unknown, the SimC addon does not export this season's catalyst currency yet",
  missing: "Nothing here the Catalyst can use — needs a drop",
};
const VIEWS = ["overview", "bosses", "readiness", "decisions", "history", "wishlist"] as const;
type View = (typeof VIEWS)[number];
// A personal link's key, and the raider it belongs to. A key just opened waits
// under NEW until the board says whose it is, so a mistyped link cannot knock
// out one that works.
const RAIDER_KEY = "onlyflasks-raider-key",
  NEW_RAIDER_KEY = "onlyflasks-raider-key-new",
  LINKED_RAIDER = "onlyflasks-raider";
// Runs before anything reads the hash as a page name. Takes the key out of the
// address bar, so it is not in the next screenshot or stream.
function takeKeyFromUrl() {
  const key = keyFromHash(window.location.hash);
  if (!key) return false;
  try { localStorage.setItem(NEW_RAIDER_KEY, key); } catch { /* storage is blocked */ }
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/wishlist`);
  return true;
}
takeKeyFromUrl();
const readLinkedRaider = (): LinkedRaider | null => {
  try {
    const raider = JSON.parse(localStorage.getItem(LINKED_RAIDER) || "null");
    return raider?.id > 0 && localStorage.getItem(RAIDER_KEY) ? raider : null;
  } catch { return null; }
};
const signed = (payload: any) => withAccess(payload, {
  raiderKey: localStorage.getItem(RAIDER_KEY) || "",
  token: localStorage.getItem("onlyflasks-officer-session") || "",
});
// The tab lives in the URL so a view can be linked, bookmarked, reloaded into,
// and walked with the browser's back button.
const viewFromHash = (): View => {
  const raw = window.location.hash.replace(/^#\/?/, "");
  // Contested loot became part of Loot decisions; keep old links working.
  if (raw === "contested") return "decisions";
  // Tier sets and Raid audit were merged into Readiness.
  if (raw === "tier" || raw === "audit") return "readiness";
  return (VIEWS as readonly string[]).includes(raw) ? (raw as View) : "overview";
};
type NavCounts = { contested: number; notReady: number; history: number };
// Grouped so the bar reads as three jobs — plan the night, make the call, look
// things up — instead of seven equal-weight buttons. Each destination gets its
// own icon; badges say whether a number is a task or just a total.
const NAV_TABS: {
  id: View;
  label: string;
  icon: React.ReactNode;
  group: "plan" | "decide" | "records";
  count?: (counts: NavCounts) => number;
  alert?: boolean;
}[] = [
  { id: "overview", label: "BiS coverage", icon: <LayoutDashboard />, group: "plan" },
  { id: "bosses", label: "Boss targets", icon: <Skull />, group: "plan" },
  { id: "readiness", label: "Readiness", icon: <ClipboardCheck />, group: "plan", count: (c) => c.notReady, alert: true },
  { id: "decisions", label: "Loot decisions", icon: <Gavel />, group: "decide", count: (c) => c.contested },
  { id: "history", label: "Loot history", icon: <History />, group: "records", count: (c) => c.history },
  { id: "wishlist", label: "My wishlist", icon: <Star />, group: "records" },
];
// BiS coverage answers "are we done with this difficulty", not "can we clear
// it". A slot already holding something at that track or better is covered, so
// there is nothing to gain by running it for that raider.
const coverageVerdict = (percent: number) =>
  percent >= 90
    ? { id: "done", label: "done — skip it" }
    : percent >= 60
      ? { id: "thin", label: "thin returns" }
      : { id: "worth", label: "still worth running" };
const HOUR = 3600000, STALE_HOURS = 12, OLD_HOURS = 36;
const ageInHours = (iso?: string) => {
  const parsed = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(parsed) ? (Date.now() - parsed) / HOUR : null;
};
const relativeAge = (iso?: string) => {
  const hours = ageInHours(iso);
  if (hours === null) return "never";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m ago`;
  if (hours < 48) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};
const ageClass = (iso?: string) => {
  const hours = ageInHours(iso);
  if (hours === null) return "missing";
  return hours >= OLD_HOURS ? "old" : hours >= STALE_HOURS ? "stale" : "fresh";
};
const crestVisuals = {
  champion: { id: 3444, label: "Champion", icon: "inv_121_crest_champion" },
  hero: { id: 3445, label: "Hero", icon: "inv_121_crest_hero" },
  myth: { id: 3446, label: "Myth", icon: "inv_121_crest_myth" },
} as const;
const wowIcon = (icon: string) => `https://wow.zamimg.com/images/wow/icons/large/${icon}.jpg`;
const currentSeasonCraftOrder = (item?: Item) => {
  const bonuses = item?.bonusList || [];
  if (bonuses.includes(13836)) return 3;
  if (bonuses.includes(13835)) return 2;
  if (bonuses.includes(13751)) return 1;
  return 0;
};
// "Myth 6/6", or just "Myth" when the item is on a track whose rank we cannot
// read — the top of the track is marked by an id outside the rank bands, so
// trackOrder places it by item level and there is no rank to print.
//
// Ranks past the ceiling show as the ceiling: 341 and 344 are above BiS, not
// short of it, and printing "8/9" there reads as unfinished work. The item
// level sits next to this badge either way.
const trackBadge = (item?: Item) => {
  const track = currentSeasonTrackName(item);
  if (!track) return "";
  const rank = Math.min(currentSeasonTrackRank(item), BIS_RANK);
  return rank ? `${track} ${rank}/${BIS_RANK}` : track;
};
// One mark per slot on the BiS grid.
//
// This used to be four marks for one fact: a 334 tier piece drew a purple
// border for the track, an "M" badge saying the same thing, a green check in a
// circle, and a green outline around all of it. Four channels, eight symbols in
// the legend, and no way to read the grid at a glance.
//
// So each cell now gets exactly one tone and one glyph, and these five states
// are the whole vocabulary. They are ordered by what the raider should do about
// it, not by how the item was obtained: an unspent catalyst charge is worth
// seeing before anything else, and "wrong stats" is worth seeing before a plain
// tick, because both are fixable today.
type SlotMark = { tone: "have" | "convert" | "stats" | "lower" | "missing"; glyph: string };
const slotMark = (entry: {
  state: string;
  exact: boolean;
  suboptimal: boolean;
  catalystReady: boolean;
  catalyzed?: boolean;
  craftOrder: number;
  current?: Item;
}): SlotMark => {
  if (entry.catalystReady) return { tone: "convert", glyph: "↻" };
  if (entry.suboptimal) return { tone: "stats", glyph: "≈" };
  if (entry.state === "missing") return { tone: "missing", glyph: "✕" };
  // At the ceiling: the exact item on the Myth track, or a craft at its top
  // tier. Above the ceiling counts too — trackOrder puts 341 and 344 on Myth.
  //
  // `catalyzed` is the same item after a Catalyst conversion, so it ticks too.
  // It gets no mark of its own: for a loot call it means what a tick means, and
  // the tooltip says which it is.
  if ((entry.exact || entry.catalyzed) && (entry.state === "myth" || (entry.state === "crafted" && entry.craftOrder === 3)))
    return { tone: "have", glyph: "✓" };
  // Owned, but not the copy they want yet. The glyph says how far off it is, so
  // "needs one more difficulty" is distinguishable from "needs a re-craft".
  return {
    tone: "lower",
    glyph: entry.state === "crafted-old" ? "OLD" : entry.state === "hero" ? "H" : entry.state === "champion" ? "C" : trackLetter(entry.current),
  };
};
const inferredRole = (c: Raider) =>
  c.role === "Tank" ? "Tank" : c.role === "Heal" ? "Healer" : "DPS";
const roleGlyph = (c: Raider) =>
  inferredRole(c) === "Tank" ? "◆" : inferredRole(c) === "Healer" ? "✚" : "⚔";
const roleOrder = { DPS: 0, Tank: 1, Healer: 2 },
  statusOrder: Record<RosterStatus, number> = { Main: 0, Trial: 1, Fill: 2, Alt: 3 };
const rosterStatusOf = (c: Raider, overrides: Record<number, RosterStatus>): RosterStatus =>
  overrides[c.id] || c.rosterStatus || "Main";
const isAltRaider = (c: Raider, overrides: Record<number, RosterStatus>) =>
  rosterStatusOf(c, overrides) === "Alt";
const priorityValue = (c: Raider, overrides: Record<number, RosterStatus>) =>
  statusOrder[overrides[c.id] || c.rosterStatus || "Main"] * 3 +
  roleOrder[inferredRole(c)];
const isExplicitTierTarget = (data: Data, c: Raider, item: Item) => {
  const classTier =
    data.auditActivity?.periodInfo?.current_season?.tier_items_by_slot?.[
      classIds[c.class]
    ] || {};
  return Object.values(classTier).some(
    (id) => Number(id) === Number(item.itemId),
  );
};
const classArmor: Record<string, string> = {
  Mage: "Cloth",
  Priest: "Cloth",
  Warlock: "Cloth",
  Druid: "Leather",
  Monk: "Leather",
  Rogue: "Leather",
  "Demon Hunter": "Leather",
  Hunter: "Mail",
  Shaman: "Mail",
  Evoker: "Mail",
  Warrior: "Plate",
  Paladin: "Plate",
  "Death Knight": "Plate",
};
const tokenFitsClass = (token: Item, c: Raider) =>
  !token.tierToken || norm(token.armorType) === norm(classArmor[c.class]);
const weaponFamilies: Record<string, string[]> = {
  "Death Knight": ["axe", "mace", "sword", "polearm"],
  "Demon Hunter": ["warglaive", "dagger", "fist", "sword"],
  Druid: ["dagger", "fist", "mace", "polearm", "staff"],
  Evoker: ["dagger", "fist", "mace", "staff", "sword"],
  Hunter: [
    "axe",
    "bow",
    "crossbow",
    "fist",
    "gun",
    "polearm",
    "staff",
    "sword",
  ],
  Mage: ["dagger", "staff", "sword"],
  Monk: ["axe", "fist", "mace", "polearm", "staff", "sword"],
  Paladin: ["axe", "mace", "sword", "polearm", "shield"],
  Priest: ["dagger", "mace", "staff"],
  Rogue: ["axe", "dagger", "fist", "mace", "sword"],
  Shaman: ["axe", "dagger", "fist", "mace", "staff", "shield"],
  Warlock: ["dagger", "staff", "sword"],
  Warrior: [
    "axe",
    "dagger",
    "fist",
    "mace",
    "polearm",
    "staff",
    "sword",
    "shield",
  ],
};
const itemEligibleForSpec = (item: Item, c: Raider, spec: string) => {
  const s = slot(item.slot),
    armor = classArmor[c.class];
  if (item.classIds?.length && !item.classIds.includes(classIds[c.class]))
    return false;
  if (
    [
      "HEAD",
      "SHOULDER",
      "CHEST",
      "WRIST",
      "HANDS",
      "WAIST",
      "LEGS",
      "FEET",
    ].includes(s) &&
    item.armorType
  )
    return norm(item.armorType) === norm(armor);
  if (!["MAIN_HAND", "OFF_HAND"].includes(s)) return true;
  const type = norm(item.armorType || item.slot),
    allowed = weaponFamilies[c.class] || [];
  if (
    s === "OFF_HAND" &&
    (type.includes("miscellaneous") ||
      type === "offhand" ||
      type.includes("heldinoffhand"))
  )
    return [
      "Druid",
      "Evoker",
      "Mage",
      "Monk",
      "Priest",
      "Shaman",
      "Warlock",
    ].includes(c.class);
  if (!allowed.some((family) => type.includes(norm(family)))) return false;
  if (c.class === "Hunter")
    return /Survival/.test(spec)
      ? !/(bow|gun|crossbow)/.test(type)
      : /(bow|gun|crossbow)/.test(type);
  if (/Protection Warrior|Protection Paladin/.test(spec) && s === "OFF_HAND")
    return type.includes("shield");
  if (
    /Holy Paladin|Restoration Shaman|Elemental Shaman/.test(spec) &&
    s === "OFF_HAND"
  )
    return type.includes("shield") || /heldinoffhand/.test(type);
  return true;
};

// The difficulty we are asking about, as a track ordinal. This reads the target
// side — the "Myth" / "Hero" / "Champion" label for the selected difficulty —
// not an equipped item.
const trackValue = (track?: string) => {
  const value = norm(track);
  return value.includes("myth")
    ? 3
    : value.includes("hero")
      ? 2
      : value.includes("champion")
        ? 1
        : 0;
};
// Stats for a wishlist target, by item id.
//
// A saved wishlist is a trimmed copy - itemId, name, slot, drop, crafted, icon
// and nothing else - so a target that came from one carries no stats at all.
// Reading them off the target would have made this whole check a no-op for
// everyone who has saved a wishlist, which is most of the roster and was the
// raider who reported the problem. Look them up in the canonical lists instead.
const statsCache = new WeakMap<Data, Map<number, Item["secondaryStats"]>>();
const targetStats = (data: Data, target: Item) => {
  if ((target.secondaryStats || []).some((stat) => stat.value > 0)) return target.secondaryStats;
  let index = statsCache.get(data);
  if (!index) {
    index = new Map();
    for (const item of [
      ...Object.values(data.bis?.lists || {}).flatMap((list: any) => list.items || []),
      ...(data.seasonLoot?.items || []),
    ]) {
      if (!index.has(+item.itemId) && (item.secondaryStats || []).some((stat: any) => stat.value > 0))
        index.set(+item.itemId, item.secondaryStats);
    }
    statsCache.set(data, index);
  }
  return index.get(+target.itemId);
};
// The class tier item for a target's slot, which is what a conversion into tier
// produces. Looked up the same way isExplicitTierTarget does.
const tierIdForTargetSlot = (data: Data, c: Raider, target: Item) =>
  tierIdsForClass(
    data.auditActivity?.periodInfo?.current_season?.tier_items_by_slot,
    classIds[c.class],
  )[slot(target.slot)];
const catalyzedInSlot = (data: Data, c: Raider, target: Item) =>
  catalyzedCopy(c, target, targetStats(data, target), tierIdForTargetSlot(data, c, target));
const wearsItCatalyzed = (data: Data, c: Raider, target: Item, required: number) => {
  const worn = catalyzedInSlot(data, c, target);
  return Boolean(worn && currentSeasonTrackOrder(worn) >= required);
};
const targetSatisfiedAtTrack = (
  data: Data,
  c: Raider,
  target: Item,
  targetTrack: string,
) => {
  const required = trackValue(targetTrack),
    exact = c.equipment.find((item) => +item.itemId === +target.itemId),
    base = target.sourceItemId
      ? c.equipment.find((item) => +item.itemId === Number(target.sourceItemId))
      : undefined;
  // Rank the equipped copy off its bonus ids, not off `item.track`. That field
  // comes from a Wowhead tooltip, and Wowhead has no upgrade line at all for
  // the top of this season's track: every 344 item and the 341 "Ascendant
  // Venomforged" ones resolve to null, which scored them below Champion and
  // hid the fact that the raider already had the item. The bonus ids are on the
  // item itself, so this agrees with the overview instead of contradicting it.
  if (base && currentSeasonTrackOrder(base) >= required) return true;
  if (!exact && wearsItCatalyzed(data, c, target, required)) return true;
  if (!exact || currentSeasonTrackOrder(exact) < required) return false;
  if (!target.catalyst) return true;
  const desiredBase = data.seasonLoot?.items.find(
    (item) => +item.itemId === Number(target.sourceItemId),
  );
  return catalystStatsMatch(exact, desiredBase) === true;
};
const enchantSlots = new Set([
  "HEAD",
  "SHOULDER",
  "CHEST",
  "LEGS",
  "FEET",
  "FINGER_1",
  "FINGER_2",
  "MAIN_HAND",
]);
// `week` carries this raid week's homework: the droptimizer WoWAudit holds and
// the /simc capture the tier page needs. Both expire at Tuesday's reset, so
// "ran it once in week one" is not the same as done.
// The questions the Readiness page asks of every raider, one column each.
type CheckId = "sim" | "tier" | "enchants" | "gems" | "embellishments" | "gear";
type Check = { tone: "ok" | "warn" | "bad"; text: string; title: string };
function auditRaider(c: Raider, week: { sim?: SimFlag; snapshot?: any }) {
  const issues: {
    kind: CheckId | "paste";
    severity: "critical" | "warning";
    label: string;
    detail: string;
    item?: Item;
  }[] = [];
  const embellishments = c.equipment.filter((item) => item.embellished);
  if (embellishments.length < 2)
    issues.push({
      severity: "critical",
      kind: "embellishments",
        label: "Missing embellishment",
      detail: `${embellishments.length}/2 equipped · Add ${2 - embellishments.length} more`,
    });
  for (const item of c.equipment) {
    const enchants = (item as any).enchantments || [];
    const needsEnchant =
      enchantSlots.has(item.slot) ||
      (item.slot === "OFF_HAND" && item.isWeapon);
    if (needsEnchant && (item.itemLevel || 0) >= 279 && !enchants.length)
      issues.push({
        severity: "critical",
        kind: "enchants",
        label: "Missing enchant",
        detail: item.slot.replace("_", " "),
        item,
      });
    const permanent = enchants.filter(
      (e: any) => e.enchantment_slot?.type === "PERMANENT",
    );
    if (
      permanent.some(
        (e: any) => Number(e.display_string?.match(/Tier(\d+)/)?.[1] || 2) < 2,
      )
    )
      issues.push({
        severity: "warning",
        kind: "enchants",
        label: "Lower-tier enchant",
        detail:
          permanent[0]?.display_string?.replace(/\|A.*$/u, "") || item.slot,
        item,
      });
    const emptySockets = ((item as any).sockets || []).filter(
      (s: any) => !s.item?.id,
    );
    if (emptySockets.length)
      issues.push({
        severity: "critical",
        kind: "gems",
        label: "Empty socket",
        detail: `${item.slot.replace("_", " ")} · ${emptySockets.length} empty`,
        item,
      });
    const lowGems = ((item as any).sockets || []).filter(
      (s: any) =>
        s.item?.id &&
        !/^Flawless /u.test(s.item.name) &&
        !/ Diamond$/u.test(s.item.name),
    );
    if (lowGems.length)
      issues.push({
        severity: "warning",
        kind: "gems",
        label: "Lower-tier gem",
        detail: lowGems.map((s: any) => s.item.name).join(", "),
        item,
      });
  }
  const gems = c.equipment
    .flatMap((i: any) => i.sockets || [])
    .filter((s: any) => s.item?.id);
  if (gems.length && !gems.some((s: any) => / Diamond$/u.test(s.item.name)))
    issues.push({
      severity: "warning",
      kind: "gems",
        label: "Epic gem missing",
      detail: "No Eversong Diamond equipped",
    });
  const average = displayItemLevel(c.equipment);
  // Counted slots, not rows: c.equipment carries the shirt and tabard too, so
  // the old length check passed a raider with an empty slot as long as they
  // wore a shirt, and there is nothing to warn about when a two-hander leaves
  // the off-hand empty.
  const filled = filledSlotCount(c.equipment);
  if (filled < 16)
    issues.push({
      severity: "warning",
      kind: "gear",
        label: "Gear incomplete",
      detail: `${filled}/16 slots equipped`,
    });
  // A missing or stale droptimizer is not cosmetic: simFor drops last week's
  // numbers, so loot ranking silently falls back to item level for this raider.
  if (week.sim && week.sim.state !== "current")
    issues.push({
      kind: "sim",
      severity: week.sim.state === "changed" ? "warning" : "critical",
      label: week.sim.state === "none" ? "No sim" : week.sim.state === "outdated" ? "Sim expired at reset" : "Gear changed since the sim",
      detail: week.sim.title,
    });
  const capturedAt = week.snapshot?.capturedAt;
  if (!capturedAt)
    issues.push({
      severity: "warning",
      kind: "paste",
        label: "No /simc capture",
      detail: "Tier pieces, vault, crests and catalyst charges all unknown",
    });
  else if (isBeforeReset(capturedAt))
    issues.push({
      severity: "warning",
      kind: "paste",
        label: "/simc capture expired",
      detail: `Captured ${new Date(capturedAt).toLocaleDateString()} · vault and charges are last week's`,
    });
  return {
    c,
    issues,
    average,
    critical: issues.filter((i) => i.severity === "critical").length,
  };
}
function WowItem({ item, size = 44, noTooltip = false }: { item: Item; size?: number; noTooltip?: boolean }) {
  const bonus = item.bonusList?.length ? item.bonusList.join(":") : "",
    options = [
      bonus ? `bonus=${bonus}` : "",
      item.itemLevel ? `ilvl=${item.itemLevel}` : "",
    ].filter(Boolean),
    wowhead = `item=${item.itemId}${options.length ? `&${options.join("&")}` : ""}`;
  return (
    <a
      className="item-art"
      href={`https://www.wowhead.com/item=${item.itemId}${options.length ? `?${options.join("&")}` : ""}`}
      {...(noTooltip ? { "data-disable-wowhead-tooltip": "true", "aria-label": item.name } : { "data-wowhead": wowhead })}
      target="_blank" rel="noreferrer"
    >
      <img
        alt=""
        src={
          item.icon ||
          "https://wow.zamimg.com/images/wow/icons/large/inv_misc_questionmark.jpg"
        }
        width={size}
        height={size}
      />
    </a>
  );
}
// An icon with its own hover card. The open state lives here, not in App, so
// moving across the grid does not re-render the whole board; `card` is only
// called while open, so closed icons cost nothing.
function DropIcon({ item, className, card }: { item: Item; className: string; card: () => ReactNode }) {
  const [at, setAt] = useState<React.CSSProperties | null>(null),
    timer = useRef<number | undefined>(undefined),
    ref = useRef<HTMLSpanElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!at) return;
    const close = () => setAt(null),
      onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("keydown", onKey); };
  }, [at]);
  const open = () => {
      window.clearTimeout(timer.current);
      const box = ref.current?.getBoundingClientRect();
      if (!box) return;
      const width = 300;
      setAt({
        width,
        left: Math.max(8, Math.min(box.left, window.innerWidth - width - 16)),
        ...(box.bottom > window.innerHeight * 0.6 ? { bottom: window.innerHeight - box.top + 6 } : { top: box.bottom + 6 }),
      });
    },
    // A beat's grace, so the pointer can reach the report link in the card.
    closeSoon = () => { window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setAt(null), 140); };
  return (
    <span ref={ref} className={className} onMouseEnter={open} onMouseLeave={closeSoon} onFocus={open} onBlur={closeSoon}>
      <WowItem item={item} size={20} noTooltip />
      {at && createPortal(
        <div className="drop-card" role="tooltip" style={at} onMouseEnter={() => window.clearTimeout(timer.current)} onMouseLeave={closeSoon}>{card()}</div>,
        document.body,
      )}
    </span>
  );
}
// Items with a one-line note, for what is waiting in bags or the vault.
function ItemNotes({ items }: { items: { item: Item; note: string; tone?: string }[] }) {
  return <div className="bag-items">{items.map(({ item, note, tone }, index) => (
    <div key={index} className={tone || ""}>
      <WowItem item={item} size={34} />
      <span><strong>{item.name}</strong><small>{[note, slot(item.slot).replace("_", " ").toLowerCase(), trackBadge(item) || (item.itemLevel && `${item.itemLevel} ilvl`)].filter(Boolean).join(" · ")}</small></span>
    </div>
  ))}</div>;
}
// Every source below is a snapshot taken by a local npm script, so the board can
// look confidently wrong hours after the game state moved on. Show the age.
// The board never tells anyone to run a command — refreshing is the scheduled
// workflow's job. This only reports how old the numbers are.
function DataFreshness({ data, compact = false }: { data: Data; compact?: boolean }) {
  const sources = [
    { label: "Roster & gear", at: data.refreshedAt },
    { label: "WoWAudit activity", at: data.auditActivity?.fetchedAt },
    { label: "Raider.IO", at: data.raiderio?.fetchedAt },
  ];
  const stale = sources.filter((s) => ["stale", "old", "missing"].includes(ageClass(s.at))),
    sims = simStatus(data.sims),
    resetAt = lastWeeklyReset();
  return (
    <div className={`data-freshness ${stale.length ? "has-stale" : ""} ${compact ? "compact" : ""}`}>
      <div className="freshness-sources">
        <RefreshCw />
        {sources.map((source) => (
          <span
            className={`freshness-source ${ageClass(source.at)}`}
            key={source.label}
            title={`${source.label}\nCaptured ${source.at ? new Date(source.at).toLocaleString() : "never"}`}
          >
            <b>{source.label}</b>
            <em>{relativeAge(source.at)}</em>
          </span>
        ))}
        <span
          className={`freshness-source ${sims.expired > 0 ? "old" : sims.current > 0 ? "fresh" : "missing"}`}
          title={`Droptimizer sims\nValid for this raid week only (since ${resetAt.toLocaleString()}).\n${sims.current} current · ${sims.expired} expired at reset · ${sims.never} never simmed`}
        >
          <b>Sims</b>
          <em>{sims.current}/{sims.current + sims.expired + sims.never}</em>
        </span>
      </div>
      {(sims.expired > 0 || sims.current === 0) && (
        <p className="freshness-warning">
          <CircleAlert />
          {sims.expired > 0
            ? `${sims.expired} raider${sims.expired === 1 ? "'s sim" : "s' sims"} expired at Tuesday's reset and no longer count toward loot ranking.`
            : "No current droptimizer sims — loot ranking is falling back to item level."}{" "}
          Sims must be re-run each week after reset.
        </p>
      )}
      {stale.length > 0 && (
        <p className="freshness-warning">
          <CircleAlert />
          {stale.length === sources.length
            ? `Gear and activity are from ${relativeAge(sources[0].at)} — this board is a snapshot, not a live feed.`
            : `${stale.map((s) => s.label).join(" and ")} ${stale.length === 1 ? "is" : "are"} behind (${stale.map((s) => relativeAge(s.at)).join(", ")}).`}
        </p>
      )}
    </div>
  );
}
type Command = { id: string; label: string; hint: string; kind: string; run: () => void };
// Seven destinations plus 25 raiders plus 8 bosses is too much to put in a bar,
// and burying any of it in dropdowns trades discoverability for tidiness. A
// palette is how real products square that: everything stays one keystroke away.
function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [query, setQuery] = useState(""),
    [active, setActive] = useState(0),
    inputRef = useRef<HTMLInputElement>(null),
    listRef = useRef<HTMLDivElement>(null);
  const needle = norm(query),
    matches = (needle ? commands.filter((c) => norm(`${c.label} ${c.kind}`).includes(needle)) : commands).slice(0, 40);
  useEffect(() => { inputRef.current?.focus(); }, []);
  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, matches.length]);
  const choose = (command?: Command) => { if (command) { command.run(); onClose(); } };
  return (
    <div className="palette-backdrop" onClick={onClose} role="presentation">
      <div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Jump to"
        onClick={(event) => event.stopPropagation()}
      >
        <input
          ref={inputRef}
          value={query}
          placeholder="Jump to a view, raider, or boss…"
          aria-label="Jump to"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") onClose();
            else if (event.key === "ArrowDown") { event.preventDefault(); setActive((n) => Math.min(n + 1, matches.length - 1)); }
            else if (event.key === "ArrowUp") { event.preventDefault(); setActive((n) => Math.max(n - 1, 0)); }
            else if (event.key === "Enter") { event.preventDefault(); choose(matches[active]); }
          }}
        />
        <div className="palette-results" ref={listRef}>
          {matches.length === 0 && <p className="palette-empty">Nothing matches “{query}”.</p>}
          {matches.map((command, index) => (
            <button
              type="button"
              key={command.id}
              data-active={index === active}
              className={index === active ? "active" : ""}
              onMouseEnter={() => setActive(index)}
              onClick={() => choose(command)}
            >
              <span className="palette-kind">{command.kind}</span>
              <strong>{command.label}</strong>
              <em>{command.hint}</em>
            </button>
          ))}
        </div>
        <footer className="palette-foot">
          <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
          <span><kbd>↵</kbd> open</span>
          <span><kbd>esc</kbd> close</span>
        </footer>
      </div>
    </div>
  );
}
// One row in the wishlist picker. `pick` is exactly what gets saved.
// `show` is the item to look for in game, which for a catalyst pick is the base.
type PickOption = { pick: Item; show: Item; group: string; where: string; tags: string[]; taken?: boolean };
// Choosing one item for one slot. Full screen on a phone.
function WishlistPicker({ label, current, plain, catalyst, onPick, onClose }: {
  label: string;
  current: Item;
  plain: PickOption[];
  catalyst: PickOption[];
  onPick: (item: Item) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(""),
    [convert, setConvert] = useState(Boolean(current.catalyst) && catalyst.length > 0),
    box = useRef<HTMLDivElement>(null),
    close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // A phone keyboard would cover the list the moment it opened.
    if (window.matchMedia("(min-width: 700px)").matches) box.current?.querySelector("input")?.focus();
    else box.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { close.current(); return; }
      if (event.key !== "Tab" || !box.current) return;
      const stops = Array.from(box.current.querySelectorAll<HTMLElement>("button:not(:disabled),input")), first = stops[0], last = stops[stops.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = scroll;
      opener?.focus();
    };
  }, []);
  const options = convert ? catalyst : plain,
    found = options.filter((x) => matchesQuery(query, [x.pick.name, x.show.name, x.where, x.group, ...x.tags])),
    groups = [...new Set(found.map((x) => x.group))];
  return createPortal(
    <div className="picker-backdrop" role="presentation" onClick={onClose}>
      <div className="picker" role="dialog" aria-modal="true" aria-label={`Choose ${label}`} tabIndex={-1} ref={box} onClick={(event) => event.stopPropagation()}>
        <div className="picker-head">
          <h3>{label}</h3>
          <button type="button" className="picker-close" onClick={onClose}>Close</button>
        </div>
        {catalyst.length > 0 && <div className="picker-mode" role="group" aria-label="How you will use it">
          <button type="button" aria-pressed={!convert} onClick={() => setConvert(false)}>Wear as it drops</button>
          <button type="button" aria-pressed={convert} onClick={() => setConvert(true)}>Catalyze into tier</button>
        </div>}
        <label className="list-search picker-search">
          <Search aria-hidden="true" />
          <input type="search" value={query} placeholder={convert ? "Search the item you will catalyze" : "Search item, boss, or dungeon"} aria-label="Search items" onChange={(event) => setQuery(event.target.value)} />
        </label>
        <div className="picker-list">
          {!found.length && <p className="picker-empty">{query ? `Nothing matches “${query}”.` : "No items for this slot."}</p>}
          {groups.map((group) => <section key={group}>
            <h4>{group}</h4>
            {found.filter((x) => x.group === group).map((x) => {
              const chosen = samePick(x.pick, current);
              return <div className={`picker-row ${chosen ? "chosen" : ""}`} key={`${x.pick.itemId}-${x.pick.sourceItemId || 0}`}>
                <WowItem item={x.show} size={40} />
                <button type="button" disabled={x.taken} aria-pressed={chosen} onClick={() => onPick(x.pick)}>
                  <span><strong>{x.show.name}</strong><small>{x.where}</small></span>
                  <span className="picker-tags">{x.tags.map((tag) => <em key={tag} className={tag.startsWith("+") ? "gain" : ""}>{tag}</em>)}{chosen && <b>Your pick</b>}{x.taken && <em>In your other slot</em>}</span>
                </button>
              </div>;
            })}
          </section>)}
        </div>
      </div>
    </div>,
    document.body,
  );
}
type ListState = { query: string; sort: string; flipped: boolean };
type Sorts<T> = Record<string, { label: string; value: (row: T) => SortValue; desc?: boolean }>;
const EMPTY_LIST: ListState = { query: "", sort: "", flipped: false };
// One search and sort bar for every page. The text box keeps its own value and
// reports after a pause, because each report re-renders the whole board.
function ListControls({ state, onChange, sorts, standard, placeholder, shown, total }: {
  state: ListState;
  onChange: (next: Partial<ListState>) => void;
  sorts: Sorts<any>;
  standard: string;
  placeholder: string;
  shown: number;
  total: number;
}) {
  const [text, setText] = useState(state.query),
    report = useRef(onChange);
  report.current = onChange;
  useEffect(() => { setText(state.query); }, [state.query]);
  useEffect(() => {
    if (text === state.query) return;
    const timer = window.setTimeout(() => report.current({ query: text }), 150);
    return () => window.clearTimeout(timer);
  }, [text]);
  const descending = Boolean(sorts[state.sort]?.desc) !== state.flipped;
  return (
    <div className="list-controls" role="search">
      <label className="list-search">
        <Search aria-hidden="true" />
        <input type="search" value={text} placeholder={placeholder} aria-label={placeholder} onChange={(e) => setText(e.target.value)} />
      </label>
      <label className="list-sort">
        <span>Sort by</span>
        <select value={state.sort} onChange={(e) => onChange({ sort: e.target.value, flipped: false })}>
          <option value="">{standard}</option>
          {Object.entries(sorts).map(([id, sort]) => <option value={id} key={id}>{sort.label}</option>)}
        </select>
      </label>
      {state.sort && (
        <button type="button" onClick={() => onChange({ flipped: !state.flipped })} aria-label={`Reverse order, now ${descending ? "descending" : "ascending"}`} title="Reverse order">{descending ? "↓" : "↑"}</button>
      )}
      <span className="list-count" aria-live="polite">{shown === total ? `${total} shown` : `${shown} of ${total} shown`}</span>
      {(state.query || state.sort) && <button type="button" onClick={() => { setText(""); onChange(EMPTY_LIST); }}>Reset</button>}
    </div>
  );
}
// Whether a raider's sims can be trusted right now, shown next to their name.
type SimFlag = { state: "current" | "changed" | "outdated" | "none"; label: string; title: string; at: string | null };
function RaiderIdentity({
  c,
  spec,
  status = "Main",
  detail,
  compact = false,
  chip = false,
  sim,
}: {
  c: Raider;
  spec: string;
  status?: RosterStatus;
  detail?: string;
  compact?: boolean;
  chip?: boolean;
  sim?: SimFlag;
}) {
  const role = inferredRole(c);
  // Main is the default and every list is mostly Mains, so a chip on all three
  // would be noise that hides the two worth noticing.
  const showChip = chip && status !== "Main";
  return (
    <div
      className={`raider-identity ${status.toLowerCase()} ${compact ? "compact" : ""} ${showChip ? "has-chip" : ""}`}
      style={{ "--class": colors[c.class] } as React.CSSProperties}
      title={`${status} · ${role} · ${spec}`}
    >
      <span className="raider-portrait">
        <img src={specIconUrl(spec)} alt="" />
        <i className={`wow-role-icon ${role.toLowerCase()}`} aria-label={role} />
      </span>
      <span className="raider-copy">
        <strong>{c.name}</strong>
        {showChip && <em className={`roster-chip ${status.toLowerCase()}`}>{status.toUpperCase()}</em>}
        {detail && <small>{detail}</small>}
        {sim && sim.state !== "current" && <em className={`sim-flag ${sim.state}`} title={sim.title}>{sim.label}</em>}
      </span>
    </div>
  );
}
// Healers sim in QE Live, which WoWAudit does not hold, so their droptimizer
// lookup finds nothing and the item falls back to item level. If this character
// has a QE report for the spec and difficulty being asked about, use it. QE
// percentages are the same measure as a droptimizer's, and both expire at reset.
function qeSimFor(
  data: Data,
  c: Raider,
  item: Item,
  selectedDifficulty: Difficulty,
  selectedSpec: string,
  allowStale = false,
) {
  const report = data.qeReports?.[String(c.id)];
  if (!report || (!allowStale && isBeforeReset(report.capturedAt))) return null;
  // A report describes one spec. Do not lend its numbers to another.
  if (report.spec && norm(report.spec) !== norm(selectedSpec)) return null;
  const value = report.difficulties?.[selectedDifficulty]?.[String(item.itemId)];
  return Number.isFinite(Number(value)) ? Number(value) : null;
}
// WoWAudit files a wishlist per instance, and this used to pin instance 80 —
// The Venomous Abyss. Every sim for a boss in any other raid was therefore read
// as "no sim": The Tidebound Grotto is instance 81, already simmed on all three
// difficulties for the whole roster, and all of it was being thrown away, so
// Nymrissa's drops ranked on item level alone.
//
// Match the instance the boss actually belongs to. Fall back to the encounter
// name, then to the old pin, so a rename upstream degrades to today's behaviour
// rather than to nothing.
function simInstanceFor(entry: any, boss: Boss, data: Data) {
  const instances = entry?.instances || [],
    raidName = boss.raid || data.raid.raid;
  return (
    instances.find((x: any) => norm(x.name) === norm(raidName)) ||
    instances.find((x: any) =>
      (x.difficulties || []).some((d: any) =>
        (d.wishlist?.encounters || []).some((e: any) => norm(e.name) === norm(boss.name)),
      ),
    ) ||
    instances.find((x: any) => +x.id === 80)
  );
}
// Leave a trace for every /simc paste, so "he says he simmed and the board has
// nothing" is answerable. A failure is the case that matters and the case that
// currently records nothing: the snapshot is only written on success, and a
// client-side failure never reaches Apps Script at all. Send the export with a
// failure so the attempt can be reproduced.
//
// Never awaited and never allowed to throw. Diagnostics must not be able to
// break the thing they are diagnosing.
function logSimcAttempt(
  wishlistApiUrl: string,
  c: Raider,
  lootSpec: string,
  step: string,
  ok: boolean,
  detail = "",
  simc = "",
) {
  if (!wishlistApiUrl) return;
  try {
    void fetch(wishlistApiUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(signed({
        action: "logSimcAttempt",
        characterId: c.id, characterName: c.name, lootSpec,
        step, ok, detail: String(detail).slice(0, 500),
        ...(ok ? {} : { simc }),
      })),
    }).catch(() => {});
  } catch {
    /* diagnostics are best effort */
  }
}
// The pasted /simc stays in the box, the way Raidbots' own droptimizer keeps it.
// Re-pasting is the annoying part of re-simming, and someone who submits a stale
// export has made a normal mistake with a normal fix.
//
// Kept in this browser only, deliberately: the export is stored server-side too,
// but that copy is officer-gated because it names a character, realm and full
// gear, and doPost is public. Reading it back into a box anyone can see would
// undo that. This copy never leaves the machine that typed it.
function readCustomWishlists(): Record<number, Item[]> {
  try {
    const parsed = JSON.parse(localStorage.getItem("onlyflasks-custom-wishlists-v3") || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

const SIMC_DRAFT_KEY = "onlyflasks-simc-drafts-v1";
// A /simc export runs 10-45KB and localStorage is about 5MB, so keep only the
// few characters someone actually pilots rather than the whole roster.
const SIMC_DRAFT_LIMIT = 5;

function readSimcDrafts(): Record<string, string> {
  try {
    const parsed = JSON.parse(localStorage.getItem(SIMC_DRAFT_KEY) || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeSimcDraft(characterId: number, text: string) {
  const drafts = readSimcDrafts();
  if (text.trim()) drafts[String(characterId)] = text;
  else delete drafts[String(characterId)];
  // Most recent last, so the oldest fall off the front.
  const keys = Object.keys(drafts);
  for (const key of keys.slice(0, Math.max(0, keys.length - SIMC_DRAFT_LIMIT))) delete drafts[key];
  try {
    localStorage.setItem(SIMC_DRAFT_KEY, JSON.stringify(drafts));
  } catch {
    // Out of quota: drop everything but this one rather than losing the paste
    // in hand.
    try { localStorage.setItem(SIMC_DRAFT_KEY, JSON.stringify(text.trim() ? { [String(characterId)]: text } : {})); } catch { /* give up quietly */ }
  }
}

// A tab runs the JavaScript it loaded and nothing else, for as long as it is
// open. Deploying does not change that, and asset names are content-hashed so
// only index.html ever refreshes - which means someone who left the board open
// yesterday is pasting through yesterday's code and cannot tell.
//
// That is not hypothetical: a vault fix shipped, was verified live, and the next
// paste still went through the removed filter because the tab predated it. Hours
// went into proving the deployed code was right.
//
// import.meta.url is this bundle's own hashed filename, so comparing it to the
// one index.html currently points at says exactly whether this tab is stale.
const RUNNING_BUNDLE = String(import.meta.url || "").split("/").pop() || "";

async function deployedBundleDiffers(): Promise<boolean> {
  if (!RUNNING_BUNDLE) return false;
  try {
    const html = await (await fetch("./index.html", { cache: "no-store" })).text();
    const deployed = html.match(/assets\/(index-[A-Za-z0-9_-]+\.js)/)?.[1];
    return Boolean(deployed && deployed !== RUNNING_BUNDLE);
  } catch {
    // Offline or blocked: never claim staleness we cannot prove.
    return false;
  }
}
function simFor(
  data: Data,
  c: Raider,
  item: Item,
  boss: Boss,
  selectedDifficulty: Difficulty,
  selectedSpec = c.defaultSpec,
  // Only for views that print the sim's age beside it. Anything that ranks
  // people for loot must leave this off.
  allowStale = false,
) {
  // QE is the authoritative source for healers, so it outranks a droptimizer
  // rather than merely filling in for a missing one. A healer who also ran
  // Raidbots would otherwise be ranked on a number built for damage.
  if (inferredRole(c) === "Healer") {
    const healerScore = qeSimFor(data, c, item, selectedDifficulty, selectedSpec, allowStale);
    if (healerScore !== null) return healerScore;
  }
  const root = data.sims?.characters || [],
    entry = root.find((x: any) => +x.id === +c.id),
    instance = simInstanceFor(entry, boss, data),
    difficulty = instance?.difficulties?.find(
      (x: any) => x.difficulty === selectedDifficulty,
    ),
    encounter = difficulty?.wishlist?.encounters?.find(
      (x: any) => norm(x.name) === norm(boss.name),
    ),
    hit = encounter?.items?.find(
      (x: any) =>
        +(x.item_id ?? x.itemId ?? x.id) === +item.itemId ||
        norm(x.name ?? x.item_name) === norm(item.name),
    );
  const specName = selectedSpec.replace(new RegExp(`\\s+${c.class}$`, "i"), ""),
    reportIds = difficulty?.wishlist?.report_id,
    specReportId = reportIds?.[specName];
  // A droptimizer only describes the week it ran in. Gear, vault and crests all
  // move at Tuesday's reset, so last week's percentages rank people wrongly —
  // drop them rather than let a stale number decide who gets loot.
  if (!allowStale && isBeforeReset(difficulty?.wishlist?.updated_at?.[specName]))
    return qeSimFor(data, c, item, selectedDifficulty, selectedSpec, allowStale);
  const
    specScore = hit?.score_by_spec?.[specName]?.percentage,
    wishScore = hit?.wishes?.find(
      (wish: any) => norm(wish.specialization) === norm(specName),
    )?.percentage;
  for (const value of [specScore, wishScore]) {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  // Generic percentages belong to the spec that generated the report. Do not
  // leak them into a newly selected spec that has not been simulated yet.
  if (reportIds && !specReportId) return qeSimFor(data, c, item, selectedDifficulty, selectedSpec, allowStale);
  for (const k of [
    "upgrade_percentage",
    "item_percentage",
    "percentage",
    "relative_gain",
    "relative",
    "gain_percentage",
  ]) {
    const n = Number(hit?.[k]);
    if (Number.isFinite(n)) return n;
  }
  return qeSimFor(data, c, item, selectedDifficulty, selectedSpec, allowStale);
}
// WoWAudit's own notes on a simmed item: best in slot, outdated, and the report.
function wishFor(data: Data, c: Raider, item: Item, boss: Boss, selectedDifficulty: Difficulty, selectedSpec: string) {
  const entry = (data.sims?.characters || []).find((x: any) => +x.id === +c.id),
    wishlist = simInstanceFor(entry, boss, data)?.difficulties?.find((x: any) => x.difficulty === selectedDifficulty)?.wishlist,
    hit = wishlist?.encounters?.find((x: any) => norm(x.name) === norm(boss.name))?.items?.find((x: any) => +x.id === +item.itemId),
    specName = simSpecName(c, selectedSpec),
    details = wishDetails(hit, specName);
  return details && { ...details, reportId: String(wishlist?.report_id?.[specName] || "") };
}
// When the sims behind a raider's numbers were run, for the spec being shown.
function simRunAt(data: Data, c: Raider, selectedDifficulty: Difficulty, selectedSpec: string): string | null {
  const report = data.qeReports?.[String(c.id)];
  if (inferredRole(c) === "Healer" && report && (!report.spec || norm(report.spec) === norm(selectedSpec)))
    return report.capturedAt || null;
  const entry = (data.sims?.characters || []).find((x: any) => +x.id === +c.id),
    stamps = (entry?.instances || [])
      .map((x: any) => x.difficulties?.find((d: any) => d.difficulty === selectedDifficulty)?.wishlist?.updated_at?.[simSpecName(c, selectedSpec)])
      .filter(Boolean)
      .sort();
  return stamps[stamps.length - 1] || null;
}
function targetSatisfactionReason(data: Data, c: Raider, entry: any, selectedDifficulty: Difficulty, selectedSpec: string) {
  const required = selectedDifficulty === "mythic" ? 3 : selectedDifficulty === "heroic" ? 2 : 1;
  if (entry.target?.crafted && entry.exact && !entry.suboptimal && currentSeasonCraftOrder(entry.current) >= required) return "bis";
  const
    currentOrder = currentSeasonTrackOrder(entry.current);
  if (entry.exact && !entry.suboptimal && currentOrder >= required) return "bis";
  // Converted through the Catalyst. It is the BiS item, so it answers like one.
  if (entry.catalyzed && currentOrder >= required) return "bis";
  if (!entry.exact && currentOrder > required) return "higher";
  if (!entry.inRaid) return null;
  const simulatedGain = simFor(data, c, entry.source.item, entry.source.raidBoss, selectedDifficulty, selectedSpec);
  return simulatedGain !== null && simulatedGain <= 0 ? "sim" : null;
}
const targetSatisfiedAtDifficulty = (data: Data, c: Raider, entry: any, selectedDifficulty: Difficulty, selectedSpec: string) =>
  Boolean(targetSatisfactionReason(data, c, entry, selectedDifficulty, selectedSpec));
// Apps Script answers with an HTML page, not JSON, whenever Google turns the
// request away before the script runs: a momentary 500, the simultaneous-
// execution limit, a sign-in interstitial. Calling .json() on that throws
//
//   Unexpected token '<', "<!DOCTYPE "... is not valid JSON
//
// which names neither the call that failed nor the reason, and in the sim path
// it killed a run whose sims had already finished - the error escaped the retry
// loop that existed precisely for this. Read the body once, say what came back,
// and mark the cases worth retrying.
class ApiError extends Error {
  transient: boolean;
  constructor(message: string, transient: boolean) {
    super(message);
    this.name = "ApiError";
    this.transient = transient;
  }
}
const isTransient = (error: unknown) => error instanceof ApiError && error.transient;
// Apps Script answers /exec with a 302, and a 302 turns a POST into a GET.
// Normally that redirect lands on the finished result; when it resolves back to
// the script instead, doGet answers, and its board payload is { ok: true,
// wishlists, ... } - no snapshot, no error. A write that gets this back was
// never run at all, which is a different thing from a write that failed.
function servedByBoardRead(result: any) {
  return Boolean(result && result.ok && !result.error && (result.wishlists || result.simcSnapshots));
}
// Two shapes, one cause: the POST never reached doPost. Google's redirect hop
// either answered it with the board read, or 404'd with a web page - and both
// mean the write did not run, which is what makes retrying free. Anything that
// did reach the script (a real error, a rejection) is returned untouched for the
// caller to report; retrying those would be how a double submit happens.
async function postAction(url: string, payload: any, what: string) {
  const send = () => fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(signed(payload)),
  });
  let result: any, unreached: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((resolve) => window.setTimeout(resolve, attempt * 1500));
    try {
      result = await readJson(await send(), what);
    } catch (error) {
      if (!isTransient(error)) throw error;
      unreached = error;
      continue;
    }
    if (!servedByBoardRead(result)) return result;
    unreached = undefined;
  }
  if (unreached) throw unreached;
  return result;
}
const REDIRECTED_POST = "Google kept answering with the board's own data instead of running the request, so nothing was saved. Your paste is fine - wait a moment and submit it again.";
async function readJson(response: Response, what: string) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    const html = /^\s*(<!DOCTYPE|<html)/iu.test(text);
    // 5xx and 429 are Google being busy; an HTML body means it never reached the
    // script at all. Both come good on their own, so they are worth another go.
    const transient = html || response.status === 429 || response.status >= 500;
    throw new ApiError(
      html
        ? `${what}: Google returned a web page instead of data (HTTP ${response.status}) - the script was not reached. This usually clears on its own; if it keeps happening, sign out of any extra Google accounts in this browser, or open the board in a private window.`
        : `${what}: the reply was not JSON (HTTP ${response.status}): ${text.slice(0, 120)}`,
      transient,
    );
  }
}

// Officers only: everyone's personal link, and the lock that makes links matter.
// Links are never shown on screen, because officers stream and share screens.
function RaiderLinks({ url, site, raiders, onLock }: { url: string; site: string; raiders: Raider[]; onLock: (locked: boolean) => void }) {
  const [keys, setKeys] = useState<Record<number, string> | null>(null),
    [locked, setLocked] = useState(false),
    [workerReady, setWorkerReady] = useState(false),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    // The button last used, and the one waiting for a second click.
    [done, setDone] = useState(""),
    [confirming, setConfirming] = useState("");
  const call = async (name: string, payload: any) => {
    setBusy(name);
    setError("");
    try {
      const reply = await postAction(url, payload, payload.action);
      if (servedByBoardRead(reply)) throw new Error("Google did not run that. Try again in a moment.");
      if (!reply.ok) throw new Error(readIdentity(reply).state === "unsupported"
        ? "Personal links need the new Google script, which is not deployed yet."
        : reply.error || "That did not work.");
      return reply;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That did not work.");
      return null;
    } finally {
      setBusy("");
      setConfirming("");
    }
  };
  const load = async () => {
    const reply = await call("load", { action: "getRaiderLinks", characters: raiders.map((c) => ({ id: c.id, name: c.name })) });
    if (!reply?.links) return;
    setKeys(Object.fromEntries(reply.links.map((link: any) => [link.characterId, link.key])));
    setLocked(Boolean(reply.raiderLock));
    setWorkerReady(Boolean(reply.workerReady));
  };
  const copy = async (c: Raider, key: string) => {
    const link = personalLink(site, key);
    try {
      await navigator.clipboard.writeText(link);
      setDone(`copy-${c.id}`);
      window.setTimeout(() => setDone((current) => (current === `copy-${c.id}` ? "" : current)), 2500);
    } catch {
      window.prompt(`${c.name}'s personal link. Copy it from here:`, link);
    }
  };
  const replace = async (c: Raider) => {
    const reply = await call(`replace-${c.id}`, { action: "resetRaiderLink", characterId: c.id });
    if (!reply?.key) return;
    setKeys((current) => ({ ...current, [c.id]: reply.key }));
    setDone(`replace-${c.id}`);
  };
  const lock = async (next: boolean) => {
    const reply = await call("lock", { action: "setRaiderLock", locked: next });
    if (!reply) return;
    setLocked(Boolean(reply.raiderLock));
    onLock(Boolean(reply.raiderLock));
  };
  return (
    <details className="roster-control raider-links" onToggle={(e) => { if (e.currentTarget.open && !keys && !busy) void load(); }}>
      <summary>
        <span>
          <b>Personal links</b>
          <small>One private link per raider. It opens their own wishlist.</small>
        </span>
        <ChevronDown />
      </summary>
      {error && <p className="links-error" role="alert">{error} {!keys && <button type="button" onClick={() => void load()}>Try again</button>}</p>}
      {busy === "load" && <p role="status">Getting everyone's link…</p>}
      {keys && <>
        <div className={`links-lock ${locked ? "on" : ""}`}>
          <p>
            <b>{locked ? "Locked: raiders need their link to save" : "Unlocked: anyone can change any wishlist"}</b>
            <span>{locked ? "To fix someone's wishlist, open their link in a private window."
              : !workerReady ? "You can't lock yet. Healer sims need their own key first, or they would stop saving."
              : "Send everyone their link first. After you lock, raiders without one can't save."}</span>
          </p>
          {confirming === "lock"
            ? <span className="links-confirm">
                <button type="button" className="strong" disabled={Boolean(busy)} onClick={() => void lock(!locked)}>{locked ? "Yes, unlock" : "Yes, lock it"}</button>
                <button type="button" onClick={() => setConfirming("")}>Cancel</button>
              </span>
            : <button type="button" disabled={Boolean(busy) || (!locked && !workerReady)} onClick={() => setConfirming("lock")}>{busy === "lock" ? "Saving…" : locked ? "Unlock" : "Lock"}</button>}
        </div>
        <ul>
          {[...raiders].sort((x, y) => x.name.localeCompare(y.name, undefined, { sensitivity: "base" })).filter((c) => keys[c.id]).map((c) => (
            <li key={c.id}>
              <strong style={{ color: colors[c.class] }}>{c.name}</strong>
              {confirming === `replace-${c.id}` ? <>
                <em>Their old link stops working.</em>
                <button type="button" className="strong" disabled={Boolean(busy)} onClick={() => void replace(c)}>Replace</button>
                <button type="button" onClick={() => setConfirming("")}>Cancel</button>
              </> : <>
                {done === `replace-${c.id}` && <em role="status">New link ready. Copy it.</em>}
                <button type="button" aria-label={`Copy ${c.name}'s link`} onClick={() => void copy(c, keys[c.id])}>{done === `copy-${c.id}` ? "Copied" : "Copy link"}</button>
                <button type="button" aria-label={`Replace ${c.name}'s link`} disabled={Boolean(busy)} onClick={() => setConfirming(`replace-${c.id}`)}>{busy === `replace-${c.id}` ? "Replacing…" : "Replace"}</button>
              </>}
            </li>
          ))}
        </ul>
      </>}
    </details>
  );
}

export default function App() {
  const simResumeAttempted = useRef(false);
  // True while the poll below is watching a droptimizer it has seen pending, so
  // it can tell "settled just now" from "there was never anything to settle".
  const watchedPendingSim = useRef(false);
  const [data, setData] = useState<Data | null>(null),
    [liveSims, setLiveSims] = useState<any>(null),
    [onlyProblems, setOnlyProblems] = useState(false),
    [openRaiders, setOpenRaiders] = useState<Set<number>>(() => new Set()),
    // Search and sort, remembered per page while the board is open.
    [lists, setLists] = useState<Partial<Record<View, ListState>>>({}),
    // null is every boss at once, which is where Loot decisions opens.
    [bossIndex, setBoss] = useState<number | null>(null),
    [difficulty, setDifficulty] = useState<Difficulty>(
      () =>
        (localStorage.getItem("onlyflasks-difficulty") as Difficulty) ||
        "mythic",
    ),
    [view, setView] = useState<View>(viewFromHash),
    [open, setOpen] = useState(false),
    [rosterStatuses, setRosterStatuses] = useState<
      Record<number, RosterStatus>
    >({}),
    [specs, setSpecs] = useState<Record<number, string>>(() =>
      JSON.parse(localStorage.getItem("onlyflasks-board-specs-v2") || "{}"),
    ),
    [customWishlists, setCustomWishlists] = useState<Record<number, Item[]>>(
      () =>
        JSON.parse(
          localStorage.getItem("onlyflasks-custom-wishlists-v3") || "{}",
        ),
    ),
    // What the guild's sheet holds, so the page can say what is still unsaved.
    [sharedWishlists, setSharedWishlists] = useState<Record<number, Item[]>>({}),
    [pickingSlot, setPickingSlot] = useState<number | null>(null),
    [simcSnapshots, setSimcSnapshots] = useState<Record<number, any>>({}),
    [specSaveError, setSpecSaveError] = useState(""),
    [staleSimsError, setStaleSimsError] = useState(""),
    [staleBuild, setStaleBuild] = useState(false),
    [pendingSims, setPendingSims] = useState<Record<string, any[]>>({}),
    [qeLink, setQeLink] = useState(""),
    [qeLinkState, setQeLinkState] = useState<"idle" | "saving" | "error" | "saved">("idle"),
    [qeLinkMessage, setQeLinkMessage] = useState(""),
    [simcLog, setSimcLog] = useState<any[] | null>(null),
    [simcLogState, setSimcLogState] = useState<"idle" | "loading" | "error">("idle"),
    [simcLogError, setSimcLogError] = useState(""),
    [simcLogFailedOnly, setSimcLogFailedOnly] = useState(false),
    [simcExport, setSimcExport] = useState<any>(null),
    [simcExportState, setSimcExportState] = useState<"idle" | "loading" | "error">("idle"),
    [simcExportError, setSimcExportError] = useState(""),
    [simcExportCopied, setSimcExportCopied] = useState<"" | "copied" | "failed">(""),
    [qeReports, setQeReports] = useState<Record<string, any>>({}),
    [qeQueue, setQeQueue] = useState<Record<string, any>>({}),
    // Which character the wishlist panel is on. Persisted, because resetting to
    // data.characters[0] on every reload meant a raider came back to someone
    // else's empty panel - and it made keeping the pasted /simc pointless, since
    // the box you returned to was never the box you pasted into.
    [wishlistCharacter, setWishlistCharacter] = useState<number | null>(() => {
      const stored = Number(localStorage.getItem("onlyflasks-wishlist-character") || "");
      return Number.isFinite(stored) && stored > 0 ? stored : null;
    }),
    [wishlistApiUrl, setWishlistApiUrl] = useState(""),
    // Who this browser's personal link belongs to, and how checking it went.
    [linked, setLinked] = useState<LinkedRaider | null>(readLinkedRaider),
    [linkState, setLinkState] = useState<"idle" | "checking" | "unknown" | "unsupported" | "unreachable">(
      () => (localStorage.getItem(NEW_RAIDER_KEY) ? "checking" : "idle")),
    [linksOpened, setLinksOpened] = useState(0),
    // null until the script says. Not knowing must never show the picker.
    [raiderLock, setRaiderLock] = useState<boolean | null>(null),
    [siteUrl, setSiteUrl] = useState(""),
    [saveError, setSaveError] = useState(""),
    [officerUnlocked, setOfficerUnlocked] = useState(false),
    [officerPrompt, setOfficerPrompt] = useState(false),
    [officerPassphrase, setOfficerPassphrase] = useState(""),
    [officerError, setOfficerError] = useState(""),
    [officerBusy, setOfficerBusy] = useState(false),
    [rosterSaveState, setRosterSaveState] = useState<
      "idle" | "saving" | "saved" | "error"
    >("idle"),
    [syncState, setSyncState] = useState<
      "idle" | "loading" | "saving" | "saved" | "error"
    >("idle"),
    [loadError, setLoadError] = useState(""),
    [reloadToken, setReloadToken] = useState(0),
    [paletteOpen, setPaletteOpen] = useState(false),
    [simcText, setSimcText] = useState(""),
    [simState, setSimState] = useState<SimState>("idle"),
    [simMessage, setSimMessage] = useState(""),
    [simReports, setSimReports] = useState<SimReport[]>([]);
  useEffect(() => {
    let cancelled = false;
    setLoadError("");
    fetch("./loot-data.json", { cache: "no-store" })
      .then((r) => {
        if (!r.ok) throw new Error(`loot-data.json returned HTTP ${r.status}`);
        return r.json();
      })
      .then((payload) => { if (!cancelled) setData(payload); })
      .catch((error) => {
        console.error(error);
        // Without this the app sat on the loading message forever.
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Could not load the board data.");
      });
    return () => { cancelled = true; };
  }, [reloadToken]);
  useEffect(() => {
    const onHashChange = () => {
      // A personal link pasted into a tab that already has the board open.
      if (takeKeyFromUrl()) setLinksOpened((n) => n + 1);
      setView(viewFromHash());
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((wasOpen) => !wasOpen);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      // Never steal a digit from someone filling in the SimC box or a picker.
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if (event.key === "/") { event.preventDefault(); setPaletteOpen(true); return; }
      const index = Number(event.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < NAV_TABS.length) setView(NAV_TABS[index].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (viewFromHash() !== view) window.location.hash = `#/${view}`;
  }, [view]);
  // Ask whose link this is. A link just opened is checked before it replaces the
  // one already saved; a saved one is checked again on each visit, because an
  // officer may have replaced it.
  useEffect(() => {
    if (!wishlistApiUrl) return;
    const fresh = localStorage.getItem(NEW_RAIDER_KEY) || "",
      raiderKey = fresh || localStorage.getItem(RAIDER_KEY) || "";
    if (!raiderKey) return;
    let cancelled = false;
    if (fresh) setLinkState("checking");
    void (async () => {
      let answer: ReturnType<typeof readIdentity>;
      try {
        answer = readIdentity(await postAction(wishlistApiUrl, { action: "whoAmI", raiderKey }, "whoAmI"));
      } catch {
        answer = { state: "unreachable" };
      }
      if (cancelled) return;
      if (answer.state === "known") {
        localStorage.setItem(RAIDER_KEY, raiderKey);
        localStorage.setItem(LINKED_RAIDER, JSON.stringify(answer.raider));
        if (fresh) {
          localStorage.removeItem(NEW_RAIDER_KEY);
          localStorage.setItem("onlyflasks-wishlist-character", String(answer.raider.id));
          setWishlistCharacter(answer.raider.id);
          setPickingSlot(null);
          setSimcText(readSimcDrafts()[String(answer.raider.id)] || "");
        }
        setLinked(answer.raider);
        setLinkState("idle");
      } else if (answer.state === "unknown") {
        localStorage.removeItem(NEW_RAIDER_KEY);
        if (!fresh) {
          localStorage.removeItem(RAIDER_KEY);
          localStorage.removeItem(LINKED_RAIDER);
          setLinked(null);
        }
        setLinkState("unknown");
      // A saved link that cannot be checked right now is still theirs.
      } else setLinkState(fresh ? answer.state : "idle");
    })();
    return () => { cancelled = true; };
  }, [wishlistApiUrl, linksOpened]);
  useEffect(() => {
    if (liveSims) setData((current) => current ? { ...current, sims: liveSims } : current);
  }, [liveSims]);
  useEffect(() => {
    setData((current) => (current ? { ...current, qeReports } : current));
  }, [qeReports]);
  // A queued QE run lands in well under a minute, but nothing pushes that back
  // to the page, so the panel used to sit there telling the healer to reload —
  // which reads as a hang however fast the run actually was. Poll while a job is
  // in flight and let the difficulty tiles fill themselves in.
  //
  // Depend on the boolean, not on qeQueue: polling replaces that object every
  // tick, so an effect keyed on it would tear down and restart its own timer.
  const qeWaiting = Object.values(qeQueue).some(
    (job: any) => job?.state === "pending" || job?.state === "running",
  );
  // Same reasoning for droptimizers. A sim outlives the tab that started it -
  // that is what the 5-minute drain trigger is for - so the page has to be
  // willing to hear about one it did not submit, on a reload or in another
  // browser. Without this the panel showed whatever was true at page load,
  // forever, and the only way to learn a sim had landed was to reload and look.
  const simsWaiting = Object.values(pendingSims).some((jobs: any) =>
    (jobs || []).some((job: any) => job?.state === "pending"),
  );
  const waitingOnWork = qeWaiting || simsWaiting;
  useEffect(() => {
    if (!wishlistApiUrl || !waitingOnWork) return;
    let stopped = false;
    const startedAt = Date.now(),
      timer = setInterval(async () => {
        // Give up eventually rather than polling a wedged job forever; the
        // panel still shows whatever state the queue last reported. Twelve
        // minutes, not six: a stranded droptimizer is finished by the drain
        // trigger, which only wakes every five, so a shorter window could stop
        // watching in the gap between two of its ticks and never see the row
        // settle. Nothing is polled for twelve minutes in the normal case -
        // both flags clear the moment the work lands, and the effect tears its
        // own timer down when they do.
        if (stopped || Date.now() - startedAt > 720000) { clearInterval(timer); return; }
        try {
          const payload = await readJson(await fetch(wishlistApiUrl, { cache: "no-store" }), "The board");
          if (stopped || !payload.ok) return;
          setQeQueue(payload.qeQueue || {});
          setPendingSims(payload.pendingSims || {});
          setQeReports(payload.qeReports || {});
          const stillPending = Object.values(payload.pendingSims || {}).some((jobs: any) =>
            (jobs || []).some((job: any) => job?.state === "pending"),
          );
          if (stillPending) watchedPendingSim.current = true;
          else if (watchedPendingSim.current) {
            watchedPendingSim.current = false;
            // The row settling is only half the answer. What the sim actually
            // produced lives in WoWAudit, and the board reads that live exactly
            // once, at page load - so without this the panel would say "done"
            // over numbers from before the sim ran, which is the version of
            // "did it go through" that is worth least.
            try {
              const sims = await readJson(await fetch(wishlistApiUrl, {
                method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
                body: JSON.stringify({ action: "getWowauditSims" }), cache: "no-store",
              }), "getWowauditSims");
              if (!stopped && sims.ok && sims.sims) setLiveSims(sims.sims);
            } catch { /* the numbers keep until the next load; the state is still right */ }
          }
        } catch {
          // A dropped poll is not worth surfacing — the next tick retries.
        }
      }, 5000);
    return () => { stopped = true; clearInterval(timer); };
    // The booleans, never the objects they came from: every tick replaces
    // qeQueue and pendingSims wholesale, so an effect keyed on those would tear
    // down and restart its own timer forever.
  }, [wishlistApiUrl, waitingOnWork]);
  useEffect(() => {
    fetch("./app-config.json", { cache: "no-store" })
      .then((r) => r.json())
      .then(async (config) => {
        const url = String(config.wishlistApiUrl || "").trim();
        setWishlistApiUrl(url);
        setSiteUrl(String(config.siteUrl || "").trim());
        if (!url) { setRaiderLock(false); return; }
        setSyncState("loading");
        const response = await fetch(url, { cache: "no-store" });
        const payload = await response.json();
        if (!payload.ok)
          throw new Error(payload.error || "Could not load shared wishlists");
        const lists: Record<number, Item[]> = {},
          sharedSpecs: Record<number, string> = {};
        for (const entry of payload.wishlists || []) {
          lists[+entry.characterId] = entry.wishlist || [];
          sharedSpecs[+entry.characterId] = entry.lootSpec;
        }
        // An explicit pick outranks the spec a wishlist happened to be saved
        // under, and both outrank anything cached in this browser.
        for (const [characterId, lootSpec] of Object.entries(payload.lootSpecs || {}))
          if (lootSpec) sharedSpecs[+characterId] = String(lootSpec);
        setRaiderLock(Boolean(payload.raiderLock));
        setRosterStatuses(payload.rosterStatuses || {});
        setSimcSnapshots(payload.simcSnapshots || {});
        setQeReports(payload.qeReports || {});
        setQeQueue(payload.qeQueue || {});
        // doGet has always carried this and the page has always dropped it, so
        // the "still running" panel was fed by exactly one writer: the QE poll
        // below, which only runs for healers. A DPS who pasted and reloaded got
        // an empty object and no sign their sims existed - which is the whole
        // reason PendingSims was moved out of localStorage in the first place.
        setPendingSims(payload.pendingSims || {});
        fetch(url, {
          method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "getWowauditSims" }),
        }).then((result) => result.json()).then((result) => {
          if (result.ok && result.sims) setLiveSims(result.sims);
          else throw new Error(result.error || "WoWAudit did not answer");
        }).catch((error) => {
          // Without this the board falls back to the sims committed in
          // loot-data.json - hours old, and every bit as confident-looking as
          // live ones. Loot gets handed out on those numbers, so say it.
          console.error(error);
          setStaleSimsError(String(error?.message || error));
        });
        // Merge, do not replace. The sheet is the truth for anyone who has
        // saved, but replacing wholesale also deleted an edit that had never
        // been saved - silently, on the next reload, with no way to notice.
        // Server wins where the server has a row; a local-only draft survives.
        setCustomWishlists((current) => ({ ...current, ...lists }));
        setSharedWishlists(lists);
        setSpecs((current) => ({ ...current, ...sharedSpecs }));
        localStorage.setItem(
          "onlyflasks-custom-wishlists-v3",
          JSON.stringify({ ...readCustomWishlists(), ...lists }),
        );
        localStorage.setItem(
          "onlyflasks-board-specs-v2",
          JSON.stringify({ ...specs, ...sharedSpecs }),
        );
        const officerToken =
          localStorage.getItem("onlyflasks-officer-session") || "";
        if (officerToken) {
          const verifyResponse = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify({
              action: "officerVerify",
              token: officerToken,
            }),
          });
          const verification = await verifyResponse.json();
          if (verification.ok && verification.authorized)
            setOfficerUnlocked(true);
          else localStorage.removeItem("onlyflasks-officer-session");
        }
        setSyncState("idle");
      })
      .catch((error) => {
        console.error(error);
        setSyncState("error");
      });
  }, []);
  useEffect(() => {
    (window as any).$WowheadPower?.refreshLinks();
  }, [data, bossIndex, difficulty, view, customWishlists]);
  const refreshLiveSims = async ({
    before,
    character,
    selectedSpec,
    attempts = 1,
    announce = true,
  }: {
    before?: Record<Difficulty, string>;
    character?: Raider;
    selectedSpec?: string;
    attempts?: number;
    announce?: boolean;
  } = {}) => {
    if (!wishlistApiUrl) return false;
    if (announce) {
      setSimState("refreshing");
      setSimMessage(before ? "Waiting for all three new WoWAudit reports…" : "Refreshing simulations from WoWAudit…");
    }
    try {
      for (let attempt = 0; attempt < attempts; attempt++) {
        const response = await fetch(wishlistApiUrl, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "getWowauditSims" }),
          cache: "no-store",
        });
        const result = await readJson(response, "getWowauditSims");
        if (!response.ok || !result.ok || !result.sims)
          throw new Error(result.error || `WoWAudit refresh failed (${response.status}).`);
        const fresh = !before || !character || !selectedSpec || allSimDifficultiesChanged(
          before,
          simFreshness(result.sims, character.id, simSpecName(character, selectedSpec)),
        );
        if (fresh) {
          setLiveSims(result.sims);
          if (announce) {
            setSimState("uploaded");
            setSimMessage("Normal, Heroic, and Mythic simulations are synchronized.");
          }
          localStorage.removeItem("onlyflasks-pending-sim-refresh-v1");
          return true;
        }
        if (attempt < attempts - 1)
          await new Promise((resolve) => window.setTimeout(resolve, 5000));
      }
      if (announce) {
        setSimState("stale");
        setSimMessage("Raidbots finished, but WoWAudit still has the previous reports. Retry refresh—do not rerun the sims.");
      }
      return false;
    } catch (error) {
      if (announce) {
        setSimState("stale");
        setSimMessage(error instanceof Error ? `${error.message} Retry refresh—your completed sims are safe.` : "Refresh failed. Retry without rerunning sims.");
      }
      return false;
    }
  };
  // The one raider this browser is for, officers included. To fix somebody
  // else's list, an officer opens that raider's link.
  const ownId = linked && data?.characters.some((c) => c.id === linked.id) ? linked.id : null,
    // Locked, with no link: there is no wishlist to open.
    needsLink = raiderLock !== false && !ownId;
  // A tab opened before the lock went on would go on offering everybody, so ask
  // again whenever the wishlist is opened.
  useEffect(() => {
    if (!wishlistApiUrl || view !== "wishlist" || raiderLock !== false) return;
    let cancelled = false;
    postAction(wishlistApiUrl, { action: "whoAmI" }, "whoAmI")
      .then((reply) => { if (!cancelled && reply?.raiderLock) setRaiderLock(true); })
      .catch(() => { /* a save would still be refused */ });
    return () => { cancelled = true; };
  }, [wishlistApiUrl, view, raiderLock]);
  useEffect(() => {
    if (!wishlistApiUrl || !data || simResumeAttempted.current) return;
    let pending: any = null;
    try { pending = JSON.parse(localStorage.getItem("onlyflasks-pending-sim-refresh-v1") || "null"); } catch { /* ignore damaged local state */ }
    if (!pending?.before || !pending?.characterId || !pending?.selectedSpec) return;
    const character = data.characters.find((entry) => +entry.id === +pending.characterId);
    // Someone else's sim, started here before this browser had a link. The
    // script's own timer finishes it.
    if (!character || (ownId && character.id !== ownId)) return;
    simResumeAttempted.current = true;
    setWishlistCharacter(character.id);
    if (Array.isArray(pending.reportUrls))
      setSimReports(pending.reportUrls.map((report: any) => ({ ...report, state: "running" })));
    // Finish the upload, do not just watch for it.
    //
    // Raidbots keeps running after a refresh but the upload is driven from this
    // page, so a reload used to sit here polling WoWAudit for a report nobody
    // had pushed - it would never arrive, and the only way out was a button.
    // The reload already knows which sims are outstanding; ask for them.
    void (async () => {
      const jobs = (pending.reportUrls || []).filter((job: any) => job?.simId);
      for (const job of jobs) {
        try {
          const status = await postAction(wishlistApiUrl,
            { action: "checkDroptimizer", simId: job.simId, reportReady: false, upload: true,
              characterId: character.id, characterName: character.name, configurationName: "Single Target", replaceManualEdits: false },
            "checkDroptimizer");
          // A reply that never reached the script says nothing about the sim, so
          // leave the tile alone rather than marking a live run as failed.
          if (servedByBoardRead(status)) continue;
          setSimReports((reports) => reports.map((report) => report.difficulty === job.difficulty
            ? { ...report, state: status.ok && status.state === "uploaded" ? "uploaded" : status.ok && status.state === "running" ? "running" : "error", error: status.error }
            : report));
        } catch {
          // Still worth refreshing below: another difficulty may have landed,
          // and the 10-minute trigger is behind this either way.
        }
      }
      await refreshLiveSims({ before: pending.before, character, selectedSpec: pending.selectedSpec, attempts: 13 });
    })();
  }, [wishlistApiUrl, data]);
  // Cheap: one conditional GET of a small HTML file. Checked on load and every
  // ten minutes, so a tab left open overnight notices by morning.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      const stale = await deployedBundleDiffers();
      if (!cancelled && stale) setStaleBuild(true);
    };
    void check();
    const timer = window.setInterval(check, 600000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, []);
  // Restore the pasted export on a reload, for whichever character the panel
  // will land on - it resolves that inside JSX, so mirror the same fallback
  // here. Only fills an empty box, so it can never overwrite live typing.
  const panelCharacterId = ownId ?? wishlistCharacter ?? data?.characters?.[0]?.id ?? null;
  useEffect(() => {
    if (panelCharacterId === null) return;
    setSimcText((current) => current || readSimcDrafts()[String(panelCharacterId)] || "");
  }, [panelCharacterId]);
  // Every /simc paste and what became of it. Officer-gated, because an export
  // names a character, realm and full gear and doPost is public - so the board
  // reads it with the session it already holds, rather than sending anyone to a
  // terminal to answer "did he actually sim?".
  const simcExportRef = useRef<HTMLPreElement>(null);
  // Ctrl+A inside the export frame should take the export, not the whole board.
  // The frame is focusable, so this only fires once someone has clicked into it.
  const selectExportText = () => {
    const node = simcExportRef.current;
    if (!node) return;
    const range = document.createRange();
    range.selectNodeContents(node);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
  const copyExport = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setSimcExportCopied("copied");
    } catch {
      // Clipboard access can be refused outright. Select it instead, so Ctrl+C
      // still works and the button has not simply done nothing.
      selectExportText();
      setSimcExportCopied("failed");
    }
    window.setTimeout(() => setSimcExportCopied(""), 2500);
  };

  // The stored /simc behind a log row. Saving the export is only half of a
  // diagnostic - the log says which step broke, and this says what it broke on.
  //
  // Latest paste per character, not per row: a failure overwrites the export
  // too, so capturedAt is shown to make clear which paste this actually is.
  const loadSimcExport = async (characterId: number, characterName: string) => {
    const token = localStorage.getItem("onlyflasks-officer-session") || "";
    if (!wishlistApiUrl || !token) return;
    setSimcExportState("loading");
    setSimcExportError("");
    setSimcExportCopied("");
    setSimcExport({ characterName, pending: true });
    try {
      const payload = await readJson(await fetch(wishlistApiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "getSimcExport", token, characterId }),
      }), "getSimcExport");
      if (!payload.ok) throw new Error(payload.error || "Could not read the stored export.");
      setSimcExport(payload);
      setSimcExportState("idle");
    } catch (error) {
      setSimcExportState("error");
      setSimcExport(null);
      setSimcExportError(error instanceof Error ? error.message : "Could not read the stored export.");
    }
  };

  const loadSimcLog = async () => {
    const token = localStorage.getItem("onlyflasks-officer-session") || "";
    if (!wishlistApiUrl || !token) return;
    setSimcLogState("loading");
    setSimcLogError("");
    try {
      const payload = await readJson(await fetch(wishlistApiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action: "getSimcLog", token, limit: 100 }),
      }), "getSimcLog");
      if (!payload.ok) throw new Error(payload.error || "Could not read the paste log.");
      setSimcLog(payload.log || []);
      setSimcLogState("idle");
    } catch (error) {
      setSimcLogState("error");
      setSimcLogError(error instanceof Error ? error.message : "Could not read the paste log.");
    }
  };
  const officerLogin = async () => {
    if (!wishlistApiUrl || !officerPassphrase) return;
    setOfficerBusy(true);
    setOfficerError("");
    try {
      const response = await fetch(wishlistApiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "officerLogin",
          passphrase: officerPassphrase,
        }),
      });
      const payload = await readJson(response, "officerLogin");
      if (!payload.ok || !payload.token)
        throw new Error(payload.error || "Officer access failed");
      localStorage.setItem("onlyflasks-officer-session", payload.token);
      setOfficerPassphrase("");
      setOfficerPrompt(false);
      setOfficerUnlocked(true);
    } catch (error) {
      setOfficerError(
        error instanceof Error ? error.message : "Officer access failed",
      );
    } finally {
      setOfficerBusy(false);
    }
  };
  const saveRosterStatus = async (c: Raider, status: RosterStatus) => {
    const previous = rosterStatuses[c.id] || c.rosterStatus || "Main",
      next = { ...rosterStatuses, [c.id]: status };
    setRosterStatuses(next);
    setRosterSaveState("saving");
    try {
      const token = localStorage.getItem("onlyflasks-officer-session") || "";
      const response = await fetch(wishlistApiUrl, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({
          action: "setRosterStatus",
          token,
          characterId: c.id,
          characterName: c.name,
          status,
        }),
      });
      const payload = await readJson(response, "setRosterStatus");
      if (!payload.ok)
        throw new Error(payload.error || "Could not save roster status");
      setRosterSaveState("saved");
      window.setTimeout(() => setRosterSaveState("idle"), 1800);
    } catch (error) {
      setRosterStatuses((current) => ({ ...current, [c.id]: previous }));
      setRosterSaveState("error");
      if (String(error).toLowerCase().includes("expired")) {
        localStorage.removeItem("onlyflasks-officer-session");
        setOfficerUnlocked(false);
      }
    }
  };
  // What each raider actually plays, from their own /simc paste or the spec a
  // droptimizer was filed under. Only a fallback for the class/role guess - an
  // explicit pick in the dropdown still wins. Recomputed when the live WoWAudit
  // sims or a new snapshot arrive, which is exactly when the evidence changes.
  const playedSpecs = useMemo(() => {
    const result: Record<number, string> = {};
    if (!data) return result;
    for (const c of data.characters) {
      const found = playedSpec({
        availableSpecs: data.specs,
        className: c.class,
        snapshotSpec: simcSnapshots?.[c.id]?.spec || "",
        simmedSpecs: simmedSpecsOf((data.sims?.characters || []).find((x: any) => +x.id === +c.id)),
      });
      if (found) result[c.id] = found;
    }
    return result;
  }, [data, simcSnapshots]);
  const specFor = (c: Raider) => specs[c.id] || playedSpecs[c.id] || c.defaultSpec;
  // A report is filed under the spec that produced it, and simFor refuses to
  // read one filed under any other - correctly, a Frost player must not be
  // ranked on Blood numbers. But it refused silently, so three raiders in one
  // evening reported "my sim is not appearing" when it had uploaded fine and
  // the board was simply set to a different spec. Say which.
  const simmedElsewhere = (c: Raider) => {
    const chosen = specFor(c),
      actual = playedSpecs[c.id];
    return actual && chosen && actual !== chosen ? actual : "";
  };
  // A loot spec decides which sims the board reads, so it cannot live only in
  // the browser that picked it - two officers would rank the same raider off
  // different numbers and neither would see a difference. Update locally for
  // responsiveness, then write through so every browser agrees.
  const chooseSpec = async (c: Raider, lootSpec: string) => {
    const next = { ...specs, [c.id]: lootSpec };
    setSpecs(next);
    localStorage.setItem("onlyflasks-board-specs-v2", JSON.stringify(next));
    if (!wishlistApiUrl) return;
    try {
      const result = await postAction(wishlistApiUrl,
        { action: "setLootSpec", characterId: c.id, characterName: c.name, lootSpec },
        "setLootSpec");
      if (servedByBoardRead(result)) throw new Error(REDIRECTED_POST);
      if (!result.ok) throw new Error(result.error || "Could not save the loot spec.");
      setSpecSaveError("");
    } catch (error) {
      // Say so. A pick that silently failed to save is the divergence this is
      // meant to remove, wearing a friendlier face.
      setSpecSaveError(`${c.name}: loot spec saved in this browser only - ${error instanceof Error ? error.message : "the board could not reach the sheet"}`);
    }
  };
  const wishlistFor = (c: Raider) =>
    customWishlists[c.id] ||
    data?.bis.lists[specFor(c)]?.items ||
    [];
  // Every weapon, trinket and cantrip somebody still needs.
  const keyDrops = useMemo(() => {
    if (!data) return [];
    return data.raid.bosses
      .flatMap((boss, bossIndex) => {
        const expected = bossLevel(boss, difficulty, bossIndex),
          targetTrack = tracks[difficulty];
        return boss.items.flatMap((item) => {
          if (!isKeyItem(item)) return [];
          const everyone = data.characters
            .flatMap((c) => {
              const chosen = specFor(c),
                list = wishlistFor(c);
              const target = list.find(
                (t) =>
                  +t.itemId === +item.itemId ||
                  Number(t.sourceItemId) === +item.itemId ||
                  norm(t.name) === norm(item.name),
              );
              const sim = simFor(data, c, item, boss, difficulty, chosen);
              // A sim from this week is a claim on its own: a raider whose
              // wishlist names another trinket still gains from this one.
              if (!target && !(sim !== null && sim > 0 && itemEligibleForSpec(item, c, chosen)))
                return [];
              const cur = equipped(c, item, keptForOwnTargets(c, list));
              if (!stillNeeds({
                satisfied: !target || targetSatisfiedAtTrack(data, c, target, targetTrack),
                sim,
                wornCopy: c.equipment.find((i) => +i.itemId === +item.itemId),
                top: topItemLevel(boss, difficulty),
              }))
                return [];
              return [
                {
                  c,
                  // Everything worn in the slot group. Trinkets fill two slots and
                  // we cannot know which one they would swap, so show both.
                  worn: equippedGroup(c, item),
                  target,
                  sim,
                  ilvl: dropGain({ expected, worn: cur, itemId: item.itemId, top: topItemLevel(boss, difficulty) }),
                },
              ];
            })
            .sort((a, b) => {
              const ap = priorityValue(a.c, rosterStatuses),
                bp = priorityValue(b.c, rosterStatuses);
              return (
                ap - bp ||
                (a.sim !== null && b.sim === null
                  ? -1
                  : a.sim === null && b.sim !== null
                    ? 1
                    : a.sim !== null && b.sim !== null
                      ? b.sim - a.sim
                      : b.ilvl - a.ilvl)
              );
            });
          // Alts do not contest the raid team's loot, but when nobody on the
          // team needs a drop, an alt who does is the answer to who gets it.
          const team = everyone.filter((p) => !isAltRaider(p.c, rosterStatuses)),
            people = team.length ? team : everyone;
          return people.length
            ? [{ boss, bossIndex, item, people, expected, contested: team.length > 1 }]
            : [];
        });
      })
      .sort((a, b) => b.people.length - a.people.length);
    // playedSpecs belongs here even though nothing above names it: specFor falls
    // back to it, and it is what a fresh /simc paste changes. Left out, this list
    // keeps ranking people on the spec the board assumed before the paste.
  }, [data, specs, playedSpecs, difficulty, rosterStatuses, customWishlists]);
  if (loadError)
    return (
      <div className="board-status error" role="alert">
        <CircleAlert />
        <strong>Could not load the raid board</strong>
        <p>{loadError}</p>
        <p className="muted">
          The board reads a pre-built <code>loot-data.json</code>. If this keeps failing, run{" "}
          <code>npm run build:data</code> to regenerate it.
        </p>
        <button onClick={() => setReloadToken((n) => n + 1)}>
          <RefreshCw /> Try again
        </button>
      </div>
    );
  if (!data)
    return (
      <div className="board-status" role="status" aria-live="polite">
        <RefreshCw className="spin" />
        <strong>Loading the raid board…</strong>
        <p className="muted">Pulling roster, gear, sims, and loot tables.</p>
      </div>
    );
  const visualItems = new Map<number, Item>([
      ...(data.seasonLoot?.items || []),
      ...data.raid.bosses.flatMap((entry) => entry.items),
      ...Object.values(data.bis.lists).flatMap((entry) => entry.items),
    ].map((item) => [+item.itemId, item])),
    activityById = new Map(
      (data.auditActivity?.characters || []).map((x: any) => [+x.id, x.data]),
    ),
    simFlags = new Map(data.characters.map((c): [number, SimFlag] => {
      const spec = specFor(c), at = simRunAt(data, c, difficulty, spec);
      if (!at) return [c.id, { state: "none", label: "No sim", at, title: `No ${difficulty} sim for ${spec}.` }];
      if (isBeforeReset(at)) return [c.id, {
        state: "outdated", label: `Old sim · ${relativeAge(at)}`, at,
        title: `Simmed ${new Date(at).toLocaleString()}, before this week's reset. Not used to rank loot - they need to sim again.`,
      }];
      // Simmed this week, but WoWAudit says they have swapped gear since.
      const entry = (data.sims?.characters || []).find((x: any) => +x.id === +c.id),
        slots = inferredRole(c) === "Healer" && data.qeReports?.[String(c.id)] ? [] : [...new Set<string>((entry?.instances || []).flatMap((x: any) =>
          (x.difficulties?.find((d: any) => d.difficulty === difficulty)?.wishlist?.encounters || []).flatMap((e: any) =>
            (e.items || []).filter((item: any) => item.slot && wishDetails(item, simSpecName(c, spec))?.outdated).map((item: any) => String(item.slot).replace("_", " ")))))];
      return [c.id, slots.length
        ? { state: "changed", label: "Gear changed", at, title: `Simmed ${relativeAge(at)}, but their gear has changed since: ${slots.join(", ")}.` }
        : { state: "current", label: relativeAge(at) || "Current", at, title: `Simmed ${new Date(at).toLocaleString()}` }];
    })),
    audits = data.characters
      .map((c) => auditRaider(c, { sim: simFlags.get(c.id), snapshot: simcSnapshots[c.id] }))
      .sort(
        (a, b) =>
          b.critical - a.critical ||
          b.issues.length - a.issues.length ||
          a.c.name.localeCompare(b.c.name),
      ),
    paletteCommands: Command[] = [
      ...NAV_TABS.map((tab, index) => ({
        id: `view-${tab.id}`,
        label: tab.label,
        hint: `View · press ${index + 1}`,
        kind: "Go to",
        run: () => setView(tab.id),
      })),
      ...data.raid.bosses.map((raidBoss, index) => ({
        id: `boss-${index}`,
        label: raidBoss.name,
        hint: raidBoss.raid && raidBoss.raid !== data.raid.raid ? raidBoss.raid : `Boss ${index + 1} of ${data.raid.bosses.length}`,
        kind: "Boss",
        run: () => { setBoss(index); setView("bosses"); },
      })),
      // These open a wishlist, so only the ones this browser may open.
      ...data.characters.filter((c) => (ownId ? c.id === ownId : !needsLink)).map((c) => ({
        id: `raider-${c.id}`,
        label: c.name,
        hint: `${c.class} · ${specFor(c) || c.role}`,
        kind: "Raider",
        run: () => { setWishlistCharacter(c.id); setView("wishlist"); },
      })),
      ...(["normal", "heroic", "mythic"] as Difficulty[]).map((value) => ({
        id: `difficulty-${value}`,
        label: `Switch to ${value}`,
        hint: "Changes every difficulty-aware view",
        kind: "Difficulty",
        run: () => { setDifficulty(value); localStorage.setItem("onlyflasks-difficulty", value); },
      })),
    ],
    // Icons for bonus-roll wins the item lists do not picture.
    historyIcons = new Map<number, string>((data.lootHistory?.history_items || []).filter((row: any) => row.icon).map((row: any) => [+row.item_id, wowIcon(/_(\d{6,})$/.exec(row.icon)?.[1] || row.icon)])),
    tierAll = data.characters
      .map((c) => {
        const snapshot = simcSnapshots[c.id],
          snapshotBags: Item[] = snapshot?.bags || [],
          snapshotVault: Item[] = snapshot?.vault || [],
          catalystBalance = currentCatalystBalance(snapshot),
          catalystCharges = catalystBalance?.quantity ?? null,
          // The class's real tier ids, not whatever the wishlist happens to name.
          tierIds = tierIdsForClass(
            data.auditActivity?.periodInfo?.current_season?.tier_items_by_slot,
            classIds[c.class],
          ),
          tierIdSet = new Set(Object.values(tierIds).map(Number)),
          set = tierSetStatus<Item>({
            equipment: c.equipment,
            bags: snapshotBags,
            tierIds,
            charges: catalystCharges,
          }),
          { slots, trackMix, setBonus, reachable, reachableBonus, hiddenUpgrade, freePieces, catalysable } = set,
          equippedCount = set.pieces,
          storedCount = set.stored,
          readyCount = set.ready,
          waitingCount = set.waiting,
          missingCount = set.missing;
        return {
          // Spread the status verbatim so the row and the module agree on one
          // shape. Hand-listing fields silently dropped `pieces`, and every
          // backfarm number read zero because `undefined < 4` is false.
          ...set,
          c, equippedCount, storedCount, readyCount, waitingCount, missingCount,
          charges: catalystCharges || 0,
          catalystCharges,
          // Only meaningful when catalystCharges is null; every place that
          // renders a "?" needs to be able to say why.
          catalystUnknownReason: catalystCharges === null ? catalystUnknownReason(snapshot) : "",
          catalystId: catalystBalance?.id || null,
          // "since last paste" needs both ends. An unknown balance has no end to
          // subtract from, so there is no delta to show either.
          catalystDelta: catalystCharges !== null && snapshot?.previousCatalystCurrencies && Number.isFinite(Number(snapshot.previousCatalystCurrencies[String(catalystBalance.id)]))
            ? catalystCharges - Number(snapshot.previousCatalystCurrencies[String(catalystBalance.id)])
            : null,
          vaultTier: snapshotVault.filter((item) => tierIdSet.has(+item.itemId)),
          vaultCatalyst: snapshotVault.filter((item) => !tierIdSet.has(+item.itemId) && TIER_SLOT_SET.has(slot(item.slot))),
          vaultOther: snapshotVault.filter((item) => !tierIdSet.has(+item.itemId) && !TIER_SLOT_SET.has(slot(item.slot))),
          // null when the export carried no currency data at all — that is an
          // incomplete capture, not a character holding zero crests.
          crests: snapshot && hasCurrencyData(snapshot) ? {
            champion: Number(snapshot.upgradeCurrencies?.[MIDNIGHT_S2_CRESTS.champion] || 0),
            hero: Number(snapshot.upgradeCurrencies?.[MIDNIGHT_S2_CRESTS.hero] || 0),
            myth: Number(snapshot.upgradeCurrencies?.[MIDNIGHT_S2_CRESTS.myth] || 0),
          } : null,
          crestsMissing: Boolean(snapshot && !hasCurrencyData(snapshot)),
          // Bonus rolls left to spend; null when the paste did not say.
          bonusRoll: snapshot
            ? { ...bonusRollBalance(snapshot), name: BONUS_ROLL_CURRENCIES[String(bonusRollBalance(snapshot).id)]?.name || "Bonus roll" }
            : null,
          crestsEarned: {
            myth: crestsEarned(data.auditActivity?.crests?.[c.id], "Myth"),
            hero: crestsEarned(data.auditActivity?.crests?.[c.id], "Hero"),
            champion: crestsEarned(data.auditActivity?.crests?.[c.id], "Champion"),
          },
          crestCaps: Object.fromEntries(Object.entries(MIDNIGHT_S2_CRESTS).map(([key, id]) => [key, crestCap(
            data.auditActivity?.periodInfo?.current_season?.metadata, id, data.auditActivity?.periodInfo?.current_period,
          )])),
          snapshotAt: snapshot?.capturedAt || null,
        };
      })
      // Everyone short of 4PC first, closest to finishing at the top — 3 pieces
      // is the cheapest to close out. Finished players sink to the bottom.
      .sort(
        (a, b) =>
          Number(a.pieces >= 4) - Number(b.pieces >= 4) ||
          b.pieces - a.pieces ||
          a.c.name.localeCompare(b.c.name),
      ),
    readiness = audits.map((row) => {
      const { c, issues, average } = row, tier = tierAll.find((x) => x.c.id === c.id)!, flag = simFlags.get(c.id)!,
        from = (kind: CheckId, good: string, bad: (list: typeof issues) => string): Check => {
          // The sim and the /simc paste are one chore, so they share a column.
          const list = issues.filter((issue) => issue.kind === kind || (kind === "sim" && issue.kind === "paste"));
          return {
            tone: !list.length ? "ok" : list.some((issue) => issue.severity === "critical") ? "bad" : "warn",
            text: list.length ? bad(list) : good,
            title: list.map((issue) => `${issue.label}: ${issue.item ? `${issue.item.slot.replace("_", " ").toLowerCase()} (${issue.item.name})` : issue.detail}`).join("\n") || "Nothing to fix",
          };
        },
        critical = (list: typeof issues) => list.filter((issue) => issue.severity === "critical").length,
        missingOr = (word: string) => (list: typeof issues) => critical(list) ? `${critical(list)} missing` : word,
        captured = simcSnapshots[c.id]?.capturedAt,
        checks: Record<CheckId, Check> = {
          // When only one half is behind, say which one.
          sim: from("sim", flag.label, (list) => {
            const simLate = list.some((issue) => issue.kind === "sim"), pasteLate = list.some((issue) => issue.kind === "paste"),
              simAgo = relativeAge(flag.at || undefined) || "old";
            if (!simLate) return captured ? `Paste ${relativeAge(captured) || "old"}` : "No paste";
            if (flag.state === "changed") return pasteLate ? "Gear changed, old paste" : "Gear changed";
            if (!pasteLate) return flag.state === "none" ? "No sim" : `Sim ${simAgo}`;
            return flag.state === "none" ? (captured ? "No sim, old paste" : "None") : captured ? simAgo : `${simAgo}, no paste`;
          }),
          tier: tier.pieces >= 4
            ? { tone: "ok", text: "4/4", title: `${tier.pieces} tier pieces equipped` }
            : tier.verdict === "self"
              ? { tone: "warn", text: `${tier.pieces}/4`, title: isBeforeReset(captured)
                  ? `Could reach 4pc from bags or catalyst charges, going by a /simc paste from ${relativeAge(captured)}. Ask them to paste again.`
                  : "Can reach 4pc now from bags or catalyst charges" }
              : { tone: "bad", text: `${tier.pieces}/4`, title: tier.verdict === "charge" ? "Needs a catalyst charge or a drop" : "Needs a tier drop" },
          enchants: from("enchants", "Done", missingOr("Low rank")),
          gems: from("gems", "Done", missingOr("Improve")),
          embellishments: from("embellishments", "2/2", () => `${Math.min(c.equipment.filter((item) => item.embellished).length, 2)}/2`),
          gear: from("gear", String(average || "-"), () => `${average || "-"}, empty slot`),
        },
        weekly: any = activityById.get(+c.id) || {}, vault = weekly.vault_options || {},
        best = data.auditActivity?.periodInfo?.current_season?.metadata?.great_vault,
        vaults = [
          { label: "Raid", top: "Mythic", ...vaultRow(vault.raids, best?.raid) },
          { label: "Dungeons", top: "+10 or higher", ...vaultRow(vault.dungeons, best?.dungeon) },
          { label: "World", top: "tier 8 or higher", ...vaultRow(vault.world, best?.delve) },
        ];
      return {
        ...row, tier, checks, vaults,
        alt: isAltRaider(c, rosterStatuses),
        vaultSlots: vaults.reduce((sum, group) => sum + group.slots.length, 0),
        toFix: Object.values(checks).filter((check) => check.tone !== "ok").length,
      };
    }).sort((a, b) => Number(a.alt) - Number(b.alt) || b.toFix - a.toFix || a.c.name.localeCompare(b.c.name)),
    readinessTeam = readiness.filter((row) => !row.alt),
    navCounts: NavCounts = {
      contested: keyDrops.filter((x) => x.contested).length,
      notReady: readinessTeam.filter((row) => row.toFix).length,
      history: data.lootHistory?.history_items?.length || 0,
    },
    overviewSlots: KeyColumn[] = ["TRINKET", "MAIN_HAND", "OFF_HAND", "CANTRIP"],
    // Wishlist rows do not carry effect text, so a cantrip is recognised by the
    // raid drop it names. Effects on dungeon and crafted items are not recorded.
    raidItemById = new Map(data.raid.bosses.flatMap((x) => x.items).map((item) => [+item.itemId, item])),
    columnOf = (target: Item) => keyColumn(raidItemById.get(+target.itemId) || target),
    raidSources = data.raid.bosses.flatMap((raidBoss, bossOrder) =>
      raidBoss.items.map((item) => ({ item, raidBoss, bossOrder })),
    ),
    weeklyOverview = data.characters
      .map((c) => {
        const list = wishlistFor(c),
          // One-to-one, so two ring rows never point at the same ring.
          replacements = assignReplacements(c, list);
        const targets = list.flatMap((target, targetIndex) => {
          let source = raidSources.find(
            (x) =>
              +x.item.itemId === +target.itemId ||
              +x.item.itemId === Number(target.sourceItemId),
          );
          if (!source && isExplicitTierTarget(data, c, target))
            source = raidSources.find(
              (x) =>
                x.item.tierToken &&
                tokenFitsClass(x.item, c) &&
                slot(x.item.slot) === slot(target.slot),
            );
          const inRaid = Boolean(source);
          if (!source)
            source = {
              item: target,
              raidBoss: {
                name:
                  target.drop ||
                  target.source ||
                  target.sourceType ||
                  "Outside raid",
                items: [],
              },
              bossOrder: -1,
            };
          const exact = c.equipment.find(
              (item) => +item.itemId === +target.itemId,
            ),
            base = c.equipment.find(
              (item) => +item.itemId === Number(target.sourceItemId),
            ),
            // Converted rather than lost: the Catalyst keeps an item's stats,
            // so the BiS item is still being worn under a different id -
            // outside a tier slot as a reskin, in one as the tier piece.
            // Treated as the current item so the track bars, the badge and the
            // readiness count all agree that the slot is handled.
            catalyzedWorn = exact || base ? undefined : catalyzedInSlot(data, c, target),
            current = exact || (target.catalyst ? base : undefined) || catalyzedWorn,
            desiredBase = data.seasonLoot?.items.find(
              (item) => +item.itemId === Number(target.sourceItemId),
            ),
            catalystStatMatch =
              exact && target.catalyst
                ? catalystStatsMatch(exact, desiredBase)
                : null,
            seasonTrackOrder = currentSeasonTrackOrder(current);
          const state = !current
            ? "missing"
            : seasonTrackOrder === 3
              ? "myth"
              : seasonTrackOrder === 2
                ? "hero"
                : seasonTrackOrder === 1
                  ? "champion"
                  : target.crafted && exact
                    ? currentSeasonCraftOrder(current) > 0 ? "crafted" : "crafted-old"
                    : "missing";
          // Was: equippedInSlot[occurrence] — pairing ring target #2 with the
          // 2nd-best equipped ring. That named a ring the player is keeping
          // because it satisfies target #1. Ask the shared rule instead.
          const slotCurrent = replacements.get(targetIndex);
          return [
            {
              target,
              source,
              inRaid,
              current: current || slotCurrent,
              state,
              catalystReady: Boolean(!exact && base && target.catalyst),
              catalyzed: Boolean(catalyzedWorn),
              catalystStatMatch,
              suboptimal: Boolean(
                exact && target.catalyst && catalystStatMatch === false,
              ),
              exact: Boolean(exact),
            },
          ];
        });
        // Coverage counts only what the board argues about. `targets` stays whole,
        // because boss targets still plans around ordinary armor and tier.
        const keyTargets = targets.filter((x) => columnOf(x.target)),
          exactCount = targets.filter(
            (x) => x.exact && !x.suboptimal,
          ).length,
          mythCount = targets.filter((x) => x.state === "myth").length,
          heroCount = targets.filter((x) => x.state === "hero").length,
          championCount = targets.filter((x) => x.state === "champion").length,
          readiness = (["normal", "heroic", "mythic"] as Difficulty[]).reduce((result, selectedDifficulty) => {
            result[selectedDifficulty] = keyTargets.filter((entry) => targetSatisfiedAtDifficulty(data, c, entry, selectedDifficulty, specFor(c))).length;
            return result;
          }, {} as Record<Difficulty, number>);
        return { c, targets, keyTargets, exactCount, readiness, mythCount, heroCount, championCount };
      })
      .sort(
        (a, b) =>
          priorityValue(a.c, rosterStatuses) -
            priorityValue(b.c, rosterStatuses) ||
          a.c.name.localeCompare(b.c.name),
      ),
    // "Is our BiS covered" is a question about the raid team. An alt brought
    // for one fight answers it with targets nobody intends to fill, which drags
    // the percentage down and hides where the raid actually stands.
    countedOverview = weeklyOverview.filter((row) => !isAltRaider(row.c, rosterStatuses)),
    overviewInsights = (["normal", "heroic", "mythic"] as Difficulty[]).map((selectedDifficulty) => {
      const evaluated = countedOverview.flatMap((row) => row.keyTargets.map((entry) => ({
          reason: targetSatisfactionReason(data, row.c, entry, selectedDifficulty, specFor(row.c)),
        }))),
        total = evaluated.length,
        bis = evaluated.filter((x) => x.reason === "bis").length,
        higher = evaluated.filter((x) => x.reason === "higher").length,
        sim = evaluated.filter((x) => x.reason === "sim").length,
        satisfied = bis + higher + sim,
        complete = countedOverview.filter((row) => row.keyTargets.length > 0 && row.readiness[selectedDifficulty] === row.keyTargets.length).length;
      return { difficulty: selectedDifficulty, total, satisfied, complete, bis, higher, sim };
    }),
    bossClaimsFor = (rows: typeof weeklyOverview, raidBoss: Boss, bossOrder: number, selectedDifficulty: Difficulty, allowStale = false) => {
        const targetTrackOrder =
            selectedDifficulty === "mythic" ? 3 : selectedDifficulty === "heroic" ? 2 : 1,
          expected = bossLevel(raidBoss, selectedDifficulty, bossOrder);
        const wishlistClaims: any[] = rows.flatMap((row) =>
            row.targets
              .filter(
                (x) =>
                  x.inRaid &&
                  x.source.raidBoss.name === raidBoss.name &&
                  !x.catalystReady,
              )
              .flatMap((x) => {
                const currentTrackOrder = currentSeasonTrackOrder(x.current),
                  sim = simFor(
                    data,
                    row.c,
                    x.source.item,
                    raidBoss,
                    selectedDifficulty,
                    specFor(row.c),
                    allowStale,
                  ),
                  ilvlGain = expected - (x.current?.itemLevel || 0),
                  equalOrHigher = currentTrackOrder >= targetTrackOrder;
                if (x.exact && equalOrHigher && !x.suboptimal) return [];
                if (!x.exact && equalOrHigher && !(sim !== null && sim > 0))
                  return [];
                return [
                  {
                    ...x,
                    c: row.c,
                    sim,
                    ilvlGain,
                    trackUpgrade: currentTrackOrder < targetTrackOrder,
                  },
                ];
              }),
          ),
          simulatedNonBis: any[] = rows.flatMap((row) => raidBoss.items.flatMap((item) => {
            const selectedSpec = specFor(row.c);
            // A catalyst claim's target is the tier piece, but the item this boss
            // drops is the base — so matching on the target alone let the base
            // through again as a bare "SIM UPGRADE", listing one drop twice for
            // the same raider. Match the source too: that is what falls on the
            // floor, and it is the row a council actually sees.
            if (!itemEligibleForSpec(item, row.c, selectedSpec) || wishlistClaims.some((claim) => claim.c.id === row.c.id && (+claim.target.itemId === +item.itemId || +claim.source.item.itemId === +item.itemId))) return [];
            const sim = simFor(data, row.c, item, raidBoss, selectedDifficulty, selectedSpec, allowStale);
            if (sim === null || sim <= 0) return [];
            const current = equipped(row.c, item);
            // An old sim cannot say a copy they have since been given is an upgrade.
            if (allowStale && +(current?.itemId || 0) === +item.itemId && simFor(data, row.c, item, raidBoss, selectedDifficulty, selectedSpec) === null) return [];
            return [{ target: item, source: { item, raidBoss, bossOrder }, inRaid: true, current, state: "sim-upgrade", catalystReady: false, catalystStatMatch: null, suboptimal: false, exact: false, c: row.c, sim, ilvlGain: expected - (current?.itemLevel || 0), trackUpgrade: currentSeasonTrackOrder(current) < targetTrackOrder, simUpgradeOnly: true }];
          }));
        return { wishlistClaims, simulatedNonBis };
    },
    bossAnalyticsFor = (selectedDifficulty: Difficulty) => data.raid.bosses
      .map((raidBoss, bossOrder) => {
        const { wishlistClaims, simulatedNonBis } = bossClaimsFor(countedOverview, raidBoss, bossOrder, selectedDifficulty),
          claims: any[] = [...wishlistClaims, ...simulatedNonBis],
          raiders = [...new Map(claims.map((x) => [x.c.id, x.c])).values()],
          missing = wishlistClaims.filter((x) => !x.exact || x.suboptimal),
          trackUpgrades = wishlistClaims.filter((x) => x.trackUpgrade),
          simulated = claims.filter((x) => x.sim !== null && x.sim > 0),
          bestSimByPlayer = [...new Map(simulated.sort((a, b) => (b.sim || 0) - (a.sim || 0)).map((x) => [x.c.id, x.sim || 0])).values()],
          totalSim = bestSimByPlayer.reduce((sum, value) => sum + value, 0),
          maxSim = simulated.reduce((max, x) => Math.max(max, x.sim || 0), 0),
          impact = claims.filter((x) =>
            ["TRINKET", "MAIN_HAND", "OFF_HAND"].includes(slot(x.target.slot)),
          ),
          tier = claims.filter((x) => x.source.item.tierToken),
          tierPlayers = new Set(tier.map((x) => x.c.id)).size,
          score = (simulated.length ? 1000 : 0) + totalSim * 100 + tierPlayers * 12 + new Set(impact.map((x) => x.c.id)).size * 8 + raiders.length * 3 + missing.length;
        return {
          raidBoss,
          bossOrder,
          claims,
          raiders,
          missing,
          trackUpgrades,
          simulated,
          totalSim,
          maxSim,
          impact,
          tier,
          tierPlayers,
          score,
        };
      })
      .sort(
        (a, b) =>
          b.score - a.score ||
          b.raiders.length - a.raiders.length ||
          a.bossOrder - b.bossOrder,
      ),
    bossAnalyticsByDifficulty = {
      normal: bossAnalyticsFor("normal"),
      heroic: bossAnalyticsFor("heroic"),
      mythic: bossAnalyticsFor("mythic"),
    },
    itemLabel = (itemId: number, itemLevel?: number | null) => {
      const name = visualItems.get(itemId)?.name || data.characters.flatMap((c) => c.equipment).find((x) => +x.itemId === itemId)?.name;
      return <><a href={`https://www.wowhead.com/item=${itemId}`} data-disable-wowhead-tooltip="true" target="_blank" rel="noreferrer">{name || `item ${itemId}`}</a>{itemLevel ? ` (${itemLevel})` : ""}</>;
    },
    dropCard = (c: Raider, spec: string, raidBoss: Boss, x: { item: Item; route?: TierSourceKind; bis: boolean; sim: number | null }) => {
      const wish = wishFor(data, c, x.item, raidBoss, difficulty, spec),
        // Healers are scored from QE Live, so WoWAudit's notes are about a
        // different number whenever the two disagree.
        fromWowaudit = Boolean(wish && wish.percentage !== null && x.sim !== null && Math.abs(wish.percentage - x.sim) < 0.0001),
        at = fromWowaudit ? wish!.simmedAt : x.sim !== null ? simRunAt(data, c, difficulty, spec) : null;
      return <>
        <strong>{x.item.name}</strong>
        <ul>
          {x.bis && <li className="star">On their {customWishlists[c.id] ? "saved wishlist" : "Icy Veins list (no saved wishlist)"}</li>}
          {x.route && <li className={`route tier-${x.route}`}>{TIER_ROUTE_LABEL[x.route]}</li>}
          {fromWowaudit && x.item.slot && wish!.bestInSlot && <li className="good">Best simmed item for this slot on {difficulty}</li>}
          {fromWowaudit && wish!.better && <li className="info">Simmed better for this slot: {itemLabel(wish!.better.itemId, wish!.better.itemLevel)} +{wish!.better.percentage.toFixed(2)}%</li>}
          {fromWowaudit && wish!.outdated && <li className="warn">Outdated sim. Their gear in this slot changed{wish!.outdated.before && wish!.outdated.now ? <>: simmed with {itemLabel(wish!.outdated.before.itemId, wish!.outdated.before.itemLevel)}, now wearing {itemLabel(wish!.outdated.now.itemId, wish!.outdated.now.itemLevel)}</> : " since it was run"}.</li>}
          {at && isBeforeReset(at) && <li className="warn">Run before this week's reset, so not used to rank loot.</li>}
          {fromWowaudit && wish!.edited && <li className="info">Edited by hand on WoWAudit.</li>}
          {fromWowaudit && wish!.comment && <li className="info">Note: {wish!.comment}</li>}
        </ul>
        <div className="drop-card-sim">
          <b>{x.sim !== null ? `${x.sim > 0 ? "+" : ""}${x.sim.toFixed(2)}%` : "No sim"}</b>
          <span>{spec}</span>
          {at && <span>{relativeAge(at)}</span>}
          {fromWowaudit && wish!.reportId && <a href={`https://www.raidbots.com/simbot/report/${wish!.reportId}`} target="_blank" rel="noreferrer">Report</a>}
        </div>
      </>;
    },
    // Raider by boss. Unlike the ranking, this keeps last week's sims - each row
    // prints how old they are, and old numbers are drawn dimmed.
    bossMatrix = view !== "bosses" ? [] : weeklyOverview.map((row) => {
      const snapshot = simcSnapshots[row.c.id],
        spec = specFor(row.c),
        simAt = simRunAt(data, row.c, difficulty, spec),
        // Worked out here rather than read from tierStatus, which leaves alts out.
        tier = tierSetStatus<Item>({
          equipment: row.c.equipment,
          bags: snapshot?.bags || [],
          tierIds: tierIdsForClass(data.auditActivity?.periodInfo?.current_season?.tier_items_by_slot, classIds[row.c.class]),
          charges: currentCatalystBalance(snapshot)?.quantity ?? null,
        }),
        missingTier = tier.slots.filter((s) => s.state !== "tier").map((s) => s.slot),
        cells = data.raid.bosses.map((raidBoss, bossOrder) => {
          const { wishlistClaims, simulatedNonBis } = bossClaimsFor([row], raidBoss, bossOrder, difficulty, true),
            claims = [...wishlistClaims, ...simulatedNonBis].sort((a, b) => (b.sim ?? -1) - (a.sim ?? -1)),
            drops = [...new Map(claims.map((x) => [+x.source.item.itemId, x])).values()],
            sources = tierSources(raidBoss, missingTier, classArmor[row.c.class]),
            listed = new Set(drops.map((x) => +x.source.item.itemId)),
            routeOf = (itemId: number) => sources.find((x) => +x.item.itemId === itemId)?.kind;
          return {
            drops,
            sources,
            icons: [
              // Below 4PC every route to a missing piece is worth seeing, listed or
              // not. At 4PC a fifth piece adds no bonus, so only colour what is there.
              ...(tier.pieces < 4 ? sources.filter((x) => !listed.has(+x.item.itemId)) : []).map((x) => ({
                item: x.item, route: x.kind as TierSourceKind | undefined, bis: false,
                sim: simFor(data, row.c, x.item, raidBoss, difficulty, spec, true),
              })),
              ...drops.map((x) => ({
                item: x.source.item as Item, route: routeOf(+x.source.item.itemId), bis: !x.simUpgradeOnly, sim: x.sim as number | null,
              })),
            ],
            tier: tier.pieces < 4 && sources.some((x) => x.kind !== "catalyst"),
            bis: wishlistClaims.length,
            gain: bossGain(drops.map((x) => ({ sim: x.sim, slot: x.source.item.slot })), slot),
          };
        });
      return {
        c: row.c, spec, simAt, cells, tier,
        stale: isBeforeReset(simAt),
        alt: isAltRaider(row.c, rosterStatuses),
        total: cells.reduce((sum, cell) => sum + cell.gain, 0),
        crests: snapshot && hasCurrencyData(snapshot)
          ? (["myth", "hero", "champion"] as const).map((key) => Number(snapshot.upgradeCurrencies?.[MIDNIGHT_S2_CRESTS[key]] || 0))
          : null,
        catalyst: currentCatalystBalance(snapshot)?.quantity ?? null,
      };
    }).sort((a, b) => b.total - a.total || a.c.name.localeCompare(b.c.name)),
    bossPlanning = data.raid.bosses.map((raidBoss, bossOrder) => {
      const values = (["normal", "heroic", "mythic"] as Difficulty[]).reduce((result, selectedDifficulty) => {
        result[selectedDifficulty] = bossAnalyticsByDifficulty[selectedDifficulty].find((row) => row.raidBoss.name === raidBoss.name)!;
        return result;
      }, {} as Record<Difficulty, ReturnType<typeof bossAnalyticsFor>[number]>);
      return { raidBoss, bossOrder, values, score: values.normal.score + values.heroic.score + values.mythic.score };
    }).sort((a, b) => b.score - a.score || a.bossOrder - b.bossOrder);
  const list = lists[view] || EMPTY_LIST,
    setList = (next: Partial<ListState>) => setLists((all) => ({ ...all, [view]: { ...(all[view] || EMPTY_LIST), ...next } })),
    arrange = <T,>(rows: T[], fields: (row: T) => unknown[], sorts: Sorts<T>) => {
      const found = rows.filter((row) => matchesQuery(list.query, fields(row))), sort = sorts[list.sort];
      return sort ? sortRows(found, sort.value, Boolean(sort.desc) !== list.flipped) : found;
    },
    controls = (sorts: Sorts<any>, shown: number, total: number, standard: string, placeholder: string) => (
      <ListControls key={view} state={list} onChange={setList} sorts={sorts} shown={shown} total={total} standard={standard} placeholder={placeholder} />
    ),
    noMatch = <div className="empty">Nothing matches “{list.query}”.</div>,
    raiderFields = (c: Raider) => [c.name, c.class, specFor(c), inferredRole(c), rosterStatusOf(c, rosterStatuses), simFlags.get(c.id)?.label, simFlags.get(c.id)?.state === "current" ? "current" : ""],
    // Age of the sim, so "oldest first" is a list of who to chase. Never simmed
    // has no age and sits at the end.
    simAge = (c: Raider) => { const at = simFlags.get(c.id)?.at; return at ? Date.now() - Date.parse(at) : null; },
    raiderSorts = <T extends { c: Raider }>(): Sorts<T> => ({
      name: { label: "Name", value: (row) => row.c.name },
      class: { label: "Class", value: (row) => row.c.class },
      sim: { label: "Oldest sim", value: (row) => simAge(row.c), desc: true },
    }),
    overviewSorts: Sorts<(typeof weeklyOverview)[number]> = {
      missing: { label: `Most missing (${difficulty})`, value: (row) => row.keyTargets.length - row.readiness[difficulty], desc: true },
      covered: { label: `Most covered (${difficulty})`, value: (row) => row.keyTargets.length ? row.readiness[difficulty] / row.keyTargets.length : null, desc: true },
      ...raiderSorts(),
    },
    overviewRows = view !== "overview" ? [] : arrange(weeklyOverview, (row) => [...raiderFields(row.c), ...row.keyTargets.map((x) => x.target.name)], overviewSorts),
    matrixSorts: Sorts<(typeof bossMatrix)[number]> = {
      ...raiderSorts(),
      bis: { label: "Most BiS needed", value: (row) => row.cells.reduce((sum, cell) => sum + cell.bis, 0), desc: true },
      tier: { label: "Fewest tier pieces", value: (row) => row.tier.pieces },
      myth: { label: "Myth crests", value: (row) => row.crests?.[0], desc: true },
      hero: { label: "Hero crests", value: (row) => row.crests?.[1], desc: true },
      champion: { label: "Champion crests", value: (row) => row.crests?.[2], desc: true },
      catalyst: { label: "Catalyst charges", value: (row) => row.catalyst, desc: true },
      ...Object.fromEntries(data.raid.bosses.map((raidBoss, index) => [`boss-${index}`, {
        label: `Gain from ${raidBoss.name}`, value: (row: (typeof bossMatrix)[number]) => row.cells[index].gain || null, desc: true,
      }])),
    },
    matrixRows = arrange(bossMatrix, (row) => [...raiderFields(row.c), ...row.cells.flatMap((cell, index) => cell.icons.length ? [data.raid.bosses[index].name, ...cell.icons.map((x) => x.item.name)] : [])], matrixSorts),
    // A column heading that sorts by itself; pressing it again reverses.
    sortButton = (id: string, label: React.ReactNode, title: string, sorts: Sorts<any> = matrixSorts) => {
      const active = list.sort === id, descending = Boolean(sorts[id]?.desc) !== list.flipped;
      return <button type="button" className={`sort-head ${active ? "active" : ""}`} title={title} aria-label={active ? `${title}, ${descending ? "descending" : "ascending"}` : title} onClick={() => setList(active ? { flipped: !list.flipped } : { sort: id, flipped: false })}>{label}<i aria-hidden="true">{active ? (descending ? "↓" : "↑") : "↕"}</i></button>;
    },
    // Worst first: red, then amber, then done.
    checkSort = (id: CheckId, label: string) => ({ label, desc: true, value: (row: (typeof readiness)[number]) => ({ ok: 0, warn: 1, bad: 2 })[row.checks[id].tone] }),
    readinessSorts: Sorts<(typeof readiness)[number]> = {
      name: { label: "Name", value: (row) => row.c.name },
      class: { label: "Class", value: (row) => row.c.class },
      sim: { label: "Sim: oldest first", value: (row) => simAge(row.c) ?? Number.MAX_SAFE_INTEGER, desc: true },
      tier: { label: "Fewest tier pieces", value: (row) => row.tier.pieces },
      enchants: checkSort("enchants", "Enchant problems"),
      gems: checkSort("gems", "Gem problems"),
      embellishments: checkSort("embellishments", "Embellishment problems"),
      gear: { label: "Lowest item level", value: (row) => row.average || null },
      crests: { label: "Most Myth crests earned", value: (row) => row.tier.crestsEarned.myth?.earned ?? null, desc: true },
      crestsHeld: { label: "Most Myth crests held", value: (row) => row.tier.crests?.myth ?? null, desc: true },
      rolls: { label: "Most bonus rolls left", value: (row) => row.tier.bonusRoll?.quantity ?? null, desc: true },
      vault: { label: "Fewest vault slots", value: (row) => row.vaultSlots },
    },
    // One line for all three: they share the same weekly rule.
    crestCapNow = tierAll[0]?.crestCaps.myth,
    crestCapText = crestCapNow === null ? "earned has no cap" : crestCapNow ? "earned / season cap" : "earned this season",
    crestCapTitle = `Earned: this season's total, from WoWAudit.${crestCapNow === null ? " Blizzard has removed the cap." : crestCapNow ? " Crests from sources that ignore the cap are left out of the capped number." : ""}\nHave: what they held at their last /simc paste. Dimmed if that was before this week's reset.`,
    readinessRows = view !== "readiness" ? [] : arrange(
      onlyProblems ? readiness.filter((row) => row.toFix) : readiness,
      (row) => [...raiderFields(row.c), row.toFix ? "not ready" : "all set", ...row.issues.flatMap((issue) => [issue.label, slotWords(issue.item?.slot), issue.item?.name]), ...row.tier.slots.filter((s) => s.state !== "tier").map((s) => `missing ${s.slot} tier`), row.tier.pieces < 4 ? "missing tier" : ""],
      readinessSorts,
    ),
    tierSlotHelp = (c: Raider, slots: { slot: string; state: string }[], s: { slot: string; state: string }) => {
      const label = s.slot[0] + s.slot.slice(1).toLowerCase();
      if (s.state === "tier") return `${label}: has tier`;
      const missing = slots.filter((x) => x.state !== "tier").map((x) => x.slot);
      return [`${label}: no tier. Get it from:`, ...(["token", "curio", "catalyst"] as const).flatMap((kind) => {
        const from = data.raid.bosses.filter((raidBoss) => tierSources(raidBoss, missing, classArmor[c.class]).some((x) => x.kind === kind && x.slots.includes(s.slot)));
        return from.length ? [`${TIER_ROUTE_LABEL[kind]}: ${from.map((x) => x.name).join(", ")}`] : [];
      })].join("\n");
    },
    tierPips = (c: Raider, slots: { slot: string; state: string }[]) => <div className="tier-pips">{slots.map((s) => {
      const label = s.slot[0] + s.slot.slice(1).toLowerCase();
      return <i key={s.slot} className={s.state === "tier" ? "on" : ""} title={tierSlotHelp(c, slots, s)} aria-label={`${label}: ${s.state === "tier" ? "has tier" : "no tier"}`}>{label.slice(0, 2)}</i>;
    })}</div>,
    decisionSorts: Sorts<(typeof keyDrops)[number]> = {
      sim: { label: "Biggest sim gain", value: (row) => row.people.reduce<number | null>((best, p) => p.sim === null ? best : Math.max(best ?? p.sim, p.sim), null), desc: true },
      boss: { label: "Boss order", value: (row) => row.bossIndex },
      item: { label: "Item name", value: (row) => row.item.name },
      type: { label: "Item type", value: (row) => keyColumn(row.item) },
    },
    decisionRows = view !== "decisions" ? [] : arrange(
      keyDrops.filter((x) => bossIndex === null || x.bossIndex === bossIndex),
      (row) => [row.item.name, slotWords(row.item.slot), row.item.armorType, { TRINKET: "trinket", MAIN_HAND: "weapon", OFF_HAND: "weapon offhand", CANTRIP: "cantrip" }[keyColumn(row.item)!], row.boss.name, ...row.people.flatMap((p) => raiderFields(p.c))],
      decisionSorts,
    ),
    historyItems: any[] = data.lootHistory?.history_items || [],
    raiderOf = new Map(data.characters.map((c) => [+c.id, c])),
    historySorts: Sorts<any> = {
      date: { label: "Oldest first", value: (h) => Date.parse(h.awarded_at) },
      player: { label: "Raider", value: (h) => raiderOf.get(+h.character_id)?.name },
      item: { label: "Item name", value: (h) => h.name },
      response: { label: "Response", value: (h) => h.response_type?.name },
      difficulty: { label: "Difficulty", value: (h) => ["normal", "heroic", "mythic"].indexOf(h.difficulty), desc: true },
    },
    historyRows = view !== "history" ? [] : arrange(historyItems, (h) => {
      const c = raiderOf.get(+h.character_id);
      // Not who handed it out: that is the loot master on most rows, so
      // searching their name returned everyone's loot.
      return [h.name, slotWords(h.slot), h.difficulty, h.note, h.response_type?.name, c?.name, c?.class, new Date(h.awarded_at).toLocaleDateString(), new Date(h.awarded_at).toLocaleDateString(undefined, { month: "long" })];
    }, historySorts);
  return (
    <>
      {paletteOpen && (
        <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} />
      )}
      <header>
        <div className="shell mast">
          <div>
            <p className="rune">OnlyFlasks · Raid readiness</p>
            <h1>The Venomous Abyss</h1>
            <p className="muted">Gear auditing, tier tracking and sim-backed loot calls</p>
          </div>
          <button type="button" className="palette-trigger" onClick={() => setPaletteOpen(true)}>
            <Search />
            <span>Jump to…</span>
            <kbd>{navigator.platform.toLowerCase().includes("mac") ? "⌘" : "Ctrl"}K</kbd>
          </button>
        </div>
        {staleBuild && (
          <div className="shell spec-save-warning stale-build" role="alert">
            <CircleAlert />
            <span>
              This tab is running an older version of the board. Reload before pasting a
              /simc — otherwise it is saved by the old code, whatever has been fixed since.
            </span>
            <button type="button" onClick={() => window.location.reload()}>Reload</button>
          </div>
        )}
        {staleSimsError && (
          <div className="shell spec-save-warning" role="alert">
            <CircleAlert />
            <span>
              Live sims could not be read from WoWAudit ({staleSimsError}). The board is
              showing the sims baked into its last data refresh, which may be hours old.
            </span>
            <button type="button" onClick={() => setStaleSimsError("")}>Dismiss</button>
          </div>
        )}
        {specSaveError && (
          /* The whole point of writing the spec through is that every browser
             agrees. If the write failed, this browser is now the odd one out,
             and saying nothing would recreate the exact problem silently. */
          <div className="shell spec-save-warning" role="alert">
            <CircleAlert />
            <span>{specSaveError}</span>
            <button type="button" onClick={() => setSpecSaveError("")}>Dismiss</button>
          </div>
        )}
        <div className="shell nav-row">
          <nav className="app-tabs" aria-label="Board sections">
            {NAV_TABS.map((tab, index) => (
              <Fragment key={tab.id}>
                {index > 0 && NAV_TABS[index - 1].group !== tab.group && (
                  <span className="tab-divider" aria-hidden="true" />
                )}
                <button
                  type="button"
                  className={view === tab.id ? "active" : ""}
                  aria-current={view === tab.id ? "page" : undefined}
                  title={`${tab.label} — press ${index + 1}`}
                  onClick={() => setView(tab.id)}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                  {(() => {
                    const count = tab.count?.(navCounts);
                    if (count === undefined) return null;
                    return (
                      <b className={tab.alert && count > 0 ? "alert" : "neutral"}>
                        {count}
                      </b>
                    );
                  })()}
                </button>
              </Fragment>
            ))}
          </nav>
        </div>
      </header>
      <main className="shell">
        {view === "overview" && (
          <section className="weekly-page">
            <div className="weekly-head">
              <div>
                <p className="rune">Tuesday planning board</p>
                <h2>Overall BiS coverage</h2>
                <p>
                  Trinkets, weapons, and cantrips (raid armor and jewelry with a
                  special effect). Ordinary armor is left out.
                </p>
              </div>
            </div>
            <div className="coverage-insights difficulty-summary">{overviewInsights.map((summary) => {
              const percent = summary.total ? Math.round(summary.satisfied / summary.total * 100) : 0,
                verdict = coverageVerdict(percent),
                outstanding = summary.total - summary.satisfied;
              return <div className={`coverage-score ${summary.difficulty} ${verdict.id}`} key={summary.difficulty}>
                <span className="coverage-ring" style={{ "--coverage": `${percent}%` } as React.CSSProperties}><b>{percent}%</b></span>
                <span>
                  <strong>{raidbotDifficulty[summary.difficulty].label} covered</strong>
                  <i className={`coverage-verdict ${verdict.id}`}>{verdict.label}</i>
                  <small>{summary.satisfied} of {summary.total} targets already at {tracks[summary.difficulty]} or better</small>
                  <em>{outstanding} still want a {raidbotDifficulty[summary.difficulty].label} drop</em>
                </span>
              </div>;
            })}</div>
            <div className="overview-legend">
              <span className="have"><b>✓</b> Have it</span>
              <span className="convert"><b>↻</b> Convert now</span>
              <span className="stats"><b>≈</b> Wrong stats</span>
              <span className="lower"><b>H</b> Lower version</span>
              <span className="missing"><b>✕</b> Don’t have it</span>
              <small>
                Big icon is the BiS target, small corner icon is what they wear
                instead. Hover either one for the detail.
              </small>
            </div>
            {controls(overviewSorts, overviewRows.length, weeklyOverview.length, "Roster priority", "Search raider, class, or item")}
            {!overviewRows.length && noMatch}
            <div className="overview-scroll">
              <div className="overview-grid key-items">
                <div className="overview-corner">
                  <b>Raider</b>
                  <small>BiS · track coverage</small>
                </div>
                {overviewSlots.map((slotName) => (
                  <div className="overview-slot" key={slotName}>
                    {{ TRINKET: "TRINKETS", MAIN_HAND: "WEAPON", OFF_HAND: "OFFHAND", CANTRIP: "CANTRIPS" }[slotName]}
                  </div>
                ))}
                {overviewRows.map((row) => (
                  <Fragment key={row.c.id}>
                    <div
                      className="overview-player"
                      style={
                        {
                          "--class": colors[row.c.class],
                        } as React.CSSProperties
                      }
                    >
                      <span>
                        <RaiderIdentity
                          c={row.c}
                          spec={specFor(row.c)}
                          status={rosterStatuses[row.c.id] || row.c.rosterStatus || "Main"}
                          compact
                          sim={simFlags.get(row.c.id)}
                        />
                        <div className="overview-coverage">
                          {(["normal", "heroic", "mythic"] as Difficulty[]).map((selectedDifficulty) => <strong className={selectedDifficulty} key={selectedDifficulty}><b>{row.readiness[selectedDifficulty]}</b>/{row.keyTargets.length}<small> {selectedDifficulty[0].toUpperCase()}</small></strong>)}
                        </div>
                      </span>
                    </div>
                    {overviewSlots.map((slotName) => {
                      const cells = row.keyTargets.filter((x) => columnOf(x.target) === slotName);
                      return (
                        <div
                          className={`overview-cell ${cells.length ? "" : "na"}`}
                          key={`${row.c.id}-${slotName}`}
                        >
                          {cells.length ? (
                            cells.map(
                              (
                                {
                                  target,
                                  source,
                                  current,
                                  state,
                                  catalystReady,
                                  catalyzed,
                                  suboptimal,
                                  exact,
                                },
                                index,
                              ) => {
                                const seasonTrack = currentSeasonTrackName(current),
                                  craftOrder = target.crafted && exact ? currentSeasonCraftOrder(current) : 0,
                                  craftedIlvl = target.crafted && exact ? Number(current?.itemLevel || 0) : 0,
                                  craftedReady = craftOrder === 3 ? "Mythic craft" : craftOrder === 2 ? "Heroic craft" : craftOrder === 1 ? "Normal craft" : "previous-season craft",
                                  track = craftedIlvl
                                    ? `Crafted · ${craftedIlvl} ilvl · ${craftedReady}`
                                    : seasonTrack
                                    ? trackBadge(current)
                                    : current
                                      ? `${current.track || "Untracked"} · previous season / no current-season upgrade marker`
                                      : "No item detected in this slot",
                                  actualStats = (current?.secondaryStats || [])
                                    .map(
                                      (stat) =>
                                        `+${stat.value} ${stat.type.replace(/_RATING$/u, "").replace("CRIT", "Critical Strike").replaceAll("_", " ").toLowerCase()}`,
                                    )
                                    .join(" · "),
                                  detail =
                                    state === "crafted" || state === "crafted-old"
                                      ? `Crafted BiS owned · ${craftedReady}`
                                      : state === "missing"
                                      ? `Missing · currently ${current?.name || "empty"} · ${track}`
                                      : catalystReady
                                        ? `Catalyst base equipped · ${track}`
                                        : suboptimal
                                          ? `Tier equipped with suboptimal retained stats · ${track}`
                                        : catalyzed
                                          ? `BiS item worn, catalyzed into ${current?.name} · ${track}`
                                        : `Exact BiS equipped · ${track}`,
                                  mark = slotMark({ state, exact, suboptimal, catalystReady, catalyzed, craftOrder, current });
                                return (
                                  <div
                                    className="overview-pair"
                                    key={`${target.itemId}-${index}`}
                                  >
                                    <a
                                      className={`overview-target ${mark.tone}`}
                                      href={`https://www.wowhead.com/item=${target.itemId}`}
                                      data-wowhead={`item=${target.itemId}`}
                                      target="_blank" rel="noreferrer"
                                      title={`BIS TARGET\n${target.name}\n${target.crafted ? "Crafted stats are selected with missives\n" : ""}${detail}\nSource: ${source.raidBoss.name}`}
                                    >
                                      <img
                                        src={target.icon || source.item.icon}
                                      />
                                      <em>{mark.glyph}</em>
                                    </a>
                                    {!exact && current && (
                                      <a
                                        className="current-mini"
                                        href={`https://www.wowhead.com/item=${current.itemId}${current.bonusList?.length ? `?bonus=${current.bonusList.join(":")}` : ""}`}
                                        data-wowhead={`item=${current.itemId}${current.bonusList?.length ? `&bonus=${current.bonusList.join(":")}` : ""}`}
                                        target="_blank" rel="noreferrer"
                                        title={`CURRENTLY EQUIPPED\n${current.name}\n${current.itemLevel || "?"} ilvl · ${track}${actualStats ? `\n${actualStats}` : ""}`}
                                      >
                                        <img src={current.icon} />
                                      </a>
                                    )}
                                  </div>
                                );
                              },
                            )
                          ) : (
                            <span>—</span>
                          )}
                        </div>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
            </div>
          </section>
        )}
        {view === "bosses" && (
          <section className="boss-target-page">
            <div className="boss-target-head">
              <div><p className="rune">Weekly route planning</p><h2>Boss targets</h2><p>Ranked for the selected difficulty using current-season gear, wishlist gaps, and verified sims.</p></div>
              <div className="difficulty-picker">{(["normal", "heroic", "mythic"] as Difficulty[]).map((value) => <button className={difficulty === value ? "selected" : ""} key={value} onClick={() => { setDifficulty(value); localStorage.setItem("onlyflasks-difficulty", value); }}>{value}</button>)}</div>
            </div>
            <p className="boss-matrix-note">
              <span className="tier-token">Tier token</span><span className="tier-curio">Curio (any slot)</span><span className="tier-catalyst">Catalyst into tier</span><span className="bis">BiS list</span>
              Coloured icons fill a tier slot they are missing; hover a dashed slot letter to see every boss for it. Each % adds the best sim per slot. Dimmed = simmed before this week's reset.
            </p>
            {controls(matrixSorts, matrixRows.length, bossMatrix.length, "Total sim gain", "Search raider, class, item, or boss")}
            {!matrixRows.length && noMatch}
            <div className="boss-matrix-wrap" tabIndex={0} role="region" aria-label="Upgrades by raider and boss">
              <table className="boss-matrix">
                <thead>
                  <tr>
                    <th scope="col" className="who" aria-sort={list.sort === "name" ? (Boolean(matrixSorts["name"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("name", "Name", "Sort by name")}</th>
                    <th scope="col" className="tier-col" aria-sort={list.sort === "tier" ? (Boolean(matrixSorts["tier"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("tier", "Tier", "Sort by tier pieces")}<small>{bossMatrix.filter((row) => !row.alt && row.tier.pieces >= 4).length}/{bossMatrix.filter((row) => !row.alt).length} have 4pc</small></th>
                    <th scope="col" className="num myth" aria-sort={list.sort === "myth" ? (Boolean(matrixSorts["myth"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("myth", "Myth", "Sort by myth crests")}<small>crests</small></th>
                    <th scope="col" className="num hero" aria-sort={list.sort === "hero" ? (Boolean(matrixSorts["hero"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("hero", "Hero", "Sort by hero crests")}<small>crests</small></th>
                    <th scope="col" className="num champion" aria-sort={list.sort === "champion" ? (Boolean(matrixSorts["champion"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("champion", "Champ", "Sort by champion crests")}<small>crests</small></th>
                    <th scope="col" className="num" aria-sort={list.sort === "catalyst" ? (Boolean(matrixSorts["catalyst"]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>{sortButton("catalyst", "Catalyst", "Sort by catalyst charges")}<small>charges</small></th>
                    {data.raid.bosses.map((raidBoss, index) => {
                      const team = bossMatrix.filter((row) => !row.alt),
                        gain = team.reduce((sum, row) => sum + row.cells[index].gain, 0),
                        bis = team.reduce((sum, row) => sum + row.cells[index].bis, 0),
                        tier = team.filter((row) => row.cells[index].tier).length;
                      return <th scope="col" key={raidBoss.name} aria-sort={list.sort === `boss-${index}` ? (Boolean(matrixSorts[`boss-${index}`]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>
                        <button type="button" title={`${raidBoss.name} - open in Loot decisions. Totals leave out alts.`} onClick={() => { setBoss(index); setView("decisions"); }}>
                          <span><b>{gain > 0 ? `${gain.toFixed(2)}%` : "-"}</b><em>{bis} BiS</em>{tier > 0 && <em className="tier-need">{tier} tier</em>}</span>
                          <strong>{raidBoss.name}</strong>
                        </button>
                        {sortButton(`boss-${index}`, "Sort", `Sort by gain from ${raidBoss.name}`)}
                      </th>;
                    })}
                  </tr>
                </thead>
                <tbody>
                  {matrixRows.map((row) => <tr key={row.c.id} className={row.stale ? "stale" : ""}>
                    <th scope="row" className="who">
                      <RaiderIdentity c={row.c} spec={row.spec} status={rosterStatusOf(row.c, rosterStatuses)} compact chip />
                      <div><b>{row.total > 0 ? `${row.total.toFixed(2)}%` : "-"}</b><span className={`sim-flag ${simFlags.get(row.c.id)!.state}`} title={simFlags.get(row.c.id)!.title}>{simFlags.get(row.c.id)!.label}</span></div>
                    </th>
                    <td className="tier-col">
                      <b className={row.tier.pieces >= 4 ? "done" : "short"}>{Math.min(row.tier.pieces, 4)}/4</b>
                      {tierPips(row.c, row.tier.slots)}
                      {row.tier.pieces < 4 && <small>{row.tier.verdict === "self" ? (isBeforeReset(simcSnapshots[row.c.id]?.capturedAt) ? "4pc possible (old paste)" : "Can make 4pc now") : row.tier.verdict === "charge" ? "Needs a charge or drop" : "Needs a drop"}</small>}
                    </td>
                    {(["myth", "hero", "champion"] as const).map((key, index) => <td key={key} className={`num ${key}`}>{row.crests ? row.crests[index] : "?"}</td>)}
                    <td className="num">{row.catalyst ?? "?"}</td>
                    {row.cells.map((cell, index) => <td key={data.raid.bosses[index].name}>
                      {cell.icons.length ? <>
                        <div className="cell-head"><b>{cell.gain > 0 ? `${cell.gain.toFixed(2)}%` : "-"}</b>{cell.bis > 0 && <em>{cell.bis} BiS</em>}{cell.tier && <em className="tier-need">Tier</em>}</div>
                        <div className="cell-items">{cell.icons.map((x) => <DropIcon key={x.item.itemId} item={x.item} className={`${x.bis ? "bis" : ""} ${x.route ? `tier-${x.route}` : ""}`} card={() => dropCard(row.c, row.spec, data.raid.bosses[index], x)} />)}</div>
                      </> : <span className="nothing">-</span>}
                    </td>)}
                  </tr>)}
                </tbody>
              </table>
            </div>
            <details className="boss-ranking">
            <summary>Boss ranking and item details <ChevronDown /></summary>
            <div className="boss-target-table">
              <div className="boss-target-columns"><span>#</span><span>Boss</span><span>Players</span><span>BiS gaps</span><span>Sim upgrades</span><span>Weapons / trinkets</span><span>Tier</span><span>Best sim</span></div>
              {bossAnalyticsByDifficulty[difficulty].map((row, index) => <details className="boss-target-entry" key={row.raidBoss.name}>
                <summary className={row.claims.length ? "has-value" : "no-value"}>
                  <b className="boss-target-rank">{index + 1}</b><span className="boss-target-name"><strong>{row.raidBoss.name}</strong><small>{row.raidBoss.raid && row.raidBoss.raid !== data.raid.raid ? `${row.raidBoss.raid} · ` : ""}{row.claims.length ? "Open for loot targets" : `No ${difficulty} value`}</small></span>
                  <b>{row.raiders.length}</b><b>{row.missing.length}</b><b className={row.simulated.length ? "sim" : "muted"}>{row.simulated.length || "—"}</b><b className={row.impact.length ? "impact" : ""}>{row.impact.length}</b><b className={row.tierPlayers ? "tier" : ""}>{row.tierPlayers}</b><b className={row.maxSim > 0 ? "sim" : "muted"}>{row.maxSim > 0 ? `+${row.maxSim.toFixed(2)}%` : "—"}</b><ChevronDown />
                </summary>
                {row.claims.length > 0 && <div className="boss-target-expanded">
                  <div className="boss-target-reason"><strong>Why this boss matters</strong><span>{row.raiders.length} players · {row.missing.length} unsatisfied BiS targets{row.simulated.length ? ` · ${row.simulated.length} verified item upgrades` : ""}{row.impact.length ? ` · ${row.impact.length} high-impact drops` : ""}{row.tierPlayers ? ` · tier for ${row.tierPlayers}` : ""}</span></div>
                  <div className="boss-target-claims">{[...row.claims.reduce((groups: Map<number, { c: Raider; claims: any[] }>, claim: any) => { const group = groups.get(claim.c.id) || { c: claim.c, claims: [] as any[] }; group.claims.push(claim); groups.set(claim.c.id, group); return groups; }, new Map<number, { c: Raider; claims: any[] }>()).values()].sort((a, b) => Math.max(...b.claims.map((x) => x.sim || -1)) - Math.max(...a.claims.map((x) => x.sim || -1)) || priorityValue(a.c, rosterStatuses) - priorityValue(b.c, rosterStatuses)).map((group) => {
                    const bestSim = Math.max(...group.claims.map((x) => x.sim || -1)), bestIlvl = Math.max(...group.claims.map((x) => Math.max(0, x.ilvlGain)));
                    return <article className="boss-target-player" key={group.c.id} style={{ "--class": colors[group.c.class] } as React.CSSProperties}>
                      <div className="boss-player-summary"><RaiderIdentity c={group.c} spec={specFor(group.c)} status={rosterStatuses[group.c.id] || group.c.rosterStatus || "Main"} compact /><span>{group.claims.length} {group.claims.length === 1 ? "item" : "items"}</span><div className="gain-badges"><b className={bestIlvl > 0 ? "ilvl" : "muted"}>{bestIlvl > 0 ? `up to +${bestIlvl} ilvl` : "0 ilvl"}</b><b className={bestSim > 0 ? "sim" : "muted"}>{bestSim > 0 ? `up to +${bestSim.toFixed(2)}%` : "— sim"}</b></div></div>
                      <div className="boss-player-items">{group.claims.sort((a, b) => (b.sim || -1) - (a.sim || -1) || b.ilvlGain - a.ilvlGain).map((claim, claimIndex) => { const ilvlGain = Math.max(0, claim.ilvlGain);
                        // Boss targets are about the item that drops. For a catalyst
                        // target that is the base, not the tier piece it becomes — and
                        // the sim score is the base's too, because a lone tier piece
                        // with no set bonus scores as a weak standalone item.
                        //
                        // Loot decisions already draws "what drops → what it becomes"
                        // as a conversion-route, and covers tier tokens as well as the
                        // catalyst. Reuse it rather than invent a second dialect.
                        const route = claim.source?.item && +claim.source.item.itemId !== +claim.target.itemId
                            ? claim.target.catalyst ? "catalyst" : claim.source.item.tierToken ? "token" : null
                            : null,
                          dropped = route ? claim.source.item : claim.target;
                        return <div className={`boss-player-item ${route ? "has-route" : ""}`} key={`${claim.target.itemId}-${claimIndex}`}><WowItem item={dropped} size={30} /><span><b>{dropped.name}</b><small>{claim.simUpgradeOnly ? "SIM UPGRADE" : "BiS TARGET"}</small></span>{route && <div className={`conversion-route compact ${route}`}><span className="conversion-arrow" aria-hidden="true">→</span><WowItem item={claim.target} size={24} /><a href={`https://www.wowhead.com/item=${claim.target.itemId}`} data-wowhead={`item=${claim.target.itemId}`} target="_blank" rel="noreferrer"><small>{route === "catalyst" ? "CATALYST RESULT" : "TIER RESULT"}</small><b>{claim.target.name}</b></a></div>}<div className="gain-badges"><b className={ilvlGain > 0 ? "ilvl" : "muted"}>{ilvlGain > 0 ? `+${ilvlGain} ilvl` : "0 ilvl"}</b><b className={claim.sim !== null && claim.sim > 0 ? "sim" : "muted"}>{claim.sim !== null ? `${claim.sim > 0 ? "+" : ""}${claim.sim.toFixed(2)}%` : "— sim"}</b></div></div>; })}</div>
                    </article>;
                  })}</div>
                </div>}
              </details>)}
            </div>
            </details>
          </section>
        )}
        {view === "readiness" && (
          <section className="readiness-page">
            <div className="boss-target-head">
              <div>
                <p className="rune">Before you pull</p>
                <h2>Readiness</h2>
                <p>Green is done, amber can be better, red needs fixing. Click a raider for the items behind it and what is in their vault.</p>
              </div>
              <div className="ready-total"><strong>{readinessTeam.filter((row) => !row.toFix).length}<small>/{readinessTeam.length}</small></strong><span>fully ready</span></div>
            </div>
            <div className="ready-tools">
              {controls(readinessSorts, readinessRows.length, readiness.length, "Most to fix", "Search raider, class, or “missing enchant”")}
              <label className="ready-toggle"><input type="checkbox" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} /> Hide raiders who are ready</label>
            </div>
            {!readinessRows.length && (list.query ? noMatch : <div className="empty">Everyone is ready.</div>)}
            <div className="ready-wrap" tabIndex={0} role="region" aria-label="Readiness by raider">
              <table className="ready-table">
                <thead>
                  <tr>
                    <th scope="col">{sortButton("name", "Raider", "Sort by name", readinessSorts)}</th>
                    {([["sim","Sim"],["tier","Tier"],["enchants","Enchants"],["gems","Gems"],["embellishments","Embellish"],["gear","Item level"]] as [CheckId, string][]).map(([id, label]) => {
                      const good = readinessTeam.filter((row) => row.checks[id].tone === "ok").length;
                      return <th scope="col" key={id} aria-sort={list.sort === id ? (Boolean(readinessSorts[id]?.desc) !== list.flipped ? "descending" : "ascending") : undefined}>
                        {sortButton(id, label, `Sort by ${label.toLowerCase()}`, readinessSorts)}
                        {id === "gear"
                          ? <b className="plain">{Math.round(readinessTeam.reduce((sum, row) => sum + row.average, 0) / Math.max(1, readinessTeam.length))}<small> avg</small></b>
                          : <b className={good === readinessTeam.length ? "all" : good >= readinessTeam.length * 0.8 ? "most" : "few"} title={`${good} of ${readinessTeam.length} raiders are fine. Alts are not counted.`}>{good}<small>/{readinessTeam.length}</small></b>}
                      </th>;
                    })}
                    <th scope="col" title={crestCapTitle}>{sortButton("crests", "Crests", "Sort by Myth crests earned", readinessSorts)}<span className={`vault-head crest-trio ${crestCapNow ? "capped" : ""}`}><em /><i className="myth">Myth</i><i className="hero">Hero</i><i className="champion">Champ</i></span><span className="crest-cap">{crestCapText}</span></th>
                    <th scope="col" title="Bonus rolls they can still use, from their last /simc paste">{sortButton("rolls", "Rolls", "Sort by bonus rolls left", readinessSorts)}<span className="vault-head">left</span></th>
                    <th scope="col">{sortButton("vault", "Vault", "Sort by vault slots", readinessSorts)}<span className="vault-head">raid · dungeon · world</span></th>
                  </tr>
                </thead>
                <tbody>
                  {readinessRows.map(({ c, issues, tier, checks, vaults, vaultSlots, toFix }) => {
                    const isOpen = openRaiders.has(c.id),
                      toggle = () => setOpenRaiders((all) => { const next = new Set(all); if (!next.delete(c.id)) next.add(c.id); return next; });
                    return <Fragment key={c.id}>
                      <tr className={`ready-row ${isOpen ? "open" : ""}`} onClick={(e) => { if (!(e.target as HTMLElement).closest("a,button")) toggle(); }}>
                        <th scope="row">
                          <div className="ready-who">
                            <RaiderIdentity c={c} spec={specFor(c)} status={rosterStatusOf(c, rosterStatuses)} compact chip />
                            <span className={`ready-count ${toFix ? "" : "done"}`}>{toFix ? `${toFix} to fix` : "Ready"}</span>
                            <button type="button" aria-expanded={isOpen} aria-label={`${isOpen ? "Hide" : "Show"} details for ${c.name}`} onClick={toggle}><ChevronDown /></button>
                          </div>
                        </th>
                        {(["sim","tier","enchants","gems","embellishments","gear"] as CheckId[]).map((id) => <td key={id}>
                          <div className="ready-check">
                            <span className={`ready-cell ${checks[id].tone}`} title={checks[id].title}>{checks[id].text}</span>
                            {id === "tier" && tierPips(c, tier.slots)}
                          </div>
                        </td>)}
                        <td><div className={`crest-trio ${crestCapNow ? "capped" : ""}`} title={(["myth", "hero", "champion"] as const).map((key) => {
                          const earned = tier.crestsEarned[key], held = tier.crests?.[key];
                          return `${crestVisuals[key].label}: ${earned ? `${earned.earned.toLocaleString()} earned` : "earned unknown"}, ${held === undefined ? "amount held unknown" : `${held.toLocaleString()} held (${Math.floor(held / CRESTS_PER_RANK)} upgrades)`}`;
                        }).join("\n") + `\n${tier.crests ? `Held is from their /simc paste ${relativeAge(tier.snapshotAt)}` : tier.snapshotAt ? "Their /simc paste has no crest data" : "No /simc paste yet, so what they hold is unknown"}`}>
                          <em>Earned</em>{(["myth", "hero", "champion"] as const).map((key) => {
                            const earned = tier.crestsEarned[key], cap = tier.crestCaps[key];
                            return <i key={key} className={`${key} ${cap && earned && earned.counted >= cap ? "at-cap" : ""}`}>{!earned ? "?" : cap ? <>{earned.counted.toLocaleString()}<small>/{cap.toLocaleString()}</small></> : earned.earned.toLocaleString()}</i>;
                          })}
                          <em>Have</em>{(["myth", "hero", "champion"] as const).map((key) => <i key={key} className={`have ${isBeforeReset(tier.snapshotAt) ? "old" : ""}`}>{tier.crests ? tier.crests[key].toLocaleString() : "?"}</i>)}
                        </div></td>
                        <td><strong className={`rolls-left ${isBeforeReset(tier.snapshotAt) ? "old" : tier.bonusRoll?.quantity ? "some" : ""}`} title={tier.bonusRoll?.quantity == null ? "Unknown until they paste /simc" : `${tier.bonusRoll.quantity} bonus ${tier.bonusRoll.quantity === 1 ? "roll" : "rolls"} left, from their paste ${relativeAge(tier.snapshotAt)}`}>{tier.bonusRoll?.quantity ?? "?"}</strong></td>
                        <td><span className="vault-dots" role="img" aria-label={`${vaultSlots} of 9 vault slots: ${vaults.map((v) => `${v.label} ${v.slots.length} of 3${v.slots.some((s) => s.low) ? `, ${v.slots.filter((s) => s.low).length} below the best reward` : ""}`).join("; ")}`} title={vaults.map((v) => `${v.label}: ${v.slots.length}/3 slots${v.slots.length ? ` (item level ${v.slots.map((s) => s.level).join(", ")})` : ""}${v.slots.some((s) => s.low) ? `\n  Red is below the best reward, ${v.best}: needs ${v.top}` : ""}`).join("\n")}>{vaults.map((v) => <span key={v.label}>{[0, 1, 2].map((i) => <i key={i} className={!v.slots[i] ? "" : v.slots[i].low ? "low" : "on"} />)}</span>)}</span></td>
                      </tr>
                      {isOpen && (() => {
                        // Only what the row above cannot show: which item, where
                        // it is, and what they won. Sim age, paste age, crests and
                        // vault progress are already in their columns.
                        const fixes = issues.filter((issue) => issue.item),
                          look = (item: any): Item => {
                            const known = visualItems.get(+item.itemId);
                            return { ...item, ...(known || {}), name: known?.name || item.name || `Item ${item.itemId}`, icon: known?.icon || item.icon || data.itemIcons?.[String(item.itemId)] || historyIcons.get(+item.itemId), bonusList: item.bonusList, itemLevel: item.itemLevel };
                          },
                          // The best way to fill each slot that has no tier yet.
                          bagged = tier.slots.filter((s) => s.state !== "tier").flatMap((s) => {
                            const best = (items: Item[]) => items.filter((item) => slot(item.slot) === s.slot).sort((x, y) => (y.itemLevel || 0) - (x.itemLevel || 0))[0],
                              piece = best(tier.bagTier), base = best(tier.bagBases);
                            return piece ? [{ item: look(piece), note: "equip it", tone: "tier" }] : base ? [{ item: look(base), note: "catalyze it", tone: "base" }] : [];
                          }),
                          thisWeek = Boolean(tier.snapshotAt) && !isBeforeReset(tier.snapshotAt),
                          missing = new Set(tier.slots.filter((s) => s.state !== "tier").map((s) => s.slot)),
                          // Only call out tier where it fills a hole.
                          choices = !thisWeek ? [] : [
                            ...tier.vaultTier.map((item) => missing.has(slot(item.slot)) ? { item: look(item), note: "tier they're missing", tone: "tier" } : { item: look(item), note: "tier" }),
                            ...tier.vaultCatalyst.map((item) => missing.has(slot(item.slot)) ? { item: look(item), note: "catalyze for missing tier", tone: "base" } : { item: look(item), note: "" }),
                            ...tier.vaultOther.map((item) => ({ item: look(item), note: "" })),
                          ];
                        return <tr className="ready-detail-row"><td colSpan={10}>
                          <div className="ready-detail" style={{ "--class": colors[c.class] } as React.CSSProperties}>
                            <section>
                              <h3>Tier <small title={tier.catalystCharges === null ? tier.catalystUnknownReason : "Each charge turns one piece into tier."}><b>{tier.catalystCharges ?? "?"}</b> catalyst {tier.catalystCharges === 1 ? "charge" : "charges"}</small></h3>
                  <div className="tier-slots">
                    {tier.slots.map(({ slot: slotName, state, evidence, source, sourceTrack }) => (
                      <div
                        className={`tier-slot-visual ${state}`}
                        key={slotName}
                        title={`${slotName[0] + slotName.slice(1).toLowerCase()}\n${evidence?.name || "Empty"}${sourceTrack ? ` · ${sourceTrack} track` : ""}\n${TIER_SLOT_HELP[state]}`}
                      >
                        <b
                          className={`slot-track t${/^[CHM]$/.test(trackLetter(source)) ? trackLetter(source) : "X"}`}
                          title={sourceTrack ? `${sourceTrack} track` : "Nothing usable in this slot"}
                        >
                          {trackLetter(source)}
                        </b>
                        {evidence?.itemId ? (
                          <WowItem item={{ ...evidence, ...(visualItems.get(+evidence.itemId) || {}), itemId: +evidence.itemId, bonusList: evidence.bonusList, itemLevel: evidence.itemLevel } as Item} size={32} />
                        ) : (
                          <span className="tier-slot-blank" aria-hidden="true" />
                        )}
                        <span>
                          <strong>{slotName[0] + slotName.slice(1).toLowerCase()}</strong>
                          {/* Only label what the colour cannot say on its own. Red
                              already means "needs a drop"; blue and amber both mean
                              convertible, so those keep a word. */}
                          {state !== "missing" && (
                            <small>
                              {state === "tier" ? "TIER" : state === "stored" ? "IN BAGS" : "CATALYZE"}
                            </small>
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                              {bagged.length > 0 && <><h4>In their bags for the missing slots</h4><ItemNotes items={bagged} /></>}
                            </section>
                            <div className="ready-side">
                              {fixes.length > 0 && <section>
                                <h3>Gear to fix</h3>
                                <ItemNotes items={fixes.map((issue) => ({ item: issue.item!, note: issue.label.toLowerCase(), tone: "fix" }))} />
                              </section>}
                              <section>
                                <h3>In their vault</h3>
                                {choices.length > 0 ? <ItemNotes items={choices} />
                                  : <p>{!thisWeek ? "Unknown. Needs a /simc paste from this week." : "No vault items in this week's paste."}</p>}
                              </section>
                            </div>
                          </div>
                        </td></tr>;
                      })()}
                    </Fragment>;
                  })}
                </tbody>
              </table>
            </div>
            {tierAll.some((row) => row.catalystCharges === null && row.snapshotAt) && (
              <div className="source-warning">
                <CircleAlert />
                <div>
                  <strong>Catalyst charges show “?” — update OnlyFlasks Loot Export.</strong>
                  <span>
                    The SimC addon walks a fixed list of catalyst currency ids that has not
                    been updated for this season, so no <code>/simc</code> paste carries a
                    Venomblight Manaflux balance — Raidbots gets the same four out-of-date
                    ids from the same export. The guild addon now adds the missing id at
                    login: update it, <code>/reload</code>, and re-paste. Until a raider
                    does, their charges stay unknown. Everything else here — equipped tier,
                    bags, Vault and crests — is unaffected.
                  </span>
                </div>
              </div>
            )}
          </section>
        )}
        {view === "wishlist" &&
          (() => {
            const linkNotice = {
              idle: "",
              checking: "Checking your personal link…",
              unknown: "That personal link does not work. It may have been replaced, so ask an officer for a new one.",
              unsupported: "Personal links are not switched on yet. Your link is saved and will work once they are.",
              unreachable: "Could not check your personal link. Reload the page to try again.",
            }[linkState];
            const finding = raiderLock === null && syncState !== "error";
            if (needsLink || linkState === "checking")
              return (
                <section className="wishlist-page wish-gate">
                  <h2>My wishlist</h2>
                  {linkState === "checking" ? <p role="status">{linkNotice}</p>
                    : finding ? <p role="status">Loading your wishlist…</p>
                    : raiderLock === null ? <p role="alert">Google did not answer, so your wishlist could not load. Reload the page to try again.</p> : <>
                    <p role={linkNotice ? "alert" : undefined}>{linkNotice || "Open the personal link an officer sent you. It takes you straight to your own wishlist, and this browser remembers it."}</p>
                    <p>No link yet? Ask an officer for yours.</p>
                    <button type="button" onClick={() => { setView("decisions"); if (!officerUnlocked) setOfficerPrompt(true); }}><Shield /> {officerUnlocked ? "Get my link from Personal links" : "I'm an officer"}</button>
                  </>}
                </section>
              );
            const c =
              data.characters.find((x) => x.id === panelCharacterId) ||
              data.characters[0];
            if (!c)
              return (
                <div className="empty">No roster characters available.</div>
              );
            const selectedSpec = specFor(c);
            const classSpecs = data.specs.filter((s) => s.endsWith(c.class));
            const baseline = data.bis.lists[selectedSpec]?.items || [];
            const current = customWishlists[c.id] || baseline;
            const customized = wishlistIsCustomized(current, baseline);
            // A saved wishlist is a snapshot, and it outranks the BiS list for
            // good - which is the point, right up until a raid opens that it
            // cannot know about. Then it silently keeps answering "wants
            // nothing here" for a boss it has never seen, and the raider has no
            // way to tell: the page looks exactly the same as a list they
            // deliberately left alone.
            //
            // Say so rather than quietly substituting the BiS list. The picks
            // are theirs; what they are owed is knowing the picks are stale.
            const staleRaids = customWishlists[c.id]
              ? [...new Set(data.raid.bosses.map((boss) => boss.raid).filter(Boolean))].filter((raidName) => {
                  const onThisRaid = new Set(
                    data.raid.bosses
                      .filter((boss) => boss.raid === raidName)
                      .flatMap((boss) => boss.items.map((item) => +item.itemId)),
                  );
                  return (
                    baseline.some((item) => onThisRaid.has(+item.itemId)) &&
                    !current.some((item) => onThisRaid.has(+item.itemId))
                  );
                })
              : [];
            const save = (items: Item[]) => {
              const next = { ...customWishlists, [c.id]: items };
              setCustomWishlists(next);
              setSyncState("idle");
              localStorage.setItem(
                "onlyflasks-custom-wishlists-v3",
                JSON.stringify(next),
              );
            };
            const submit = async () => {
              if (!wishlistApiUrl) return;
              setSyncState("saving");
              setSaveError("");
              try {
                const response = await fetch(wishlistApiUrl, {
                  method: "POST",
                  headers: { "Content-Type": "text/plain;charset=utf-8" },
                  body: JSON.stringify(signed({
                    characterId: c.id,
                    characterName: c.name,
                    characterClass: c.class,
                    lootSpec: selectedSpec,
                    wishlist: current,
                    version: 1,
                  })),
                });
                const payload = await readJson(response, "saveWishlist");
                if (!payload.ok)
                  throw new Error(payload.error || "Submission failed");
                const sharedResponse = await fetch(wishlistApiUrl, { cache: "no-store" });
                const shared = await readJson(sharedResponse, "The board");
                if (!shared.ok) throw new Error(shared.error || "Saved, but could not verify the shared wishlist");
                const verifiedLists: Record<number, Item[]> = {}, verifiedSpecs: Record<number, string> = {};
                for (const entry of shared.wishlists || []) {
                  verifiedLists[+entry.characterId] = entry.wishlist || [];
                  verifiedSpecs[+entry.characterId] = entry.lootSpec;
                }
                setSimcSnapshots(shared.simcSnapshots || {});
                setQeReports(shared.qeReports || {});
                setQeQueue(shared.qeQueue || {});
                setSharedWishlists(verifiedLists);
                setCustomWishlists(verifiedLists);
                setSpecs((existing) => ({ ...existing, ...verifiedSpecs }));
                localStorage.setItem("onlyflasks-custom-wishlists-v3", JSON.stringify(verifiedLists));
                localStorage.setItem("onlyflasks-board-specs-v2", JSON.stringify({ ...specs, ...verifiedSpecs }));
                setSyncState("saved");
                setTimeout(() => setSyncState("idle"), 2500);
              } catch (error) {
                console.error(error);
                setSaveError(error instanceof Error ? error.message : "");
                setSyncState("error");
              }
            };
            const qeJob = qeQueue[String(c.id)]?.state && qeQueue[String(c.id)].state !== "done" ? qeQueue[String(c.id)] : null,
              qeStored = qeReports[String(c.id)],
              qeFresh = Boolean(qeStored?.capturedAt) && !isBeforeReset(qeStored.capturedAt),
              qeHave = qeFresh ? Object.keys(qeStored.difficulties || {}) : [];
            // What this character still owes this week. Both expire at reset.
            const newestSim = simTimestamps(data.sims, c.id)[0],
              simCurrent = Boolean(newestSim) && !isBeforeReset(newestSim),
              captureAt = simcSnapshots[c.id]?.capturedAt,
              captureCurrent = Boolean(captureAt) && !isBeforeReset(captureAt),
              simcOutstanding = [
                simCurrent ? "" : "droptimizer sim",
                captureCurrent ? "" : "/simc capture",
              ].filter(Boolean);
            // Plain const, not a hook: this block runs inside a JSX IIFE.
            const pasted = simcText.trim(),
              simcCheck = pasted.length >= 100 ? inspectSimcExport(pasted) : null,
              wrongCharacter = Boolean(simcCheck?.character && norm(simcCheck.character) !== norm(c.name));
            const submitSim = async () => {
              if (!wishlistApiUrl || !simcText.trim()) return;
              // Checked here as well as on a timer: this is the one action where
              // running old code silently writes wrong data, rather than just
              // showing a stale page.
              if (await deployedBundleDiffers()) {
                setStaleBuild(true);
                setSimState("error");
                setSimMessage("This tab is running an older version of the board. Reload the page, then paste again — otherwise your gear is saved by the old code.");
                return;
              }
              // A <select> whose value matches no option still DISPLAYS the first
              // one, so a character with no default spec looks configured while
              // selectedSpec is "". That reached Apps Script as an empty lootSpec
              // and came back as a validation error the code below then blamed on
              // an outdated deployment. Catch it here, where the cause is known.
              if (!selectedSpec) {
                setSimState("error");
                setSimMessage("Pick a loot specialization first — none is selected for this character yet, even though the dropdown shows one.");
                logSimcAttempt(wishlistApiUrl, c, "", "spec-check", false, "no loot spec selected", simcText.trim());
                return;
              }
              // Store the whole vault and bags, and let each view decide what it
              // cares about. This used to filter to tier slots here, at capture,
              // which threw the rest away permanently - so the audit view could
              // never show a full vault, and vaultOther below was always empty
              // however it was rendered. Filtering belongs at display; discarding
              // at capture cannot be undone.
              //
              // Apps Script still caps this: 50 bag items, 20 vault, 45KB total.
              const parsedSnapshot = parseSimcSnapshot(simcText.trim()),
                snapshot = parsedSnapshot;
              if (norm(parsedSnapshot.character) !== norm(c.name)) {
                setSimState("error");
                setSimMessage(`This /simc export belongs to ${parsedSnapshot.character || "another character"}, not ${c.name}.`);
                logSimcAttempt(wishlistApiUrl, c, selectedSpec, "character-check", false, `export is for ${parsedSnapshot.character || "unknown"}`, simcText.trim());
                return;
              }
              const before = simFreshness(data.sims, c.id, simSpecName(c, selectedSpec));
              setSimState("submitting");
              setSimMessage("Submitting all three raid difficulties…");
              setSimReports([]);
              try {
                const snapshotResult = await postAction(wishlistApiUrl,
                  { action: "saveSimcSnapshot", characterId: c.id, characterName: c.name, lootSpec: selectedSpec, snapshot, simc: simcText.trim() },
                  "saveSimcSnapshot");
                if (!snapshotResult.ok || !snapshotResult.snapshot) {
                  // Only saveWishlist_ says these, and doPost falls through to it
                  // for an action the deployment does not have. saveSimcSnapshot_'s
                  // own complaint is "Character identity, lootSpec, and snapshot
                  // are required." — one word apart, and it used to match here, so
                  // any thin payload to a perfectly current deployment was reported
                  // as an outdated one. Match the fallthrough, not the prefix.
                  const deploymentMissing = /character identity and lootSpec are required|wishlist must contain/i.test(String(snapshotResult.error || ""));
                  throw new Error(deploymentMissing
                    ? "The Google Apps Script deployment is outdated and does not support SimC audit snapshots yet."
                    : servedByBoardRead(snapshotResult)
                      ? REDIRECTED_POST
                      : snapshotResult.error || "Could not save the SimC audit snapshot");
                }
                setSimcSnapshots((existing) => ({ ...existing, [c.id]: snapshotResult.snapshot }));
                logSimcAttempt(wishlistApiUrl, c, selectedSpec, "snapshot", true);
                // Healers rank on QE, so three Raidbots runs would burn their
                // time and produce numbers the board deliberately ignores. The
                // /simc paste still matters: tier, vault, crests and bags all
                // come from it, and no sim provides those.
                if (inferredRole(c) === "Healer") {
                  // QE only computes in a browser, so the board parks the export
                  // and a worker drives QE Live with it.
                  const queueResult = await postAction(wishlistApiUrl,
                    { action: "queueQeRun", characterId: c.id, characterName: c.name, lootSpec: selectedSpec, simc: simcText.trim() },
                    "queueQeRun");
                  // ok alone is not enough: the board read is ok too, and taking
                  // it for a queued run left the panel promising QE results that
                  // nothing was ever going to produce.
                  if (servedByBoardRead(queueResult)) throw new Error(REDIRECTED_POST);
                  if (!queueResult.ok) throw new Error(queueResult.error || "Could not queue the QE run.");
                  // Keep whether the dispatch landed: "pending" means a run is
                  // seconds away when it did, and up to 15 minutes when it did
                  // not, and the panel should not promise the wrong one.
                  setQeQueue((current) => ({ ...current, [String(c.id)]: { state: "pending", requestedAt: queueResult.requestedAt, characterName: c.name, lootSpec: selectedSpec, error: "", dispatched: queueResult.dispatched } }));
                  setSimState("uploaded");
                  setSimMessage(queueResult.dispatched
                    ? "Gear captured. QE is running now for all three difficulties — the panel below updates itself, no reload needed."
                    : "Gear captured and QE queued. It runs on the next sync, usually within 15 minutes.");
                  return;
                }
                const difficulties: Difficulty[] = ["normal", "heroic", "mythic"];
                const jobs: { difficulty: Difficulty; simId: string; reportUrl: string }[] = [];
                for (let index = 0; index < difficulties.length; index++) {
                  const simDifficulty = difficulties[index], label = raidbotDifficulty[simDifficulty].label;
                  setSimMessage(`${label} · submitting ${index + 1} of 3…`);
                  const result = await postAction(wishlistApiUrl,
                    { action: "submitDroptimizer", characterId: c.id, payload: droptimizerPayload(simcText.trim(), c, selectedSpec, simDifficulty) },
                    "submitDroptimizer");
                  // Blaming Raidbots for a request that never left Google sent
                  // raiders to check a sim queue that had never heard of them.
                  if (servedByBoardRead(result)) throw new Error(`${label}: ${REDIRECTED_POST}`);
                  if (!result.ok || !result.simId) throw new Error(`${label}: ${result.error || "Raidbots submission failed"}`);
                  jobs.push({ difficulty: simDifficulty, simId: result.simId, reportUrl: result.reportUrl || `https://www.raidbots.com/simbot/report/${result.simId}` });
                  setSimReports(jobs.map((job) => ({ difficulty: job.difficulty, url: job.reportUrl, state: "queued" })));
                }
                setSimState("running");
                setSimReports(jobs.map((job) => ({ difficulty: job.difficulty, url: job.reportUrl, state: "running" })));
                // Write it here, not after the uploads. Everything from this
                // point on is polling that a refresh throws away, and that is
                // exactly when there is something worth resuming - recording it
                // only on success meant a mid-run refresh left no trace and the
                // resume button never appeared.
                localStorage.setItem("onlyflasks-pending-sim-refresh-v1", JSON.stringify({
                  characterId: c.id,
                  selectedSpec,
                  before,
                  reportUrls: jobs.map((job) => ({ difficulty: job.difficulty, url: job.reportUrl, simId: job.simId })),
                }));
                for (let index = 0; index < jobs.length; index++) {
                  const job = jobs[index], label = raidbotDifficulty[job.difficulty].label;
                  setSimReports((reports) => reports.map((report) => report.difficulty === job.difficulty ? { ...report, state: "running" } : report));
                  setSimMessage(`${label} · waiting for report ${index + 1} of 3…`);
                  let uploaded = false;
                  for (let attempt = 0; attempt < 180; attempt++) {
                    await new Promise((resolve) => window.setTimeout(resolve, 10000));
                    const reportResponse = await fetch(`https://www.raidbots.com/reports/${encodeURIComponent(job.simId)}/data.json`, { cache: "no-store" });
                    if (reportResponse.status === 403 || reportResponse.status === 404) continue;
                    if (reportResponse.ok) {
                      const report = await readJson(reportResponse, `${label} report`);
                      if (report.error || report.errors || report.meta?.error) throw new Error(`${label}: ${String(report.error || report.meta?.error || "Raidbots simulation failed")}`);
                    } else throw new Error(`${label}: Raidbots status check failed (${reportResponse.status}).`);
                    setSimMessage(`${label} · report complete, uploading to WoWAudit…`);
                    for (let uploadAttempt = 0; uploadAttempt < 3; uploadAttempt++) {
                      let status;
                      try {
                        status = await postAction(wishlistApiUrl,
                          { action: "checkDroptimizer", simId: job.simId, reportReady: true, upload: true,
                            characterId: c.id, characterName: c.name, configurationName: "Single Target", replaceManualEdits: false },
                          "checkDroptimizer");
                      } catch (error) {
                        // The sim is finished either way; a garbled reply here
                        // says nothing about that, so spend the remaining
                        // attempts rather than discarding a completed run.
                        if (!isTransient(error) || uploadAttempt === 2) throw error;
                        await new Promise((resolve) => window.setTimeout(resolve, (uploadAttempt + 1) * 3000));
                        continue;
                      }
                      if (status.ok && status.state === "uploaded") { uploaded = true; break; }
                      // A redirected POST is not a rejected upload. Apps Script
                      // uploads before it answers, so the reply is the only thing
                      // that went missing - and the pending-sim trigger closes it
                      // out regardless. Saying "upload failed" here sent a raider
                      // to re-sim work that was already on WoWAudit.
                      if (uploadAttempt === 2)
                        throw new Error(`${label}: ${servedByBoardRead(status) ? REDIRECTED_POST : status.error || "WoWAudit upload failed"}`);
                      await new Promise((resolve) => window.setTimeout(resolve, (uploadAttempt + 1) * 3000));
                    }
                    if (uploaded) break;
                  }
                  if (!uploaded) throw new Error(`${label} is still running. Use its report link to check it later.`);
                  setSimReports((reports) => reports.map((report) => report.difficulty === job.difficulty ? { ...report, state: "uploaded" } : report));
                }
                localStorage.setItem("onlyflasks-pending-sim-refresh-v1", JSON.stringify({
                  characterId: c.id,
                  selectedSpec,
                  before,
                  // simId, not just the link. The upload to WoWAudit happens in
                  // this tab, so closing it strands a sim that Raidbots has
                  // already finished - and without the id there is no way to
                  // pick it back up.
                  reportUrls: jobs.map((job) => ({ difficulty: job.difficulty, url: job.reportUrl, simId: job.simId })),
                }));
                await refreshLiveSims({ before, character: c, selectedSpec, attempts: 13 });
                logSimcAttempt(wishlistApiUrl, c, selectedSpec, "submitted", true, `${jobs.length} difficulties`);
              } catch (error) {
                setSimState("error");
                const detail = error instanceof Error ? error.message : "Simulation failed";
                // Once Raidbots has the jobs the board owns them: the simIds are
                // recorded and a trigger finishes the upload whatever happens
                // here. Twenty-five people pasting at once is exactly when this
                // path throttles, and reporting a bare failure would send them
                // all to re-paste - more load, for sims that were already in
                // hand. Say which it is.
                const submitted = simReports.length > 0;
                setSimMessage(submitted
                  ? `${detail} — your sims are already with Raidbots and the board will finish uploading them within 5 minutes. You can close this page; do not re-paste.`
                  : detail);
                // Everything past the snapshot lands here: the Raidbots submit,
                // each difficulty, and the WoWAudit upload. That is exactly the
                // stretch where a raider sees a sim run and the board still ends
                // up with nothing.
                logSimcAttempt(wishlistApiUrl, c, selectedSpec, "submit", false, detail, simcText.trim());
              }
            };
            const retrySimRefresh = async () => {
              let pending: any = null;
              try { pending = JSON.parse(localStorage.getItem("onlyflasks-pending-sim-refresh-v1") || "null"); } catch { /* ignore damaged local state */ }
              const matches = pending && +pending.characterId === +c.id && pending.selectedSpec === selectedSpec;
              if (matches && Array.isArray(pending.reportUrls)) {
                setSimReports(pending.reportUrls.map((report: any) => ({ ...report, state: "uploaded" })));
              }
              await refreshLiveSims({
                before: matches ? pending.before : undefined,
                character: c,
                selectedSpec,
                attempts: matches ? 13 : 1,
              });
            };
            const allCandidates = [
              ...(data.seasonLoot?.items || []).map((i) => ({
                ...i,
                drop: i.encounter ? `${i.encounter} · ${i.source}` : i.source,
              })),
              ...data.raid.bosses.flatMap((b) =>
                b.items.map((i) => ({ ...i, drop: b.name })),
              ),
              ...classSpecs.flatMap((s) => data.bis.lists[s]?.items || []),
            ];
            const candidateMap = new Map<number, Item>();
            for (const item of allCandidates) {
              const existing = candidateMap.get(item.itemId);
              candidateMap.set(
                item.itemId,
                existing
                  ? {
                      ...existing,
                      ...item,
                      slot: item.slot || existing.slot,
                      armorType: item.armorType || existing.armorType,
                      icon: item.icon || existing.icon,
                      drop: item.drop || existing.drop,
                    }
                  : item,
              );
            }
            const uniqueCandidates = [...candidateMap.values()].filter((i) =>
              itemEligibleForSpec(i, c, selectedSpec),
            );
            const savedList = sharedWishlists[c.id] || baseline,
              unsaved = unsavedChanges(current, savedList),
              wanted = new Set([...current, ...baseline].flatMap((i) => [+i.itemId, Number(i.sourceItemId || 0)])),
              snapshot = simcSnapshots[c.id],
              bags: Item[] = snapshot && !isBeforeReset(snapshot.capturedAt) ? snapshot.bags || [] : [],
              byId = (id?: number) => visualItems.get(Number(id)) || uniqueCandidates.find((i) => +i.itemId === Number(id)),
              isCrafted = (i: Item) => Boolean(i.crafted || /craft/i.test(i.drop || "")),
              // Raid drops carry no boss of their own, and some guide entries
              // describe the source in a sentence. The boss table knows both.
              where = (i: Item) => {
                if (isCrafted(i)) return i.drop || "Crafted";
                const boss = data.raid.bosses.find((b) => b.items.some((x) => +x.itemId === +i.itemId));
                return [...new Set(boss ? [boss.name, boss.raid || data.raid.raid] : [i.encounter || i.drop, i.source].filter(Boolean))].join(" · ") || "Raid";
              },
              // Where this slot stands today, best news first.
              standing = (target: Item): { tone: "have" | "close" | "need"; text: string } => {
                const exact = c.equipment.find((i) => +i.itemId === +target.itemId),
                  base = target.sourceItemId ? c.equipment.find((i) => +i.itemId === Number(target.sourceItemId)) : undefined,
                  worn = exact || catalyzedInSlot(data, c, target);
                if (exact && target.catalyst && catalystStatsMatch(exact, byId(target.sourceItemId)) === false)
                  return { tone: "close", text: `Equipped ${exact.itemLevel}, from a different base` };
                if (worn) return { tone: "have", text: `Equipped ${worn.itemLevel}` };
                if (base) return { tone: "close", text: "Wearing the base, catalyze it" };
                if (bags.some((i) => +i.itemId === +target.itemId || +i.itemId === Number(target.sourceItemId || 0))) return { tone: "close", text: "In your bags" };
                const now = equippedGroup(c, target);
                return { tone: "need", text: now.length === 1 ? `Wearing ${now[0].name} ${now[0].itemLevel}` : "Not equipped" };
              },
              rows = wishlistSlots(current).map((row) => ({ ...row, standing: standing(row.item) })),
              equippedCount = rows.filter((row) => row.standing.tone === "have").length,
              pictured = (i: Item): Item => ({ ...i, icon: i.icon || data.itemIcons?.[String(i.itemId)] || historyIcons.get(+i.itemId) }),
              // Until the sheet answers, the list on screen may not be theirs.
              loading = syncState === "loading";
            const wishlistSorts: Sorts<(typeof rows)[number]> = {
              worn: { label: "Still needed first", value: (row) => ["need", "close", "have"].indexOf(row.standing.tone) },
              item: { label: "Item name", value: (row) => row.item.name },
              source: { label: "Source", value: (row) => row.item.drop || "" },
            };
            const wishlistRows = arrange(rows, (row) => [
              row.item.name, row.label, slotWords(row.key), row.item.drop, byId(row.item.sourceItemId)?.name,
              isCrafted(row.item) ? "crafted" : "", row.item.catalyst ? "catalyst tier" : "",
              { have: "equipped", close: "almost", need: "needed" }[row.standing.tone],
            ], wishlistSorts);
            // Everything the picker can offer for one slot.
            const picking = rows.find((row) => row.originalIndex === pickingSlot),
              optionsFor = (row: (typeof rows)[number]) => {
                const tierId = Number(tierIdForTargetSlot(data, c, row.item) || 0),
                  tierMeta = Object.values(data.bis.lists).flatMap((x) => x.items).find((i) => +i.itemId === tierId),
                  choices = withoutDuplicates(uniqueCandidates.filter((i) => slot(i.slot) === row.key && !i.catalyst), wanted),
                  others = new Set(rows.filter((x) => x.key === row.key && x.originalIndex !== row.originalIndex).map((x) => +x.item.itemId)),
                  gain = (i: Item) => {
                    const boss = data.raid.bosses.find((b) => b.items.some((x) => +x.itemId === +i.itemId)),
                      value = boss ? simFor(data, c, i, boss, difficulty, selectedSpec) : null;
                    return value !== null && value > 0 ? [`+${value.toFixed(1)}% sim`] : [];
                  },
                  option = (pick: Item, from: Item, group: string): PickOption => ({
                    pick, show: pictured(from), group, where: where(from), taken: others.has(+pick.itemId),
                    tags: [...gain(from), ...(c.equipment.some((i) => +i.itemId === +from.itemId) ? ["Equipped"] : []), ...(from.secondaryStats || []).filter((s) => s.value > 0).map((s) => ({ CRIT: "Crit", HASTE: "Haste", MASTERY: "Mastery", VERSATILITY: "Vers" }[s.type.replace(/_RATING$/, "")] || "")).filter(Boolean)],
                  }),
                  kind = (i: Item) => isCrafted(i) ? "Crafted" : /mythic/i.test(i.sourceType || "") ? "Mythic+" : "Raid",
                  order = ["Raid", "Mythic+", "Crafted"],
                  sorted = [...choices].sort((x, y) => order.indexOf(kind(x)) - order.indexOf(kind(y)) || x.name.localeCompare(y.name)),
                  convert = (i: Item): Item => ({ ...(row.item.catalyst ? row.item : tierMeta!), slot: row.item.slot, sourceItemId: i.itemId, catalyst: true, crafted: false, drop: `Catalyst from ${i.source || i.drop || i.name}` }),
                  suggested = baseline.filter((i) => slot(i.slot) === row.key),
                  // The saved pick always heads the list, even when it is a tier
                  // piece no boss table names: a list that cannot show what is
                  // chosen looks like something else is.
                  lead = (wantCatalyst: boolean) => [
                    ...suggested.map((i) => ({ i, group: "Icy Veins pick" })),
                    ...(suggested.some((i) => samePick(i, row.item)) ? [] : [{ i: row.item, group: "Your pick" }]),
                  ].filter(({ i }) => Boolean(i.catalyst) === wantCatalyst),
                  build = (wantCatalyst: boolean, rest: Item[]): PickOption[] => {
                    const top = lead(wantCatalyst).map(({ i, group }) => option(i, wantCatalyst ? byId(i.sourceItemId) || i : i, group));
                    return [...top, ...rest.map((i) => option(wantCatalyst ? convert(i) : i, i, kind(i))).filter((x) => !top.some((t) => samePick(t.pick, x.pick)))];
                  };
                return {
                  plain: build(false, sorted),
                  catalyst: tierId && (tierMeta || row.item.catalyst) ? build(true, sorted.filter((i) => !isCrafted(i) && !i.tierToken && +i.itemId !== tierId)) : [],
                };
              };
            const undo = () => {
              const next = { ...customWishlists };
              if (sharedWishlists[c.id]) next[c.id] = sharedWishlists[c.id];
              else delete next[c.id];
              setCustomWishlists(next);
              setSyncState("idle");
              localStorage.setItem("onlyflasks-custom-wishlists-v3", JSON.stringify(next));
            };
            const wishRow = (row: (typeof rows)[number]) => {
              const base = row.item.catalyst ? byId(row.item.sourceItemId) : undefined,
                changed = !samePick(row.item, savedList[row.originalIndex]);
              return <div className={`wish-row ${row.standing.tone}`} key={row.originalIndex}>
                <WowItem item={pictured(row.item)} size={44} />
                <button type="button" disabled={loading} aria-haspopup="dialog" aria-label={`${row.label}: ${row.item.name}. ${row.standing.text}. Change`} onClick={() => setPickingSlot(row.originalIndex)}>
                  <span className="wish-main">
                    <small>{row.label}{changed && <em>Not saved</em>}</small>
                    <strong>{row.item.name}</strong>
                    <span>{base ? `Catalyze ${base.name} · ${where(base)}` : where(row.item)}</span>
                  </span>
                  <span className="wish-side"><b>{row.standing.text}</b><i>Change</i></span>
                </button>
              </div>;
            };
            return (
              <section className="wishlist-page">
                <div className="wish-head">
                  <div>
                    <h2>My wishlist</h2>
                    <p>What you want from loot this season. It starts as the Icy Veins list for your spec. Click any slot to change it.</p>
                  </div>
                  <div className="wish-who">
                  {ownId ? <div className="wish-me">
                    <small>Your character</small>
                    <p><strong style={{ color: colors[c.class] }}>{c.name}</strong></p>
                  </div> :
                  <label>
                    <small>Character</small>
                    <div
                      className="character-select-wrap"
                      style={
                        { "--class": colors[c.class] } as React.CSSProperties
                      }
                    >
                      <i />
                      <select
                        value={c.id}
                        onChange={(e) => {
                          setWishlistCharacter(+e.target.value);
                          setPickingSlot(null);
                          localStorage.setItem("onlyflasks-wishlist-character", e.target.value);
                          setSimcText(readSimcDrafts()[String(+e.target.value)] || "");
                          setSimState("idle");
                          setSimMessage("");
                          setSimReports([]);
                          setSyncState("idle");
                        }}
                      >
                        {[...data.characters]
                          .sort((a, b) =>
                            a.name.localeCompare(b.name, undefined, {
                              sensitivity: "base",
                            }),
                          )
                          .map((x) => (
                            <option
                              value={x.id}
                              key={x.id}
                              style={{ color: colors[x.class] }}
                            >
                              {roleGlyph(x)} {x.name}
                            </option>
                          ))}
                      </select>
                      <em
                        className={`picker-role ${inferredRole(c).toLowerCase()}`}
                        title={inferredRole(c)}
                        aria-label={inferredRole(c)}
                      >
                        {inferredRole(c) === "Tank" ? (
                          <Shield />
                        ) : inferredRole(c) === "Healer" ? (
                          <HeartPulse />
                        ) : (
                          <Swords />
                        )}
                      </em>
                    </div>
                  </label>}
                  <label>
                    <small>Loot spec</small>
                    <select
                      value={selectedSpec}
                      onChange={(e) => {
                        // A new spec starts from that spec's Icy Veins list.
                        if (customized && !window.confirm(`Switch to ${e.target.value}? Your custom picks for ${selectedSpec} will be replaced by the Icy Veins list for the new spec.`)) return;
                        void chooseSpec(c, e.target.value);
                        const nextLists = { ...customWishlists };
                        delete nextLists[c.id];
                        setCustomWishlists(nextLists);
                        localStorage.setItem(
                          "onlyflasks-custom-wishlists-v3",
                          JSON.stringify(nextLists),
                        );
                        // This one really does clear: the panel is asking for a
                        // fresh export for the new spec, so leaving the old one
                        // in the box would be arguing with itself.
                        setSimcText("");
                        writeSimcDraft(c.id, "");
                        setSimState("idle");
                        setSimMessage("This loot spec needs its own simulations. Save the wishlist, then paste a fresh /simc export.");
                        setSimReports([]);
                        setSyncState("idle");
                      }}
                    >
                      {/* A <select> whose value matches no option still renders
                          the first one, so an unlisted spec looks selected when
                          it is not — the exact trap an empty spec fell into.
                          Always carry an option for the current value. */}
                      {!classSpecs.includes(selectedSpec) && (
                        <option value={selectedSpec}>
                          {selectedSpec ? `${selectedSpec} — no BiS list` : "Select a loot specialization…"}
                        </option>
                      )}
                      {classSpecs.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  </div>
                </div>
                {linkNotice && <p className="wish-link-notice" role="status">{linkNotice}</p>}
                {staleRaids.length > 0 && (
                  <div className="wishlist-stale" role="status">
                    <CircleAlert />
                    <span>
                      <b>
                        This wishlist predates {staleRaids.join(" and ")}.
                      </b>
                      <small>
                        It was saved before that raid was on the board, so it
                        asks for nothing from it — and the board takes your saved
                        list over the Icy Veins one. Review the items below and
                        save again to pick those up.
                      </small>
                    </span>
                  </div>
                )}
                <details className={`simc-disclosure ${simcOutstanding.length ? "needed" : "done"}`} style={loading ? { visibility: "hidden" } : undefined}>
                  <summary>
                    <span className="simc-summary-copy">
                      <b>{simcOutstanding.length ? "Needed this week" : "Done this week"}</b>
                      <strong>
                        {simcOutstanding.length
                          ? simcOutstanding.length === 2 ? "Paste your /simc to update your sims" : `Your ${simcOutstanding[0] === "droptimizer sim" ? "sim" : "/simc paste"} is out of date`
                          : "Your sims are up to date"}
                      </strong>
                      <em>
                        {simcOutstanding.length
                          ? "One paste runs your sims and fills in your tier, vault and crests."
                          : `Simmed ${relativeAge(newestSim)}, pasted ${relativeAge(captureAt)}. Do it again after Tuesday's reset.`}
                      </em>
                    </span>
                    <ChevronDown />
                  </summary>
                {simmedElsewhere(c) && (
                  <div className="spec-mismatch" role="alert">
                    <CircleAlert />
                    <span>
                      <strong>Your sims are for {simmedElsewhere(c)}, but this character is set to {specFor(c)}.</strong>{" "}
                      Loot is ranked on the spec chosen here, so nothing shows. Switch the loot
                      spec above to {simmedElsewhere(c)}, or re-sim as {specFor(c)}.
                    </span>
                    <button type="button" onClick={() => void chooseSpec(c, simmedElsewhere(c))}>
                      Use {simmedElsewhere(c)}
                    </button>
                  </div>
                )}
                {(pendingSims[String(c.id)] || []).filter((job: any) => job.state === "pending" || job.state === "error").length > 0 && (
                  /* Server-side status, so it reads the same after closing the
                     tab, refreshing, or opening the board somewhere else. The
                     upload finishes without this page either way. */
                  <div className="sim-status-strip">
                    {(pendingSims[String(c.id)] || [])
                      .filter((job: any) => job.state === "pending" || job.state === "error")
                      .map((job: any) => (
                        <span className={job.state === "error" ? "bad" : "busy"} key={job.simId}>
                          <b>{String(job.difficulty || "raid").replace("raid-", "")}</b>
                          {job.state === "error"
                            ? `failed — ${job.error || "see the paste log"}`
                            : `with Raidbots since ${relativeAge(job.submittedAt)} — the board uploads it automatically, retrying if Raidbots is busy. Nothing to do.`}
                        </span>
                      ))}
                  </div>
                )}
                <section className={`simc-panel ${simState}`}>
                  <div className="simc-panel-head">
                    <div>
                      <h3>Update my sims</h3>
                      <p>Type <code>/simc</code> in game, copy everything, and paste it here. {inferredRole(c) === "Healer" ? "QE Live runs for Normal, Heroic and Mythic." : "Normal, Heroic and Mythic sims run and upload for you."}</p>
                    </div>
                    {simReports.length > 0 && <div className="sim-report-links">{simReports.map((report) => <a className={report.state} href={report.url} target="_blank" rel="noreferrer" key={report.difficulty}><b>{report.difficulty[0].toUpperCase()}</b><span className="sim-report-copy"><strong>{raidbotDifficulty[report.difficulty].label}</strong><small>{report.state === "uploaded" ? "Added to WoWAudit" : report.state === "running" ? "Running on Raidbots" : "Submitted"}</small></span><em>View ↗</em></a>)}</div>}
                  </div>
                  <textarea
                    value={simcText}
                    onChange={(e) => { setSimcText(e.target.value); writeSimcDraft(c.id, e.target.value); }}
                    placeholder={'hunter="Character"\nlevel=90\n…'}
                    aria-label="SimulationCraft export"
                  />
                  {simcCheck && (
                    <div className={`simc-check ${wrongCharacter ? "bad" : simcCheck.hasCurrencies ? "good" : "warn"}`}>
                      {wrongCharacter ? (
                        <><CircleAlert /><span><strong>This export belongs to {simcCheck.character}, not {c.name}.</strong> Paste {c.name}&rsquo;s own <code>/simc</code>.</span></>
                      ) : simcCheck.hasCurrencies ? (
                        <><ClipboardCheck /><span><strong>{simcCheck.character} &middot; {simcCheck.bags} bag {simcCheck.bags === 1 ? "item" : "items"}, {simcCheck.vault} vault.</strong> Crests and catalyst charges came through.</span></>
                      ) : (
                        <><CircleAlert /><span>
                          <strong>No currencies in this export &mdash; crests and catalyst charges will be blank.</strong>{" "}
                          {simcCheck.addonStale
                            ? <>Your SimulationCraft addon is <b>{simcCheck.addon}</b> but the game is <b>{simcCheck.client}</b>. Update the addon and run <code>/simc</code> again.</>
                            : <>Update the SimulationCraft addon and run <code>/simc</code> again.</>}{" "}
                          Gear, bags and vault are still fine, so you can submit anyway.
                        </span></>
                      )}
                    </div>
                  )}
                  <div className="simc-actions">
                    <span>{simMessage || "Nothing is sent until you press the button."}</span>
                    <div className="simc-action-buttons">
                    <button className="refresh-sims" disabled={!wishlistApiUrl || simState === "submitting" || simState === "running" || simState === "refreshing"} onClick={retrySimRefresh}>
                      <RefreshCw /> Refresh existing sims
                    </button>
                    <button disabled={!wishlistApiUrl || simcText.trim().length < 100 || wrongCharacter || simState === "submitting" || simState === "running" || simState === "refreshing"} onClick={submitSim}>
                      {simState === "submitting" ? "Submitting simulations…" : simState === "running" ? "Updating simulations…" : simState === "error" ? "Retry simulation update" : simState === "uploaded" ? "Update simulations again" : simcCheck && !simcCheck.hasCurrencies && !wrongCharacter ? "Submit without crest data" : "Update my simulations"}
                    </button>
                    </div>
                  </div>
                  {inferredRole(c) === "Healer" && (
                    <div className={`qe-steps ${qeHave.length === 3 ? "done" : qeJob?.state === "error" ? "failed" : qeJob ? "running" : ""}`}>
                      <div className="qe-step-head">
                        <b>QE Live: your loot ranking</b>
                        {/* "Queued" and "running" are different facts and the panel
                            used to call both of them running — so a job still
                            waiting on the worker claimed to be underway, which is
                            what makes 40 seconds of yellow look broken. */}
                        <span>
                          {qeJob?.state === "error"
                            ? `Failed: ${qeJob.error || "unknown error"}. Re-paste to retry.`
                            : qeJob?.state === "running"
                              ? `Running · started ${relativeAge(qeJob.requestedAt)}`
                              : qeJob
                                ? `Queued ${relativeAge(qeJob.requestedAt)}${qeJob.dispatched === false ? " · waiting for the next sync" : qeJob.dispatched ? " · starting now" : ""}`
                                : qeHave.length === 3
                                  ? `Scored from your ${qeStored.spec} export, ${relativeAge(qeStored.capturedAt)}.`
                                  : "Paste your /simc above. QE is run for you."}
                        </span>
                      </div>
                      <div className="qe-own-report">
                        {/* Running QE yourself takes seconds - the page is already
                            open and it computes locally. The worker exists so a
                            healer does not have to, not because it is faster. So
                            take a report they ran: QE's report API is CORS-open,
                            which is why the board can read one directly. */}
                        <label>
                          <small>Already ran it? Paste the QE report link</small>
                          <div className="qe-own-row">
                            <input
                              type="text"
                              value={qeLink}
                              placeholder="https://questionablyepic.com/live/upgradereport/…"
                              onChange={(e) => { setQeLink(e.target.value); setQeLinkState("idle"); setQeLinkMessage(""); }}
                            />
                            <button
                              type="button"
                              disabled={!qeLink.trim() || qeLinkState === "saving" || !wishlistApiUrl}
                              onClick={async () => {
                                setQeLinkState("saving");
                                setQeLinkMessage("Reading the report…");
                                try {
                                  const id = qeReportId(qeLink.trim());
                                  const report = qeReportSummary(await (await fetch(qeReportUrl(id))).text());
                                  const difficulties = Object.keys(report.difficulties || {});
                                  if (!difficulties.length) throw new Error("That report has no raid scores in it.");
                                  if (report.character && norm(report.character) !== norm(c.name))
                                    throw new Error(`That report is for ${report.character}, not ${c.name}.`);
                                  const saved = await postAction(wishlistApiUrl,
                                    { action: "saveQeReport", characterId: c.id, characterName: c.name, lootSpec: selectedSpec,
                                      // One report is one difficulty, so name the id per difficulty the
                                      // same way the worker does - each score keeps a link to its run.
                                      report: { ...report, reportIds: Object.fromEntries(difficulties.map((d) => [d, id])) } },
                                    "saveQeReport");
                                  if (servedByBoardRead(saved)) throw new Error(REDIRECTED_POST);
                                  if (!saved.ok || !saved.report) throw new Error(saved.error || "The board could not save that report.");
                                  setQeReports((current) => ({ ...current, [String(c.id)]: saved.report }));
                                  setQeLink("");
                                  setQeLinkState("saved");
                                  setQeLinkMessage(`Saved ${difficulties.join(", ")}.`);
                                } catch (error) {
                                  setQeLinkState("error");
                                  setQeLinkMessage(error instanceof Error ? error.message : "Could not read that report.");
                                }
                              }}
                            >
                              {qeLinkState === "saving" ? "Reading…" : "Use it"}
                            </button>
                          </div>
                          {qeLinkMessage && <em className={qeLinkState}>{qeLinkMessage}</em>}
                        </label>
                      </div>
                      <div className="qe-difficulty-state">
                        {(["normal", "heroic", "mythic"] as Difficulty[]).map((d) => {
                          const working = Boolean(qeJob) && qeJob.state !== "error",
                            scored = !working && qeHave.includes(d),
                            // Each difficulty is its own QE report, so each tile
                            // can link to the run behind its own number.
                            reportId = scored ? qeStored.reportIds?.[d] : "",
                            // When one difficulty fails, saveQeReport_ merges the
                            // previous run's scores forward under a fresh
                            // capturedAt — so the tile reads as current when it is
                            // not. Scores with no id of their own are exactly that
                            // case. Only judge it once the report carries ids at
                            // all, or every report predating them looks stale.
                            carried = scored && !reportId && Object.keys(qeStored.reportIds || {}).length > 0,
                            className = working ? "working" : carried ? "carried" : scored ? "have" : "missing",
                            label = <><b>{raidbotDifficulty[d].label}</b><small>{working ? (qeJob.state === "running" ? "running…" : "queued…") : carried ? "earlier run" : scored ? `${Object.keys(qeStored.difficulties[d]).length} items` : "not scored"}</small></>;
                          return reportId
                            ? <a className={className} key={d} href={`https://questionablyepic.com/live/upgradereport/${reportId}`} target="_blank" rel="noreferrer" title="Open this difficulty's QE report">{label}</a>
                            : <span className={className} key={d} title={carried ? "This difficulty failed in the last run — these scores are carried over from an earlier one. Re-paste to refresh them." : undefined}>{label}</span>;
                        })}
                      </div>
                    </div>
                  )}
                </section>
                </details>
                <div className="wish-status">
                  {loading ? <p role="status">Loading your saved list…</p> : <>
                  <p><b>{equippedCount}</b> of {rows.length} equipped</p>
                  <div className="wish-bar" aria-hidden="true"><i style={{ width: `${rows.length ? (equippedCount / rows.length) * 100 : 0}%` }} /></div>
                  <span>{customized ? "Custom list" : "Icy Veins list"}{unsaved ? ", not saved" : sharedWishlists[c.id] ? ", saved" : ""}</span>
                  {customized && <button type="button" onClick={() => {
                    if (!window.confirm("Put every slot back to the Icy Veins pick?")) return;
                    save(baseline);
                  }}>Reset to Icy Veins</button>}
                  </>}
                </div>
                {controls(wishlistSorts, wishlistRows.length, rows.length, "Gear slot", "Search slot, item, source, or “needed”")}
                {!wishlistRows.length && noMatch}
                {list.query || list.sort
                  ? <div className={`wish-group flat ${loading ? "loading" : ""}`}>{wishlistRows.map(wishRow)}</div>
                  : <div className={`wish-groups ${loading ? "loading" : ""}`}>{WISHLIST_GROUPS.map((group) => <section className="wish-group" key={group.title}>
                      <h3>{group.title}</h3>
                      {group.slots.flatMap((key) => wishlistRows.filter((row) => row.key === key)).map(wishRow)}
                    </section>)}</div>}
                {!loading && (unsaved > 0 || syncState === "saving" || syncState === "saved") && (
                  <div className={`wish-save ${syncState}`} role="status">
                    <p>{syncState === "saving" ? "Saving…" : syncState === "saved" && !unsaved ? "Saved. Loot decisions now use this list."
                      : syncState === "error" ? <>That did not save. Your changes are still here.{/personal link|your link|officer session/iu.test(saveError) && <> {saveError}</>}</>
                      : <><b>{unsaved} {unsaved === 1 ? "change" : "changes"}</b> not saved. Officers cannot see {unsaved === 1 ? "it" : "them"} yet.</>}</p>
                    {unsaved > 0 && syncState !== "saving" && <>
                      <button type="button" className="undo" onClick={undo}>Undo</button>
                      <button type="button" disabled={!wishlistApiUrl} onClick={submit}>{syncState === "error" ? "Try again" : "Save wishlist"}</button>
                    </>}
                  </div>
                )}
                {picking && <WishlistPicker
                  key={picking.originalIndex}
                  label={picking.label}
                  current={picking.item}
                  {...optionsFor(picking)}
                  onClose={() => setPickingSlot(null)}
                  onPick={(item) => {
                    const next = [...current];
                    // Keep the list's own slot name: a weapon filed as "Axe"
                    // must still land in the slot it was chosen for.
                    next[picking.originalIndex] = { ...item, slot: picking.item.slot };
                    save(next);
                    setPickingSlot(null);
                  }}
                />}
              </section>
            );
          })()}
        {view === "decisions" && (
          <>
            <section className="plan-head decisions-head">
              <div>
                <p className="rune">Weapons · trinkets · cantrips</p>
                <h2>Loot decisions</h2>
                <p>Only the drops worth a discussion. Ordinary armor and tier live in Boss targets.</p>
              </div>
              <div className="difficulty-picker">
                {(["normal", "heroic", "mythic"] as Difficulty[]).map((value) => (
                  <button
                    className={difficulty === value ? "selected" : ""}
                    key={value}
                    onClick={() => {
                      setDifficulty(value);
                      localStorage.setItem("onlyflasks-difficulty", value);
                    }}
                  >
                    {value}
                  </button>
                ))}
              </div>
            </section>
            {officerUnlocked ? (
              <>
              <RaiderLinks url={wishlistApiUrl} site={siteUrl || `${window.location.origin}${window.location.pathname}`} raiders={data.characters} onLock={setRaiderLock} />
              <details className="roster-control">
                <summary>
                  <span>
                    <b>Roster priority</b>
                    <small>
                      Main roles → Trial roles → Fill roles · combat role
                      inferred automatically{" "}
                      {rosterSaveState === "saving"
                        ? "· Saving…"
                        : rosterSaveState === "saved"
                          ? "· Saved"
                          : rosterSaveState === "error"
                            ? "· Save failed"
                            : ""}
                    </small>
                  </span>
                  <ChevronDown />
                </summary>
                <div className="roster-priority-grid">
                  {data.characters.map((c) => {
                    const value =
                      rosterStatuses[c.id] || c.rosterStatus || "Main";
                    return (
                      <label
                        key={c.id}
                        style={
                          { "--class": colors[c.class] } as React.CSSProperties
                        }
                      >
                        <RaiderIdentity c={c} spec={specFor(c)} status={value} compact />
                        <select
                          value={value}
                          disabled={rosterSaveState === "saving"}
                          onChange={(e) =>
                            saveRosterStatus(c, e.target.value as RosterStatus)
                          }
                        >
                          {(["Main", "Trial", "Fill", "Alt"] as RosterStatus[]).map(
                            (p) => (
                              <option key={p}>{p}</option>
                            ),
                          )}
                        </select>
                      </label>
                    );
                  })}
                </div>
              </details>
              <details className="roster-control simc-log-control" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && simcLog === null) void loadSimcLog(); }}>
                <summary>
                  <span>
                    <b>/simc paste log</b>
                    <small>
                      Every paste and what became of it - the answer to &quot;I simmed and it is not showing&quot;
                      {simcLogState === "loading" ? " · Loading…" : simcLogState === "error" ? " · Failed" : simcLog ? ` · ${simcLog.length} recorded` : ""}
                    </small>
                  </span>
                  <ChevronDown />
                </summary>
                <div className="simc-log">
                  <div className="simc-log-actions">
                    <button type="button" onClick={() => void loadSimcLog()} disabled={simcLogState === "loading"}>
                      <RefreshCw /> Refresh
                    </button>
                    <label>
                      <input type="checkbox" checked={simcLogFailedOnly} onChange={(e) => setSimcLogFailedOnly(e.target.checked)} />
                      Failures only
                    </label>
                  </div>
                  {simcLogState === "error" && <p className="simc-log-error">{simcLogError}</p>}
                  {simcLog && !simcLog.length && <p className="muted">No pastes recorded yet.</p>}
                  {simcLog && simcLog.length > 0 && (() => {
                    const rows = simcLogFailedOnly ? simcLog.filter((row) => !row.ok) : simcLog;
                    if (!rows.length) return <p className="muted">No failures recorded.</p>;
                    return (
                      <div className="simc-log-rows">
                        <div className="simc-log-head"><span>When</span><span>Raider</span><span>Loot spec</span><span>Step</span><span>Result</span><span>Detail</span><span>Export</span></div>
                        {rows.map((row, index) => (
                          <div className={`simc-log-row ${row.ok ? "ok" : "failed"}`} key={`${row.at}-${index}`}>
                            <span>{String(row.at).replace("T", " ").slice(0, 19)}</span>
                            <span>{row.characterName}</span>
                            <span>{row.lootSpec || "(none)"}</span>
                            <span>{row.step}</span>
                            <span>{row.ok ? "OK" : "FAILED"}</span>
                            <span title={row.detail}>{row.detail}</span>
                            <button
                              type="button"
                              className="simc-log-export"
                              title={`Show the /simc stored for ${row.characterName}`}
                              onClick={() => void loadSimcExport(row.characterId, row.characterName)}
                            >
                              /simc
                            </button>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                  {simcExportState === "error" && <p className="simc-log-error">{simcExportError}</p>}
                  {simcExport && (
                    <div className="simc-export-view">
                      <div className="simc-export-head">
                        <strong>{simcExport.characterName}</strong>
                        {simcExport.pending ? (
                          <small>Loading…</small>
                        ) : (
                          <small>
                            {simcExport.lootSpec || "(no spec)"} · captured {String(simcExport.capturedAt || "").replace("T", " ").slice(0, 19)} · {(simcExport.simc || "").length.toLocaleString()} chars
                          </small>
                        )}
                        <span className="simc-export-actions">
                          {!simcExport.pending && (
                            <button
                              type="button"
                              className={simcExportCopied ? `copy-${simcExportCopied}` : ""}
                              onClick={() => void copyExport(simcExport.simc || "")}
                            >
                              {simcExportCopied === "copied"
                                ? "Copied"
                                : simcExportCopied === "failed"
                                  ? "Selected — press Ctrl+C"
                                  : "Copy"}
                            </button>
                          )}
                          {!simcExport.pending && (
                            <button type="button" onClick={selectExportText}>Select all</button>
                          )}
                          <button type="button" onClick={() => { setSimcExport(null); setSimcExportError(""); }}>Close</button>
                        </span>
                      </div>
                      {!simcExport.pending && (
                        <pre
                          ref={simcExportRef}
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
                              e.preventDefault();
                              selectExportText();
                            }
                          }}
                        >
                          {simcExport.simc}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              </details>
              </>
            ) : (
              <div className="officer-gate">
                {officerPrompt ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      officerLogin();
                    }}
                  >
                    <input
                      type="password"
                      autoFocus
                      value={officerPassphrase}
                      onChange={(e) => setOfficerPassphrase(e.target.value)}
                      placeholder="Officer passphrase"
                      autoComplete="current-password"
                    />
                    <button disabled={officerBusy || !officerPassphrase}>
                      {officerBusy ? "Checking…" : "Unlock"}
                    </button>
                    <button
                      type="button"
                      className="cancel"
                      onClick={() => {
                        setOfficerPrompt(false);
                        setOfficerError("");
                      }}
                    >
                      Cancel
                    </button>
                    {officerError && <small>{officerError}</small>}
                  </form>
                ) : (
                  <button onClick={() => setOfficerPrompt(true)}>
                    <Shield /> Officer access
                  </button>
                )}
              </div>
            )}
            <nav aria-label="Filter by boss">
              <button className={bossIndex === null ? "active" : ""} aria-pressed={bossIndex === null} onClick={() => setBoss(null)}>
                All bosses
                <b>{keyDrops.length}</b>
              </button>
              {data.raid.bosses.map((b, i) => (
                <button
                  className={i === bossIndex ? "active" : ""}
                  aria-pressed={i === bossIndex}
                  onClick={() => setBoss(i)}
                  key={b.name}
                >
                  {b.name}
                  <b>{keyDrops.filter((x) => x.bossIndex === i).length}</b>
                </button>
              ))}
            </nav>
            {/* The footer carries this on every view, but it sits under a full
                boss's worth of loot cards, which during a raid is the same as
                not being there. This is the page someone hands out an item
                from, so the age of what they are reading belongs on it. */}
            <DataFreshness data={data} compact />
            <div className="key">
              <span className="sim">
                <Sparkles /> SIM result
              </span>
              <span className="fallback">
                <Swords /> Icy Veins fallback
              </span>
              <span className="upgrade">
                <TrendingUp /> Item-level context
              </span>
            </div>
            {controls(decisionSorts, decisionRows.length, keyDrops.filter((x) => bossIndex === null || x.bossIndex === bossIndex).length, "Most raiders needing it", "Search item, raider, boss, or type")}
            {list.query && !decisionRows.length && noMatch}
            {([true, false]).map((contested) => {
              const drops = decisionRows.filter((x) => x.contested === contested);
              if (!drops.length && (!contested || list.query)) return null;
              return <Fragment key={String(contested)}>
            <div className="plan-section-title decisions-title">
              <div>
                <p className="rune">{contested ? "Needs discussion" : "No competition"}</p>
                <h3>{contested ? "More than one raider needs it" : "Only one raider needs it"}</h3>
              </div>
              <span>{drops.length} {drops.length === 1 ? "item" : "items"}</span>
            </div>
            <section className="loot-list">
              {drops.length ? (
                drops.map(({ boss, item, people, expected }) => (
                  <article className="loot" key={`${boss.name}-${item.itemId}`}>
                    <div className="loot-title">
                      <WowItem item={item} size={58} />
                      <div>
                        <a
                          className="wow-name"
                          href={`https://www.wowhead.com/item=${item.itemId}`}
                          data-wowhead={`item=${item.itemId}`}
                          target="_blank" rel="noreferrer"
                        >
                          {item.name}
                        </a>
                        <p>
                          {boss.name} <i /> {item.slot}{keyColumn(item) === "CANTRIP" ? " cantrip" : ""} <i /> {difficulty}{" "}
                          {expected} · {tracks[difficulty]} track
                        </p>
                      </div>
                      <strong className={people.length ? "has-needs" : "none"}>
                        {people.length}
                        <small> need{people.length === 1 ? "" : "s"}</small>
                      </strong>
                    </div>
                    {people.length ? (
                      <div className="candidates">
                        <div className="candidate-head" aria-hidden="true">
                          <span>#</span>
                          <span>Raider</span>
                          <span>Currently equipped</span>
                          <span>Upgrade</span>
                        </div>
                        {people.map(({ c, worn, target, sim, ilvl }, rank) => (
                          <div
                            className={`candidate ${(rosterStatuses[c.id] || c.rosterStatus || "Main").toLowerCase()}`}
                            style={
                              {
                                "--class": colors[c.class],
                              } as React.CSSProperties
                            }
                            key={c.id}
                          >
                            <div className="rank">{rank + 1}</div>
                            <div className="player">
                              <RaiderIdentity
                                c={c}
                                spec={specFor(c)}
                                status={rosterStatuses[c.id] || c.rosterStatus || "Main"}
                                chip
                                sim={simFlags.get(c.id)}
                              />
                            </div>
                            <div className="current-card">
                              <div className="current-copy">
                                <small>
                                  {(worn || []).length > 1
                                    ? "EQUIPPED — REPLACES ONE OF THESE"
                                    : "CURRENTLY EQUIPPED"}
                                </small>
                                {(worn || []).length === 0 && (
                                  <span className="gear-meta">No equipped slot match</span>
                                )}
                                {(worn || []).map((piece: Item) => (
                                  <span className="worn-item" key={piece.slot}>
                                    <WowItem item={piece} size={30} />
                                    <a
                                      href={`https://www.wowhead.com/item=${piece.itemId}`}
                                      data-wowhead={`item=${piece.itemId}`}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      {piece.name}
                                    </a>
                                    <em>
                                      {piece.itemLevel}
                                      {trackBadge(piece) ? ` · ${trackBadge(piece)}` : ""}
                                    </em>
                                  </span>
                                ))}
                              </div>
                              {target?.catalyst && (
                                <div
                                  className="conversion-route catalyst"
                                >
                                  <span
                                    className="conversion-arrow"
                                    aria-hidden="true"
                                  >
                                    →
                                  </span>
                                  <WowItem item={target} size={30} />
                                  <a
                                    href={`https://www.wowhead.com/item=${target.itemId}`}
                                    data-wowhead={`item=${target.itemId}`}
                                    target="_blank" rel="noreferrer"
                                  >
                                    <small>
                                      CATALYST RESULT
                                    </small>
                                    <b>{target.name}</b>
                                  </a>
                                </div>
                              )}
                            </div>
                            <div className="decision-metrics">
                              <div className={`decision-metric sim ${sim === null ? "missing" : sim > 0 ? "positive" : sim < 0 ? "negative" : "neutral"}`}>
                                <small>SIM</small>
                                <strong>{sim === null ? "—" : `${sim > 0 ? "+" : ""}${sim.toFixed(2)}%`}</strong>
                              </div>
                              <div className={`decision-metric ilvl ${ilvl > 0 ? "positive" : ilvl < 0 ? "negative" : "neutral"}`}>
                                <small>ILVL</small>
                                <strong>{`${ilvl > 0 ? "+" : ""}${ilvl}`}</strong>
                              </div>
                            </div>
                            <div
                              className={`evidence ${sim !== null ? "has-sim" : "estimated"}`}
                            >
                              <small>
                                {sim !== null
                                  ? "SIMULATED GAIN"
                                  : "ITEM-LEVEL GAP"}
                              </small>
                              <strong>
                                {sim !== null
                                  ? `+${sim.toFixed(2)}%`
                                  : `+${ilvl}`}
                              </strong>
                              <span>
                                {sim !== null
                                  ? `+${ilvl} item levels`
                                  : "item levels below drop"}
                              </span>
                              {sim === null && (
                                <em>Icy Veins · Awaiting sim</em>
                              )}
                            </div>
                            <div
                              className={`signal ${sim !== null ? "sim" : "fallback"}`}
                            >
                              {sim !== null ? (
                                <>
                                  <Sparkles /> SIM
                                </>
                              ) : (
                                <>
                                  <Swords /> ICY VEINS
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="no-needs">No matching recommendation.</p>
                    )}
                  </article>
                ))
              ) : (
                <div className="empty">Nothing contested {bossIndex === null ? "on this difficulty" : "from this boss"}.</div>
              )}
            </section>
              </Fragment>;
            })}
            <button className="spec-toggle" onClick={() => setOpen(!open)}>
              <ChevronDown className={open ? "rotated" : ""} /> Review assumed
              specs
            </button>
            {open && (
              <div className="spec-grid">
                {data.characters.map((c) => (
                  <label
                    key={c.id}
                    style={
                      { "--class": colors[c.class] } as React.CSSProperties
                    }
                  >
                    <RaiderIdentity c={c} spec={specFor(c)} status={rosterStatuses[c.id] || c.rosterStatus || "Main"} compact />
                    <select
                      value={specFor(c)}
                      onChange={(e) => void chooseSpec(c, e.target.value)}
                    >
                      {!data.specs.includes(specFor(c)) && (
                        <option value={specFor(c)}>
                          {specFor(c) || "Select a loot specialization…"}
                        </option>
                      )}
                      {data.specs
                        .filter((s) => s.endsWith(c.class))
                        .map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                    </select>
                  </label>
                ))}
              </div>
            )}
          </>
        )}
        {view === "history" && (
          <section className="history-page">
            <div className="history-page-head">
              <div>
                <p className="rune">WoWAudit · RC Loot Council</p>
                <h2>Loot history</h2>
                <p>
                  Addon response, previous gear, award source, and equipped
                  verification.
                </p>
              </div>
              <button onClick={() => location.reload()}>
                <RefreshCw />
                Reload latest data
              </button>
            </div>
            <div className="history-group">
              <h3>
                WoWAudit history{" "}
                <span>{data.lootHistory?.history_items?.length || 0}</span>
              </h3>
              <p className="group-note">
                Authoritative RC Loot Council awards and the response selected
                in the addon.
              </p>
              {data.lootHistory?.history_items?.length ? (
                <>
                {controls(historySorts, historyRows.length, historyItems.length, "Newest first", "Search item, raider, slot, response, or month")}
                {!historyRows.length && noMatch}
                <div className="history-list">
                  {historyRows.map((h: any) => {
                    const c = data.characters.find(
                        (x) => +x.id === +h.character_id,
                      ),
                      owned = Boolean(
                        c?.equipment.some((i) => +i.itemId === +h.item_id),
                      );
                    return (
                      <div className="history-row audit" key={h.id}>
                        <WowItem
                          item={{
                            itemId: h.item_id,
                            name: h.name,
                            slot: h.slot,
                            bonusList: h.bonus_list || h.bonus_ids || [],
                            icon: `https://wow.zamimg.com/images/wow/icons/large/${h.icon}.jpg`,
                          }}
                          size={42}
                        />
                        <div className="history-item">
                          <strong>{h.name}</strong>
                          <span>
                            {h.slot} · {h.difficulty}{" "}
                            {h.note ? `· ${h.note}` : ""}
                          </span>
                          {h.old_items?.length > 0 && (
                            <div className="old-items">
                              Replaced:{" "}
                              {h.old_items.map((old: any) => (
                                <a
                                  key={old.item_id}
                                  href={`https://www.wowhead.com/item=${old.item_id}${(old.bonus_list || old.bonus_ids || []).length ? `?bonus=${(old.bonus_list || old.bonus_ids).join(":")}` : ""}`}
                                  data-wowhead={`item=${old.item_id}${(old.bonus_list || old.bonus_ids || []).length ? `&bonus=${(old.bonus_list || old.bonus_ids).join(":")}` : ""}`}
                                >
                                  #{old.item_id}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                        <div
                          className="history-player"
                          style={{ "--class": c ? colors[c.class] : "#cfc4bd" } as React.CSSProperties}
                        >
                          <strong>
                            {c?.name || `Character ${h.character_id}`}
                          </strong>
                          <span>
                            {new Date(h.awarded_at).toLocaleString()} · by{" "}
                            {h.awarded_by_name}
                          </span>
                        </div>
                        <span
                          className="response"
                          style={{
                            background: h.response_type?.rgba || "#51483f",
                          }}
                        >
                          {h.response_type?.name || "Unknown response"}
                        </span>
                        <span className={owned ? "verified" : "unverified"} title="From the gear Blizzard's API shows them wearing, refreshed about every 2 hours">
                          {owned ? "EQUIPPED" : "NOT EQUIPPED / NOT DETECTED"}
                        </span>
                        <span></span>
                      </div>
                    );
                  })}
                </div>
                </>
              ) : (
                <div className="empty">
                  {/* This panel only ever mirrors WoWAudit, so an empty one is
                      almost always an upstream gap rather than a stale pull:
                      loot reaches WoWAudit when RC Loot Council (or a manual
                      entry) sends it, and nothing here can conjure awards it
                      was never told about. Say which, or the raid reads a
                      truthful "none" as a broken board. */}
                  No season {data.lootHistory?.seasonId ?? "—"} awards are recorded in WoWAudit
                  {data.lootHistory?.fetchedAt
                    ? ` as of ${new Date(data.lootHistory.fetchedAt).toLocaleString()}`
                    : ""}
                  . If loot was handed out, it has not reached WoWAudit yet — check the RC
                  Loot Council sync there, not this board.
                </div>
              )}
            </div>
          </section>
        )}
        <footer>
          <DataFreshness data={data} compact />
        </footer>
      </main>
    </>
  );
}
