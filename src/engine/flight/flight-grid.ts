/** Rebuilt uniform grid for flight collision and interest candidates. */
const CELL_SIZE = 160;

export class FlightGrid<T> {
  private readonly cells = new Map<number, T[]>();

  /** Add an object to every cell covered by its swept bounds. */
  public insert(
    value: T,
    x: number,
    y: number,
    toX: number,
    toY: number,
    radius: number,
  ): void {
    for (
      let row = Math.floor((Math.min(y, toY) - radius) / CELL_SIZE);
      row <= Math.floor((Math.max(y, toY) + radius) / CELL_SIZE);
      row++
    ) {
      for (
        let column = Math.floor((Math.min(x, toX) - radius) / CELL_SIZE);
        column <= Math.floor((Math.max(x, toX) + radius) / CELL_SIZE);
        column++
      ) {
        const key = row * 4096 + column;
        const cell = this.cells.get(key);
        if (cell) cell.push(value);
        else this.cells.set(key, [value]);
      }
    }
  }

  /** Return unique candidates for a swept point or circle. */
  public query(
    x: number,
    y: number,
    toX: number,
    toY: number,
    radius = 0,
  ): Set<T> {
    const result = new Set<T>();
    for (
      let row = Math.floor((Math.min(y, toY) - radius) / CELL_SIZE);
      row <= Math.floor((Math.max(y, toY) + radius) / CELL_SIZE);
      row++
    ) {
      for (
        let column = Math.floor((Math.min(x, toX) - radius) / CELL_SIZE);
        column <= Math.floor((Math.max(x, toX) + radius) / CELL_SIZE);
        column++
      ) {
        for (const object of this.cells.get(row * 4096 + column) ?? [])
          result.add(object);
      }
    }
    return result;
  }
}

/** Earliest contact with a circle along a segment expressed relative to its center. */
export function segmentCircleTime(
  x: number,
  y: number,
  endX: number,
  endY: number,
  radius: number,
): number {
  const offset = x * x + y * y - radius * radius;
  if (offset <= 0) return 0;
  const dx = endX - x;
  const dy = endY - y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Infinity;
  const projection = x * dx + y * dy;
  const discriminant = projection * projection - lengthSquared * offset;
  if (projection >= 0 || discriminant < 0) return Infinity;
  const hit = (-projection - Math.sqrt(discriminant)) / lengthSquared;
  return hit <= 1 ? hit : Infinity;
}
