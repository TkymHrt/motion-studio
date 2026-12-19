import type { SpeechFrame } from "../engine/speech.ts";

const unit = (x: number) => Math.max(0, Math.min(1, x));

/** High-passed PCM and the corresponding FFT in dB. Reuse the output until the next sample. */
export class SpeechAnalysis {
  private noise = -62;
  private voiced = false;
  private readonly frame: SpeechFrame = { level: 0, open: 0, spread: 0 };

  reset() {
    this.noise = -62;
    this.voiced = false;
  }

  sample(pcm: Float32Array, spectrum: Float32Array, hzPerBin: number, dt: number, gainDb: number) {
    let energy = 0;
    for (let i = 0; i < pcm.length; i++) energy += pcm[i] * pcm[i];
    const db = 10 * Math.log10(Math.max(1e-10, energy / pcm.length));
    // Track the room during quiet intervals, not the speaker. Hysteresis prevents
    // a marginal input from opening and closing the mouth every other frame.
    const threshold = Math.max(-49 - gainDb, this.noise + 10);
    if (db < threshold) {
      const target = Math.min(-46, Math.max(-80, db));
      this.noise += (target - this.noise) * (1 - Math.exp(-dt * (target < this.noise ? 6 : 1.5)));
    }
    this.voiced = db >= threshold - (this.voiced ? 5 : 0);
    const out = this.frame;
    out.level = out.open = out.spread = 0;
    if (!this.voiced) return out;

    // Peaks rather than bin sums: a wider band shouldn't win just by being wider.
    let low = -110,
      mid = -110,
      high = -110,
      back = -110,
      front = -110,
      hiss = -110;
    const end = Math.min(spectrum.length, Math.ceil(6500 / hzPerBin));
    for (let i = Math.ceil(95 / hzPerBin); i < end; i++) {
      const hz = i * hzPerBin,
        v = spectrum[i];
      if (hz < 450) low = Math.max(low, v);
      else if (hz < 670) mid = Math.max(mid, v);
      // Rounded /o/ can have its second resonance just below 1 kHz.
      else if (hz < 900) high = Math.max(high, v);
      else if (hz < 1650) back = Math.max(back, v);
      else if (hz < 3250) front = Math.max(front, v);
      else hiss = Math.max(hiss, v);
    }
    // Discount flat broadband noise and unvoiced fricatives. These are continuous
    // vowel-like cues, not phoneme labels: high F1 opens, high F2 spreads the lips.
    const body = Math.max(low, mid, high);
    const voice = unit((body - hiss - 2) / 11);
    const loudness = unit((db - threshold + 5) / 43);
    out.level = voice * loudness;
    const wide = unit((high - Math.max(low, mid) + 13) / 17);
    const medium = unit((mid - low + 11) / 15);
    const contrast = unit((Math.max(front, back) - body + 34) / 18);
    const width = contrast * (2 * unit((front - back + 11) / 22) - 1);
    const aperture = 0.28 + 0.13 * Math.max(0, width) + Math.max(0.39 * medium, 0.82 * wide);
    out.open = unit(aperture * out.level);
    out.spread = width * unit(out.level * 2);
    return out;
  }
}
