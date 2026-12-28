import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { localBytes } from '../local-file.ts';

const rate = 48000;
const frame = 4;
const second = rate * frame;
async function decode(path: string) {
  const format = /\.(wav|mp3)$/i.exec(path)?.[1]?.toLowerCase();
  if (!format) throw new Error('Choose a WAV or MP3 file.');
  const input = await localBytes(path, 32 * 1024 ** 2);
  // No shell, filenames, manifests or external protocols reach the decoder.
  const result = spawnSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-protocol_whitelist',
      'pipe',
      '-f',
      format,
      '-i',
      'pipe:0',
      '-map',
      '0:a:0',
      '-t',
      '301',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-f',
      's16le',
      'pipe:1',
    ],
    { input, timeout: 30000, maxBuffer: second * 302, windowsHide: true },
  );
  if (result.error || result.status !== 0 || !result.stdout.length || result.stdout.length > second * 300)
    throw new Error('Check FFmpeg and supply a decodable excerpt of at most five minutes.');
  return result.stdout;
}

function wave(samples: Buffer) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + samples.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(second, 28);
  header.writeUInt16LE(frame, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

function offset(value: string) {
  if (!/^\d{1,3}(?:\.\d{1,3})?$/.test(value)) throw new Error('Use seconds with at most three decimal places.');
  return Math.round(Number(value) * rate);
}

const [left, right, folder, ...cues] = process.argv.slice(2);
if (!left || !right || !folder || !cues.length || cues.length > 32)
  throw new Error('Supply two files, a new folder and 1–32 startA,startB,duration triples in seconds.');
const a = await decode(left);
const b = await decode(right);
let total = 0;
const passages = cues.map((cue, index) => {
  const fields = cue.split(',');
  if (fields.length !== 3) throw new Error('Each passage needs two independent starts and a duration.');
  const startA = offset(fields[0]!);
  const startB = offset(fields[1]!);
  const length = offset(fields[2]!);
  if (
    !length ||
    length > 60 * rate ||
    (total += length) > 300 * rate ||
    (startA + length) * frame > a.length ||
    (startB + length) * frame > b.length
  )
    throw new Error('Keep each pair within both files and 60 seconds, with at most 300 seconds per side.');
  return { file: String(index + 1).padStart(2, '0') + '.wav', startA, startB, length };
});
await mkdir(folder, { mode: 0o700 });
const report = [];
for (const { file, startA, startB, length } of passages) {
  const first = a.subarray(startA * frame, (startA + length) * frame);
  const next = b.subarray(startB * frame, (startB + length) * frame);
  const gap = Buffer.alloc(second);
  const samples = Buffer.concat([first, gap, next]);
  await writeFile(join(folder, file), wave(samples), { flag: 'wx', mode: 0o600 });
  // Retain digital silence on both sides. Quiet music and codec noise still need a listener.
  const silent = [];
  for (let i = 0; i + second / 10 <= first.length; i += second / 10) {
    const quietA = !first.subarray(i, i + second / 10).some(Boolean);
    const quietB = !next.subarray(i, i + second / 10).some(Boolean);
    if (quietA || quietB) silent.push({ seconds: i / second, side: quietA && quietB ? 'both' : quietA ? 'A' : 'B' });
  }
  report.push({
    file,
    sourceSeconds: [startA / rate, startB / rate],
    duration: length / rate,
    bStartsAt: length / rate + 1,
    silent,
    choice: null,
  });
}
await writeFile(join(folder, 'review.json'), JSON.stringify(report, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
