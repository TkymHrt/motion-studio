import { describe, expect, it } from "vite-plus/test";
import { Animator, expressions } from "./motion.ts";

const vowel = { open: 0.8, spread: 0.45, level: 0.92 };
const silence = { open: 0, spread: 0, level: 0 };
function speaker(expression: keyof typeof expressions = "normal") {
  const actor = new Animator();
  actor.idle = actor.autoBlink = actor.autoBreath = false;
  actor.express(expression);
  actor.update(2);
  return actor;
}

describe("articulation", () => {
  it("closes between phrases even for open-mouth expressions and restores the preset on stop", () => {
    const opening = {} as Record<keyof typeof expressions, number>;
    for (const expression of Object.keys(expressions) as (keyof typeof expressions)[]) {
      const a = speaker(expression);
      const { ParamMouthOpenY: baseline, ParamMouthForm: corner } = a.pose;
      a.speech.input = vowel;
      a.update(0.2);
      opening[expression] = a.pose.ParamMouthOpenY;
      expect(a.pose.jawDrop).toBeGreaterThan(0.15);
      if (expression === "tsun") expect(a.pose.ParamMouthForm).toBeLessThan(0);
      if (expression === "shy" || expression === "wink")
        expect(a.pose.ParamMouthForm).toBeGreaterThan(0.5);
      if (expression === "wink" || expression === "sleep") expect(a.pose.ParamEyeLOpen).toBe(0);
      if (expression === "sleep") expect(a.pose.ParamEyeROpen).toBe(0);
      a.speech.input = silence;
      a.update(0.35);
      expect(a.pose.ParamMouthOpenY).toBe(0);
      expect(a.pose.jawDrop).toBe(0);
      a.speech.input = null;
      a.update(0.24);
      expect(a.pose.ParamMouthOpenY).toBe(baseline);
      expect(a.pose.ParamMouthForm).toBe(corner);
    }
    expect(opening.sleep).toBeLessThan(opening.shy);
    expect(opening.shy).toBeLessThan(opening.normal);
    expect(opening.surprise).toBeGreaterThan(opening.normal);
  });

  it("opens faster than it releases, without snapping on expression changes", () => {
    const a = speaker();
    a.speech.input = silence;
    a.update(0.3);
    a.speech.input = vowel;
    a.update(1 / 30);
    const attack = a.pose.ParamMouthOpenY;
    a.update(0.5);
    const peak = a.pose.ParamMouthOpenY;
    a.express("sleep");
    a.update(0);
    expect(a.pose.ParamMouthOpenY).toBe(peak);
    a.speech.input = silence;
    a.update(1 / 30);
    expect(peak - a.pose.ParamMouthOpenY).toBeLessThan(attack);
    expect(a.pose.ParamMouthOpenY).toBeLessThan(peak);
  });

  it("lets the head impulse drive the springs, and keeps articulation independent of gestures", () => {
    const a = speaker(),
      b = speaker();
    b.speech.strength = 0;
    a.speech.input = b.speech.input = vowel;
    a.update(0.1);
    b.update(0.1);
    expect(a.pose.ParamMouthOpenY).toBe(b.pose.ParamMouthOpenY);
    expect(a.pose.jawDrop).toBe(b.pose.jawDrop);
    for (const key of [
      "ParamBrowLY",
      "ParamAngleY",
      "ParamBodyAngleY",
      "ParamHairFront",
      "ParamHairAhoge",
      "ParamEyeBallY",
      "cheekLift",
    ] as const) {
      expect(Math.abs(a.pose[key])).toBeGreaterThan(0.001);
      expect(b.pose[key]).toBe(0);
    }
    a.overrides = { ParamMouthOpenY: 0, ParamMouthForm: -1, ParamAngleY: 30 };
    a.update(0.1);
    expect(a.pose).toMatchObject({
      ParamMouthOpenY: 0,
      ParamMouthForm: -1,
      jawDrop: 0,
      lipWidth: 0,
      ParamAngleY: 30,
    });
    a.reset();
    a.update(0.1);
    expect(a.pose.ParamMouthOpenY).toBe(0);
    expect(a.pose.jawDrop).toBe(0);
  });
});
