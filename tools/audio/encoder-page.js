/* Runs inside the hidden page that encode-audio.cjs opens. */
const RATE = 48000;
/** Extra looped audio on each side of a loop; playback loops between the pads. */
const LOOP_PAD_SECONDS = 0.1;
const LOOP_BLEND_SECONDS = 1;

/** Per kind: channels, bitrate, loudness target (LUFS-like) and peak ceiling. */
const KINDS = {
  effect: { channels: 1, bitrate: 72000, loudness: -12, ceiling: 0.89 },
  step: { channels: 1, bitrate: 64000, loudness: -24, ceiling: 0.7 },
  loop: { channels: 1, bitrate: 72000, loudness: -22, ceiling: 0.89 },
  ambience: { channels: 2, bitrate: 72000, loudness: -28, ceiling: 0.89 },
  music: { channels: 2, bitrate: 96000, loudness: -18, ceiling: 0.89 },
  sting: { channels: 2, bitrate: 96000, loudness: -18, ceiling: 0.89 },
};

const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (character) => character.charCodeAt(0));

function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 32768)
    text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}

async function decode(base64) {
  const context = new OfflineAudioContext(2, 1, RATE);
  const buffer = await context.decodeAudioData(fromBase64(base64).buffer);
  return Array.from({ length: buffer.numberOfChannels }, (_, channel) =>
    buffer.getChannelData(channel).slice(),
  );
}

function biquad(input, b0, b1, b2, a1, a2) {
  const output = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i++) {
    const x = input[i];
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    output[i] = y;
  }
  return output;
}

/** BS.1770 K-weighting at 48 kHz. */
const kWeight = (samples) =>
  biquad(
    biquad(
      samples,
      1.53512485958697,
      -2.69169618940638,
      1.19839281085285,
      -1.69065929318241,
      0.73248077421585,
    ),
    1,
    -2,
    1,
    -1.99004745483398,
    0.99007225036621,
  );

/** Mean-square energy (summed over channels) in consecutive windows. */
function windowEnergy(channels, size) {
  const count = Math.max(1, Math.ceil(channels[0].length / size));
  const energy = new Float64Array(count);
  for (const samples of channels)
    for (let i = 0; i < samples.length; i++)
      energy[Math.floor(i / size)] += samples[i] ** 2 / size;
  return energy;
}

const toLoudness = (energy) => -0.691 + 10 * Math.log10(energy + 1e-12);

/** Loudest 200 ms for effects; gated average for anything sustained. */
function loudnessOf(channels, kind) {
  const weighted = channels.map(kWeight);
  if (kind === "effect" || kind === "step") {
    const energy = windowEnergy(weighted, RATE / 50);
    let best = 0;
    for (let i = 0; i < energy.length; i++) {
      let sum = 0;
      for (let j = i; j < Math.min(energy.length, i + 10); j++)
        sum += energy[j];
      best = Math.max(best, sum / 10);
    }
    return toLoudness(best);
  }
  const energy = [...windowEnergy(weighted, RATE * 0.4)];
  const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const audible = energy.filter((value) => toLoudness(value) > -70);
  if (audible.length === 0) return -120;
  const gate = toLoudness(average(audible)) - 10;
  return toLoudness(
    average(audible.filter((value) => toLoudness(value) > gate)),
  );
}

function peakOf(channels) {
  let peak = 0;
  for (const samples of channels)
    for (const value of samples) peak = Math.max(peak, Math.abs(value));
  return peak;
}

function trimSilence(channels) {
  const floor = peakOf(channels) * 0.006;
  const length = channels[0].length;
  const audible = (i) => channels.some((c) => Math.abs(c[i]) > floor);
  let start = 0;
  let end = length - 1;
  while (start < end && !audible(start)) start++;
  while (end > start && !audible(end)) end--;
  start = Math.max(0, start - RATE * 0.004);
  end = Math.min(length, end + RATE * 0.03);
  return channels.map((samples) => samples.slice(start, end));
}

function fade(channels, inSeconds, outSeconds) {
  const length = channels[0].length;
  const inSamples = Math.min(length / 2, inSeconds * RATE);
  const outSamples = Math.min(length / 2, outSeconds * RATE);
  for (const samples of channels) {
    for (let i = 0; i < inSamples; i++) samples[i] *= i / inSamples;
    for (let i = 0; i < outSamples; i++)
      samples[length - 1 - i] *= i / outSamples;
  }
}

/** Equal-power blend of the tail into the head, then a looped pad either side. */
function makeLoop(channels) {
  const blend = LOOP_BLEND_SECONDS * RATE;
  const pad = LOOP_PAD_SECONDS * RATE;
  return channels.map((samples) => {
    const length = samples.length - blend;
    const loop = samples.slice(0, length);
    for (let i = 0; i < blend; i++) {
      const angle = ((i / blend) * Math.PI) / 2;
      loop[i] =
        samples[i] * Math.sin(angle) + samples[length + i] * Math.cos(angle);
    }
    const padded = new Float32Array(length + pad * 2);
    padded.set(loop.subarray(length - pad), 0);
    padded.set(loop, pad);
    padded.set(loop.subarray(0, pad), pad + length);
    return padded;
  });
}

/** Look-ahead peak limiter so quiet-bodied transients can still be levelled. */
function limit(channels, ceiling) {
  const block = 48;
  const count = Math.ceil(channels[0].length / block);
  const gains = new Float32Array(count + 1).fill(1);
  for (const samples of channels)
    for (let i = 0; i < samples.length; i++) {
      const slot = Math.floor(i / block);
      gains[slot] = Math.min(gains[slot], ceiling / Math.abs(samples[i] || 1));
    }
  // Attack over 5 blocks before a peak and release at about 40 dB per second.
  for (let i = count - 1; i >= 0; i--)
    gains[i] = Math.min(gains[i], gains[i + 1] + 0.2);
  for (let i = 1; i <= count; i++)
    gains[i] = Math.min(gains[i], gains[i - 1] * 1.005);
  for (const samples of channels)
    for (let i = 0; i < samples.length; i++) {
      const slot = Math.floor(i / block);
      const next = Math.min(gains[slot], gains[slot + 1]);
      const previous = Math.min(gains[slot], gains[Math.max(0, slot - 1)]);
      const mix = (i % block) / block;
      samples[i] *= previous + (next - previous) * mix;
    }
}

function mapChannels(channels, count) {
  if (count === channels.length) return channels;
  if (count === 2) return [channels[0], channels[0].slice()];
  return [channels[0].map((value, i) => (value + channels[1][i]) / 2)];
}

function process(channels, entry) {
  const spec = KINDS[entry.kind];
  channels = mapChannels(channels, spec.channels);
  const looped = entry.kind === "loop" || entry.kind === "ambience";
  if (!looped) channels = trimSilence(channels);
  if (looped) channels = makeLoop(channels);
  else if (entry.kind === "music") fade(channels, 0.01, 2.5);
  else if (entry.kind === "sting") fade(channels, 0.005, 1);
  else fade(channels, 0.001, 0.04);
  const target = spec.loudness + (entry.gainDb ?? 0);
  // A take can only be pushed so far before limiting flattens it.
  const wanted = 10 ** ((target - loudnessOf(channels, entry.kind)) / 20);
  const allowed = (spec.ceiling / peakOf(channels)) * (looped ? 1 : 2.2);
  const gain = Math.min(wanted, allowed);
  for (const samples of channels)
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  limit(channels, spec.ceiling);
  return channels;
}

async function encodeTake(base64, entry) {
  const spec = KINDS[entry.kind];
  const channels = process(await decode(base64), entry);
  const sampleCount = channels[0].length;
  const packets = [];
  let head;
  let failure;
  const encoder = new AudioEncoder({
    output(chunk, metadata) {
      if (metadata?.decoderConfig?.description)
        head ??= new Uint8Array(metadata.decoderConfig.description);
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      packets.push(toBase64(bytes));
    },
    error(error) {
      failure = error;
    },
  });
  encoder.configure({
    codec: "opus",
    sampleRate: RATE,
    numberOfChannels: spec.channels,
    bitrate: spec.bitrate,
    opus: { frameDuration: 20000, application: "audio" },
  });
  // One extra packet of silence covers the decoder's start-up delay.
  const paddedLength = Math.ceil(sampleCount / 960 + 1) * 960;
  for (let at = 0; at < paddedLength; at += RATE) {
    const frames = Math.min(RATE, paddedLength - at);
    const data = new Float32Array(frames * spec.channels);
    channels.forEach((samples, channel) =>
      data.set(samples.subarray(at, at + frames), channel * frames),
    );
    encoder.encode(
      new AudioData({
        format: "f32-planar",
        sampleRate: RATE,
        numberOfFrames: frames,
        numberOfChannels: spec.channels,
        timestamp: Math.round((at / RATE) * 1e6),
        data,
      }),
    );
  }
  await encoder.flush();
  if (failure) throw failure;
  return { head: toBase64(head), packets, sampleCount };
}

/** Numbers that expose a bad take: level, dead air, repeated hits, loop seam. */
async function measure(base64, kind) {
  const channels = await decode(base64);
  const energy = windowEnergy(channels, RATE / 50);
  const loudest = Math.max(...energy);
  let onsets = 0;
  for (let i = 1; i < energy.length; i++) {
    const before = Math.max(energy[i - 1], energy[i - 2] ?? 0);
    if (energy[i] > loudest * 0.05 && energy[i] > before * 6) onsets++;
  }
  const stats = {
    seconds: channels[0].length / RATE,
    peakDb: 20 * Math.log10(peakOf(channels) + 1e-9),
    loudness: loudnessOf(channels, kind),
    silence: energy.filter((value) => value < 1e-6).length / energy.length,
    onsets,
  };
  if (kind === "loop" || kind === "ambience") {
    // Compare the audio at the loop start with what follows the loop end.
    const pad = LOOP_PAD_SECONDS * RATE;
    const samples = channels[0];
    const end = samples.length - pad;
    let difference = 0;
    let total = 0;
    for (let i = -pad / 2; i < pad / 2; i++) {
      difference += (samples[pad + i] - samples[end + i]) ** 2;
      total += samples[pad + i] ** 2;
    }
    stats.seam = Math.sqrt(difference / (total + 1e-12));
  }
  return stats;
}
