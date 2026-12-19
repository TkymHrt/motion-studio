import { restingMouth, SpeechDriver } from "./speech.ts";

function parameter(label: string, min = -1, max = 1, initial = 0) {
  return { label, min, max, initial };
}

export const parameters = {
  ParamAngleX: parameter("顔の左右", -30, 30),
  ParamAngleY: parameter("顔の上下", -30, 30),
  ParamAngleZ: parameter("顔の傾き", -30, 30),
  ParamBodyAngleX: parameter("体の左右", -10, 10),
  ParamBodyAngleY: parameter("体の上下", -10, 10),
  ParamBodyAngleZ: parameter("体の傾き", -10, 10),
  ParamEyeLOpen: parameter("左目の開き", 0, 1.25, 1),
  ParamEyeROpen: parameter("右目の開き", 0, 1.25, 1),
  ParamEyeBallX: parameter("視線の左右"),
  ParamEyeBallY: parameter("視線の上下"),
  ParamBrowLY: parameter("左眉の高さ"),
  ParamBrowRY: parameter("右眉の高さ"),
  ParamBrowLAngle: parameter("左眉の角度"),
  ParamBrowRAngle: parameter("右眉の角度"),
  ParamMouthOpenY: parameter("口の開き", 0, 1),
  ParamMouthForm: parameter("口の形"),
  ParamCheek: parameter("頬の赤み", 0, 1),
  ParamBreath: parameter("呼吸", 0, 1),
  ParamHairFront: parameter("前髪"),
  ParamHairSide: parameter("横髪"),
  ParamHairBack: parameter("後ろ髪"),
  ParamHairAhoge: parameter("アホ毛"),
  ParamBaseX: parameter("位置の左右", -10, 10),
  ParamBaseY: parameter("位置の上下", -10, 10),
};

export type Param = keyof typeof parameters;
// Secondary tip travel relative to the front-hair control. These are outputs,
// not extra user parameters. A pose remains sufficient to redraw a paused frame.
const stillTips = {
  fringeLagR: 0,
  fringeLagL: 0,
  fringeLagWispR: 0,
  fringeLagWispL: 0,
  fringeLagCenter: 0,
};
const stillLight = {
  castFront: 0,
  castSide: 0,
  castLagR: 0,
  castLagL: 0,
  castLagWispR: 0,
  castLagWispL: 0,
  castLagCenter: 0,
  glintX: 0,
  glintY: 0,
};
type Controls = Record<Param, number>;
export type Pose = Controls & Partial<typeof stillTips & typeof stillLight & typeof restingMouth>;

export const expressions = {
  normal: "通常",
  tsun: "ツン",
  shy: "照れ",
  wink: "ウィンク",
  surprise: "驚き",
  sleep: "おやすみ",
} as const;

export const motions = {
  nod: "うなずき",
  tilt: "首かしげ",
  talk: "おしゃべり",
  breeze: "そよ風",
  jump: "ぴょん",
} as const;

type Expression = keyof typeof expressions;
type Motion = keyof typeof motions;

const channels = Object.keys(parameters) as Param[];
const drivers = channels.filter((key) => !key.startsWith("ParamHair"));
const neutral = { ...stillTips, ...stillLight, ...restingMouth } as Required<Pose>;
for (const key of channels) neutral[key] = parameters[key].initial;

const faces: Record<Expression, Partial<Controls>> = {
  normal: {},
  tsun: {
    ParamAngleX: -8,
    ParamAngleY: 4,
    ParamEyeBallX: 0.48,
    ParamEyeLOpen: 0.79,
    ParamEyeROpen: 0.75,
    ParamBrowLY: -0.38,
    ParamBrowRY: -0.49,
    ParamBrowLAngle: -0.78,
    ParamBrowRAngle: -0.94,
    ParamMouthForm: -0.56,
    ParamCheek: 0.37,
  },
  shy: {
    ParamAngleX: 5,
    ParamAngleY: -7,
    ParamAngleZ: -5,
    ParamEyeBallX: -0.42,
    ParamEyeBallY: 0.19,
    ParamEyeLOpen: 0.9,
    ParamEyeROpen: 0.88,
    ParamBrowLY: 0.16,
    ParamBrowRY: 0.07,
    ParamBrowLAngle: 0.66,
    ParamBrowRAngle: 0.58,
    ParamMouthForm: 0.63,
    ParamCheek: 0.93,
  },
  wink: {
    ParamAngleZ: 8,
    ParamEyeLOpen: 0,
    ParamBrowLY: -0.38,
    ParamBrowRY: 0.28,
    ParamBrowLAngle: 0.26,
    ParamMouthForm: 0.96,
    ParamMouthOpenY: 0.47,
    ParamCheek: 0.49,
  },
  surprise: {
    ParamAngleY: 5,
    ParamEyeLOpen: 1.24,
    ParamEyeROpen: 1.24,
    ParamBrowLY: 0.82,
    ParamBrowRY: 0.82,
    ParamMouthOpenY: 0.73,
    ParamMouthForm: -0.35,
  },
  sleep: {
    ParamAngleY: -10,
    ParamAngleZ: -9,
    ParamBodyAngleY: -2,
    ParamEyeLOpen: 0,
    ParamEyeROpen: 0,
    ParamBrowLY: -0.21,
    ParamBrowRY: -0.21,
    ParamBrowLAngle: 0.23,
    ParamBrowRAngle: 0.23,
    ParamMouthForm: 0.18,
    ParamCheek: 0.14,
  },
};

const durations: Record<Motion, number> = { nod: 1.2, tilt: 2.2, talk: 2.8, breeze: 3.4, jump: 1 };

function clamp(value: number, min = -1, max = 1, fallback = 0) {
  return Number.isNaN(value) ? fallback : Math.max(min, Math.min(max, value));
}

function ease(t: number) {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function pulse(t: number, start: number, peak: number, end: number) {
  return t < peak ? ease((t - start) / (peak - start)) : ease((end - t) / (end - peak));
}

class Spring {
  private offset = 0;
  private velocity = 0;
  private readonly stiffness: number;
  private readonly drag: number;

  constructor(angularFrequency: number, dampingRatio: number) {
    this.stiffness = angularFrequency ** 2;
    this.drag = 2 * angularFrequency * dampingRatio;
  }

  step(dt: number, rootShift: number, target: number) {
    // Keep the tip in world space as its root moves, then integrate in root space.
    this.offset -= rootShift;
    this.velocity += ((target - this.offset) * this.stiffness - this.drag * this.velocity) * dt;
    this.offset += this.velocity * dt;
    return this.offset;
  }

  reset() {
    this.offset = 0;
    this.velocity = 0;
  }
}

const initialState = {
  time: 0,
  fade: 1,
  reaction: 1,
  blinkIn: 3.2,
  glanceAt: 1.1,
  glanceX: 0,
  glanceY: 0,
  pointerX: 0,
  pointerY: 0,
  eyeX: 0,
  eyeY: 0,
  headX: 0,
  headY: 0,
  rootX: 0,
  rootY: 0,
};

export class Animator {
  readonly pose = { ...neutral };
  readonly speech = new SpeechDriver();
  expression: Expression = "normal";
  motion: Motion | null = null;
  progress = 0;
  autoBlink = true;
  autoBreath = true;
  idle = true;
  overrides: Partial<Controls> = {};

  private readonly state = { ...initialState };
  private readonly from = { ...neutral };
  private readonly front = new Spring(19, 0.56);
  private readonly tipR = new Spring(10, 0.72);
  private readonly tipL = new Spring(11.5, 0.68);
  private readonly wispR = new Spring(24, 0.65);
  private readonly wispL = new Spring(18, 0.61);
  private readonly tipCenter = new Spring(13, 0.58);
  private readonly side = new Spring(12, 0.48);
  private readonly back = new Spring(7.5, 0.6);
  private readonly ahoge = new Spring(27, 0.34);
  private windValue = 0;
  private strengthValue = 1;

  get wind() {
    return this.windValue;
  }

  set wind(value: number) {
    this.windValue = clamp(value);
  }

  get strength() {
    return this.strengthValue;
  }

  set strength(value: number) {
    this.strengthValue = clamp(value, 0, 2, 1);
  }

  express(key: Expression) {
    if (key === this.expression) return;
    // Interrupt only the expression layer, never baking a blink or a slider into it.
    this.blendFace(this.from);
    this.expression = key;
    this.state.fade = 0;
  }

  play(key: Motion) {
    this.motion = key;
    this.progress = 0;
  }

  look(x: number, y: number) {
    this.state.pointerX = clamp(x);
    this.state.pointerY = clamp(y);
  }

  react() {
    this.state.reaction = 0;
  }

  reset() {
    this.expression = "normal";
    this.motion = null;
    this.progress = 0;
    this.autoBlink = this.autoBreath = this.idle = true;
    this.wind = 0;
    this.strength = 1;
    for (const key of channels) delete this.overrides[key];
    Object.assign(this.pose, neutral);
    Object.assign(this.from, neutral);
    Object.assign(this.state, initialState);
    this.speech.reset();
    this.front.reset();
    this.tipR.reset();
    this.tipL.reset();
    this.wispR.reset();
    this.wispL.reset();
    this.tipCenter.reset();
    this.side.reset();
    this.back.reset();
    this.ahoge.reset();
  }

  update(dt: number) {
    if (!Number.isFinite(dt) || dt < 0) return;
    // Bound catch-up after a suspended tab. Keep even the fastest spring at <= 1/120 s.
    const elapsed = Math.min(dt, 5);
    const steps = Math.max(1, Math.ceil(elapsed * 120));
    const step = elapsed / steps;
    for (let i = 0; i < steps; i++) this.step(step);
  }

  private step(dt: number) {
    const s = this.state;
    s.time += dt;
    s.fade = Math.min(1, s.fade + dt / (this.expression === "sleep" ? 0.65 : 0.34));
    this.blendFace(this.pose);
    this.track(dt);
    const gust = this.animateMotion(dt);
    this.animateFace(dt);
    const boundary = this.speech.apply(
      dt,
      this.pose,
      this.expression,
      this.autoBreath,
      !s.pointerX && !s.pointerY,
    );
    if (boundary && this.autoBlink && s.blinkIn > 0.12 && s.blinkIn < 2) s.blinkIn = 0.08;
    if (this.overrides.ParamMouthOpenY !== undefined) this.pose.jawDrop = 0;
    if (this.overrides.ParamMouthForm !== undefined) this.pose.lipWidth = 0;

    // Hair must follow the actual (possibly slider-driven) head and body.
    for (let i = 0; i < drivers.length; i++) {
      const key = drivers[i];
      this.pose[key] = this.resolve(key, this.pose[key]);
    }
    this.animateHair(dt, gust);
    this.light(dt);
  }

  private resolve(key: Param, value: number) {
    const { min, max, initial } = parameters[key];
    return clamp(this.overrides[key] ?? value, min, max, initial);
  }

  private blendFace(out: Pose) {
    const face = faces[this.expression];
    const mix = ease(this.state.fade);
    for (let i = 0; i < drivers.length; i++) {
      const key = drivers[i];
      const target = face[key] ?? neutral[key];
      out[key] = mix === 1 ? target : this.from[key] + (target - this.from[key]) * mix;
    }
  }

  private track(dt: number) {
    const s = this.state;
    const p = this.pose;
    if (this.idle) {
      const sway = Math.sin(s.time * 1.08);
      p.ParamBaseX += 0.35 * sway;
      p.ParamBodyAngleZ += 0.64 * sway;
      p.ParamAngleZ -= 0.88 * sway + 0.38 * Math.sin(s.time * 1.73);
      p.ParamAngleY += 0.7 * Math.sin(s.time * 1.47);
      if (s.time >= s.glanceAt) {
        s.glanceX = 0.09 * Math.sin(s.time * 7.75);
        s.glanceY = 0.055 * Math.sin(s.time * 4.1);
        s.glanceAt = s.time + 1.6 + 0.65 * Math.sin(s.time * 2.37);
      }
    }
    const free = this.idle && !s.pointerX && !s.pointerY;
    const eyes = 1 - Math.exp(-25 * dt);
    const head = 1 - Math.exp(-6.5 * dt);
    s.eyeX += ((free ? s.glanceX : s.pointerX) - s.eyeX) * eyes;
    s.eyeY += ((free ? s.glanceY : s.pointerY) - s.eyeY) * eyes;
    s.headX += (s.pointerX - s.headX) * head;
    s.headY += (s.pointerY - s.headY) * head;
    p.ParamEyeBallX += 0.88 * s.eyeX;
    p.ParamEyeBallY += 0.82 * s.eyeY;
    p.ParamAngleX += 22 * s.headX;
    p.ParamAngleY += 17 * s.headY;
    p.ParamAngleZ -= 2.6 * s.headX;
    p.ParamBodyAngleX += 4.2 * s.headX;
    p.ParamBodyAngleY += 2.4 * s.headY;
  }

  private animateFace(dt: number) {
    const s = this.state;
    const p = this.pose;
    if (this.autoBreath) p.ParamBreath = 0.5 - 0.5 * Math.cos(s.time * 1.57);
    if (s.reaction < 1) {
      s.reaction = Math.min(1, s.reaction + dt / 0.55);
      const pop = pulse(s.reaction, 0, 0.22, 1);
      p.ParamBaseY = Math.min(7, p.ParamBaseY + 1.5 * pop - 0.4 * pulse(s.reaction, 0.5, 0.78, 1));
      p.ParamAngleY += 5 * pop;
      p.ParamBrowLY += 0.5 * pop;
      p.ParamBrowRY += 0.5 * pop;
      p.ParamEyeLOpen *= 1 + 0.2 * pop;
      p.ParamEyeROpen *= 1 + 0.2 * pop;
      p.ParamMouthOpenY += 0.32 * pop;
    }
    if (!this.autoBlink || this.expression === "sleep" || this.expression === "wink") {
      s.blinkIn = initialState.blinkIn;
      return;
    }
    s.blinkIn -= dt;
    if (s.blinkIn <= 0) {
      const open = 1 - pulse(-s.blinkIn, 0, 0.075, 0.21);
      p.ParamEyeLOpen *= open;
      p.ParamEyeROpen *= open;
      if (s.blinkIn <= -0.21) s.blinkIn += 3.9 + Math.sin(s.time * 1.79);
    }
  }

  private animateMotion(dt: number) {
    if (!this.motion) return 0;
    this.progress += dt / durations[this.motion];
    if (this.progress >= 1 - 1e-10) {
      this.motion = null;
      this.progress = 1;
      return 0;
    }
    const p = this.pose;
    const t = this.progress;
    switch (this.motion) {
      case "nod": {
        const nod = pulse(t, 0, 0.28, 0.56) + 0.52 * pulse(t, 0.53, 0.74, 1);
        p.ParamAngleY -= 16 * nod;
        p.ParamBodyAngleY -= 3 * nod;
        p.ParamEyeLOpen *= 1 - 0.16 * nod;
        p.ParamEyeROpen *= 1 - 0.16 * nod;
        break;
      }
      case "tilt": {
        const lean = ease(t / 0.34) * ease((1 - t) / 0.38);
        p.ParamAngleZ += 17 * lean;
        p.ParamAngleX += 4 * lean;
        p.ParamBodyAngleZ -= 2.8 * lean;
        p.ParamBrowRY += 0.45 * lean;
        break;
      }
      case "talk": {
        const speaking = ease(t / 0.09) * ease((1 - t) / 0.14);
        const syllable = 0.45 + 0.31 * Math.sin(t * 62) + 0.18 * Math.sin(t * 39);
        p.ParamMouthOpenY += (1 - p.ParamMouthOpenY) * speaking * Math.max(0, syllable);
        p.ParamMouthForm += 0.38 * speaking;
        p.ParamAngleY += 2.5 * Math.sin(t * 19) * speaking;
        p.ParamAngleX += 3.2 * Math.sin(t * 8) * speaking;
        break;
      }
      case "breeze": {
        const gust = ease(t / 0.24) * ease((1 - t) / 0.36) * (0.82 + 0.18 * Math.sin(t * 17));
        p.ParamAngleZ -= 4 * gust;
        p.ParamBodyAngleZ -= 1.5 * gust;
        p.ParamEyeLOpen *= 1 - 0.2 * gust;
        p.ParamEyeROpen *= 1 - 0.2 * gust;
        return gust;
      }
      case "jump": {
        const height = pulse(t, 0.17, 0.5, 0.79);
        const crouch = pulse(t, 0, 0.12, 0.2) + 0.7 * pulse(t, 0.76, 0.85, 1);
        p.ParamBaseY += 7 * height - 1.6 * crouch;
        p.ParamBodyAngleY += 2.2 * height - 4.2 * crouch;
        p.ParamAngleY += 6 * height - 5 * crouch;
        break;
      }
    }
    return 0;
  }

  private light(dt: number) {
    const p = this.pose;
    // Follow the resolved springs in their local frame, never the camera or
    // the neck. Manual posing while paused must also reposition the shadows.
    const follow = this.strength === 0 ? 1 : 1 - Math.exp(-dt * 32);
    const front = this.overrides.ParamHairFront === undefined ? follow : 1;
    const side = this.overrides.ParamHairSide === undefined ? follow : 1;
    p.castFront += (p.ParamHairFront - p.castFront) * front;
    p.castSide += (p.ParamHairSide - p.castSide) * side;
    p.castLagR += (p.fringeLagR - p.castLagR) * front;
    p.castLagL += (p.fringeLagL - p.castLagL) * front;
    p.castLagWispR += (p.fringeLagWispR - p.castLagWispR) * front;
    p.castLagWispL += (p.fringeLagWispL - p.castLagWispL) * front;
    p.castLagCenter += (p.fringeLagCenter - p.castLagCenter) * front;
    // Both eyes reflect the same light. Idle off gives a stable rest frame.
    const t = this.idle ? this.state.time : 0;
    p.glintX = 0.65 * Math.sin(t * 2.7) - 0.8 * p.ParamEyeBallX;
    p.glintY = 0.48 * Math.sin(t * 3.4) + 0.6 * p.ParamEyeBallY;
  }

  private animateHair(dt: number, gust: number) {
    const s = this.state;
    const p = this.pose;
    const roll = p.ParamAngleZ / 30 + p.ParamBodyAngleZ / 20;
    const x = 0.023 * p.ParamAngleX + 0.035 * p.ParamBodyAngleX + 0.09 * p.ParamBaseX + 0.8 * roll;
    const y = 0.018 * p.ParamAngleY + 0.034 * p.ParamBodyAngleY + 0.1 * p.ParamBaseY;
    const dx = x - s.rootX;
    const dy = y - s.rootY;
    s.rootX = x;
    s.rootY = y;
    const air =
      (this.wind + gust) * (0.87 + 0.09 * Math.sin(s.time * 3) + 0.05 * Math.sin(s.time * 7.2));
    const front = this.front.step(dt, 0.48 * dx + 0.41 * dy, 0.42 * air - 0.09 * roll);
    // The second stage follows the moving midshaft, not another copy of the
    // head impulse. Short flyaways catch alternating gusts before the heavy tip.
    const flutter = 0.085 * air * Math.sin(s.time * 11);
    const right = this.tipR.step(dt, 0, front + 0.35 * flutter);
    const left = this.tipL.step(dt, 0, front - 0.35 * flutter);
    const fineR = this.wispR.step(dt, 0, front + flutter);
    const fineL = this.wispL.step(dt, 0, front - flutter);
    const center = this.tipCenter.step(dt, 0, front * 0.86);
    const side = this.side.step(dt, 0.8 * dx - 0.4 * dy, 0.7 * air - 0.2 * roll);
    const back = this.back.step(dt, 0.68 * dx + 0.22 * dy, 0.82 * air - 0.16 * roll);
    const tuft = air * (0.68 + 0.16 * Math.sin(s.time * 12.5));
    const ahoge = this.ahoge.step(dt, 0.62 * dx - 0.92 * dy, tuft - 0.11 * roll);
    p.ParamHairFront = this.resolve("ParamHairFront", front * this.strength);
    if (this.overrides.ParamHairFront === undefined) {
      // Soft stops keep phase differences visible even at maximum wind.
      const gain = this.strength;
      p.fringeLagR = Math.tanh(right * gain) - p.ParamHairFront;
      p.fringeLagL = Math.tanh(left * gain) - p.ParamHairFront;
      p.fringeLagWispR = Math.tanh(fineR * gain) - p.ParamHairFront;
      p.fringeLagWispL = Math.tanh(fineL * gain) - p.ParamHairFront;
      p.fringeLagCenter = Math.tanh(center * gain) - p.ParamHairFront;
    } else Object.assign(p, stillTips);
    p.ParamHairSide = this.resolve("ParamHairSide", side * this.strength);
    p.ParamHairBack = this.resolve("ParamHairBack", back * this.strength);
    p.ParamHairAhoge = this.resolve("ParamHairAhoge", ahoge * this.strength);
  }
}
