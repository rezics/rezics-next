import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useRef, type ReactNode } from 'react';
import { useSession } from '../../../session/query';
import { pageText } from '../../../features/pages/shared';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { IdentifierCurrentVisit } from '../../../features/catalogue/identifier-current-visit-view';
import {
  identifierVisitExample,
  identifierExampleAddress,
  identifierExampleDuplicate,
} from '../../../features/catalogue/identifier-current-visit-examples';
import { identifierRouteHref } from '../../../features/catalogue/identifier-current-visit';
import type { IdentifierEvidenceRead } from '../../../features/catalogue/identifier-current-visit-evidence';
import { IdentifiersProfile } from '../../../features/catalogue/identifiers-profile-view';
import { identifiersCitation, identifiersProfileFixture } from '../../../kernel/fake/catalogue-identifiers-profile';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { Button } from '@rezics/ui/shadcn/button';

// A change from unknown to the recorded reader retires an already mounted claim.
function PreparedVisit({ children }: { children: ReactNode }) {
  const session = useSession();
  return session.state === 'unknown' ? <p role="status">{m.candidate_loading()}</p> : children;
}

function Example({ scenario = 'duplicates' }: { scenario?: 'duplicates' | 'recovery' | 'cancelled' }) {
  const locale = getLocale();
  const releaseRead = useRef<(() => void) | undefined>(undefined);
  const fixture = useMemo(() => identifierVisitExample(), [locale, scenario]);
  const correction = useMemo(() => identifiersProfileFixture('uncertain', locale), [locale]);
  const transport = useMemo(() => {
    let reads = 0;
    return {
      read: async (): Promise<IdentifierEvidenceRead> => {
        reads++;
        if (scenario === 'recovery' && reads === 1) return { kind: 'unavailable' };
        if (scenario === 'cancelled' && reads > 1)
          await new Promise<void>((resolve) => {
            releaseRead.current = resolve;
          });
        return fixture.result;
      },
    };
  }, [fixture, scenario]);
  return (
    <PatternStory visitor="Signed In">
      <AppShell>
        <PreparedVisit>
          <IdentifierCurrentVisit
            id={fixture.read.subject.id}
            locale={locale}
            origin={fixture.origin}
            initialInspection={identifierExampleAddress}
            editorHref={identifierRouteHref(locale, fixture.read.subject.id, 'edition', { origin: fixture.origin })}
            transport={transport}
          />
          {scenario === 'cancelled' && (
            <Button type="button" variant="link" size="sm" onClick={() => releaseRead.current?.()}>
              {m.prq_continue({}, { locale: locale as never })}
            </Button>
          )}
          {scenario === 'recovery' && (
            <IdentifiersProfile
              id={fixture.read.subject.id}
              locale={locale}
              session="signed-in"
              transport={correction.transport}
              review={correction.review}
            />
          )}
        </PreparedVisit>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Catalogue/Files and Evidence/Identifier Current Visit',
  id: 'pages-catalogue-identifier-current-visit',
  component: Example,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;

async function currentVisit(canvasElement: HTMLElement) {
  const region = await within(canvasElement).findByRole('region', { name: m.identifiers_public_heading() });
  return within(region);
}

function isbnLabel() {
  const { evidence } = identifierVisitExample();
  return pageText(evidence.definitions.properties[identifierExampleAddress.property]?.labels, getLocale()).text;
}

export const DuplicateValues: Story = {
  play: async ({ canvasElement }) => {
    const visit = await currentVisit(canvasElement);
    const label = isbnLabel();
    await expect(visit.findByText(label)).resolves.toBeVisible();
    expect(visit.getByRole('link', { name: identifiersCitation })).toBeVisible();
    const back = visit.getByRole('button', { name: m.identifiers_inspect_return() });
    back.focus();
    await userEvent.keyboard('{Enter}');

    const field = await visit.findByRole('region', { name: `${m.identifiers_public_heading()} ${label}` });
    const claims = within(field).getAllByRole('listitem');
    expect(claims).toHaveLength(2);
    const actions = within(field).getAllByRole('button', { name: m.identifiers_inspect_exact() });
    expect(actions).toHaveLength(2);
    await waitFor(() => expect(actions[0]).toHaveFocus());
    for (const [index, claim] of claims.entries()) {
      expect(claim).toHaveAccessibleName(m.facts_selected_value({ number: index + 1 }));
      expect(claim).toHaveTextContent('978-4-00-000000-0');
      const link = within(claim).getByRole('link', { name: m.identifiers_inspect_link() });
      const query = new URL(link.getAttribute('href')!, 'https://rezics.invalid').searchParams;
      expect(query.get('inspectStatement')).toBe(
        index ? identifierExampleDuplicate : identifierExampleAddress.statement,
      );
    }
    expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth + 1);
    actions[1]!.focus();
    await userEvent.keyboard('{Enter}');
    expect(visit.getByRole('heading', { name: m.identifiers_public_heading() })).toHaveFocus();
    await expect(visit.findByRole('link', { name: 'https://catalogue.example/second' })).resolves.toBeVisible();
    expect(visit.queryByRole('link', { name: identifiersCitation })).toBeNull();
  },
};
export const UncertainResultReadRecovery: Story = {
  args: { scenario: 'recovery' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const visit = await currentVisit(canvasElement);
    await expect(visit.findByText(m.identifiers_origin_unavailable())).resolves.toBeVisible();
    await userEvent.click(visit.getByRole('button', { name: m.identifiers_public_reload() }));
    await expect(visit.findByText(isbnLabel())).resolves.toBeVisible();
    const workspace = canvasElement.querySelector<HTMLElement>('[data-slot="identifiers-profile"]')!;
    const field = within(await within(workspace).findByRole('region', { name: isbnLabel() }));
    await userEvent.click(field.getByRole('button', { name: m.facts_edit_field() }));
    const value = field.getAllByRole('textbox', { name: m.correction_value() })[0]!;
    await userEvent.clear(value);
    await userEvent.type(value, '978-4-00-000001-7');
    await userEvent.click(canvas.getByRole('button', { name: m.facts_review() }));
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(field.findByText(m.facts_uncertain())).resolves.toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.facts_submit() }));
    await expect(field.findByText(m.correction_proposed())).resolves.toBeVisible();
  },
};
export const CancelledReturn: Story = {
  args: { scenario: 'cancelled' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const visit = await currentVisit(canvasElement);
    await expect(visit.findByText(isbnLabel())).resolves.toBeVisible();
    await userEvent.click(visit.getByRole('button', { name: m.identifiers_inspect_return() }));
    const continueReading = canvas.getByRole('button', { name: m.prq_continue() });
    await userEvent.click(continueReading);
    const field = await visit.findByRole('region', { name: `${m.identifiers_public_heading()} ${isbnLabel()}` });
    expect(within(field).getAllByRole('button', { name: m.identifiers_inspect_exact() })).toHaveLength(2);
    expect(continueReading).toHaveFocus();
  },
};
