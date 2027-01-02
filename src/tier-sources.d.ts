export type TierSourceKind = "token" | "curio" | "catalyst";
export declare const TIER_CURIO: { itemId: number; name: string; slot: string; icon: string };
export declare function tierSources<T extends { slot?: string; armorType?: string; tierToken?: boolean }>(
  boss: { encounterId?: number; items: T[] },
  missingSlots: string[],
  armorType: string,
): { item: T; kind: TierSourceKind; slots: string[] }[];
