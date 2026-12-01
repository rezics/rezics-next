import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { workbenchCopy } from '../../../studio/workbench-copy';
import type { OwnDraftPageData } from '../../../threads/own-drafts/model';
import { PageStory } from '../../page';

const accountId = '0192f3a0-6c1e-7b2a-9d4e-000000000301';

function prepareStudio(inventoryUnavailable: boolean) {
  const previous = globalThis.fetch;
  const inventory: OwnDraftPageData = {
    state: 'ready',
    viewer: { accountId, authnEpoch: 1 },
    drafts: [],
    next: null,
  };
  const fetch: typeof globalThis.fetch = Object.assign(
    (input: RequestInfo | URL, init?: RequestInit) => {
      const request = input instanceof Request ? input : new Request(input, init);
      const url = new URL(request.url);
      if (
        request.method === 'GET' &&
        url.origin === storyKernelOrigin &&
        url.pathname === `/v1/accounts/${accountId}/drafts`
      ) {
        const response = inventoryUnavailable
          ? Response.json({ code: 'unavailable' }, { status: 503 })
          : Response.json(inventory);
        return Promise.resolve(response);
      }
      return previous(input, init);
    },
    { preconnect: previous.preconnect },
  );
  globalThis.fetch = fetch;
  return () => {
    if (globalThis.fetch === fetch) globalThis.fetch = previous;
  };
}

const emptyInventory = () => prepareStudio(false);
const unavailableInventory = () => prepareStudio(true);

const meta = {
  title: 'Content/Studio/Studio Entry',
  id: 'pages-studio-entry',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The normal signed-in /studio route. A constructed private inventory response supplies the empty or unavailable result. The route owns account admission and access to Books. The draft composer uses the shared Rich Text Editor, including its formatting, command palette and preferences. Saving and publishing require a native visit.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {
  render: () => <PageStory path="/studio" visitor="Signed In" accountId={accountId} prepareFixture={emptyInventory} />,
};

export const NewDraft: Story = {
  ...Empty,
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const newDraft = await canvas.findByRole('button', { name: workbenchCopy[getLocale()].newDraft });
    await expect(canvas.getByRole('link', { name: m.studio_account_open_books() })).toBeVisible();
    await userEvent.click(newDraft);
    const composer = within(await canvas.findByRole('form', { name: m.studio_account_create() }));
    await expect(composer.getByRole('textbox', { name: m.studio_account_body() })).toBeVisible();
  },
};

export const Unavailable: Story = {
  render: () => (
    <PageStory path="/studio" visitor="Signed In" accountId={accountId} prepareFixture={unavailableInventory} />
  ),
};
