/** Ordered, coalescing off-thread encoder for whole-room checkpoint revisions. */
import { join } from "node:path";
import { Worker } from "node:worker_threads";
import { RoomCheckpoint } from "./room-checkpoint";
import { PROTOCOL_VERSION } from "../src/net/protocol";

const WRITE_CHECKPOINT = `
const { parentPort } = require("node:worker_threads");
const { mkdir, open, rename, rm } = require("node:fs/promises");
const { dirname } = require("node:path");
parentPort.once("message", async ({ file, temp, version, data }) => {
  try {
    await mkdir(dirname(file), { recursive: true });
    const handle = await open(temp, "wx", 0o600);
    try {
      await handle.writeFile(JSON.stringify({ version, ...data }));
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temp, file);
    parentPort.postMessage(null);
  } catch (error) {
    await rm(temp, { force: true }).catch(() => {});
    parentPort.postMessage(String(error));
  } finally {
    parentPort.close();
  }
});
`;

export class RoomCheckpointWriter {
  private pending?: RoomCheckpoint;
  private draining?: Promise<boolean>;
  private revision = 0;

  constructor(private readonly file: string) {}

  /** Queue immutable captured state, replacing an older unpublished capture. */
  public write(data: RoomCheckpoint): Promise<boolean> {
    this.pending = data;
    this.draining ??= this.drain();
    return this.draining;
  }

  private async drain(): Promise<boolean> {
    let saved = false;
    try {
      while (this.pending) {
        const data = this.pending;
        this.pending = undefined;
        const temp = `${this.file}.${process.pid}.${++this.revision}.tmp`;
        const worker = new Worker(WRITE_CHECKPOINT, { eval: true });
        saved = await new Promise<void>((resolve, reject) => {
          worker.once("message", (error: string | null) =>
            error === null ? resolve() : reject(new Error(error)),
          );
          worker.once("error", reject);
          worker.once("exit", () =>
            reject(
              new Error("Checkpoint worker exited before confirming the write"),
            ),
          );
          worker.postMessage({
            file: this.file,
            temp,
            version: PROTOCOL_VERSION,
            data,
          });
        }).then(
          () => true,
          (error: unknown) => {
            console.error("[dark-war-server] Could not save room", error);
            void worker.terminate();
            return false;
          },
        );
      }
      return saved;
    } finally {
      this.draining = undefined;
    }
  }
}

/** Resolve the same private checkpoint file used by the existing loader. */
export function createRoomCheckpointWriter(
  directory: string,
  roomId: string,
): RoomCheckpointWriter {
  return new RoomCheckpointWriter(join(directory, `${roomId}.json`));
}
