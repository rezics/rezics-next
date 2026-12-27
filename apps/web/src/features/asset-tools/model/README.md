# Model viewer

The [asset workspace](../workspace.tsx) supplies the locale and a single file per pane.
Open the model tool to inspect an [original harbour lantern](lantern.ts), or choose a file.
Comparing two files keeps the cameras, display modes and animation timelines independent.
The viewer does not fetch a publisher URL, upload local data or change Catalogue statements.

## Inspect a model

Drag to orbit. Pan with a secondary drag or two fingers. Scroll or pinch to zoom.
With focus on the view, arrow keys rotate, Shift and arrows pan, plus and minus zoom, and Home
restores the initial framing. Front, side and top views also recenter the camera. Try the same
preset on both sides to compare geometry.

Use original materials to inspect colours, clay to examine silhouettes, normals to inspect surface
directions or wireframe to see edges. A floor grid, light background, exposure control and automatic
turntable are independent. Models with bones also offer a skeleton overlay. Animations start paused.
Choose an embedded clip and playback rate. Scrubbing pauses the player at the chosen time.
Save PNG renders the current view, including the selected overlays, into a local file.

For an opened GLB or glTF, the clip selector reports whether a position, rotation or scale track
[directly targets a joint](joint-tracks.ts) in a mesh's bound skeleton. In the
[robot example](../../../stories/catalogue/files-and-evidence/joint-tracks.stories.tsx), Turn rotates
the parent of the skeleton. Bend targets the elbow on that same robot. The lantern handle moves
without a bound skeleton. A direct target alone cannot establish visible deformation or compatibility
with another rig.

The viewer matches loaded track keys against names and UUIDs in the default scene. One unambiguous
direct target is enough. Without one, an unresolved target, a collision or incomplete binding evidence
leaves the answer unknown. The bone total includes unbound nodes and is independent of this indication.

Measurements cover the imported default scene. The axis-aligned X, Y and Z extents use the original
scene units at load time. A parent scales the preview for navigation. Vertex and triangle totals count
repeated mesh placements and instances. Points and lines contribute vertices only. Materials and textures
count distinct objects in this scene. The measured values stay available if WebGL 2 is unavailable.

## Inputs and limits

The [reader](read.ts) uses the loaders bundled with
[Three.js r187](https://github.com/mrdoob/three.js/tree/r187/examples/jsm/loaders)
(MIT). Keep the Web dependency and its types aligned when upgrading. The renderer and loaders live
in the model tool's lazy import. No remote decoder is required.

| File | Accepted preview |
| --- | --- |
| GLB or glTF 2.0 | Self-contained geometry, materials, PNG, JPEG and WebP textures, skeleton and animation clips. Use binary chunks or embedded base64 data. Export without Draco, required Meshopt or KTX2. |
| OBJ | Geometry and embedded vertex colours. The viewer ignores companion material libraries. |
| STL | Binary or ASCII triangles. |
| PLY | Common binary or ASCII vertex clouds and triangular or quadrilateral meshes. Put vertices before faces and use a single unsigned-byte face list count. |

The [admission rules](admission.ts) enforce a 32 MiB file limit and refuse external glTF buffers and
images. Embedded data buffers resolve in memory and the browser image loader accepts embedded textures
and loader-created object URLs under the existing Website policy. Selected geometry formats have
additional structural bounds before loading. For example, a glTF can have at most 8,192 nodes,
256 animation clips, 64 images and 65,536 GPU instances. The renderer admits up to 6 million vertices,
3 million triangles, 4,096 meshes, 2,048 bones and 48 million mapped texture pixels per pane.

The [scene](scene.ts) uses a WebGL 2 context with a pixel ratio capped at two. While idle it renders on
changes only. Visibility loss pauses rendering and returning resets the frame clock. Replacing a file
or leaving a pane cancels pending animation, detaches input and observers, stops the mixer and releases
materials, textures, skeletons, geometries and the lighting environment. A late file read cannot replace
the current preview. The host retains file selection and reset after an error.

[Source coverage](../../../../tests/asset-model.test.ts) includes all five file shapes, nested URLs,
allocation bounds, cyclic nodes, ambiguous joint targets and the sample lantern's animated handle.
