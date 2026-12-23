// Exercise the actual installed Linux host, sharing an OS runtime directory
// between two fresh browser profiles. No requests leave the machine.
import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdirSync, realpathSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"
import { createInterface } from "node:readline"
import { setTimeout as delay } from "node:timers/promises"

const { chromium } = createRequire(new URL("../../apps/vault/package.json", import.meta.url))("playwright")
const [, , executablePath, home] = process.argv
const host = join(dirname(realpathSync(executablePath)), "rezics-browser-agent")
const env = { HOME: home, XDG_RUNTIME_DIR: home, PATH: process.env.PATH, LANG: "C.UTF-8" }
const profiles = []
const servers = []
let stage = "setup"

const button = (page, name) => page.getByRole("button", { name, exact: true }).first()
const count = page => page.locator("article.task").count()

async function profile(name) {
  const ctx = await chromium.launchPersistentContext(join(home, name), {
    executablePath, env, headless: true, chromiumSandbox: true, locale: "en-US",
    ignoreDefaultArgs: [
      "--disable-extensions", "--disable-component-extensions-with-background-pages", "--test-type",
      "--enable-automation"
    ],
    args: ["--no-first-run", "--no-default-browser-check", "--host-resolver-rules=MAP * ~NOTFOUND"]
  })
  profiles.push(ctx)
  await ctx.setOffline(true)
  const [page] = ctx.pages()
  page.setDefaultTimeout(15000)
  await page.goto("chrome://newtab/")
  await button(page, "Agents").click()
  await button(page, "Connect").waitFor()
  return page
}

async function server() {
  const child = spawn(host, ["mcp"], { env, stdio: ["pipe", "pipe", "ignore"] })
  servers.push(child)
  const replies = new Map()
  createInterface({ input: child.stdout }).on("line", line => {
    const reply = JSON.parse(line)
    replies.set(reply.id, reply)
  })
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n")
  async function result(id) {
    for (let i = 0; i < 150; i++) {
      if (replies.has(id)) return replies.get(id).result
      if (child.exitCode !== null) break
      await delay(50)
    }
    throw Error("No MCP response")
  }
  send({ id: 0, method: "initialize", params: {
    protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "profile-check", version: "1" }
  } })
  await result(0)
  send({ method: "notifications/initialized" })
  send({ id: 1, method: "tools/list" })
  assert.ok((await result(1)).tools.some(tool => tool.name === "browser_read"))
  return {
    send, result, replies,
    read: id => send({ id, method: "tools/call", params: {
      name: "browser_read", arguments: { url: "https://review.example.invalid/page-" + id }
    } })
  }
}

async function mustStayDetached(client, page) {
  const before = await count(page)
  client.read(8)
  // An unexpected visible request is a routing failure before any approval.
  for (let i = 0; i < 100 && !client.replies.has(8); i++) {
    assert.equal(await count(page), before)
    await delay(50)
  }
  assert.equal((await client.result(8)).isError, true)
  await button(page, "Refresh tasks").click()
  assert.equal(await count(page), before)
}

async function check() {
  mkdirSync(home, { mode: 0o700 })
  const first = await profile("first")
  const second = await profile("second")
  const detached = await server()
  await button(first, "Connect").click()
  await button(first, "Disconnect").waitFor()
  stage = "exclusive connection"
  await button(second, "Connect").click()
  await second.locator(".agent-panel [role=alert]").waitFor()
  assert.equal(await button(second, "Disconnect").count(), 0)
  await mustStayDetached(detached, first)

  stage = "independent cancellation"
  const client = await server()
  client.read(2)
  client.send({ id: 3, method: "tools/call", params: {
    name: "browser_save_sources", arguments: { urls: ["https://guide.example.invalid/notes"] }
  } })
  await button(first, "Open for review").waitFor()
  await button(first, "Review links").waitFor()
  assert.equal(await count(second), 0)
  client.send({ method: "notifications/cancelled", params: { requestId: 2 } })
  await first.getByText("stopped", { exact: true }).first().waitFor()
  assert.equal(await button(first, "Open for review").count(), 0)

  stage = "local approval"
  await button(first, "Review links").click()
  const dialog = first.getByRole("dialog")
  await dialog.getByLabel("New workspace name").fill("Local review")
  const box = dialog.getByRole("checkbox")
  assert.equal(await box.isChecked(), false)
  await box.check()
  assert.equal(client.replies.has(3), false)
  await button(dialog, "Save selected (1)").click()
  const saved = await client.result(3)
  assert.equal(saved.isError, false)
  assert.doesNotMatch(JSON.stringify(saved), /guide\.example|Local review/)
  assert.equal(client.replies.has(2), false)
  assert.equal(first.context().pages().length, 1)

  stage = "profile handoff"
  client.read(4)
  await button(first, "Open for review").waitFor()
  await button(first, "Disconnect").click()
  assert.equal((await client.result(4)).isError, true)
  await button(second, "Connect").click()
  await button(second, "Disconnect").waitFor()
  await mustStayDetached(client, second)
  const next = await server()
  const previous = await count(first)
  next.read(5)
  await button(second, "Open for review").waitFor()
  await button(second, "Decline").click()
  assert.equal((await next.result(5)).isError, true)
  assert.equal(await count(first), previous)
  await button(second, "Disconnect").click()
}

try {
  await check()
  console.log("isolated")
} catch (error) {
  // Do not forward Playwright logs, request payloads or profile paths.
  console.error("Installed agent check stopped at", stage, error.name)
  if (error instanceof assert.AssertionError && stage !== "setup") {
    console.log("agents")
    process.exitCode = 1
  } else process.exitCode = 2
} finally {
  for (const child of servers) child.stdin.end()
  for (const ctx of profiles) await ctx.close()
}
