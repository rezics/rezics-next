import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { titleTransport } from '../../../routes/-studio-title';
import type { TitleCandidate, TitleRecipient, TitleTransport } from '../../../studio/manuscript-title-contract';
import { manuscriptCopy } from '../../../studio/manuscript-editor-copy';
import { titleCopy } from '../../../studio/manuscript-title-copy';
import { PageStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';
import { author, catalogueId, opening, prepareManuscript } from './studio-manuscript-fixture';

const team: TitleCandidate = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000081',
  kind: 'organization',
  displayName: 'Harbor Editions',
  handle: 'harbor',
};
const person: TitleCandidate = {
  id: '0192f3a0-6c1e-7b2a-9d4e-000000000082',
  kind: 'actor',
  displayName: 'Mara Lee',
  handle: 'mara',
};
const editor = { accountId: person.id, authnEpoch: 1 };
type Scene = 'books' | 'choose' | 'assigned' | 'unavailable' | 'edit' | 'revoked';

// The editor fixture receives only the private title. No author inventory or document port is installed.
function prepare(scene: Scene, manage: boolean) {
  return () => {
    const release = manage ? prepareManuscript('returning-author')() : null;
    const viewer = manage ? author : editor;
    let recipient: TitleRecipient =
      scene === 'assigned' || scene === 'unavailable' ? { kind: 'organization', id: team.id, role: 'member' } : null;
    let title = opening.title;
    let version = 1;
    let revoked = false;
    const original = titleTransport.send;
    const send: TitleTransport['send'] = async (data) => {
      if (revoked || data.catalogueId !== catalogueId) return { state: 'denied' };
      const etag = JSON.stringify('title-' + version);
      if (data.op === 'open') {
        if (data.accountId !== viewer.accountId || data.manage !== manage) return { state: 'denied' };
        const identity = scene !== 'unavailable' && [person, team].find((entry) => entry.id === recipient?.id);
        return { state: 'ready', title, viewer, recipient, etag, ...(identity ? { identity } : {}) };
      }
      if (data.expectedViewer.accountId !== viewer.accountId || data.expectedViewer.authnEpoch !== viewer.authnEpoch)
        return { state: 'denied' };
      if (data.etag !== etag) return { state: 'stale' };
      if (data.op === 'lookup' && manage) {
        const query = data.query.replace(/^@/, '').toLowerCase();
        const candidate = [team, person].find((entry) => entry.handle === query || entry.id === query);
        return candidate ? { state: 'found', candidate } : { state: 'missing' };
      }
      if (data.op === 'assign' && manage) {
        recipient = data.recipient;
      } else if (data.op === 'rename' && !manage) {
        if (scene === 'revoked') {
          revoked = true;
          return { state: 'denied' };
        }
        title = data.title;
      } else return { state: 'denied' };
      version++;
      return { state: 'saved' };
    };
    titleTransport.send = send;
    return () => {
      if (titleTransport.send === send) titleTransport.send = original;
      release?.();
    };
  };
}

function Handoff({ scene }: { scene: Scene }) {
  const manage = scene !== 'edit' && scene !== 'revoked';
  const path = scene === 'books' ? '/studio?books=1' : '/studio?' + (manage ? 'titleEditor=' : 'title=') + catalogueId;
  return (
    <PageStory
      path={path}
      visitor="Signed In"
      accountId={manage ? author.accountId : editor.accountId}
      credentialMode="session"
      prepareFixture={prepare(scene, manage)}
    />
  );
}

const meta = {
  title: 'Content/Studio/Manuscript title',
  id: 'pages-studio-manuscript-title',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Start from The Last Ferry in From Books. Look up @mara for a single editor or @harbor for a specific organization role. Ready To Share shows the reviewed assignment. Open Recipient Draft to use the receiving end of that link. The simulated sessions are independent and send no messages.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const FromBooks: Story = { render: () => <Handoff scene="books" /> };
export const ReadyToShare: Story = { render: () => <Handoff scene="assigned" /> };
export const RecipientDraft: Story = { render: () => <Handoff scene="edit" /> };
export const MissingIdentity: Story = { render: () => <Handoff scene="unavailable" /> };

export const AssignThenRemove: Story = {
  tags: ['interaction'],
  render: () => <Handoff scene="choose" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = titleCopy[getLocale()];
    const button = (name: string) => page.findByRole('button', { name });
    await userEvent.type(await page.findByRole('textbox', { name: m.staff_accounts_query() }), '@harbor');
    await userEvent.click(await button(m.access_find_account()));
    await expect(await page.findByText('@harbor')).toBeVisible();
    await expect(await button(copy.assign)).toBeDisabled();
    await chooseSelectOptionByName(page.getByRole('combobox', { name: m.access_role() }), m.access_org_members());
    await userEvent.click(await button(copy.assign));
    await expect(await button(copy.link)).toBeEnabled();
    await expect(page.getByText('@harbor')).toBeVisible();
    await expect(page.getByText(m.access_org_members())).toBeVisible();
    await userEvent.click(await button(m.access_revoke()));
    await expect(await page.findByText(copy.remove)).toBeVisible();
    await userEvent.click(await button(m.access_revoke()));
    await expect(await page.findByText(copy.none)).toBeVisible();
    await expect(page.queryByRole('button', { name: copy.link })).toBeNull();
  },
};

export const RemovedBeforeSave: Story = {
  tags: ['interaction'],
  render: () => <Handoff scene="revoked" />,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const copy = titleCopy[getLocale()];
    const name = manuscriptCopy[getLocale()].title;
    const field = await page.findByRole('textbox', { name });
    await expect(field).toHaveValue(opening.title);
    await userEvent.type(field, ' II');
    await userEvent.click(page.getByRole('button', { name: copy.save }));
    await expect(await page.findByText(copy.denied)).toBeVisible();
    await expect(page.queryByRole('textbox', { name })).toBeNull();
    await expect(page.queryByRole('button', { name: m.studio_workspace_retry() })).toBeNull();
  },
};
