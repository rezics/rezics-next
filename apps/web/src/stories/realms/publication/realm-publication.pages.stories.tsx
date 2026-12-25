import type { Meta, StoryObj } from '@storybook/react-vite';
import { PageStory } from '../../page';
import { curatorVisit, publicationSpaceAddress } from './realm-publication';
import { expect, within, userEvent, waitFor } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { curatorId, candidateBook, interfaceRealmId } from '../../../kernel/fake/realm-home-interface';
import { chooseSubject, openPicker } from './realm-publication.stories';

const meta = {
  title: 'Realms/Publication/Publish to a Realm',
  id: 'pages-community-realm-publication',
  parameters: { layout: 'fullscreen' },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={curatorId}
      prepareFixture={curatorVisit}
      path={`/realms/by-address/${publicationSpaceAddress}?view=publications`}
    />
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Selection: Story = { play: openPicker };
export const Chosen: Story = { play: chooseSubject };

export const PublishAndReturn: Story = {
  play: async (context) => {
    await chooseSubject(context);
    const view = within(context.canvasElement);
    const title = pickText(candidateBook.title, getLocale()).text;
    const submit = view.getByRole('button', { name: m.realm_publication_publish() });
    submit.focus();
    await userEvent.keyboard('{Enter}');
    await view.findByText(m.realm_publication_saved());
    const link = await view.findByRole('link', { name: title });
    const href = new URL(link.getAttribute('href')!, document.baseURI);
    await expect(href.searchParams.get('realm')).toBe(interfaceRealmId);
    await expect(href.searchParams.get('via')).toContain(`#realm-publication-${candidateBook.id}`);
    view.getByRole('button', { name: m.realm_publication_back() }).focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(view.getByRole('link', { name: title })).toHaveFocus());
  },
};

export const FromBook: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={curatorId}
      prepareFixture={curatorVisit}
      path={`/subjects/${candidateBook.id}/dream-of-the-red-chamber/literary`}
    />
  ),
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const field = await view.findByLabelText(m.realm_publication_destination());
    await userEvent.type(field, publicationSpaceAddress);
    await userEvent.keyboard('{Enter}');
    await view.findByRole('button', { name: m.realm_publication_publish() });
  },
};
