import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: "public",
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        studio: fileURLToPath(new URL("index.html", import.meta.url)),
        sky: fileURLToPath(new URL("sky.html", import.meta.url)),
        wildflowers: fileURLToPath(new URL("wildflowers.html", import.meta.url)),
        rain: fileURLToPath(new URL("rain.html", import.meta.url)),
        fireflies: fileURLToPath(new URL("fireflies.html", import.meta.url)),
        fog: fileURLToPath(new URL("fog.html", import.meta.url)),
        water: fileURLToPath(new URL("water.html", import.meta.url)),
        rocks: fileURLToPath(new URL("rocks.html", import.meta.url)),
        birds: fileURLToPath(new URL("birds.html", import.meta.url)),
      },
    },
  },
});
