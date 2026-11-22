/** Original pixel icon for the game's runtime surfaces. */
import { encodePNG } from "./png.mjs";

function canvas(width, height) {
  const pixels = new Uint8Array(width * height * 4);
  return {
    pixels,
    rect(x, y, w, h, color) {
      for (let row = y; row < y + h; row++) {
        for (let col = x; col < x + w; col++) {
          pixels.set(color, (row * width + col) * 4);
        }
      }
    },
    png() {
      return encodePNG(width, height, pixels);
    },
  };
}

const GOLD = [245, 201, 122, 255];
const CREAM = [255, 233, 168, 255];
const DEEP_TEAL = [23, 56, 67, 255];

export function darkWarIcon() {
  const c = canvas(32, 32);
  c.rect(5, 2, 22, 28, DEEP_TEAL);
  c.rect(3, 5, 26, 22, DEEP_TEAL);
  c.rect(6, 4, 20, 23, [54, 114, 120, 255]);
  c.rect(5, 7, 22, 17, [54, 114, 120, 255]);
  c.rect(7, 4, 18, 2, [123, 177, 157, 255]);
  c.rect(4, 8, 2, 16, [75, 141, 142, 255]);
  c.rect(8, 26, 16, 2, [36, 77, 91, 255]);
  c.rect(8, 21, 2, 3, [123, 177, 157, 255]);
  c.rect(22, 7, 2, 2, [123, 177, 157, 255]);
  const bolt = [
    "000001111000",
    "000011110000",
    "000111100000",
    "001111000000",
    "011111111110",
    "011111111100",
    "000001111000",
    "000011110000",
    "000111100000",
    "001110000000",
  ];
  bolt.forEach((row, y) =>
    [...row].forEach((bit, x) => {
      if (bit === "1") c.rect(10 + x, 8 + y * 2, 1, 2, y < 3 ? CREAM : GOLD);
    }),
  );
  return c.png();
}
