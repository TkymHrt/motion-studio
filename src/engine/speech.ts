import type { expressions, Pose } from "./motion.ts";

/** Source-independent articulation targets. Zero is silence; null input releases the preset. */
export interface SpeechFrame {
  /** Perceived vocal energy, 0…1, independent of how far the mouth opens. */
  level: number;
  /** Vertical aperture, 0…1. */
  open: number;
  /** Rounded to spread, −1…1. */
  spread: number;
}

type Expression = keyof typeof expressions;
const delivery = {
  normal: { opening: 1, width: 0.12, corner: 0.09, cheeks: 0.42, brow: 0.16, beat: 1 },
  tsun: { opening: 0.79, width: 0.21, corner: -0.07, cheeks: 0.26, brow: -0.11, beat: 0.86 },
  shy: { opening: 0.66, width: -0.09, corner: 0.11, cheeks: 0.9, brow: 0.09, beat: 0.58 },
  wink: { opening: 0.92, width: -0.01, corner: 0.04, cheeks: 1, brow: 0.2, beat: 1.12 },
  surprise: { opening: 1.2, width: 0.04, corner: -0.04, cheeks: 0.23, brow: 0.14, beat: 1.18 },
  sleep: { opening: 0.36, width: -0.18, corner: -0.07, cheeks: 0.15, brow: 0.04, beat: 0.24 },
} satisfies Record<Expression, object>;

export const restingMouth = { jawDrop: 0, lipWidth: 0, cheekLift: 0 };
const rest = {
  mix: 0,
  open: 0,
  width: 0,
  corner: 0,
  jaw: 0,
  cheek: 0,
  energy: 0,
  mean: 0,
  beatAge: 1,
  accent: 0,
  brow: 0,
  direction: -1,
  quiet: 0,
  phrase: 0,
  breath: 0,
  lean: 0,
};

function pulse(age: number, peak: number, end: number) {
  if (age >= end) return 0;
  const t = age < peak ? age / peak : (end - age) / (end - peak);
  return t * t * (3 - 2 * t);
}

/** Runs on the animation clock. No audio, wall-clock or DOM dependencies. */
export class SpeechDriver {
  input: Readonly<SpeechFrame> | null = null;
  response = 0.5;
  strength = 1;
  private readonly state = { ...rest };

  reset() {
    this.input = null;
    this.response = 0.5;
    this.strength = 1;
    Object.assign(this.state, rest);
  }

  apply(
    dt: number,
    pose: Required<Pose>,
    expression: Expression,
    breathe: boolean,
    freeGaze: boolean,
  ) {
    const s = this.state,
      frame = this.input;
    if (!frame && !s.mix) return false;
    const style = delivery[expression];
    // While a source is active even a normally open preset must be able to
    // close for pauses and bilabials. Crossfade back to its own pose on Stop.
    s.mix = frame ? Math.min(1, s.mix + dt * 18) : Math.max(0, s.mix - dt * 6);
    if (!s.mix) {
      Object.assign(pose, restingMouth);
      Object.assign(s, rest);
      return false;
    }
    const level = frame?.level ?? 0;
    const target = Math.min(1, (frame?.open ?? 0) * style.opening);
    const spread = frame?.spread ?? 0;
    const rate = 19 + 54 * this.response;
    const attack = 1 - Math.exp(-dt * rate);
    const release = 1 - Math.exp(-dt * rate * 0.47);
    const smooth = 1 - Math.exp(-dt * 21);
    s.open += (target - s.open) * (target > s.open ? attack : release);
    if (!target && s.open < 0.009) s.open = 0;
    s.energy += (level - s.energy) * (level > s.energy ? attack : release);
    s.jaw += (s.open - s.jaw) * smooth;
    if (!s.open && s.jaw < 0.01) s.jaw = 0;
    s.width += (level * style.width + 0.29 * spread - s.width) * smooth;
    s.corner += (style.corner * level + 0.095 * spread - s.corner) * smooth;
    s.cheek += (style.cheeks * level + 0.18 * spread - s.cheek) * smooth;
    pose.ParamMouthOpenY += (s.open - pose.ParamMouthOpenY) * s.mix;
    pose.ParamMouthForm += s.corner * s.mix;
    pose.jawDrop = s.jaw * s.mix;
    pose.lipWidth = s.width * s.mix;

    // Accent the rise above the recent phrase level, not every FFT peak. The
    // eyebrow leads the nod, and a softer return follows the neck impulse.
    s.beatAge += dt;
    const rise = s.energy - s.mean;
    s.mean += rise * (1 - Math.exp(-dt * 4.5));
    if (rise > 0.21 && s.beatAge > 0.46) {
      s.beatAge = 0;
      s.direction *= -1;
      s.accent = Math.min(1, level * 1.2) * style.beat;
      s.brow = style.brow * level;
    }
    if (s.beatAge < 0.08) s.accent = Math.max(s.accent, s.energy * style.beat);
    const gain = s.mix * this.strength;
    const beat = gain * s.accent;
    const brow = gain * s.brow * pulse(s.beatAge, 0.075, 0.29);
    const nod = beat * (pulse(s.beatAge, 0.17, 0.38) - 0.23 * pulse(s.beatAge, 0.34, 0.56));
    s.lean += (s.direction * s.mean * style.beat - s.lean) * (1 - Math.exp(-dt * 6));
    pose.cheekLift = gain * s.cheek;
    pose.ParamCheek += 0.085 * pose.cheekLift;
    pose.ParamBrowLY += brow * (1 - 0.2 * s.direction);
    pose.ParamBrowRY += brow * (1 + 0.2 * s.direction);
    pose.ParamAngleY -= 2.9 * nod;
    pose.ParamAngleX += gain * s.lean * 1.9;
    pose.ParamAngleZ += gain * s.lean * 1.55;
    pose.ParamBodyAngleY -= 0.85 * beat * pulse(s.beatAge, 0.225, 0.46);
    pose.ParamBodyAngleZ -= gain * s.lean * 0.49;
    if (freeGaze) {
      pose.ParamEyeBallX -= gain * s.lean * 0.12;
      pose.ParamEyeBallY += nod * 0.075;
    }
    // Ignore syllable gaps. Take a small breath at the end of a phrase and
    // offer the existing blink scheduler a boundary, never force the eyes open.
    s.quiet = level > 0.08 ? 0 : s.quiet + dt;
    if (s.quiet === 0) s.phrase += dt;
    const boundary = s.quiet >= 0.19 && s.phrase > 0.4;
    if (s.quiet >= 0.19) s.phrase = 0;
    if (boundary) s.breath = 0.55;
    s.breath = Math.max(0, s.breath - dt);
    if (breathe)
      pose.ParamBreath += gain * (0.14 * pulse(0.55 - s.breath, 0.16, 0.55) - 0.19 * s.mean);
    return boundary && gain > 0;
  }
}
