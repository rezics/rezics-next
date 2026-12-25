import { createRequire } from "node:module"

export const { chromium } = createRequire(new URL("../../apps/vault/package.json", import.meta.url))("playwright")

// Set language once at startup. Playwright's per-target locale override can
// trip V8's default-locale assertion when multiple bundled tabs share a process.
export function launchDesktop(profile, executablePath, { env, headless = true, viewport } = {}) {
  return chromium.launchPersistentContext(profile, {
    executablePath, env, headless, viewport, chromiumSandbox: true,
    ignoreDefaultArgs: [
      "--disable-extensions", "--disable-component-extensions-with-background-pages", "--test-type",
      "--enable-automation"
    ],
    args: ["--lang=en-US", "--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND"]
  })
}
