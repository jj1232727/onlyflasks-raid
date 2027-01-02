type Entry = { itemId: number; slot: string; name: string; source?: string; sourceItemId?: number; catalyst?: boolean };
export declare const WISHLIST_GROUPS: { title: string; slots: string[] }[];
export declare const slotName: (key: string) => string;
export declare function wishlistSlots<T extends Entry>(items: T[]): { item: T; originalIndex: number; key: string; label: string }[];
export declare const samePick: (a?: Entry, b?: Entry) => boolean;
export declare const unsavedChanges: (current: Entry[], saved: Entry[]) => number;
export declare function withoutDuplicates<T extends Entry>(items: T[], wanted?: Set<number>): T[];
