import { normalizeBookIsbn } from '../../books/catalogue/isbn-intake';

// GS1 General Specifications §5.2.2. Each digit has four runs spanning seven modules.
// Set C has the same widths as A. B reverses them. All book EANs start with 9 (ABBABA).
const widths = ['3211', '2221', '2122', '1411', '1132', '1231', '1114', '1312', '1213', '3112'].map((pattern) =>
  Array.from(pattern, Number),
);

function digit(runs: number[], at: number, reversed: boolean): number {
  const scale = 7 / (runs[at]! + runs[at + 1]! + runs[at + 2]! + runs[at + 3]!);
  let leastError = 1.8;
  let best = -1;
  for (const [value, pattern] of widths.entries()) {
    let error = 0;
    for (let i = 0; i < 4; i++) error += Math.abs(runs[at + i]! * scale - pattern[reversed ? 3 - i : i]!);
    if (error < leastError) {
      best = value;
      leastError = error;
    }
  }
  return best;
}

function readRuns(runs: number[]): string | undefined {
  // White quiet zone, 3 guard runs, 24 left, 5 centre, 24 right, 3 guard, white quiet zone.
  for (let start = 1; start + 59 < runs.length; start += 2) {
    if (runs[start - 1]! < 6 || runs[start + 59]! < 6) continue;
    let span = 0;
    for (let i = 0; i < 59; i++) span += runs[start + i]!;
    const unit = span / 95;
    if (unit < 1.8 || runs[start - 1]! < unit * 3 || runs[start + 59]! < unit * 3) continue;
    const guards = [0, 1, 2, 27, 28, 29, 30, 31, 56, 57, 58];
    if (guards.some((i) => Math.abs(runs[start + i]! / unit - 1) > 0.7)) continue;
    let digits = '9';
    for (let i = 0; i < 12; i++) {
      const value = digit(runs, start + (i < 6 ? 3 : 8) + 4 * i, i === 1 || i === 2 || i === 4);
      if (value < 0) break;
      digits += value;
    }
    if (digits.length === 13 && normalizeBookIsbn(digits)) return digits;
  }
}

/** One horizontal row of luminance samples from the viewfinder. */
export function scanIsbnRow(row: Uint8Array): string | undefined {
  let low = 255;
  let high = 0;
  for (const value of row) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  if (high - low < 40) return;
  const threshold = (high + low) / 2;
  const runs = [0];
  let dark = false;
  for (const value of row) {
    const nextDark = value < threshold;
    if (nextDark !== dark) {
      dark = nextDark;
      runs.push(0);
    }
    runs[runs.length - 1] = runs[runs.length - 1]! + 1;
  }
  if (dark) runs.push(0);
  return readRuns(runs) ?? readRuns(runs.reverse());
}

type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorClass = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

async function nativeDetector(): Promise<Detector | undefined> {
  const Detector = (window as Window & { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  try {
    if (Detector && (await Detector.getSupportedFormats()).includes('ean_13'))
      return new Detector({ formats: ['ean_13'] });
  } catch {
    // Some browsers expose the constructor without a working detector.
  }
}

export async function isbnFrameReader(video: HTMLVideoElement) {
  let detector = await nativeDetector();
  const canvas = document.createElement('canvas');
  const rows = 7;
  canvas.height = rows;
  return async (): Promise<string | undefined> => {
    if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return;
    if (detector) {
      try {
        const codes = await detector.detect(video);
        const books = new Set(codes.map(({ rawValue }) => normalizeBookIsbn(rawValue)).filter(Boolean));
        return books.size === 1 ? books.values().next().value : undefined;
      } catch {
        detector = undefined;
      }
    }
    // Bound readback to seven lines around the guide, even on a high-resolution phone.
    const width = Math.min(1280, video.videoWidth);
    if (canvas.width !== width) canvas.width = width;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('No camera frame reader');
    for (let y = 0; y < rows; y++) {
      const sourceY = Math.floor(video.videoHeight / 2 + ((y - 3) * width) / 40);
      ctx.drawImage(video, 0, sourceY, video.videoWidth, 1, 0, y, width, 1);
    }
    const pixels = ctx.getImageData(0, 0, width, rows).data;
    const row = new Uint8Array(width);
    const books = new Set<string>();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        row[x] = (pixels[p]! + 2 * pixels[p + 1]! + pixels[p + 2]!) / 4;
      }
      const isbn = scanIsbnRow(row);
      if (isbn) books.add(isbn);
    }
    return books.size === 1 ? books.values().next().value : undefined;
  };
}
