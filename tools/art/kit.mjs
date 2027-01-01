/**
 * Cut-paper pixel kit. Every shape is a mask filled from a three-step ramp and
 * lit from the upper left with hard edges: no outlines, gradients or smoothing.
 * Draw at game size. Never paint large and shrink.
 */

/** Parse "rrggbb" into [r, g, b]. */
export function h(hex) {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

const ramp = (light, mid, dark) => [h(light), h(mid), h(dark)];

/** Every color in the game, as [light, mid, dark]. */
export const R = {
  ink: ramp("5b3a6e", "2b1a3d", "1c1030"),
  plum: ramp("8a5a94", "5a3570", "3b2255"),
  gold: ramp("ffd766", "f7a823", "cc6a22"),
  coral: ramp("ff9377", "ee5547", "a92f4c"),
  cream: ramp("fffae6", "ffe9c2", "dcae94"),
  pink: ramp("ffc9c6", "f78fa0", "bb5488"),
  teal: ramp("52c9b2", "1d8f8f", "155c74"),
  mint: ramp("e2fbdd", "a9dfc0", "62a8a2"),
  sky: ramp("a8e8ec", "55b8dc", "3a73b4"),
  violet: ramp("b79af0", "7c5cc4", "4b378c"),
  steel: ramp("dfe3ee", "9aa3c6", "5f5f94"),
  brass: ramp("ffcf7a", "cf8c3a", "8b4a33"),
  wood: ramp("e8a06a", "b8643f", "7a3a3c"),
  skinA: ramp("e29a68", "b5683f", "7f3f38"),
  skinB: ramp("ffd0a0", "f0a273", "bb6558"),
  skinC: ramp("a8684e", "77423a", "4e2a38"),
  lime: ramp("e6f06a", "a8c93a", "5c8c42"),
  paper: ramp("ffffff", "fff4dc", "e2c0a8"),
  iron: ramp("7c78a4", "4a4675", "2e2850"),
  leaf: ramp("5fd0ae", "218c84", "17566c"),
  leaf2: ramp("ffc06a", "f0803f", "b0405a"),
  // Grounds.
  meadow: ramp("ee9a96", "e88d8f", "dd7d88"),
  sand: ramp("fce2b0", "f9d9a4", "f4cf9a"),
  road: ramp("665286", "5d4a7a", "534170"),
  walk: ramp("f9e2cf", "f2d3c4", "e6bfb8"),
  shallow: ramp("58cccc", "4cc4c8", "45bac2"),
  deep: ramp("38a8c0", "2f9fba", "2b94b2"),
  lamp: ramp("fffbd0", "ffe680", "f7b84a"),
  window: ramp("fff3b0", "ffdf7a", "f2a63c"),
  glass: ramp("d6f6f2", "7ccfe0", "4897c0"),
  // Cave, mine and wasteland grounds.
  cave: ramp("3a7a98", "326c8c", "2b5f80"),
  moss: ramp("5fc0a4", "46a894", "35908a"),
  mine: ramp("a088b4", "9179a8", "826a9b"),
  waste: ramp("ffcf98", "fbbd82", "f2a973"),
  tiles: ramp("eef6dc", "d9ecd0", "c3dfc8"),
  // Wall materials.
  bluff: ramp("ffa27c", "ee6f55", "b8435a"),
  lilac: ramp("cdbbe0", "a893c8", "6f5a9a"),
  flame: ramp("fff6a8", "ffb02e", "f0603c"),
};

export const INK = R.ink[1];
export const WHITE = h("fffdf0");
export const GLOW = h("fff3a0");

/** One color from a ramp: 0 light, 1 mid, 2 dark. */
export const c = (name, step = 1) => R[name][step];
/** Points written as "x,y x,y". Arrays pass through. */
export const pts = (points) =>
  typeof points === "string"
    ? points.split(" ").map((p) => p.split(",").map(Number))
    : points;
/** A ramp with no shading, for thin marks. */
export const flat = (color) => [color, color, color];

export function range(a, b, step = 1) {
  const [from, to] = b === undefined ? [0, a] : [a, b];
  const out = [];
  for (let i = from; step > 0 ? i < to : i > to; i += step) out.push(i);
  return out;
}

/** Small deterministic generator, so the atlas is reproducible. */
export function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects shapes into a mask. */
class MaskPen {
  constructor(w, height) {
    this.w = w;
    this.h = height;
    this.m = new Uint8Array(w * height);
  }
  set(x, y, v = 1) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h)
      this.m[y * this.w + x] = v;
  }
  span(y, from, to, v = 1) {
    for (let x = Math.ceil(from); x <= Math.floor(to); x++) this.set(x, y, v);
  }
  rectangle([x0, y0, x1, y1]) {
    for (let y = y0; y <= y1; y++) this.span(y, x0, x1);
  }
  ellipse([x0, y0, x1, y1], v = 1, lastRow = y1) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = (x1 - x0) / 2 + 0.3;
    const ry = (y1 - y0) / 2 + 0.3;
    for (let y = Math.ceil(y0); y <= Math.min(y1, lastRow); y++) {
      const half = rx * Math.sqrt(Math.max(0, 1 - ((y - cy) / ry) ** 2));
      this.span(y, cx - half, cx + half, v);
    }
  }
  cut(bounds) {
    this.ellipse(bounds, 0);
  }
  /** The top half of an ellipse, or everything above `lastRow`. */
  dome(bounds, lastRow = Math.floor((bounds[1] + bounds[3]) / 2)) {
    this.ellipse(bounds, 1, lastRow);
  }
  rounded_rectangle([x0, y0, x1, y1], radius) {
    const r = Math.min(radius, (x1 - x0) / 2, (y1 - y0) / 2);
    for (let y = y0; y <= y1; y++) {
      const edge = Math.min(y - y0, y1 - y);
      const inset =
        edge >= r ? 0 : Math.round(r - Math.sqrt(r * r - (r - edge) ** 2));
      this.span(y, x0 + inset, x1 - inset);
    }
  }
  polygon(list) {
    const points = pts(list);
    const ys = points.map((p) => p[1]);
    for (let y = Math.floor(Math.min(...ys)); y <= Math.max(...ys); y++) {
      const hits = [];
      points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length];
        if (ay <= y !== by <= y)
          hits.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
      });
      hits.sort((a, b) => a - b);
      for (let i = 0; i + 1 < hits.length; i += 2)
        this.span(y, hits[i] - 0.4, hits[i + 1] + 0.4);
    }
    points.forEach((p, i) => this.stroke(p, points[(i + 1) % points.length]));
  }
  stroke([ax, ay], [bx, by]) {
    const steps = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1));
    for (let i = 0; i <= steps; i++)
      this.set(
        Math.round(ax + ((bx - ax) * i) / steps),
        Math.round(ay + ((by - ay) * i) / steps),
      );
  }
  line(list, width = 1) {
    const points = pts(list);
    for (let i = 0; i + 1 < points.length; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (width <= 1) {
        this.stroke(a, b);
        continue;
      }
      // Distance to the segment, biased so even widths stay even.
      const bias = width % 2 ? 0 : 0.5;
      const r = width / 2;
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const length = dx * dx + dy * dy || 1;
      const left = Math.floor(Math.min(a[0], b[0]) - r);
      const right = Math.ceil(Math.max(a[0], b[0]) + r);
      for (
        let y = Math.floor(Math.min(a[1], b[1]) - r);
        y <= Math.max(a[1], b[1]) + r;
        y++
      )
        for (let x = left; x <= right; x++) {
          const px = x + bias - a[0];
          const py = y + bias - a[1];
          const t = Math.max(0, Math.min(1, (px * dx + py * dy) / length));
          if (Math.hypot(px - t * dx, py - t * dy) < r) this.set(x, y);
        }
    }
  }
}

/** A drawing surface. Shapes may run off its edges. */
export class S {
  constructor(w = 48, height = 48) {
    this.w = w;
    this.h = height;
    this.a = new Uint8ClampedArray(w * height * 4);
  }
  mask(draw) {
    const pen = new MaskPen(this.w, this.h);
    draw(pen);
    return pen.m;
  }
  has(m, x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h
      ? m[y * this.w + x] !== 0
      : false;
  }
  /** Keep only mask cells that already have paint. */
  on(m) {
    return m.map((v, i) => (v && this.a[i * 4 + 3] ? 1 : 0));
  }
  put(x, y, color) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4;
    this.a[i] = color[0];
    this.a[i + 1] = color[1];
    this.a[i + 2] = color[2];
    this.a[i + 3] = 255;
  }
  /** Fill a mask: dark along the lower right, light along the upper left. */
  part(m, rampName, { lo = 2, hi = 1, base = 1 } = {}) {
    const r = typeof rampName === "string" ? R[rampName] : rampName;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (!m[y * this.w + x]) continue;
        const shaded = lo > 0 && !this.has(m, x + lo, y + lo);
        const lit = hi > 0 && !this.has(m, x - hi, y - hi);
        this.put(x, y, shaded ? r[2] : lit ? r[0] : r[base]);
      }
    return m;
  }
  ell(x0, y0, x1, y1, r, k) {
    return this.part(
      this.mask((d) => d.ellipse([x0, y0, x1, y1])),
      r,
      k,
    );
  }
  box(x0, y0, x1, y1, r, radius = 0, k = undefined) {
    const [rad, options] =
      typeof radius === "object" ? [0, radius] : [radius, k];
    return this.part(
      this.mask((d) => d.rounded_rectangle([x0, y0, x1, y1], rad)),
      r,
      options,
    );
  }
  poly(points, r, k) {
    return this.part(
      this.mask((d) => d.polygon(points)),
      r,
      k,
    );
  }
  line(points, r, width = 2, k = {}) {
    const [w, options] = typeof width === "object" ? [2, width] : [width, k];
    return this.part(
      this.mask((d) => d.line(points, w)),
      r,
      { lo: w > 2 ? 1 : 0, hi: w > 1 ? 1 : 0, ...options },
    );
  }
  px(points, color) {
    const rgb = typeof color === "string" ? h(color) : color;
    for (const [x, y] of pts(points)) this.put(x, y, rgb);
  }
  rect(x0, y0, x1, y1, color) {
    const rgb = typeof color === "string" ? h(color) : color;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) this.put(x, y, rgb);
  }
  /** Stamp small text art, one color per letter. */
  art(x, y, rows, key) {
    rows.forEach((row, j) =>
      [...row].forEach((letter, i) => {
        if (key[letter]) this.px([[x + i, y + j]], key[letter]);
      }),
    );
  }
  eyes(x1, x2, y, height = 3, w = 2, color = INK) {
    for (const x of [x1, x2]) this.rect(x, y, x + w - 1, y + height - 1, color);
  }
  /** Clear a rectangle. */
  erase(x0, y0, x1, y1) {
    for (let y = Math.max(0, y0); y <= Math.min(this.h - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(this.w - 1, x1); x++)
        this.a[(y * this.w + x) * 4 + 3] = 0;
  }
  /** Composite another surface, offset by (dx, dy). */
  over(other, dx = 0, dy = 0) {
    for (let y = 0; y < other.h; y++)
      for (let x = 0; x < other.w; x++) {
        const i = (y * other.w + x) * 4;
        if (other.a[i + 3]) this.put(x + dx, y + dy, other.a.slice(i, i + 3));
      }
    return this;
  }
  /** Painted bounds as [left, top, right, bottom], inclusive. */
  bounds() {
    let box = [this.w, this.h, -1, -1];
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++)
        if (this.a[(y * this.w + x) * 4 + 3])
          box = [
            Math.min(box[0], x),
            Math.min(box[1], y),
            Math.max(box[2], x),
            Math.max(box[3], y),
          ];
    return box;
  }
  /** Swap exact colors, given as [from, to] pairs. */
  recolor(pairs) {
    const swaps = new Map(pairs.map(([from, to]) => [String(from), to]));
    for (let i = 0; i < this.a.length; i += 4) {
      const to = swaps.get(String([...this.a.slice(i, i + 3)]));
      if (to && this.a[i + 3]) this.a.set(to, i);
    }
    return this;
  }
}

/** Mirror a surface left to right. */
export function flip(s) {
  const out = new S(s.w, s.h);
  for (let y = 0; y < s.h; y++)
    for (let x = 0; x < s.w; x++) {
      const i = (y * s.w + x) * 4;
      if (s.a[i + 3]) out.put(s.w - 1 - x, y, s.a.slice(i, i + 3));
    }
  return out;
}

/** A lumpy round mass: foliage, smoke, moss. */
export function blob(s, cx, cy, rx, ry, r, lumps = 9, { lo = 4, hi = 2 } = {}) {
  return s.part(
    s.mask((d) => {
      d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry]);
      for (let i = 0; i < lumps; i++) {
        const angle = (i * 2 * Math.PI) / lumps;
        const x = cx + rx * 0.86 * Math.cos(angle);
        const y = cy + ry * 0.84 * Math.sin(angle);
        const q = rx * 0.3;
        d.ellipse([x - q, y - q, x + q, y + q]);
      }
    }),
    r,
    { lo, hi },
  );
}
