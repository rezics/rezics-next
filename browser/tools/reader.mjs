// Exercise the bundled reader with a synthetic source and model. Only the
// Chromium site permission prompts require interaction with the operator.
import assert from "node:assert/strict"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { createRequire } from "node:module"
import { resolve } from "node:path"

const { chromium } = createRequire(new URL("../../apps/vault/package.json", import.meta.url))("playwright")
const binary = process.argv[2]
if (!binary) throw Error("Pass the path to the browser executable.")
await mkdir(resolve(".temp"), { recursive: true })
const root = await mkdtemp(resolve(".temp/reader-"))
const url = "https://notes.example.invalid/survey"
const model = "http://127.0.0.1:11434/api/"
const prompts = []
let ctx
try {
  ctx = await chromium.launchPersistentContext(root, {
    executablePath: resolve(binary), chromiumSandbox: true, headless: false, locale: "en-US", viewport: null,
    env: { ...process.env, TMPDIR: root },
    ignoreDefaultArgs: ["--disable-extensions", "--disable-component-extensions-with-background-pages",
      "--enable-automation", "--test-type"],
    args: ["--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND"],
  })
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
  const source = await ctx.newPage()
  await source.goto(url)
  await workspace.goto("chrome://newtab/")
  await workspace.bringToFront()
  const reader = workspace.locator(".reader")
  const button = name => reader.getByRole("button", { name, exact: true })
  const review = button("Preview text")
  const send = button("Send to fixture")
  const error = reader.getByRole("alert")
  const followUp = reader.getByRole("textbox", { name: "Follow-up question" })
  await workspace.getByRole("button", { name: "Agents", exact: true }).click()
  await reader.getByRole("combobox", { name: "Open page 1" }).selectOption({ label: url })
  console.log("Allow 127.0.0.1 for the intercepted model request.")
  await button("Find models").click()
  await reader.getByRole("combobox", { name: "Model", exact: true }).waitFor({ timeout: 90000 })
  console.log("Allow notes.example.invalid for the synthetic survey.")
  await review.click()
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
} finally {
  await ctx?.close()
  await rm(root, { recursive: true, force: true })
}
