import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { PublicProfilePage } from '../../../accounts/public-profile/page';
import { storyAccountProfileBinding } from './public-profile-binding';
import { profilePage } from './fixtures';
import { preparedProfileContributions } from '../../../kernel/fake/profile-contribution-reading';
import { isRecord } from '../../../features/pages/shared';
import { subjectPageMessages } from '../../../features/pages/route-support';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import { PatternStory } from '../../page';
import { Button } from '@rezics/ui/shadcn/button';

function Reading({
  state = 'context',
  replaceVisit = false,
}: {
  replaceVisit?: boolean;
  state?: 'context' | 'unavailable' | 'concealed' | 'invalid-cursor' | 'long';
}) {
  const [generation, replace] = useState(0);
  const page = profilePage();
  const prepared = preparedProfileContributions();
  prepared.reply.authorId = page.account!.id;
  prepared.review.authorId = page.account!.id;
  if (state === 'long') {
    prepared.review.title = '閱讀の記憶 · Les voix du monde · 긴 이름 '.repeat(12);
    prepared.reply.thread.title = prepared.review.title;
  }
  for (const result of Object.values(page.reads)) {
    if (!isRecord(result.body)) continue;
    if (Array.isArray(result.body.collections)) {
      const titles = ['Rainy day reading', 'Book club favourites'];
      result.body.collections.forEach((collection, index) => {
        if (isRecord(collection) && titles[index]) collection.title = titles[index];
      });
    }
    if (Array.isArray(result.body.posts)) result.body.posts = [prepared.reply];
    if (Array.isArray(result.body.threads)) result.body.threads = [prepared.review];
    if (state === 'unavailable') {
      for (const field of ['posts', 'threads']) {
        const rows = result.body[field];
        if (Array.isArray(rows))
          for (const row of rows)
            if (isRecord(row)) {
              delete row.reviewContext;
              delete row.parentContext;
            }
      }
    }
    if (state === 'concealed' && Array.isArray(result.body.accounts))
      for (const account of result.body.accounts)
        if (isRecord(account)) account.publicViews = { posts: false, reviews: false };
    if (state === 'invalid-cursor' && (Array.isArray(result.body.posts) || Array.isArray(result.body.threads))) {
      result.status = 400;
      result.body = { code: 'invalid_cursor' };
    }
  }
  return (
    <PatternStory visitor="Signed Out" path={`/@${page.account!.handle}`}>
      <main className="mx-auto max-w-5xl p-4 sm:p-8">
        {replaceVisit ? (
          <Button type="button" variant="outline" size="sm" onClick={() => replace(generation + 1)}>
            Replace profile visit
          </Button>
        ) : null}
        <PublicProfilePage
          key={generation}
          profile={storyAccountProfileBinding}
          page={page}
          locale={getLocale()}
          messages={subjectPageMessages()}
          base={`/${getLocale()}/@${page.account!.handle}`}
          publicRealms={false}
          renderJsonLd={false}
        />
      </main>
    </PatternStory>
  );
}

const meta = {
  title: 'Account/Profile/Contribution Context',
  id: 'pages-account-contribution-context',
  component: Reading,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Reading>;
export default meta;
type Story = StoryObj<typeof meta>;

const journey: Story['play'] = async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  await expect(canvasElement.querySelector('[data-profile-contribution-kind="review"]')).not.toBeNull();
  await expect(canvasElement.querySelector('[data-profile-contribution-kind="reply"]')).not.toBeNull();
  await expect(canvas.queryByText('The last night is a dream.')).toBeNull();
  await expect(canvas.queryByText('The lamp is still burning when the narrator returns.')).toBeNull();
  const rating = canvasElement.querySelector<HTMLDetailsElement>('[data-feed-review-citation]')!;
  const evidence = within(rating).getByText(m.profile_contribution_historical_citation());
  await expect(within(rating).getByText('80/100')).toBeVisible();
  await expect(evidence).not.toBeVisible();
  await userEvent.click(rating.querySelector('summary')!);
  await expect(evidence).toBeVisible();
  const parent = canvasElement.querySelector<HTMLElement>('[data-feed-parent-context="available"]')!;
  const { reply } = preparedProfileContributions();
  const parentPost = reply.parentContext.parent;
  await expect(within(parent).getByRole('link', { name: m.exact_revision_heading() })).toHaveAttribute(
    'href',
    exactRevisionHref({ postId: parentPost.id, revisionId: parentPost.revisionId }, getLocale()),
  );
  const reveal = within(parent).getByRole('button');
  reveal.focus();
  await expect(reveal).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(within(parent).getByText('The lamp is still burning when the narrator returns.')).toBeVisible();
  await userEvent.click(canvas.getByRole('button', { name: 'Replace profile visit' }));
  await expect(canvas.queryByText('The lamp is still burning when the narrator returns.')).toBeNull();
  const primary = canvasElement.querySelector<HTMLAnchorElement>(
    '[data-slot="account-posts-items"] a[data-slot="list-row-link"]',
  )!;
  await expect(primary).toHaveAttribute(
    'href',
    expect.stringContaining(`?post=${preparedProfileContributions().reply.id}#post-`),
  );
  primary.focus();
  await userEvent.tab();
  await expect(primary).not.toHaveFocus();
  const row = primary.closest('li')!;
  const thread = row.querySelector<HTMLAnchorElement>('[data-profile-conversation] a')!;
  thread.focus();
  await userEvent.tab();
  const version = within(row).getByRole('link', { name: m.rwprofilereply_revision() });
  await expect(version).toHaveFocus();
  await expect(version).toHaveAttribute(
    'href',
    exactRevisionHref({ postId: reply.id, revisionId: reply.revisionId }, getLocale()),
  );
  await expect(canvasElement.querySelector('a a, a button, button a')).toBeNull();
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
};

export const ContributionContext: Story = {};

export const ReplaceVisit: Story = { tags: ['interaction'], args: { replaceVisit: true }, play: journey };

export const LongKeyboard: Story = {
  tags: ['interaction'],
  args: { state: 'long', replaceVisit: true },
  play: journey,
};
export const UnavailableContext: Story = {
  args: { state: 'unavailable' },
  play: async ({ canvasElement }) => {
    const posts = canvasElement.querySelector<HTMLElement>('[data-slot="account-posts-items"]')!;
    await expect(within(posts).getByText(m.rwprofilereply_parent())).toBeVisible();
    await expect(within(posts).queryByText(m.profile_contribution_context_unavailable())).toBeNull();
    await expect(posts.querySelector('a[href*="prepared-parent"]')).toBeNull();
    const { reply } = preparedProfileContributions();
    await expect(posts.querySelector('[data-slot="list-row-link"]')).toHaveAttribute(
      'href',
      expect.stringContaining(`?post=${reply.id}#post-${reply.id}`),
    );
  },
};
export const HiddenCategories: Story = { args: { state: 'concealed' } };
export const InvalidCursor: Story = { args: { state: 'invalid-cursor' } };
