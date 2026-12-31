import { visitedPageName } from '../../support/visited-page-name';
import { chooseSelectOptionByName } from '../../support/select-option';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { alternateRevisionId, alternateText, fixedText, postId } from './edition-publication-fixtures';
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
    await expect(within(revision).getByText(publishedEditionFixture.revisionId)).toBeVisible();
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
export const RevisionChoice: Story = {
  name: 'Replace a revision and reopen the same draft',
  tags: ['interaction'],
  args: { state: 'empty' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const subject = () => canvas.getByRole('combobox', { name: m.edition_publication_subject() });
    const create = () => canvas.getByRole('button', { name: m.edition_publication_create() });
    const draft = () => canvas.findByRole('region', { name: m.edition_publication_draft_heading() });
    await userEvent.click(await canvas.findByRole('link', { name: m.creator_editions_create() }));
    await userEvent.click(await canvas.findByRole('button', { name: /^夜の航路/ }));
    await canvas.findByText(fixedText);
    await chooseSelectOptionByName(subject(), '夜の航路');
    const chooser = canvas.getByText(m.rw_editions_change_revision(), { selector: 'summary' });
    await userEvent.click(chooser);
    await userEvent.click(canvas.getByText(m.edition_publication_source_link(), { selector: 'summary' }));
    const input = canvas.getByRole('textbox', { name: m.edition_publication_source_link() });
    const link = exactRevisionHref({ postId, revisionId: alternateRevisionId }, getLocale());
    await userEvent.type(input, link);
    await userEvent.click(chooser);
    await expect(canvas.getByText(m.edition_publication_pending_link())).toBeVisible();
    await expect(create()).toBeDisabled();
    await userEvent.click(chooser);
    await expect(input).toHaveValue(link);
    await userEvent.click(chooser);
    await userEvent.click(
      canvas.getByRole('button', { name: (name) => name.startsWith(m.edition_publication_load()) }),
    );
    await canvas.findByText(alternateText);
    await expect(create()).toBeDisabled();
    await chooseSelectOptionByName(subject(), '夜の航路');
    await userEvent.click(create());
    await expect(within(await draft()).getByText(alternateRevisionId)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.creator_edition_origin_return() }));
    await userEvent.click(await canvas.findByRole('link', { name: '夜の航路' }));
    await expect(within(await draft()).getByText(alternateRevisionId)).toBeVisible();
    await expect(canvas.queryByText(alternateText)).toBeNull();
    await expect(canvas.getByRole('checkbox')).not.toBeChecked();
  },
};

export const InventoryReturn: Story = {
  tags: ['interaction', '!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pages = async () => within(await canvas.findByRole('navigation', { name: m.creator_editions_pagination() }));
    const second = (await pages()).getByRole('link', { name: visitedPageName(2) });
    second.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await canvas.findByText(m.creator_editions_page_empty())).toBeVisible();
    const inventory = await canvas.findByRole('region', { name: m.creator_editions_heading() });
    await waitFor(() => expect(inventory).toHaveFocus());
    await userEvent.click((await pages()).getByRole('link', { name: visitedPageName(1) }));
    await expect(await canvas.findByRole('link', { name: publishedTitle })).toBeVisible();
  },
};

export const Sparse: Story = {
  tags: ['interaction'],
  args: { state: 'sparse' },
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole('region', { name: m.creator_editions_heading() });
    const canvas = within(region);
    await expect(await canvas.findByRole('status')).toHaveTextContent(m.creator_editions_sparse());
    await expect(canvas.getByRole('link', { name: visitedPageName('next') })).toHaveAttribute(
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
