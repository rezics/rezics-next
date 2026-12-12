import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLocation } from '@tanstack/react-router';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { creatorEditionSearch } from '../../../checkout/creator-offer-address';
import { CreatorOfferEditor } from '../../../checkout/creator-offer-editor';
import type { CreatorEditorPageData, CreatorOfferGuard } from '../../../checkout/creator-offers';
import { editionRevisionDate } from '../../../content-editions/edition-identity';
import { configuredPriceExample } from '../../../kernel/fake/creator-offers';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Commerce/Creator Offers/Edition Choice',
  id: 'patterns-commerce-creator-edition-disclosure',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The offer editor uses a published edition selection, with price input and current-rights disclosure. The constructed response exercises the supplied edition ID, the destination for selecting an edition, and withdrawal of private details when the current creator loses access.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const id = (n: number) => `019a2100-0000-7000-8000-${String(n).padStart(12, '0')}`;
const ready = {
  selling: true,
  csrfToken: '',
  createKey: id(6),
  editor: {
    kind: 'ready',
    edition: {
      editionId: id(1),
      editionRevision: '2',
      identity: {
        subject: { id: id(3), kind: 'available', label: { value: 'Night Train', language: 'en' } },
        revisionCreatedAt: '2026-10-23T17:05:00.000Z',
      },
      state: 'published',
      targetSubjectId: id(3),
      creatorAccountId: id(4),
      revisionId: id(5),
      sha256: 'abcdef0123456789'.repeat(4),
      licence: 'CC-BY-4.0',
    },
    schema: configuredPriceExample,
  },
} satisfies CreatorEditorPageData;
const localEditingGuard: CreatorOfferGuard = { isCurrent: () => true, csrfToken: () => null };
const retiredGuard: CreatorOfferGuard = { isCurrent: () => false, csrfToken: () => null };
const longLicence = 'https://creativecommons.org/licenses/by/4.0/legalcode.en';

function creatorEditorPath(editionId?: string) {
  return editionId ? `/creator/offers/new?editionId=${encodeURIComponent(editionId)}` : '/creator/offers/new';
}

function selectedEditionId(data: CreatorEditorPageData) {
  return data.editor.kind === 'ready' ? data.editor.edition.editionId : undefined;
}

function RouteBoundEditor({ data, retired = false }: { data: CreatorEditorPageData; retired?: boolean }) {
  const selected = creatorEditionSearch(
    useLocation({ select: (location) => location.search as Record<string, unknown> }),
  ).contentEditionId;
  const readyEdition = data.editor.kind === 'ready' ? data.editor.edition : undefined;
  const bound =
    readyEdition && selected !== readyEdition.editionId
      ? { ...data, editor: { kind: 'choose-edition' as const } }
      : data;
  return <CreatorOfferEditor data={bound} locale={getLocale()} guard={retired ? retiredGuard : localEditingGuard} />;
}

function SuppliedEditor({
  data = ready,
  retired = false,
  editionId = selectedEditionId(data),
  children,
}: {
  data?: CreatorEditorPageData;
  retired?: boolean;
  editionId?: string;
  children?: ReactNode;
}) {
  return (
    <PatternStory visitor="Signed In" path={creatorEditorPath(editionId)}>
      <AppShell>
        {children}
        <RouteBoundEditor data={data} retired={retired} />
      </AppShell>
    </PatternStory>
  );
}

async function editorMain(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('main'));
}

export const Normal: Story = {
  name: 'Published Edition Selected',
  tags: ['interaction'],
  render: () => <SuppliedEditor />,
  play: async ({ canvasElement }) => {
    const canvas = await editorMain(canvasElement);
    const { identity, editionRevision, licence } = ready.editor.edition;
    const source = within(canvas.getByRole('region', { name: m.creator_edition() }));
    await expect(source.getByText(identity.subject.label.value)).toHaveAttribute(
      'lang',
      identity.subject.label.language,
    );
    for (const fact of [
      identity.subject.label.value,
      m.creator_editions_version({ version: editionRevision }),
      m.edition_identity_revision_date({ date: editionRevisionDate(identity.revisionCreatedAt) }),
      m.creator_fixed_version(),
      licence,
      m.creator_current_rights(),
    ])
      await expect(source.getByText(fact)).toBeVisible();
    const digest = canvas.getByText(ready.editor.edition.sha256);
    await expect(digest).not.toBeVisible();
    const title = canvas.getByRole('textbox', { name: m.creator_title() });
    await expect(title).toHaveValue('');
    await userEvent.click(title);
    await userEvent.type(title, 'Night Train — winter collection');
    await userEvent.tab();
    const currency = canvas.getByRole('combobox', { name: m.creator_currency() });
    await expect(currency).toHaveFocus();
    await userEvent.click(currency);
    await userEvent.click(await screen.findByRole('option', { name: 'USD' }));
    await waitFor(() => {
      expect(currency).toHaveFocus();
      expect(currency).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByRole('listbox')).toBeNull();
    });
    await expect(currency).toHaveTextContent('USD');
    await userEvent.tab();
    await expect(canvas.getByRole('textbox', { name: m.creator_amount() })).toHaveFocus();
    await userEvent.type(canvas.getByRole('textbox', { name: m.creator_amount() }), '12.99');
    await userEvent.tab();
    await expect(canvas.getByRole('textbox', { name: m.creator_tax_code() })).toHaveFocus();
    await userEvent.type(canvas.getByRole('textbox', { name: m.creator_tax_code() }), 'txcd_10000000');
    await expect(canvas.getByRole('button', { name: m.creator_create() })).toBeDisabled();
    // The disabled write action is skipped; the next target is the native disclosure.
    await userEvent.tab();
    const summary = canvas.getByText(m.creator_edition_details_summary(), { selector: 'summary' });
    await expect(summary).toHaveFocus();
    // Native summary activation requires a click in user-event. Verify Tab order and focus independently.
    await userEvent.click(summary);
    await expect(summary.closest('details')).toHaveAttribute('open');
    await expect(digest).toBeVisible();
    await expect(canvas.getByText(m.creator_edition_details_edition_id())).toBeVisible();
    await expect(canvas.getByText(ready.editor.edition.editionId)).toBeVisible();
    await expect(canvas.getByText(m.creator_edition_details_revision_id())).toBeVisible();
    await expect(canvas.getByText(ready.editor.edition.revisionId)).toBeVisible();
    await userEvent.click(summary);
    await expect(summary.closest('details')).not.toHaveAttribute('open');
    await expect(digest).not.toBeVisible();
    await expect(summary).toHaveFocus();
    await expect(title).toHaveValue('Night Train — winter collection');
  },
};

export const LongTitleAndLicence: Story = {
  render: () => (
    <SuppliedEditor
      data={{
        ...ready,
        editor: {
          ...ready.editor,
          edition: {
            ...ready.editor.edition,
            identity: {
              ...ready.editor.edition.identity,
              subject: {
                ...ready.editor.edition.identity.subject,
                label: { value: '夜の航路と冬の海岸線をたどる旅'.repeat(6), language: 'ja' },
              },
            },
            licence: longLicence,
          },
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = await editorMain(canvasElement);
    await userEvent.type(
      canvas.getByRole('textbox', { name: m.creator_title() }),
      'Offer title with long text 閱讀用の長いタイトル '.repeat(8),
    );
    await userEvent.click(canvas.getByText(m.creator_edition_details_summary()));
    await expect(canvas.getByText(ready.editor.edition.sha256)).toBeVisible();
    await expect(canvas.getByRole('textbox', { name: m.creator_tax_code() })).toBeVisible();
    const source = canvas.getByRole('region', { name: m.creator_edition() });
    await expect(source.scrollWidth).toBeLessThanOrEqual(source.clientWidth);
    const details = canvas.getByText(m.creator_edition_details_summary()).closest('details')!;
    await expect(details.scrollWidth).toBeLessThanOrEqual(details.clientWidth);
  },
};

export const Unavailable: Story = {
  render: () => <SuppliedEditor data={{ ...ready, editor: { kind: 'unavailable' } }} />,
  play: async ({ canvasElement }) => {
    const canvas = await editorMain(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.creator_unavailable());
    await expect(canvas.queryByRole('textbox', { name: m.creator_title() })).toBeNull();
    await expect(canvas.queryByText(m.creator_edition_details_summary())).toBeNull();
  },
};

export const ChooseEdition: Story = {
  name: 'Choose a Published Edition',
  tags: ['interaction'],
  render: () => <SuppliedEditor data={{ ...ready, editor: { kind: 'choose-edition' } }} />,
  play: async ({ canvasElement }) => {
    const canvas = await editorMain(canvasElement);
    await expect(canvas.getByRole('status')).toHaveTextContent(m.rw_creator_edition_choice());
    await expect(canvas.getByRole('link', { name: m.creator_editions_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/editions`,
    );
    await expect(canvas.getByRole('link', { name: m.creator_publish_edition() })).toHaveAttribute(
      'href',
      `/${getLocale()}/editions/new`,
    );
    await expect(canvas.queryByText(ready.editor.edition.licence)).toBeNull();
  },
};

function RetirementExample() {
  const [retired, setRetired] = useState(false);
  return (
    <SuppliedEditor
      editionId={ready.editor.edition.editionId}
      retired={retired}
      data={retired ? { ...ready, selling: false, editor: { kind: 'denied' } } : ready}
    >
      <Button type="button" className="mb-4" onClick={() => setRetired(true)}>
        Retire supplied authority
      </Button>
    </SuppliedEditor>
  );
}

export const AuthorityRetired: Story = {
  name: 'Creator Permission Withdrawn',
  tags: ['interaction'],
  render: () => <RetirementExample />,
  play: async ({ canvasElement }) => {
    const canvas = await editorMain(canvasElement);
    await userEvent.click(canvas.getByText(m.creator_edition_details_summary()));
    await expect(canvas.getByText(ready.editor.edition.sha256)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Retire supplied authority' }));
    await expect(canvas.getByRole('status')).toHaveTextContent(m.creator_denied());
    await expect(canvas.queryByText(ready.editor.edition.sha256)).toBeNull();
    await expect(canvas.queryByText(ready.editor.edition.identity.subject.label.value)).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.creator_create() })).toBeNull();
    await expect(canvas.queryByText(m.creator_fixed_version())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.creator_editions_heading() })).toBeNull();
  },
};
