import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { VoiceInput } from "./input.ts";
import { defaultEndpoint, speechUrl, SpeechError, synthesize } from "./tts.ts";

const request = { input: "こんにちは。", instructions: "ゆっくりと。", endpoint: defaultEndpoint };
const wav = () => new Response("RIFF", { headers: { "Content-Type": "audio/wav" } });

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("TTS", () => {
  it.each([
    ["http://localhost:9100/", "/v1/audio/speech?port=9100"],
    ["http://localhost:8080/v1/audio/speech/", "/v1/audio/speech"],
    ["http://127.0.0.1:9000/v1/audio/speech", "/v1/audio/speech?port=9000"],
    ["https://voice.example/v1/", "https://voice.example/v1/audio/speech"],
    ["http://192.168.1.2:8080", "http://192.168.1.2:8080/v1/audio/speech"],
    ["https://voice.example/custom", "https://voice.example/custom"],
  ])("resolves %s for speech synthesis", (endpoint, expected) => {
    expect(speechUrl(endpoint)).toBe(expected);
  });

  it.each([
    "",
    "file:///test",
    "http://localhost:99999",
    "https://user:pass@voice.example",
    "https://voice.example/?key=test",
  ])("rejects %s before sending text", async (endpoint) => {
    const post = vi.spyOn(globalThis, "fetch");
    await expect(
      synthesize({ ...request, endpoint }, new AbortController().signal),
    ).rejects.toThrow(SpeechError);
    expect(post).not.toHaveBeenCalled();
  });

  it("requests WAV with the server's default voice and optional instructions", async () => {
    const post = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(wav())
      .mockResolvedValueOnce(wav());
    const { signal } = new AbortController();
    const clip = await synthesize(request, signal);
    expect(clip.type).toBe("audio/wav");
    expect(await clip.text()).toBe("RIFF");
    expect(post).toHaveBeenCalledWith(
      "/v1/audio/speech",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: request.input,
          instructions: request.instructions,
          response_format: "wav",
        }),
        signal,
      }),
    );
    await synthesize({ ...request, instructions: "  " }, signal);
    expect(post.mock.calls[1][1]?.body).toBe(
      JSON.stringify({ input: request.input, response_format: "wav" }),
    );
  });

  it("reports API errors and rejects HTML fallbacks and empty audio", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        Response.json({ error: { message: "Text too long" } }, { status: 400 }),
      )
      .mockResolvedValueOnce(new Response("<html>"))
      .mockResolvedValueOnce(new Response(null, { headers: { "Content-Type": "audio/wav" } }));
    const generate = () => synthesize(request, new AbortController().signal);
    await expect(generate()).rejects.toThrow("Text too long");
    await expect(generate()).rejects.toThrow(SpeechError);
    await expect(generate()).rejects.toThrow(SpeechError);
  });

  it("does not play a late response after stopping or changing the source", async () => {
    const play = vi.fn();
    vi.stubGlobal(
      "Audio",
      class {
        play = play;
        pause() {}
      },
    );
    vi.stubGlobal(
      "AudioContext",
      class {
        createMediaElementSource() {
          return { connect() {} };
        }
        resume() {}
        suspend() {}
      },
    );
    const post = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(wav());
    const input = new VoiceInput(vi.fn());
    const pending = input.start(request);
    expect(input.generating).toBe(true);
    input.stop();
    expect(post.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await pending;
    expect(play).not.toHaveBeenCalled();
    expect(input.speechUrl).toBe("");
    expect(input.state).toBe("idle");
    expect(input.error).toBe("");
  });
});
