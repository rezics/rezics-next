import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { AuthoringDepartureBoundary } from '../../../threads/authoring-departure';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { viewerExposureQuery } from '../../../kernel/viewer-exposure';
import { browserObservation } from '../../../reader/lifetime/index';
import { sessionQuery } from '../../../session/query';
import type {
  ConsolidationTransport,
  ConsolidationResult,
  ReviewPage,
} from '../../../library/label-consolidation/client';
import { ConsolidationWorkspace } from '../../../library/label-consolidation/workspace';
import type { LabelShelfEntry } from '../../../library/shelf/label-shelf-read';
import { LabelShelfEntries } from '../../../library/shelf/shelf-view';
import type { ConsolidationEnvelope, RestoreSource } from '../../../library/label-consolidation/visit';
import { m } from '../../../paraglide/messages.js';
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
          'Compare the two copies of Kokoro. Select all five works and search for Book club to see a blocked review. Start again with the first three. Move the three reviewed assignments, then close results to compare both shelves. The simulated reader can move works but cannot restore removed assignments.',
      },
    },
  },
  render: () => <Move />,
} satisfies Meta;
export default meta;
export const CompareShelves: StoryObj<typeof meta> = {};

export const ConcurrentMove: StoryObj<typeof meta> = {
  parameters: {
    docs: {
      description: {
        story:
          'Select the first three works and confirm. Another visit finishes the first move just before this one. Review the current results before deciding whether to continue.',
      },
    },
  },
  render: () => <Move concurrent />,
  play: async (context) => {
    await moveThree(context);
    const dialog = within(await within(context.canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(
      await dialog.findByRole('button', { name: m.library_consolidation_move_all({ count: 2 }) }),
    ).toBeEnabled();
  },
};

export const CorrectDestination: StoryObj<typeof meta> = {
  globals: { viewport: { value: 'phone390' } },
  parameters: {
    docs: {
      description: {
        story:
          'Choose the first two works and search for Book club. Pick Summer and close the chooser. Reopen it and switch to Spring before reviewing. Try clearing a full selection and staying on the shelf.',
      },
    },
  },
  render: () => <Move fullShelf />,
};

const moveThree: NonNullable<StoryObj<typeof meta>['play']> = async ({ canvas, canvasElement, userEvent }) => {
  await userEvent.click(await canvas.findByRole('button', { name: m.library_consolidation_select() }));
  for (const box of canvas.getAllByRole('checkbox').slice(0, 3)) await userEvent.click(box);
  await userEvent.click(canvas.getByRole('button', { name: m.library_consolidation_open() }));
  const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
  const press = async (name: string) => userEvent.click(await dialog.findByRole('button', { name }));
  await userEvent.click(await dialog.findByRole('radio', { name: target.name }));
  await press(m.library_consolidation_review());
  await press(m.library_consolidation_move_all({ count: 3 }));
};

export const PartialMoves: StoryObj<typeof meta> = {
  globals: { viewport: { value: 'phone390' } },
  parameters: {
    docs: {
      description: {
        story:
          'Read the last two results with the shelf links scrolled out of view. Spring already had The Left Hand of Darkness and just received The Long Way. Neither move removed the work from Winter reading. Only Kokoro has a removal to undo.',
      },
    },
  },
  render: () => <Move allowRestore retainExisting />,
  play: async (context) => {
    await moveThree(context);
    const dialog = within(await within(context.canvasElement.ownerDocument.body).findByRole('dialog'));
    const next = await dialog.findByRole('button', { name: m.library_consolidation_apply() });
    await expect(next).toBeEnabled();
    await expect(
      context.canvasElement.ownerDocument.querySelectorAll('[data-consolidation-result="pending"]'),
    ).toHaveLength(1);
    await context.userEvent.click(next);
    await expect(await dialog.findByText(m.library_consolidation_completed())).toBeVisible();
  },
};

export const RestoreOneAssignment: StoryObj<typeof meta> = {
  globals: { viewport: { value: 'phone390' } },
  parameters: {
    docs: {
      description: {
        story:
          'The simulated server has declined restoration for The Left Hand of Darkness. The Long Way stayed on both shelves. Restore Kokoro, reopen Results and compare both shelves. Only the selected copy returns to Winter reading.',
      },
    },
  },
  render: () => <Move allowRestore />,
  play: async (context) => {
    await moveThree(context);
    const { canvas, canvasElement, userEvent } = context;
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(await dialog.findByText(m.library_consolidation_completed())).toBeVisible();
    await userEvent.click(await dialog.findByRole('button', { name: /The Left Hand of Darkness/ }));
    await userEvent.click(await dialog.findByRole('button', { name: m.library_selection_review_close() }));
    const results = await canvas.findAllByRole('button', { name: m.library_archive_results_step() });
    await userEvent.click(results[0]!);
  },
};

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const source = { id: id(1), name: 'Winter reading', revision: 1 };
const target = { id: id(2), name: 'Book club · Spring', revision: 1 };
const summer = { id: id(4), name: 'Book club · Summer', revision: 1 };
const works: LabelShelfEntry[] = [
  'Kokoro',
  'The Left Hand of Darkness',
  'The Long Way to a Small, Angry Planet',
  'The Dispossessed',
  'Kokoro',
  'The Left Bank',
  'The Memory Police',
  'The Waves',
  'Snow Country',
  'The Wall',
  'The Bell',
  'The Silent Cry',
  'The Book of Tea',
  'A Room with a View',
  'The City & the City',
  'The Glass Bead Game',
].map((value, i) => ({
  id: id((i < 5 ? 10 : 110) + i),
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
const existing = (entry: LabelShelfEntry, labelId: string) => ({
  ...entry,
  id: id((labelId === target.id ? 40 : 60) + works.findIndex((work) => work.subjectId === entry.subjectId)),
  labelId,
});

function scenario(allowRestore: boolean, retainExisting: boolean, concurrent: boolean) {
  const envelope: ConsolidationEnvelope = {
    capture: (operation) =>
      operation === 'restore' && !allowRestore ? null : { headers: { 'x-csrf-token': 'story' }, isCurrent: () => true },
    subscribeRetirement: () => () => {},
  };
  const restored = new Map<string, number>();
  const destinations = new Map([
    [target.id, new Set([works[1]!.subjectId])],
    [summer.id, new Set<string>()],
  ]);
  let chosen = target;
  let items: ConsolidationResult['items'] = [];
  let status: ConsolidationResult['status'] = 'active';
  let expiresAt: string;
  const result = async () => ({
    data: { confirmationId: id(3), sourceLabelId: source.id, targetLabelId: chosen.id, status, expiresAt, items },
    error: null,
  });
  const transport: ConsolidationTransport = {
    review: async (body) => {
      chosen = body.targetLabelId === summer.id ? summer : target;
      const destination = destinations.get(chosen.id)!;
      const offset = Number(body.cursor ?? 0);
      const page: ReviewPage = {
        selection: 'story',
        sourceLabel: source,
        targetLabel: chosen,
        next: body.items.length > offset + 4 ? String(offset + 4) : null,
        items: body.items.slice(offset, offset + 4).map((selected) => {
          const blocked = selected.subjectId === works[3]!.subjectId;
          const already = destination.has(selected.subjectId);
          return {
            selected,
            subjectBinding: blocked ? null : '1'.repeat(66),
            source: blocked ? null : { id: selected.assignmentId, revision: selected.revision, effective: true },
            target: already
              ? {
                  id: existing(
                    works.find((work) => work.id === selected.assignmentId)!,
                    chosen.id,
                  ).id,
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
    apply: async (confirmationId, item) => {
      const next = items.find((x) => x.status === 'pending');
      if (confirmationId !== id(3) || next?.item !== item)
        return { data: null, error: { status: 409, code: 'conflict' } };
      if (next?.selected) {
        const work = works.find((x) => x.id === next.selected!.assignmentId)!;
        const destination = destinations.get(chosen.id)!;
        next.targetAssignment = { id: existing(work, chosen.id).id, revision: 1 };
        next.targetUnchanged = destination.has(work.subjectId);
        destination.add(work.subjectId);
        if (work === works[2] || (retainExisting && next.targetUnchanged))
          next.status = 'target_applied_source_retained';
        else {
          next.status = 'moved';
          next.sourceUnassignRevision = next.selected.revision + 1;
          restored.delete(work.id);
        }
      }
      if (items.every((x) => x.status !== 'pending')) status = 'completed';
      if (concurrent && item === 0) return { data: null, error: { status: 409, code: 'conflict' } };
      return result();
    },
    cancel: async () => {
      status = 'cancelled';
      return result();
    },
    result,
    retry: result,
  };
  const restoreSource: RestoreSource = async ({ data }) => {
    const item = items.find((value) => value.selected?.assignmentId === data.assignmentId);
    if (
      !allowRestore ||
      data.labelId !== source.id ||
      item?.status !== 'moved' ||
      item.selected?.subjectId !== data.subjectId ||
      item.sourceUnassignRevision !== data.revision
    )
      return { ok: false, reason: 'restore-stale' };
    if (data.assignmentId === works[1]!.id) return { ok: false, reason: 'restore-expired' };
    restored.set(data.assignmentId, data.revision + 1);
    return { ok: true, assignment: { id: data.assignmentId, revision: data.revision + 1 } };
  };
  return { transport, envelope, restoreSource, restored, items: () => items };
}

function Move({
  allowRestore = false,
  fullShelf = false,
  retainExisting = false,
  concurrent = false,
}: {
  allowRestore?: boolean;
  fullShelf?: boolean;
  retainExisting?: boolean;
  concurrent?: boolean;
}) {
  const [client] = useState(() => new QueryClient());
  const [ready, setReady] = useState(false);
  const [visit] = useState(() => scenario(allowRestore, retainExisting, concurrent));
  const [from, setFrom] = useState(() => (fullShelf ? works : works.slice(0, 5)));
  const [to, setTo] = useState([existing(works[1]!, target.id)]);
  const targets = fullShelf ? [target, summer] : [target];
  useEffect(() => {
    client.setQueryData(sessionQuery.queryKey, { state: 'signed-in', subject: 'owner', csrfToken: 'story' });
    const lifetime = browserObservation(client);
    const release = lifetime.subscribe(() => {});
    const snapshot = lifetime.getSnapshot();
    if (snapshot.state === 'signed-in') {
      client.setQueryData(viewerExposureQuery(snapshot.observation).queryKey, {
        subject: 'owner',
        admitted: [
          'personal_library',
          'reading_progress',
          'library_label.list',
          'library_label.assignment_list',
          ...(allowRestore ? ['library_label.unassign'] : []),
        ],
      });
      setReady(true);
    }
    return release;
  }, [client, allowRestore]);
  if (!ready) return null;
  const locale = getLocale();
  const shelf = (entries: LabelShelfEntry[], label: typeof source) => (
    <LabelShelfEntries {...{ entries, label, locale }} layout="list" size="m" csrfToken="story" />
  );
  return (
    <QueryClientProvider client={client}>
      <LibraryApplicationContext value={libraryApplication}>
        <AuthoringDepartureBoundary sessionBound={false}>
          <div className="mx-auto max-w-4xl space-y-4">
            <h2>{source.name}</h2>
            <ConsolidationWorkspace
              page={{ state: 'loaded', label: source, entries: from, next: null, csrfToken: 'story' }}
              locale={locale}
              viewer="owner"
              envelope={visit.envelope}
              isCurrent={() => true}
              transport={() => visit.transport}
              catalogue={async ({ data }) => ({
                state: 'loaded',
                labels: [source, ...targets].filter((l) => l.name.toLowerCase().startsWith(data.query.toLowerCase())),
                next: null,
                provenance: { ...data, viewer: 'owner', csrfToken: 'story' },
              })}
              refreshAssignments={(_, targetId) => {
                for (const item of visit.items()) {
                  const work = works.find((x) => x.id === item.selected?.assignmentId);
                  if (!work) continue;
                  if (item.status === 'moved') {
                    const revision = visit.restored.get(work.id);
                    setFrom((rows) => {
                      const remaining = rows.filter((row) => row.id !== work.id);
                      return revision ? [{ ...work, revision }, ...remaining] : remaining;
                    });
                  }
                  if (item.targetAssignment)
                    setTo((rows) =>
                      rows.some((x) => x.labelId === targetId && x.subjectId === work.subjectId)
                        ? rows
                        : [...rows, existing(work, targetId)],
                    );
                }
              }}
              restoreSource={visit.restoreSource}
            >
              {shelf(from, source)}
            </ConsolidationWorkspace>
            {targets.map((label) => (
              <section key={label.id}>
                <h2>{label.name}</h2>
                {shelf(
                  to.filter((entry) => entry.labelId === label.id),
                  label,
                )}
              </section>
            ))}
          </div>
        </AuthoringDepartureBoundary>
      </LibraryApplicationContext>
    </QueryClientProvider>
  );
}
