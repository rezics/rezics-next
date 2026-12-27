import type { Meta, StoryObj } from '@storybook/react-vite';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { useMemo } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { traversalRealm, traversalSubjects } from '../../../kernel/fake/edition-work';
import { m } from '../../../paraglide/messages.js';
import { deLocalizeUrl, getLocale, localizeUrl } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { SubjectViewError } from '../../../subject/view-error';
import { expectSubjectPointerTarget } from '../subject-pointer-target';

const entry = subjectViewHref(
  traversalSubjects.work,
  'en',
  'editions',
  `?node=editions&cursor=refused%2Bcursor&realm=${traversalRealm}#selection`,
).replace(/^\/en/, '');

function RecoveryExample({
  errorMessage,
  onReset,
  onRead,
}: {
  errorMessage: string;
  onReset: () => void;
  onRead: (location: { pathname: string; searchStr: string; hash: string }) => void;
}) {
  const locale = getLocale();
  const router = useMemo(() => {
    const root = createRootRoute();
    const view = createRoute({
      getParentRoute: () => root,
      path: '/subjects/$id/$slug/$view',
      loader: ({ location }) => {
        onRead(location);
        throw new Error(errorMessage);
      },
      errorComponent: (props) => (
        <SubjectViewError
          {...props}
          reset={() => {
            onReset();
            props.reset();
          }}
        />
      ),
    });
    const url = localizeUrl(new URL(entry, 'https://rezics.test'), { locale });
    return createRouter({
      routeTree: root.addChildren([view]),
      history: createMemoryHistory({ initialEntries: [`${url.pathname}${url.search}${url.hash}`] }),
      rewrite: { input: ({ url }) => deLocalizeUrl(url).href, output: ({ url }) => localizeUrl(url).href },
    });
  }, [errorMessage, locale, onRead, onReset]);
  return <RouterProvider router={router} />;
}

const meta = {
  title: 'Subjects/Subject Page/View Error',
  id: 'patterns-subjects-view-error',
  component: RecoveryExample,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Try again keeps the rejected Editions cursor. Start again removes it and keeps the Realm, list and fragment. The isolated router always fails, so a retry must leave recovery available.',
      },
    },
  },
  args: { errorMessage: 'unavailable', onReset: fn(), onRead: fn() },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', {
      level: 1,
      name: m.subject_view_unavailable(),
    });
    const retry = canvas.getByRole('button', { name: m.subject_view_retry() });
    const restart = canvas.getByRole('link', { name: m.subject_view_restart() });
    const destination = localizeUrl(new URL(entry, 'https://rezics.test'));
    destination.searchParams.delete('cursor');
    await expect(restart).toHaveAttribute('href', `${destination.pathname}${destination.search}${destination.hash}`);
    for (const target of [retry, restart]) await expectSubjectPointerTarget(target);
    const retryBox = retry.getBoundingClientRect();
    const restartBox = restart.getBoundingClientRect();
    await expect(restartBox.left >= retryBox.right + 20 || restartBox.top >= retryBox.bottom + 20).toBe(true);
    for (let step = 0; step < 10 && document.activeElement !== retry; step += 1) await userEvent.tab();
    await expect(retry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(args.onRead).toHaveBeenCalledTimes(2));
    await expect(args.onRead).toHaveBeenLastCalledWith(
      expect.objectContaining({ searchStr: new URL(entry, 'https://rezics.test').search }),
    );
    await expect(args.onReset).not.toHaveBeenCalled();
    const restartAfterReset = await canvas.findByRole('link', { name: m.subject_view_restart() });
    for (let step = 0; step < 10 && document.activeElement !== restartAfterReset; step += 1) await userEvent.tab();
    await expect(restartAfterReset).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const internal = deLocalizeUrl(destination);
    await waitFor(() =>
      expect(args.onRead).toHaveBeenLastCalledWith(
        expect.objectContaining({
          href: `${internal.pathname}${internal.search}${internal.hash}`,
          searchStr: internal.search,
          hash: internal.hash.slice(1),
        }),
      ),
    );
  },
} satisfies Meta<typeof RecoveryExample>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Unavailable: Story = {};
export const DependencyUnavailable: Story = { args: { errorMessage: 'dependency_unavailable' } };
