import assert from "node:assert/strict"
import { click, shown } from "../../apps/vault/acceptance/actors.mjs"

// Both upgrade paths run offline. An unreachable issuer cannot establish
// sign-out. Require a failed check first, then a real retry against a local 401.
export async function checkAccount(context, open) {
  const session = "https://auth.rezics.com/session"
  let retry = false
  let answered = false
  async function respond(route) {
    if (!retry || route.request().method() !== "GET") return route.abort("internetdisconnected")
    answered = true
    await route.fulfill({ status: 401, json: {} })
  }
  await context.route(session, respond)
  try {
    const page = await open()
    await page.getByRole("heading", { name: "REZICS Account", exact: true }).waitFor()
    await shown(page, "Cannot check this browser’s account. You can still use Vault offline.")
    retry = true
    await click(page, "Check again")
    await shown(page, "This profile is signed out.")
    assert.ok(answered)
    return page
  } finally {
    await context.unroute(session, respond)
  }
}
