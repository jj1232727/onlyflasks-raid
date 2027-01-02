export type SortValue = string | number | null | undefined;
export declare const matchesQuery: (query: string, fields: unknown[]) => boolean;
export declare const slotWords: (slot: unknown) => string;
export declare const sortRows: <T>(rows: T[], valueOf: (row: T) => SortValue, descending?: boolean) => T[];
