import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests, setStoryRequestContext } from '../../../../.storybook/react-start';
import { m } from '../../../paraglide/messages.js';
import { sessionQueryKey, signedOutSession } from '../../../session/browser-state';
import { PageStory, type PageStoryContext } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';
import { initial } from './presentation-profile';

const meta = {
  title: 'Catalogue/Presentation/Opening the editor',
  id: 'pages-presentation-opening',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
type Opening = 'missing' | 'interrupted' | 'refused' | 'active';

const headers = { 'cache-control': 'private, no-store' };
function openingProblem(code: 'not_found' | 'dependency_unavailable') {
  const problem = PROBLEMS[code];
  return Response.json(
    {
      ...problem,
      code,
      type: PROBLEM_TYPE_BASE + code,
      effect_status: 'not_applicable',
      request_id: 'presentation-opening',
    },
    { status: problem.status, headers: { ...headers, 'content-type': 'application/problem+json' } },
  );
}

let visit: PageStoryContext | undefined;
let finishWait: () => void;
function prepareOpening(outcome: Opening) {
  const release = prepareStoryServerRequests();
  const previous = globalThis.fetch;
  const pending = Promise.withResolvers<void>();
  finishWait = pending.resolve;
  let loader = true;
  const read = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (method !== 'GET' || url.origin !== storyKernelOrigin || url.pathname !== '/v1/presentation/curation')
      return previous(input, init);
    if (outcome === 'missing') return Response.json({ state: 'missing' }, { headers });
    // The private read conceals a refusal with 404. Only an eligible reader can receive state=missing.
    if (outcome === 'refused') return openingProblem('not_found');
    if (outcome === 'interrupted') {
      // A failed loader has no reader lease. Hold the mounted editor's same-reader check until play releases it.
      if (loader) loader = false;
      else {
        await pending.promise;
        outcome = 'active';
      }
      return openingProblem('dependency_unavailable');
    }
    const { digest, profile, head, advice } = initial;
    const { viewer, publish, activate } = advice;
    return Response.json({ state: 'active', viewer, digest, head, profile, advice: { publish, activate } }, { headers });
  }) as typeof fetch;
  globalThis.fetch = read;
  return () => {
    pending.resolve();
    if (globalThis.fetch === read) globalThis.fetch = previous;
    release();
  };
}

function opening(outcome: Opening) {
  const prepare = () => prepareOpening(outcome);
  return () => (
    <PageStory
      visitor="Signed In"
      path="/curate/presentation"
      accountId={initial.reader}
      credentialMode="session"
      prepareFixture={prepare}
      onReady={(context) => {
        visit = context;
        return () => {
          if (visit === context) visit = undefined;
        };
      }}
    />
  );
}

async function sameReader() {
  await expect(visit?.queryClient.getQueryData(sessionQueryKey)).toMatchObject({
    state: 'signed-in',
    subject: initial.reader,
  });
}

export const MissingProfile: Story = {
  name: 'No active presentation profile',
  render: opening('missing'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(m.curation_no_active_profile())).toBeVisible();
    await sameReader();
    await expect(canvas.queryByRole('button', { name: m.curation_reload() })).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.curation_scope() })).toBeNull();
  },
};

export const ReadRefused: Story = {
  name: 'Member without permission to read the profile',
  render: opening('refused'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole('heading', { name: m.curation_access_heading() })).toBeVisible();
    await expect(canvas.getByText(m.curation_access_message())).toBeVisible();
    await sameReader();
    await expect(canvas.queryByRole('button', { name: m.curation_reload() })).toBeNull();
    await expect(canvas.queryByRole('combobox', { name: m.curation_scope() })).toBeNull();
  },
};

export const TemporaryFailure: Story = {
  name: 'Opening interrupted · reload the profile',
  render: opening('interrupted'),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(m.curation_loading())).toBeVisible();
    await sameReader();
    finishWait();
    await expect(await canvas.findByText(m.curation_opening_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.curation_reload() })).toBeEnabled();
    await expect(canvas.queryByRole('combobox', { name: m.curation_scope() })).toBeNull();
  },
};

export const RetryOpening: Story = {
  tags: ['!dev', 'interaction'],
  render: TemporaryFailure.render!,
  play: async (context) => {
    await TemporaryFailure.play!(context);
    const { canvas } = context;
    await userEvent.click(canvas.getByRole('button', { name: m.curation_reload() }));
    await expect(await canvas.findByRole('combobox', { name: m.curation_scope() })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: m.curation_heading(), level: 1 })).toBeVisible();
    await expect(canvas.getByText(m.curation_basis({ head: initial.head }))).toBeVisible();
    await sameReader();
  },
};

export const SessionEnded: Story = {
  name: 'The private draft leaves the screen when the session ends',
  render: opening('active'),
  play: async ({ canvas }) => {
    const scope = await canvas.findByRole('combobox', { name: m.curation_scope() });
    await sameReader();
    await chooseSelectOptionByName(scope, m.curation_route());
    await userEvent.type(canvas.getByRole('textbox', { name: m.curation_key() }), '/books');
    await userEvent.click(canvas.getByRole('button', { name: m.curation_add() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.curation_close() }));
    await expect(await canvas.findByText(m.curation_unsaved())).toBeVisible();
    const { router, queryClient } = visit!;
    setStoryRequestContext({ visitor: 'Signed Out', url: router.state.location.publicHref });
    queryClient.setQueryData(sessionQueryKey, signedOutSession);
    await expect(await canvas.findByText(m.curation_signed_out())).toBeVisible();
    await expect(scope).not.toBeInTheDocument();
    await expect(canvas.queryByText(m.curation_unsaved())).toBeNull();
    await expect(canvas.queryByRole('heading', { name: m.curation_heading() })).toBeNull();
  },
};
