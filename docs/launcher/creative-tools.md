# Creative tools

Choose **Tools → Add tool** and select a trusted, already installed desktop executable such as ComfyUI Desktop.
Review its full path and name, then save. **Open** is a separate decision. Search Tools by name or path.
The command palette also finds Tools under ComfyUI. **Remove** forgets the shortcut and leaves the installation intact.

Use a Windows executable or a Linux ELF executable, including an executable AppImage.
Select the application itself. Shell wrappers, Windows portable batch launchers, Python environments, links and installers
are outside this workflow. Launcher neither installs dependencies nor discovers applications in the background.
The application runs with the user's normal access and may load its own extensions. Only choose software you trust.
File checks detect common substitutions. They cannot authenticate the publisher or protect against hostile local writers.

## Recovery

- Reconnect a missing drive and retry. For a move or update choose **Locate**, compare paths, and save the location.
  Even an update at the original path can require review. Saving never retries the launch.
- For a failed start check the exit code when available and try opening the application directly.
  Launcher observes the initial process only. Closing it may leave a separate server running.
  Quitting Launcher leaves the application alone. After restarting Launcher the last request remains visible,
  but Launcher does not infer whether a process is still alive or whether a workflow server is ready.

The host keeps a private device list in `creative-tools.json`. Each shortcut has a stable ID and a revision that
changes on replacement. A window can save only the latest reviewed picker result. The host checks file identity
at selection, save and launch. Start accepts a revision, with no renderer-supplied command, arguments or environment.
These shortcuts do not create game instances, sessions, playtime or Footprints.
