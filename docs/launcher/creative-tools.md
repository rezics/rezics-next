# Installed tools

Choose **Work** or **All** from the workspace switcher. Use **Add → Add tool** to select an application
already installed on this computer. Review its full path and name, then save the shortcut. **Open** starts
it separately. If you have two installations with the same name, compare their paths before opening.

Search the current workspace by name or path. The [command palette](command-palette.md) also finds tools
in other workspaces. Both the list and grid show the same shortcuts. Use the tool’s **More options** menu
to pin it, change its [workspace membership](workspaces.md), check the last start attempt or locate the executable.
**Remove shortcut** removes it from every workspace and leaves the installation intact.

Use a Windows executable or a Linux ELF executable, including an executable AppImage.
Select the application itself. Shell wrappers, Windows portable batch launchers, Python environments, links and installers
are outside this workflow. Launcher neither installs dependencies nor discovers applications in the background.
The application runs with the user's normal access and may load its own extensions. Only choose software you trust.
File checks detect common substitutions. They cannot authenticate the publisher or protect against hostile local writers.

## Recovery

- Reconnect a missing drive and retry. For a move or update choose **Locate**, compare paths, and save the location.
  If the file changed at its original path, review the executable and choose **Save update** only if you trust it.
  Saving preserves the shortcut’s workspaces and never retries the launch. If a search matched only the old
  location, Launcher clears it to show the updated shortcut.
- For a failed start check the exit code when available and try opening the application directly.
  Launcher observes the initial process only. Closing it may leave a separate server running.
  Quitting Launcher leaves the application alone. After restarting Launcher the last request remains visible,
  but Launcher does not infer whether a process is still alive or whether a workflow server is ready.

The host keeps a private device list in `creative-tools.json`. Each shortcut has a stable ID and a revision that
changes on replacement. A window can save only the latest reviewed picker result. The host checks file identity
at selection, save and launch. Start accepts a revision, with no renderer-supplied command, arguments or environment.
These shortcuts do not create game instances, sessions, playtime or Footprints.

## Compare ComfyUI workflows

Choose **ComfyUI workflows** beside the Tools heading in Work or All. The comparison works even when
ComfyUI is absent and the tool list is empty. Choose up to twelve JSON exports
or PNGs saved with workflow metadata. Choose the folder that contains `checkpoints`, `loras` and the
other model directories. All selected workflows share that comparison. Switch between them to see
which paths need attention. An unreadable file has its own explanation and leaves the other results available.

- **Different location** means a filename matches elsewhere in the selected folder. Check which copy the
  loader selects before downloading another one.
- **Not found here** concerns the chosen folder. Check extra model paths configured in ComfyUI.
  **Copy paths to check** copies only unresolved paths for the selected workflow. Select the folder again
  after moving or adding files.
- A match compares the relative path, including ComfyUI's alternate folders for text encoders, diffusion
  models and adapters. It cannot establish model contents, custom node availability or compatibility.

The renderer reads user-selected files locally. It reads standard graph declarations, common loader fields
and API prompts. For a PNG it prefers uncompressed workflow metadata and falls back to the prompt when
the workflow is absent. The limits are 8 MiB of workflow data, 32 MiB per PNG and 512 distinct paths per
workflow. Unknown custom loaders and dynamically linked inputs may need manual review. The comparison
uses filenames only, opens no models, runs no nodes and follows no download links. Choose **Clear** to
discard the selection. Closing the dialog also discards it and returns to the library.
