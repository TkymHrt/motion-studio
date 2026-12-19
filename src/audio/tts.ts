export const defaultEndpoint = "http://127.0.0.1:8080";

export interface SpeechRequest {
  input: string;
  instructions: string;
  endpoint: string;
}

export class SpeechError extends Error {}

export function speechUrl(endpoint: string) {
  const value = endpoint.trim();
  if (!/^https?:\/\//i.test(value) || /[?#]/.test(value)) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.username || url.password || url.port === "0") return null;

  const path = url.pathname.replace(/\/+$/, "");
  if (!path || path === "/v1/audio/speech") url.pathname = "/v1/audio/speech";
  else if (path.endsWith("/v1")) url.pathname = path + "/audio/speech";

  // Only loopback requests to the standard speech route go through Vite.
  if (
    url.protocol === "http:" &&
    ["127.0.0.1", "localhost"].includes(url.hostname) &&
    url.pathname === "/v1/audio/speech"
  ) {
    return url.port === "8080" ? url.pathname : `${url.pathname}?port=${url.port || "80"}`;
  }
  return url.href;
}

export async function synthesize(
  { input, instructions, endpoint }: SpeechRequest,
  signal: AbortSignal,
) {
  const url = speechUrl(endpoint);
  if (!url) throw new SpeechError("接続先に HTTP または HTTPS の URL を入力してください。");
  // WAV carries the server's sample rate and works with the same player as local files.
  const response = await fetch(url, {
    method: "POST",
    credentials: "omit",
    redirect: "error",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      input: input.trim(),
      instructions: instructions.trim() || undefined,
      response_format: "wav",
    }),
    signal,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const message = body?.error?.message;
    if (typeof message === "string" && message)
      throw new SpeechError(`TTS（${response.status}）${message}`);
    throw new SpeechError(
      `TTS（${response.status}）接続先と音声サーバーの起動状態を確認してください。`,
    );
  }
  if (!response.headers.get("content-type")?.startsWith("audio/"))
    throw new SpeechError("TTS から音声を取得できません。接続先を確認してください。");
  const clip = await response.blob();
  if (!clip.size) throw new SpeechError("TTS から空の音声が返されました。");
  return clip;
}
