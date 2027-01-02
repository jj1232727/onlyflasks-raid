type Level = "normal" | "heroic" | "mythic";
type Worn = { itemId: number | string; itemLevel?: number | null };
export declare const topItemLevel: (
  boss: { encounterId?: number | string } | undefined, difficulty: Level,
) => number;
export declare const stillNeeds: (input: {
  satisfied: boolean; sim: number | null; wornCopy?: Worn; top: number;
}) => boolean;
export declare const dropGain: (input: {
  expected: number; worn?: Worn; itemId: number | string; top: number;
}) => number;
export declare const bossGain: (
  claims: { sim: number | null; slot?: string }[],
  slotOf: (slot?: string) => string,
) => number;
