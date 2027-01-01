import { type MouseEvent, useState } from 'react';
import { proposal, type Request, type ReviewAction } from '@rezics/browser-sdk';
import mark from '@rezics/ui/brand/rezics.svg?url';
import classics from '../../../../fixtures/literature/classics.json';
import { useRecord } from '../../../browser-extension/src/stories/record';
import { catalogueChanged, editCatalogue, type Catalogue } from '../catalogue';
import { examples } from '../examples';
import { fileDigest, readRelease, sameRelease, starter, type Release } from '../release';
import { href } from '../review';
import { ScriptsManager } from '../scripts-manager';
import type { ManagerEvents, ManagerServices } from '../services';

const novel = classics.works.find((work) => work.key === 'ulysses')!;
const reading = examples.find((row) => row.name === 'Reading time' && row.version === '1.0.0')!;
const upgrade = examples.find((row) => row.name === 'Reading time' && row.version === '1.1.0')!;
const books = examples.find((row) => row.name === 'Book finder')!;
const notebook = examples.find((row) => row.name === 'Quotation notebook')!;
const transcript = examples.find((row) => row.name === 'Transcript reader')!;
const lookup = readRelease(starter.replace('My reading tool', 'Selected title search'));
const community = readRelease(
  starter
    .replace('My reading tool', 'Tides companion')
    .replace('@namespace local', '@namespace coast.example\n// @author Mira Lee\n// @license MIT')
    .replace('https://example.org', 'https://tides.example.org'),
);
const longRelease = readRelease(
  starter
    .replace('My reading tool', 'Cross-reference selected passages in the historical newspaper collection')
    .replace('example.org', 'archive.historical-newspapers-and-periodicals-digital-collection.example.org')
    .replace(/^\/\/ @description .*\n/m, ''),
);
const publicId = '6c524b78-97e7-4000-830d-000000001200';
const firstReleaseIds = Array.from({ length: 8 }, (_, i) =>
  publicId.replace('-97e7-', '-97e' + (i + 8).toString(16) + '-'),
);

// Comment-only records for reviewing two packages with the same display name.
function archiveVersion(version: string, hosts: string[]) {
  return readRelease(
    [
      '// ==UserScript==',
      '// @name Reading time',
      '// @namespace archive.example',
      '// @author Rowan Lake',
      '// @description Estimate reading time for archive articles.',
      '// @version ' + version,
      ...hosts.map((host) => '// @match https://' + host + '/*'),
      '// @grant none',
      '// ==/UserScript==',
      '// Archive preview',
    ].join('\n'),
  );
}
const archive = archiveVersion('1.9.0', ['books.example', 'journals.example', 'papers.example']);

const paths = {
  saveConflict: href('catalogue', archive),
  changedOriginal: href('catalogue', archive),
  compare: '#installed',
  catalogue: '#catalogue',
  long: href('catalogue', longRelease),
  release: href('catalogue', transcript),
  installed: href('installed', reading),
  upgrade: href('catalogue', upgrade),
  denied: href('catalogue', upgrade),
  retry: href('installed', reading),
  access: href('installed', notebook),
  disabled: href('installed', transcript),
  paused: href('installed', reading),
  empty: '#installed',
  community: '#community',
  communityDirectory: '#community',
  editor: '#editor',
  requests: '#requests',
  sdk: '#sdk',
};
type Visit = keyof typeof paths;

function catalogue(visit: Visit): Catalogue {
  if (visit === 'saveConflict' || visit === 'changedOriginal') {
    return {
      releases: [archive, archiveVersion('1.10.0', ['books.example'])],
      revision: 'initial',
      installed: [],
    };
  }
  let book: Catalogue = { releases: examples, revision: 'initial', installed: [] };
  if (visit === 'long') return editCatalogue(book, { type: 'save', source: longRelease.source });
  if (visit === 'empty') return book;
  book = editCatalogue(book, { type: 'save', source: lookup.source });
  for (const release of [reading, books, notebook, lookup]) {
    book = editCatalogue(book, { type: 'apply', release, enabled: true, sites: release.sites });
  }
  if (visit === 'compare') {
    for (const release of [
      archiveVersion('1.7.0', ['books.example']),
      archiveVersion('1.8.0', ['books.example', 'papers.example']),
      archive,
      archiveVersion('1.10.0', ['books.example', 'reviews.example']),
    ])
      book = editCatalogue(book, { type: 'save', source: release.source });
    book = editCatalogue(book, { type: 'apply', release: archive, enabled: false, sites: archive.sites.slice(0, 2) });
  }
  if (visit === 'disabled') {
    book = editCatalogue(book, { type: 'apply', release: transcript, enabled: false, sites: transcript.sites });
  }
  return book;
}

function requests(book: Catalogue): Request[] {
  if (!book.installed.length) return [];
  function from(release: Release, action: ReviewAction, text: string): Request {
    const entry = book.installed.find((row) => sameRelease(row, release))!;
    return {
      ...proposal(action, text),
      name: release.name,
      version: release.version,
      origin: new URL(release === notebook ? novel.source : entry.sites[0]!).origin,
      installation: entry.channel,
      id: action,
    };
  }
  const source = '\n\n' + novel.title.en + ' · ' + novel.author.label.en + '\n' + novel.source;
  return [
    from(books, 'RZ.library', novel.title.en),
    from(
      notebook,
      'RZ.notes',
      'Stately, plump Buck Mulligan came from the stairhead, bearing a bowl of lather on which a mirror and a razor lay crossed.' +
        source,
    ),
    from(lookup, 'RZ.subjects.search', 'Tides'),
    from(
      notebook,
      'RZ.export',
      'A yellow dressinggown, ungirdled, was sustained gently behind him on the mild morning air.' + source,
    ),
  ];
}

function preview(visit: Visit, record: (message: string) => void): ManagerServices {
  let book = catalogue(visit);
  let inbox = requests(book);
  let path = paths[visit];
  let deny = visit === 'denied';
  let attempts = 0;
  let events: ManagerEvents | undefined;

  return {
    path: () => path,
    navigate(next) {
      path = next;
      events?.navigate(next);
    },
    subscribe(listener) {
      events = listener;
      listener.inbox(inbox);
      return () => {
        events = undefined;
      };
    },
    protectDraft: () => () => {},
    async command(command) {
      if (command.type === 'edit') {
        if (visit === 'changedOriginal' && command.edit.type === 'save' && book.revision === 'initial') {
          const changed = readRelease(archive.source.replace('for archive articles', 'for longer articles'));
          book = {
            ...book,
            revision: 'replaced',
            releases: book.releases.map((row) => (row === archive ? changed : row)),
          };
        }
        if (command.revision !== book.revision) throw new Error(catalogueChanged);
        book = editCatalogue(book, command.edit);
        inbox = inbox.filter((item) => book.installed.some((entry) => entry.channel === item.installation));
      }
      if (command.type === 'dismiss') inbox = inbox.filter((item) => item.id !== command.id);
      if (command.type === 'edit' || command.type === 'dismiss') events?.inbox(inbox);
      const failed: string[] = [];
      function fail(release: Release) {
        if (book.installed.some((entry) => entry.enabled && sameRelease(entry, release)))
          failed.push(release.packageId);
      }
      if (visit === 'retry') {
        if (attempts < 2) fail(reading);
        if (attempts < 3) fail(books);
        // Duplicate mount reads share the first attempt, even in Strict Mode.
        const next = command.type === 'status' ? attempts : attempts + 1;
        queueMicrotask(() => {
          attempts = next;
        });
      }
      if (visit === 'access' && command.type === 'edit') fail(notebook);
      return { book, available: visit !== 'paused', failed };
    },
    async requestSites(origins) {
      if (deny) {
        deny = false;
        return false;
      }
      record('Granted access to ' + origins.join(', '));
      return true;
    },
    async search(term, cursor) {
      const label = community.name + ' ' + community.version;
      const first = visit === 'communityDirectory' && !cursor;
      if (!label.toLowerCase().includes(term.toLowerCase())) return { subjects: [], next: null };
      return {
        subjects: (first ? firstReleaseIds : [publicId]).map((id) => ({
          type: 'rezics:PackageRelease',
          id,
          labels: { en: label },
          summary: { description: { value: id === publicId ? 'Mira Lee · North Pier' : 'East Bay tide tables' } },
        })),
        next: first ? 'later' : null,
      };
    },
    async inspect(id, offset) {
      if (id !== publicId && !firstReleaseIds.includes(id)) throw new Error('Public record unavailable.');
      const bytes = new TextEncoder().encode(community.source);
      const sha256 = await fileDigest(bytes);
      const count = visit === 'communityDirectory' && id === publicId ? 13 : 1;
      return {
        id,
        revision: 3,
        packageId: '73a651e5-1252-47ab-92ed-9afbb7b61200',
        name: community.name,
        version: community.version,
        offset,
        next: offset + 12 < count ? offset + 12 : null,
        sources: Array.from({ length: count }, (_, index) => ({
          file: '3bf4f542-7552-43e3-b937-2424a6241200',
          url:
            'https://coast.example/tides/1.0.0/' + (count > 1 ? 'mirror-' + (index + 1) + '/' : '') + 'tides.user.js',
          size: bytes.length,
          sha256,
        })).slice(offset, offset + 12),
      };
    },
    async chooseFile() {
      record('Selected tides.user.js');
      return new File([community.source], 'tides.user.js');
    },
    download: (name) => record('Downloaded ' + name),
    copy: async (text) => record('Copied ' + text.length + ' characters'),
    open: async (url) => record('Opened ' + url),
  };
}

function Session({ visit }: { visit: Visit }) {
  const record = useRecord();
  const [services] = useState(() => preview(visit, record));
  function route(event: MouseEvent) {
    const path = event.target instanceof Element && event.target.closest('a')?.getAttribute('href');
    if (path && path.startsWith('#')) {
      event.preventDefault();
      services.navigate(path);
    }
  }
  return (
    <div onClick={route} onAuxClick={route}>
      <ScriptsManager services={services} mark={mark} />
    </div>
  );
}

export function ManagerPreview({ visit }: { visit: Visit }) {
  return <Session key={visit} visit={visit} />;
}
