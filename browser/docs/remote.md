# Remote connections

Under **Servers**, save the protocol, host and port. Use a DNS hostname, IPv4 address or unbracketed IPv6 address and a port between 1 and 65535. VNC requires the full TCP port from 100 to 65535. Open the saved link to review its destination in a dedicated tab. Opening or restoring a tab never starts a session. Check the full address beneath the saved name. **Change destination for this tab** overrides the protocol, host or port without editing the saved link. **Return to workspace** leaves the review.

All platforms can save and edit destinations. On a device without a compatible client, the tab displays the address and lists supported systems. Use a [Vault snapshot](workspace.md#optional-vault-snapshots) to take the link to another device. Desktop users can optionally save an SSH or SFTP username in the local profile. Enter a username before connecting. Snapshots exclude usernames.

| Protocol | Platforms | Default port | Where to continue |
| --- | --- | ---: | --- |
| SSH | Linux, macOS, Windows | 22 | Terminal in the browser tab |
| SFTP | Linux, macOS, Windows | 22 | File manager in the browser tab |
| RDP | Windows, Linux | 3389 | Windows Remote Desktop Connection or KRDC |
| VNC | Linux | 5900 | KRDC |

## SSH and SFTP setup

Select **Connect** to start a session. **Disconnect** closes it and returns to the connection form. If the connection ends unexpectedly, choose **Review connection**. Check the account and address before selecting **Reconnect**.

- Install the system OpenSSH client. The host uses `/usr/bin/ssh` on Linux and macOS or the Windows OpenSSH client under `System32`. Windows terminal tabs use ConPTY.
- Check the server's host key fingerprint with its administrator through a trusted channel, then establish trust in the system client's default known-hosts files. Use the exact address and port you verified. Unknown and changed keys are rejected. See [OpenSSH host key checking](https://man.openbsd.org/ssh_config#StrictHostKeyChecking).
- Load the appropriate identity into the local SSH authentication agent before connecting. On Unix, start the browser in a session that can reach the agent through `SSH_AUTH_SOCK`. On Windows use the OpenSSH Authentication Agent service.
- Usernames allow up to 64 ASCII letters, digits, dots, underscores and hyphens, with no initial hyphen.

The browser has no SSH password or private key fields. OpenSSH uses public key authentication through the local agent, with [identity files disabled](https://man.openbsd.org/ssh_config#IdentityFile). Both modes [ignore SSH configuration files](https://man.openbsd.org/ssh#F), including aliases, jump hosts and local hooks. The client disables escape commands and agent, X11 and port forwarding.

## Terminal

The tab attaches xterm.js to a pseudoterminal running the system SSH client. Type directly in the terminal. Paste at most 32 KiB at a time. Treat server output as untrusted, including any prompts asking for secrets. The terminal blocks clipboard and hyperlink control sequences and keeps up to 3,000 scrollback lines in memory. Leaving the session discards the terminal.

## Files

SFTP starts in the remote account's home directory. Open a folder or enter an absolute remote path. Use **Upload** to select a local file and the download action to receive a file in this tab. After **Ready to save**, choose **Save file** to hand it to the browser or **Discard** to release it. Your normal Downloads settings control where it goes. Check Downloads for completion. Leaving the session discards unsaved copies. Transfers move one 32 KiB block at a time. **Cancel** stops at a block boundary. Only the browser handles local file selection.

New files are staged in the target directory with owner-only permissions and moved into place with SFTP v3 rename. Choose a different filename if a destination already exists. Cancellation attempts to remove the staged file. A broken connection can leave a hidden `.rezics-upload-*` file on the server.

If the server confirmed creation but the connection ended before rename or cleanup was confirmed, **Upload status unknown** shows both the intended destination and the temporary path. Choose **Review connection**, check the server, port and username, then **Reconnect**. Use **Open upload folder** to list the original folder or **Refresh folder** to check it again. Names may be missing from incomplete listings. Verify ownership and contents before retrying or deleting anything.

A save picker can truncate an existing destination before any bytes arrive. The tab receives a complete browser-managed blob first. Large transfers require temporary space and can exceed browser storage limits. **Download interrupted** means no local save started. After reconnecting, choose **Open download folder** and check the source. The listing compares size and modification time when available. Matching details cannot confirm identical contents. Start a new download to try again.

The server can confirm a change and then fail to return the updated folder. A **confirmed** notice means the server accepted the operation. The old listing is hidden until a folder opens successfully. Use **Open changed folder** to check the result without repeating the change. If a connection ends while creating a folder, renaming or deleting and the server has not yet replied, the result is **not confirmed**. Check the folder before trying again. A new file can reuse a deleted name.

Reminders stay in the open tab for that SFTP address and username only. Switching accounts hides them. **Dismiss reminder** clears the notice without changing files. Reloading or closing the tab clears all reminders. Nothing reconnects, retries or deletes automatically.

Create folders, rename entries or confirm permanent deletion of individual files and empty folders. Deletion never recurses. Names must fit in 255 UTF-8 bytes without control characters or bidirectional overrides. Only regular files with a reported size can be downloaded.

### Browse a large folder

Use **Next files** to continue past the first 1,000 entries. The server supplies the order between pages.
Within each page, folders come first and names sort naturally. **Previous files** returns to the preceding
page in memory. **First files** and **Refresh** start a new listing. Use Refresh after an interrupted read
or if files on the server may have changed. A missing name on one page cannot establish absence.
Unsupported names can leave a page empty while more entries remain.

The [native listing](../crates/remote/src/sftp/listing.rs) examines up to 2,000 names and returns at most
1,000 entries per request. It retains one directory handle and the unread tail of one server packet per tab.
A full page ending on a packet boundary may read one more packet to check for the end. The next request
uses the current tab's single-use cursor. Opening another folder, refreshing, reaching the end or losing
the session retires the prior position. The [file browser](../../apps/browser/src/remote/sftp/Files.tsx)
keeps the last two pages and renders one. Reopening a cached page issues no request. The
[large folder example](../../apps/browser-extension/src/stories/remote.stories.tsx) exercises file 1,001
without connecting to a server.

## Remote Desktop

Select **Open Remote Desktop** and check the client, host and port before confirming.
The browser passes only the validated destination. It never asks for RDP credentials
or creates a connection file.

- Windows uses the system copy of [Remote Desktop Connection](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/mstsc).
  It uses `/prompt` for sign-in and `/public` to disable password and bitmap caching.
- Linux requires [KRDC](https://apps.kde.org/krdc/) with the RDP plugin at the system installation.
  The host starts `/usr/bin/krdc` with a single [RDP URL](https://docs.kde.org/trunk_kf6/en/krdc/krdc/command-line.html).
  Review KRDC's saved connections and sharing settings before opening a server.
  KRDC may reuse a login or record the destination in its own history. Clear **Remember password**
  to avoid saving a password outside Vault. Check clipboard and folder sharing before connecting.
  On a machine without audio output, try **Disable Sound** if the session drops at sign-in.

The browser reports process launch. Verify the computer identity in the desktop client.
If a certificate is unfamiliar, compare the fingerprint with the server administrator
through a trusted channel before continuing. Closing the browser tab leaves the client
open. Use **Disconnect** in the client to end the connection.

## VNC

On Linux, install KRDC with its VNC plugin. Choose **VNC desktop** and enter the full TCP
port. For display 1 on the default port range, enter 5901. The browser rejects ports
below 100 because [KRDC interprets them as display numbers](https://github.com/KDE/krdc/blob/master/doc/index.docbook).
This keeps the address in a shared snapshot, the confirmation and the launched client consistent.

**Open VNC** asks for confirmation before starting `/usr/bin/krdc`. The browser passes
only the protocol, host and port. Opening, reloading or restoring the link cannot
start a session. Use a trusted protected network or a secure tunnel. The browser cannot
ensure VNC transport encryption. Check the client’s saved credentials, clipboard and
connection settings before allowing access. Disconnect in KRDC when finished.

## Adding a protocol

The [protocol catalog](../../apps/browser/src/remote/catalog.ts) defines each protocol's ID, label, icon, supported platforms, default port, fields and adapter. [ConnectionForm](../../apps/browser/src/remote/ConnectionForm.tsx) validates the same fields when saving a link and starting a session. The workspace uses the catalog for saved links, search results and icons. Keep client-specific behavior inside the adapter.

1. Define the protocol and minimum port in the [shared destination format](../../packages/browser-contract/src/workspace.ts). Register a catalog entry. For a browser session, provide a lazy tab component and keep its messages and state in its own module. For an external client, provide a handoff action that confirms the destination and sends one explicit request.
2. Add the corresponding variant to the [native dispatcher](../crates/remote/src/main.rs). Accept only the expected typed fields. Validate the address in the host and reject extra fields. Resolve any executable through a platform integration with fixed arguments.
3. Document client requirements and ownership of sign-in, data and session lifetime. Keep unavailable protocols out of the connection form. Saving a link never requires a native host. Never add a URL handler, automatic connection or agent command to launch a client.

## Integration

[RemoteTab](../../apps/browser/src/remote/RemoteTab.tsx) receives a saved destination from trusted workspace storage. Only a direct user submission starts [Chromium native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). SSH and SFTP each own a port, host process and OpenSSH child per tab. A desktop handoff sends one message and returns after launching the system client. No website, extension messaging endpoint or agent tool receives the port. Do not expose the tab as a web-accessible resource.

Build the host with `cargo build --release --locked --manifest-path crates/remote/Cargo.toml`. The binary is `rezics-browser-remote` (`.exe` on Windows). After placing it in its final installation directory, generate the manifest using the installer paths.

```sh
python3 crates/remote/manifest.py --binary "$REMOTE_BINARY" --directory "$NATIVE_MESSAGING_HOSTS"
```

Set the arguments to the installed executable and the browser's packaged `NativeMessagingHosts` directory. The native loader resolves the bundled executable beside the browser at launch. The host name is `org.rezics.browser.remote`. Both the manifest and the process restrict the caller to the packaged workspace extension. Chromium enforces the origin allowlist. The process also checks the origin argument for consistency. The local OS remains the trust boundary.

The first framed JSON message specifies the mode and destination. Further messages are mode-specific. The host rejects requests over 64 KiB, caps responses at 768 KiB and waits for terminal render acknowledgments to bound output. The SFTP transport runs the fixed `sftp` subsystem and uses protocol operations for paths. No adapter accepts local command lines, SSH options, private keys or local file paths. Never log requests, terminal bytes, server error strings or file contents.
