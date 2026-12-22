import { describe, expect, it } from "vitest";
import { resolveServerAddress } from "./server-address";

const resolve = (address: string, port = "", page = "file:") =>
  resolveServerAddress(address, port, page);

describe("resolveServerAddress", () => {
  it.each([
    // LAN and desktop joins
    ["192.168.1.5", "", "ws://192.168.1.5:7777/"],
    ["192.168.1.5", "8080", "ws://192.168.1.5:8080/"],
    [" 192.168.1.5:8080 ", "", "ws://192.168.1.5:8080/"],
    ["localhost", "7777", "ws://localhost:7777/"],
    ["ws://host", "", "ws://host:7777/"],
    ["ws://host:80", "", "ws://host/"],
    ["fe80::1", "", "ws://[fe80::1]:7777/"],
    ["[::1]:9000", "", "ws://[::1]:9000/"],
    // Secure joins
    ["wss://play.example.com", "", "wss://play.example.com/"],
    ["WSS://play.example.com", "8443", "wss://play.example.com:8443/"],
    ["wss://play.example.com:8443", "8443", "wss://play.example.com:8443/"],
    ["wss://play.example.com:443", "443", "wss://play.example.com/"],
    ["wss://example.com/war?x=1#frag", "", "wss://example.com/war?x=1"],
  ])("resolves %j with port %j", (address, port, url) => {
    expect(resolve(address, port)).toEqual({ ok: true, url });
  });

  it.each([
    ["", "", /enter a server address/],
    ["https://example.com", "", /ws:\/\/ or wss:\/\//],
    ["wss://", "", /not valid/],
    ["bad host", "", /not valid/],
    ["host:99999", "", /not valid/],
    ["host:0", "", /Invalid port/],
    ["host", "0", /Invalid port/],
    ["host", "65536", /Invalid port/],
    ["host", "77x", /Invalid port/],
    ["wss://host:8443", "7777", /already uses port 8443/],
  ])("rejects %j with port %j", (address, port, error) => {
    expect(resolve(address, port)).toEqual({
      ok: false,
      error: expect.stringMatching(error),
    });
  });

  it("explains insecure addresses on an HTTPS page", () => {
    for (const address of ["192.168.1.5", "ws://192.168.1.5:7777"]) {
      expect(resolve(address, "", "https:")).toEqual({
        ok: false,
        error: expect.stringMatching(
          /blocks the insecure address ws:\/\/192\.168\.1\.5:7777.*wss:\/\//,
        ),
      });
    }
  });

  it("allows secure and loopback addresses on an HTTPS page", () => {
    for (const address of [
      "wss://play.example.com",
      "localhost",
      "127.0.0.1",
      "::1",
    ]) {
      expect(resolve(address, "", "https:").ok).toBe(true);
    }
  });

  it("allows insecure addresses on an HTTP page", () => {
    expect(resolve("192.168.1.5", "", "http:").ok).toBe(true);
  });
});
