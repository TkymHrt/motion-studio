// Offsets in the 1440 × 2760 drawing, before neck rotation. Author one
// three-quarter view; reflect across X rather than tweening two silhouettes.
// Columns: right-down, right, right-up. Positive Y in the drawing is down.
const lateral = {
  templeX: [15, 17, 16],
  cheekX: [20, 23, 22],
  jawX: [29, 37, 39],
  chinX: [44, 53, 50],
  cheekTilt: [7, 0, -9],
  noseX: [57, 67, 61],
  mouthX: [46, 55, 52],
  eyesX: [36, 41, 39],
  eyeTilt: [4, 0, -5],
} as const;

// Symmetric displacements: down, up, then turned down, level and up.
// Widths are changes in half breadth at the cheek and angle of the jaw.
const symmetric = {
  templeY: [24, -22, 22, -2, -20],
  cheekY: [20, -14, 16, -2, -15],
  chinY: [17, -29, 12, -3, -28],
  cheekWidth: [-3, 4, -5, -2, 2],
  jawWidth: [-8, 7, -10, -5, 4],
  noseY: [34, -48, 28, -2, -45],
  mouthY: [29, -41, 24, -2, -39],
  eyesY: [35, -40, 30, -1, -37],
  eyeInset: [2, 1, 12, 12, 11],
} as const;

const turns = Object.keys(lateral) as (keyof typeof lateral)[];
const elevations = Object.keys(symmetric) as (keyof typeof symmetric)[];

export function keyforms() {
  const form = {} as Record<keyof typeof lateral | keyof typeof symmetric, number>;
  return {
    form,
    evaluate(x: number, y: number) {
      // Quadratic interpolation through -1, 0, +1 on both axes. The central
      // derivative is shared, so crossing either axis doesn't snap the jaw.
      const down = y * (y - 1) * 0.5;
      const up = y * (y + 1) * 0.5;
      const level = 1 - y * y;
      for (const key of turns) {
        const k = lateral[key];
        form[key] = x * (down * k[0] + level * k[1] + up * k[2]);
      }
      for (const key of elevations) {
        const k = symmetric[key];
        const front = down * k[0] + up * k[1];
        const turned = down * k[2] + level * k[3] + up * k[4];
        form[key] = front + x * x * (turned - front);
      }
    },
  };
}
