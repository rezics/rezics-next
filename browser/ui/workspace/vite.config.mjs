import { copyFileSync } from "node:fs"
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
      output: {
        entryFileNames: "[name].js",
        chunkFileNames: "[name].js",
        assetFileNames: "[name][extname]",
      }
    },
  },
  plugins: [{
    name: "rezics-agent",
    writeBundle() {
      copyFileSync("../agent/worker.js", "dist/agent.js")
    }
  }],
})
