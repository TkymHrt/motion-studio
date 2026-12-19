import type { Pose } from "./motion.ts";

// Coordinates are in the original, untrimmed PNG canvas. u/v locate the
// corresponding crop in the packed runtime texture, also in pixels.
export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
  u: number;
  v: number;
}

export interface Vertex {
  x: number;
  y: number;
  sampleX: number;
  sampleY: number;
}

export interface Layer {
  id: string;
  label: string;
  group: string;
  region: Region;
  mask?: Region;
  /** Hide dependent lighting with its caster. Atop leaves the silhouette alpha untouched. */
  parent?: string;
  blend?: "atop";
  columns: number;
  rows: number;
  opacity: number;
  deform: (x: number, y: number, out: Vertex) => void;
}

export interface Model {
  width: number;
  height: number;
  face: { x: number; y: number; width: number };
  texture: string;
  /** Back to front. A masked layer shares its mask's grid, not its sample coordinates. */
  layers: Layer[];
  evaluate: (pose: Pose) => void;
}

export interface View {
  /** Camera center in art coordinates, scale in framebuffer pixels per art pixel. */
  x: number;
  y: number;
  scale: number;
}
