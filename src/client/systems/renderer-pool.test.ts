/** Exercise real Pixi pooled objects without allocating a GPU renderer. */
import { describe, expect, it } from "vitest";
import { Container, Graphics, Sprite, Texture } from "pixi.js";
import {
  Renderer,
  type RendererPoolDiagnostics,
  type RendererPoolDiagnosticsControl,
} from "./renderer";

interface PoolHarness {
  spritePool: Sprite[];
  graphicsPool: Graphics[];
  destroyFrameChildren(container: Container): void;
  acquireSprite(texture: Texture): Sprite;
  acquireGraphics(): Graphics;
  setPoolDiagnostics(control: RendererPoolDiagnosticsControl): void;
  snapshotPoolDiagnostics(): RendererPoolDiagnostics;
}

function poolHarness(): PoolHarness {
  const renderer = Object.create(Renderer.prototype) as PoolHarness;
  renderer.spritePool = [];
  renderer.graphicsPool = [];
  return renderer;
}

describe("renderer display-object recycling", () => {
  it("clears prior-frame sprite transforms and appearance before reuse", () => {
    const renderer = Object.create(Renderer.prototype) as PoolHarness;
    renderer.spritePool = [];
    renderer.graphicsPool = [];
    const container = new Container();
    const sprite = new Sprite(Texture.EMPTY);
    sprite.scale.set(2, 3);
    sprite.anchor.set(0.5, 1);
    sprite.rotation = 1;
    sprite.alpha = 0.2;
    sprite.tint = 0x123456;
    sprite.zIndex = 50;
    container.addChild(sprite);
    renderer.destroyFrameChildren(container);
    expect(container.children).toHaveLength(0);
    const reused = renderer.acquireSprite(Texture.EMPTY);
    expect(reused).toBe(sprite);
    expect([
      reused.scale.x,
      reused.scale.y,
      reused.anchor.x,
      reused.anchor.y,
      reused.rotation,
      reused.alpha,
      reused.tint,
      reused.zIndex,
    ]).toEqual([1, 1, 0, 0, 0, 1, 0xffffff, 0]);
    reused.destroy();
    container.destroy();
  });

  it("resets graphics appearance and clears the previous drawing", () => {
    const renderer = Object.create(Renderer.prototype) as PoolHarness;
    renderer.spritePool = [];
    renderer.graphicsPool = [];
    const container = new Container();
    const graphics = new Graphics().rect(0, 0, 20, 20).fill(0xff0000);
    graphics.alpha = 0.2;
    graphics.zIndex = 50;
    container.addChild(graphics);
    renderer.destroyFrameChildren(container);
    const reused = renderer.acquireGraphics();
    expect(reused).toBe(graphics);
    expect([reused.alpha, reused.zIndex]).toEqual([1, 0]);
    expect(reused.context.instructions).toHaveLength(0);
    reused.destroy();
    container.destroy();
  });

  it("leaves counters at zero while diagnostics stay disabled", () => {
    const renderer = poolHarness();
    const container = new Container();
    const sprite = renderer.acquireSprite(Texture.EMPTY);
    const graphics = renderer.acquireGraphics();
    container.addChild(sprite);
    container.addChild(graphics);
    container.addChild(new Container());
    renderer.destroyFrameChildren(container);
    expect(renderer.snapshotPoolDiagnostics()).toEqual({
      enabled: false,
      spriteAcquisitions: 0,
      spriteMisses: 0,
      graphicsAcquisitions: 0,
      graphicsMisses: 0,
      childDestroys: 0,
      spritesReturned: 0,
      graphicsReturned: 0,
    });
    sprite.destroy();
    graphics.destroy();
    container.destroy();
  });

  it("counts cold misses, warm reuse, returns, and nonpooled destruction", () => {
    const renderer = poolHarness();
    renderer.setPoolDiagnostics({ enabled: true, reset: true });
    const container = new Container();

    const sprite = renderer.acquireSprite(Texture.EMPTY);
    const graphics = renderer.acquireGraphics();
    expect(renderer.snapshotPoolDiagnostics()).toMatchObject({
      enabled: true,
      spriteAcquisitions: 1,
      spriteMisses: 1,
      graphicsAcquisitions: 1,
      graphicsMisses: 1,
    });

    container.addChild(sprite);
    container.addChild(graphics);
    container.addChild(new Container());
    renderer.destroyFrameChildren(container);
    expect(renderer.snapshotPoolDiagnostics()).toMatchObject({
      childDestroys: 1,
      spritesReturned: 1,
      graphicsReturned: 1,
    });

    const reusedSprite = renderer.acquireSprite(Texture.EMPTY);
    const reusedGraphics = renderer.acquireGraphics();
    expect(reusedSprite).toBe(sprite);
    expect(reusedGraphics).toBe(graphics);
    expect(renderer.snapshotPoolDiagnostics()).toMatchObject({
      spriteAcquisitions: 2,
      spriteMisses: 1,
      graphicsAcquisitions: 2,
      graphicsMisses: 1,
    });

    reusedSprite.destroy();
    reusedGraphics.destroy();
    container.destroy();
  });

  it("resets counters without changing later pool reuse", () => {
    const renderer = poolHarness();
    renderer.setPoolDiagnostics({ enabled: true });
    const container = new Container();
    const sprite = renderer.acquireSprite(Texture.EMPTY);
    container.addChild(sprite);
    renderer.destroyFrameChildren(container);
    renderer.setPoolDiagnostics({ reset: true });
    expect(renderer.snapshotPoolDiagnostics()).toMatchObject({
      enabled: true,
      spriteAcquisitions: 0,
      spriteMisses: 0,
      spritesReturned: 0,
    });

    const reused = renderer.acquireSprite(Texture.EMPTY);
    expect(reused).toBe(sprite);
    expect(renderer.snapshotPoolDiagnostics()).toMatchObject({
      spriteAcquisitions: 1,
      spriteMisses: 0,
    });
    reused.destroy();
    container.destroy();
  });

  it("returns frozen snapshots that later traffic cannot rewrite", () => {
    const renderer = poolHarness();
    renderer.setPoolDiagnostics({ enabled: true, reset: true });
    renderer.acquireSprite(Texture.EMPTY);
    const first = renderer.snapshotPoolDiagnostics();
    expect(Object.isFrozen(first)).toBe(true);
    renderer.acquireGraphics();
    expect(first.spriteAcquisitions).toBe(1);
    expect(first.graphicsAcquisitions).toBe(0);
    expect(renderer.snapshotPoolDiagnostics().graphicsAcquisitions).toBe(1);
    expect(() => {
      (first as { spriteAcquisitions: number }).spriteAcquisitions = 99;
    }).toThrow();
  });

  it("keeps pooled sprite textures alive across release and reuse", () => {
    const renderer = poolHarness();
    renderer.setPoolDiagnostics({ enabled: true, reset: true });
    const container = new Container();
    const texture = Texture.EMPTY;
    const sprite = renderer.acquireSprite(texture);
    container.addChild(sprite);
    renderer.destroyFrameChildren(container);
    expect(sprite.destroyed).toBe(false);
    expect(sprite.texture).toBe(texture);
    expect(texture.destroyed).toBe(false);

    const reused = renderer.acquireSprite(texture);
    expect(reused).toBe(sprite);
    expect(reused.texture).toBe(texture);
    reused.destroy();
    container.destroy();
  });
});
