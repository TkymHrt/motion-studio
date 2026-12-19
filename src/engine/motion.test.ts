import { describe, expect, it } from "vite-plus/test";
import { Animator, parameters, type Param } from "./motion.ts";

const channels = Object.keys(parameters) as Param[];
const hair = ["ParamHairFront", "ParamHairSide", "ParamHairBack", "ParamHairAhoge"] as const;
const lag = [
  "fringeLagR",
  "fringeLagL",
  "fringeLagWispR",
  "fringeLagWispL",
  "fringeLagCenter",
] as const;

function still() {
  const animator = new Animator();
  animator.idle = animator.autoBlink = animator.autoBreath = false;
  return animator;
}

describe("animation clock", () => {
  it("keeps the same pose across single, regular and dropped frames", () => {
    const whole = new Animator();
    const regular = new Animator();
    const irregular = new Animator();
    for (const animator of [whole, regular, irregular]) {
      animator.look(0.7, -0.9);
      animator.express("shy");
      animator.play("breeze");
      animator.react();
      animator.wind = -0.45;
    }
    whole.update(1.75);
    for (let i = 0; i < 105; i++) regular.update(1 / 60);
    for (const dt of [0.011, 0.3, 0.73, 0.16, 0.549]) irregular.update(dt);
    for (const key of Object.keys(whole.pose) as (keyof typeof whole.pose)[]) {
      expect(regular.pose[key]).toBeCloseTo(whole.pose[key], 6);
      expect(irregular.pose[key]).toBeCloseTo(whole.pose[key], 2);
    }
  });

  it("ignores invalid deltas and settles after a suspended tab", () => {
    const a = still();
    a.play("jump");
    a.update(0.5);
    const airborne = { ...a.pose };
    for (const dt of [-1, NaN, Infinity]) a.update(dt);
    expect(a.pose).toEqual(airborne);
    a.update(Number.MAX_VALUE);
    expect(a.motion).toBeNull();
    expect(a.pose.ParamBaseY).toBe(0);
    for (const key of hair) expect(a.pose[key]).toBeCloseTo(0, 5);
  });

  it("contains extreme inputs without poisoning the next frame", () => {
    const a = new Animator();
    a.wind = -Infinity;
    a.strength = Number.MAX_VALUE;
    a.look(Infinity, NaN);
    a.express("surprise");
    a.play("jump");
    a.overrides = { ParamAngleX: -Infinity, ParamEyeLOpen: NaN, ParamBaseY: 1e100 };
    expect(a.wind).toBe(-1);
    expect(a.strength).toBe(2);
    for (const dt of [0, 0.001, 0.1, 0.4, 1.2]) {
      a.update(dt);
      for (const key of channels) {
        expect(a.pose[key]).toBeGreaterThanOrEqual(parameters[key].min);
        expect(a.pose[key]).toBeLessThanOrEqual(parameters[key].max);
      }
    }
    expect(a.pose.ParamAngleX).toBe(-30);
    expect(a.pose.ParamBaseY).toBe(10);
    a.overrides = {};
    a.update(0.1);
    expect(a.pose.ParamAngleX).toBeGreaterThan(0);
  });
});

describe("pose layers", () => {
  it("retargets a partial expression without capturing a slider or a motion", () => {
    const a = still();
    a.express("shy");
    a.play("jump");
    a.update(0.15);
    const blush = a.pose.ParamCheek;
    const crouch = a.pose.ParamBaseY;
    expect(crouch).toBeLessThan(0);
    expect(blush).toBeGreaterThan(0);
    expect(blush).toBeLessThan(0.8);
    a.overrides.ParamCheek = 1;
    a.update(0);
    expect(a.pose.ParamCheek).toBe(1);
    a.express("surprise");
    delete a.overrides.ParamCheek;
    a.update(0);
    expect(a.pose.ParamCheek).toBeCloseTo(blush);
    expect(a.pose.ParamBaseY).toBeCloseTo(crouch);
    a.update(0.5);
    expect(a.pose.ParamEyeLOpen).toBeGreaterThan(1);
    expect(a.pose.ParamMouthOpenY).toBeGreaterThan(0.5);
    expect(a.pose.ParamCheek).toBe(0);
    a.express("tsun");
    a.update(0.5);
    expect(a.pose.ParamMouthForm).toBeLessThan(0);
    expect(a.pose.ParamBaseY).toBe(0);
  });

  it("blinks briefly, but never closes the open eye of a wink or wakes a sleeper", () => {
    const a = still();
    a.autoBlink = true;
    let closed = 0;
    for (let i = 0; i < 200; i++) {
      a.update(0.025);
      if (a.pose.ParamEyeLOpen < 0.1 && a.pose.ParamEyeROpen < 0.1) closed++;
    }
    expect(closed).toBeGreaterThan(0);
    expect(closed).toBeLessThan(8);
    for (const expression of ["wink", "sleep"] as const) {
      a.express(expression);
      a.update(0.7);
      for (let i = 0; i < 100; i++) {
        a.update(0.05);
        expect(a.pose.ParamEyeLOpen).toBe(0);
        expect(a.pose.ParamEyeROpen).toBe(expression === "wink" ? 1 : 0);
      }
    }
    a.express("normal");
    a.update(0.5);
    expect(a.pose.ParamEyeLOpen).toBe(1);
    expect(a.pose.ParamEyeROpen).toBe(1);
  });

  it("leads with the eyes, tracks upward and returns to center on release", () => {
    const a = still();
    a.look(-5, 5);
    a.update(0.06);
    expect(a.pose.ParamEyeBallX).toBeLessThan(-0.5);
    expect(a.pose.ParamEyeBallY).toBeGreaterThan(0.5);
    expect(a.pose.ParamAngleY).toBeGreaterThan(0);
    const early = a.pose.ParamAngleX;
    a.update(0.5);
    expect(a.pose.ParamAngleX).toBeLessThan(early);
    a.look(0, 0);
    a.update(2);
    expect(a.pose.ParamEyeBallX).toBeCloseTo(0);
    expect(a.pose.ParamAngleY).toBeCloseTo(0);
  });

  it("allows breathing and idle gaze to be switched off independently", () => {
    const a = new Animator();
    a.update(1.5);
    expect(Math.abs(a.pose.ParamEyeBallX)).toBeGreaterThan(0.01);
    expect(a.pose.ParamBaseX).not.toBe(0);
    a.idle = false;
    a.update(0.5);
    expect(a.pose.ParamEyeBallX).toBeCloseTo(0);
    expect(a.pose.ParamBaseX).toBe(0);
    expect(a.pose.ParamBreath).toBeGreaterThan(0.5);
    a.autoBreath = false;
    a.update(0);
    expect(a.pose.ParamBreath).toBe(0);
  });

  it.each([
    ["nod", 0.35, "ParamAngleY", 10],
    ["tilt", 0.85, "ParamAngleZ", 10],
    ["talk", 0.35, "ParamMouthOpenY", 0.4],
    ["breeze", 1.25, "ParamHairBack", 0.3],
    ["jump", 0.5, "ParamBaseY", 6.9],
  ] as const)(
    "plays %s once and returns to the selected expression",
    (clip, time, channel, min) => {
      const a = still();
      a.express("tsun");
      a.update(3);
      const baseline = a.pose[channel];
      a.play(clip);
      a.update(time);
      expect(Math.abs(a.pose[channel] - baseline)).toBeGreaterThan(min);
      expect(a.progress).toBeGreaterThan(0);
      expect(a.progress).toBeLessThan(1);
      a.update(5);
      expect(a.motion).toBeNull();
      expect(a.pose[channel]).toBeCloseTo(baseline, 3);
      expect(a.pose.ParamMouthForm).toBeLessThan(0);
    },
  );

  it("caps overlapping bounce and jump at seven, but gives absolute sliders priority", () => {
    const a = still();
    a.play("jump");
    a.update(0.38);
    a.react();
    a.update(0.12);
    expect(a.pose.ParamBaseY).toBe(7);
    expect(a.pose.ParamMouthOpenY).toBeGreaterThan(0.2);
    a.overrides.ParamBaseY = 9;
    a.overrides.ParamMouthOpenY = 0;
    a.update(0);
    expect(a.pose.ParamBaseY).toBe(9);
    expect(a.pose.ParamMouthOpenY).toBe(0);
    a.overrides = {};
    a.update(0.5);
    expect(a.pose.ParamBaseY).toBe(0);
    expect(a.pose.ParamMouthOpenY).toBe(0);
  });
});

describe("hair dynamics and isolation", () => {
  it("lags slider-driven head and body changes, then settles without wind", () => {
    const a = still();
    a.overrides.ParamAngleX = 20;
    a.update(1 / 60);
    const response = hair.map((key) => a.pose[key]);
    expect(new Set(response).size).toBe(4);
    for (const value of response) expect(value).toBeLessThan(0);
    a.update(3);
    for (const key of hair) expect(a.pose[key]).toBeCloseTo(0, 4);
    a.overrides.ParamBodyAngleX = -8;
    a.update(1 / 60);
    for (const key of hair) expect(a.pose[key]).toBeGreaterThan(0);
  });

  it("delays heavy tips behind the wisps, without fighting a manual setting or zero strength", () => {
    const a = still();
    a.wind = 1;
    a.strength = 2;
    a.update(0.1);
    const { pose } = a;
    const tips = lag.map((key) => pose.ParamHairFront + pose[key]);
    expect(Math.min(...tips)).toBeGreaterThan(0);
    expect(Math.max(...tips)).toBeLessThan(pose.ParamHairFront);
    expect(tips[2]).toBeGreaterThan(tips[4]);
    expect(tips[3]).toBeGreaterThan(tips[4]);
    a.wind = -1;
    a.update(0.08);
    expect(pose.ParamHairFront).toBeLessThan(0);
    expect(pose.ParamHairFront + pose.fringeLagCenter).toBeGreaterThan(0);
    a.overrides.ParamHairFront = -0.7;
    a.update(0);
    expect(pose.ParamHairFront).toBe(-0.7);
    for (const key of lag) expect(pose[key]).toBe(0);
    delete a.overrides.ParamHairFront;
    a.strength = 0;
    a.update(0.5);
    for (const key of lag) expect(pose[key]).toBeCloseTo(0);
  });

  it("keeps contact shadows behind moving locks but attached when posing a paused frame", () => {
    const a = still();
    a.wind = 1;
    a.update(0.12);
    const p = a.pose;
    expect(p.castSide).toBeGreaterThan(0);
    expect(p.castSide).toBeLessThan(p.ParamHairSide);
    expect(p.castFront + p.castLagCenter).toBeGreaterThan(0);
    expect(p.castFront + p.castLagCenter).toBeLessThan(p.ParamHairFront + p.fringeLagCenter);
    a.overrides = { ParamHairFront: -0.8, ParamHairSide: -0.6 };
    a.update(0);
    expect(p.castSide).toBeCloseTo(-0.6);
    expect(p.castFront + p.castLagCenter).toBeCloseTo(-0.8);
    a.overrides = {};
    a.strength = 0;
    a.update(0);
    expect(p.castSide).toBeCloseTo(0);
    expect(p.castFront + p.castLagWispL).toBeCloseTo(0);
  });

  it("scales wind response independently of the manual hair channels", () => {
    const a = still();
    a.wind = -0.5;
    a.update(1);
    const blown = a.pose.ParamHairBack;
    expect(blown).toBeLessThan(-0.1);
    a.strength = 2;
    a.update(0);
    expect(a.pose.ParamHairBack).toBeCloseTo(2 * blown);
    a.strength = 0;
    a.overrides.ParamHairSide = 0.73;
    a.update(0.5);
    expect(a.pose.ParamHairSide).toBe(0.73);
    expect(a.pose.ParamHairBack).toBeCloseTo(0);
  });

  it("resets in place, including transient state, without affecting another instance", () => {
    const a = still();
    const b = new Animator();
    const pose = a.pose;
    a.wind = 0.9;
    a.strength = 1.7;
    a.overrides.ParamCheek = 0.5;
    a.express("sleep");
    a.play("tilt");
    a.react();
    a.look(1, -1);
    a.update(0.35);
    expect(b.pose.ParamCheek).toBe(0);
    expect(b.pose.ParamHairBack).toBe(0);
    a.reset();
    expect(a.pose).toBe(pose);
    expect(a.pose).toEqual(b.pose);
    expect(a.overrides).toEqual({});
    expect(a.motion).toBeNull();
    expect(a.expression).toBe("normal");
    expect(a.progress).toBe(0);
    for (const dt of [1 / 60, 0.5, 2.75]) {
      a.update(dt);
      b.update(dt);
      expect(a.pose).toEqual(b.pose);
    }
  });
});
