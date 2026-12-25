// Exercise the bundled reader with a synthetic source and model. Only the
// Chromium site permission prompts require interaction with the operator.
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { createRequire } from "node:module"
import { resolve } from "node:path"

const { chromium } = createRequire(new URL("../../apps/vault/package.json", import.meta.url))("playwright")
const url = "https://notes.example.invalid/survey"
const model = "http://127.0.0.1:11434/api/"

async function exercise(ctx, android, restarted) {
  const prompts = []
  await ctx.setOffline(true)
  await ctx.route(/^https?:/, async route => {
    const request = route.request()
    if (request.url() === url) return route.fulfill({ contentType: "text/html", body:
      '<h1>Morning survey</h1><p>14 sparrows</p><input autocomplete="section-delivery shipping postal-code">' +
      '<form>Private draft</form><output>Private output</output><div id="checkout"></div>'
    })
    if (request.url() === model + "tags") return route.fulfill({ json: { models: [{ name: "fixture" }] } })
    if (request.url() === model + "chat") {
      prompts.push(request.postDataJSON())
      return route.fulfill({ json: { message: { role: "assistant", content: "Fourteen [1]" }, done: true } })
    }
    return route.abort()
  })

  const [workspace] = ctx.pages()
  if (android) {
    assert.equal(ctx.pages().length, 1)
    await workspace.addLocatorHandler(workspace.locator("input:focus, textarea:focus"), async field => {
      await field.blur()
      await workspace.waitForFunction(() => visualViewport.height >= innerHeight - 1)
    })
  } else {
    await workspace.goto("chrome://newtab/")
  }
  const reader = workspace.locator(".reader")
  const button = name => reader.getByRole("button", { name, exact: true })
  const origins = () => workspace.evaluate(async () => (await chrome.permissions.getAll()).origins)
  assert.deepEqual(await origins(), [])
  const confirmHost = async host => {
    if (!android) return
    const dialog = workspace.getByRole("dialog", { name: "Review site access" })
    await dialog.getByText(host, { exact: true }).waitFor()
    await dialog.getByRole("button", { name: "Continue", exact: true }).click()
  }
  if (restarted) {
    await workspace.getByRole("button", { name: "Agents", exact: true }).click()
    return denyModel()
  }

  const source = await ctx.newPage()
  await source.goto(url)
  await workspace.bringToFront()
  if (android) {
    // A debugger focus change alone need not select the tab on the device.
    await workspace.evaluate(async () => {
      const current = await chrome.tabs.getCurrent()
      await chrome.tabs.update(current.id, { active: true })
    })
  }
  const review = button("Preview text")
  const send = button("Send to fixture")
  const error = reader.getByRole("alert")
  const followUp = reader.getByRole("textbox", { name: "Follow-up question" })
  await workspace.getByRole("button", { name: "Agents", exact: true }).click()
  await reader.getByRole("combobox", { name: "Open page 1" }).selectOption({ label: url })
  if (android) {
    await button("Find models").click()
    const dialog = workspace.getByRole("dialog", { name: "Review site access" })
    await dialog.getByRole("button", { name: "Cancel" }).click()
    await dialog.waitFor({ state: "hidden" })
    assert.deepEqual(await origins(), [])
  }
  await button("Find models").click()
  await confirmHost("http://127.0.0.1")
  console.log("Allow 127.0.0.1 for the intercepted model request.")
  await reader.getByRole("combobox", { name: "Model", exact: true }).waitFor({ timeout: 90000 })
  await review.click()
  await confirmHost("https://notes.example.invalid")
  console.log("Allow notes.example.invalid for the synthetic survey.")
  await send.waitFor({ timeout: 90000 })
  assert.equal(await reader.locator(".source-preview pre").innerText(), "Morning survey\n14 sparrows")
  await source.evaluate(() => {
    const card = document.createElement("input")
    card.autocomplete = "section-cart billing CC-NUMBER"
    document.querySelector("#checkout").append(card)
  })
  await send.click()
  await error.or(followUp).waitFor()
  assert.equal(prompts.length, 0)
  await review.waitFor()
  assert.match(await error.innerText(), /Cannot share/)
  assert.equal(await reader.locator(".source-preview").count(), 0)
  await source.evaluate(() => {
    const host = document.querySelector("#checkout")
    host.replaceChildren()
    const child = document.createElement("section")
    host.attachShadow({ mode: "closed" }).append(child)
    const code = document.createElement("input")
    code.autocomplete = "one-time-code"
    child.attachShadow({ mode: "open" }).append(code)
  })
  await review.click()
  await error.or(send).waitFor()
  assert.equal(await send.count(), 0)
  assert.match(await error.innerText(), /Cannot share/)
  await source.evaluate(() => document.querySelector("#checkout").remove())
  await review.click()
  await send.click()
  await followUp.waitFor()
  assert.equal(prompts.length, 1)
  const message = JSON.parse(prompts[0].messages.at(-1).content)
  assert.deepEqual(message.sources, [{ number: 1, text: "Morning survey\n14 sparrows" }])
  await source.evaluate(() => {
    const login = document.createElement("input")
    login.autocomplete = "username webauthn"
    document.body.append(login)
  })
  await followUp.fill("When?")
  await button("Send follow-up to fixture").click()
  await review.waitFor()
  assert.equal(await followUp.count(), 0)
  assert.equal(prompts.length, 1)
  console.log("Verified field checks before preview, disclosure and follow-up. One reviewed request reached the model.")
  await source.close()
  await button("Site access · 2").click()
  const grants = workspace.getByRole("dialog", { name: "Site access" })
  const boxes = grants.getByRole("checkbox")
  await boxes.first().waitFor()
  assert.equal(await boxes.count(), 2)
  await boxes.first().click()
  await boxes.last().click()
  await grants.getByRole("button", { name: "Revoke (2)" }).click()
  await grants.getByText("Revoked access for 2 sites.").waitFor()
  await grants.getByRole("button", { name: "Close" }).click()
  await grants.waitFor({ state: "hidden" })
  await button("Site access · 0").waitFor()
  assert.deepEqual(await origins(), [])
  if (!android) await denyModel()

  async function denyModel() {
    await button("Find models").click()
    await confirmHost("http://127.0.0.1")
    console.log("Deny the new request for 127.0.0.1.")
    const denied = reader.getByText("Local model access declined.", { exact: true })
    await denied.or(reader.getByRole("combobox", { name: "Model", exact: true })).waitFor({ timeout: 90000 })
    assert.equal(await denied.isVisible(), true)
    assert.deepEqual(await origins(), [])
    console.log("Revoked both sites and verified that an old grant cannot restore access.")
  }
}

async function desktop(binary) {
  if (!binary) throw Error("Pass the path to the browser executable.")
  await mkdir(resolve(".temp"), { recursive: true })
  const root = await mkdtemp(resolve(".temp/reader-"))
  let ctx
  try {
    ctx = await chromium.launchPersistentContext(root, {
      executablePath: resolve(binary), chromiumSandbox: true, headless: false, locale: "en-US", viewport: null,
      env: { ...process.env, TMPDIR: root },
      ignoreDefaultArgs: ["--disable-extensions", "--disable-component-extensions-with-background-pages",
        "--enable-automation", "--test-type"],
      args: ["--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND"],
    })
    await exercise(ctx, false, false)
  } finally {
    await ctx?.close()
    await rm(root, { recursive: true, force: true })
  }
}

const [, , target, port, phase] = process.argv
if (target === "--android") {
  assert.match(port, /^\d{1,5}$/)
  assert.ok(["review", "restart"].includes(phase))
  const browser = await chromium.connectOverCDP("http://127.0.0.1:" + port, { noDefaults: true, timeout: 15000 })
  const [ctx] = browser.contexts()
  try {
    await exercise(ctx, true, phase === "restart")
  } finally {
    await ctx?.setOffline(false)
    await browser.close()
  }
} else {
  await desktop(target)
}
