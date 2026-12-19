import { SpeechAnalysis } from "./analysis.ts";

class VoiceGraph {
  readonly context = new AudioContext({ latencyHint: "interactive" });
  readonly samples = new Float32Array(this.context.sampleRate > 60000 ? 2048 : 1024);
  readonly bins = new Float32Array(this.samples.length / 2);
  private readonly playback;
  private tap?: AudioNode;
  analyser?: AnalyserNode;

  constructor(player: HTMLAudioElement) {
    this.playback = this.context.createMediaElementSource(player);
    this.playback.connect(this.context.destination);
  }

  listen(microphone?: MediaStreamAudioSourceNode) {
    // Both IIR history and the analyser window survive context suspension.
    // Scope them to the current source; keep the context and buffers reusable.
    const filter = this.context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 95;
    const analyser = this.context.createAnalyser();
    analyser.fftSize = this.samples.length;
    analyser.smoothingTimeConstant = 0;
    filter.connect(analyser);
    if (microphone) microphone.connect(filter);
    else this.tap = this.playback.connect(filter);
    this.analyser = analyser;
  }

  suspend() {
    if (this.tap) this.playback.disconnect(this.tap);
    this.tap = undefined;
    this.analyser = undefined;
    void this.context.suspend();
  }
}

function release(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

/** One streaming media element and at most one live microphone per studio. */
export class VoiceInput {
  readonly player = new Audio();
  gainDb = 0;
  private audio?: VoiceGraph;
  private microphone?: MediaStreamAudioSourceNode;
  private readonly analysis = new SpeechAnalysis();
  private session = 0;
  private notify: () => void;
  state: "idle" | "starting" | "playing" | "paused" = "idle";
  error = "";

  constructor(notify: () => void) {
    this.notify = notify;
    this.player.onended = () => this.stop();
    this.player.onerror = () => this.stop("音声を読み込めません。別のファイルを選んでください。");
    this.player.onloadedmetadata = notify;
  }

  async start(mic: boolean, devices: Pick<MediaDevices, "getUserMedia"> = navigator.mediaDevices) {
    if (this.state === "starting" || this.state === "playing") return;
    if (mic && !devices?.getUserMedia) {
      this.stop("マイクには HTTPS または localhost が必要です。");
      return;
    }
    const id = ++this.session;
    this.state = "starting";
    this.error = "";
    this.notify();
    try {
      const audio = (this.audio ??= new VoiceGraph(this.player));
      if (mic) {
        await audio.context.resume();
        if (id !== this.session) return;
        const stream = await devices.getUserMedia({
          audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true },
        });
        // Permission may arrive after Stop, a source change, or a second request.
        if (id !== this.session) return release(stream);
        try {
          this.microphone = audio.context.createMediaStreamSource(stream);
        } catch (error) {
          release(stream);
          throw error;
        }
        for (const track of stream.getAudioTracks())
          track.onended = () => this.stop("マイクが切断されました。");
      } else {
        // Start both inside the user gesture, including on mobile Safari.
        await Promise.all([audio.context.resume(), this.player.play()]);
        if (id !== this.session) return;
      }
      audio.listen(this.microphone);
      this.analysis.reset();
      this.state = "playing";
      this.notify();
    } catch (error) {
      if (id !== this.session) return;
      if (!mic) this.stop("再生できません。音声形式を確認してください。");
      else if (error instanceof DOMException && error.name === "NotAllowedError")
        this.stop("マイクの使用を許可してから、もう一度お試しください。");
      else this.stop("マイクを開始できません。接続と使用状況を確認してください。");
    }
  }

  sample(dt: number) {
    if (!this.audio?.analyser) return null;
    const { samples, bins, context } = this.audio;
    this.audio.analyser.getFloatTimeDomainData(samples);
    this.audio.analyser.getFloatFrequencyData(bins);
    return this.analysis.sample(
      samples,
      bins,
      context.sampleRate / samples.length,
      dt,
      this.gainDb,
    );
  }

  pause() {
    if (this.microphone || this.state === "starting") return this.stop();
    if (this.state !== "playing") return;
    this.player.pause();
    this.audio!.suspend();
    this.state = "paused";
    this.notify();
  }

  stop(message = "") {
    this.session++;
    if (this.microphone) {
      const stream = this.microphone.mediaStream;
      for (const track of stream.getAudioTracks()) track.onended = null;
      this.microphone.disconnect();
      release(stream);
      this.microphone = undefined;
    }
    this.player.pause();
    if (this.player.currentTime) this.player.currentTime = 0;
    if (this.state === "playing" || this.state === "starting") this.audio?.suspend();
    this.state = "idle";
    this.error = message;
    this.notify();
  }

  dispose() {
    this.stop();
    void this.audio?.context.close();
  }
}
