import { typedShelves, type CloudApi, type SourceChoice } from '../../../shared/library-cloud';
import type { GamePickerProps } from './index';

export function id(number: number) {
  return '018943aa-abcd-7abc-9abc-' + String(number).padStart(12, '0');
}

const titles = [
  { subjectId: id(1), title: 'Harbor Pilot' },
  { subjectId: id(2), title: 'Borrowed Satellites' },
  { subjectId: id(6), title: 'Kite Festival' },
  { subjectId: id(3), title: 'After the Last Bell' },
];
const collection: SourceChoice = {
  title: 'Weekend with friends',
  membership: 'curated',
  source: { kind: 'collection', id: id(21) },
};
const novel = { subjectId: id(4), title: 'Night Train' };
const last = { subjectId: id(99), title: 'Summer Train' };
const first = { entries: titles, metadataUnavailable: false, next: 'more' };
const later = { entries: [novel, last], metadataUnavailable: false, next: null };

export function gamePickerFixture(unavailable = false, large = false): GamePickerProps['api'] {
  const directory = large
    ? Array.from({ length: 24 }, (_, i): SourceChoice => ({
        title: 'Game night ' + (i + 1),
        membership: 'curated',
        source: { kind: 'collection', id: id(300 + i) },
      }))
    : [];
  const sourceChoice = (id: string | undefined) =>
    [...typedShelves, ...directory].find(({ source }) => source.id === id) ?? collection;
  const handlers = {
    async openLibrarySources() {
      return { handle: 'temporary', selected: [], saved: null };
    },
    async closeLibrarySources() {},
    async selectLibrarySources(_, [subject]) {
      const item = sourceChoice(subject);
      return { handle: 'selected', selected: [item], saved: null };
    },
    async readLibrarySource(_, subject, cursor) {
      const choice = sourceChoice(subject);
      if (unavailable) {
        unavailable = false;
        return { ...later, entries: [], choice: { ...choice, problem: 'unavailable' } };
      }
      if (choice === collection) return { ...later, choice, entries: [titles[0]!, ...titles] };
      return { ...(cursor || subject === 'visual-novels' ? later : first), choice };
    },
    async listLibraryCollections(_, cursor) {
      return cursor
        ? { status: 'ready', choices: [collection], next: null }
        : { status: 'ready', choices: directory, next: 'more' };
    },
    async searchLibraryPlatforms() {
      return { matches: [{ id: id(50), title: 'Steam' }], next: null };
    },
    async readOwnedGames(_, __, cursor) {
      return { status: 'ready', page: cursor ? later : { ...first, entries: [], metadataUnavailable: true } };
    },
  } satisfies Partial<CloudApi>;
  return {
    async searchInstallGames(term, cursor) {
      if (term === 'Disc') return { matches: [{ id: id(91).replace('7abc', '4abc'), title: 'Disc' }], next: null };
      if (!term.toLowerCase().includes('train')) return { matches: [{ id: id(1), title: 'Harbor Pilot' }], next: null };
      return cursor
        ? { matches: [{ id: id(4), title: 'Night Train', description: 'Visual novel' }], next: null }
        : {
            matches: Array.from({ length: 8 }, (_, index) => ({ id: id(108 + index), title: 'Night Train' })),
            next: 'ninth',
          };
    },
    async runCloudCommand(_, command, args) {
      const fn = handlers[command as keyof typeof handlers];
      return Reflect.apply(fn, handlers, args);
    },
  };
}
