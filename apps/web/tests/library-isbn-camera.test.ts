import { expect, test } from 'bun:test';
import { scanIsbnRow } from '../src/library/shelf-scan/barcode';

// Encoded independently as 95 light/dark modules. Use an uneven pixel pitch and
// off-white background so the fixture exercises the viewfinder thresholds too.
const book = '10101110110001001001110100010110010111001100101010111001011100101110010111001011011001000100101';
const translated = '10101110110010111011001100011010010111000110101010101000010000101010000111001010001001100110101';
const serial = '10101110110010001010011101101110100111010001101010101110011011001110100100111010001001011100101';
const damaged = '10101110110001001001110100010110010111001100101010111001011100101110010111001011011001001000101';

function row(bits: string) {
  const frame = '000000000000' + bits + '000000000';
  return Uint8Array.from({ length: Math.floor(frame.length * 3.7) }, (_, x) =>
    frame[Math.floor(x / 3.7)] === '1' ? 36 : 212,
  );
}

test('the camera fallback accepts book barcodes in both directions and skips a valid 977 serial and a bad check digit', () => {
  expect(scanIsbnRow(row(book))).toBe('9784991000027');
  expect(scanIsbnRow(row(translated).reverse())).toBe('9791090636071');
  expect(scanIsbnRow(row(serial))).toBeUndefined();
  expect(scanIsbnRow(row(damaged))).toBeUndefined();
});
