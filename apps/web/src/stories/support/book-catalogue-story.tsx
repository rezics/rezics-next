import { expect, userEvent, waitFor, within } from 'storybook/test';
import type { CatalogueStressSeries } from '../../kernel/fixtures/book-catalogue-stress';
import accounts from '../../kernel/recorded/accounts.json';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { subjectViewHref } from '../../subject/subject-href';
import { PageStory } from '../page';
import { atView } from './book-showcase-story';

export function CatalogueStory({
  series,
  view = 'contents',
}: {
  series: CatalogueStressSeries;
  view?: 'overview' | 'contents';
}) {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      previewNewTabs
      path={subjectViewHref(series, getLocale(), view)}
      ratingsFixture="subject-ratings-empty"
    />
  );
}

export async function catalogueStoryReady(
  context: { canvasElement: HTMLElement },
  series: CatalogueStressSeries,
  view: 'overview' | 'contents',
) {
  await atView(context, view);
  await expect(
    await within(context.canvasElement).findByRole('heading', { level: 1, name: series.label }),
  ).toBeVisible();
}

type Canvas = ReturnType<typeof within>;

export async function expand(canvas: Canvas, name: string) {
  const button = await canvas.findByRole('button', { name });
  const canExpand = button.hasAttribute('aria-expanded');
  await userEvent.click(button);
  if (canExpand) {
    await waitFor(() => expect(canvas.getByRole('button', { name })).toHaveAttribute('aria-expanded', 'true'));
  }
}

export async function openFormat(canvas: Canvas, name: string) {
  const tab = await canvas.findByRole('tab', { name });
  await userEvent.click(tab);
  await expect(tab).toHaveAttribute('aria-selected', 'true');
}

export function exactTarget(link: HTMLElement) {
  const href = link.getAttribute('href');
  if (!href) throw new Error('Expected a chapter destination');
  const { searchParams } = new URL(href, window.location.origin);
  const occurrence = searchParams.get('occurrence');
  const post = searchParams.get('bodyPost');
  const revision = searchParams.get('bodyRevision');
  const digest = searchParams.get('bodySha256');
  if (!occurrence || !post || searchParams.has('bodyDocument') || !revision || !digest)
    throw new Error('Expected an exact Post chapter destination');
  return { occurrence, post, revision, digest };
}

export async function openPublishedChapters(canvas: Canvas, label: string) {
  const volume = await canvas.findByRole('link', { name: label });
  const row = volume.closest('li')!;
  await userEvent.click(await within(row).findByText(m.book_contents_volume_chapters(), { selector: 'summary' }));
  return within(row);
}
