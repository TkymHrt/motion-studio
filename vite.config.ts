import { defineConfig } from "vite-plus";

export default defineConfig({
  // Only this subtree is public. Vite copies publicDir even for Git-ignored files.
  publicDir: "public/app",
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
