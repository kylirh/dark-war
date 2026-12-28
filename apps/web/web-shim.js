/**
 * Web `window.native` shim — the browser equivalent of the Electron preload
 * bridge (electron/preload.js). Loaded before the game bundle in the static web
 * build (apps/web). It backs saves with IndexedDB and stubs the things a
 * browser can't do: hosting a LAN server, UDP discovery, and OS window control.
 *
 * Joining an Internet/LAN server by address still works (that's plain WebSocket
 * in the game bundle) — only *hosting* and *auto-discovery* are unavailable.
 */
(function () {
  // Browsers offer randomUUID only to secure pages, and a build served over
  // plain http:// on a home network is not one.
  crypto.randomUUID ??= () => {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return [4, 2, 2, 2, 6].map((n) => hex.splice(0, n).join("")).join("-");
  };

  const OLD_SAVE_PREFIX = "dark-war:save:";
  const SLOT_COUNT = 12;

  /**
   * Saves grow by roughly 175 KB per visited level, so a few long games would
   * exceed the 5 MB a browser allows localStorage. IndexedDB has room for all
   * of the slots.
   */
  let database;
  const openDatabase = () =>
    (database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open("dark-war", 1);
      const migrated = [];
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore("saves");
        // Carry over saves made before they moved out of localStorage. A
        // browser may block that storage alone, which must not block this one.
        try {
          for (let slot = 0; slot < SLOT_COUNT; slot++) {
            const key = OLD_SAVE_PREFIX + slot;
            const data = localStorage.getItem(key);
            if (!data) continue;
            store.put(data, slot);
            migrated.push(key);
          }
        } catch {
          // No old saves can be read.
        }
      };
      request.onsuccess = () => {
        const forget = () => (database = undefined);
        // Clearing site data or suspending the tab can close the connection.
        request.result.onclose = forget;
        // Let another tab upgrade or clear the database.
        request.result.onversionchange = () => {
          request.result.close();
          forget();
        };
        resolve(request.result);
        for (const key of migrated) localStorage.removeItem(key);
      };
      request.onerror = () => {
        database = undefined;
        reject(request.error);
      };
    }));

  /** Run one request against the save store and wait until it is durable. */
  const withSaves = async (mode, action) => {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const transaction = db.transaction("saves", mode);
      const request = action(transaction.objectStore("saves"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () =>
        reject(transaction.error ?? request.error);
    });
  };

  const failure = (error) => ({
    ok: false,
    error:
      error?.name === "QuotaExceededError"
        ? "Browser storage is full. Delete an old save and try again."
        : `The browser could not use its storage (${error?.message ?? error}).`,
  });

  window.native = {
    // ── Save / Load (IndexedDB) ──────────────────────────────────────────────
    saveList: async () => {
      try {
        const saves = [];
        await withSaves("readonly", (store) => {
          const request = store.openCursor();
          request.onsuccess = () => {
            const cursor = request.result;
            if (!cursor) return;
            saves.push({ slot: cursor.key, data: cursor.value });
            cursor.continue();
          };
          return request;
        });
        return { ok: true, saves };
      } catch (error) {
        return failure(error);
      }
    },
    saveWriteSlot: async (slot, dataStr) => {
      try {
        await withSaves("readwrite", (store) => store.put(dataStr, slot));
        return { ok: true };
      } catch (error) {
        return failure(error);
      }
    },
    saveReadSlot: async (slot) => {
      try {
        const data = await withSaves("readonly", (store) => store.get(slot));
        return { ok: true, data: data ?? null };
      } catch (error) {
        return failure(error);
      }
    },
    saveDeleteSlot: async (slot) => {
      try {
        await withSaves("readwrite", (store) => store.delete(slot));
        return { ok: true };
      } catch (error) {
        return failure(error);
      }
    },

    // ── Native menu callbacks (no OS menu in the browser) ────────────────────
    onNewGame: () => {},
    onSaveGame: () => {},
    onLoadGame: () => {},
    onAboutGame: () => {},
    onSoundSettings: () => {},
    onAbout: () => {},

    // ── Window control → browser Fullscreen API / no-ops ─────────────────────
    closeWindow: () => {},
    minimizeWindow: () => {},
    toggleMaximize: () => {},
    toggleFullscreen: () => {
      // Either call rejects when the browser declines; the window just stays.
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      else document.documentElement.requestFullscreen?.()?.catch(() => {});
    },
    setDevToolsEnabled: async () => {},
    getWindowBounds: async () => null,
    setWindowBounds: () => {},
    setGameWindowOpaque: async () => {},
    onEnterFullscreen: (cb) => {
      document.addEventListener("fullscreenchange", () => {
        if (document.fullscreenElement) cb();
      });
    },
    onLeaveFullscreen: (cb) => {
      document.addEventListener("fullscreenchange", () => {
        if (!document.fullscreenElement) cb();
      });
    },

    // ── Multiplayer hosting / LAN discovery: unavailable in a browser ────────
    serverStart: async () => ({
      ok: false,
      error:
        "Hosting a game isn't available in the web build — join a server by address.",
    }),
    serverStop: async () => ({ ok: true }),
    serverStatus: async () => ({ running: false }),
    serverGetLocalIps: async () => [],
    onServerExited: () => {},
    discoveryStartBroadcast: async () => {},
    discoveryUpdateBroadcast: async () => {},
    discoveryStopBroadcast: async () => {},
    discoveryStartListen: async () => {},
    discoveryStopListen: async () => {},
    discoveryGetServers: async () => [],
  };
})();
