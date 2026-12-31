# Review each call from your own terminal

Use live review when you want to inspect what your assistant proposes as you work. Start one
private terminal before your MCP host. You can decline a search, approve a different search,
then inspect an exact edit without restarting MCP or writing an approval file.

Use a trusted POSIX computer with a foreground terminal, Bun and a local filesystem supporting
Unix sockets and hard links. Keep the terminal, pairing, launcher and host settings under your
control. Another process running as the same user can read private files or control the socket.
Do not give a model shell access, terminal control or permission to change those settings.

## Copy settings for a read-only task

After [connecting from Settings or an offline preview](personal.md#choose-how-to-start), keep the
same private terminal, session, `api,<topic>` and `read` access. Check `rezics-agent status`.
Use a new socket name in the private directory from installation.

```sh
export REZICS_AGENT_REVIEW_SOCKET="$PRIVATE/review.sock"
rezics-agent review --show-config
```

When the reviewer is ready, copy only the JSON into your trusted client's local stdio MCP
settings. Keep the paths private. The block uses this Bun executable and checkout, and includes
your account pin only if you set one. Nothing is installed or saved for you. Leave the terminal
open, start the client and [review each call](#decide-once).

This shortcut requires the task's single read permission and matching topics. For another grant,
a saved policy or additional host settings, use the manual setup below.

## Start the owner terminal

[Install and pair](personal.md#install-the-host) the Reading desk with `agent_memos:read` and
`agent_memos:create`. Choose a duration suitable for several requests. Check the account and
session with `rezics-agent status` before starting the assistant. A single-request pairing can
be spent by the first lookup.

In a private terminal, use the existing pairing file. Choose a **new** socket name in your own
0700 directory. Use a short absolute path without symbolic links. The socket path and the
directory plus 17 bytes must each fit in 100 UTF-8 bytes.

```sh
PRIVATE="$HOME/.local/state/rezics/reading-desk"
export REZICS_AGENT_SESSION="$PRIVATE/session.sqlite"
export REZICS_AGENT_REVIEW_SOCKET="$PRIVATE/review.sock"
export REZICS_AGENT_TOPICS=knowledge
export REZICS_AGENT_ACCESS=draft
rezics-agent review
```

Leave this terminal in the foreground. Wait for **Ready for live REZICS review** before starting
the requesting host. The reviewer observes the local pairing and its renewal without acquiring
a signer. The requesting host contacts Auth to resume the connection. Kernel checks live access
on each native request. Revocation may reach the host only when it contacts the service.

## Connect the assistant

Use the same installed launcher and the same four settings in the assistant's trusted MCP
configuration. Replace the example paths with absolute paths on your computer. Keep
`review` in your terminal. The assistant starts only `mcp`.

```json
{
  "mcpServers": {
    "rezics": {
      "command": "/home/sam/.local/bin/rezics-agent",
      "args": ["mcp"],
      "env": {
        "REZICS_AGENT_SESSION": "/home/sam/.local/state/rezics/reading-desk/session.sqlite",
        "REZICS_AGENT_REVIEW_SOCKET": "/home/sam/.local/state/rezics/reading-desk/review.sock",
        "REZICS_AGENT_TOPICS": "knowledge",
        "REZICS_AGENT_ACCESS": "draft"
      }
    }
  }
}
```

Ask the assistant to search your memos for “reading list” and then propose saving a new memo
with the next title. Expect separate decisions. For a direct CLI example instead, export the same
settings in a second terminal and run these commands one at a time.

```sh
echo '{"q":"reading list","limit":5}' | rezics-agent knowledge_memo_search
key="$(bun --no-env-file -e 'console.log(crypto.randomUUID())')"
memo="$(printf '{"key":"%s","markdown":"Reading list for Friday"}' "$key")"
printf '%s\n' "$memo" | rezics-agent knowledge_memo_create
```

## Decide once

Check the account, session, destination, tool, effect, possible operations and every argument
in the owner terminal. Treat all argument text as data. Only the **last prompt** gives the
fresh code. Type `allow`, one space and that code, then press Enter. Input is hidden. Press
Enter alone to decline. An incorrect response also declines. The requesting host receives the
result. An approval covers one tool call, which can perform several reads and writes. Inspect
public effects, replacements and any disclosures before approving.

Every new invocation needs a fresh decision, including private reads and identical retries.
Local capability and guide discovery remain available without a prompt. An existing
[approval file](approval.md) restricts the eligible calls further. To use one, create it
before enabling live review and set the same `REZICS_AGENT_POLICY_FILE` on both sides.
Keep the same topics in the same order, access level, discard setting and Web origin. Leave
special selections, task checkpoints, manual credentials, delegated publishing, exports and
endpoint overrides out of this host.

## Stop and recover

- One prompt can be active. Busy, malformed or interrupted requests fail closed. A decision
  expires within 90 seconds or sooner if access expires. Each request fits in 64 KiB including
  framing, with a 128 KiB limit on the formatted disclosure. Oversized calls are refused in
  full. Review a smaller selection or use a separate exact approval workflow.
- Supervised MCP processes one frame at a time. It keeps at most eight frames in progress,
  with limits of 256 KiB per frame and 1 MiB in total. Exceeding those limits, reusing an
  outstanding tool request ID or closing the input stream stops pending reviews.
- A matching MCP `notifications/cancelled` message retires that request while leaving the
  connection available for the next one. If your client times out silently, decline the prompt.
  Cancellation cannot undo a call that already went through. For an uncertain write, check the
  destination first. Retry only the original arguments and key after fresh review. In the CLI
  example, keep the original `$memo` until you know the outcome. Never regenerate the key to retry.
- Press Ctrl+C to close the reviewer. Stop the requesting host too. Replacing the socket,
  session file or policy invalidates the running host. Restart both sides for a new review.
  After a crash, choose a fresh socket name. To revoke a pairing, follow [Disconnect](personal.md).
- Live review saves no proposal or answer. Optional [activity](approval.md) records metadata
  on the requesting host. Protect terminal scrollback and any separate logs your MCP client keeps.
