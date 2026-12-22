# Remote tabs

Open an SSH or SFTP resource in a dedicated browser tab. Review the host, port and username, choose the session type, then select **Connect**. Opening or restoring a tab never starts a connection. **Disconnect** closes the session and returns to the connection form.

## Before connecting

- Install the system OpenSSH client. The host uses `/usr/bin/ssh` on Linux and macOS or the Windows OpenSSH client under `System32`. Windows terminal tabs use ConPTY.
- Check the server's host key fingerprint with its administrator through a trusted channel, then establish trust in the system client's default known-hosts files. Use the exact address and port you verified. Unknown and changed keys are rejected. See [OpenSSH host key checking](https://man.openbsd.org/ssh_config#StrictHostKeyChecking).
- Load the appropriate identity into the local SSH authentication agent before connecting. On Unix, start the browser in a session that can reach the agent through `SSH_AUTH_SOCK`. On Windows use the OpenSSH Authentication Agent service.
- Enter a DNS hostname, IPv4 address or unbracketed IPv6 address and a port between 1 and 65535. Usernames allow up to 64 ASCII letters, digits, dots, underscores and hyphens, with no initial hyphen.

The browser has no SSH password or private key fields. OpenSSH uses public key authentication through the local agent, with [identity files disabled](https://man.openbsd.org/ssh_config#IdentityFile). Both modes [ignore SSH configuration files](https://man.openbsd.org/ssh#F), including aliases, jump hosts and local hooks. The client disables escape commands and agent, X11 and port forwarding.

## Terminal

The tab attaches xterm.js to a pseudoterminal running the system SSH client. Type directly in the terminal. Paste at most 32 KiB at a time. Treat server output as untrusted, including any prompts asking for secrets. The terminal blocks clipboard and hyperlink control sequences and keeps up to 3,000 scrollback lines in memory. Leaving the session discards the terminal.

## Files

SFTP starts in the remote account's home directory. Open a folder or enter an absolute remote path. Use **Upload** to select a local file and the download action to choose a local destination. Transfers move one 32 KiB block at a time. **Cancel** stops at a block boundary. Only the browser handles local file selection.

New files are staged in the target directory with owner-only permissions and moved into place with SFTP v3 rename. Choose a different filename if a destination already exists. Cancellation attempts to remove the staged file. A broken connection can leave a hidden `.rezics-upload-*` file on the server.

Create folders, rename entries or confirm permanent deletion of individual files and empty folders. Deletion never recurses. A listing shows up to 1,000 entries and flags incomplete results. Names must fit in 255 UTF-8 bytes without control characters or bidirectional overrides. Only regular files with a reported size can be downloaded.

## Integration

The React entry point is [RemoteTab](../ui/remote/RemoteTab.tsx). Workspace state can supply the initial mode and connection details. The tab opens a [Chromium native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging) port on user submission. Each tab owns one host process and one OpenSSH child. No website, extension messaging endpoint or agent tool receives the port. Do not expose the tab as a web-accessible resource.

Build the host with `cargo build --release --locked --manifest-path crates/remote/Cargo.toml`. The binary is `rezics-browser-remote` (`.exe` on Windows). After placing it in its final installation directory, generate the manifest using the installer paths.

```sh
python3 crates/remote/manifest.py --binary "$REMOTE_BINARY" --directory "$NATIVE_MESSAGING_HOSTS"
```

Set the arguments to the installed executable and the browser's packaged `NativeMessagingHosts` directory. The native loader resolves the bundled executable beside the browser at launch. The host name is `org.rezics.browser.remote`. Both the manifest and the process restrict the caller to the packaged workspace extension. Chromium enforces the origin allowlist. The process also checks the origin argument for consistency. The local OS remains the trust boundary.

The first framed JSON message specifies the mode and destination. Further messages are mode-specific. The host rejects requests over 64 KiB, caps responses at 768 KiB and waits for terminal render acknowledgments to bound output. The SFTP transport runs the fixed `sftp` subsystem and uses protocol operations for paths. Neither interface accepts local command lines, SSH options, private keys or local file paths. Never log requests, terminal bytes, server error strings or file contents.
