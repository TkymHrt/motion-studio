import { existsSync } from "node:fs";
import sharp, { type OverlayOptions } from "sharp";
import { describe, expect, it } from "vite-plus/test";
import { Animator } from "../engine/motion.ts";
import { roomwear, roomwearRig } from "./model.ts";

const point = () => ({ x: 0, y: 0, sampleX: 0, sampleY: 0 });

describe("roomwear rig", () => {
  const hasArtwork = existsSync("art/roomwear") || existsSync("art/source/roomwear.svg");
  it.runIf(hasArtwork)(
    "reassembles the registered art at rest, including both pupil masks",
    async () => {
      const model = roomwear();
      expect.assert(model, "Generate the atlas with vp run art");
      model.evaluate(new Animator().pose);
      const { data, info } = await sharp("src/roomwear/atlas.png")
        .raw()
        .toBuffer({ resolveWithObject: true });
      const stack: OverlayOptions[] = [];
      for (const layer of model.layers) {
        const { width, height, x, y, u, v } = layer.region;
        const full = sharp(`art/roomwear/${layer.id}.png`);
        expect(await full.metadata()).toMatchObject({
          width: model.width,
          height: model.height,
          hasAlpha: true,
        });
        if (!layer.opacity) continue;
        const p = point();
        const { x: left, y: top, width: w, height: h } = layer.mask ?? layer.region;
        for (const [a, b] of [
          [left, top],
          [left + w, top + h],
          [left + w / 2, top + h / 2],
        ]) {
          layer.deform(a, b, p);
          expect(p.x).toBeCloseTo(a);
          expect(p.y).toBeCloseTo(b);
          if (layer.mask) {
            expect(p.sampleX).toBeCloseTo(a);
            expect(p.sampleY).toBeCloseTo(b);
          }
        }
        const input = await sharp(data, { raw: info })
          .extract({ left: u, top: v, width, height })
          .png()
          .toBuffer();
        const item = { input, left: x, top: y, blend: layer.blend };
        if (layer.mask) {
          const mask = layer.mask;
          const alpha = await sharp(data, { raw: info })
            .extract({ left: mask.u, top: mask.v, width: mask.width, height: mask.height })
            .png()
            .toBuffer();
          const clipped = await sharp({
            create: { width: model.width, height: model.height, channels: 4, background: "#0000" },
          })
            .composite([item, { input: alpha, left: mask.x, top: mask.y, blend: "dest-in" }])
            .png()
            .toBuffer();
          stack.push({ input: clipped });
        } else stack.push(item);
      }
      const expected = await sharp("art/roomwear/base.png").raw().toBuffer();
      const result = await sharp({
        create: { width: model.width, height: model.height, channels: 4, background: "#0000" },
      })
        .composite(stack)
        .raw()
        .toBuffer();
      // Compare visible colour, not undefined RGB behind transparent pixels.
      let peak = 0;
      for (let i = 0; i < expected.length; i += 4) {
        const a = expected[i + 3],
          b = result[i + 3];
        peak = Math.max(peak, Math.abs(a - b));
        for (let c = i; c < i + 3; c++)
          peak = Math.max(peak, Math.abs(expected[c] * a - result[c] * b) / 255);
      }
      expect(peak).toBeLessThanOrEqual(4);
    },
  );

  it("pins the fringe roots and keeps the iris round at extreme yaw and pitch", () => {
    const model = roomwearRig();
    const a = new Animator();
    const at = (id: string, x: number, y: number) => {
      const p = point();
      model.layers.find((layer) => layer.id === id)!.deform(x, y, p);
      return p;
    };
    for (const x of [-30, 30]) {
      for (const y of [-30, 0, 30]) {
        a.overrides = { ParamAngleX: x, ParamAngleY: y, ParamAngleZ: -x };
        a.strength = 2;
        a.wind = x / 30;
        a.update(0.24);
        model.evaluate(a.pose);
        const iris = x > 0 ? "irisL" : "irisR";
        const start = x > 0 ? 778 : 622;
        const l = at(iris, start, 460),
          r = at(iris, start + 40, 460);
        expect(Math.hypot(r.x - l.x, r.y - l.y)).toBeCloseTo(r.sampleX - l.sampleX);
        for (const [id, root] of [
          ["fringeR", 586],
          ["fringeWispR", 633],
          ["fringeCenter", 720],
          ["fringeWispL", 800],
          ["fringeL", 854],
        ] as const) {
          expect(at(id, root, 270)).toEqual(at("fringeCap", root, 270));
        }
      }
    }
  });

  it("reveals only the near ear and projects the nose beyond the chin through the turned keys", () => {
    const model = roomwearRig();
    const a = new Animator();
    function offset(id: string, x: number, y: number) {
      const p = point();
      model.layers.find((layer) => layer.id === id)!.deform(x, y, p);
      return p.x - 720;
    }
    for (const direction of [-1, 1]) {
      for (const pitch of [-30, 0, 30]) {
        a.pose.ParamAngleX = direction * 30;
        a.pose.ParamAngleY = pitch;
        model.evaluate(a.pose);
        const chin = offset("face", 720, 633);
        const nose = offset("nose", 720, 526);
        expect(direction * (nose - chin)).toBeGreaterThan(8);
        for (const sign of [-1, 1]) {
          const x = 720 + sign * 137;
          const ear = offset(sign > 0 ? "earL" : "earR", x, 512);
          const cheek = offset("face", x, 512);
          expect(direction * (cheek - ear)).toBeGreaterThan(15);
        }
      }
    }
  });

  it("moves reflections inside the same closing eyelid without moving the pupil", () => {
    const model = roomwearRig();
    const a = new Animator();
    a.autoBlink = a.autoBreath = false;
    a.overrides = { ParamAngleX: 30, ParamAngleY: 30, ParamEyeLOpen: 0.2 };
    const glint = model.layers.find((l) => l.id === "glintL")!;
    const iris = model.layers.find((l) => l.id === "irisL")!;
    const reflection = point(),
      pupil = point();
    function sample() {
      model.evaluate(a.pose);
      glint.deform(801, 466, reflection);
      iris.deform(801, 466, pupil);
      expect(reflection.x).toBeCloseTo(pupil.x);
      expect(reflection.y).toBeCloseTo(pupil.y);
      return reflection.sampleX - pupil.sampleX;
    }
    const start = sample();
    a.update(0.45);
    expect(Math.abs(sample() - start)).toBeGreaterThan(0.2);
    a.overrides.ParamEyeLOpen = 0;
    a.update(0);
    model.evaluate(a.pose);
    expect(glint.opacity).toBe(0);
  });

  it("drops the chin without sliding the ear or folding the open mouth at diagonal turns", () => {
    const model = roomwearRig();
    const a = new Animator();
    a.autoBlink = a.autoBreath = a.idle = false;
    a.speech.strength = 0;
    const at = (id: string, x: number, y: number) => {
      const p = point();
      model.layers.find((layer) => layer.id === id)!.deform(x, y, p);
      return p;
    };
    for (const x of [-30, 30])
      for (const y of [-30, 30]) {
        a.overrides = { ParamAngleX: x, ParamAngleY: y };
        a.speech.input = null;
        a.update(0.5);
        model.evaluate(a.pose);
        const ear = at("earR", 585, 514);
        const chin = at("face", 720, 633);
        let rounded = 0;
        for (const spread of [-1, 1]) {
          a.speech.input = { level: 1, open: 1, spread };
          a.update(0.45);
          model.evaluate(a.pose);
          expect(at("earR", 585, 514)).toEqual(ear);
          expect(at("face", 720, 633).y - chin.y).toBeGreaterThan(8);
          const top = at("innerMouth", 720, 561);
          const bottom = at("innerMouth", 720, 601);
          expect(top.y).toBeGreaterThan(at("nose", 720, 532).y);
          expect(bottom.y).toBeGreaterThan(top.y);
          expect(bottom.y).toBeLessThan(at("face", 720, 633).y);
          const width = at("innerMouth", 742, 572).x - at("innerMouth", 698, 572).x;
          if (spread < 0) rounded = width;
          else expect(width).toBeGreaterThan(rounded * 1.3);
          expect(at("whiteL", 792, 468)).toEqual(at("irisL", 792, 468));
        }
      }
  });

  it("keeps the jaw over the neck, eye masks registered and the soles planted at compound extremes", () => {
    const model = roomwearRig(),
      a = new Animator();
    function at(id: string, x: number, y: number) {
      const p = point();
      model.layers.find((layer) => layer.id === id)!.deform(x, y, p);
      return p;
    }
    for (const x of [-30, 30])
      for (const y of [-30, 30])
        for (const z of [-30, 30]) {
          Object.assign(a.pose, {
            ParamAngleX: x,
            ParamAngleY: y,
            ParamAngleZ: z,
            ParamBodyAngleZ: z / 3,
            ParamBodyAngleX: -x / 3,
            ParamEyeLOpen: 0.17,
            ParamEyeBallY: 1,
          });
          model.evaluate(a.pose);
          const jaw = at("face", 720, 581),
            neck = at("neck", 720, 552);
          expect(Math.hypot(jaw.x - neck.x, jaw.y - neck.y)).toBeLessThan(85);
          expect(at("legR", 610, 2650)).toMatchObject({ x: 610, y: 2650 });
          expect(at("whiteL", 790, 460)).toEqual(at("irisL", 790, 460));
          const top = at("irisL", 790, 445),
            bottom = at("irisL", 790, 470);
          expect(bottom.sampleY - top.sampleY).toBeCloseTo(
            Math.hypot(bottom.x - top.x, bottom.y - top.y),
          );
          expect(bottom.sampleY - top.sampleY).toBeCloseTo(25 * 0.17);
        }
  });
});
