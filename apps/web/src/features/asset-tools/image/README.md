# Image and sprite inspection

This lazy tool receives the host's selected File. With no file it draws an original eight-frame
lantern moth sheet. User files stay in the browser. No asset or source record changes.

- Choose an image, a 3 × 3 repeat or a sprite grid. Repeat mode puts texture seams inside the view.
  The checkerboard shows transparency. Red, green, blue and alpha are separate grayscale views.
- Select a pixel for the decoded RGBA sample. Arrow keys move one pixel, Shift plus an arrow moves ten.
  Zoom in toward a sample or drag to pan. Fit recentres the image. 1:1 maps a source pixel to one CSS pixel.
- Sprite columns, rows and FPS start from available catalogue hints on a user file. Bounds are 128 cells
  per axis, one or more pixels per cell and 1–60 FPS. Frames run in row order after Play. A grid click or
  the frame slider pauses and selects a frame. Fractional cell boundaries round down consistently for
  highlighting, hit testing, playback and export.
- Save RGBA frame requests a local PNG of the full decoded frame at the moment of selection. Channel
  isolation, grid, zoom, checkerboard and sampled pixel markers never appear in the download. Browser
  decoding can apply colour conversion and alpha premultiplication. Embedded metadata is left out.

Supported inputs are browser-decodable PNG, JPEG, WebP, AVIF, GIF and BMP. The preview uses one still
frame of animated sources. Sprite animation uses a sheet with a regular grid and no padding.

The byte cap is 32 MiB. The decoded raster is limited to 8192 pixels per axis and 16,777,216 pixels
overall. The reader also checks fixed-position dimensions before decoding PNG, GIF, BMP and WebP.
The browser decodes JPEG and AVIF before dimension checks. Zoom and tiling repaint the bounded
1600 × 1000 viewport. Sprite playback uses a separate surface up to 512 pixels per axis. Closing the
tool cancels animation, releases image resources and discards pending results.
