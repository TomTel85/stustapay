import { defineConfig } from "i18next-cli";

export default defineConfig({
  locales: ["en", "de"],
  extract: {
    input: ["src/**/*.{ts,tsx}"],
    output: "src/assets/locales/{{language}}/{{namespace}}.json",
    removeUnusedKeys: false,
  },
});
