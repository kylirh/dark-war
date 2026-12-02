/** Local ground-only baseline for the spaceflight rollout. */
import { monitorEventLoopDelay, performance } from "node:perf_hooks";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { startMultiplayerServer } from "../server/multiplayer-server";

async function measure(connections: number, sampleMs: number): Promise<void> {
  const server = await startMultiplayerServer(0);
  const clients: WebSocket[] = [];
  const delay = monitorEventLoopDelay({ resolution: 10 });
  let bytes = 0;
  let frames = 0;
  try {
    for (let index = 0; index < connections; index++) {
      const client = new WebSocket(
        `ws://127.0.0.1:${server.port}/?room=flight-baseline&name=pilot-${index}`,
      );
      clients.push(client);
      const welcome = once(client, "message");
      await welcome;
      client.on("message", (data) => {
        bytes += Buffer.from(data as Buffer).length;
        frames++;
      });
    }
    clients[0].send(JSON.stringify({ type: "start_game" }));
    await wait(1000);
    bytes = 0;
    frames = 0;
    delay.enable();
    const started = performance.now();
    for (let step = 1; performance.now() - started < sampleMs; step++) {
      for (let index = 0; index < clients.length; index++) {
        clients[index].send(
          JSON.stringify({
            type: "velocity",
            vx: 0,
            vy: ((step + index) % 20 < 10 ? 1 : -1) * 70,
            seq: step,
          }),
        );
      }
      await wait(50);
    }
    const seconds = (performance.now() - started) / 1000;
    console.log(
      JSON.stringify({
        connections,
        seconds,
        framesPerClientPerSecond: frames / connections / seconds,
        bytesPerClientPerSecond: bytes / connections / seconds,
        eventLoopP95Ms: delay.percentile(95) / 1e6,
      }),
    );
  } finally {
    delay.disable();
    await server.close();
  }
}

void (async () => {
  for (const clients of [8, 16]) await measure(clients, 5000);
})().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
