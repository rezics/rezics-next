import masterMark from '@rezics/ui/brand/rezics.svg?raw';
import { placeholderColors } from '@rezics/ui/cover';
import qrcode from 'qrcode-generator';
import type { BookCardArt } from './share-card-cover';
import { shareCardTitle } from './public-card';
import { shareCardDimensions } from './share-card';
import { shareCardSize, type ShareCardFormat, type ShareCardPage } from './share-card-projection';

// Embed the SVG for the server renderer. Share cards never load a remote logo.
const markUrl = 'data:image/svg+xml;base64,' + btoa(masterMark);

function Brand({ size }: { size: number }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: size, letterSpacing: 3 }}>
      <img alt="" width={size + 6} height={size + 6} src={markUrl} />
      REZICS
    </div>
  );
}

function titleSize(title: string, width: number, maxSize: number) {
  const longest = title
    .split(/[\s\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}-]+/u)
    .reduce((length, word) => Math.max(length, Array.from(word).length), 1);
  return Math.max(26, Math.min(maxSize, width / longest));
}

function BookCover({
  page,
  art,
  width,
  height,
}: {
  page: ShareCardPage;
  art: BookCardArt | undefined;
  width: number;
  height: number;
}) {
  const colors = placeholderColors(page);
  const fit = art ? Math.min(width / art.width, height / art.height) : 1;
  return (
    <div style={{ display: 'flex', width, height, alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      {art ? (
        <img
          src={art.src}
          alt=""
          width={Math.round(art.width * fit)}
          height={Math.round(art.height * fit)}
          style={{ borderRadius: 3, boxShadow: '0px 14px 26px #20292b33' }}
        />
      ) : (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: Math.min(width, Math.round(height * 0.7)),
            height,
            backgroundColor: colors.background,
            color: colors.foreground,
            borderRadius: 3,
            boxShadow: '0px 14px 26px #20292b33',
          }}
        >
          <svg viewBox="0 0 64 64" width="104" height="104" fill="none" stroke={colors.foreground} strokeWidth="1.5">
            <path d="M8 13c9-2 17 0 24 6 7-6 15-8 24-6v36c-9-2-17 0-24 6-7-6-15-8-24-6V13Zm24 6v36M15 23c5 0 8 1 12 3m-12 6c5 0 8 1 12 3m10-9c4-2 7-3 12-3m-12 12c4-2 7-3 12-3" />
          </svg>
        </div>
      )}
    </div>
  );
}

function CanonicalQr({ href }: { href: string }) {
  const code = qrcode(0, 'M');
  code.addData(href);
  code.make();
  const size = code.getModuleCount();
  const viewBoxSize = size + 8;
  const pixels = viewBoxSize * Math.max(2, Math.floor(168 / viewBoxSize));
  const path = [];
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      if (code.isDark(row, column)) path.push(`M${column + 4} ${row + 4}h1v1h-1z`);
    }
  }
  return (
    <svg width={pixels} height={pixels} viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}>
      <rect width={viewBoxSize} height={viewBoxSize} fill="#fff" />
      <path fill="#14252c" d={path.join('')} />
    </svg>
  );
}

function BookCard({
  page,
  format,
  art,
  canonical,
  fontFamily,
}: {
  page: ShareCardPage;
  format: ShareCardFormat;
  art: BookCardArt | undefined;
  canonical: string | undefined;
  fontFamily: string;
}) {
  const poster = format === 'poster';
  const title = shareCardTitle(page.title);
  const byline = [poster ? undefined : page.book?.detail, page.book?.author].filter(Boolean).join(' · ');
  const titleWidth = poster ? 952 : 660;
  const credit = art && page.cover?.credit;
  const attribution = credit
    ? shareCardTitle([credit.rightsHolder, credit.via?.name, credit.license].filter(Boolean).join(' · '), 145)
    : '';
  return (
    <div
      lang={page.locale}
      style={{
        ...shareCardDimensions(format),
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: poster ? 'column' : 'row',
        backgroundColor: '#f6f0e5',
        color: '#172d35',
        fontFamily,
        overflow: 'hidden',
        padding: poster ? 64 : 56,
        gap: poster ? 34 : 52,
        alignItems: 'center',
      }}
    >
      <BookCover page={page} art={art} width={poster ? 580 : 376} height={poster ? 650 : 506} />
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          width: titleWidth,
          flex: 1,
          alignSelf: 'stretch',
          minHeight: 0,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            gap: 14,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'block',
              fontSize: titleSize(title, titleWidth, poster ? 78 : 70),
              fontWeight: 600,
              lineHeight: 1.1,
              lineClamp: 3,
              overflow: 'hidden',
              wordBreak: 'break-word',
            }}
          >
            {title}
          </div>
          {byline && <div style={{ display: 'block', fontSize: 38, lineClamp: 2, color: '#47575a' }}>{byline}</div>}
        </div>
        <div
          style={{
            display: 'flex',
            borderTop: '2px solid #ac9b80',
            paddingTop: 20,
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 24,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
            <Brand size={poster ? 34 : 26} />
            {attribution && (
              <div style={{ display: 'block', lineClamp: 2, fontSize: poster ? 23 : 19, color: '#53605e' }}>
                {attribution}
              </div>
            )}
          </div>
          {poster && canonical && <CanonicalQr href={canonical} />}
        </div>
      </div>
    </div>
  );
}

/** The Cover placeholder's id colour, Work title face, generous inset and ruled byline, in a sharing frame. */
export function ShareCardView({
  page,
  format = 'link',
  art,
  canonical,
  fontFamily = 'Share Serif',
}: {
  page: ShareCardPage;
  format?: ShareCardFormat;
  art?: BookCardArt | undefined;
  canonical?: string | undefined;
  fontFamily?: string;
}) {
  if (page.book)
    return <BookCard page={page} format={format} art={art} canonical={canonical} fontFamily={fontFamily} />;
  const colors = placeholderColors(page);
  const title = shareCardTitle(page.title);
  return (
    <div
      lang={page.locale}
      style={{
        ...shareCardSize,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: 72,
        overflow: 'hidden',
        backgroundColor: colors.background,
        color: colors.foreground,
        fontFamily,
      }}
    >
      <div style={{ display: 'flex', height: 352, overflow: 'hidden' }}>
        <div style={{ fontSize: titleSize(title, 1056, 72), lineHeight: 1.2, fontWeight: 600, lineClamp: 4 }}>
          {title}
        </div>
      </div>
      <div style={{ display: 'flex', paddingTop: 24, borderTop: `1px solid ${colors.foreground}66`, fontSize: 28 }}>
        <Brand size={28} />
      </div>
    </div>
  );
}
