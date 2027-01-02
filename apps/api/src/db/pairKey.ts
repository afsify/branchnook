import type { Types } from "mongoose";

/** Canonical undirected relationship key; independent of demo seeding. */
export function makePairKey(a: Types.ObjectId, b: Types.ObjectId): string {
  const sa = a.toHexString();
  const sb = b.toHexString();
  return sa <= sb ? `${sa}:${sb}` : `${sb}:${sa}`;
}
