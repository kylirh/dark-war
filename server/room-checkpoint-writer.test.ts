/** Failed revisions leave the last room checkpoint usable. */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { loadRoomCheckpoint, saveRoomCheckpoint } from "./room-checkpoint";
import { createRoomCheckpointWriter } from "./room-checkpoint-writer";

it("preserves the prior revision if a worker cannot create its replacement", async () => {
  const directory = mkdtempSync(join(tmpdir(), "dark-war-atomic-room-"));
  const roomId = "atomic-room";
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    saveRoomCheckpoint(directory, roomId, { seed: 11, worlds: [] });
    mkdirSync(join(directory, `${roomId}.json.${process.pid}.1.tmp`));
    const writer = createRoomCheckpointWriter(directory, roomId);
    expect(await writer.write({ seed: 22, worlds: [] })).toBe(false);
    expect(loadRoomCheckpoint(directory, roomId)?.seed).toBe(11);
    expect(await writer.write({ seed: 33, worlds: [] })).toBe(true);
    expect(loadRoomCheckpoint(directory, roomId)?.seed).toBe(33);
  } finally {
    error.mockRestore();
    rmSync(directory, { recursive: true, force: true });
  }
});
