import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { MultiplayerClient } from "./multiplayer-client";

describe("MultiplayerClient", () => {
  let originalWebSocket: typeof WebSocket;
  let mockSocket: any;

  beforeEach(() => {
    if (typeof globalThis !== "undefined") {
      originalWebSocket = (globalThis as any).WebSocket;
    }
    mockSocket = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      close: vi.fn(),
      send: vi.fn(),
      readyState: 0, // CONNECTING
    };
    (globalThis as any).WebSocket = class {
      constructor() {
        return mockSocket;
      }
    };
  });

  afterEach(() => {
    if (originalWebSocket) {
      (globalThis as any).WebSocket = originalWebSocket;
    } else {
      delete (globalThis as any).WebSocket;
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("handles invalid server URL gracefully", () => {
    const client = new MultiplayerClient("invalid-url", "room-1", "player-1");
    const onErrorMock = vi.fn();
    client.onError(onErrorMock);

    client.connect();

    expect(onErrorMock).toHaveBeenCalledWith("Invalid server URL: invalid-url");
    expect(mockSocket.addEventListener).not.toHaveBeenCalled();
  });

  it("handles socket errors correctly", () => {
    const client = new MultiplayerClient(
      "ws://localhost:8080",
      "room-1",
      "player-1",
    );

    const onErrorMock = vi.fn();
    client.onError(onErrorMock);

    client.connect();

    // Verify error listener was added
    const errorCall = mockSocket.addEventListener.mock.calls.find(
      (call: any[]) => call[0] === "error",
    );
    expect(errorCall).toBeDefined();

    // Trigger error
    const errorCallback = errorCall[1];
    errorCallback();

    // Verify onErrorCallback was invoked with the expected message
    expect(onErrorMock).toHaveBeenCalledWith(
      "Connection error (ws://localhost:8080).",
    );
  });

  it("explains an insecure address on an HTTPS page without connecting", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    const client = new MultiplayerClient("ws://192.168.1.5:7777", "r", "p");
    const onError = vi.fn();
    client.onError(onError);

    client.connect();

    expect(onError).toHaveBeenCalledWith(
      expect.stringContaining("wss:// address"),
    );
    expect(mockSocket.addEventListener).not.toHaveBeenCalled();
  });

  it("reports a browser that refuses to construct the socket", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    (globalThis as any).WebSocket = class {
      constructor() {
        throw new Error("SecurityError");
      }
    };
    const client = new MultiplayerClient("ws://localhost:7777", "r", "p");
    const onError = vi.fn();
    client.onError(onError);

    expect(() => client.connect()).not.toThrow();
    expect(onError).toHaveBeenCalledWith(
      expect.stringContaining("wss:// address"),
    );
  });

  it("opens a secure address from an HTTPS page", () => {
    vi.stubGlobal("location", { protocol: "https:" });
    const client = new MultiplayerClient("wss://play.example.com/", "r", "p");

    client.connect();

    expect(mockSocket.addEventListener).toHaveBeenCalled();
  });

  it("forwards the world time to a flying pilot and rejects a bad one", () => {
    const client = new MultiplayerClient("ws://localhost:8080", "r", "p");
    const onObjects = vi.fn();
    client.onFlightObjects(onObjects);
    client.connect();
    const [, receive] = mockSocket.addEventListener.mock.calls.find(
      (call: any[]) => call[0] === "message",
    );
    const send = (message: object): void =>
      receive({ data: JSON.stringify({ epoch: 1, tick: 0, ...message }) });
    const objects = { type: "flight_objects", upserts: [], removed: [] };

    send({
      type: "flight_mode",
      actorId: "p",
      width: 100,
      height: 100,
      rocks: [],
    });
    send({ ...objects, clockTicks: 50_000 });
    send({ ...objects, clockTicks: -1 });
    send({ ...objects, clockTicks: 0.5 });

    expect(onObjects).toHaveBeenCalledTimes(1);
    expect(onObjects.mock.calls[0][0].clockTicks).toBe(50_000);
  });

  describe("lobby_update", () => {
    const deliver = (client: MultiplayerClient, payload: unknown): void => {
      client.connect();
      const messageCall = mockSocket.addEventListener.mock.calls.find(
        (call: any[]) => call[0] === "message",
      );
      expect(messageCall).toBeDefined();
      messageCall[1]({ data: JSON.stringify(payload) });
    };

    it("forwards a well-formed lobby roster", () => {
      const client = new MultiplayerClient("ws://localhost:8080", "r", "p");
      const onLobby = vi.fn();
      client.onLobbyUpdate(onLobby);

      deliver(client, {
        type: "lobby_update",
        roomId: "r",
        phase: "lobby",
        players: [{ id: "a", name: "Kylir", isHost: true }],
      });

      expect(onLobby).toHaveBeenCalledTimes(1);
      expect(onLobby.mock.calls[0][0].players).toEqual([
        { id: "a", name: "Kylir", isHost: true },
      ]);
    });

    it("drops a roster whose entries are the wrong type", () => {
      // The client can be pointed at any address, so a server may send a name
      // that is not a string. game-menu.ts interpolates it into innerHTML, so
      // it must be rejected here rather than reaching the UI.
      const client = new MultiplayerClient("ws://localhost:8080", "r", "p");
      const onLobby = vi.fn();
      client.onLobbyUpdate(onLobby);

      deliver(client, {
        type: "lobby_update",
        roomId: "r",
        phase: "lobby",
        players: [{ id: "a", name: 1337, isHost: true }],
      });

      expect(onLobby).not.toHaveBeenCalled();
    });

    it("drops a roster containing a non-object entry", () => {
      const client = new MultiplayerClient("ws://localhost:8080", "r", "p");
      const onLobby = vi.fn();
      client.onLobbyUpdate(onLobby);

      deliver(client, {
        type: "lobby_update",
        roomId: "r",
        phase: "lobby",
        players: [null],
      });

      expect(onLobby).not.toHaveBeenCalled();
    });
  });

  describe("reconnect scheduling", () => {
    let constructed: number;

    beforeEach(() => {
      vi.useFakeTimers();
      constructed = 0;
      vi.stubGlobal("window", {
        setTimeout: (handler: () => void, ms: number) =>
          globalThis.setTimeout(handler, ms),
        clearTimeout: (id: number) => globalThis.clearTimeout(id),
      });
      (globalThis as any).WebSocket = class {
        constructor() {
          constructed += 1;
          return mockSocket;
        }
      };
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    const listener = (type: string): ((event?: unknown) => void) => {
      const calls = mockSocket.addEventListener.mock.calls.filter(
        (call: any[]) => call[0] === type,
      );
      expect(calls.length).toBeGreaterThan(0);
      return calls[calls.length - 1][1];
    };

    const connected = (): MultiplayerClient => {
      const client = new MultiplayerClient("ws://localhost:8080", "r", "p");
      client.connect();
      return client;
    };

    it("schedules exactly one reconnect after a transient close", () => {
      const client = connected();
      expect(constructed).toBe(1);

      const close = listener("close");
      close({ code: 1006 });
      close({ code: 1006 });
      expect(constructed).toBe(1);

      vi.advanceTimersByTime(60_000);
      expect(constructed).toBe(2);
      expect(vi.getTimerCount()).toBe(0);
      client.disconnect();
    });

    it("cancels a pending retry on manual disconnect", () => {
      const client = connected();
      listener("close")({ code: 1006 });
      expect(vi.getTimerCount()).toBe(1);

      client.disconnect();
      expect(vi.getTimerCount()).toBe(0);

      vi.advanceTimersByTime(60_000);
      expect(constructed).toBe(1);
    });

    it("never reconnects after a 1008 rejection", () => {
      const client = connected();
      const onError = vi.fn();
      client.onError(onError);

      listener("close")({ code: 1008, reason: "Rejected" });

      expect(onError).toHaveBeenCalledWith("Rejected");
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60_000);
      expect(constructed).toBe(1);
    });

    it("never reconnects after a welcome protocol mismatch", () => {
      const client = connected();
      const onError = vi.fn();
      client.onError(onError);

      listener("message")({
        data: JSON.stringify({
          type: "welcome",
          playerId: "a",
          roomId: "r",
          isHost: true,
          protocolVersion: 999_999,
        }),
      });
      expect(onError).toHaveBeenCalledWith(
        expect.stringContaining("Incompatible server"),
      );

      listener("close")({ code: 1006 });
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(60_000);
      expect(constructed).toBe(1);
    });
  });

  it("silently drops invalid JSON messages", () => {
    const client = new MultiplayerClient(
      "ws://localhost:8080",
      "room-1",
      "player-1",
    );

    const onLobbyMock = vi.fn();
    client.onLobbyUpdate(onLobbyMock);

    client.connect();

    const messageCall = mockSocket.addEventListener.mock.calls.find(
      (call: any[]) => call[0] === "message",
    );
    expect(messageCall).toBeDefined();

    // Trigger message event with invalid JSON
    messageCall[1]({ data: "{ invalid_json }" });

    // Verify it doesn't crash and no callbacks are invoked
    expect(onLobbyMock).not.toHaveBeenCalled();
  });
});
