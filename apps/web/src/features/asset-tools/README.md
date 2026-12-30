# Asset preview tools

Open the tools from Discover or visit `/{locale}/catalogue/tools` with a `tool` query value from the
table below. Discover starts with a built-in example. The [asset lead](../pages/asset-overview.tsx)
uses the visible kind and format to offer **Preview local file**. This opens an empty picker so a
published version never appears to load an example automatically. Choose **Open local file**, drop
one file on the controls or explicitly select **Use sample**.

**Compare with a local image or 3D model** keeps A mounted and opens an empty B. With either visual
tool in A, B chooses the image or model reader from the local file extension. An image in
one pane never supplies textures to the other. Audio and particle tools use **Add a second
local file** for the same tool. At narrow widths **Go to A** and **Go to B** focus the other
picker and bring its label and file controls into view.
Cancelling keeps the selection. A failed parse stays in its pane,
where the file can be replaced. **Close pane B** releases B. Closing the preview releases both
panes and returns focus to the entry. [Published comparisons](../pages/asset-version-comparison.md)
supply neither pane with a file.

| Tool | What to try |
| --- | --- |
| [model](model/README.md) | Orbit a GLB, self-contained glTF, OBJ, STL or PLY. Compare materials and wireframes, inspect geometry, scrub a clip or save a PNG. |
| [particles](particles/README.md) | Start from a preset, move the emitter and step through the simulation. Save a settings file, a still or a sprite sheet. |
| [image](image/README.md) | Inspect a pixel or channel, tile a texture, play a regular sprite grid and export one frame. |
| [audio](audio/README.md) | [Find the first difference between two exports](audio/README.md#compare-two-files), [check a mono mix](audio/README.md#listen-in-mono), [hear one side in both ears](audio/README.md#play-one-side-in-both-ears), loop a passage or [leave time to answer](audio/README.md#leave-time-to-answer). |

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

The [version reference](../pages/asset-inspection.ts) is display-only. The Subject and
**Inspect specs** share the same local selection rules. The version page supplies its own
visible label and exact triangle count to [the preview entry](entry.tsx). Only an explicitly
chosen file in A can receive the reference. The [model viewer](model/index.tsx) pairs it
with the loaded glTF or GLB default scene. Replacing A clears the previous measurement.
The reference supplies no file, identity check or budget.

## Mounted examples

The development [Assets preview](../../zones/previews/asset-detail.tsx) opens the built-in
model, audio, sprite and particle examples from their illustrated entries. Each uses the
ordinary engine and labels the example. Switching back to the cover releases the engine.
The preview saves a browser bookmark for the selected export. The [configured Zone](../../stories/zones/examples/personal-assets.stories.tsx)
uses the current reader’s Library and opens the empty local file picker.

In Web Storybook, open [Local assets](../../stories/catalogue/files-and-evidence/local-assets.stories.tsx)
and choose **Inspect a fox rig and its three animation clips**. The story selects the
[unmodified Fox GLB](../../stories/catalogue/files-and-evidence/Fox.glb) through the local picker.
It bundles the texture, rig and clips. Switch from Run to Walk, enable Skeleton and scrub to
compare the stride. [Khronos sample and credits](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/6927e3f720516e33929f0361d564a2c075f4b3d2/Models/Fox)

Choose **Compare a lantern pose with its inventory icon**. Scrub **Swing** in A to check the
handle against the transparent PNG in B. The reverse interaction keeps the inspected pixel while
replacing a linked glTF with an embedded file of the same name. Other examples compare the glTF
lighthouse with the OBJ sailboat or replace an unreadable second model.
[Reusable lantern model](../../stories/subjects/games/game-showcase.stories.tsx) starts from
the published version. **Check recorded triangles against a local scene** opens version 1.2
with 30,048 recorded triangles and selects the independent tide GLB with 60,096 scene
triangles. The recovery interaction checks replacement in both panes, the sample and the
return to the version.
