import { describe, expect, it } from "vite-plus/test";
import { SpeechAnalysis } from "./analysis.ts";

const pcm = new Float32Array(1024);
const bins = new Float32Array(512);
function signal(db: number, peaks: number[], rate = 48000) {
  const amplitude = Math.SQRT2 * 10 ** (db / 20);
  for (let i = 0; i < pcm.length; i++) pcm[i] = amplitude * Math.sin((Math.PI * i) / 16);
  bins.fill(-100);
  for (const frequency of peaks) bins[Math.round((frequency * pcm.length) / rate)] = db - 12;
}

describe("speech analysis", () => {
  it("rejects silence, low-level hum and broadband noise but admits a quiet voice with gain", () => {
    const analysis = new SpeechAnalysis();
    const read = (gain = 0) => analysis.sample(pcm, bins, 48000 / 1024, 1 / 60, gain);
    pcm.fill(0);
    bins.fill(-Infinity);
    for (let i = 0; i < 40; i++) expect(read().open).toBe(0);
    signal(-59, [150]);
    expect(read().level).toBe(0);
    signal(-25, []);
    bins.fill(-53);
    expect(read().open).toBe(0);
    signal(-55, [210, 840, 1260]);
    expect(read().open).toBe(0);
    expect(read(18).open).toBeGreaterThan(0.1);
  });

  it.each([44100, 48000])("distinguishes opening, spreading and rounding at %i Hz", (rate) => {
    const analysis = new SpeechAnalysis();
    function vowel(f1: number, f2: number) {
      signal(-17, [180, f1, f2], rate);
      return { ...analysis.sample(pcm, bins, rate / 1024, 1 / 120, 0) };
    }
    const a = vowel(820, 1340),
      i = vowel(320, 2500),
      u = vowel(340, 1220);
    const e = vowel(540, 2050),
      o = vowel(520, 950);
    expect(a.open).toBeGreaterThan(e.open);
    expect(e.open).toBeGreaterThan(o.open);
    expect(o.open).toBeGreaterThan(i.open);
    expect(i.open).toBeGreaterThan(u.open);
    expect(i.spread).toBeGreaterThan(0.5);
    expect(o.spread).toBeLessThan(-0.5);
    bins.fill(-Infinity);
    pcm.fill(0);
    expect(analysis.sample(pcm, bins, rate / 1024, 1 / 120, 0)).toEqual({
      level: 0,
      open: 0,
      spread: 0,
    });
  });
});
