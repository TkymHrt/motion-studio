import {
  Activity,
  AudioLines,
  Blend,
  Camera,
  Check,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  CircleHelp,
  Eye,
  EyeOff,
  Focus,
  Frame,
  Hand,
  Layers,
  Maximize,
  MessageCircleMore,
  Mic,
  Minus,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Repeat2,
  RotateCcw,
  RotateCw,
  ScanFace,
  SlidersHorizontal,
  Smile,
  Square,
  Wind,
  X,
  type IconNode,
} from "lucide";
import { expressions, motions } from "../engine/motion.ts";

export function icon(node: IconNode, size = 18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${node
    .map(
      ([tag, attrs]) =>
        `<${tag} ${Object.entries(attrs)
          .map(([key, value]) => `${key}="${value}"`)
          .join(" ")}/>`,
    )
    .join("")}</svg>`;
}

export const button = (id: string, label: string, art: string, options = "") =>
  `<button type="button" id="${id}" title="${label}" aria-label="${label}" ${options}>${art}</button>`;
export const toggle = (id: string, label: string, checked = true) =>
  `<label class="toggle">${label}<input id="${id}" type="checkbox" role="switch" ${checked ? "checked" : ""} /></label>`;
export const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
export const keys = <T extends object>(object: T) => Object.keys(object) as (keyof T & string)[];
const motionIcons = {
  nod: ChevronsDown,
  tilt: RotateCw,
  talk: MessageCircleMore,
  breeze: Wind,
  jump: ChevronsUp,
};
export const backgrounds = {
  studio: "ラベンダー",
  sky: "空色",
  peach: "ピーチ",
  white: "ホワイト",
  dark: "ミッドナイト",
  clear: "透過",
};
export const tabs = {
  params: "パラメータ",
  physics: "物理演算",
  layers: "レイヤー",
  voice: "音声",
};
const tabIcons = { params: SlidersHorizontal, physics: Activity, layers: Layers, voice: Mic };
const meshIcon =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" aria-hidden="true"><path d="M4 5 19 3l2 15-15 3L4 5Zm0 0 10 7 5-9m-5 9 7 6M6 21l8-9"/><g fill="currentColor"><circle cx="4" cy="5" r="1.45"/><circle cx="19" cy="3" r="1.45"/><circle cx="21" cy="18" r="1.45"/><circle cx="6" cy="21" r="1.45"/><circle cx="14" cy="12" r="1.45"/></g></svg>';

export function layout() {
  $("app").innerHTML = `
    <header>
      <h1><img src="${import.meta.env.BASE_URL}favicon.svg" width="34" height="34" alt=""/>Motion Studio</h1>
      <div class="model-name"><canvas id="avatar" width="80" height="80"></canvas>ルームウェア</div>
      <div id="fps" aria-label="フレームレート"><i></i><span>–</span> FPS</div>
      ${button("help", "操作ガイド", icon(CircleHelp, 20))}
      <span class="divider"></span>
      ${button("reset", "すべてリセット", icon(RotateCcw, 17) + "<span>リセット</span>")}
      ${button("save", "透過PNGを保存", icon(Camera, 18) + "<span>PNG保存</span>")}
    </header>
    <aside id="presets" aria-label="プリセット">
      <section>
        <h2>${icon(Smile, 20)}表情</h2>
        <div class="expressions">${keys(expressions)
          .map(
            (key) =>
              `<button class="expression" id="${key}" aria-pressed="${key === "normal"}"><canvas width="200" height="174"></canvas><span>${expressions[key]}</span><i>${icon(Check, 12)}</i></button>`,
          )
          .join("")}</div>
      </section>
      <section class="motion-section">
        <h2>${icon(AudioLines, 20)}モーション${button("loop", "ループ再生", icon(Repeat2, 18), 'aria-pressed="false"')}</h2>
        <div class="motions">${keys(motions)
          .map(
            (key) =>
              `<button id="${key}" class="motion" aria-label="${motions[key]}" aria-pressed="false"><span class="motion-art">${icon(motionIcons[key], 20)}</span>${motions[key]}<span class="play">${icon(Play, 15)}</span><span class="stop">${icon(Square, 14)}</span><i></i></button>`,
          )
          .join("")}</div>
      </section>
      <section class="auto"> <h2>${icon(Blend, 19)}自動制御</h2>
        ${toggle("autoBlink", "まばたき")}${toggle("autoBreath", "呼吸")}${toggle("idle", "体の揺れ")}
      </section>
    </aside>
    <main id="stage" data-bg="studio">
      <div id="shadow"></div>
      <canvas id="preview" aria-label="キャラクターのプレビュー"></canvas>
      <div id="status" role="status">読み込み中…</div>
      <div class="tools float">
        ${button("track", "顔・視線を操作 (V)", icon(MousePointer2, 20), 'aria-pressed="true"')}
        ${button("pan", "移動 (H)", icon(Hand, 19), 'aria-pressed="false"')}
        <hr/>
        ${button("mesh", "メッシュを表示 (M)", meshIcon, 'aria-pressed="false"')}
      </div>
      ${button("voice-cut", "音声入力を停止", icon(Square, 13) + "<span></span>", 'class="float" hidden')}
      <div class="backdrop">
        ${button("background", "背景を変更", '<i data-bg="studio"></i>背景' + icon(ChevronDown, 15), 'class="float" aria-expanded="false"')}
        <div id="palette" class="float" hidden>${keys(backgrounds)
          .map(
            (bg) =>
              `<button id="bg-${bg}" aria-label="${backgrounds[bg]}" aria-pressed="${bg === "studio"}"><i data-bg="${bg}"></i>${backgrounds[bg]}${icon(Check, 15)}</button>`,
          )
          .join("")}</div>
      </div>
      <div class="view float">
        ${button("pause", "一時停止・再生 (Space)", icon(Pause, 17) + icon(Play, 17), 'aria-pressed="false"')}
        <span class="divider"></span>
        ${button("minus", "縮小", icon(Minus, 18))}
        ${button("zoom", "視点リセット", "100%")}
        ${button("plus", "拡大", icon(Plus, 18))}
        <span class="divider"></span>
        ${button("fit", "全身を表示 (0)", icon(Frame, 18))}
        ${button("portrait", "顔を拡大 (F)", icon(ScanFace, 19))}
      </div>
      ${button("focus", "プレビューを最大化・戻す", icon(Maximize, 18), 'class="float" aria-pressed="false"')}
    </main>
    <aside id="inspector" aria-label="インスペクタ">
      <nav>${keys(tabs)
        .map(
          (t) =>
            `<button id="tab-${t}" aria-pressed="${t === "params"}">${icon(tabIcons[t], 17)}${tabs[t]}</button>`,
        )
        .join("")}</nav>
      ${keys(tabs)
        .map((t) => `<div id="${t}" class="sheet" ${t === "params" ? "" : "hidden"}></div>`)
        .join("")}
    </aside>
    <nav id="mobile">${button("show-presets", "表情・モーション", icon(Smile) + "表情・モーション", 'aria-pressed="true"')}${button("show-inspector", "インスペクタ", icon(SlidersHorizontal) + "インスペクタ", 'aria-pressed="false"')}</nav>
    <dialog id="guide"><h2>${icon(CircleHelp, 20)}操作ガイド${button("close", "閉じる", icon(X))}</h2>
      <dl>
        <dt>${icon(MousePointer2)} 顔・視線</dt><dd>ドラッグで追従、クリックでリアクション。離すと正面に戻ります。</dd>
        <dt>${icon(Hand)} 視点</dt><dd>ホイール・ピンチでズーム。手のひらツールまたは右ドラッグで移動。0 で全身、F で顔に戻ります。</dd>
        <dt>${icon(SlidersHorizontal)} 調整</dt><dd>スライダーと数値欄で値を固定します。ダブルクリックで個別に解除、各見出しの矢印でまとめて解除します。</dd>
        <dt>${icon(Eye)} レイヤー</dt><dd>${icon(EyeOff, 15)} で非表示、${icon(Focus, 15)} で単独表示。M でメッシュを切り替えます。</dd>
        <dt>${icon(Mic)} 音声</dt><dd>インスペクタの「音声」でデモ・ファイル・マイク・TTS を選択します。TTS は文章と話し方を入力し、「生成して再生」を押します。小さな声は入力感度を上げ、口の開きが固定されているときは固定を解除してください。Space で再生は一時停止、マイクはオフになります。</dd>
        <dt>${icon(Camera)} PNG保存</dt><dd>現在のポーズを背景・ガイドなしの透過画像として保存します。Space で動きを止められます。</dd>
      </dl>
    </dialog>`;
  $("help").onclick = () => $<HTMLDialogElement>("guide").showModal();
  $("close").onclick = () => $<HTMLDialogElement>("guide").close();
  for (const name of ["presets", "inspector"])
    $("show-" + name).onclick = () => {
      $("app").classList.toggle("inspect", name === "inspector");
      for (const n of ["presets", "inspector"]) pressed("show-" + n, name === n);
    };
}

export function pressed(id: string, on: boolean) {
  $(id).setAttribute("aria-pressed", String(on));
}
