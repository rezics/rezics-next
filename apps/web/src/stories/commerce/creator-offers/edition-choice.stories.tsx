import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { editionRevisionDate } from '../../../content-editions/edition-identity';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ready, SuppliedEditor } from './selected-edition';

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

const longLicence = 'https://creativecommons.org/licenses/by/4.0/legalcode.en';

async function editorMain(canvasElement: HTMLElement) {
  return within(await within(canvasElement).findByRole('main'));
}

export const Normal: Story = {
  name: 'Review a priced draft for Night Train',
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
    source.getByText(identity.subject.label.value).scrollIntoView?.({ block: 'center' });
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
  tags: ['!dev', 'interaction'],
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
  tags: ['!dev', 'interaction'],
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
