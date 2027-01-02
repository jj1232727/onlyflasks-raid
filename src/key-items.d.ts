type KeyItem = { slot?: string; specialEffect?: boolean; effectText?: string };
export type KeyColumn = "TRINKET" | "MAIN_HAND" | "OFF_HAND" | "CANTRIP";
export declare const isCantrip: (item?: KeyItem) => boolean;
export declare const keyColumn: (item?: KeyItem) => KeyColumn | null;
export declare const isKeyItem: (item?: KeyItem) => boolean;
