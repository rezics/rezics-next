// Keep the random credentials in one process across three browser launches.
// Only local port numbers and typed outcomes cross the controller pipes.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import { createInterface } from "node:readline"
import { dismissKeyboard } from "./android_ui.mjs"
import { checkAccount } from "./upgrade_account.mjs"
import {
  button, click, dialog, field, onboard, restored, save, shown, title, unlock
} from "../../apps/vault/acceptance/actors.mjs"

const require = createRequire(new URL("../../apps/vault/package.json", import.meta.url))
const { chromium } = require("playwright")
const [, , workspace, vault] = process.argv
const label = "Upgrade journal"
let stage = "setup"

async function open(page, name, url) {
  const [tab] = await Promise.all([
    page.context().waitForEvent("page"),
    click(page, name)
  ])
  await tab.waitForURL(url)
  await dismissKeyboard(tab)
  return tab
}

// The signed baseline can predate the Workspace password manager label.
async function openPasswords(page, step) {
  if (step === "candidate") return open(page, "Vault passwords", vault)
  const entry = page.getByRole("button", { name: /^Vault( passwords)?$/ })
  await entry.waitFor()
  return open(page, (await entry.getAttribute("aria-label")) ?? "Vault", vault)
}

async function inspect(page, step) {
  if (step === "seed") {
    stage = "workspace"
    await click(page, "Pin site")
    await field(dialog(page), "Address").fill("https://journal.example.invalid/review")
    await field(dialog(page), "Name").fill(label)
    await click(dialog(page), "Pin site")
    await shown(page, label)
    stage = "vault"
    const manager = await openPasswords(page, step)
    await onboard(manager)
    await save(manager, title)
    await manager.close()
    return
  }

  stage = "workspace"
  await shown(page, label)
  await button(page, "Ask REZICS").waitFor()
  stage = "account"
  const account = await checkAccount(page.context(), () => open(page, "REZICS Account", vault + "#account"))
  await account.close()
  stage = "vault"
  const manager = await openPasswords(page, step)
  await field(manager, "Master password").waitFor()
  assert.equal(await manager.getByText(title, { exact: true }).count(), 0)
  await unlock(manager)
  await restored(manager)
  if (step === "candidate") {
    await click(manager, "Lock")
    await field(manager, "Master password").waitFor()
  }
  await manager.close()
}

async function session(port, step) {
  stage = "attach"
  assert.match(port, /^\d+$/)
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
    noDefaults: true, timeout: 20000
  })
  try {
    const [context] = browser.contexts()
    await context.setOffline(true)
    context.setDefaultTimeout(30000)
    assert.equal(context.pages().length, 1)
    const [page] = context.pages()
    await page.waitForURL(workspace)
    await dismissKeyboard(page)
    await inspect(page, step)
    stage = "cleanup"
    assert.equal(context.pages().length, 1)
    await page.bringToFront()
  } finally {
    await browser.close()
  }
}

const steps = ["seed", "baseline", "candidate"]
const input = createInterface({ input: process.stdin })
for await (const port of input) {
  const step = steps.shift()
  if (!step) break
  const timer = setTimeout(() => process.exit(1), 150000)
  try {
    await session(port, step)
    console.log("ok")
  } catch (error) {
    // Never print a Playwright call log, form values or page contents.
    const location = error.stack?.match(/android_upgrade\.mjs:\d+(:\d+)?/)?.[0]
    console.error("Android upgrade stopped at", step, stage, error.name, location ?? "")
    if (step === "candidate" && ["workspace", "account", "vault"].includes(stage)
        && ["TimeoutError", "AssertionError"].includes(error.name)) console.log(stage)
    else process.exitCode = 1
    process.stdin.destroy()
    break
  } finally {
    clearTimeout(timer)
  }
}
