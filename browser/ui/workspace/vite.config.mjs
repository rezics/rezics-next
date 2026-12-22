import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"

const modules = fileURLToPath(new URL("node_modules/", import.meta.url))

export default defineConfig({
  base: "./",
  resolve: {
    // The remote tab ships inside this extension and shares its dependency lock.
    dedupe: ["react", "react-dom", "lucide-react"],
    alias: { "@xterm": modules + "@xterm" },
  },
  build: {
    target: "esnext",
    modulePreload: false,
    rolldownOptions: {
      input: { index: "index.html", assistant: "assistant.html", agent: "../agent/worker.js" },
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      }
    },
  },
})
