import satori, { init, type Font } from 'satori/standalone';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import type { BookCardArt } from './share-card-cover';
import { ShareCardView } from './share-card-view';
import { shareCardDimensions, type ShareCardOutput } from './share-card';
import type { ShareCardFormat, ShareCardPage } from './share-card-projection';

export type ShareCardAssets = {
  layout: WebAssembly.Module;
  raster: WebAssembly.Module;
};

/** One server-owned renderer per isolate. Only immutable local modules/fonts are retained. */
export function createShareCardRenderer(assets: ShareCardAssets) {
  let layoutReady: Promise<void> | undefined;
  let rasterReady: Promise<void> | undefined;
  return async (
    page: ShareCardPage,
    {
      format,
      output,
      fonts,
      art,
      canonical,
    }: {
      format: ShareCardFormat;
      output: ShareCardOutput;
      fonts: Font[];
      art?: BookCardArt | undefined;
      canonical?: string | undefined;
    },
  ): Promise<Uint8Array<ArrayBuffer>> => {
    await (layoutReady ??= init(assets.layout));
    if (
      !fonts.length ||
      fonts.length > 6 ||
      fonts.reduce((size, font) => size + font.data.byteLength, 0) > 16 * 1024 * 1024
    )
      throw new Error('Share card font bound exceeded');
    const dimensions = shareCardDimensions(format);
    const fontFamily = fonts.map(({ name }) => name).join(', ');
    const svg = await satori(
      <ShareCardView page={page} format={format} art={art} canonical={canonical} fontFamily={fontFamily} />,
      {
        ...dimensions,
        fonts,
        embedFont: true,
      },
    );
    if (output === 'image/svg+xml') return new TextEncoder().encode(svg);
    await (rasterReady ??= initWasm(assets.raster));
    const raster = new Resvg(svg, { font: { loadSystemFonts: false }, fitTo: { mode: 'original' } });
    try {
      const image = raster.render();
      try {
        if (image.width !== dimensions.width || image.height !== dimensions.height)
          throw new Error('Invalid share card dimensions');
        return new Uint8Array(image.asPng());
      } finally {
        image.free();
      }
    } finally {
      raster.free();
    }
  };
}
