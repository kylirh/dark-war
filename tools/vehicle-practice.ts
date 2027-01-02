/** Vite-only practice loop at /tools/vehicle-practice.html. */
import { taurusFrameX } from "../src/client/systems/taurus-frame";
import { FlatTileSource } from "../src/engine/core/tile-source";
import { TileType } from "../src/engine/types";
import { driveCar } from "../src/engine/systems/vehicle-motion";
import { wrapValue } from "../src/engine/utils/wrap";

const ctx = document.querySelector("canvas")!.getContext("2d")!;
const speed = document.querySelector("#speed")!;
const car = new Image();
car.src = "/assets/img/taurus.png";
const tiles = new FlatTileSource(Array(64 * 32).fill(TileType.GRASS), 64, 32);
for (let x = 0; x < 64; x++) {
  for (let y = 10; y <= 21; y++)
    tiles.setTile(
      x,
      y,
      x >= 26 && x < 31 ? TileType.WATER_SHALLOW : TileType.ASPHALT,
    );
}
for (let x = 34; x < 60; x += 5)
  tiles.setTile(x, x % 2 ? 14 : 18, TileType.WALL);
const start = {
  worldX: 128,
  worldY: 512,
  velocityX: 0,
  velocityY: 0,
  facingAngle: 0,
};
const pose = { ...start };
const keys = new Set<string>();
window.onblur = () => keys.clear();
window.onkeydown = (e) => {
  keys.add(e.code);
  if (e.code === "KeyR") Object.assign(pose, start);
};
window.onkeyup = (e) => keys.delete(e.code);
let last = performance.now(),
  elapsed = 0;
function draw(now: number): void {
  elapsed += Math.min(100, now - last);
  last = now;
  while (elapsed >= 1000 / 60) {
    driveCar(
      pose,
      {
        throttle: Number(keys.has("KeyW")) - Number(keys.has("KeyS")),
        steer: Number(keys.has("KeyD")) - Number(keys.has("KeyA")),
        brake: keys.has("ShiftLeft"),
      },
      1 / 60,
      tiles,
    );
    elapsed -= 1000 / 60;
  }
  const left = Math.round(pose.worldX) - 400,
    top = Math.round(pose.worldY) - 240;
  for (let x = Math.floor(left / 32); x <= (left + 800) / 32; x++) {
    for (let y = Math.floor(top / 32); y <= (top + 480) / 32; y++) {
      const tile = tiles.getTile(wrapValue(x, 64), wrapValue(y, 32));
      ctx.fillStyle =
        tile === TileType.WALL
          ? "#f19460"
          : tile === TileType.ASPHALT
            ? "#496071"
            : tile === TileType.GRASS
              ? "#659f60"
              : "#44bbb9";
      ctx.fillRect(x * 32 - left, y * 32 - top, 32, 32);
      if (tile === TileType.ASPHALT && y === 16 && x % 2 === 0) {
        ctx.fillStyle = "#fff0a1";
        ctx.fillRect(x * 32 - left, y * 32 - top, 20, 2);
      }
    }
  }
  ctx.save();
  ctx.translate(400, 240);
  ctx.rotate(pose.facingAngle);
  ctx.imageSmoothingEnabled = false;
  const velocity = Math.hypot(pose.velocityX, pose.velocityY);
  ctx.drawImage(
    car,
    taurusFrameX(true, keys.has("ShiftLeft"), velocity),
    0,
    64,
    64,
    -32,
    -32,
    64,
    64,
  );
  ctx.restore();
  speed.textContent = Math.round(velocity) + " px/s";
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
