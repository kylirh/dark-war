/** Native pixel blockout, nose points east. */
export function taurusArt(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 56;
  canvas.height = 30;
  const ctx = canvas.getContext("2d")!;
  const panel = (
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
  ): void => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  panel(1, 6, 54, 18, "#276369");
  panel(4, 3, 48, 24, "#389681");
  panel(6, 4, 44, 18, "#75d6ac");
  panel(12, 5, 26, 20, "#214354");
  panel(17, 6, 15, 17, "#52b49c");
  panel(37, 4, 10, 6, "#ee775c");
  for (const y of [0, 25]) {
    for (const x of [6, 39]) {
      panel(x, y, 11, 5, "#204756");
      panel(x + 2, y + 1, 7, 2, "#66fce0");
    }
  }
  for (const y of [6, 19]) {
    panel(52, y, 4, 5, "#fff1b2");
    panel(0, y, 3, 5, "#ed7063");
  }
  return canvas;
}
