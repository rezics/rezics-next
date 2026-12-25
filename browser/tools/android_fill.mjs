// Only fixed action names cross the pipe to the native UI driver.
import assert from "node:assert/strict"
import { createRequire } from "node:module"
import {
  account, button, click, dialog, field, onboard, secret, title, unlock
} from "../../apps/vault/acceptance/actors.mjs"
import { dismissKeyboard } from "./android_ui.mjs"

const require = createRequire(new URL("../../apps/vault/package.json", import.meta.url))
const { chromium } = require("playwright")
const [, , port, workspace, vault] = process.argv
const site = "https://login.example.invalid/signin"
const other = "https://other.example.invalid/signin"
let stage = "attach"

async function seed(home) {
  const [page] = await Promise.all([home.context().waitForEvent("page"), click(home, "Vault passwords")])
  await page.waitForURL(vault)
  await dismissKeyboard(page)
  await onboard(page)
  assert.equal(await button(page, "Dismiss").count(), 0)
  await click(page, "New item")
  const form = dialog(page)
  await field(form, "Title").fill(title)
  // A native menu return must focus the same editor, even with another
  // Vault task open in front of it. The menu grants no site access.
  stage = "manager"
  const started = await page.evaluate(() => performance.timeOrigin)
  const destination = vault + "#authenticator"
  const [codes] = await Promise.all([
    page.context().waitForEvent("page"),
    page.evaluate(async url => { await chrome.tabs.create({ url, active: true }) }, destination)
  ])
  await codes.waitForURL(destination)
  // Android can keep the previous renderer visible during the tab animation.
  // Verify actual native selection, including the original tab identity.
  async function selected(tab) {
    const until = Date.now() + 45000
    while (Date.now() < until) {
      if (await tab.evaluate(async () => (await chrome.tabs.getCurrent()).active)) return
      await tab.waitForTimeout(150)
    }
    throw Error("The expected tab did not become active")
  }
  await selected(codes)
  assert.ok(!(await page.evaluate(async () => (await chrome.tabs.getCurrent()).active)))
  console.log("workspace")
  await selected(home)
  console.log(stage)
  await selected(page)
  assert.equal(await page.evaluate(() => performance.timeOrigin), started)
  assert.equal(codes.url(), destination)
  assert.equal(page.context().pages().length, 3)
  assert.ok((await field(form, "Title").inputValue()) === title)
  await codes.close()
  await field(form, "Username or email").fill(account)
  await field(form, "Secret").fill(secret)
  await field(form, "Website or host").fill(site)
  await click(form, "Save")
  await page.getByRole("heading", { name: title, exact: true }).waitFor()
  await page.close()
}

async function exercise(context) {
  context.setDefaultTimeout(25000)
  assert.equal(context.pages().length, 1)
  const [home] = context.pages()
  await home.waitForURL(workspace)
  await context.setOffline(true)
  let submissions = 0
  await context.route(/^https?:/, route => {
    const req = route.request()
    if (req.method() === "POST") submissions++
    if (req.method() !== "GET" || ![site, other].includes(req.url())) return route.abort()
    return route.fulfill({
      contentType: "text/html",
      body: '<meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<form method="post" action="/session">' +
        '<label>Email<input type="email" autocomplete="username"></label>' +
        '<label>Password<input type="password" autocomplete="current-password"></label>' +
        '<button>Sign in</button></form>'
    })
  })

  stage = "local profile"
  await seed(home)
  const login = await context.newPage()
  const username = login.locator("input[type=email]")
  const password = login.locator("input[type=password]")
  async function empty() {
    assert.ok((await username.inputValue()) === "" && (await password.inputValue()) === "")
    assert.equal(submissions, 0)
  }

  let manager
  async function activate(url, phase) {
    stage = phase
    await login.goto(url)
    // Android requires the actual foreground tab for the native action.
    await home.evaluate(async url => {
      const matches = (await chrome.tabs.query({})).filter(tab => tab.url === url)
      if (matches.length !== 1) throw Error("Expected one fixture tab")
      await chrome.tabs.update(matches[0].id, { active: true })
    }, url)
    await empty()
    if (!manager) {
      const opening = context.waitForEvent("page", { timeout: 60000 })
      console.log(phase)
      manager = await opening
      await manager.waitForURL(vault)
      await dismissKeyboard(manager)
      await field(manager, "Master password").waitFor()
      await unlock(manager)
    } else {
      console.log(phase)
    }
    await button(manager, "Dismiss").waitFor({ timeout: 60000 })
    assert.equal(context.pages().filter(page => page.url() === vault).length, 1)
    assert.ok(await manager.evaluate(async () => (await chrome.tabs.getCurrent()).active))
  }

  await activate(other, "other")
  const choices = manager.getByRole("button", { name: /^(Review login|Choose a login)/ })
  await manager.getByText(/No matching login/).waitFor()
  assert.equal(await choices.count(), 0)
  await empty()
  await click(manager, "Dismiss")

  await activate(site, "block")
  await manager.getByText(/Vault cannot access this page/).waitFor()
  assert.equal(await choices.count(), 0)
  await empty()
  await click(manager, "Dismiss")

  await activate(site, "reload")
  const fill = button(dialog(manager), "Fill login")
  await click(manager, "Review login")
  await fill.waitFor()
  await empty()
  stage = "document change"
  await login.reload()
  await manager.getByText(/page changed or the request expired/).waitFor()
  assert.equal(await fill.count(), 0)
  await empty()
  await click(manager, "Dismiss")

  await activate(site, "confirm")
  await click(manager, "Review login")
  await fill.waitFor()
  await empty()
  await fill.click()
  await login.waitForFunction(() => document.querySelector("input[type=password]").value.length > 0)
  assert.ok((await username.inputValue()) === account && (await password.inputValue()) === secret)
  assert.equal(login.url(), site)
  assert.equal(submissions, 0)
  await login.close()
  await click(manager, "Lock")
  await field(manager, "Master password").waitFor()
  await manager.close()
  assert.equal(context.pages().length, 1)
  await home.bringToFront()
}

const deadline = setTimeout(() => process.exit(1), 240000)
try {
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, {
    noDefaults: true, timeout: 20000
  })
  try {
    const [context] = browser.contexts()
    try {
      await exercise(context)
    } finally {
      await context.setOffline(false)
    }
  } finally {
    await browser.close()
  }
  console.log("verified")
} catch {
  // Playwright errors may include field values.
  console.error("Android Vault check failed during " + stage)
  process.exitCode = 1
} finally {
  clearTimeout(deadline)
}
