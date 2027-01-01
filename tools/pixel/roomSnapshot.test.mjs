import assert from "node:assert/strict";
import { test } from "node:test";
import { pets } from "../../src/systems/animation/animations.ts";
import { freshDecor } from "../../src/systems/companion/decor.ts";
import {
  ROOM_WIDTH, ROOM_HEIGHT, SNAPSHOT_SCALE, roomSnapshotFilename, snapshotKeepsakes, snapshotPieces,
} from "../../src/systems/companion/roomSnapshot.ts";

test("room PNGs use only built-in names, resolved seasons and the local date", () => {
  assert.deepEqual([ROOM_WIDTH * SNAPSHOT_SCALE, ROOM_HEIGHT * SNAPSHOT_SCALE], [960, 396]);
  for (const pet of pets) {
    for (const season of ["spring", "summer", "autumn", "winter"]) {
      assert.equal(roomSnapshotFilename(pet, season, new Date(2027, 0, 2, 0, 1)),
        `aeri-room-${pet}-${season}-20270102.png`);
    }
  }
  assert.equal(roomSnapshotFilename("../x", "../y", new Date(2026, 11, 31, 23, 59)),
    "aeri-room-puppy-winter-20261231.png");
});

test("room pieces use top-left pixels, rug first, then depth, excluding foreign or unowned items", () => {
  const data = freshDecor();
  data.owned = ["music", "puppy", "rug", "cat", "frame", "books"];
  data.layouts.puppy = {
    puppy: { x: 240, y: 100 }, rug: { x: 164, y: 128 }, frame: { x: 52, y: 44 },
    cat: { x: 108, y: 88 }, books: { x: 48, y: 120 }, music: { x: 276, y: 112 },
    tea: { x: 108, y: 124 },
  };
  assert.deepEqual(snapshotPieces("puppy", data), [
    { id: "rug", x: 97, y: 86, width: 134, height: 42 },
    { id: "frame", x: 41, y: 22, width: 22, height: 22 },
    { id: "puppy", x: 223, y: 77, width: 34, height: 23 },
    { id: "music", x: 262, y: 84, width: 28, height: 28 },
    { id: "books", x: 35, y: 103, width: 26, height: 17 },
  ]);
  assert.deepEqual(snapshotPieces("cat", data), []);
});

test("keepsakes follow swapped slots, omitting locked, missing and stored items", () => {
  for (const pet of pets) {
    assert.deepEqual(snapshotKeepsakes(pet, undefined, [0, 1, 2]), []);
    assert.deepEqual(snapshotKeepsakes(pet, [0, 2, 1], [0, -1, 1]), [
      { index: 2, slot: 1, x: 83, y: 110 },
    ]);
    assert.deepEqual(snapshotKeepsakes(pet, [1, 1, 0], [2, 0, -1]), [
      { index: 0, slot: 2, x: 237, y: 69 },
      { index: 1, slot: 0, x: 198, y: 42 },
    ]);
  }
});
