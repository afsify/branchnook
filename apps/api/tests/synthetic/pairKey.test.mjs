import test from "node:test";
import assert from "node:assert/strict";
import mongoose, { Types } from "mongoose";
import { makePairKey } from "../../dist-pair-key-ci/db/pairKey.js";

const lowest = "000000000000000000000001";
const second = "000000000000000000000002";
const high = "ffffffffffffffffffffffff";
const mixed = "ABCDEF000000000000000001";
const objectId = s => new Types.ObjectId(s);
test("canonical order is independent of argument order", () => {
  const expected = lowest + ":" + second;
  assert.equal(makePairKey(objectId(lowest), objectId(second)), expected);
  assert.equal(makePairKey(objectId(second), objectId(lowest)), expected);
});
test("extreme and equal IDs preserve exact separators", () => {
  assert.equal(makePairKey(objectId(high), objectId(lowest)), lowest + ":" + high);
  assert.equal(makePairKey(objectId(high), objectId(high)), high + ":" + high);
});
test("ObjectId canonical lowercase representation is retained", () => {
  assert.equal(makePairKey(objectId(mixed), objectId(lowest)), lowest + ":" + mixed.toLowerCase());
});
test("distinct undirected pairs do not collide in the synthetic ID set", () => {
  const keys = [makePairKey(objectId(lowest),objectId(second)),
    makePairKey(objectId(lowest),objectId(high)), makePairKey(objectId(second),objectId(high))];
  assert.equal(new Set(keys).size, 3);
  assert.deepEqual(keys,[lowest+":"+second,lowest+":"+high,second+":"+high]);
});
test("actual tree service loads from seed-free emitted closure without DB connection", async () => {
  assert.equal(mongoose.connection.readyState,0);
  const svc=await import("../../dist-pair-key-ci/services/treeService.js");
  assert.equal(typeof svc.addRelativeAtomic,"function");
  assert.equal(typeof svc.linkExistingRelationshipAtomic,"function");
  assert.equal(mongoose.connection.readyState,0);
});
