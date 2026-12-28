/** Fetches and decodes short recordings once, then serves them from memory. */

import { audioAssetUrl, getAudioGraph } from "./audio-graph";

const PARALLEL_LOADS = 8;

export class SampleBank {
  private readonly loading = new Map<
    string,
    Promise<AudioBuffer | undefined>
  >();
  private readonly ready = new Map<string, AudioBuffer>();

  /** Decoded audio, or undefined while it is still loading. */
  public get(file: string): AudioBuffer | undefined {
    const buffer = this.ready.get(file);
    if (!buffer) void this.load(file);
    return buffer;
  }

  public load(file: string): Promise<AudioBuffer | undefined> {
    let pending = this.loading.get(file);
    if (!pending) {
      pending = this.fetchSample(file);
      this.loading.set(file, pending);
    }
    return pending;
  }

  /** Load many files without starting hundreds of requests at once. */
  public async loadAll(files: readonly string[]): Promise<void> {
    const queue = [...files];
    const worker = async (): Promise<void> => {
      for (let file = queue.shift(); file; file = queue.shift())
        await this.load(file);
    };
    await Promise.all(Array.from({ length: PARALLEL_LOADS }, worker));
  }

  private async fetchSample(file: string): Promise<AudioBuffer | undefined> {
    const graph = getAudioGraph();
    if (!graph) return undefined;
    try {
      const response = await fetch(audioAssetUrl(`sounds/${file}`));
      const buffer = await graph.context.decodeAudioData(
        await response.arrayBuffer(),
      );
      this.ready.set(file, buffer);
      return buffer;
    } catch (error) {
      console.warn(`Could not load sound: ${file}`, error);
      return undefined;
    }
  }
}
