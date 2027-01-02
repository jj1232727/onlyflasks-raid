// Searching and sorting, shared by every page.

// "nova" has to find Nóva: half the roster is spelled with accents nobody types.
const plain = (value) =>
  String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/giu, "o").replace(/['’]/gu, "").replace(/[_-]/gu, " ").toLowerCase();

// Every word must start a word somewhere, in any order and any field. Matching
// inside words made short searches useless: "hunt" found Orchuntarded, and "os"
// found a quarter of the loot history.
export const matchesQuery = (query, fields) => {
  const words = plain(query).split(/\s+/u).filter(Boolean);
  if (!words.length) return true;
  // Words split at punctuation, plus the unsplit text so "12/17" finds a date.
  const text = fields.map(plain).join(" ");
  const starts = [...text.split(/[^\p{L}\p{N}]+/u), ...text.split(/\s+/u)];
  return words.every((word) => starts.some((start) => start.startsWith(word)));
};

// What people call a slot, next to what the game calls it.
const SLOT_WORDS = {
  finger: "ring", back: "cloak cape", head: "helm helmet", hands: "gloves", feet: "boots", waist: "belt", wrist: "bracers",
  legs: "pants", neck: "necklace amulet", shoulder: "shoulders", chest: "robe",
  "one hand": "weapon", "two hand": "weapon", "main hand": "weapon", "off hand": "weapon offhand shield", ranged: "weapon",
};
export const slotWords = (slot) => {
  const name = plain(slot).replace(/\s*\d$/u, "").trim();
  return name ? `${name} ${SLOT_WORDS[name] || ""}`.trim() : "";
};

// Stable, and unknown values stay last whichever way the list is sorted: "?"
// crests are not the fewest crests.
export const sortRows = (rows, valueOf, descending = false) => {
  const unknown = (value) => value === null || value === undefined || value === "" || Number.isNaN(value);
  return rows
    .map((row) => ({ row, value: valueOf(row) }))
    .sort((a, b) => {
      if (unknown(a.value) || unknown(b.value)) return Number(unknown(a.value)) - Number(unknown(b.value));
      const order = typeof a.value === "string"
        ? a.value.localeCompare(String(b.value), undefined, { sensitivity: "base", numeric: true })
        : a.value - b.value;
      return descending ? -order : order;
    })
    .map((x) => x.row);
};
