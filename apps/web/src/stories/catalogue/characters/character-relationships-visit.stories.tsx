import { visitedPageName } from '../../support/visited-page-name';
import { chooseSelectValue } from '../../support/select-option';
import { RelationSignIn } from '../../../features/catalogue/relation-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from '@tanstack/react-router';
import { expect, userEvent, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { RelationEditor } from '../../../features/catalogue/relation-editor';
import { CharacterRelationshipsView } from '../../../features/catalogue/character-relationships/view';
import {
  createCharacterRelationshipsVisit,
  type CharacterRelationshipsOrigin,
  type CharacterRelationshipsVisit as Visit,
} from '../../../features/catalogue/character-relationships/navigation';
import type { CharacterRelationshipsRead } from '../../../features/catalogue/character-relationships/reading';
import {
  appearanceWorkA,
  appearanceWorkB,
  characterRelationshipsFixture,
  characterRelationshipsId,
  voicePersonId,
} from '../../../kernel/fake/character-relationships';
import { relationFixture } from '../../../kernel/fake/catalogue-relations';
import { candidateContext } from '../../../subject/candidates';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { characterRelationshipsHref } from '../../../features/catalogue/character-relationships/navigation';
import { PatternStory } from '../../page';

type Scenario =
  | 'appearance'
  | 'sparse'
  | 'seasons'
  | 'unnamed'
  | 'cast'
  | 'voice'
  | 'spoiler'
  | 'withheld'
  | 'unreadable'
  | 'unavailable'
  | 'denied'
  | 'changed'
  | 'late';

function VisitExample({ scenario = 'appearance' }: { scenario?: Scenario }) {
  const locale = getLocale();
  const nativeScenario =
    scenario === 'cast'
      ? 'seasons'
      : scenario === 'seasons' ||
          scenario === 'unnamed' ||
          scenario === 'spoiler' ||
          scenario === 'withheld' ||
          scenario === 'unreadable' ||
          scenario === 'unavailable' ||
          scenario === 'denied'
        ? scenario
        : 'appearances';
  const fixture = useMemo(() => characterRelationshipsFixture(nativeScenario, locale), [nativeScenario, locale]);
  const [reading, setReading] = useState<CharacterRelationshipsRead>();
  const [retired, setRetired] = useState(false);
  const [lateReady, setLateReady] = useState(false);
  const [savedVisit, setSavedVisit] = useState<Visit>();
  const [restoringVisit, setRestoringVisit] = useState<Visit>();
  const releaseLate = useRef<(() => void) | undefined>(undefined);
  const origin: CharacterRelationshipsOrigin = {
    id: fixture.id,
    locale,
    context: candidateContext,
  };
  useEffect(() => {
    let active = true;
    const stream =
      scenario === 'cast'
        ? 'inverse:wdt:P161'
        : scenario === 'voice'
          ? 'inverse:wdt:P725'
          : scenario === 'withheld'
            ? `forward:${fixture.identityProperty}`
            : undefined;
    void fixture.transport.read(stream).then((result) => {
      if (!active) return;
      let current = result;
      if (current.ok && scenario === 'sparse') current = { ...current, rows: [], next: 'visit-cursor' };
      if (current.ok && scenario === 'changed')
        current = { ...current, rows: current.rows.filter((row) => row.holder !== appearanceWorkA) };
      if (current.ok && (scenario === 'appearance' || scenario === 'late'))
        current = { ...current, next: scenario === 'late' ? 'late-cursor' : 'visit-cursor' };
      setReading(current);
    });
    return () => {
      active = false;
    };
  }, [fixture, scenario]);

  const transport = useMemo(
    () => ({
      ...fixture.transport,
      read: async (stream?: string, cursor?: string, session?: string) => {
        if (scenario === 'unreadable')
          return characterRelationshipsFixture('appearances', locale).transport.read(stream, cursor, session);
        if (scenario === 'late' && cursor === 'late-cursor') {
          const result = await fixture.transport.read(stream, undefined, session);
          return new Promise<CharacterRelationshipsRead>((resolve) => {
            releaseLate.current = () => resolve(result);
            setLateReady(true);
          });
        }
        const result = await fixture.transport.read(stream, cursor, session);
        if (!result.ok) return result;
        if (cursor) return { ...result, rows: result.rows.slice(1), next: null };
        return scenario === 'appearance' || scenario === 'late'
          ? { ...result, next: scenario === 'late' ? 'late-cursor' : 'visit-cursor' }
          : result;
      },
    }),
    [fixture, scenario, locale],
  );
  const visit: Visit | undefined = useMemo(() => {
    if (scenario !== 'changed' || !reading?.ok || !reading.stream) return undefined;
    return createCharacterRelationshipsVisit(origin, {
      stream: reading.stream.key,
      work: appearanceWorkA,
      cursors: [null, 'visit-cursor'],
      index: 1,
      focus: { holder: appearanceWorkA, statement: '00000000-0000-4000-8000-000000000c99' },
    });
  }, [origin.id, origin.locale, reading, scenario]);
  const activeVisit = restoringVisit ?? visit;

  if (!reading)
    return (
      <PatternStory
        visitor="Signed In"
        path={characterRelationshipsHref({ id: fixture.id, label: 'The traveler', locale })}
      >
        <AppShell>
          <div className="p-8">{m.candidate_loading()}</div>
        </AppShell>
      </PatternStory>
    );

  return (
    <PatternStory
      visitor="Signed In"
      path={characterRelationshipsHref({ id: fixture.id, label: 'The traveler', locale })}
    >
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          {scenario === 'late' && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setRetired(true)}>
                Retire current reader
              </Button>
              <Button variant="outline" disabled={!lateReady} onClick={() => releaseLate.current?.()}>
                Release retired response
              </Button>
            </div>
          )}
          {savedVisit?.focus && !activeVisit && (
            <Button variant="outline" onClick={() => setRestoringVisit(savedVisit)}>
              Return to relationship
            </Button>
          )}
          {!retired && (
            <CharacterRelationshipsView
              key={`${scenario}:${locale}:${activeVisit?.focus?.statement ?? ''}`}
              id={fixture.id}
              locale={locale}
              transport={transport}
              search={fixture.search}
              initial={reading}
              origin={origin}
              {...(scenario === 'appearance' ? { work: appearanceWorkA } : {})}
              {...(activeVisit
                ? {
                    visit: activeVisit,
                    work: activeVisit.work ?? undefined,
                    stream: activeVisit.stream ?? undefined,
                    cursor: activeVisit.cursors[activeVisit.index] ?? undefined,
                  }
                : {})}
              saveVisit={setSavedVisit}
            />
          )}
        </div>
      </AppShell>
    </PatternStory>
  );
}

function NavigateAway() {
  const router = useRouter({ warn: false });
  return (
    <Button variant="outline" onClick={() => void router?.navigate({ to: '/subjects/after-character-visit' as never })}>
      Try to leave
    </Button>
  );
}

function DirtyDepartureExample() {
  const locale = getLocale();
  const fixture = useMemo(() => relationFixture('ready', locale), [locale]);
  return (
    <PatternStory visitor="Signed In" path="/subjects/character-relationship-editor">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
          <NavigateAway />
          <RelationEditor
            id={fixture.id}
            locale={locale}
            transport={fixture.transport}
            search={async (text) =>
              Object.entries(fixture.publicRead.related).flatMap(([id, related]) => {
                const title = Object.values(related.labels)[0] ?? id;
                return title.toLocaleLowerCase().includes(text.toLocaleLowerCase())
                  ? [{ id, title, types: related.type ? [related.type] : [], typeLabel: '', cover: null }]
                  : [];
              })
            }
            composition={{ statement: fixture.draft, slot: fixture.slot, positionEditable: true }}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

function UnknownCommandExample() {
  const locale = getLocale();
  const fixture = useMemo(() => relationFixture('lost-proposal-response', locale), [locale]);
  return (
    <PatternStory visitor="Signed In" path="/subjects/character-relationship-editor">
      <AppShell>
        <div className="mx-auto w-full max-w-5xl p-4 sm:p-8">
          <RelationEditor
            id={fixture.id}
            locale={locale}
            transport={fixture.transport}
            search={async () => []}
            composition={{ statement: fixture.draft, slot: fixture.slot, positionEditable: true }}
          />
        </div>
      </AppShell>
    </PatternStory>
  );
}

function DenialExample({ nonGlobal = false }: { nonGlobal?: boolean }) {
  const locale = getLocale();
  return (
    <PatternStory
      visitor={nonGlobal ? 'Signed In' : 'Signed Out'}
      path={characterRelationshipsHref({ id: characterRelationshipsId, label: 'The traveler', locale })}
    >
      <AppShell>
        <div className="mx-auto w-full max-w-5xl space-y-4 p-4 sm:p-8">
          {nonGlobal ? (
            <p role="status">{m.relation_context()}</p>
          ) : (
            <RelationSignIn
              title={m.character_relationships_title()}
              message={m.character_relationships_signed_out()}
            />
          )}
        </div>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Characters/Character Relationship Visit',
  id: 'pages-catalogue-character-relationship-visit',
  component: VisitExample,
  parameters: {
    layout: 'fullscreen',
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1440: { name: 'Desktop 1440', styles: { width: '1440px', height: '960px' } },
      },
    },
    docs: {
      description: {
        component:
          'Synthetic native-shaped reads exercise the existing private editor and bounded return state. Review all eight locales, both themes and phone390/desktop1440; no story establishes native authorization or browser acceptance.',
      },
    },
  },
} satisfies Meta<typeof VisitExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const CurrentAppearanceAndWork: Story = {};
export const FirstReadableAppearance: Story = {
  args: { scenario: 'sparse' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByRole('link', { name: 'Autumn work' })).toHaveAttribute(
      'href',
      expect.stringContaining(appearanceWorkB),
    );
    await expect(page.queryByText(m.character_relationships_empty())).toBeNull();
    await expect(page.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const SameTitleDifferentSeasons: Story = {
  args: { scenario: 'seasons' },
};
export const MissingWorkName: Story = { args: { scenario: 'unnamed' } };
export const OnScreenCast: Story = { args: { scenario: 'cast' } };
export const CorrectTheSecondAppearance: Story = {
  args: { scenario: 'seasons' },
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lead = await canvas.findByRole('link', { name: 'Lead' });
    const first = within(lead.closest('li')!);
    const second = within(canvas.getByRole('link', { name: 'Season two' }).closest('li')!);
    await expect(first.getByText(m.character_relationships_role({ name: 'The traveler' }))).toBeVisible();
    await expect(first.getByRole('link', { name: 'Season one' })).toBeVisible();
    await expect(second.queryByRole('link', { name: 'Lead' })).toBeNull();
    await expect(second.getByText(m.character_relationships_appears({ name: 'The traveler' }))).toBeVisible();
    const work = second.getByRole('link', { name: /Tidewatch/ });
    await expect(work).toHaveAttribute('href', expect.stringContaining(appearanceWorkB));
    await userEvent.click(second.getByText(m.sources_citations()));
    await expect(second.getByRole('link', { name: /example.org/ })).toHaveAttribute(
      'href',
      expect.stringContaining(appearanceWorkB),
    );
    await userEvent.click(second.getByRole('button', { name: m.character_relationships_correct() }));
    const draft = await canvas.findByRole('region', { name: m.rw_relations_draft({ number: '1' }) });
    await expect(draft).toHaveTextContent('Tidewatch · Season two');
  },
};
export const VoiceKeepsItsCharacterQualifier: Story = {
  args: { scenario: 'voice' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const work = await canvas.findByRole('link', { name: 'Spring work' });
    const credit = within(work.closest('li')!);
    await expect(credit.getByRole('link', { name: 'Mika Voice' })).toHaveAttribute(
      'href',
      expect.stringContaining(voicePersonId),
    );
    await expect(credit.getByRole('link', { name: 'The traveler' })).toBeVisible();
  },
};
export const ConcealedAssociation: Story = { args: { scenario: 'spoiler' } };
export const WithheldTarget: Story = { args: { scenario: 'withheld' } };
export const IndependentStreamRetry: Story = {
  args: { scenario: 'unreadable' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('status');
    await userEvent.click(await canvas.findByRole('button', { name: m.candidate_reload() }));
    await expect(await canvas.findByRole('link', { name: 'Spring work' })).toBeVisible();
  },
};
export const UnavailableAndDenied: Story = { args: { scenario: 'unavailable' } };
export const ReadDenied: Story = { args: { scenario: 'denied' } };
export const AnonymousDenied: Story = {
  render: () => <DenialExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      expect.stringContaining('character-relationships'),
    );
    await expect(canvas.queryByRole('button', { name: m.character_relationships_correct() })).toBeNull();
  },
};
export const NonGlobalUnsupported: Story = { render: () => <DenialExample nonGlobal /> };
export const PreviousPage: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: visitedPageName('next') });
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('previous') }));
    await canvas.findByRole('button', { name: visitedPageName('next') });
  },
};
export const TargetVisitAndReturn: Story = {
  args: { scenario: 'seasons' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const season = await canvas.findByRole('link', { name: 'Season two' });
    const statement = season.closest('li')!.dataset.statement;
    await userEvent.click(season);
    await userEvent.click(await canvas.findByRole('button', { name: 'Return to relationship' }));
    const restored = (await canvas.findByRole('link', { name: 'Season two' })).closest('li')!;
    await expect(restored).toHaveAttribute('data-holder', appearanceWorkB);
    await expect(restored).toHaveAttribute('data-statement', statement);
    await expect(restored).toHaveFocus();
  },
};
export const ChangedRowOnReturn: Story = {
  args: { scenario: 'changed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.character_relationships_return_changed());
    await canvas.findByRole('button', { name: m.character_relationships_return_current() });
  },
};
export const RetiredReaderIgnoresLateResponse: Story = {
  args: { scenario: 'late' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: visitedPageName('next') }));
    await userEvent.click(canvas.getByRole('button', { name: 'Retire current reader' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Release retired response' }));
    await expect(canvas.queryByRole('button', { name: visitedPageName('previous') })).toBeNull();
  },
};
export const DirtyStayAndLeave: Story = {
  render: () => <DirtyDepartureExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.relation_open() }));
    const citation = await canvas.findByRole('textbox', { name: m.relation_citation() });
    await userEvent.type(citation, 'https://example.org/visit-source');
    await userEvent.click(canvas.getByRole('button', { name: m.relation_add_citation() }));
    await userEvent.click(canvas.getByRole('button', { name: 'Try to leave' }));
    await canvas.findByRole('alertdialog');
    await userEvent.click(canvas.getByRole('button', { name: m.thread_authoring_stay() }));
    await userEvent.click(canvas.getByRole('button', { name: 'Try to leave' }));
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_authoring_leave() }));
  },
};
export const UnknownCommandKeepsTheOriginalDescriptor: Story = {
  render: () => <UnknownCommandExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const editor = within(await canvas.findByRole('region', { name: m.relation_title() }));
    await userEvent.click(await editor.findByRole('button', { name: m.relation_open() }));
    await userEvent.click(await editor.findByRole('button', { name: m.relation_propose() }));
    const confirmation = within(
      await editor.findByRole('group', {
        name: m.candidate_confirm_title({ action: m.relation_propose() }),
      }),
    );
    await userEvent.click(confirmation.getByRole('button', { name: m.relation_propose() }));
    await editor.findByText(m.candidate_unavailable());
    await userEvent.click(confirmation.getByRole('button', { name: m.relation_propose() }));
    await editor.findByText(m.relation_proposed());
  },
};

export const SwitchToRelationship: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const stream = await canvas.findByRole('combobox', { name: m.character_relationships_stream() });
    await chooseSelectValue(stream, 'forward:wdt:P26');
    const row = (await canvas.findByRole('link', { name: 'The companion' })).closest('li');
    if (!row) throw new Error('Missing relationship row');
    await userEvent.click(within(row).getByRole('button', { name: m.character_relationships_correct() }));
    const name = m.rw_relations_draft({ number: '1' });
    const draft = await canvas.findByRole('region', { name });
    await expect(within(draft).getByRole('heading', { name: m.relation_title() })).toBeVisible();
    await userEvent.click(within(draft).getByRole('button', { name: m.relation_open() }));
    await userEvent.click(canvas.getByRole('button', { name }));
    await expect(draft).toHaveFocus();
    await expect(canvas.queryByRole('link', { name: 'Autumn work' })).toBeNull();
  },
};
