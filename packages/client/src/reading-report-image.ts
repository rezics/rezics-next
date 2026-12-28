/** The shareable subset of a private report. Counts stay lossless through export. */
export type ReadingReportImageData = Readonly<{
  year: number;
  month: number | null;
  filtered?: boolean;
  books: string;
  pages: string | null;
  seconds: string | null;
  streak: number | null;
  breakdown: { title: string; rows: readonly { label: string; count: string }[] } | null;
}>;

export type ReadingReportImageFields = Partial<Record<'books' | 'pages' | 'seconds' | 'streak' | 'breakdown', boolean>>;
export type ReadingReportImageLabels = {
  title: string;
  filtered: string;
  books: string;
  pages: string;
  seconds: string;
  streak: string;
};
export const readingReportImageSize = { width: 1080, height: 1350 } as const;

const english: ReadingReportImageLabels = {
  title: 'My reading',
  filtered: 'Selected reads',
  books: 'Books finished',
  pages: 'Pages logged',
  seconds: 'Listening time',
  streak: 'Longest finish streak (days)',
};

function caption(value: string): string {
  // One bounded line. Remove XML controls and direction overrides from catalogue labels.
  const line = value
    .slice(0, 160)
    .toWellFormed()
    .replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufffe\uffff]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  const chars = Array.from(line);
  return chars.length > 32 ? chars.slice(0, 31).join('') + '…' : line;
}

function xml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

function quantity(value: string, decimal = false) {
  if (typeof value !== 'string' || value.length > 48 || !(decimal ? /^\d+(?:\.\d{1,6})?$/ : /^\d+$/).test(value))
    throw new RangeError('Invalid report quantity');
  return value;
}

function listeningTime(seconds: string) {
  const value = BigInt(quantity(seconds));
  const pair = (n: bigint) => String(n).padStart(2, '0');
  return `${value / 3600n}:${pair((value / 60n) % 60n)}:${pair(value % 60n)}`;
}

function fit(text: string, size: number, width: number) {
  // Scale long numbers and wide-script labels instead of rounding or dropping values.
  const em = Array.from(text).reduce((sum, char) => sum + (/[a-z0-9 .:,-]/.test(char) ? 0.62 : 1), 0);
  return Math.min(size, Math.floor(width / Math.max(1, em)));
}

const sprig = `<path fill="none" stroke="#65998c" stroke-width="7" stroke-linecap="round" d="M351 1048 Q108 933 185 634"/>
    <path d="M183 645q-20-72 42-110-3 70-42 110M170 727q-63-25-67-100 69 51 67 100M167 780q-2-66 86-117-27 93-86 117M177 851q-70-15-98-95 81 27 98 95M194 892q-10-73 62-127-9 90-62 127M240 962q-82 3-125-66 93 8 125 66M274 995q-41-54 15-131 13 88-15 131M343 1045q-61 35-139-9 79-28 139 9"/>`;

const book = `<g transform="translate(680 10)">
  <circle cx="165" cy="150" r="97" fill="#efaa65"/>
  <path d="M68 152h194M74 181h182M90 210h150" stroke="#193b3c" stroke-width="5"/>
  <path d="M0 225q85-4 165 50 80-54 165-50v40q-76 0-165 43Q76 265 0 265Z" fill="#75b5a8"/>
  <path d="M13 170q86 0 152 74 66-74 152-74v76q-86 0-152 48Q99 246 13 246Z" fill="#faf2dd"/>
  <path d="M165 244v50m0-20q-74-60-140-62m140 62q74-60 140-62M165 259q-74-66-140-67m140 67q74-66 140-67"
      stroke="#193b3c" stroke-width="4" fill="none"/>
  <path d="M25 61v48M1 85h48m246-63v42m-21-21h42" stroke="#faf2dd" stroke-width="5"/>
</g>`;

/**
 * Render only explicitly selected fields. A breakdown includes the first three supplied rows.
 * The same projection feeds the artwork, accessible text and SVG title. No remote resources.
 */
export function readingReportImage(
  data: ReadingReportImageData,
  include: ReadingReportImageFields,
  labels: ReadingReportImageLabels = english,
): { svg: string; alt: string } {
  const { year, month } = data;
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    (month !== null && (!Number.isInteger(month) || month < 1 || month > 12))
  )
    throw new RangeError('Invalid reading period');

  const period = String(year).padStart(4, '0') + (month === null ? '' : ' / ' + String(month).padStart(2, '0'));
  const title = caption(data.filtered ? labels.filtered : labels.title);
  const metrics: { label: string; value: string }[] = [];
  if (include.books === true) metrics.push({ label: caption(labels.books), value: quantity(data.books) });
  if (include.pages === true && data.pages !== null)
    metrics.push({ label: caption(labels.pages), value: quantity(data.pages, true) });
  if (include.seconds === true && data.seconds !== null)
    metrics.push({ label: caption(labels.seconds), value: listeningTime(data.seconds) });
  if (include.streak === true && data.streak !== null)
    metrics.push({ label: caption(labels.streak), value: quantity(String(data.streak)) });

  const chart = include.breakdown === true ? data.breakdown : null;
  const rows =
    chart?.rows.slice(0, 3).map(({ label, count }) => ({ label: caption(label), value: quantity(count) })) ?? [];
  const [hero, ...others] = metrics;
  if (!hero && !rows.length) throw new RangeError('Select at least one reported value');
  const heading = chart && rows.length ? caption(chart.title) : '';
  const describe = ({ label, value }: { label: string; value: string }) => `${label} ${value}`;
  const alt = [title, period, ...metrics.map(describe), heading, ...rows.map(describe)].filter(Boolean).join(' · ');

  // Give a lone statistic the whole page, then make room for each additional line.
  const top = 360;
  const rowHeight = hero ? 84 : 142;
  const chartTop = 1220 - (rows.length ? rowHeight * (rows.length + 1) : 0);
  const heroHeight = chartTop - top - others.length * 106;
  const { width, height } = readingReportImageSize;
  const image = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" font-family="Arial, sans-serif" fill="#193b3c">`,
    `<title>${xml(alt)}</title>`,
    '<path fill="#faf5e8" d="M0 0h1080v1350H0z"/><path d="M0 0h1080v360H0z"/>',
    `<text x="76" y="121" font-size="${fit(title, 62, 580)}" fill="#faf2dd">${xml(title)}</text>`,
    `<text x="70" y="270" font-family="Georgia, serif" font-size="${fit(period, 139, 580)}" fill="#faf2dd">${period}</text>`,
    book,
  ];
  if (hero) {
    const framed =
      metrics.length === 1 && rows.length === 0 && hero.value.length <= 3 && fit(hero.label, 48, 470) >= 36;
    if (framed) image.push(`<g fill="#65998c">${sprig}<g transform="translate(1080 0) scale(-1 1)">${sprig}</g></g>`);
    const size = fit(hero.value, Math.min(318, Math.floor(heroHeight * 0.55)), framed ? 490 : 900);
    const baseline = Math.round(top + heroHeight / 2 + size * 0.33 - 34);
    image.push(
      `<text x="540" y="${baseline}" text-anchor="middle" font-family="Georgia, serif" font-size="${size}" fill="#a44327">${hero.value}</text>`,
      `<text x="540" y="${baseline + 70}" text-anchor="middle" font-size="${fit(hero.label, 48, framed ? 470 : 920)}">${xml(hero.label)}</text>`,
    );
  }
  function line(y: number, label: string, value: string) {
    image.push(
      `<path d="M76 ${y - 56}h928" stroke="#c2c7b9" stroke-width="2"/>`,
      `<text x="76" y="${y}" font-size="${fit(label, 42, 660)}">${xml(label)}</text>`,
      `<text x="1004" y="${y}" font-size="${fit(value, 46, 245)}" text-anchor="end" font-weight="bold">${value}</text>`,
    );
  }
  others.forEach(({ label, value }, i) => line(top + heroHeight + 60 + i * 106, label, value));
  if (rows.length) {
    const start = hero ? chartTop : top + Math.floor(heroHeight / 2);
    image.push(
      `<text x="76" y="${start + 54}" font-size="${fit(heading, 45, 910)}" font-weight="bold" fill="#a44327">${xml(heading)}</text>`,
    );
    rows.forEach(({ label, value }, i) => line(start + 54 + (i + 1) * rowHeight, label, value));
  }
  image.push(
    '<path d="M76 1270h318m292 0h318" stroke="#75a498" stroke-width="3"/>',
    '<text x="540" y="1285" text-anchor="middle" font-size="40" font-weight="bold" letter-spacing="7">REZICS</text>',
    '</svg>',
  );
  return { svg: image.join(''), alt };
}
