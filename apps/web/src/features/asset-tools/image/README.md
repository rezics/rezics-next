# Image and sprite inspection

This lazy tool receives the host's selected File. With no file it draws an original eight-frame
lantern moth sheet. User files stay in the browser. No asset or source record changes.

- Choose an image, a 3 × 3 repeat or a sprite grid. The checkerboard shows transparency.
  [Grayscale](#compare-in-grayscale) combines red, green and blue. Choose one channel
  to see its values alone as opaque shades of gray.
- In a single image, [measure all four transparent margins](#transparent-margins).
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
- For a numbered reference, [find a cell by index](#find-a-cell-by-index). An empty cell still counts.
- **Loop this row back and forth** uses the full selected row, including transparent cells.
  It needs at least two columns. Choosing another cell pauses the preview and takes its row.
  The return pass skips the two endpoints, so cells 10–12 repeat as 10, 11, 12, 11.
  Playback tracks the beat separately from the displayed cell to preserve direction across pauses.
  Clearing the option restores the sheet loop length. Editing the grid clears the option.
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
inspect the spare artwork** opens a beacon sheet from R2 under a separate moth record. Choose Play to see
the yellow beam pulse over six cells. The red and green stills remain available on the slider.

## Compare in grayscale

In [Local assets](../../../stories/catalogue/files-and-evidence/local-assets.stories.tsx),
**Compare a red star on two green backgrounds** opens both files in **Grayscale**.
The star blends into the darker background in A. Select its centre to read the original
red pixel. In B the same star stands out. Try **Red** in both panes. Both backgrounds
now look black. Choose **RGBA** to restore colour without losing the selected pixel.

The [preview](viewport.tsx) uses the [CSS grayscale(1) weights](https://www.w3.org/TR/filter-effects-1/#grayscaleEquivalent)
on the displayed sRGB bytes. Round `0.2126 R + 0.7152 G + 0.0722 B` to the nearest byte
and keep alpha. Red `#ff0000` and green `#004c00` both give 54. Green `#00d000`
gives 149. The checkerboard shows through after conversion. Zoom can change how
neighbouring pixels blend. The result is a visual comparison, unsuitable for print
proofing or measuring accessibility contrast.

Each pane processes only the drawn part of the bounded viewport and the current
sprite preview. Playback, tiling and zoom share the same conversion. Pixel readings,
transparent margins and saved cells always use the decoded source.

## Find a cell by index

In [Local assets](../../../stories/catalogue/files-and-evidence/local-assets.stories.tsx), **Compare
a walk with a missing pose in row four** starts two independent 3 × 4 grids on cell 10.
Open **Find by index** in each pane. The value is 9. Select the field to pause playback.
Enter 11 and press Enter or leave the field. The 32 px export shows a transparent cell where
the 48 px original has a raised foot. With the row loop enabled, choosing 6 selects cell 7
and moves the loop to cells 7–9. Escape cancels pending input. An invalid entry leaves the
previous cell selected. Check the selected cell before saving.

An index counts from zero across each row from the top left. Read the value after clicking
a cell or moving the slider. A jump shares the [same selection](index.tsx) and needs no
search through the raster or list of frames, including index 16,383 on a 128 × 128 grid.
The [field](sheet-details.tsx) accepts a whole decimal index, including full-width digits.
A single cell needs no jump. The tool does not infer engine IDs, match poses or skip blanks.

**Save RGBA cell** names the file by cell number, starting at 1. When comparing files,
the workspace supplies the pane letter so cell 12 in A and B yields `A-frame-12.png` and
`B-frame-12.png`. Keep track of which version you opened on each side.

## Inspect tile joins

In [Texture joins](../../../stories/catalogue/files-and-evidence/texture-joins.stories.tsx), the
left edge of a pond background is transparent. From the selected corner, step left to gold,
up to opaque black, right to translucent cyan and down to the transparent corner.

## Transparent margins

Two [paper boat stickers](../../../stories/catalogue/files-and-evidence/local-assets.stories.tsx)
fit the same canvas. A has one extra pixel at (23, 92) with alpha 1 of 255.
It disappears in the fitted channel preview. Open **Transparent margins** to count
the completely clear columns and rows surrounding the decoded image. Select the left
edge in A to focus that pixel at 8× or closer. Step left to alpha zero. **Fit** keeps
the marker. In B the left edge now points to the boat. Ties go to the topmost pixel
on vertical edges and leftmost on horizontal edges.

The [measurement](margins.tsx) reads the original decoded raster, independent of
zoom, visible channel and pan. On demand each pane reads at most 16,777,216 pixels
in strips of up to 262,144 pixels (1 MiB of RGBA per read). Only the four extreme
positions survive a strip. Yield before reading the next strip. Closing the disclosure,
switching views or replacing the file cancels pending work. Even a single mark in the
last row counts. A fully clear image has no edge to visit. A failed read gives no
measurement. Reopen to retry.

This finds where the outer margins end. Interior specks, intentional shadows,
print thresholds, bleed and machine cutting paths still require separate checks.
