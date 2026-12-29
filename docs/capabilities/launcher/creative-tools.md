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

Choose **ComfyUI workflows** beside the Tools heading in Work or All. This works with an empty
tool list and without ComfyUI installed. Choose up to twelve JSON exports or PNGs saved with workflow
metadata. Select the folder that contains `checkpoints`, `loras` and the other model directories.
All selected files share this comparison.

With two or more files, choose **All files** to see each distinct model path once. Each row names
the workflows that request it. Repeated filenames get selection numbers. **Partial list** identifies
unreadable files, unresolved inputs and workflows with no recognized paths. Select an individual
file for its own results or error. Other files remain available.

- **Different location** lists up to three places with the same filename. Check the expected path
  and your extra ComfyUI model folders before downloading anything.
- **Not found here** concerns the chosen folder only. Reselect the folder after changing files.
- **Copy paths to check** copies each unresolved path once for the active report, including paths with
  same-name alternatives. Long reports show twenty rows at a time. Filtering or changing pages leaves
  the copy list intact. If clipboard access fails, select the text to copy it manually.

A match compares the relative path, including alternate folders for text encoders, diffusion models and
adapters. It cannot establish model contents, custom node availability or compatibility. A workflow can
use paths the inspector cannot see. Never use this report alone to decide which files to delete.

The renderer reads standard graph declarations, common loader fields and API prompts locally. For a PNG
it prefers uncompressed workflow metadata and falls back to the prompt when the workflow is absent.
It opens no models, runs no nodes and follows no download links. **Clear** or closing the dialog discards
the selection. Closing returns to the library.

**Cost.** [Read one file at a time](../../../apps/launcher/src/renderer/creative-workflow/file.ts), up to
8 MiB of workflow data or 32 MiB per PNG. The [path comparison](../../../apps/launcher/src/renderer/creative-workflow/references.ts)
groups at most 512 distinct paths per file by normalized relative path, up to 6,144 references in all.
It scans the selected folder once, keeping one match per requested path and up to three examples per
requested filename. The [report](../../../apps/launcher/src/renderer/creative-workflow/index.tsx)
puts unresolved paths first and preserves the first occurrence within each group.
