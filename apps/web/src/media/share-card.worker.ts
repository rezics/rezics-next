import { createKernelClient } from '@rezics/client';
import { env } from 'cloudflare:workers';
import layout from 'satori/layout.wasm?module';
import raster from '@resvg/resvg-wasm/index_bg.wasm?module';
import decodeWebp, { init as initWebp } from '@jsquash/webp/decode.js';
import webpWasm from '@jsquash/webp/codec/dec/webp_dec.wasm?module';
import latin from '@fontsource/source-serif-4/files/source-serif-4-latin-600-normal.woff2?inline';
import extended from '@fontsource/source-serif-4/files/source-serif-4-latin-ext-600-normal.woff2?inline';
import fontUrls from 'virtual:share-card-fonts';
import type { Font } from 'satori/standalone';
import { requestLanguages } from '../kernel/languages';
import { validatePublicOrigin } from '../shell/origin';
import { mediaClient } from './kernel';
import { readBookCardArt } from './share-card-cover';
import { readShareCardPage } from './share-card-page';
import { createShareCardRenderer } from './share-card-renderer';
import { shareCardResponse } from './share-card';
import type { ShareCardPage } from './share-card-projection';
import { localMediaStorage, type LocalMediaBindings, type MediaStorage } from './storage';

const loadedFonts = new Map<string, Font>();
const bindings = env as Partial<
  { PUBLIC_ORIGIN: string; KERNEL_ORIGIN: string; MEDIA: MediaStorage; ASSETS: Fetcher } & LocalMediaBindings
>;

const latinFont = { name: 'Share Serif', source: latin };
const extendedFont = { name: 'Share Serif Extended', source: extended };
const simplifiedFont = { name: 'Share Serif SC', source: fontUrls.simplified };
const traditionalFont = { name: 'Share Serif TC', source: fontUrls.traditional };
const japaneseFont = { name: 'Share Serif JP', source: fontUrls.japanese };
const koreanFont = { name: 'Share Serif KR', source: fontUrls.korean };

async function loadFont({ name, source }: { name: string; source: string }, requestUrl: string): Promise<Font> {
  const cached = loadedFonts.get(source);
  if (cached) return cached;
  const encoded = /^data:[^,]+;base64,(.+)$/.exec(source)?.[1];
  let data: ArrayBuffer;
  if (encoded) {
    data = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0)).buffer;
  } else {
    // The built Worker reads its hashed static font assets through the local binding.
    const response = await bindings.ASSETS?.fetch(new URL(source, requestUrl));
    if (!response?.ok) throw new Error('Share card font asset unavailable');
    if (Number(response.headers.get('content-length')) > 4 * 1024 * 1024) {
      await response.body?.cancel();
      throw new Error('Share card font asset size exceeded');
    }
    data = await response.arrayBuffer();
  }
  if (!data.byteLength || data.byteLength > 4 * 1024 * 1024) throw new Error('Share card font asset size exceeded');
  const font: Font = {
    name,
    data,
    weight: 600,
    style: 'normal',
  };
  loadedFonts.set(source, font);
  return font;
}

function fonts(page: ShareCardPage, requestUrl: string): Promise<Font[]> {
  const text = `${page.title} ${page.book?.detail ?? ''} ${page.book?.author ?? ''} ${page.cover?.credit?.rightsHolder ?? ''} ${page.cover?.credit?.via?.name ?? ''} ${page.cover?.credit?.license ?? ''}`;
  const cjk = new Set<{ name: string; source: string }>();
  if (/\p{Script=Han}/u.test(text))
    cjk.add(
      page.locale === 'zh-Hant'
        ? traditionalFont
        : page.locale === 'ja'
          ? japaneseFont
          : page.locale === 'ko'
            ? koreanFont
            : simplifiedFont,
    );
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) cjk.add(japaneseFont);
  if (/\p{Script=Hangul}/u.test(text)) cjk.add(koreanFont);
  return Promise.all([latinFont, extendedFont, ...cjk].map((source) => loadFont(source, requestUrl)));
}

const render = createShareCardRenderer({ layout, raster });
let webpReady: Promise<void> | undefined;

export function currentShareCardResponse(request: Request): Promise<Response> {
  return shareCardResponse(request, {
    read: async (target) => {
      const origin = bindings.KERNEL_ORIGIN;
      if (!origin) return { kind: 'unavailable' };
      const client = createKernelClient(origin, {
        headers: { 'accept-language': requestLanguages(target.locale).join(', ') },
      });
      return readShareCardPage(client, target);
    },
    render: async (page, format, output) => {
      const canonical =
        format === 'poster' && page.book
          ? new URL(page.book.href, validatePublicOrigin(bindings.PUBLIC_ORIGIN, request.url)).href
          : undefined;
      const storage =
        bindings.LOCAL_MEDIA_ORIGIN && bindings.LOCAL_MEDIA_TOKEN
          ? localMediaStorage({
              LOCAL_MEDIA_ORIGIN: bindings.LOCAL_MEDIA_ORIGIN,
              LOCAL_MEDIA_TOKEN: bindings.LOCAL_MEDIA_TOKEN,
            })
          : bindings.MEDIA;
      const artPromise =
        page.book && page.cover && storage && bindings.KERNEL_ORIGIN
          ? readBookCardArt(mediaClient(bindings.KERNEL_ORIGIN), storage, page.cover, async (bytes) => {
              await (webpReady ??= initWebp(webpWasm));
              return decodeWebp(bytes);
            })
          : undefined;
      const [art, cardFonts] = await Promise.all([artPromise, fonts(page, request.url)]);
      return render(page, { format, output, fonts: cardFonts, art, canonical });
    },
  });
}
