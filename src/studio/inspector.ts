import { ChevronDown, Eye, EyeOff, Focus, RotateCcw } from "lucide";
import type { Model } from "../engine/model.ts";
import { parameters, type Animator, type Param } from "../engine/motion.ts";
import { $, button, icon, keys, pressed, tabs } from "./layout.ts";

const controls = {
  ...parameters,
  wind: { min: -1, max: 1, initial: 0, label: "風向・風の強さ" },
  strength: { min: 0, max: 2, initial: 1, label: "揺れの強さ" },
};
type Key = keyof typeof controls;
const strands: Param[] = ["ParamHairAhoge", "ParamHairFront", "ParamHairSide", "ParamHairBack"];
const groups: [string, Key[]][] = [
  ["顔の向き", ["ParamAngleX", "ParamAngleY", "ParamAngleZ"]],
  ["目と視線", ["ParamEyeBallX", "ParamEyeBallY", "ParamEyeLOpen", "ParamEyeROpen"]],
  ["口と頬", ["ParamMouthOpenY", "ParamMouthForm", "ParamCheek"]],
  ["眉", ["ParamBrowLY", "ParamBrowRY", "ParamBrowLAngle", "ParamBrowRAngle"]],
  ["体と呼吸", ["ParamBodyAngleX", "ParamBodyAngleY", "ParamBodyAngleZ", "ParamBreath"]],
  ["全体の位置", ["ParamBaseX", "ParamBaseY"]],
];

function control(key: Key) {
  const { label, min, max, initial } = controls[key];
  const values = `min="${min}" max="${max}" value="${initial}" step="${max > 2 ? 0.1 : 0.01}"`;
  return `<div class="control" title="${key} · ダブルクリックで固定解除"><label for="${key}">${label}</label><input class="number" type="number" id="n-${key}" aria-label="${label}の値" ${values}/><input type="range" id="${key}" ${values}/></div>`;
}

function folder(name: string, content: string, reset?: string) {
  return `<details open><summary>${icon(ChevronDown, 16)}${name}${reset ? button(reset, name + "をリセット", icon(RotateCcw, 15)) : ""}</summary>${content}</details>`;
}

function graph(animator: Animator) {
  const canvas = $<HTMLCanvasElement>("graph");
  const ctx = canvas.getContext("2d")!;
  const colors = ["#ff945a", "#7461f0", "#e667a1", "#20b4a1"];
  const history = strands.map(() => new Float32Array(90));
  let cursor = 0;
  ctx.lineWidth = 3;
  for (const [i, key] of strands.entries())
    $(key).parentElement!.querySelector("label")!.style.color = colors[i];
  return {
    clear() {
      for (const line of history) line.fill(0);
    },
    record() {
      for (let i = 0; i < strands.length; i++) history[i][cursor] = animator.pose[strands[i]];
      cursor = (cursor + 1) % 90;
      if ($("physics").hidden) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < history.length; i++) {
        ctx.strokeStyle = colors[i];
        ctx.beginPath();
        for (let t = 0; t < 90; t++)
          ctx.lineTo(
            (t * canvas.width) / 89,
            ((1 - history[i][(cursor + t) % 90]) * (canvas.height - 6)) / 2 + 3,
          );
        ctx.stroke();
        ctx.closePath();
      }
    },
  };
}

export function inspector(
  animator: Animator,
  model: Model,
  texture: HTMLImageElement,
  hidden: Set<string>,
  change: () => void,
) {
  let solo: string | undefined;
  for (const tab of keys(tabs))
    $("tab-" + tab).onclick = () => {
      for (const other of keys(tabs)) {
        pressed("tab-" + other, tab === other);
        $(other).hidden = tab !== other;
      }
      sync();
    };
  function clear(key: Key) {
    if (key === "wind" || key === "strength") animator[key] = controls[key].initial;
    else delete animator.overrides[key];
  }
  function group([label, members]: [string, Key[]]) {
    const chart =
      members === strands
        ? '<canvas class="wave" id="graph" width="610" height="230" aria-label="直近の髪揺れの出力"></canvas>'
        : "";
    return folder(
      label,
      chart + `<div class="sliders">${members.map(control).join("")}</div>`,
      "reset-" + members[0],
    );
  }
  const physics: [string, Key[]][] = [
    ["物理設定", ["wind", "strength"]],
    ["髪の揺れ", strands],
  ];
  $("params").innerHTML = groups.map(group).join("");
  $("physics").innerHTML = physics.map(group).join("");
  const monitor = graph(animator);
  for (const [, members] of [...groups, ...physics])
    $("reset-" + members[0]).onclick = (e) => {
      e.preventDefault();
      for (const key of members) clear(key);
      change();
      sync();
    };
  const sliders = keys(controls).map((key) => {
    const { min, max } = controls[key];
    const range = $<HTMLInputElement>(key),
      number = $<HTMLInputElement>("n-" + key);
    const row = range.parentElement!;
    const decimals = max > 2 ? 1 : 2;
    let last = NaN;
    function edit() {
      const value = range.valueAsNumber;
      if (key === "wind" || key === "strength") animator[key] = value;
      else animator.overrides[key] = value;
      change();
      render();
    }
    range.oninput = edit;
    number.oninput = () => {
      if (!Number.isFinite(number.valueAsNumber)) return;
      range.value = number.value;
      edit();
    };
    number.onblur = () => {
      number.value = range.valueAsNumber.toFixed(decimals);
    };
    number.onkeydown = (e) => {
      if (e.key === "Enter") number.blur();
    };
    row.ondblclick = () => {
      clear(key);
      change();
      render();
    };
    function render() {
      const isSetting = key === "wind" || key === "strength";
      const raw = isSetting ? animator[key] : (animator.overrides[key] ?? animator.pose[key]);
      const fixed = !isSetting && animator.overrides[key] !== undefined;
      if (row.classList.contains("fixed") !== fixed) row.classList.toggle("fixed", fixed);
      const value = Math.round(raw * (decimals === 1 ? 10 : 100)) / (decimals === 1 ? 10 : 100);
      if (value === last) return;
      last = value;
      const text = value.toFixed(decimals);
      if (document.activeElement !== number) number.value = text;
      range.value = text;
      range.style.setProperty("--value", `${(100 * (value - min)) / (max - min)}%`);
    }
    return render;
  });

  const grouped: Record<string, Model["layers"]> = {};
  for (const layer of model.layers.toReversed()) (grouped[layer.group] ??= []).push(layer);
  $("layers").innerHTML =
    `<div class="sheet-info">${model.layers.length} レイヤー${button("all", "すべて表示", "すべて表示")}</div>` +
    keys(grouped)
      .map((name) =>
        folder(
          name,
          grouped[name]!.map(
            ({ id, label }) =>
              `<div class="layer" id="row-${id}"><i><canvas width="72" height="68"></canvas></i><span>${label}</span>${button("solo-" + id, label + "を単独表示", icon(Focus, 16))}${button("hide-" + id, label + "の表示切替", icon(Eye, 17) + icon(EyeOff, 17))}</div>`,
          ).join(""),
        ),
      )
      .join("");
  function visibility() {
    for (const { id } of model.layers) {
      pressed("solo-" + id, id === solo);
      pressed("hide-" + id, hidden.has(id));
      $("row-" + id).classList.toggle("off", solo ? solo !== id : hidden.has(id));
    }
    change();
  }
  function showAll() {
    hidden.clear();
    solo = undefined;
    visibility();
  }
  $("all").onclick = showAll;
  for (const { id, region: r } of model.layers) {
    const canvas = $("row-" + id).querySelector("canvas")!;
    const scale = Math.min(70 / r.width, 66 / r.height);
    canvas
      .getContext("2d")!
      .drawImage(
        texture,
        r.u,
        r.v,
        r.width,
        r.height,
        (72 - r.width * scale) / 2,
        (68 - r.height * scale) / 2,
        r.width * scale,
        r.height * scale,
      );
    $("solo-" + id).onclick = () => {
      solo = solo === id ? undefined : id;
      visibility();
    };
    $("hide-" + id).onclick = () => {
      solo = undefined;
      if (!hidden.delete(id)) hidden.add(id);
      visibility();
    };
  }
  function sync() {
    for (const render of sliders) render();
  }
  sync();
  visibility();
  return {
    get solo() {
      return solo;
    },
    refresh() {
      monitor.record();
      sync();
    },
    reset() {
      showAll();
      monitor.clear();
      sync();
    },
  };
}
