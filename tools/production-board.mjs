/** Isolate artwork on production boards before native sampling. */

const COLUMNS = 6;
const ROWS = 4;

function foreground(red, green, blue, alpha) {
  // The source boards were keyed from flat magenta. Suppress the colored
  // fringes left by antialiasing at the edge of that matte.
  const magenta =
    red > 145 &&
    blue > 140 &&
    green < 105 &&
    Math.min(red, blue) > 1.75 * green &&
    Math.abs(red - blue) < 82;
  return alpha >= 160 && !magenta;
}

/** Assign each dominant connected silhouette to the board cell at its centroid. */
export function extractProductionCells(
  { width, height, data },
  { columns = COLUMNS, rows = ROWS } = {},
) {
  const pixels = new Uint8Array(width * height);
  for (let i = 0; i < pixels.length; i++) {
    const index = i * 4;
    pixels[i] = Number(
      foreground(
        data[index],
        data[index + 1],
        data[index + 2],
        data[index + 3],
      ),
    );
  }

  const queue = new Int32Array(pixels.length);
  const cells = new Array(columns * rows);
  for (let start = 0; start < pixels.length; start++) {
    if (pixels[start] !== 1) continue;
    queue[0] = start;
    pixels[start] = 2;
    let count = 1;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    let sumX = 0;
    let sumY = 0;
    for (let index = 0; index < count; index++) {
      const current = queue[index];
      const x = current % width;
      const y = Math.floor(current / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
      sumX += x;
      sumY += y;
      for (
        let ny = Math.max(0, y - 1);
        ny <= Math.min(height - 1, y + 1);
        ny++
      ) {
        for (
          let nx = Math.max(0, x - 1);
          nx <= Math.min(width - 1, x + 1);
          nx++
        ) {
          const next = ny * width + nx;
          if (pixels[next] !== 1) continue;
          pixels[next] = 2;
          queue[count++] = next;
        }
      }
    }
    const col = Math.floor((sumX * columns) / (count * width));
    const row = Math.floor((sumY * rows) / (count * height));
    const cell = row * columns + col;
    if (count < (cells[cell]?.count ?? 64)) continue;
    cells[cell] = { count, minX, minY, maxX, maxY };
  }
  return { width, data, foreground: pixels, cells, columns };
}

/** Look up a placed asset by its documented board column and row. */
export function productionCell(board, col, row) {
  const cell = board.cells[row * board.columns + col];
  if (!cell)
    throw new Error(
      `Missing production artwork in board cell (${col}, ${row})`,
    );
  return cell;
}
