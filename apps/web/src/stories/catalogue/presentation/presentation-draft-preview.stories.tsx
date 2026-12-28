import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  PROFILE_FORMAT,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  type CompositionDocument,
  type PresentationProfile,
} from '@rezics/composition';
import { CurationView } from '../../../features/pages/curate-view';
import { PresentationPreviewContext } from '../../../features/pages/presentation-preview-view';
import type { PresentationPreviewRead } from '../../../features/pages/presentation-preview';
import type { DraftPreviewInput, DraftPreviewResult } from '../../../features/pages/draft-preview';
import type { CurationEditorTransport } from '../../../features/pages/curate-view-editor';
import recorded from '../../../kernel/recorded/subject.json';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { presentationViewNames } from '../../../features/pages/curate-view-editor';
import { chooseSelectOptionByName } from '../../support/select-option';
import { Button } from '@rezics/ui/shadcn/button';

// Contract-shaped native aggregates reuse a recorded anonymous subject; these examples do not attest native execution.
const reader = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';
const document = (text: string): CompositionDocument => ({
  root: { props: {} },
  content: [
    { type: 'SubjectHeader', props: { id: 'header' } },
    { type: 'Summary', props: { id: 'facts' } },
    { type: 'Heading', props: { id: 'heading', level: 2, text: { en: text } } },
  ],
});
const profile: PresentationProfile = {
  format: PROFILE_FORMAT,
  generic: {
    views: {
      overview: document('Captured overview'),
      details: document('Captured companion'),
    },
  },
  bases: [],
  types: [],
  routes: [],
};
type State = 'success' | 'pending' | 'denied' | 'unavailable' | 'source-failure' | 'redirect';
function answer(input: DraftPreviewInput, state: State): DraftPreviewResult {
  if (state === 'denied' || state === 'unavailable') return { ok: false, reason: state };
  if (state === 'redirect') return { ok: false, reason: 'redirect', handle: 'current-account' };
  const selected = resolveView(
    input.profile,
    'route' in input.target ? { route: input.target.route } : {},
    'view' in input.target ? (input.target.view ?? 'overview') : 'overview',
  )!;
  return {
    ok: true,
    target: input.target,
    locale: input.locale,
    digest: profileDigest(input.profile),
    page: {
      subject: recorded.subject.id,
      profile: profileDigest(input.profile),
      template: { scope: selected.scope, key: selected.key },
      document: selected.document,
      reads: Object.fromEntries(
        Object.keys(planReads(platformRegistry, selected.document, { subject: recorded.subject.id }).reads).map(
          (key) => [key, state === 'source-failure' ? { status: 503, body: {} } : { status: 200, body: recorded }],
        ),
      ),
    },
  };
}
// Another curator has activated a different overview since the editor loaded version 7.
const published: PresentationProfile = { ...profile, generic: { views: { overview: document('Published overview') } } };
const inspect: PresentationPreviewRead = async ({ target, locale }) => {
  if (!('subject' in target) || target.subject !== recorded.subject.id || target.realm)
    return { ok: false, reason: 'missing' };
  const result = answer({ expectedReader: reader, profile: published, target, locale }, 'success');
  if (!result.ok) return { ok: false, reason: 'unavailable' };
  return { ok: true, head: 8, target, locale, page: result.page };
};
function Connected({
  state = 'success',
  admissionReplacement = false,
}: {
  state?: State;
  admissionReplacement?: boolean;
}) {
  const locale = getLocale();
  const [signedOut, setSignedOut] = useState(false);
  const client = useMemo(() => {
    const client = new QueryClient();
    client.setQueryData(['session'], { state: 'signed-in', subject: reader, csrfToken: 'story-curator' });
    return client;
  }, []);
  const initial = {
    ok: true as const,
    reader,
    profile,
    digest: profileDigest(profile),
    head: 7,
    advice: { viewer: 'account' as const, publish: 'allowed' as const, activate: 'allowed' as const },
  };
  const transport = useMemo<CurationEditorTransport>(
    () => ({
      read: async () => initial,
      readOpening: async () => initial,
      publish: async () => ({ ok: false, reason: 'forbidden' }),
      previewDraft: (input) => (state === 'pending' ? new Promise(() => {}) : Promise.resolve(answer(input, state))),
    }),
    [state],
  );
  return (
    <PatternStory visitor="Signed In" path="/curate/presentation">
      <QueryClientProvider client={client}>
        <PresentationPreviewContext.Provider value={{ read: inspect }}>
          <AppShell>
            {admissionReplacement && (
              <Button
                type="button"
                className="mb-4"
                variant="outline"
                size="sm"
                onClick={() => {
                  const next = !signedOut;
                  client.setQueryData(
                    ['session'],
                    next
                      ? { state: 'signed-out', csrfToken: null }
                      : { state: 'signed-in', subject: reader, csrfToken: 'story-curator' },
                  );
                  setSignedOut(next);
                }}
              >
                {signedOut ? 'Return to curator' : 'Retire curator admission'}
              </Button>
            )}
            <CurationView initial={initial} transport={transport} />
          </AppShell>
        </PresentationPreviewContext.Provider>
      </QueryClientProvider>
    </PatternStory>
  );
}
const meta = {
  title: 'Catalogue/Presentation/Presentation Draft Preview',
  id: 'patterns-curation-presentation-draft-preview',
  globals: { locale: 'en' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'Preview the whole draft as an anonymous reader, then return to the editor without publishing.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
async function capture(canvasElement: HTMLElement) {
  const panel = await within(canvasElement).findByRole('region', { name: m.draft_preview_title() });
  const controls = within(panel);
  await userEvent.click(controls.getByRole('button', { name: m.presentation_preview_exact() }));
  const subject = controls.getByRole('textbox', { name: m.draft_preview_subject_id() });
  await expect(subject).toHaveAccessibleDescription(m.draft_preview_subject_help());
  await userEvent.type(subject, recorded.subject.id);
  const view = controls.getByRole('combobox', { name: m.draft_preview_view() });
  const details = presentationViewNames(getLocale()).details;
  await chooseSelectOptionByName(view, details);
  await expect(view).toHaveAttribute('aria-expanded', 'false');
  await expect(view).toHaveTextContent(details);
  const submit = controls.getByRole('button', { name: m.draft_preview_capture() });
  await expect(submit).toBeEnabled();
  submit.focus();
  await expect(submit).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  return controls;
}
export const CapturedCompanion: Story = {
  tags: ['interaction'],
  render: () => <Connected />,
  play: async ({ canvasElement }) => {
    const controls = await capture(canvasElement);
    await expect(await controls.findByText('Captured companion')).toBeVisible();
    await expect(controls.getByText(m.draft_preview_success())).toBeVisible();
    await expect(controls.getByText(m.draft_preview_not_publication())).toBeVisible();
    await expect(controls.queryByText('Captured overview')).not.toBeInTheDocument();
    await expect(within(canvasElement).getByRole('heading', { name: m.presentation_preview_title() })).toBeVisible();
  },
};
export const PreviewAndReturn: Story = {
  tags: ['interaction'],
  render: () => <Connected />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const templates = await canvas.findByRole('region', { name: m.curation_templates() });
    const preview = canvas.getByRole('region', { name: m.draft_preview_title() });
    expect(templates.compareDocumentPosition(preview) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const jump = canvas.queryByRole('button', { name: m.draft_preview_title() });
    if (jump) {
      await userEvent.click(jump);
      await expect(preview.parentElement).toHaveFocus();
    }
    const controls = await capture(canvasElement);
    const active = within(canvas.getByRole('region', { name: m.presentation_preview_title() }));
    await userEvent.click(active.getByRole('button', { name: m.presentation_preview_exact() }));
    await userEvent.type(active.getByRole('textbox', { name: m.draft_preview_subject_id() }), recorded.subject.id);
    const inspect = active.getByRole('button', { name: m.presentation_preview_inspect() });
    await userEvent.click(inspect);
    await expect(await active.findByText('Published overview')).toBeVisible();
    const close = active.getByRole('button', { name: m.presentation_preview_close() });
    close.focus();
    await userEvent.keyboard('{Enter}');
    await expect(inspect).toHaveFocus();
    await userEvent.click(controls.getByRole('button', { name: m.draft_preview_return_editor() }));
    await expect(templates).toHaveFocus();
    await expect(canvas.getByRole('button', { name: m.curation_publish() })).toBeDisabled();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  },
};
export const SourceFailureWithSibling: Story = {
  ...CapturedCompanion,
  render: () => <Connected state="source-failure" />,
};
export const PendingEdits: Story = {
  render: () => <Connected state="pending" />,
  play: async ({ canvasElement }) => {
    const controls = await capture(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: m.curation_key() }), 'schema:Book');
    await userEvent.click(canvas.getByRole('button', { name: m.curation_add() }));
    await expect(controls.getByText(m.draft_preview_changed())).toBeVisible();
    await expect(await controls.findByText(m.draft_preview_interrupted())).toBeVisible();
    await userEvent.click(controls.getByRole('button', { name: m.draft_preview_retry() }));
    await userEvent.click(controls.getByRole('button', { name: m.draft_preview_interrupt() }));
    await expect(controls.getByText(m.draft_preview_stop_request())).toBeVisible();
  },
};
export const AdmissionReplacementPreservesDraft: Story = {
  render: () => <Connected state="pending" admissionReplacement />,
  play: async ({ canvasElement }) => {
    await capture(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole('textbox', { name: m.curation_key() }), 'schema:Book');
    await userEvent.click(canvas.getByRole('button', { name: m.curation_add() }));
    await userEvent.click(canvas.getByRole('button', { name: 'Retire curator admission' }));
    await userEvent.click(canvas.getByRole('button', { name: 'Return to curator' }));
    const templates = await canvas.findByRole('region', { name: m.curation_templates() });
    await expect(templates).toHaveTextContent('schema:Book');
    const restored = within(await canvas.findByRole('region', { name: m.draft_preview_title() }));
    await expect(restored.queryByRole('region', { name: m.draft_preview_captured_summary() })).toBeNull();
  },
};
export const Denied: Story = {
  render: () => <Connected state="denied" />,
  play: async ({ canvasElement }) => {
    const controls = await capture(canvasElement);
    await expect(await controls.findByRole('alert')).toHaveTextContent(m.draft_preview_native_refusal());
  },
};
export const Unavailable: Story = {
  render: () => <Connected state="unavailable" />,
  play: async ({ canvasElement }) => {
    const controls = await capture(canvasElement);
    await expect(await controls.findByRole('alert')).toHaveTextContent(m.draft_preview_dependency_failure());
    await expect(controls.getByRole('button', { name: m.draft_preview_retry() })).toBeEnabled();
  },
};
export const IdentityCorrection: Story = {
  render: () => <Connected state="redirect" />,
  play: async ({ canvasElement }) => {
    const controls = await capture(canvasElement);
    const correction = await controls.findByRole('button', {
      name: m.draft_preview_correct({ handle: 'current-account' }),
    });
    await userEvent.click(controls.getByRole('button', { name: m.classification_search() }));
    const choose = controls.getByRole('button', { name: m.realm_picker_choose() });
    const recapture = controls.getByRole('button', { name: m.draft_preview_recapture() });
    await userEvent.click(choose);
    await expect(recapture).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(choose).toHaveFocus());
    await userEvent.click(correction);
    const account = controls.getByRole('textbox', { name: m.draft_preview_account() });
    await expect(account).toHaveValue('current-account');
    await expect(account).toHaveAccessibleDescription(m.draft_preview_account_help());
    await expect(recapture).toBeEnabled();
    await expect(recapture).toHaveFocus();
  },
};
