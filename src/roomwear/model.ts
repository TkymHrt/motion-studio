import type { Layer, Model, Region, Vertex } from "../engine/model.ts";
import type { Pose } from "../engine/motion.ts";
import { keyforms } from "./keyforms.ts";

type Atlas = Pick<Model, "width" | "height"> & { regions: Record<string, Region> };
type RigLayer = Omit<Layer, "region" | "mask"> & { clip?: string };
const cx = 720,
  pivot = 554;

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

export function roomwear(): Model | undefined {
  // A public checkout has the rig but no private artwork. Use exact glob
  // matches so Vite can build it without either generated file.
  const atlas = import.meta.glob<Atlas>("./atlas.json", { eager: true, import: "default" })[
    "./atlas.json"
  ];
  const texture = import.meta.glob<string>("./atlas.png", {
    eager: true,
    import: "default",
    query: "?url",
  })["./atlas.png"];
  if (!atlas || !texture) return;

  const rig = roomwearRig();
  // Evaluation changes the opacity of these same layer objects.
  const layers = rig.layers.map((layer) =>
    Object.assign(layer, {
      region: atlas.regions[layer.id],
      mask: layer.clip ? atlas.regions[layer.clip] : undefined,
    }),
  );
  return { ...rig, width: atlas.width, height: atlas.height, texture, layers };
}

export function roomwearRig() {
  const layers: RigLayer[] = [];
  function add(
    id: string,
    label: string,
    group: string,
    columns: number,
    rows: number,
    deform: Layer["deform"],
    clip?: string,
  ) {
    const layer: RigLayer = {
      id,
      label,
      group,
      columns,
      rows,
      deform,
      opacity: 1,
      clip,
    };
    layers.push(layer);
    return layer;
  }
  function shadow(
    id: string,
    parent: string,
    name: string,
    columns: number,
    rows: number,
    deform: Layer["deform"],
  ) {
    const layer = add(id, name + "の影", "髪の影", columns, rows, deform);
    layer.parent = parent;
    layer.blend = "atop";
  }
  const keys = keyforms();
  const { form } = keys;
  let pose: Pose,
    yaw = 0,
    pitch = 0,
    yaw2 = 0,
    corner = 0,
    sideShade = 0,
    tuftSin = 0,
    tuftCos = 1,
    sin = 0,
    cos = 1,
    shift = 0,
    lift = 0,
    lean = 0,
    jump = 0,
    turn = 0;
  // Pin the feet. Let the pelvis take the weight before the shoulders move.
  function torso(x: number, y: number, out: Vertex) {
    const hips = smooth((2540 - y) / 1070),
      chest = smooth((1630 - y) / 850);
    const dx = x - cx;
    const breadth = 1 + chest * (0.014 * pose.ParamBreath - 0.033 * turn * turn);
    out.x =
      cx + dx * breadth + shift * hips + lean * chest + turn * chest * (18 - 0.0001 * dx * dx);
    out.y = y - jump - lift * (0.25 * hips + 0.75 * chest) + chest * lean * dx * 0.00093;
  }
  // One shared neck socket. Local depth is the parallax of a feature, not
  // an independent screen translation after the parent has rotated.
  function place(x: number, y: number, out: Vertex) {
    const dx = x - cx;
    const dy = y - pivot;
    out.x = cx + shift + lean + turn * 18 + cos * dx - sin * dy;
    out.y = pivot - jump - lift + sin * dx + cos * dy;
  }
  function head(x: number, y: number, depth: number, out: Vertex, rise = depth * 0.74 + 6) {
    place(x + yaw * depth, y - pitch * rise, out);
  }
  function hair(x: number, y: number, out: Vertex, side: number, flow: number) {
    const lock = side !== 0;
    const free = smooth((y - 450) / (lock ? 390 : 1060));
    const follow = smooth((y - 475) / (lock ? 520 : 760));
    // Keep both sides of the crown on the same plane. Only the lower lengths
    // recede behind the head, otherwise a second silhouette appears on turns.
    const depth = lock ? 18 + 9 * free : 10 - 17 * smooth((y - 480) / 280);
    head(x, y, depth, out);
    const rootX = out.x,
      rootY = out.y;
    torso(x, y, out);
    // Long hair falls back toward gravity; rotating the full sheet would
    // lever the ends a body-width away from the shoulders.
    const radius = (x - cx) / 580;
    const amplitude = lock ? 62 + side * 8 : 116 + 42 * radius * radius;
    out.x += (rootX - out.x) * (1 - follow) + flow * free * amplitude;
    // Preserve the vertical offset between the two roots on a roll. Pulling
    // both tips back onto the shoulder line stretches the lock on the high side.
    const drop = lock ? (1 - cos) * (y - 450) * free : 0;
    const vertical = lock ? 1 - 0.36 * follow : 1 - follow;
    const liftTip = lock
      ? flow * flow * 7 + radius * flow * 24
      : flow * flow * 22 + radius * flow * 21;
    out.y += (rootY + drop - out.y) * vertical - free * liftTip;
  }
  add("back", "後ろ髪", "髪・奥", 22, 32, (x, y, p) => hair(x, y, p, 0, pose.ParamHairBack));
  add("legR", "右脚", "体・衣装", 5, 17, torso);
  add("legL", "左脚", "体・衣装", 5, 17, torso);
  add("neck", "首・肩", "体・衣装", 12, 12, (x, y, p) => {
    torso(x, y, p);
    const joint = smooth((677 - y) / 130);
    p.x += joint * (yaw * 16 + sin * 32);
    p.y -= joint * pitch * 16;
  });
  add("handR", "右手", "体・衣装", 4, 4, torso);
  add("handL", "左手", "体・衣装", 4, 4, torso);
  add("shirt", "ルームシャツ", "体・衣装", 15, 21, torso);
  shadow("castSideR", "sideR", "右の横髪", 6, 15, (x, y, p) => hair(x, y, p, -1, sideShade));
  shadow("castSideL", "sideL", "左の横髪", 6, 15, (x, y, p) => hair(x, y, p, 1, sideShade));
  add("sideR", "右の横髪", "髪・手前", 7, 15, (x, y, p) => hair(x, y, p, -1, pose.ParamHairSide));
  add("sideL", "左の横髪", "髪・手前", 7, 15, (x, y, p) => hair(x, y, p, 1, pose.ParamHairSide));

  function skin(x: number, y: number, p: Vertex, ear = 0) {
    // From the zygoma to the chin, move along a curved jaw instead of
    // shearing the entire head. Keep the point of the chin on the centreline.
    const cheek = smooth((y - 342) / 174);
    const t = Math.max(0, Math.min(1, (y - 516) / 118));
    const u = 1 - t;
    const dx = (x - cx) / 140;
    const centre = form.templeX + cheek * (form.cheekX - form.templeX);
    const jaw = u * u * centre + 2 * u * t * form.jawX + t * t * form.chinX;
    const width = u * form.cheekWidth + t * form.jawWidth;
    const height = form.templeY + cheek * (form.cheekY - form.templeY);
    let px = x + jaw + dx * width;
    let py =
      y +
      height +
      t * (form.chinY - height + pose.ParamMouthOpenY * 4) +
      dx * cheek * form.cheekTilt;
    if (!ear && (pose.jawDrop || pose.cheekLift)) {
      // Rotate down and slightly back from the hinge. Both the painted cheek
      // and its blush ride this surface; the ear and upper face stay pinned.
      const drop = (pose.jawDrop ?? 0) * t * (1 - 0.35 * dx * dx);
      const lift = (pose.cheekLift ?? 0) * cheek * u * dx * dx;
      px += 2.5 * dx * lift - drop * (3.2 * yaw + 2.4 * dx);
      py += drop * (8.5 - 1.3 * pitch) - 5.2 * lift;
    }
    if (ear) {
      // Translate the far ear under opaque skin. Open only the outer rim of
      // the near ear, keeping its lobe attached to the moving jaw.
      const far = Math.max(0, ear * yaw);
      const near = Math.max(0, -ear * yaw);
      const rim = smooth((ear * (x - cx) - 97) / 45);
      px += ear * (near * (3 + rim * 19) - 40 * far);
      py += near * (3 + pitch * 9) * rim;
    }
    place(px, py, p);
  }
  add("earR", "右耳", "顔", 6, 8, (x, y, p) => skin(x, y, p, -1));
  add("earL", "左耳", "顔", 6, 8, (x, y, p) => skin(x, y, p, 1));
  add("face", "輪郭", "顔", 16, 22, skin);
  const blush = add("blush", "頬染め", "顔", 12, 5, skin);
  add("nose", "鼻", "顔", 3, 12, (x, y, p) => {
    // Project the bridge, tip and underside separately. The small vertical
    // ink mark in the front drawing turns into a short angled hook.
    const ridge = smooth((y - 515) / 11);
    const underside = smooth((y - 525) / 7);
    const tip = yaw * (4 * ridge - 5.5 * underside);
    place(
      x + form.noseX + tip + (x - cx) * 0.4 * yaw2,
      y + form.noseY - pitch * underside * 1.8,
      p,
    );
  });
  function lips(x: number, y: number, p: Vertex, inner: boolean) {
    const axis = 572.1;
    const u = (x - cx) / (inner ? 22 : 16);
    const smile = pose.ParamMouthForm,
      open = pose.ParamMouthOpenY;
    const spread = pose.lipWidth ?? 0;
    const drop = pose.jawDrop ?? 0;
    const width = inner
      ? Math.max(0.42, 0.76 + smile * 0.49 + spread)
      : 1 + 0.65 * Math.max(0, smile) + spread * 0.55;
    const curve = smile * (u * u * (inner ? 7 : 11) - 3);
    // Keep the upper teeth near the maxilla; let the tongue follow the jaw.
    const dy = (y - axis) * (inner ? open : 1) - curve - open * 5 + 4.5 * drop;
    const projected = (x - cx) * (1 - 0.08 * yaw2) * width;
    const protrusion = yaw * (Math.max(0, -spread) * 9 - drop * 1.6);
    place(
      cx + projected + form.mouthX + protrusion,
      axis + dy + form.mouthY - corner * projected * 0.045,
      p,
    );
  }
  const inside = add("innerMouth", "口内", "顔", 10, 4, (x, y, p) => lips(x, y, p, true));
  const mouth = add("mouth", "唇", "顔", 10, 3, (x, y, p) => lips(x, y, p, false));

  const eyes = (["R", "L"] as const).map((side) => {
    const sign = side === "L" ? 1 : -1,
      center = cx + sign * 85,
      pupil = cx + sign * 77.7,
      name = sign > 0 ? "左" : "右";
    const aperture = `ParamEye${side}Open` as const;
    const browY = `ParamBrow${side}Y` as const,
      browAngle = `ParamBrow${side}Angle` as const;
    // The lids, brow and mask ride one socket. Foreshorten the far socket
    // mostly by moving its centre inward, not by squeezing the pupil.
    let width = 1,
      socket = center,
      height = 0;
    function feature(x: number, y: number, p: Vertex) {
      place(socket + (x - center) * width, y + height, p);
    }
    // A relaxed blink curves down. Raise the centre, not the ends, for a smiling wink.
    let smile = 0;
    function lid(x: number, y: number, p: Vertex, part: "eye" | "top" | "bottom" | "closed") {
      const open = pose[aperture];
      const outer = (sign * (x - center)) / 42;
      const u = Math.min(1.25, outer * outer);
      const arch = smile * (22 * u - 23);
      const shut = 482 - 7.5 * u + arch;
      const top = 439.5 + 13 * u + 4 * outer;
      if (part === "closed") return feature(x, y + arch + (top - shut) * open, p);
      let edge = y;
      // Retract the outer wing as the upper lid meets the lower one.
      if (part === "top") edge = Math.max(top, y - 4);
      if (part === "bottom") edge = 495 - 10 * u;
      const slant = Math.min(0, pose[browAngle]) * outer * 5 * open;
      const v = y + (shut - edge) * (1 - open) + slant;
      if (part === "eye") {
        const wide = Math.max(0, open - 1) * 0.6;
        p.sampleX = pupil + (x - pupil) * width * (1 + wide) - 13 * pose.ParamEyeBallX;
        p.sampleY = v + (v - 465) * wide + 10 * pose.ParamEyeBallY;
      }
      feature(x, v, p);
    }
    const eye: Layer["deform"] = (x, y, p) => lid(x, y, p, "eye");
    const white = add(`white${side}`, `${name}白目`, "目・眉", 14, 5, eye);
    const iris = add(`iris${side}`, `${name}の瞳`, "目・眉", 14, 5, eye, `white${side}`);
    const glint = add(
      `glint${side}`,
      `${name}瞳の光`,
      "目・眉",
      14,
      5,
      (x, y, p) => {
        eye(x, y, p);
        p.sampleX -= (pose.glintX ?? 0) + 0.85 * yaw;
        p.sampleY -= (pose.glintY ?? 0) - 0.55 * pitch;
      },
      `white${side}`,
    );
    glint.parent = iris.id;
    const lash = add(`lash${side}`, `${name}まぶた`, "目・眉", 16, 7, (x, y, p) =>
      lid(x, y, p, "top"),
    );
    const lower = add(`lower${side}`, `${name}下まつげ`, "目・眉", 10, 2, (x, y, p) =>
      lid(x, y, p, "bottom"),
    );
    const closed = add(`closed${side}`, `${name}閉じ目`, "目・眉", 16, 3, (x, y, p) =>
      lid(x, y, p, "closed"),
    );
    const brow: Layer["deform"] = (x, y, p) => {
      const outer = sign * (x - center);
      const tuck = 0.16 * Math.max(0, sign * yaw) * smooth(outer / 48);
      feature(x - (x - center) * tuck, y - 16 * pose[browY] + outer * 0.29 * pose[browAngle], p);
    };
    function evaluate() {
      const open = pose[aperture];
      width = 1 - 0.055 * (yaw2 + yaw * sign);
      socket = center + form.eyesX - sign * form.eyeInset;
      height = form.eyesY + sign * form.eyeTilt;
      smile = smooth((pose.ParamMouthForm - 0.36) / 0.55);
      // Exchange strokes before the two lid edges separate. Keep the ink opaque at contact.
      lash.opacity = smooth((open - 0.025) / 0.05);
      closed.opacity = 1 - smooth((open - 0.055) / 0.05);
      white.opacity = iris.opacity = glint.opacity = smooth(open / 0.14);
      lower.opacity = smooth(open / 0.65);
    }
    return { side, name, evaluate, brow };
  });
  // The parting rolls over a rounded dome while the outer rim stays on the
  // rear hair. Longitudes spread on the near temple and bunch on the far one.
  function scalp(
    x: number,
    y: number,
    p: Vertex,
    dx = 0,
    dy = 0,
    depth = 0,
    flow = pose.ParamHairFront,
  ) {
    const radius = (x - cx) / 220;
    const dome = Math.max(0, 1 - radius * radius);
    const forehead = smooth((y - 169) / 232);
    const front = dome * (0.42 + 0.58 * forehead);
    const bend = 5 * flow * smooth((y - 275) / 108) * (1 - smooth((Math.abs(x - cx) - 100) / 93));
    const side = 1 - smooth((Math.abs(radius) - 0.73) / 0.27);
    const rim = smooth((y - 315) / 200) * side;
    const lift = radius * (14 * yaw * rim - 12 * corner * front);
    // The far cheek lock turns around the temple rather than following
    // the forehead straight out past the face. Keep the back join fixed.
    const far = Math.max(0, Math.sign(radius) * yaw);
    const wrap =
      (18.5 - 3.5 * pitch) *
      yaw *
      far *
      side *
      smooth((Math.abs(radius) - 0.24) / 0.34) *
      smooth((y - 309) / 128);
    head(
      x + bend + dx + radius * dome * (6 * yaw2 - 7 * pitch) - wrap,
      y + dy + lift,
      10 + 39 * front + depth,
      p,
      13.4 + dome * (28 * forehead - 7 * (1 - forehead)) + 0.7 * depth,
    );
  }
  function lock(
    suffix: "R" | "L" | "WispR" | "WispL" | "Center",
    label: string,
    axis: number,
    end: number,
    travel: number,
    depth: number,
  ) {
    const id = `fringe${suffix}` as const;
    const lag = `fringeLag${suffix}` as const;
    const castLag = `castLag${suffix}` as const;
    const temple = suffix === "R" || suffix === "L";
    // No relative movement above the ink forks, even in opposite gusts.
    const fork = suffix === "Center" ? 327 : 369;
    const length = end - fork;
    function bend(x: number, y: number, p: Vertex, cast: boolean) {
      const t = Math.max(0, Math.min(1, (y - fork) / length));
      const tip = t * t;
      const radius = Math.abs(x - cx);
      const free = temple
        ? 1 - smooth((radius - 100) / 103) + 0.68 * smooth((radius - 210) / 55)
        : 1;
      const root = pose.ParamHairFront;
      const flow = root + t * (pose[lag] ?? 0);
      const light = cast ? (pose.castFront ?? root) : root;
      let sway = flow;
      if (cast) {
        // A fast reversal must not pull the shadow off the tip.
        const delayed = light + t * (pose[castLag] ?? pose[lag] ?? 0);
        sway += Math.max(-0.2, Math.min(0.2, delayed - flow));
      }
      const dx = travel * sway * tip * free;
      const dy = -(dx * (0.5 * dx + x - axis)) / length;
      scalp(x, y, p, dx, dy, tip * depth * free, light);
    }
    shadow(`cast${suffix}`, id, label, 8, 12, (x, y, p) => bend(x, y, p, true));
    return {
      id,
      label,
      columns: temple ? 15 : 10,
      deform: (x: number, y: number, p: Vertex) => bend(x, y, p, false),
    };
  }
  const locks = [
    lock("R", "右の頬髪", 579, 543, 9, -3),
    lock("L", "左の頬髪", 861, 543, 11, -3),
    lock("WispR", "右の細い前髪", 624, 435, 12, -3),
    lock("WispL", "左の細い前髪", 806, 433, 11, -2),
    lock("Center", "中央の前髪", cx, 488, 21, 4),
  ];
  add("fringeCap", "頭頂・前髪の根元", "髪・手前", 20, 12, scalp);
  for (const strand of locks)
    add(strand.id, strand.label, "髪・手前", strand.columns, 18, strand.deform);
  add("ahoge", "アホ毛", "髪・手前", 4, 6, (x, y, p) => {
    const dx = x - 719.4,
      dy = y - 196.2;
    scalp(719.4, 196.2, p, tuftCos * dx - tuftSin * dy, tuftSin * dx + tuftCos * dy);
  });
  for (const eye of eyes) add(`brow${eye.side}`, `${eye.name}眉`, "目・眉", 8, 2, eye.brow);
  return {
    layers,
    face: { x: cx, y: 417, width: 416 },
    evaluate(values: Pose) {
      pose = values;
      const x = values.ParamAngleX / 30;
      const y = values.ParamAngleY / 30;
      // Correct the four diagonal forms separately from the cardinal keys.
      // Both axes retain full travel in isolation, with a smooth shared limit.
      corner = x * y;
      yaw = x - 0.11 * corner * y;
      pitch = y - 0.09 * corner * x;
      yaw2 = yaw * yaw;
      keys.evaluate(x, y);
      const lag = (values.castSide ?? values.ParamHairSide) - values.ParamHairSide;
      sideShade = values.ParamHairSide + Math.max(-0.075, Math.min(0.075, lag));
      tuftSin = Math.sin(values.ParamHairAhoge * 0.39);
      tuftCos = Math.cos(values.ParamHairAhoge * 0.39);
      const roll = ((values.ParamAngleZ * 0.8 + values.ParamBodyAngleZ * 0.57) * Math.PI) / 180;
      cos = Math.cos(roll);
      sin = Math.sin(roll);
      turn = values.ParamBodyAngleX / 10;
      shift = values.ParamBaseX * 7 + values.ParamBodyAngleZ * 2.5;
      lean = values.ParamBodyAngleZ * 6.4;
      lift = values.ParamBodyAngleY * 3 + values.ParamBreath * 13;
      jump = values.ParamBaseY * 11;
      blush.opacity = values.ParamCheek;
      inside.opacity = Math.min(1, values.ParamMouthOpenY * 10);
      mouth.opacity = 1 - inside.opacity;
      for (const eye of eyes) eye.evaluate();
    },
  };
}
