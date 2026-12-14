// The SoundEffect enum lives in the engine (pure data) so engine code can queue
// sounds without importing this DOM module. Re-exported here for convenience.
import { SoundEffect } from "../../engine/content/sound-effects";
import { LevelKind, SoundCue } from "../../engine/types";
import { wrapDelta } from "../../engine/utils/wrap";
export { SoundEffect };

const DEFAULT_MAX_SOUND_DISTANCE_PX = 32 * 18;

/** Calculate spatial volume, including shortest-path distance across a torus. */
export function volumeForSoundCue(
  baseVolume: number,
  cue: SoundCue,
  listenerWorldX: number,
  listenerWorldY: number,
  levelKind: LevelKind,
  mapWidthPx: number,
  mapHeightPx: number,
): number {
  if (cue.worldX === undefined || cue.worldY === undefined) return baseVolume;
  const wraps = levelKind === "outside";
  const dx = wraps
    ? wrapDelta(listenerWorldX, cue.worldX, mapWidthPx)
    : cue.worldX - listenerWorldX;
  const dy = wraps
    ? wrapDelta(listenerWorldY, cue.worldY, mapHeightPx)
    : cue.worldY - listenerWorldY;
  const distance = Math.hypot(dx, dy);
  const maxDistance = Math.max(
    1,
    cue.maxDistancePx ?? DEFAULT_MAX_SOUND_DISTANCE_PX,
  );
  const minimumVolumeScale = Math.max(
    0,
    Math.min(1, cue.minimumVolumeScale ?? 0),
  );
  const distanceRatio = Math.min(1, distance / maxDistance);
  return baseVolume * (1 - distanceRatio * (1 - minimumVolumeScale));
}

/**
 * Sound system manager
 * Handles loading, caching, and playing sound effects
 */
class SoundManager {
  private sounds: Map<SoundEffect, HTMLAudioElement> = new Map();
  private enabled: boolean = true;
  private volume: number = 0.5;
  private motor?: {
    context: AudioContext;
    oscillator: OscillatorNode;
    gain: GainNode;
  };
  /** One continuous, quiet motor voice shared across trips. */
  public hoverMotor(speed?: number): void {
    const active =
      speed !== undefined &&
      this.enabled &&
      this.volume > 0 &&
      !document.hidden;
    if (!active) {
      if (this.motor) {
        const { context, oscillator, gain } = this.motor;
        gain.gain.setTargetAtTime(0, context.currentTime, 0.035);
        oscillator.stop(context.currentTime + 0.15);
        oscillator.onended = () => {
          void context.close();
        };
        this.motor = undefined;
      }
      return;
    }
    if (!this.motor) {
      if (typeof AudioContext === "undefined") return;
      const context = new AudioContext();
      const oscillator = context.createOscillator(),
        gain = context.createGain();
      oscillator.type = "triangle";
      gain.gain.value = 0;
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      this.motor = { context, oscillator, gain };
    }
    const { context, oscillator, gain } = this.motor;
    const power = Math.min(1, speed / 480);
    oscillator.frequency.setTargetAtTime(
      76 + power * 98,
      context.currentTime,
      0.075,
    );
    gain.gain.setTargetAtTime(
      this.volume * (0.04 + 0.05 * power),
      context.currentTime,
      0.08,
    );
  }

  /**
   * Preload all sound effects
   */
  public async preload(): Promise<void> {
    const soundEffects = Object.values(SoundEffect) as SoundEffect[];

    const loadPromises = soundEffects.map(async (effect) => {
      try {
        const audio = new Audio(`assets/sounds/${effect}.ogg`);
        audio.volume = this.volume;
        audio.preload = "auto";

        // Load metadata only (faster than waiting for full audio buffer)
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            // Don't wait forever - resolve after 100ms regardless
            resolve();
          }, 100);

          audio.addEventListener(
            "loadedmetadata",
            () => {
              clearTimeout(timeout);
              resolve();
            },
            {
              once: true,
            },
          );
          audio.addEventListener(
            "error",
            () => {
              clearTimeout(timeout);
              reject(new Error(`Failed to load ${effect}`));
            },
            {
              once: true,
            },
          );
        });

        this.sounds.set(effect, audio);
      } catch (error) {
        console.warn(`Could not load sound effect: ${effect}`, error);
      }
    });

    await Promise.all(loadPromises);
  }

  /**
   * Play a specific sound effect with optional volume override
   */
  public play(effect: SoundEffect, volume?: number): void {
    if (!this.enabled) return;

    const audio = this.sounds.get(effect);
    if (!audio) {
      console.warn(`Sound effect not loaded: ${effect}`);
      return;
    }

    // Clone the audio node to allow overlapping plays
    const clone = audio.cloneNode() as HTMLAudioElement;
    clone.volume =
      volume !== undefined ? Math.max(0, Math.min(1, volume)) : this.volume;

    // Clean up clone after it finishes or errors to prevent memory leak
    const cleanup = (): void => {
      clone.src = "";
    };
    clone.addEventListener("ended", cleanup, { once: true });
    clone.addEventListener("error", cleanup, { once: true });

    clone.play().catch(() => {
      cleanup();
    });
  }

  /**
   * Play a random "player hit" sound effect
   */
  public playPlayerHit(): void {
    const hitSounds: SoundEffect[] = [
      SoundEffect.PLAYER_HIT_1,
      SoundEffect.PLAYER_HIT_2,
      SoundEffect.PLAYER_HIT_3,
      SoundEffect.PLAYER_HIT_4,
      SoundEffect.PLAYER_HIT_5,
    ];

    // Use Math.random instead of RNG to avoid desyncing deterministic game RNG
    const randomHit = hitSounds[Math.floor(Math.random() * hitSounds.length)];
    this.play(randomHit);
  }

  /**
   * Play a random flesh-impact sound
   */
  public playHitFlesh(volume?: number): void {
    const sounds: SoundEffect[] = [
      SoundEffect.HIT_FLESH_1,
      SoundEffect.HIT_FLESH_2,
      SoundEffect.HIT_FLESH_3,
      SoundEffect.HIT_FLESH_4,
      SoundEffect.HIT_FLESH_5,
    ];
    this.play(sounds[Math.floor(Math.random() * sounds.length)], volume);
  }

  /**
   * Play a random monster death sound
   */
  public playMonsterDeath(volume?: number): void {
    const deathSounds: SoundEffect[] = [
      SoundEffect.MONSTER_DEATH_1,
      SoundEffect.MONSTER_DEATH_2,
      SoundEffect.MONSTER_DEATH_3,
      SoundEffect.MONSTER_DEATH_4,
    ];
    const pick = deathSounds[Math.floor(Math.random() * deathSounds.length)];
    this.play(pick, volume);
  }

  /**
   * Play a random bot hit (metal impact) sound
   */
  public playBotHit(volume?: number): void {
    const hitSounds: SoundEffect[] = [
      SoundEffect.HIT_METAL_1,
      SoundEffect.HIT_METAL_2,
      SoundEffect.HIT_METAL_3,
      SoundEffect.HIT_METAL_4,
    ];
    const pick = hitSounds[Math.floor(Math.random() * hitSounds.length)];
    this.play(pick, volume);
  }

  /**
   * Set volume (0.0 to 1.0)
   */
  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.sounds.forEach((audio) => {
      audio.volume = this.volume;
    });
  }

  /**
   * Enable or disable sound effects
   */
  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Get current enabled state
   */
  public isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Get current volume (0.0 to 1.0)
   */
  public getVolume(): number {
    return this.volume;
  }
}

// Export singleton instance
export const Sound = new SoundManager();
