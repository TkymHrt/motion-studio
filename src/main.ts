import "./style.css";
import { Animator, expressions, motions } from "./engine/motion.ts";
import { createRenderer } from "./engine/renderer.ts";
import { roomwear } from "./roomwear/model.ts";
import { inspector } from "./studio/inspector.ts";
import { $, keys, layout, pressed } from "./studio/layout.ts";
import { stage } from "./studio/stage.ts";
import { voicePanel } from "./studio/voice.ts";

async function start() {
  const model = roomwear();
  if (!model) {
    $("app").innerHTML = `<section id="status">
      <h1>Motion Studio</h1>
      <p>キャラクター素材はリポジトリに含まれていません。</p>
      <p>README の「キャラクター素材の準備」に従ってアトラスを配置し、開発サーバーを再起動してください。</p>
    </section>`;
    return;
  }
  layout();
  const canvas = $<HTMLCanvasElement>("preview");
  const animator = new Animator();
  const render = await createRenderer(canvas, model);
  let paused = false,
    loop = false,
    dirty = true;
  let previous = 0,
    frames = 0,
    sampled = 0,
    lastUpdate = 0;
  const auto = ["autoBlink", "autoBreath", "idle"] as const;
  function pause(value: boolean) {
    if (paused === value) return;
    paused = value;
    voice.pause(paused);
    pressed("pause", paused);
    $("fps").classList.toggle("still", paused);
    $("fps").querySelector("span")!.textContent = paused ? "0" : "–";
    previous = frames = sampled = 0;
  }
  function invalidate() {
    dirty = true;
  }
  // Previews are snapshots of the actual rig, not a second set of face illustrations.
  const preview = new Animator();
  preview.autoBlink = preview.autoBreath = preview.idle = false;
  canvas.width = 400;
  canvas.height = 348;
  const face = model.face;
  const thumbnail = { x: face.x, y: face.y + 6, scale: canvas.width / (face.width * 1.18) };
  for (const name of keys(expressions)) {
    preview.express(name);
    preview.update(1);
    render.draw(preview.pose, thumbnail);
    const target = $(name).querySelector("canvas")!;
    target.getContext("2d")!.drawImage(canvas, 0, 0, target.width, target.height);
    if (name === "normal")
      $<HTMLCanvasElement>("avatar")
        .getContext("2d")!
        .drawImage(canvas, 26, 0, 348, 348, 0, 0, 80, 80);
    $(name).onclick = () => {
      pressed(animator.expression, false);
      animator.express(name);
      pressed(name, true);
      pause(false);
    };
  }
  const camera = stage(canvas, model, animator, invalidate, () => pause(false));
  const controls = inspector(animator, model, render.image, render.hidden, () => {
    animator.update(0);
    invalidate();
  });
  const progress = Object.fromEntries(
    keys(motions).map((key) => [key, $(key).querySelector("i")!]),
  );
  function stop() {
    if (animator.motion) {
      pressed(animator.motion, false);
      progress[animator.motion].style.transform = "scaleX(0)";
      animator.motion = null;
    }
  }
  const voice = voicePanel(animator, () => {
    if (animator.motion === "talk") stop();
    pause(false);
  });
  for (const key of keys(motions))
    $(key).onclick = () => {
      const running = animator.motion === key;
      stop();
      if (!running) {
        if (key === "talk") voice.stop();
        animator.play(key);
        pressed(key, true);
      }
      pause(false);
    };
  $("loop").onclick = () => {
    loop = !loop;
    pressed("loop", loop);
  };
  $("pause").onclick = () => pause(!paused);
  for (const key of auto) {
    const toggle = $<HTMLInputElement>(key);
    toggle.onchange = () => {
      animator[key] = toggle.checked;
      animator.update(0);
      invalidate();
    };
  }
  $("reset").onclick = () => {
    stop();
    pressed(animator.expression, false);
    if (loop) $("loop").click();
    animator.reset();
    voice.reset();
    for (const key of auto) $<HTMLInputElement>(key).checked = animator[key];
    pressed(animator.expression, true);
    controls.reset();
    camera.reset();
    pause(false);
  };
  $("save").onclick = () => {
    const { width, height } = canvas;
    canvas.width = model.width;
    canvas.height = model.height;
    render.draw(animator.pose, null, false, controls.solo);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const anchor = document.createElement("a");
      anchor.download = `roomwear-${animator.expression}.png`;
      anchor.href = URL.createObjectURL(blob);
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
    });
    canvas.width = width;
    canvas.height = height;
    invalidate();
  };
  const rate = $("fps").querySelector("span")!;
  const shadow = $("shadow");
  let lastJump = NaN;
  function frame(now: number) {
    requestAnimationFrame(frame);
    if (paused && !dirty) return;
    if (!paused) {
      const dt = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
      previous = now;
      const motion = animator.motion;
      animator.speech.input = voice.input.sample(dt);
      animator.update(dt);
      if (motion) {
        if (!animator.motion) {
          if (loop) animator.play(motion);
          else pressed(motion, false);
        }
        progress[motion].style.transform = `scaleX(${animator.motion ? animator.progress : 0})`;
      }
      if (!sampled) sampled = now;
      else frames++;
      if (now - sampled >= 1000) {
        rate.textContent = String(Math.round((1000 * frames) / (now - sampled)));
        sampled = now;
        frames = 0;
      }
    }
    const jump = animator.pose.ParamBaseY;
    if (jump !== lastJump || dirty) {
      shadow.style.opacity = String(1 - Math.max(0, jump) * 0.066);
      shadow.hidden = !!controls.solo;
      lastJump = jump;
    }
    render.draw(animator.pose, camera.view, camera.mesh, controls.solo);
    if (dirty || now - lastUpdate >= 80) {
      controls.refresh();
      voice.refresh();
      lastUpdate = now;
    }
    dirty = false;
  }
  $("status").hidden = true;
  requestAnimationFrame(frame);
}

void start().catch((error) => {
  $("status").textContent =
    error instanceof Error ? error.message : "モデルを読み込めませんでした。";
  console.error(error);
});
