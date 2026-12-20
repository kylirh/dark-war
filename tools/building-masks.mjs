/** Compile Tiled footprint rectangles to sparse cells relative to the cursor. */
export function compileBuildingMasks(map) {
  if (
    map.tilewidth !== 32 ||
    map.tileheight !== 32 ||
    map.orientation !== "orthogonal"
  )
    throw new Error("Construction masks need orthogonal 32px tiles");
  const keys = new Set();
  return map.layers.map(({ name: key, objects }) => {
    const fail = (message) => {
      throw new Error(`Mask ${key}: ${message}`);
    };
    if (!key || keys.has(key)) fail("duplicate or empty key");
    keys.add(key);
    const cells = new Map();
    let anchor;
    for (const obj of objects) {
      const { name, x, y, width, height } = obj;
      if (
        !["solid", "anchor", "bench", "approach"].includes(name) ||
        obj.rotation ||
        [x, y, width, height].some((n) => !Number.isInteger(n / 32) || n < 0) ||
        !width ||
        !height ||
        x + width > map.width * 32 ||
        y + height > map.height * 32
      )
        fail("invalid rectangle " + obj.id);
      if (name === "anchor" || name === "bench") {
        if (anchor || width !== 32 || height !== 32)
          fail("need exactly one single-cell pivot");
        anchor = obj;
      }
      for (let i = x; i < x + width; i += 32)
        for (let j = y; j < y + height; j += 32) {
          const id = i + "," + j;
          if (cells.has(id)) fail("overlap at " + id);
          cells.set(id, { x: i, y: j, role: name });
        }
    }
    if (!anchor) fail("missing pivot");
    const offsets = Array.from(cells.values(), ({ x, y, role }) => [
      (x - anchor.x) / 32,
      (y - anchor.y) / 32,
      role,
    ]);
    if (
      anchor.name === "bench" &&
      !offsets.some(
        ([x, y, role]) =>
          role === "approach" && Math.abs(x) + Math.abs(y) === 1,
      )
    )
      fail("bench needs an adjacent approach");
    return { key, offsets };
  });
}
