# Image and sprite inspection

This lazy tool receives the host's selected File. With no file it draws an original eight-frame
lantern moth sheet. User files stay in the browser. No asset or source record changes.

- Choose an image, a 3 × 3 repeat or a sprite grid. The checkerboard shows transparency.
  Red, green, blue and alpha are separate grayscale views.
- In **3 × 3 tiles**, choose **Inspect joins** to place four corners together at 1:1.
  Arrow keys cross from one copy to the next. The marker follows the selected copy through
  zoom and channel changes. Coordinates and RGBA refer to the decoded image.
- Select a pixel for the decoded RGBA sample. Arrow keys move one pixel, Shift plus an arrow moves ten.
  Zoom in toward a sample or drag to pan. Fit recentres the image. 1:1 maps a source pixel to one CSS pixel.
- A selected sprite in A can start from the open record’s exact grid and rate. Local values allow
  up to 128 cells per axis, at least one pixel per cell and 1–60 whole FPS. Without timing the preview
  uses 12 FPS. The sample uses its own 10 FPS. Check the grid for gaps or padding. Uneven cuts round
  down at each boundary for highlighting, hit testing, playback and export.
- **Cells to loop** starts at the full grid. A shorter recorded frame count offers a shortcut
  on the original grid if the cuts are even and neither dimension conflicts. Editing the grid
  resets playback to all cells. A grid click or the slider pauses on any cell, even outside the loop.
- **Save RGBA cell** requests a local PNG of the selected cell at its full decoded size. Channel
  isolation, grid, zoom, checkerboard and sampled pixel markers never appear in the download. Browser
  decoding can apply colour conversion and alpha premultiplication. Embedded metadata is left out.

Supported inputs are browser-decodable PNG, JPEG, WebP, AVIF, GIF and BMP. The preview uses one still
frame of animated sources. Sprite animation uses a sheet with a regular grid and no padding.

The byte cap is 32 MiB. The decoded raster is limited to 8192 pixels per axis and 16,777,216 pixels
overall. The reader also checks fixed-position dimensions before decoding PNG, GIF, BMP and WebP.
The browser decodes JPEG and AVIF before dimension checks. Zoom and tiling repaint the bounded
1600 × 1000 viewport. Sprite playback uses a separate surface up to 512 pixels per axis. Closing the
tool cancels animation, releases image resources and discards pending results.

In [Games · Works](../../../stories/subjects/games/game-showcase.stories.tsx), **Loop six cells and
inspect the spare artwork** opens a local beacon under a separate moth record. Choose Play to see
the yellow beam pulse over six cells. The red and green stills remain available on the slider.

In [Texture joins](../../../stories/catalogue/files-and-evidence/texture-joins.stories.tsx), the
left edge of a pond background is transparent. From the selected corner, step left to gold,
up to opaque black, right to translucent cyan and down to the transparent corner.
