/** Port the game server listens on unless told otherwise. */
const DEFAULT_WS_PORT = 7777;

export type ServerAddressResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

function fail(error: string): ServerAddressResult {
  return { ok: false, error };
}

function isLoopback(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "[::1]" ||
    /^127\.\d+\.\d+\.\d+$/.test(hostname)
  );
}

/** Explain a blocked insecure address, naming the page restriction as the cause. */
export function insecureAddressMessage(url: URL): string {
  return (
    `This page is secure (https://), so your browser blocks the insecure address ws://${url.host}. ` +
    "Ask the host for a wss:// address, or join from the desktop app."
  );
}

/**
 * Whether an HTTPS page is certain to be refused this address. Loopback is
 * excluded because some browsers permit it; the socket constructor decides.
 */
export function isBlockedMixedContent(url: URL, pageProtocol: string): boolean {
  return (
    pageProtocol === "https:" &&
    url.protocol === "ws:" &&
    !isLoopback(url.hostname)
  );
}

/** Protocol of the hosting page, or "" outside a browser. */
export function currentPageProtocol(): string {
  return typeof location === "undefined" ? "" : location.protocol;
}

/**
 * Turn what a player typed into a WebSocket URL. A bare host means `ws://` on
 * the game's default port; `wss://` uses the standard TLS port unless one is
 * given, since secure servers normally sit behind a TLS terminator.
 */
export function resolveServerAddress(
  addressInput: string,
  portInput: string,
  pageProtocol: string,
): ServerAddressResult {
  const address = addressInput.trim();
  if (!address) return fail("Please enter a server address.");

  const scheme = /^([a-z][a-z\d+.-]*):\/\//i.exec(address)?.[1].toLowerCase();
  if (scheme && scheme !== "ws" && scheme !== "wss") {
    return fail("Server addresses must start with ws:// or wss://.");
  }

  // Unbracketed IPv6 literals are ambiguous with host:port in a URL.
  const isBareIpv6 =
    !scheme && /^[\da-f]*:[\da-f.]*:[\da-f:.]*$/i.test(address);
  const candidate = scheme
    ? address
    : `ws://${isBareIpv6 ? `[${address}]` : address}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return fail("That server address is not valid.");
  }
  // WebSocket URLs cannot carry a fragment.
  url.hash = "";

  // URL drops a scheme's default port, so look for an explicit one in the text.
  const authority = candidate.replace(/^[^/]*\/\//, "").split(/[/?#]/)[0];
  const addressPort = /:(\d+)$/.exec(authority)?.[1];
  const fieldPort = portInput.trim();
  if (fieldPort) {
    const port = Number(fieldPort);
    if (!/^\d+$/.test(fieldPort) || port < 1 || port > 65535) {
      return fail("Invalid port number.");
    }
    if (addressPort && Number(addressPort) !== port) {
      return fail(
        `The address already uses port ${addressPort}. Clear the Port field or make them match.`,
      );
    }
    url.port = fieldPort;
  } else if (!addressPort && url.protocol === "ws:") {
    url.port = String(DEFAULT_WS_PORT);
  }
  if (url.port === "0") return fail("Invalid port number.");

  if (isBlockedMixedContent(url, pageProtocol)) {
    return fail(insecureAddressMessage(url));
  }
  return { ok: true, url: url.toString() };
}
