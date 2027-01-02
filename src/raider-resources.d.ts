export declare const CRESTS_PER_RANK: number;
export declare function crestCap(metadata: any, currencyId: number, period?: number): number | null | undefined;
export declare function crestsEarned(audit: any, name: string): { earned: number; counted: number } | null;
export declare function vaultRow(options: any, rewards: any): { best: number; slots: { level: number; low: boolean }[] };
