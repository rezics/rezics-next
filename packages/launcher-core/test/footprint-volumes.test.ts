import { expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { exportFootprintVolumes } from '../src/plugins/footprint-volumes.ts';

async function* sessions(count: number, width: number) {
  for (let n = 0; n < count; n++) {
    yield JSON.stringify({
      originId: '00000000-0000-4000-8000-' + String(n).padStart(12, '0'),
      targetId: '019b37c0-182e-7000-8000-000000000400',
      startedAt: '2026-12-01T10:00:00.000Z',
      endedAt: '2026-12-01T10:05:00.000Z',
      durationSeconds: 300,
    }).padEnd(width);
  }
}

for (const [count, width, first] of [
  [50001, 0, 50000],
  [16384, 1023, 16383],
] as const) {
  test(`Launcher publishes ${count} records as independently readable files`, async () => {
    const directory = await mkdtemp(join(tmpdir(), 'footprints-'));
    try {
      const file = join(directory, 'runs.jsonl');
      const summary = await exportFootprintVolumes(file, false, sessions(count, width));
      expect(summary).toMatchObject({ records: count, volumes: 2 });
      const { parts, records } = JSON.parse(await readFile(join(directory, summary.manifest), 'utf8'));
      expect(records).toBe(count);
      expect(parts).toMatchObject([{ file: 'runs.jsonl', records: first }, { records: 1 }]);
      const seen = new Set<string>();
      for (const part of parts) {
        const contents = await readFile(join(directory, part.file));
        expect(contents.length).toBe(part.bytes);
        expect(contents.length).toBeLessThanOrEqual(16 * 1024 * 1024);
        expect(createHash('sha256').update(contents).digest('hex')).toBe(part.sha256);
        const lines = contents.toString().trimEnd().split('\n');
        expect(lines.shift()).toBe('{"format":"rezics-launcher-footprints","version":1}');
        expect(lines.length).toBe(part.records);
        for (const row of lines) seen.add(JSON.parse(row).originId);
      }
      expect(seen.size).toBe(count);
      await expect(exportFootprintVolumes(file, false, sessions(1, 0))).rejects.toThrow(/already a file/);
      expect((await readdir(directory)).length).toBe(3);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
}
