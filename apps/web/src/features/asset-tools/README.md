# Asset preview tools

Open the tools from Discover or visit `/{locale}/catalogue/tools` with a `tool` query value from the
table below. An asset or version can also open a tool in its Overview. The selected format and kind
guide that choice. Each pane starts with a built-in example. Choose a local file or drop it on the
file controls. Compare keeps pane A open and adds an independent pane B. Closing B discards its state.

| Tool | What to try |
| --- | --- |
| [model](model/README.md) | Orbit a GLB, self-contained glTF, OBJ, STL or PLY. Compare materials and wireframes, inspect geometry, scrub a clip or save a PNG. |
| [particles](particles/README.md) | Start from a preset, move the emitter and step through the simulation. Save a settings file, a still or a sprite sheet. |
| [image](image/README.md) | Inspect a pixel or channel, tile a texture, play a regular sprite grid and export one frame. |
| [audio](audio/README.md) | Inspect waveform peaks, select a region and loop it at different speeds. |

Only a single file is accepted in each pane. The limit is 32 MiB per file, or 64 KiB for a versioned
particle profile. Each reader also enforces its own format and resource limits. Browser codec support
varies. WebGL 2 is required to render 3D. The particle editor simulates its own 2D profile. A VFX
Subject can describe a native engine effect regardless of whether that engine can run here.

The [workspace](workspace.tsx) loads each engine through a separate dynamic import after mounting.
Keep rendering, parsing, resource disposal, input limits and exports inside the corresponding module.
The [registry](catalogue.ts) owns entry points and the file picker. Adding a loader or a preset
does not require changing the Catalogue contract. The tools ship with Web.

Files and controls remain in the browser. The workspace never fetches publisher files or publishes
measurements. Audio uses a temporary local blob URL to inspect duration. Publisher download links,
credits and licence evidence remain separate on the Subject. Opening a preview grants no rights.

The [Subject projection](../pages/asset-technical.ts) passes a single visible, exact value in the
expected unit for each supported parameter. Pane A can use emission rate, lifetime and particle
limit for a starting effect, or grid size and frame rate for a selected image. Pane B opens with
its own defaults. Reuse the ordinary [Catalogue workflow](../../../../../examples/assets/README.md)
to find assets and record sourced properties.
