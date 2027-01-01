/**
 * Long plum shadows, thrown to the lower right.
 *
 * Every outline is drawn solid into one texture the size of the view, and that
 * texture is laid over the ground once. Overlapping shadows therefore join into
 * one shape instead of getting darker. It sits above the ground and below
 * anything that stands up.
 */
import {
  Container,
  RenderTexture,
  Sprite,
  Texture,
  type WebGLRenderer,
} from "pixi.js";

const SHADOW_COLOR = "#3b2255";
const SHADOW_ALPHA = 0.42;
/** How far a point one pixel up lands to the right and down. */
export const CAST_X = 0.46;
export const CAST_Y = 0.22;
/** Those two offsets, as the skew and scale of a sprite hung from its feet. */
const CAST_SCALE = -Math.hypot(CAST_X, CAST_Y);
const CAST_SKEW = Math.atan2(CAST_X, CAST_Y);
/** World pixels kept around the view so screen shake shows no edge. */
const MARGIN = 8;

/** A copy of a sheet with every painted pixel in the shadow color. */
export function shadowSheet(image: HTMLImageElement): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext("2d")!;
  context.drawImage(image, 0, 0);
  context.globalCompositeOperation = "source-in";
  context.fillStyle = SHADOW_COLOR;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = Texture.from(canvas);
  texture.source.scaleMode = "nearest";
  return texture;
}

export class ShadowLayer {
  private readonly shapes = new Container();
  private readonly pool: Sprite[] = [];
  private used = 0;
  private readonly overlay = new Sprite();
  private texture?: RenderTexture;

  constructor(parent: Container) {
    this.overlay.alpha = SHADOW_ALPHA;
    parent.addChild(this.overlay);
  }

  /** Forget last frame's shadows. */
  public begin(): void {
    this.used = 0;
  }

  /**
   * Cast a standing sprite's outline from its feet. Pass the matching crop of a
   * `shadowSheet`, and a negative `scaleX` for mirrored art.
   */
  public cast(
    outline: Texture,
    feetX: number,
    feetY: number,
    alpha: number = 1,
    scaleX: number = 1,
  ): void {
    const sprite = this.next(outline);
    sprite.anchor.set(0.5, 1);
    sprite.scale.set(scaleX, CAST_SCALE);
    sprite.skew.x = CAST_SKEW;
    sprite.position.set(feetX + MARGIN, feetY + MARGIN);
    sprite.alpha = alpha;
  }

  /** A solid block of shade, for walls and buildings. */
  public block(
    x: number,
    y: number,
    width: number,
    height: number,
    alpha: number = 1,
  ): void {
    const sprite = this.next(Texture.WHITE);
    sprite.tint = SHADOW_COLOR;
    sprite.scale.set(
      width / Texture.WHITE.width,
      height / Texture.WHITE.height,
    );
    sprite.position.set(x + MARGIN, y + MARGIN);
    sprite.alpha = alpha;
  }

  /**
   * Draw the collected shapes. Call before the scene itself is drawn. The
   * offset is the world origin on screen; its fraction keeps shadow pixels on
   * the same grid as the ground.
   */
  public render(
    renderer: WebGLRenderer,
    viewWidth: number,
    viewHeight: number,
    offsetX: number,
    offsetY: number,
  ): void {
    const shiftX = offsetX - Math.floor(offsetX);
    const shiftY = offsetY - Math.floor(offsetY);
    this.shapes.position.set(-shiftX, -shiftY);
    this.overlay.position.set(shiftX - MARGIN, shiftY - MARGIN);
    for (let i = this.used; i < this.pool.length; i++)
      this.pool[i].visible = false;
    const width = Math.ceil(viewWidth) + MARGIN * 2;
    const height = Math.ceil(viewHeight) + MARGIN * 2;
    if (this.texture?.width !== width || this.texture.height !== height) {
      this.texture?.destroy(true);
      this.texture = RenderTexture.create({
        width,
        height,
        scaleMode: "nearest",
      });
      this.overlay.texture = this.texture;
    }
    renderer.render({
      container: this.shapes,
      target: this.texture,
      clear: true,
      clearColor: [0, 0, 0, 0],
    });
  }

  private next(texture: Texture): Sprite {
    let sprite = this.pool[this.used++];
    if (!sprite) {
      sprite = new Sprite();
      this.pool.push(sprite);
      this.shapes.addChild(sprite);
    }
    sprite.texture = texture;
    sprite.visible = true;
    sprite.tint = 0xffffff;
    sprite.skew.x = 0;
    sprite.anchor.set(0);
    return sprite;
  }
}
