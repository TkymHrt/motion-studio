import { readFile } from "node:fs/promises";
import sharp from "sharp";
import { publish, svg, type Box, type Piece } from "./artwork.ts";

// The drawing uses the front crop of ref_roomwear.jpg, not the model canvas.
// Crop only the rasterisation work; every group shares the same subpixel origin.
const drawing = await readFile("art/source/roomwear.svg", "utf8");
const scale = 2.1;
const dx = 720 - 292 * scale;
const dy = 24;
const layers: Record<string, Piece> = {};
async function paint(id: string, [x, y, w, h]: Box, blend?: Piece["blend"]) {
  const left = Math.floor(dx + x * scale);
  const top = Math.floor(dy + y * scale);
  const width = Math.ceil(dx + (x + w) * scale) - left;
  const height = Math.ceil(dy + (y + h) * scale) - top;
  const group = `<defs>${drawing}</defs>
    <use xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="#${id}" transform="translate(${dx} ${dy}) scale(${scale})"/>`;
  const raster = sharp(svg([left, top, width, height], group, 2)).resize(width, height, {
    kernel: "mitchell",
  });
  if (blend === "atop") raster.blur(0.85);
  layers[id] = { input: await raster.png().toBuffer(), left, top, blend };
}

await paint("back", [6, 93, 562, 786]);
await paint("legR", [180, 730, 108, 525]);
await paint("legL", [296, 730, 108, 525]);
await paint("neck", [165, 200, 242, 226]);
await paint("handR", [113, 693, 53, 75]);
await paint("handL", [418, 692, 53, 75]);
await paint("shirt", [105, 316, 374, 490]);
await paint("castSideR", [201, 180, 67, 235], "atop");
await paint("castSideL", [318, 180, 67, 235], "atop");
await paint("sideR", [201, 180, 67, 230]);
await paint("sideL", [318, 180, 67, 230]);
await paint("earR", [219, 206, 32, 54]);
await paint("earL", [333, 206, 32, 54]);
await paint("face", [218, 105, 148, 190]);
await paint("blush", [230, 218, 124, 40]);
await paint("nose", [286, 229, 12, 16]);
await paint("innerMouth", [278, 251, 28, 28]);
await paint("mouth", [281, 256, 22, 12]);
for (const side of ["R", "L"]) {
  const eye: Box = [side === "R" ? 225 : 304, 184, 55, 48];
  for (const id of ["white", "iris", "glint", "lash", "lower", "closed"])
    await paint(id + side, eye);
}
await paint("castR", [182, 120, 75, 136], "atop");
await paint("castL", [326, 120, 79, 136], "atop");
await paint("castWispR", [231, 110, 39, 98], "atop");
await paint("castWispL", [311, 110, 39, 98], "atop");
await paint("castCenter", [250, 110, 78, 120], "atop");
await paint("fringeCap", [196, 62, 192, 120]);
await paint("fringeR", [150, 94, 107, 160]);
await paint("fringeL", [326, 94, 108, 160]);
await paint("fringeWispR", [234, 102, 39, 104]);
await paint("fringeWispL", [305, 102, 40, 105]);
await paint("fringeCenter", [252, 85, 76, 148]);
await paint("ahoge", [263, 12, 72, 76]);
await paint("browR", [221, 170, 55, 17]);
await paint("browL", [308, 170, 55, 17]);

await publish(
  "roomwear",
  1440,
  2760,
  layers,
  {
    irisR: "whiteR",
    glintR: "whiteR",
    irisL: "whiteL",
    glintL: "whiteL",
  },
  ["blush", "innerMouth", "closedR", "closedL"],
);
