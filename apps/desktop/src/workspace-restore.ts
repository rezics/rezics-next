import { randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  fstatSync,
  fsyncSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { isBookChapterCheckpoint, isSubjectId, isSubjectLocale } from './protocol';
import { workspaceForKey, type WorkspaceKey } from './workspace-menu';

export type WorkspaceSubject = { id: string; locale?: string };
export type WorkspacePin = { id: string; locale: string };
export type WindowBounds = { x: number; y: number; width: number; height: number };
export type WorkspaceState = {
  version: 1;
  startup?: { key: WorkspaceKey; locale?: string };
  subject?: WorkspaceSubject;
  chapter?: string;
  pins?: WorkspacePin[];
  bounds?: WindowBounds;
  maximized?: boolean;
};

export const maximumWorkspacePins = 5;
const maximumStateBytes = 1024;
const maximumCoordinate = 1_000_000;

export function readWorkspaceState(path: string): (WorkspaceState & { invalidStartup?: true }) | undefined {
  try {
    if (!lstatSync(path).isFile()) return undefined;
    const file = openSync(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      if (!fstatSync(file).isFile()) return undefined;
      const bytes = Buffer.alloc(maximumStateBytes + 1);
      let length = 0;
      while (length < bytes.length) {
        const count = readSync(file, bytes, length, bytes.length - length, null);
        if (count === 0) break;
        length += count;
      }
      if (length > maximumStateBytes) return undefined;
      const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
      const state = workspaceState(value);
      // A retired choice opens Home once, without losing the independent reading checkpoint.
      if (state && record(value) && value.startup !== undefined && !state.startup)
        return { ...state, invalidStartup: true };
      return state;
    } finally {
      closeSync(file);
    }
  } catch {
    return undefined;
  }
}

export function writeWorkspaceState(path: string, state: WorkspaceState): void {
  const snapshot = workspaceState(state);
  if (!snapshot) throw new TypeError('Invalid desktop workspace state.');
  const parent = dirname(path);
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const temporary = join(parent, `.workspace-${randomUUID()}.tmp`);
  const file = openSync(temporary, 'wx', 0o600);
  try {
    try {
      writeFileSync(file, JSON.stringify(snapshot), 'utf8');
      fsyncSync(file);
    } finally {
      closeSync(file);
    }
    renameSync(temporary, path);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function restoreWindowBounds(
  bounds: WindowBounds | undefined,
  workAreas: readonly WindowBounds[],
): WindowBounds | undefined {
  if (!bounds || !windowBounds(bounds)) return undefined;
  let display: WindowBounds | undefined;
  let overlap = 0;
  for (const area of workAreas) {
    if (!windowBounds(area)) continue;
    const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
    const height = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
    const intersection = Math.max(width, 0) * Math.max(height, 0);
    if (!display || intersection > overlap) {
      display = area;
      overlap = intersection;
    }
  }
  if (!display) return undefined;
  const width = Math.min(bounds.width, display.width);
  const height = Math.min(bounds.height, display.height);
  return {
    x: overlap
      ? clamp(bounds.x, display.x, display.x + display.width - width)
      : display.x + Math.floor((display.width - width) / 2),
    y: overlap
      ? clamp(bounds.y, display.y, display.y + display.height - height)
      : display.y + Math.floor((display.height - height) / 2),
    width,
    height,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function workspaceState(value: unknown): WorkspaceState | undefined {
  if (!record(value) || value.version !== 1) return undefined;
  const state: WorkspaceState = { version: 1 };
  if (record(value.startup)) {
    const workspace = workspaceForKey(value.startup.key);
    const { locale } = value.startup;
    if (workspace && (locale === undefined || isSubjectLocale(locale))) {
      state.startup = locale ? { key: workspace.key, locale } : { key: workspace.key };
    }
  }
  if (value.subject !== undefined) {
    if (!record(value.subject) || !isSubjectId(value.subject.id)) return undefined;
    state.subject = { id: value.subject.id };
    if (value.subject.locale !== undefined) {
      if (!isSubjectLocale(value.subject.locale)) return undefined;
      state.subject.locale = value.subject.locale;
    }
  }
  if (value.chapter !== undefined) {
    if (!isBookChapterCheckpoint(value.chapter)) return undefined;
    state.chapter = value.chapter;
  }
  if (value.pins !== undefined) {
    const pins = workspacePins(value.pins);
    if (!pins) return undefined;
    state.pins = pins;
  }
  if (value.bounds !== undefined) {
    const bounds = windowBounds(value.bounds);
    if (!bounds) return undefined;
    state.bounds = bounds;
  }
  if (value.maximized !== undefined) {
    if (typeof value.maximized !== 'boolean') return undefined;
    state.maximized = value.maximized;
  }
  return state;
}

function workspacePins(value: unknown): WorkspacePin[] | undefined {
  if (!Array.isArray(value) || value.length > maximumWorkspacePins) return undefined;
  const pins: WorkspacePin[] = [];
  const identities = new Set<string>();
  for (const pin of value) {
    if (!record(pin)) return undefined;
    const { id, locale } = pin;
    if (!isSubjectId(id) || id !== id.toLowerCase() || !isSubjectLocale(locale)) return undefined;
    const identity = `${id}/${locale}`;
    if (identities.has(identity)) return undefined;
    identities.add(identity);
    pins.push({ id, locale });
  }
  return pins;
}

function windowBounds(value: unknown): WindowBounds | undefined {
  if (!record(value)) return undefined;
  const { x, y, width, height } = value;
  if (!coordinate(x) || !coordinate(y) || !coordinate(width) || !coordinate(height) || width < 1 || height < 1) {
    return undefined;
  }
  return { x, y, width, height };
}

function coordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= maximumCoordinate;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
