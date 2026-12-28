import type { ClipTemplate } from '@rezics/web-clipper';
import {
  clipPage,
  matchingEntries,
  sameCapture,
  setConflict,
  SetChanged,
  validSetPlace,
  setPageSize,
  type ResearchSet,
  type SavedClip,
} from '../../capture/saved';
import type { CaptureServices } from '../../capture/services';
import { createBackup, libraryVersion } from '../../capture/backup';
import { annotated, highlighted, discussions, realms, saved, subjects, template } from './fixtures';
import { passageFile, queuePlace } from '../../capture/reading';
import { carry } from '../../capture/snapshots';
import { keptHighlights, resolveHighlights, checkSelection, type KeptHighlights } from '../../capture/kept-highlights';
import { createTab } from './tab';

interface Options {
  tab?: ReturnType<typeof createTab>;
  clips?: SavedClip[];
  sets?: ResearchSet[];
  failReadOnce?: boolean;
  denyOnce?: boolean;
}

export function createCapture(record: (message: string) => void, options: Options = {}): CaptureServices {
  const { readFicTab, readPage, locate, pickField } = options.tab ?? createTab();
  const clips = new Map((options.clips ?? saved).map((clip) => [clip.id, clip]));
  const selections = new Map<string, KeptHighlights>();
  const sets = new Map((options.sets ?? []).map((set) => [set.key, set]));
  let failRead = options.failReadOnce;
  const templates: Record<string, ClipTemplate> = { 'clip-template:coast': template };
  let size: string | null = null;
  let denied = options.denyOnce;
  function access() {
    if (!denied) return true;
    denied = false;
    return false;
  }
  return {
    async sendToFic(source, current) {
      if (!(await current())) throw new Error('Source changed');
      record('Fic draft · ' + source);
    },
    readFicTab,
    readPage,
    readerSize: () => size,
    saveReaderSize(value) {
      size = value;
    },
    locate,
    pickField,
    async listSelections(after) {
      const ordered = [...selections.values()]
        .filter(({ key }) => !after || key > after)
        .sort((a, b) => (a.key < b.key ? -1 : 1));
      return { items: ordered.slice(0, setPageSize), more: ordered.length > setPageSize };
    },
    async saveSelection(name, picks) {
      const row = keptHighlights(name, picks);
      if (selections.has(row.key)) throw Error('This name is in use. Choose another name.');
      resolveHighlights(row.refs, clips, picks);
      selections.set(row.key, row);
    },
    async reopenSelection(row) {
      return resolveHighlights(checkSelection(row, selections.get(row.key)).refs, clips);
    },
    async forgetSelection(row) {
      checkSelection(row, selections.get(row.key));
      selections.delete(row.key);
    },
    async listSets(after) {
      const ordered = [...sets.values()]
        .filter(({ key }) => !after || key > after)
        .sort((a, b) => (a.key < b.key ? -1 : 1));
      return { sets: ordered.slice(0, setPageSize), more: ordered.length > setPageSize };
    },
    async writeSet(change) {
      const previous = 'remove' in change ? change.remove : change.previous;
      const key = 'remove' in change ? change.remove.key : change.save.key;
      const error = setConflict(previous, sets.get(key));
      if (error) throw Error(error);
      if ('remove' in change) sets.delete(key);
      else {
        if (change.save.place && !validSetPlace(change.save, clips.get(change.save.place.id)))
          throw Error('This part is no longer available. Return to the set.');
        sets.set(key, change.save);
      }
    },
    async readSelection(selection, member) {
      const ids = Array.isArray(selection) ? selection : selection.ids;
      if (!Array.isArray(selection)) {
        const conflict = setConflict(selection, sets.get(selection.key));
        if (conflict) throw new SetChanged();
      }
      if (failRead) {
        failRead = false;
        throw Error('Could not read clips.');
      }
      const selected = new Map<string, SavedClip>();
      for (const id of ids) {
        if (member !== undefined && member !== id) continue;
        const clip = clips.get(id);
        if (clip) selected.set(id, clip);
      }
      return selected;
    },
    async scanClips(after, later, signal, visit) {
      const time = (item: SavedClip) => (later ? (item.reading?.added ?? '') : item.captured);
      for (const item of [...clips.values()].sort((a, b) => time(b).localeCompare(time(a)) || (a.id < b.id ? 1 : -1))) {
        signal?.throwIfAborted();
        if (later && !item.reading) continue;
        if (after && (time(item) > after[0] || (time(item) === after[0] && item.id >= after[1]))) continue;
        if (visit(item)) break;
      }
    },
    async listClips(query, after, filters) {
      const term = query.trim().toLowerCase();
      const time = (item: SavedClip) => (filters?.later ? (item.reading?.added ?? '') : item.captured);
      const results = [...clips.values()]
        .filter(
          (item) =>
            !after ||
            time(item) < after[0] ||
            (time(item) === after[0] && (item.id < after[1] || (item.id === after[1] && after[2] !== undefined))),
        )
        .sort((a, b) => time(b).localeCompare(time(a)) || (a.id < b.id ? 1 : -1))
        .flatMap((clip) => matchingEntries(clip, term, filters, after));
      return clipPage(results, filters?.later);
    },
    async copyAnnotation(request) {
      const next = carry(request, clips.get(request.source.id), clips.get(request.target.id));
      clips.set(next.id, next);
      return next;
    },
    async getClip(id) {
      const item = clips.get(id);
      if (!item) throw Error('This clip was deleted. Refresh the list.');
      return item;
    },
    async updateClip(clip, action = 'save') {
      if ((clips.get(clip.id)?.revision ?? 0) !== clip.revision)
        throw Error('The saved version changed. Copy your edits and reopen it.');
      if (!clip.revision && action === 'save') {
        const duplicate = [...clips.values()].find((item) => sameCapture(item, clip));
        if (duplicate) return { duplicate };
      }
      const next = { ...clip, revision: clip.revision + 1 };
      if (action === 'delete') clips.delete(clip.id);
      else clips.set(clip.id, next);
      return next;
    },
    selectBackup() {
      const { blob } = createBackup({
        clips: highlighted,
        sets: [{ name: 'Harbor clocks', key: 'harbor clocks', revision: '1', ids: ['ferry-times', 'hydrophones'] }],
      });
      return new File([blob], 'field-library.json');
    },
    async transferLibrary(signal, restore) {
      signal.throwIfAborted();
      const library = { clips: [...clips.values()], sets: [...sets.values()] };
      if (restore) {
        if (restore.version !== libraryVersion(library)) throw Error('The library changed. Review the backup again.');
        for (const clip of restore.additions.clips) clips.set(clip.id, clip);
        for (const set of restore.additions.sets) sets.set(set.key, set);
      }
      return library;
    },
    selectPassage() {
      const passage = passageFile({
        ...annotated,
        title: 'Harbor soundings',
        url: 'https://survey.example/soundings',
        site: 'Coast survey',
        author: 'Mina Park',
        reading: queuePlace(),
      });
      return new File([passage], 'passage.json', { type: 'application/json' });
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
    async choices(_web, query, signal) {
      signal.throwIfAborted();
      if (!access()) return null;
      if ('realms' in query)
        return query.cursor ? { choices: realms.slice(2), next: null } : { choices: realms.slice(0, 2), next: 'more' };
      const choices =
        'subject' in query
          ? subjects.filter((item) => item.id === query.subject)
          : realms.filter((item) => ('realm' in query ? item.id === query.realm : item.details === query.address));
      return { choices, next: null };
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
