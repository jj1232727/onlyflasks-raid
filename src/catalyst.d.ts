type StatItem = { secondaryStats?: { type: string; value: number }[] };
export declare const statProfile: (item?: StatItem | null) => Map<string, number> | null;
export declare const statsMatch: (
  equippedItem?: StatItem | null,
  desired?: StatItem | null,
) => boolean | null;
export declare const CATALYST_SLOTS: Set<string>;
export declare const TIER_CATALYST_SLOTS: Set<string>;
export declare function catalyzedCopy<T = any>(
  character: { equipment?: T[] },
  target: { itemId: number | string; slot?: string },
  stats?: { type: string; value: number }[],
  tierIdForSlot?: number | string,
): T | undefined;
