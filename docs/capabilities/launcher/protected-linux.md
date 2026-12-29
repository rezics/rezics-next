# Protected play on Linux

Choose an already unpacked, native portable game in its own directory. Use the
[one-run review](player-services.md#installed-games) to confirm the executable, readable game files,
writable saves and network choice. Keep private data out of that directory. Games must start without
arguments, work with a read-only installation and save to `saves` beside the executable. Other writes
either fail or disappear at exit. A separate installer, wrapper script or ordinary launch is outside
this protection. A refused run leaves ordinary play available as a separate choice.

## Desktop requirements

This prototype targets an ordinary user on a Wayland desktop with Debian-style x86-64 or arm64
multiarch libraries. It requires a system installation of Bubblewrap, Python 3 and Debian's
[python3-seccomp](https://packages.debian.org/trixie/amd64/python3-seccomp/filelist) binding for
the default Python version. The desktop policy and kernel must allow unprivileged user, PID, IPC, UTS,
cgroup and mount namespaces and seccomp. Keep system packages up to date. Unsupported systems or
games can fail at startup. Launcher never relaxes the policy or retries as ordinary play.

- **Display.** One local Wayland socket owned by the player in their private runtime directory is
  visible. The compositor controls input, clipboard, drag and drop and any additional protocols it
  grants. Avoid copying secrets while playing. X11-only games are unsupported.
- **Graphics and sound.** If present, the game can use the first DRM render node and ALSA card 0,
  device 0 for playback. The [ALSA hardware client](https://github.com/alsa-project/alsa-lib/blob/master/src/pcm/pcm_hw.c)
  needs that card's control node too, which allows mixer changes. There is no capture node, desktop
  audio server socket, raw input directory or full GPU device directory. A busy device, different
  hardware layout or missing driver can leave sound or acceleration unavailable.
- **Network off.** Each run starts with a private network namespace and permits only Unix sockets.
- **Network on.** This run shares the host network. The game can reach the Internet, LAN and services
  on this computer, listen on ports and send anything it can read, including saves. Host firewall
  rules still apply. The guest gets the system resolver and, when available, the public CA bundle.
  Sharing a network also shares the [abstract Unix socket namespace](https://docs.flatpak.org/en/latest/sandbox-permissions.html#footnotes).
  Online play therefore requires [Landlock ABI 6 socket scoping](https://docs.kernel.org/userspace-api/landlock.html)
  to keep host abstract X11 and session bus sockets out of reach. A denied online run needs a fresh
  review to start offline.

## Host and guest boundary

Main owns approval, tree inspection, the instance lock and process lifetime. The
[Linux adapter](../../../packages/launcher-core/src/protected-game/linux.ts) uses an absolute, root-owned
non-setuid `/usr/bin/bwrap` and a clean environment. It first runs the namespace setup and filters
without the game directory. A missing feature, unsafe system tool, invalid display or failed probe
ends preparation. Before handing the plan to Main it checks mount points, including nested bind
mounts, and rechecks the root, executable and saves. The game path remains a single argument to
a fixed [isolated Python](https://docs.python.org/3/using/cmdline.html#cmdoption-I) guard inside the
guest. The guard applies the same policy again and replaces itself with the game, passing no options.

[Bubblewrap](https://github.com/containers/bubblewrap/blob/main/bwrap.xml) starts from a new root.
The game sees the reviewed directory at `/game` read-only and its dedicated save folder at
`/game/saves` read-write. Only saves persist. The runtime includes architecture-specific libraries,
the system Python runtime and filter, fonts and selected sound and graphics data. The guest has its
own home, temporary files, runtime directory, devices and process view. No host home, Library profile,
Overlay, display cookies, D-Bus socket, shell or host environment is supplied. The syscall filter
blocks access to kernel keys, process tracing, namespace changes and unsupported socket families.

The PID namespace has its own init process. Bubblewrap reports the main game's exit and
`--die-with-parent` ties the namespace to the monitor and Launcher. Remaining guest processes lose
their namespace when init dies. A game must keep its main process alive while playing. Guest mounts
and memory-backed directories need no host cleanup. Main receives the wrapper result. A successful
probe cannot guarantee the game can load its libraries or open its window.

The guest still shares the kernel, graphics and audio drivers, compositor and the mounted files.
System packages and the desktop session must be trusted. Avoid concurrent changes to the installation
during review or play. This prototype does not pin the tree against another host process changing it,
hide all host metadata or impose CPU, memory or disk quotas. Treat saves as untrusted data.

## Acceptance

[Linux policy cases](../../../packages/launcher-core/test/protected-game-linux.test.ts) cover the two
network choices, scoped mounts and devices, unsafe runtime inputs, setup refusal and late file changes.
On a compatible desktop, `REZICS_TEST_BWRAP=1` enables a native adapter fixture that verifies a save,
a denied write to the game, an absent sibling profile and a denied Internet socket. That fixture
calls the adapter directly with a local script. The desktop import boundary still requires a native
game. Qualify real graphics, sound, online permission, cancellation and descendant teardown with a
compatible game and the packaged Library app before making desktop support claims.
