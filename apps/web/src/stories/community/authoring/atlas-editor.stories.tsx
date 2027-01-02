import { AppShell } from '../../../shell/shell';
import { useEffect, useState } from 'react';
import { author, prepareManuscript } from '../../content/studio/studio-manuscript-fixture';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import type { AtlasCommand, AtlasDetail, AtlasReference } from '@rezics/document/atlas';
import type { StudioSelection } from '../../../atlas/studio-events';
import { AtlasReleasePreview } from '../../../atlas/release';
import { StudioFrame, StudioEditor } from '../../../atlas/studio';
import { atlasHref } from '../../../atlas/address';
import { AtlasBody } from '../../../atlas/detail';
import { AtlasSourcePreview } from '../../../atlas/sources';
import { AuthoringDepartureBoundary } from '../../../threads/authoring-departure';
import { PreviewScope } from '../../../threads/subject-boards/preview-scope';
import { m } from '../../../paraglide/messages.js';
import { deLocalizeHref } from '../../../paraglide/runtime.js';
import { PatternStory } from '../../page';
import { WorldsSite } from './worlds-site';
import { chronology, prepareParticipants } from './lantern-chronology';
import { crossings, routes } from './lantern-transfer';
import { atlas as originalAtlas, drawings as originals } from './lantern-atlas';

// Both entrances are called Old Town. Only the station marker waits for chapter five.
const comparison: AtlasDetail = {
  ...crossings,
  definition: {
    ...crossings.definition,
    sheets: crossings.definition.sheets.map((sheet) => ({
      ...sheet,
      bindings: sheet.bindings.map((binding) =>
        binding.marker === 'hall'
          ? { ...binding, chapter: 5 }
          : binding.marker === 'central'
            ? { ...binding, from: -5 }
            : binding,
      ),
    })),
    events: [
      ...crossings.definition.events.filter((item) => item.key !== 'signal'),
      {
        key: 'city-key',
        at: -5,
        title: 'The spare key',
        sheet: 'bay',
        marker: 'central',
        note: 'Mira finds it under the clock.',
      },
      {
        key: 'station-key',
        at: -5,
        title: 'The spare key',
        sheet: 'old-town',
        marker: 'hall',
        note: 'The porter opens the locker.',
      },
      ...Array.from({ length: 9 }, (_, i) => ({
        key: 'shift-' + i,
        at: -4 + i,
        sheet: 'bay',
        title: 'Watch change ' + (i + 1),
      })),
    ],
  },
};
// The driver requires staying aboard. The ending also needs a separate ticket choice.
const twoChoices: AtlasDetail = {
  ...comparison,
  definition: {
    ...comparison.definition,
    events: comparison.definition.events.map((event) =>
      event.key === 'ending' ? { ...event, choice: 'keep-ticket' } : event,
    ),
  },
};
const comparisonDrawings = routes.map((drawing) => ({
  ...drawing,
  map: {
    ...drawing.map,
    markers: drawing.map.markers.map((pin) => (pin.key === 'hall' ? { ...pin, label: 'Old Town' } : pin)),
  },
}));

const prepareBooks = prepareManuscript('trial');

function Editor({
  mode,
}: {
  mode: 'copy' | 'edit' | 'new' | 'conflict' | 'empty' | 'transfer' | 'timeline' | 'compare' | 'choices';
}) {
  useEffect(prepareBooks, []);
  useEffect(() => (mode === 'timeline' ? prepareParticipants() : undefined), [mode]);
  const compare = mode === 'compare' || mode === 'choices';
  const transfer = mode === 'transfer' || mode === 'timeline' || compare;
  const example = mode === 'choices' ? twoChoices : comparison;
  const atlas = {
    ...(compare ? example : mode === 'timeline' ? chronology : transfer ? crossings : originalAtlas),
    ownerId: author.accountId,
  };
  const drawings = compare ? comparisonDrawings : transfer ? routes : originals;
  const [error, report] = useState<AtlasCommand>();
  const [saved, save] = useState<AtlasDetail | null>(null);
  const [destination, arrive] = useState<AtlasReference>();
  const [resume, continueEditing] = useState<StudioSelection>();
  const copy = !resume && mode === 'copy';
  const origin =
    resume && saved
      ? saved
      : mode === 'new' || mode === 'empty'
        ? null
        : { ...atlas, editable: true, latest: 4, version: 4 };
  const view = resume
    ? destination
    : origin
      ? {
          id: origin.id,
          revision: origin.revision,
          ...(copy || transfer ? { sheet: 'old-town', marker: 'hall', at: -5, branch: 'Ferry' } : {}),
        }
      : undefined;
  // Recreate the in-memory router with the saved address, as a real visit would.
  const path = deLocalizeHref(
    destination && !resume ? atlasHref(destination) : view ? atlasHref(view, copy ? 'copy' : 'edit') : '/atlases/new',
  );
  const Site = mode === 'empty' ? WorldsSite : PatternStory;
  return (
    <Site key={path} visitor="Signed In" accountId={author.accountId} path={path}>
      <AppShell>
        <AtlasReleasePreview
          value={
            !saved
              ? mode === 'conflict'
                ? [{ ...atlas, title: 'Lantern routes · update', editable: true, latest: 5, revision: 5, version: 5 }]
                : [atlas]
              : saved.published === null
                ? []
                : [
                    { ...saved, editable: false },
                    { ...atlas, published: saved.published },
                  ].filter((item) => item.revision === item.published || item.revision === 3)
          }
        >
          <AtlasSourcePreview value={mode === 'conflict' ? drawings.slice(1) : drawings}>
            {saved && destination && !resume ? (
              <article className="mx-auto grid w-full max-w-6xl gap-3 px-3 py-2 sm:px-6">
                <AtlasBody
                  guest={false}
                  view={destination}
                  atlas={{
                    ...saved,
                    history: [{ revision: saved.revision, title: saved.title, createdAt: saved.updatedAt }],
                  }}
                  writable
                  pending={false}
                  before={undefined}
                  turn={() => {}}
                  refresh={() => {}}
                  write={{
                    busy: false,
                    error: null,
                    submit: async (command) => {
                      if (command.action === 'publish')
                        save({
                          ...saved,
                          published: command.visibility === 'private' ? null : command.revision,
                          visibility: command.visibility,
                          version: saved.version + 1,
                        });
                      if (command.action === 'retire' || command.action === 'restore')
                        save({
                          ...saved,
                          retired: command.action === 'retire',
                          published: null,
                          visibility: 'private',
                          version: saved.version + 1,
                        });
                      return null;
                    },
                  }}
                />
              </article>
            ) : (
              <StudioFrame view={view} copy={copy}>
                <AuthoringDepartureBoundary>
                  <PreviewScope>
                    <StudioEditor
                      key={origin?.revision ?? 'empty'}
                      onSaved={(target, next) => {
                        arrive(target);
                        continueEditing(next);
                      }}
                      resume={resume}
                      reader={atlas.ownerId}
                      initial={{
                        view,
                        atlas: origin,
                        copy,
                        realmId: undefined,
                        source: origin || mode === 'empty' ? undefined : drawings[0]!.source,
                      }}
                      write={{
                        busy: false,
                        error: error ? m.atlas_core_conflict() : null,
                        ...(error ? { compare: error } : {}),
                        submit: async (command) => {
                          if (command.action === 'edit') {
                            if (mode === 'conflict') {
                              report(command);
                              return null;
                            }
                            if (!origin || command.version !== origin.version || command.id !== origin.id) return null;
                            const revision = origin.latest + 1;
                            const version = origin.version + 1;
                            save({ ...origin, ...command.draft, revision, latest: revision, version, editable: true });
                            return { id: command.id, revision, version };
                          }
                          if (command.action === 'create') {
                            const id = '0193f000-0000-7000-8000-000000000026';
                            save({
                              ...atlas,
                              ...command.draft,
                              id,
                              source: command.source ?? null,
                              revision: 1,
                              latest: 1,
                              version: 1,
                              published: null,
                              editable: true,
                              visibility: 'private',
                            });
                            return { id, revision: 1, version: 1 };
                          }
                          return null;
                        },
                      }}
                    />
                  </PreviewScope>
                </AuthoringDepartureBoundary>
              </StudioFrame>
            )}
          </AtlasSourcePreview>
        </AtlasReleasePreview>
      </AppShell>
    </Site>
  );
}
const meta = {
  title: 'Community/Authoring/Atlas editor',
  id: 'pages-community-atlas-editor',
  component: Editor,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Editor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NewWorld: Story = { args: { mode: 'empty' } };
export const Edit: Story = { args: { mode: 'edit' } };
export const Copy: Story = { args: { mode: 'copy' } };
export const FromPost: Story = { args: { mode: 'new' } };
export const MissingMapAndConflict: Story = { args: { mode: 'conflict' } };
export const TransferPreview: Story = { args: { mode: 'transfer' } };
export const SubjectTimeline: Story = { args: { mode: 'timeline' } };

export const InspectMapMarkers: Story = {
  ...SubjectTimeline,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    const starts = (label: string) => (name: string) => name.startsWith(label);
    await userEvent.click(await canvas.findByRole('button', { name: starts(m.atlas_world_outline()) }));
    await userEvent.click(await body.findByRole('tab', { name: starts(m.geography_events()) }));
    await userEvent.click(await body.findByRole('button', { name: /A five-minute transfer/ }));
    const name = m.atlas_chronology_title();
    await userEvent.click(await canvas.findByRole('button', { name }));
    const timeline = within(await body.findByRole('dialog', { name }));
    const [ledger, driver] = timeline.getAllByRole('button', { name: starts(m.atlas_studio_marker()) });
    await userEvent.click(ledger!);
    await userEvent.click(driver!);
    await expect(ledger).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(ledger!);
    const compare = timeline.getByRole('button', {
      name: (label) => label.startsWith(m.atlas_chronology_compare()) && label.includes('ferryman'),
    });
    await userEvent.click(compare);
    await userEvent.click(timeline.getByRole('button', { name: m.atlas_reader_back() }));
    await expect(compare).toHaveFocus();
    await expect(ledger).toHaveAttribute('aria-expanded', 'false');
    await expect(driver).toHaveAttribute('aria-expanded', 'true');
  },
};

export const RevealComparison: Story = { args: { mode: 'compare' } };
export const TwoChoices: Story = { args: { mode: 'choices' } };
