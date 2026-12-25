import assert from "node:assert/strict"
import { mkdirSync } from "node:fs"
import { once } from "node:events"
import { createInterface } from "node:readline"
import { checkAccount } from "./upgrade_account.mjs"
import {
  button, click, dialog, field, onboard, restored, save, shown, title, unlock
} from "../../apps/vault/acceptance/actors.mjs"

import { launchDesktop } from "./desktop_session.mjs"

const [, , profile, previous, previousTag, current, currentTag, release] = process.argv
const installed = release === "--installed"
const label = "Upgrade journal"
let stage = "baseline"

// Account, Authenticator and Passwords share one bundled page. A singleton
// match that ignores the fragment can replace a different task or reload a draft.
async function checkSettingsAndLock(manager) {
  const context = manager.context()
  const settings = await context.newPage()
  const codes = await context.newPage()
  const destination = new URL("#authenticator", manager.url()).href
  await codes.goto("chrome://vault/")
  await codes.evaluate(() => { location.hash = "authenticator" })
  await codes.waitForURL(destination)
  const opened = context.pages().length
  const documentStart = await manager.evaluate(() => performance.timeOrigin)
  for (const [path, control] of [["autofill", "#passwordManagerButton"], ["people", "#sync-setup"]]) {
    await settings.bringToFront()
    await settings.goto("chrome://settings/" + path)
    await settings.locator(control).click()
    await manager.waitForFunction(() => !document.hidden)
    assert.equal(codes.url(), destination)
    assert.equal(context.pages().length, opened)
    assert.equal(await manager.evaluate(() => performance.timeOrigin), documentStart)
  }
  await settings.close()

  // Manual lock applies to every Vault tab, but unlocking one must not
  // restore a sibling's session. Exercise both directions on the upgraded data.
  await codes.bringToFront()
  await unlock(codes)
  await click(codes, "Lock")
  await manager.bringToFront()
  await field(manager, "Master password").waitFor()
  assert.equal(await manager.getByText(title, { exact: true }).count(), 0)
  await unlock(manager)
  await restored(manager)
  await codes.bringToFront()
  await unlock(codes)
  await manager.bringToFront()
  await manager.getByRole("button", { name: /^Vault profile ·/ }).click()
  await click(dialog(manager), "Lock Vault")
  await field(manager, "Master password").waitFor()
  await codes.bringToFront()
  await field(codes, "Master password").waitFor()
  await codes.close()
}

async function run(executablePath, tag, inspect) {
  const context = await launchDesktop(profile, executablePath)
  try {
    assert.equal(context.browser().version(), tag)
    await context.setOffline(true)
    context.setDefaultTimeout(30000)
    const page = await context.newPage()
    await inspect(page)
  } finally {
    await context.close()
  }
}

try {
  // Refuse any existing profile, even if called outside the Python launcher.
  mkdirSync(profile, { mode: 0o700 })
  // Seed through the real UI. Only a baseline which can restore its own
  // locked Vault and pin can establish an upgrade regression.
  await run(previous, previousTag, async page => {
    await page.goto("chrome://newtab/")
    await click(page, "Pin site")
    await field(dialog(page), "Address").fill("https://journal.example.invalid/review")
    await field(dialog(page), "Name").fill(label)
    await click(dialog(page), "Pin site")
    await shown(page, label)
    await page.goto("chrome://vault/")
    await onboard(page)
    await save(page, title)
  })

  async function inspect(page, check) {
    if (check) {
      // DevTools reports the engine. Check the native product separately, after
      // the upgrade, so the baseline can use a different About layout.
      stage = "version"
      await page.goto("chrome://version/")
      assert.equal(await page.locator("#product").innerText(), "REZICS Browser")
      const product = await page.locator("#product-version").innerText()
      if (installed) assert.match(product, /^\d+\.\d+\.\d+$/)
      else assert.equal(product, release)
      assert.ok((await page.locator("#copy-content").innerText()).includes(currentTag))
    }
    if (installed) {
      stage = "credits"
      await page.goto("chrome://credits/")
      const html = await page.content()
      assert.ok(html.includes("https://crates.io/crates/anyhow"))
      assert.ok(html.includes("https://github.com/google/brotli"))
    }
    if (check) stage = "workspace"
    await page.goto("chrome://newtab/")
    await shown(page, label)
    await button(page, "Ask REZICS").waitFor()
    if (check) stage = "account"
    await checkAccount(page.context(), async () => {
      await page.goto("chrome://settings/rezicsAccount", { waitUntil: "commit" })
      return page
    })
    if (check) stage = "vault"
    await page.goto("chrome://vault/")
    await field(page, "Master password").waitFor()
    assert.equal(await page.getByText(title, { exact: true }).count(), 0)
    await unlock(page)
    await restored(page)
    // Exit the baseline while unlocked. The candidate must require a new unlock.
    if (check) {
      await checkSettingsAndLock(page)
      stage = "shutdown"
    }
  }

  await run(previous, previousTag, page => inspect(page, false))
  if (installed) {
    // Let the package manager replace the browser only after both baseline
    // sessions have closed. Keep the synthetic Vault credentials in this process.
    stage = "installation"
    const input = createInterface({ input: process.stdin })
    const next = once(input, "line")
    console.log("closed")
    const [reply] = await next
    input.close()
    assert.equal(reply, "installed")
  }
  stage = "launch"
  await run(current, currentTag, page => inspect(page, true))
  console.log("upgraded")
} catch (error) {
  // A Playwright call log can include input values. Keep diagnostics to
  // the stage, exception class and code location in the qualification flow.
  const location = error.stack?.match(/desktop_upgrade\.mjs:\d+(:\d+)?/)?.[0]
  console.error("Desktop upgrade stopped at", stage, error.name, location ?? "")
  if (["workspace", "account", "vault", "credits"].includes(stage)) console.log(stage)
  else process.exitCode = 1
}
