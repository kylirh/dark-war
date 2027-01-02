/** Select the cut-paper Taurus frame. Both canvases rotate it continuously. */
export function taurusFrameX(
  operable: boolean,
  braking: boolean,
  speed: number,
): number {
  if (!operable) return 0;
  return braking && speed > 1 ? 128 : 64;
}
