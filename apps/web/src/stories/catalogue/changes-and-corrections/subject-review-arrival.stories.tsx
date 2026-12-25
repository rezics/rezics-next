import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor, within } from 'storybook/test';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { book, bookSubjectMap } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function destination(scoped: boolean) {
  const base = subjectHref(book, getLocale()).href;
  const field = 'schema:datePublished';
  const via = `${base}/sources#subject-sources-heading`;
  const sourceStatement = bookSubjectMap.get(book.id)!.statements[field]![0]!.id;
  const query = new URLSearchParams({ candidateField: field, via, sourceStatement });
  return { via, href: `${base}/details${scoped ? `?${query}` : ''}#candidate-review` };
}

function ReviewArrival({ scoped = false, signedOut = false }: { scoped?: boolean; signedOut?: boolean }) {
  return (
    <PageStory
      visitor={signedOut ? 'Signed Out' : 'Signed In'}
      path={destination(scoped).href}
      prepareFixture={prepareBookShowcase}
    />
  );
}

const meta = {
  title: 'Catalogue/Changes and Corrections/Proposal review on Details',
  component: ReviewArrival,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof ReviewArrival>;
export default meta;
type Story = StoryObj<typeof meta>;

async function focusedEntry(canvasElement: HTMLElement) {
  const region = await within(canvasElement).findByRole('region', { name: m.candidate_title() });
  const entry = within(region).getByRole('button', { name: m.candidate_entry() });
  await waitFor(() => expect(entry).toHaveFocus());
  await expect(entry).toBeVisible();
  await expect(entry).toBeEnabled();
  await expect(region.querySelector('#candidate-field')).toBeNull();
  const box = entry.getBoundingClientRect();
  await expect(box.top).toBeGreaterThanOrEqual(0);
  await expect(box.bottom).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientHeight);
  return within(region);
}

export const Direct: Story = {
  play: async ({ canvasElement }) => {
    await focusedEntry(canvasElement);
  },
};

export const FromSources: Story = {
  args: { scoped: true },
  play: async ({ canvasElement }) => {
    const region = await focusedEntry(canvasElement);
    await expect(region.getByRole('link', { name: m.subject_sources() })).toHaveAttribute(
      'href',
      destination(true).via,
    );
    await expect(within(canvasElement).getByRole('link', { name: m.correction_title() })).toHaveAttribute(
      'href',
      expect.stringContaining('returnTo=sources'),
    );
  },
};

export const SignInFromSources: Story = {
  args: { scoped: true, signedOut: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = await canvas.findByRole('region', { name: m.candidate_title() });
    const signIn = within(region).getByRole('link', { name: m.candidate_entry() });
    await waitFor(() => expect(signIn).toHaveFocus());
    const address = new URL(signIn.getAttribute('href')!, 'https://rezics.invalid');
    await expect(address.pathname).toBe('/auth/sign-in');
    await expect(address.searchParams.get('return_to')).toBe(destination(true).href);
    await expect(within(region).getByRole('link', { name: m.subject_sources() })).toHaveAttribute(
      'href',
      destination(true).via,
    );
    await expect(canvas.getByRole('link', { name: m.correction_title() })).toHaveAttribute(
      'href',
      expect.stringContaining('returnTo=sources'),
    );
    await expect(region.querySelector('#candidate-field')).toBeNull();
  },
};
