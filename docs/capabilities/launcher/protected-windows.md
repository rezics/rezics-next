# Protected play in Windows Sandbox

Use [protected play](player-services.md#installed-games) for an unpacked local game that runs without
installation, elevated access or a launcher of its own. Ordinary play is unchanged.

## Playing one session

1. Close any other Windows Sandbox window. Review the executable and both host folders. Leave networking
   off unless you trust the game with network access for this run. Enabling it connects the guest through
   the host's virtual switch and can expose the host, other LAN devices and the internet.
2. In the **new Windows Sandbox window**, open File Explorer and go to `C:\Game`. Open the reviewed
   `.exe` there. If the folders are missing or Windows reports a startup problem, close the sandbox.
   Never open the game on the host to complete this step.
3. Select `C:\Saves` in the game for persistent progress. This maps directly to the reviewed host
   `saves` subfolder. The game can read, replace and delete everything there. Treat anything left there
   as untrusted. The whole game folder, including its view of `saves`, is read-only at `C:\Game`.
   Games that require writing beside the executable or saving only in the guest profile cannot use
   that location for persistent progress. Launcher does not redirect writes.
4. Quit the game, close **Windows Sandbox** and confirm discard. This discards the guest's private files.
   Writes through `C:\Saves` survive. Confirm closure in Library, including after a failed VM start.
   A guest reboot can preserve the VM. Closing the game alone leaves the VM open.

The Sandbox desktop provides display and sound output. The client requests software graphics, a protected
client session, and no clipboard, microphone, camera or printer redirection. Graphics performance and
device support are limited. Host programs, drivers and runtimes may be missing in the guest. Keep the
Sandbox sharing controls unchanged. [Newer clients](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-versions)
let the host user add folders or change device sharing during a session.

## Host boundary

This adapter targets Windows 11 x64, a standard `C:\Windows` installation and an already enabled
[Windows Sandbox](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/).
It requires a supported edition such as Pro, Enterprise or Education, hardware virtualization and
[the Windows feature](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-install).
It never requests elevation, installs a component or retries through ordinary play.

The Library host rechecks the reviewed game and save trees, including their separation from the Library
profile, and creates missing saves before handing them to the adapter. Use a dedicated local folder, free
of links, credentials and unrelated files. Keep both folders stable during startup and play. These are
live path mappings. Sandbox cannot pin a snapshot or protect against another host process replacing
files, changing permissions or modifying the configuration as the same user.

The adapter invokes only fixed system executables from a trusted working directory. A fixed Windows
PowerShell check reads paths as data, checks local drives and Windows reparse attributes, refuses
conflicting [device policies](https://learn.microsoft.com/en-us/windows/client-management/mdm/policy-csp-windowssandbox)
and restricts the fresh configuration directory to the current user before it receives any paths.
The host's local application data needs NTFS. PowerShell restrictions or an unreadable tree can block
preparation. Paths with percent signs are unsupported because [Sandbox expands environment variables in
mapped paths](https://learn.microsoft.com/en-us/windows/security/application-security/application-isolation/windows-sandbox/windows-sandbox-configure-using-wsb-file#mapped-folders).
The only argument to the system Sandbox client is the private `.wsb` path. No logon command, game
arguments, guest script, Launcher state, credentials or host environment are supplied to the guest.

A successful client spawn establishes only a startup attempt. Launcher retains session ownership until
manual confirmation because the client PID cannot establish the game or VM lifetime. Preparation failure
removes its temporary files. On spawn failure or confirmed closure the host calls the plan's cleanup.
A retry needs a new review. An unexpected host exit can leave a private configuration containing local
paths. Never reuse it.

## Native acceptance

With a packaged Library app and a harmless portable fixture, verify a fresh desktop, read-only game
files, persistent save writes, discarded guest profile changes, sound output, software display, blocked
redirections and offline networking. Repeat with networking approved and verify LAN reachability in
a controlled network. Observe a client exit before VM closure, a failed startup and a second launch
after confirmation. Check the private directory's access and removal, unchanged ordinary play and refusal
on an unsupported host. Policy fixtures alone cannot establish those Windows behaviors.
