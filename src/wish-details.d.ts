type WornAt = { itemId: number; itemLevel: number | null };
export type WishDetails = {
  percentage: number | null;
  simmedAt: string | null;
  bestInSlot: boolean;
  better: (WornAt & { percentage: number }) | null;
  outdated: { before: WornAt | null; now: WornAt | null } | null;
  edited: boolean;
  comment: string;
};
export declare function wishDetails(hit: any, specName: string): WishDetails | null;
