import type { Model, View } from "../engine/model.ts";
import type { Animator } from "../engine/motion.ts";
import { $, backgrounds, keys, pressed } from "./layout.ts";

export function stage(
  canvas: HTMLCanvasElement,
  model: Model,
  animator: Animator,
  redraw: () => void,
  resume: () => void,
) {
  const view: View = { x: model.width / 2, y: model.height / 2, scale: 1 };
  let base = 1,
    zoom = 1,
    ratio = 1,
    viewY = 0,
    pan = false,
    mesh = false,
    fit = true;
  const shadow = $("shadow");
  function update() {
    view.scale = base * zoom;
    $("zoom").textContent = Math.round(zoom * 100) + "%";
    const scale = view.scale / ratio;
    shadow.style.left = `${(model.width / 2 - view.x) * scale + canvas.width / ratio / 2}px`;
    shadow.style.top = `${(model.height * 0.958 - view.y) * scale + canvas.height / ratio / 2}px`;
    shadow.style.width = `${model.width * 0.54 * scale}px`;
    shadow.style.height = `${model.width * 0.062 * scale}px`;
    redraw();
  }
  function resetView() {
    view.x = model.width / 2;
    view.y = viewY;
    zoom = 1;
    fit = true;
    update();
  }
  function resize() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    ratio = Math.min(2, window.devicePixelRatio);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    const lower = h < 550 ? 45 : 66,
      upper = Math.min(h * 0.045, 24);
    base =
      Math.min(w / (model.width * 1.08), Math.max(1, h - lower - upper) / model.height) * ratio;
    viewY = model.height / 2 + ((lower - upper) * ratio) / (2 * base);
    if (fit) resetView();
    else update();
  }
  resize();
  new ResizeObserver(resize).observe(canvas);
  function magnify(factor: number, screenX = 0, screenY = 0) {
    const next = Math.min(9, Math.max(0.45, zoom * factor));
    const delta = ((1 / zoom - 1 / next) * ratio) / base;
    view.x += screenX * delta;
    view.y += screenY * delta;
    zoom = next;
    fit = false;
    update();
  }
  function move(dx: number, dy: number) {
    view.x -= (dx * ratio) / view.scale;
    view.y -= (dy * ratio) / view.scale;
    fit = false;
    update();
  }
  $("plus").onclick = () => magnify(1.2);
  $("minus").onclick = () => magnify(1 / 1.2);
  $("zoom").onclick = $("fit").onclick = resetView;
  $("portrait").onclick = () => {
    view.x = model.face.x;
    view.y = model.face.y + 38;
    fit = false;
    zoom = Math.min(9, (Math.min(canvas.width, canvas.height) * 0.45) / (base * model.face.width));
    update();
  };
  function tool(hand: boolean) {
    pan = hand;
    pressed("track", !hand);
    pressed("pan", hand);
    canvas.classList.toggle("pan", hand);
  }
  $("track").onclick = () => tool(false);
  $("pan").onclick = () => tool(true);
  $("mesh").onclick = () => {
    mesh = !mesh;
    pressed("mesh", mesh);
    redraw();
  };
  $("focus").onclick = () => pressed("focus", $("app").classList.toggle("focus"));
  const palette = $("palette");
  function menu(open: boolean) {
    palette.hidden = !open;
    $("background").setAttribute("aria-expanded", String(open));
  }
  $("background").onclick = () => menu(!!palette.hidden);
  document.addEventListener("pointerdown", (e) => {
    if (!(e.target as Element).closest(".backdrop")) menu(false);
  });
  for (const bg of keys(backgrounds))
    $("bg-" + bg).onclick = () => {
      $("stage").dataset.bg = bg;
      $("background").querySelector("i")!.dataset.bg = bg;
      for (const key of keys(backgrounds)) pressed("bg-" + key, key === bg);
      menu(false);
    };
  canvas.onwheel = (e) => {
    e.preventDefault();
    magnify(
      Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.035 : 0.0015)),
      e.offsetX - canvas.clientWidth / 2,
      e.offsetY - canvas.clientHeight / 2,
    );
  };
  canvas.oncontextmenu = (e) => e.preventDefault();
  const pointers = new Map<number, PointerEvent>();
  let drag = false,
    moving = false,
    startX = 0,
    startY = 0;
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, e);
    startX = e.clientX;
    startY = e.clientY;
    moving = pan || e.button !== 0 || pointers.size > 1;
    drag = pointers.size > 1;
    if (moving) animator.look(0, 0);
    canvas.classList.toggle("dragging", moving);
  };
  canvas.onpointermove = (e) => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    pointers.set(e.pointerId, e);
    const dx = e.clientX - old.clientX,
      dy = e.clientY - old.clientY;
    if (!drag && Math.hypot(e.clientX - startX, e.clientY - startY) < 3) return;
    drag = true;
    if (pointers.size === 2) {
      const [a, b] = pointers.values();
      const other = a === e ? b : a;
      const before = Math.hypot(other.clientX - old.clientX, other.clientY - old.clientY);
      const after = Math.hypot(other.clientX - e.clientX, other.clientY - e.clientY);
      if (before > 0)
        magnify(
          after / before,
          (other.offsetX + e.offsetX - canvas.clientWidth) / 2,
          (other.offsetY + e.offsetY - canvas.clientHeight) / 2,
        );
      move(dx / 2, dy / 2);
    } else if (moving) move(dx, dy);
    else {
      const w = canvas.clientWidth / 2,
        h = canvas.clientHeight / 2;
      animator.look((e.offsetX - w) / (0.8 * w), (h - e.offsetY) / (0.8 * h));
      resume();
    }
  };
  function release(e: PointerEvent) {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    canvas.classList.remove("dragging");
    animator.look(0, 0);
    if (e.type === "pointerup" && !drag && !moving) {
      animator.react();
      resume();
    }
  }
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = release;
  window.addEventListener("keydown", (event) => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      $<HTMLDialogElement>("guide").open
    )
      return;
    const key = event.key.toLowerCase();
    if (key === "escape") {
      if (!palette.hidden) menu(false);
      else if ($("app").classList.contains("focus")) $("focus").click();
      return;
    }
    const actions: Record<string, string> = {
      v: "track",
      h: "pan",
      m: "mesh",
      "0": "fit",
      f: "portrait",
      " ": "pause",
    };
    if (actions[key] && !event.repeat) {
      event.preventDefault();
      $(actions[key]).click();
    }
  });
  return {
    view,
    get mesh() {
      return mesh;
    },
    reset() {
      tool(false);
      if (mesh) $("mesh").click();
      $("bg-studio").click();
      resetView();
    },
  };
}
