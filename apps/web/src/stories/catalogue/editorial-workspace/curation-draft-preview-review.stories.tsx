import {
  planReads,
  platformRegistry,
  PROFILE_FORMAT,
  profileDigest,
  resolveView,
  type CompositionDocument,
  type PresentationProfile,
} from '@rezics/composition';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useState, type ComponentProps } from 'react';
import recorded from '../../../kernel/recorded/subject.json';
import type { SubjectPageData } from '../../../features/pages/subject';
import type { CurationAdmissionLease } from '../../../features/pages/curation-reader-admission';
import type { DraftPreviewInput, DraftPreviewRead, DraftPreviewResult } from '../../../features/pages/draft-preview';
import { DraftPreviewPanel } from '../../../features/pages/draft-preview-view';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { chooseSelectOptionByName } from '../../support/select-option';

const sampleDocument: CompositionDocument = {
  root: { props: {} },
  content: [
    { type: 'SubjectHeader', props: { id: 'header' } },
    { type: 'Heading', props: { id: 'heading', level: 2, text: { en: 'A captured reading view' } } },
  ],
};
const profile: PresentationProfile = {
  format: PROFILE_FORMAT,
  generic: { views: { overview: sampleDocument, details: sampleDocument } },
  bases: [],
  types: [],
  routes: [],
};
const lease = {
  reader: '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10',
  isCurrent: () => true,
  onRetire: () => () => {},
} as unknown as CurationAdmissionLease;

function pageFor(input: DraftPreviewInput): SubjectPageData {
  const digest = profileDigest(input.profile);
  const selectedView = 'view' in input.target ? (input.target.view ?? 'overview') : 'overview';
  const witness = 'route' in input.target ? { route: input.target.route } : {};
  const document = resolveView(input.profile, witness, selectedView)?.document ?? sampleDocument;
  const reads = Object.fromEntries(
    Object.keys(planReads(platformRegistry, document, { subject: recorded.subject.id }).reads).map((key) => [
      key,
      { status: 200, body: recorded },
    ]),
  );
  return {
    profile: digest,
    subject: 'route' in input.target ? null : recorded.subject.id,
    ...('account' in input.target ? { account: { handle: input.target.account } } : {}),
    template: 'route' in input.target ? { scope: 'route', key: input.target.route } : { scope: 'generic', key: null },
    document,
    reads,
    draft: { digest, target: input.target, advice: 'allowed' },
  } as unknown as SubjectPageData;
}

function success(input: DraftPreviewInput): DraftPreviewResult {
  return {
    ok: true,
    digest: profileDigest(input.profile),
    target: input.target,
    locale: input.locale,
    page: pageFor(input),
  };
}

function PanelFrame(args: ComponentProps<typeof DraftPreviewPanel>) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } }));
  return (
    <QueryClientProvider client={client}>
      <main className="mx-auto max-w-5xl p-4 sm:p-8">
        <DraftPreviewPanel {...args} locale={getLocale()} />
      </main>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Catalogue/Editorial Workspace/Draft Preview Review',
  id: 'curation-draft-preview-review',
  component: DraftPreviewPanel,
  parameters: {
    layout: 'fullscreen',
    viewport: {},
  },
  args: { profile, locale: 'en', lease },
  render: (args) => <PanelFrame {...args} />,
} satisfies Meta<typeof DraftPreviewPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const CapturedSubject: Story = {
  args: {
    read: async (input) => success(input),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.presentation_preview_exact() }));
    await userEvent.type(canvas.getByRole('textbox', { name: m.draft_preview_subject_id() }), recorded.subject.id);
    await userEvent.click(canvas.getByRole('button', { name: m.draft_preview_capture() }));
    await expect(await canvas.findByRole('heading', { name: 'A captured reading view' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.draft_preview_retry() })).toBeNull();
  },
};

export const ChangedAccountAndRouteCandidate: Story = {
  args: {
    read: async (input) => success(input),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.presentation_preview_target() }),
      m.draft_preview_account(),
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.draft_preview_account() }), 'public-reader');
    await userEvent.click(canvas.getByRole('button', { name: m.draft_preview_capture() }));
    await expect(await canvas.findByRole('heading', { name: 'A captured reading view' })).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.draft_preview_retry() })).toBeNull();
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.presentation_preview_target() }),
      m.presentation_preview_route(),
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.presentation_preview_route() }), '/');
    await expect(canvas.getByText(m.draft_preview_changed())).toBeVisible();
    const captured = within(canvas.getByRole('region', { name: m.draft_preview_captured_summary() }));
    await expect(captured.getByText('public-reader')).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.draft_preview_retry() })).toBeEnabled();
  },
};

const unavailableInputs: DraftPreviewInput[] = [];
const unavailableReader: DraftPreviewRead = async (input) => {
  unavailableInputs.push(structuredClone(input));
  return { ok: false, reason: 'unavailable' };
};

export const UnavailableRetryVersusRecapture: Story = {
  args: {
    read: unavailableReader,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    unavailableInputs.length = 0;
    const panel = canvas.getByRole('region', { name: m.draft_preview_title() });
    await userEvent.click(canvas.getByRole('button', { name: m.presentation_preview_exact() }));
    const subject = canvas.getByRole('textbox', { name: m.draft_preview_subject_id() });
    await userEvent.type(subject, recorded.subject.id);
    await userEvent.click(canvas.getByRole('button', { name: m.draft_preview_capture() }));
    await expect(await canvas.findByText(m.draft_preview_dependency_failure())).toBeVisible();
    await chooseSelectOptionByName(
      canvas.getByRole('combobox', { name: m.presentation_preview_target() }),
      m.draft_preview_account(),
    );
    await userEvent.type(canvas.getByRole('textbox', { name: m.draft_preview_account() }), 'current-reader');
    await userEvent.click(within(panel).getByRole('button', { name: m.draft_preview_retry() }));
    await waitFor(() => expect(unavailableInputs).toHaveLength(2));
    await expect(unavailableInputs[1]!.target).toEqual({ subject: recorded.subject.id, view: 'overview' });
    await userEvent.click(within(panel).getByRole('button', { name: m.draft_preview_recapture() }));
    await waitFor(() => expect(unavailableInputs).toHaveLength(3));
    await expect(unavailableInputs[2]!.target).toEqual({ account: 'current-reader', view: 'overview' });
    await expect(within(panel).getByRole('button', { name: m.draft_preview_retry() })).toBeVisible();
    await expect(within(panel).getByRole('button', { name: m.draft_preview_recapture() })).toBeVisible();
  },
};
