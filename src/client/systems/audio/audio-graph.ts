/**
 * The one Web Audio context, its buses and the final limiter.
 *
 * Buses: `effects` and `ambience` follow the sound volume, `music` follows the
 * music volume. Everything meets at a limiter so a pile-up cannot clip.
 */

export interface AudioGraph {
  context: AudioContext;
  effects: GainNode;
  ambience: GainNode;
  music: GainNode;
}

/**
 * Safari on iPhone counts a tap as a gesture when the finger lifts, so the
 * start of a touch alone would leave the game silent.
 */
const UNLOCK_EVENTS = [
  "pointerdown",
  "pointerup",
  "touchend",
  "click",
  "keydown",
] as const;

let graph: AudioGraph | undefined;

/** Undefined where there is no audio, such as unit tests and the server. */
export function getAudioGraph(): AudioGraph | undefined {
  if (graph || typeof AudioContext === "undefined") return graph;
  const context = new AudioContext({ latencyHint: "interactive" });
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -4;
  limiter.knee.value = 3;
  limiter.ratio.value = 16;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  limiter.connect(context.destination);
  const bus = (): GainNode => {
    const gain = context.createGain();
    gain.connect(limiter);
    return gain;
  };
  graph = { context, effects: bus(), ambience: bus(), music: bus() };
  unlockOnGesture(context);
  return graph;
}

/** Browsers start a context suspended until the player interacts. */
function unlockOnGesture(context: AudioContext): void {
  if (typeof window === "undefined") return;
  const unlock = (): void => {
    if (context.state !== "running") void context.resume().catch(() => {});
  };
  // Kept for the life of the page: the system can suspend audio at any time.
  for (const event of UNLOCK_EVENTS)
    window.addEventListener(event, unlock, { capture: true, passive: true });
  unlock();
}

/** Glide a parameter without the click a direct assignment can make. */
export function glide(
  parameter: AudioParam,
  value: number,
  seconds: number,
  context: BaseAudioContext,
): void {
  parameter.setTargetAtTime(
    value,
    context.currentTime,
    Math.max(0.001, seconds / 3),
  );
}

/** Works for the desktop `file://` page and for a web build in a subfolder. */
export function audioAssetUrl(path: string): string {
  return new URL(`assets/${path}.ogg`, document.baseURI).href;
}
