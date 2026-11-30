import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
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
