import type { ClipTemplate } from '@rezics/web-clipper';
import { matchingEntry, type SavedClip } from '../../capture/saved';
import type { CaptureServices } from '../../capture/services';
import { annotated, discussions, saved, subjects, template } from './fixtures';
import { createTab } from './tab';

interface Options {
  tab?: ReturnType<typeof createTab>;
  clips?: SavedClip[];
  denyOnce?: boolean;
}

export function createCapture(record: (message: string) => void, options: Options = {}): CaptureServices {
  const { readPage, locate, pickField } = options.tab ?? createTab();
  const clips = new Map((options.clips ?? saved).map((clip) => [clip.id, clip]));
  const templates: Record<string, ClipTemplate> = { 'clip-template:coast': template };
  let denied = options.denyOnce;
  function access() {
    if (!denied) return true;
    denied = false;
    return false;
  }
  return {
    readPage,
    locate,
    pickField,
    async listClips(query, start) {
      const term = query.trim().toLowerCase();
      const results = [...clips.values()]
        .sort((a, b) => b.captured.localeCompare(a.captured))
        .flatMap((clip) => matchingEntry(clip, term) ?? []);
      return { entries: results.slice(start, start + 20), more: results.length > start + 20 };
    },
    async getClip(id) {
      const item = clips.get(id);
      if (!item) throw Error('This clip was deleted. Refresh the list.');
      return item;
    },
    async updateClip(clip, remove) {
      if ((clips.get(clip.id)?.revision ?? 0) !== clip.revision)
        throw Error('The saved version changed. Copy your edits and reopen it.');
      const next = { ...clip, revision: clip.revision + 1 };
      if (remove) clips.delete(clip.id);
      else clips.set(clip.id, next);
      record((remove ? 'Deleted ' : 'Saved ') + clip.title);
      return next;
    },
    selectTemplate() {
      const data = { ...template, name: 'Lead paragraph', body: '#lead' };
      return new File([JSON.stringify(data)], 'lead.json', { type: 'application/json' });
    },
    async listTemplates() {
      return { ...templates };
    },
    async saveTemplate(key, value) {
      templates[key] = value;
      record('Saved template ' + value.name);
    },
    async removeTemplate(key) {
      delete templates[key];
      record('Deleted template');
    },
    async share(data) {
      record('Shared Markdown for ' + data.title);
    },
    async search(_web, query, signal) {
      signal.throwIfAborted();
      if (!access()) return null;
      return subjects.filter(({ label, details }) =>
        (label + ' ' + details).toLowerCase().includes(query.toLowerCase()),
      );
    },
    async listDiscussions(_web, subject, place, cursor, signal) {
      signal.throwIfAborted();
      if (!access()) throw Error('Site access declined.');
      if (subject !== annotated.subjectId || place !== '00000000-0000-8000-8000-000000000000')
        return { entries: [], next: null };
      if (cursor && cursor !== discussions[0].next) return 'expired';
      return discussions[cursor ? 1 : 0];
    },
  };
}
