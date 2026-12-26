import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { titleTransport } from '../../../routes/-studio-title';
import type { TitleRecipient, TitleTransport } from '../../../studio/manuscript-title-contract';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { titleCopy } from '../../../studio/manuscript-title-copy';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';
import { author, catalogueId, opening } from './studio-manuscript-fixture';

const organization = '0192f3a0-6c1e-7b2a-9d4e-000000000081';

function prepareTitleHandoff() {
  let recipient: TitleRecipient = null;
  let version = 1;
  const original = titleTransport.send;
  const send: TitleTransport['send'] = async (data) => {
    if (data.catalogueId !== catalogueId) return { state: 'denied' };
    const etag = JSON.stringify('assignment-' + version);
    if (data.op === 'open' && data.manage && data.accountId === author.accountId)
      return { state: 'ready', title: opening.title, viewer: author, recipient, etag };
    if (data.op === 'lookup' && data.etag === etag && data.query === '@harbor')
      return {
        state: 'found',
        candidate: { id: organization, kind: 'organization', label: 'Harbor Editions · @harbor' },
      };
    if (data.op === 'assign' && data.etag === etag) {
      recipient = data.recipient;
      version++;
      return { state: 'saved' };
    }
    return { state: 'missing' };
  };
  titleTransport.send = send;
  return () => {
    if (titleTransport.send === send) titleTransport.send = original;
  };
}

const meta = {
  title: 'Content/Studio/Manuscript title',
  id: 'pages-studio-manuscript-title',
  parameters: { layout: 'fullscreen' },
  tags: ['interaction'],
  render: () => (
    <PageStory
      path={'/studio?titleEditor=' + catalogueId}
      visitor="Signed In"
      accountId={author.accountId}
      credentialMode="session"
      prepareFixture={prepareTitleHandoff}
    />
  ),
} satisfies Meta;
export default meta;

export const AssignThenRemove: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = titleCopy[getLocale()];
    const button = (name: string) => page.findByRole('button', { name });
    await userEvent.type(await page.findByRole('textbox', { name: m.staff_accounts_query() }), '@harbor');
    await userEvent.click(await button(m.access_find_account()));
    await expect(await page.findByText(organization)).toBeVisible();
    await expect(await button(m.access_review_confirm())).toBeDisabled();
    await chooseSelectOptionByName(page.getByRole('combobox', { name: m.access_role() }), m.access_org_members());
    await userEvent.click(await button(m.access_review_confirm()));
    await expect(await button(copy.link)).toBeEnabled();
    await expect(page.getByText(m.access_org_members())).toBeVisible();
    await userEvent.click(await button(m.access_revoke()));
    await expect(await page.findByText(copy.remove)).toBeVisible();
    await userEvent.click(await button(m.access_review_confirm()));
    await expect(await page.findByText(copy.none)).toBeVisible();
    await expect(page.queryByRole('button', { name: copy.link })).toBeNull();
  },
};

const editor = { accountId: '0192f3a0-6c1e-7b2a-9d4e-000000000082', authnEpoch: 1 };

function prepareRevokedEditor() {
  const original = titleTransport.send;
  const send: TitleTransport['send'] = async (data) =>
    data.op === 'open' && !data.manage && data.catalogueId === catalogueId && data.accountId === editor.accountId
      ? { state: 'ready', title: opening.title, viewer: editor, recipient: null, etag: '"grant-1"' }
      : { state: 'denied' };
  titleTransport.send = send;
  return () => {
    if (titleTransport.send === send) titleTransport.send = original;
  };
}

export const RemovedBeforeSave: StoryObj<typeof meta> = {
  render: () => (
    <PageStory
      path={'/studio?title=' + catalogueId}
      visitor="Signed In"
      accountId={editor.accountId}
      credentialMode="session"
      prepareFixture={prepareRevokedEditor}
    />
  ),
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const field = await page.findByRole('textbox', { name: manuscriptCopy[getLocale()].title });
    await expect(field).toHaveValue(opening.title);
    await userEvent.type(field, ' II');
    await userEvent.click(page.getByRole('button', { name: m.studio_workspace_save() }));
    await expect(await page.findByText(m.studio_book_denied())).toBeVisible();
    await expect(page.queryByRole('textbox')).toBeNull();
    await expect(page.queryByRole('button', { name: m.studio_workspace_retry() })).toBeNull();
  },
};
