import {
  AudioLines,
  FileMusic,
  Mic,
  MicOff,
  Pause,
  Play,
  Repeat2,
  Speech,
  Square,
  Upload,
  Waves,
} from "lucide";
import { VoiceInput } from "../audio/input.ts";
import { defaultEndpoint, speechUrl, type SpeechRequest } from "../audio/tts.ts";
import demo from "../audio/vowels.wav?url";
import type { Animator } from "../engine/motion.ts";
import { $, button, icon, keys, pressed, toggle } from "./layout.ts";

const sources = {
  demo: [Waves, "デモ"],
  file: [FileMusic, "ファイル"],
  mic: [Mic, "マイク"],
  tts: [Speech, "TTS"],
} as const;
type Source = keyof typeof sources;
const endpointKey = "motion-studio.tts.endpoint";

function slider(id: string, label: string, value: number, max = 100) {
  return `<div class="control"><label for="${id}">${label}</label><output for="${id}"></output>
    <input type="range" id="${id}" min="0" max="${max}" value="${value}"/></div>`;
}

function time(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

export function voicePanel(animator: Animator, resume: () => void) {
  const panel = $("voice");
  panel.innerHTML = `
    <section>
      <h2>${icon(AudioLines, 19)}リップシンク<span id="voice-status" role="status"></span></h2>
      <div class="sources" role="group" aria-label="音声入力">
        ${keys(sources)
          .map(
            (key) =>
              `<button id="source-${key}">${icon(sources[key][0], 15)}${sources[key][1]}</button>`,
          )
          .join("")}
      </div>
      <div class="transport" id="transport">
        <div id="demo-title">${icon(Waves, 17)}あ・い・う・え・お<span>母音デモ</span></div>
        <input type="file" id="audio-file" accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac" hidden aria-label="音声ファイル"/>
        <button id="pick-file" title="音声ファイルを選択">${icon(Upload, 16)}<span id="file-name"></span></button>
        <div id="tts-controls" hidden>
          <div class="tts-endpoint">
            <label for="tts-endpoint">接続先 URL</label>
            <button id="tts-default" type="button">初期値に戻す</button>
            <input id="tts-endpoint" type="url" spellcheck="false" required autocomplete="off" aria-describedby="tts-hint"/>
          </div>
          <p id="tts-hint"></p>
          <label>読み上げる文章<textarea id="tts-text" rows="4" placeholder="こんにちは。今日はいい天気ですね。"></textarea></label>
          <label>話し方（任意）<textarea id="tts-instructions" rows="2" placeholder="ゆっくりと、静かなささやき声で。"></textarea></label>
          <button id="tts-generate" class="voice-primary"></button>
        </div>
        <div class="timeline" id="voice-timeline"><span id="elapsed"></span><input id="seek" type="range" aria-label="音声の再生位置" step="0.01" value="0" min="0"/><span id="duration"></span></div>
        <div class="transport-actions" id="voice-actions">
          <button id="voice-play" class="voice-primary"></button>
          ${button("voice-stop", "音声を停止", icon(Square, 15))}
          ${button("voice-loop", "音声のループ再生", icon(Repeat2, 17))}
        </div>
      </div>
      <div class="transport" id="mic-controls" hidden>
        <button id="mic-toggle" class="voice-primary"></button>
        <p>マイク音声は解析のみに使用し、録音・送信・スピーカー再生はしません。</p>
      </div>
      <p id="voice-error" role="alert" hidden></p>
      <div class="meters">
        <label>入力音量<meter id="voice-level" min="0" max="1"></meter></label>
        <label>口の開き<meter id="voice-open" min="0" max="1"></meter></label>
      </div>
    </section>
    <section class="sliders">
      ${slider("sensitivity", "入力感度", 50)}${slider("response", "反応速度", 50)}
    </section>
    <section class="sliders">
      ${toggle("gestures", "発話モーション")}${slider("gesture-gain", "連動の強さ", 100, 150)}
      <p>声の抑揚に合わせて眉・頬・視線や体が動きます。オフでも口と顎は連動します。</p>
    </section>`;

  let source: Source = "demo";
  let fileUrl = "",
    held = false;
  const repeat = { demo: true, file: false, mic: false, tts: false };
  const input = new VoiceInput(sync);
  const { player } = input;
  const file = $<HTMLInputElement>("audio-file");
  const endpoint = $<HTMLInputElement>("tts-endpoint");
  const restore = $<HTMLButtonElement>("tts-default");
  endpoint.value = defaultEndpoint;
  try {
    const saved = localStorage.getItem(endpointKey);
    if (saved && speechUrl(saved)) endpoint.value = saved;
  } catch {
    // Storage can be disabled by the browser.
  }
  const text = $<HTMLTextAreaElement>("tts-text");
  const instructions = $<HTMLTextAreaElement>("tts-instructions");
  const generate = $<HTMLButtonElement>("tts-generate");
  const seek = $<HTMLInputElement>("seek");
  const play = $<HTMLButtonElement>("voice-play");
  const cut = $("voice-cut");
  const mic = $("mic-toggle");
  const level = $<HTMLMeterElement>("voice-level");
  const opening = $<HTMLMeterElement>("voice-open");
  const status = $("voice-status");
  const error = $("voice-error");
  const elapsed = $("elapsed");
  const linked = $<HTMLInputElement>("gestures");
  const intensity = $<HTMLInputElement>("gesture-gain");
  player.preload = "metadata";

  function updateEndpoint() {
    const url = speechUrl(endpoint.value);
    endpoint.setAttribute("aria-invalid", String(!url));
    $("tts-hint").textContent = !url
      ? "認証情報・クエリ・フラグメントを含まない HTTP または HTTPS の URL を入力してください。"
      : url.startsWith("/")
        ? "文章と話し方をローカルの TTS サーバーに送信します。"
        : "文章と話し方を指定先に直接送信します。別のオリジンでは CORS の許可が必要です。";
    restore.disabled = input.generating || endpoint.value === defaultEndpoint;
    generate.disabled =
      !input.generating && (input.state === "starting" || !text.value.trim() || !url);
  }
  endpoint.oninput = updateEndpoint;
  function saveEndpoint() {
    if (!speechUrl(endpoint.value)) return;
    try {
      localStorage.setItem(endpointKey, endpoint.value.trim());
    } catch {
      // Keep the current selection for this session.
    }
  }
  endpoint.onchange = saveEndpoint;
  function restoreEndpoint() {
    endpoint.value = defaultEndpoint;
    updateEndpoint();
    saveEndpoint();
  }
  restore.onclick = restoreEndpoint;

  function timeline() {
    const position = player.currentTime;
    elapsed.textContent = time(position);
    seek.valueAsNumber = position;
    seek.style.setProperty("--value", `${(seek.valueAsNumber / Number(seek.max)) * 100}%`);
  }
  function sync() {
    const { state, generating } = input;
    const live = state === "playing",
      starting = state === "starting";
    const isMic = source === "mic";
    const isTts = source === "tts";
    cut.hidden = !live && !starting;
    cut.classList.toggle("recording", isMic);
    cut.querySelector("span")!.textContent = isMic
      ? "マイク停止"
      : generating
        ? "キャンセル"
        : "音声停止";
    status.textContent = {
      idle: "待機中",
      starting: generating ? "生成中" : isMic ? "許可待ち" : "準備中",
      playing: isMic ? "マイク ON" : "再生中",
      paused: "一時停止",
    }[state];
    status.classList.toggle("live", live);
    error.hidden = !input.error;
    error.textContent = input.error;
    $("transport").hidden = isMic;
    $("mic-controls").hidden = !isMic;
    mic.innerHTML = starting
      ? "キャンセル"
      : live
        ? icon(MicOff, 17) + "マイクをオフ"
        : icon(Mic, 17) + "マイクをオン";
    mic.classList.toggle("recording", live);
    $("demo-title").hidden = source !== "demo";
    $("pick-file").hidden = source !== "file";
    $("tts-controls").hidden = !isTts;
    $("voice-timeline").hidden = $("voice-actions").hidden =
      isTts && (!input.speechUrl || generating);
    endpoint.readOnly = text.readOnly = instructions.readOnly = generating;
    updateEndpoint();
    generate.innerHTML = generating
      ? icon(Square, 15) + "生成をキャンセル"
      : icon(Speech, 17) + "生成して再生";
    $("file-name").textContent = file.files?.[0]?.name ?? "音声ファイルを選択";
    play.disabled = starting || (source === "file" && !fileUrl);
    play.innerHTML = live
      ? icon(Pause, 15) + "一時停止"
      : icon(Play, 15) + (state === "paused" ? "再開" : "再生");
    pressed("voice-loop", player.loop);
    const duration = Number.isFinite(player.duration) ? player.duration : 0;
    seek.max = String(duration || 1);
    seek.disabled = !duration;
    $("duration").textContent = time(duration);
    timeline();
    if (!live) level.value = 0;
  }
  function stop() {
    held = false;
    input.stop();
  }
  function select(key: Source) {
    stop();
    source = key;
    for (const name of keys(sources)) pressed(`source-${name}`, name === key);
    player.loop = repeat[key];
    const url = { demo, file: fileUrl, tts: input.speechUrl, mic: "" }[key];
    if (url) player.src = url;
    else {
      player.removeAttribute("src");
      player.load();
    }
    sync();
  }
  for (const key of keys(sources))
    $("source-" + key).onclick = () => {
      if (source !== key) select(key);
    };
  $("pick-file").onclick = () => file.click();
  file.onchange = () => {
    const next = file.files?.[0];
    if (!next) return;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    fileUrl = URL.createObjectURL(next);
    select("file");
  };
  function start(request?: SpeechRequest) {
    held = false;
    resume();
    void input.start(request ?? (source === "mic" ? "mic" : "player"));
  }
  text.oninput = updateEndpoint;
  generate.onclick = () => {
    const cancel = input.generating;
    stop();
    if (!cancel)
      start({ input: text.value, instructions: instructions.value, endpoint: endpoint.value });
  };
  play.onclick = () => (input.state === "playing" ? input.pause() : start());
  mic.onclick = () => (input.state === "idle" ? start() : stop());
  cut.onclick = $("voice-stop").onclick = stop;
  $("voice-loop").onclick = () => {
    repeat[source] = player.loop = !player.loop;
    pressed("voice-loop", player.loop);
  };
  seek.oninput = () => {
    player.currentTime = seek.valueAsNumber;
    timeline();
  };
  function settings() {
    const sensitivity = $<HTMLInputElement>("sensitivity");
    input.gainDb = (sensitivity.valueAsNumber - 50) * 0.36;
    animator.speech.response = $<HTMLInputElement>("response").valueAsNumber / 100;
    intensity.disabled = !linked.checked;
    animator.speech.strength = linked.checked ? intensity.valueAsNumber / 100 : 0;
    for (const range of sliders) {
      range.previousElementSibling!.textContent = range.value + "%";
      range.style.setProperty("--value", `${(range.valueAsNumber / Number(range.max)) * 100}%`);
    }
  }
  const sliders = panel.querySelectorAll<HTMLInputElement>(".control input");
  for (const range of sliders) {
    range.oninput = settings;
    range.ondblclick = () => {
      range.value = range.defaultValue;
      settings();
    };
  }
  linked.onchange = settings;
  select("demo");
  settings();
  window.addEventListener("pagehide", (event) => {
    if (event.persisted) stop();
    else {
      input.dispose();
      if (fileUrl) URL.revokeObjectURL(fileUrl);
    }
  });
  return {
    input,
    stop,
    pause(value: boolean) {
      if (value) {
        held = source !== "mic" && input.state === "playing";
        input.pause();
      } else if (held) {
        held = false;
        void input.start("player");
      }
    },
    refresh() {
      if (panel.hidden) return;
      if (input.state === "playing" && source !== "mic") timeline();
      level.value = animator.speech.input?.level ?? 0;
      opening.value = animator.pose.ParamMouthOpenY;
    },
    reset() {
      if (fileUrl) URL.revokeObjectURL(fileUrl);
      fileUrl = file.value = "";
      input.clearSpeech();
      restoreEndpoint();
      text.value = instructions.value = "";
      repeat.demo = true;
      repeat.file = repeat.tts = false;
      linked.checked = true;
      for (const range of sliders) range.value = range.defaultValue;
      select("demo");
      settings();
    },
  };
}
