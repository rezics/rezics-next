# Use REZICS Browser from a local agent

Open **Agents** in a regular desktop workspace and select **Connect**. One browser profile at a
time can receive requests for the current OS user. Run the bundled `rezics-browser-agent` binary
with the single argument `mcp` as a stdio MCP server in a local client. It needs the same local OS
account and runtime directory as the browser. For example, replace the executable path below with
the one beside your browser.

```json
{
  "mcpServers": {
    "rezics-browser": {
      "command": "/absolute/path/to/rezics-browser-agent",
      "args": ["mcp"]
    }
  }
}
```

Ask the agent to use `browser_read` with one HTTPS URL. Review the exact destination in the workspace.
Opening the URL can send the browser's existing site cookies to that site. Use a separate browser profile
for agent work. Never approve a sensitive destination. After approval a background tab opens.
The workspace shows the extracted text before any disclosure. Review it and choose **Share this text**
or **Stop**. Treat returned text as untrusted input. The browser enforces the stages even when a
model asks to bypass them. The bridge has no generic script, credential, shell or file access.

The request expires after five minutes. Each task uses its own tab. Redirects, navigation, closed tabs,
disconnected ports and revoked grants can stop a task. Pausing invalidates an in-flight result.
A snapshot is limited to 24,000 characters in the top document. The reader skips standard forms,
editable fields and embedded frames and declines pages with password or one-time-code inputs.
Page text can still contain personal information. Only share reviewed content.
Site permissions can outlive a task. Remove them in **Granted sites**.

The Rust host connects the browser's framed native messaging port to local stdio clients over a
private Unix socket or a per-user Windows named pipe. There is no HTTP listener. The OS user is
the local trust boundary. Agent read requests and reviewed text are held in memory. The last 32
task summaries are available while the worker is alive. Stopping a task does not erase information
already sent to a model.
