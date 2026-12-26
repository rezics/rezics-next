import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { viewerExposureLifetime, viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { sessionQuery } from '../../../session/query';
import type {
  ConsolidationTransport,
  ConsolidationResult,
  ReviewPage,
} from '../../../library/label-consolidation/client';
import { ConsolidationWorkspace } from '../../../library/label-consolidation/workspace';
import type { LabelShelfEntry } from '../../../library/label-shelf-read';
import { LabelShelfEntries } from '../../../library/shelf-view';
import { getLocale } from '../../../paraglide/runtime.js';
import { LibraryApplicationContext } from '../../../library/application';
import { libraryApplication } from '../../../session/library-application';

const meta = {
  title: 'Library/Labels/Move selected works',
  id: 'patterns-library-label-move',
  parameters: {
    docs: {
      description: {
        story:
          'Compare the two copies of Kokoro. Select all five works and search for Book club to see a blocked review. Start again with the first three. Apply each move, then close results to compare both shelves. Responses are simulated and Undo is disabled.',
      },
    },
  },
  render: () => <Move />,
} satisfies Meta;
export default meta;
export const CompareShelves: StoryObj<typeof meta> = {};

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const source = { id: id(1), name: 'Winter reading', revision: 1 };
const target = { id: id(2), name: 'Book club · Spring', revision: 1 };
const works: LabelShelfEntry[] = [
  'Kokoro',
  'The Left Hand of Darkness',
  'The Long Way to a Small, Angry Planet',
  'The Dispossessed',
  'Kokoro',
].map((value, i) => ({
  id: id(10 + i),
  labelId: source.id,
  subjectId: id(20 + i),
  revision: 1,
  subject: {
    id: id(20 + i),
    type: 'schema:Book',
    types: ['schema:Book'],
    typeLabel: 'Book',
    label: { value, language: 'en' },
    cover: null,
  },
}));
const existing = (entry: LabelShelfEntry) => ({ ...entry, id: id(30 + works.indexOf(entry)), labelId: target.id });
const envelope = { capture: () => ({ headers: {}, isCurrent: () => true }), subscribeRetirement: () => () => {} };

function scenario() {
  const destination = new Set([works[1]!.subjectId]);
  let items: ConsolidationResult['items'] = [];
  let status: ConsolidationResult['status'] = 'active';
  let expiresAt: string;
  const result = async () => ({
    data: { confirmationId: id(3), sourceLabelId: source.id, targetLabelId: target.id, status, expiresAt, items },
    error: null,
  });
  const transport: ConsolidationTransport = {
    review: async (body) => {
      const offset = body.cursor ? 4 : 0;
      const page: ReviewPage = {
        selection: 'story',
        sourceLabel: source,
        targetLabel: target,
        next: body.items.length > offset + 4 ? 'more' : null,
        items: body.items.slice(offset, offset + 4).map((selected) => {
          const blocked = selected.subjectId === works[3]!.subjectId;
          const already = destination.has(selected.subjectId);
          return {
            selected,
            subjectBinding: blocked ? null : '1'.repeat(66),
            source: blocked ? null : { id: selected.assignmentId, revision: 1, effective: true },
            target: already
              ? {
                  id: existing(works.find((work) => work.id === selected.assignmentId)!).id,
                  revision: 1,
                  effective: true,
                }
              : null,
            outcome: blocked ? 'inaccessible' : already ? 'already_on_target' : 'movable',
          };
        }),
      };
      return { data: page, error: null };
    },
    confirm: async (body) => {
      status = 'active';
      expiresAt = new Date(Date.now() + 900000).toISOString();
      items = body.items.map(({ selected }, item) => ({ selected, item, status: 'pending' }));
      return { data: { confirmationId: id(3), status: 'active', expiresAt, itemCount: items.length }, error: null };
    },
    apply: async () => {
      const next = items.find((x) => x.status === 'pending');
      if (next?.selected) {
        const work = works.find((x) => x.id === next.selected!.assignmentId)!;
        next.targetAssignment = { id: existing(work).id, revision: 1 };
        next.targetUnchanged = destination.has(work.subjectId);
        destination.add(work.subjectId);
        if (work === works[2]) next.status = 'target_applied_source_retained';
        else {
          next.status = 'moved';
          next.sourceUnassignRevision = 2;
        }
      }
      if (items.every((x) => x.status !== 'pending')) status = 'completed';
      return result();
    },
    cancel: async () => {
      status = 'cancelled';
      return result();
    },
    result,
    retry: result,
  };
  return { transport, items: () => items };
}

function Move() {
  const [client] = useState(() => new QueryClient());
  const [ready, setReady] = useState(false);
  const [visit] = useState(scenario);
  const [from, setFrom] = useState(works);
  const [to, setTo] = useState([existing(works[1]!)]);
  useEffect(() => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'owner', csrfToken: 'story' });
    const lifetime = viewerExposureLifetime(client);
    const release = lifetime.subscribe(() => {});
    const snapshot = lifetime.getSnapshot();
    if (snapshot.state === 'signed-in') {
      client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
        subject: 'owner',
        admitted: ['personal_library', 'library_label.list', 'library_label.assignment_list'],
      });
      setReady(true);
    }
    return release;
  }, [client]);
  if (!ready) return null;
  const locale = getLocale();
  const shelf = (entries: LabelShelfEntry[], label: typeof source) => (
    <LabelShelfEntries {...{ entries, label, locale }} layout="list" size="m" csrfToken="story" />
  );
  return (
    <QueryClientProvider client={client}>
      <LibraryApplicationContext value={libraryApplication}>
        <div className="mx-auto max-w-4xl space-y-4">
          <h2>{source.name}</h2>
          <ConsolidationWorkspace
            page={{ state: 'loaded', label: source, entries: from, next: null, csrfToken: 'story' }}
            locale={locale}
            viewer="owner"
            envelope={envelope}
            isCurrent={() => true}
            transport={() => visit.transport}
            catalogue={async ({ data }) => ({
              state: 'loaded',
              labels: [source, target].filter((l) => l.name.toLowerCase().startsWith(data.query.toLowerCase())),
              next: null,
              provenance: { ...data, viewer: 'owner', csrfToken: 'story' },
            })}
            refreshAssignments={() => {
              for (const item of visit.items()) {
                const work = works.find((x) => x.id === item.selected?.assignmentId);
                if (!work) continue;
                if (item.status === 'moved') setFrom((rows) => rows.filter((x) => x !== work));
                if (item.targetAssignment)
                  setTo((rows) =>
                    rows.some((x) => x.subjectId === work.subjectId) ? rows : [...rows, existing(work)],
                  );
              }
            }}
            canUndo={() => false}
            csrfToken={() => 'story'}
          >
            {shelf(from, source)}
          </ConsolidationWorkspace>
          <h2>{target.name}</h2>
          {shelf(to, target)}
        </div>
      </LibraryApplicationContext>
    </QueryClientProvider>
  );
}
