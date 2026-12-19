import { request } from "node:http";
import { defineConfig, type Connect } from "vite-plus";

// Allow a per-request port, but never relay to an arbitrary host or API path.
const localSpeech: Connect.NextHandleFunction = (req, res, next) => {
  const route = /^\/v1\/audio\/speech(?:\?port=(\d{1,5}))?$/.exec(req.url ?? "");
  if (!route) return next();
  const port = Number(route[1] ?? 8080);
  const { origin, host } = req.headers;
  if (
    !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress ?? "") ||
    !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host ?? "") ||
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json" ||
    (origin && origin !== `http://${host}` && origin !== `https://${host}`) ||
    !port ||
    port > 65535 ||
    port === req.socket.localPort
  ) {
    res.writeHead(403).end();
    return;
  }
  const upstream = request(
    {
      hostname: "127.0.0.1",
      port,
      method: "POST",
      path: "/v1/audio/speech",
      headers: { "Content-Type": "application/json" },
    },
    (response) => {
      res.writeHead(response.statusCode ?? 502, {
        "Content-Type": response.headers["content-type"] ?? "application/octet-stream",
      });
      response.on("error", () => res.destroy());
      response.pipe(res);
    },
  );
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502).end();
    else res.destroy();
  });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
};

export default defineConfig({
  // Only this subtree is public. Vite copies publicDir even for Git-ignored files.
  publicDir: "public/app",
  plugins: [
    {
      name: "local-speech",
      configureServer(server) {
        server.middlewares.use(localSpeech);
      },
      configurePreviewServer(server) {
        server.middlewares.use(localSpeech);
      },
    },
  ],
  staged: {
    "*": "vp check --fix",
  },
  fmt: {},
  lint: {
    jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
    rules: { "vite-plus/prefer-vite-plus-imports": "error" },
    options: { typeAware: true, typeCheck: true },
  },
});
