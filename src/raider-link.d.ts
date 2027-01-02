export type LinkedRaider = { id: number; name: string };
export type Identity =
  | { state: "known"; raider: LinkedRaider }
  | { state: "unknown" | "unsupported" | "unreachable" };
export function keyFromHash(hash: string): string;
export function personalLink(site: string, key: string): string;
export function withAccess(payload: any, access?: { raiderKey?: string; token?: string }): any;
export function readIdentity(reply: any): Identity;
