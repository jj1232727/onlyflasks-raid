export declare const TIER_SLOTS: string[];
export declare const TIER_SLOT_KEY: Record<string, string>;
export declare const TRACK_RANKS: number;
type TrackItem = { bonusList?: number[]; itemLevel?: number };
export declare const trackOrder: (item?: TrackItem | null) => number;
export declare const trackName: (item?: TrackItem | null) => string;
export declare const trackLetter: (item?: TrackItem | null) => string;
export declare const trackRank: (item?: TrackItem | null) => number;
export declare const bonusForPieces: (pieces: number) => number;
export declare function tierIdsForClass(
  tierItemsBySlot: any,
  classId: number | string,
): Record<string, number>;
export declare function tierSetStatus<T = any>(input: {
  equipment?: T[];
  bags?: T[];
  tierIds?: Record<string, number>;
  charges?: number | null;
}): {
  slots: {
    slot: string;
    tierId: number;
    worn?: T;
    base?: T;
    source?: T;
    sourceInBags: boolean;
    sourceTrack: string;
    sourceTrackOrder: number;
    track: string;
    trackOrder: number;
    // "unknown" — a convertible base, with no charge balance to judge it by.
    state: "tier" | "stored" | "ready" | "waiting" | "unknown" | "missing";
    evidence?: T;
  }[];
  pieces: number;
  stored: number;
  bagTier: T[];
  bagBases: T[];
  convertibleSlots: number;
  ready: number;
  waiting: number;
  missing: number;
  trackMix: Record<string, number>;
  setBonus: number;
  reachable: number;
  reachableBonus: number;
  freePieces: number;
  catalysable: number;
  hiddenUpgrade: boolean;
  verdict: "done" | "self" | "charge" | "drop";
};
export declare function tierDifficultyValue(
  statuses: any[],
  targetTrackOrder: number,
): {
  needFor4: number;
  selfSolve: number;
  newPieces: number;
  trackUpgrades: number;
  upgradeSlots: number;
  verdict: "worth" | "ilvl" | "skip";
};
export declare function tierRosterSummary(
  rows: { verdict: string; charges?: number | null }[],
): { done: number; self: number; charge: number; drop: number; charges: number };
