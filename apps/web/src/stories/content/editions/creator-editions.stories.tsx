import { closeEditionDetails } from './close-edition-details';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale, isLocale, localizeHref } from '../../../paraglide/runtime.js';
import {
  CreatorEditionsExample,
  creatorEditionFixture,
  publishedEditionFixture,
  publishedTitle,
} from './creator-editions-fixtures';

const meta = {
  title: 'Content/Editions/Creator Editions Page',
  id: 'pages-content-creatoreditions',
  component: CreatorEditionsExample,
  parameters: { layout: 'fullscreen' },
  args: { state: 'editions', shell: true },
  argTypes: { shell: { control: false } },
} satisfies Meta<typeof CreatorEditionsExample>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editions: Story = {
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const lang = canvasElement.ownerDocument.documentElement.lang;
    const options = { locale: isLocale(lang) ? lang : getLocale() };
    const region = await within(canvasElement).findByRole('region', { name: m.creator_editions_heading({}, options) });
    const canvas = within(region);
    await expect(
      canvas.getByRole('heading', { level: 1, name: m.creator_editions_heading({}, options) }),
    ).toBeVisible();
    const rows = within(await canvas.findByRole('list'));
    const resume = rows.getByRole('link', { name: '夜の航路' });
    await expect(resume).toHaveAttribute(
      'href',
      localizeHref(`/editions/new?editionId=${creatorEditionFixture.editionId}`, options),
    );
    const draft = within(resume.closest('li')!);
    await expect(draft.getByRole('heading', { name: '夜の航路' })).toHaveAttribute('lang', 'ja');
    await expect(draft.getAllByRole('link')).toHaveLength(1);
    const published = rows.getByRole('link', { name: publishedTitle });
    const publishedRow = within(published.closest('li')!);
    const offerName = m.creator_editions_offer({}, options);
    await expect(rows.getAllByRole('link', { name: offerName })).toHaveLength(1);
    const offer = publishedRow.getByRole('link', { name: offerName });
    await expect(offer).toHaveAttribute(
      'href',
      localizeHref(`/creator/offers/new?editionId=${publishedEditionFixture.editionId}`, options),
    );
    const info = publishedRow.getByRole('button', { name: m.edition_identity_details({}, options) });
    published.focus();
    await userEvent.tab();
    await expect(info).toHaveFocus();
    const details = await openResourceDetails(published.closest('li')!, m.edition_identity_details({}, options));
    const revision = details.getByText(m.creator_editions_revision({}, options)).closest('div')!;
    const toggle = within(revision).getByRole('button', { expanded: false });
    await userEvent.click(toggle);
    await expect(within(revision).getByText(publishedEditionFixture.revisionId)).toBeVisible();
    await userEvent.click(toggle);
    await closeEditionDetails(canvasElement, m.edition_identity_details({}, options));
    await waitFor(() => expect(info).toHaveFocus());
    await userEvent.tab();
    await expect(offer).toHaveFocus();
    const withdrawn = canvas.getByRole('heading', { name: m.edition_identity_withheld({}, options) }).closest('li')!;
    expect(within(withdrawn).queryByRole('link')).toBeNull();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
    await expect(published).toHaveAttribute(
      'href',
      localizeHref(`/editions/${publishedEditionFixture.editionId}`, options),
    );
  },
};
export const Sparse: Story = {
  tags: ['interaction'],
  args: { state: 'sparse' },
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole('region', { name: m.creator_editions_heading() });
    const canvas = within(region);
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.creator_editions_sparse());
    await expect(canvas.getByRole('link', { name: m.creator_editions_next() })).toHaveAttribute(
      'href',
      localizeHref('/editions?cursor=constructed-next-page') + '#creator-editions-inventory',
    );
    await expect(canvas.queryByRole('list')).toBeNull();
  },
};
export const Denied: Story = { args: { state: 'denied' } };
export const Unavailable: Story = { args: { state: 'unavailable' } };
export const Empty: Story = { args: { state: 'empty' } };
export const Loading: Story = { args: { state: 'loading' } };
export const SignIn: Story = { args: { state: 'sign-in' } };

export const NoPosts: Story = { args: { state: 'no-posts' } };
