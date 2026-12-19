import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import type { Region } from "../src/engine/model.ts";

export type Box = [x: number, y: number, width: number, height: number];
export type Piece = { input: Buffer; left: number; top: number; blend?: "atop" };

export function svg([x, y, w, h]: Box, content: string, scale = 1) {
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none">${content}</svg>`,
  );
}

/** Keep full-size PNGs for authoring, but pack only tight, padded rectangles for the browser. */
export async function publish(
  name: string,
  width: number,
  height: number,
  layers: Record<string, Piece>,
  masks: Record<string, string>,
  optional: string[],
) {
  const folder = `art/${name}`;
  const runtime = `src/${name}`;
  await mkdir(folder, { recursive: true });
  await mkdir(runtime, { recursive: true });
  const canvas = (w = width, h = height) =>
    sharp({ create: { width: w, height: h, channels: 4, background: "#0000" } });
  const regions: Record<string, Region> = {};
  const trimmed: Record<string, Buffer> = {};
  const crops: Piece[] = [];
  const rest: Piece[] = [];
  for (const [key, piece] of Object.entries(layers)) {
    const { input, left, top } = piece;
    await canvas().composite([{ input, left, top }]).png().toFile(`${folder}/${key}.png`);
    const { data, info } = await sharp(piece.input)
      // The default median filter erodes isolated antialiased tips and lashes.
      .trim({ threshold: 0, lineArt: true, background: "#0000" })
      .extend({ top: 6, bottom: 6, left: 6, right: 6, background: "#0000" })
      .png()
      .toBuffer({ resolveWithObject: true });
    regions[key] = {
      x: piece.left - (info.trimOffsetLeft ?? 0) - 6,
      y: piece.top - (info.trimOffsetTop ?? 0) - 6,
      width: info.width,
      height: info.height,
      u: 0,
      v: 0,
    };
    trimmed[key] = data;
    if (optional.includes(key)) continue;
    const mask = layers[masks[key]];
    if (mask) {
      const input = await canvas()
        .composite([piece, { ...mask, blend: "dest-in" }])
        .png()
        .toBuffer();
      rest.push({ input, left: 0, top: 0 });
    } else rest.push(piece);
  }
  await canvas().composite(rest).png().toFile(`${folder}/base.png`);
  const limit = 3072,
    gutter = 16;
  let u = gutter,
    v = gutter,
    row = 0,
    used = 0;
  for (const [key, r] of Object.entries(regions).sort((a, b) => b[1].height - a[1].height)) {
    if (u + r.width + gutter > limit) {
      v += row + gutter;
      row = 0;
      u = gutter;
    }
    r.u = u;
    r.v = v;
    crops.push({ input: trimmed[key], left: u, top: v });
    u += r.width + gutter;
    used = Math.max(used, u);
    row = Math.max(row, r.height);
  }
  await canvas(used, v + row + gutter)
    .composite(crops)
    .png()
    .toFile(`${runtime}/atlas.png`);
  await writeFile(
    `${runtime}/atlas.json`,
    JSON.stringify({ width, height, regions }, null, 2) + "\n",
  );
}
