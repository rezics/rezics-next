import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  maximumWorkspacePins,
  readWorkspaceState,
  restoreWindowBounds,
  writeWorkspaceState,
  type WorkspaceState,
} from '../src/workspace-restore';

const subjectId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const bounds = { x: 40, y: 50, width: 920, height: 680 };

function withWorkspace(run: (path: string, profile: string) => void) {
  const profile = mkdtempSync(join(tmpdir(), 'rezics-desktop-workspace-'));
  try {
    run(join(profile, 'workspace.json'), profile);
  } finally {
    rmSync(profile, { force: true, recursive: true });
  }
}

test('checkpoints the exact Subject and window without retaining page or session data', () => {
  withWorkspace((path, profile) => {
    expect(readWorkspaceState(path)).toBeUndefined();
    const snapshot = {
      version: 1,
      bounds: { ...bounds, screenTitle: 'Private work title' },
      maximized: false,
      subject: { id: subjectId, locale: 'zh-Hant', href: '/private?token=secret', title: 'Private work title' },
      accessToken: 'secret',
    } as const;
    writeWorkspaceState(path, snapshot);
    expect(readWorkspaceState(path)).toEqual({
      version: 1,
      bounds,
      maximized: false,
      subject: { id: subjectId, locale: 'zh-Hant' },
    });
    expect(readFileSync(path, 'utf8')).not.toContain('secret');
    expect(readFileSync(path, 'utf8')).not.toContain('Private work title');

    writeWorkspaceState(path, { version: 1, bounds, maximized: true });
    expect(readWorkspaceState(path)).toEqual({ version: 1, bounds, maximized: true });
    expect(readdirSync(profile)).toEqual(['workspace.json']);
  });
});

test('rejects malformed or oversized checkpoints and accepts a subsequent valid checkpoint', () => {
  withWorkspace((path) => {
    const badCheckpoints = [
      '[1]',
      '{"version":1,',
      '{"version":2}',
      '{"version":1,"subject":{"id":"foo"}}',
      JSON.stringify({ version: 1, subject: { id: subjectId, locale: '../../en' } }),
      '{"version":1,"bounds":{"x":1e400,"y":120,"width":920,"height":680}}',
      JSON.stringify({ version: 1, bounds: { ...bounds, width: 0 } }),
      '{"version":1,"maximized":"true"}',
      JSON.stringify({ version: 1, large: ' '.repeat(1024) }),
      Buffer.from([0xc0, 0x80]),
    ];
    for (const input of badCheckpoints) {
      writeFileSync(path, input);
      expect(readWorkspaceState(path)).toBeUndefined();
    }
    writeWorkspaceState(path, { version: 1, subject: { id: subjectId } });
    expect(readWorkspaceState(path)).toEqual({ version: 1, subject: { id: subjectId } });
    expect(() => writeWorkspaceState(path, { version: 2 } as unknown as WorkspaceState)).toThrow(TypeError);
    expect(readWorkspaceState(path)).toEqual({ version: 1, subject: { id: subjectId } });
  });
});

test('accepts only a canonical Book chapter locator alongside the existing Subject and pins', () => {
  withWorkspace((path) => {
    const query = new URLSearchParams({
      view: 'chapter',
      release: subjectId,
      occurrence: subjectId,
      bodyPost: subjectId,
      bodyRevision: subjectId,
      bodySha256: 'a'.repeat(64),
      bodyLanguage: 'zh-Hans',
    });
    const chapter = `/fr/books/${subjectId}/read?${query}`;
    const snapshot: WorkspaceState = {
      version: 1,
      subject: { id: subjectId, locale: 'fr' },
      chapter,
      bounds,
      maximized: true,
      pins: ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko'].map((locale) => ({ id: subjectId, locale })),
    };
    writeWorkspaceState(path, snapshot);
    expect(readWorkspaceState(path)).toEqual(snapshot);
    const manuscript = chapter.replace('bodyPost=' + subjectId, 'bodyDocument=0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02');
    const restored = { ...snapshot, chapter: manuscript };
    writeWorkspaceState(path, restored);
    expect(readWorkspaceState(path)).toEqual(restored);
    for (const invalid of [
      `https://rezics.com${chapter}`,
      chapter + '&language=fr',
      chapter + '#paragraph',
      manuscript + '&bodyPost=' + subjectId,
    ]) {
      expect(() => writeWorkspaceState(path, { ...snapshot, chapter: invalid })).toThrow(TypeError);
      expect(readWorkspaceState(path)).toEqual(restored);
    }
  });
});

test('checkpoints up to five exact Subject and locale pins in order with only their identity', () => {
  withWorkspace((path) => {
    const pins = [
      { id: subjectId, locale: 'en' },
      { id: subjectId, locale: 'zh-Hant' },
      { id: subjectId, locale: 'ja' },
      { id: subjectId, locale: 'ko' },
      { id: subjectId, locale: 'de' },
    ];
    expect(pins).toHaveLength(maximumWorkspacePins);
    const snapshot = {
      version: 1,
      subject: { id: subjectId },
      pins: pins.map((pin) => ({ ...pin, title: 'Private work title', href: '/private?token=secret' })),
    } as const;
    writeWorkspaceState(path, snapshot);
    const expected = { version: 1, subject: { id: subjectId }, pins } satisfies WorkspaceState;
    expect(readWorkspaceState(path)).toEqual(expected);
    expect(JSON.parse(readFileSync(path, 'utf8'))).toEqual(expected);

    writeWorkspaceState(path, { version: 1, pins: [] });
    expect(readWorkspaceState(path)).toEqual({ version: 1, pins: [] });
  });
});

test('rejects malformed, over-limit or duplicate pins before replacing a valid checkpoint', () => {
  withWorkspace((path) => {
    const valid: WorkspaceState = { version: 1, pins: [{ id: subjectId, locale: 'en' }] };
    const invalidPins = [
      null,
      { id: subjectId, locale: 'en' },
      [null],
      [{ id: 'subject-slug', locale: 'en' }],
      [{ id: subjectId.toUpperCase(), locale: 'en' }],
      [{ id: subjectId }],
      [{ id: subjectId, locale: 'unsupported' }],
      [
        { id: subjectId, locale: 'en' },
        { id: subjectId, locale: 'en' },
      ],
      ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de'].map((locale) => ({ id: subjectId, locale })),
    ];
    for (const pins of invalidPins) {
      writeWorkspaceState(path, valid);
      expect(() => writeWorkspaceState(path, { version: 1, pins } as WorkspaceState)).toThrow(TypeError);
      expect(readWorkspaceState(path)).toEqual(valid);

      writeFileSync(path, JSON.stringify({ version: 1, pins }));
      expect(readWorkspaceState(path)).toBeUndefined();
    }
  });
});

test('discards a failed replacement and leaves the existing destination intact', () => {
  withWorkspace((path, profile) => {
    mkdirSync(path);
    expect(() => writeWorkspaceState(path, { version: 1, bounds })).toThrow();
    expect(readWorkspaceState(path)).toBeUndefined();
    expect(readdirSync(profile)).toEqual(['workspace.json']);
  });
});

test('restores bounds on the best matching display and centers windows from detached displays', () => {
  const primary = { x: 0, y: 24, width: 1440, height: 876 };
  const secondary = { x: -1280, y: 0, width: 1280, height: 800 };
  expect(restoreWindowBounds(bounds, [primary, secondary])).toEqual(bounds);
  expect(restoreWindowBounds({ ...bounds, x: -1200 }, [primary, secondary])).toEqual({ ...bounds, x: -1200 });
  expect(restoreWindowBounds({ ...bounds, x: -1750 }, [primary, secondary])).toEqual({ ...bounds, x: -1280 });
  expect(restoreWindowBounds({ ...bounds, x: -3500 }, [primary, secondary])).toEqual({ ...bounds, x: 260, y: 122 });
  expect(restoreWindowBounds({ x: 0, y: 0, width: 1600, height: 1000 }, [primary])).toEqual(primary);
  expect(restoreWindowBounds(bounds, [])).toBeUndefined();
});
