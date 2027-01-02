import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { createKernelClient } from '@rezics/client';
import { PROFILE_FORMAT, profileDigest, type PresentationProfile } from '@rezics/composition';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { PresentationViewEditor, type CurationEditorTransport } from '../../../features/pages/curate-view-editor';
import {
  activatePublishedProfile,
  overviewOf,
  publishProfile,
  publishProfileOnly,
  withTemplate,
} from '../../../features/pages/curate';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { PatternStory } from '../../page';
import { chooseSelectOptionByName } from '../../support/select-option';

type Scenario = 'unknown-publish' | 'partial-activation' | 'current-head-conflict' | 'revoked-replay';
const initialProfile: PresentationProfile = {
  format: PROFILE_FORMAT,
  generic: { root: { props: {} }, content: [] },
  bases: [],
  types: [],
  routes: [],
};
const editedProfile = withTemplate(
  initialProfile,
  { scope: 'route', key: '/books' },
  overviewOf(initialProfile, { scope: 'generic', key: null })!,
);
const reader = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e10';

function opening(profile: PresentationProfile, head: number) {
  return {
    ok: true,
    reader,
    profile,
    head,
    digest: profileDigest(profile),
    advice: { viewer: 'account', publish: 'allowed', activate: 'allowed' },
  } as const;
}

function PublicationStory({ scenario }: { scenario: Scenario }) {
  const transport = useMemo((): CurationEditorTransport => {
    let request = 0;
    let digest = profileDigest(initialProfile);
    let active = opening(initialProfile, 7);
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const wire = input instanceof Request ? input : new Request(String(input), init);
      const body = (await wire.json()) as { profile?: PresentationProfile; expected_head?: number };
      const call = ++request;
      const publish = body.profile !== undefined;
      if (publish) digest = profileDigest(body.profile!);
      if (
        (scenario === 'unknown-publish' && call === 1) ||
        ((scenario === 'partial-activation' || scenario === 'revoked-replay') && call === 2)
      )
        throw new TypeError('Lost publication response');
      const status =
        scenario === 'revoked-replay' && call > 2
          ? 403
          : scenario === 'current-head-conflict' && call === 2
            ? 409
            : publish
              ? 201
              : 200;
      const result =
        status === 403
          ? { code: 'forbidden' }
          : status === 409
            ? { code: 'stale_editorial_head' }
            : publish
              ? { digest }
              : { digest, head: body.expected_head! + 1 };
      if (status === 409) active = opening(initialProfile, 9);
      if (status === 200 && !publish) active = opening(editedProfile, body.expected_head! + 1);
      return new Response(JSON.stringify(result), { status, headers: { 'content-type': 'application/json' } });
    }) as typeof globalThis.fetch;
    const client = createKernelClient('https://kernel.invalid', { fetch });
    const authorization = 'Bearer story-session';
    const read = async () => {
      const current = active;
      if (scenario === 'revoked-replay' && request > 2)
        return { ...current, advice: { ...current.advice, activate: 'denied' as const } };
      return current;
    };
    return {
      publish: (input) => publishProfile(client, { ...input, authorization }),
      publishOnly: (input) => publishProfileOnly(client, { ...input, authorization }),
      activate: (input) => activatePublishedProfile(client, { ...input, authorization }),
      read,
      readOpening: read,
    };
  }, [scenario]);
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <PresentationViewEditor
        initial={opening(initialProfile, 7)}
        observedSession={{ state: 'signed-in', subject: reader }}
        locale={getLocale()}
        transport={transport}
      />
    </div>
  );
}

const meta = {
  title: 'Catalogue/Presentation/Curation Publication',
  id: 'patterns-presentation-curation-publication',
  component: PublicationStory,
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/curate/presentation">
        <Story />
      </PatternStory>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Review conflicting edits, recover an uncertain publication, or retry activation of a published profile.',
      },
    },
  },
} satisfies Meta<typeof PublicationStory>;
export default meta;
type Story = StoryObj<typeof meta>;

async function editDraft(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await expect(canvas.getByRole('button', { name: m.curation_publish() })).toBeDisabled();
  await chooseSelectOptionByName(canvas.getByRole('combobox', { name: m.curation_scope() }), m.curation_route());
  await userEvent.type(canvas.getByRole('textbox', { name: m.curation_key() }), '/books');
  await userEvent.click(canvas.getByRole('button', { name: m.curation_add() }));
  await userEvent.click(await canvas.findByRole('button', { name: m.curation_close() }));
  await expect(canvas.getByRole('button', { name: m.curation_publish() })).toBeEnabled();
}
async function submit(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: m.curation_publish() }));
  return canvas;
}
async function retry(canvasElement: HTMLElement, name: string) {
  const canvas = within(canvasElement);
  const action = await canvas.findByRole('button', { name });
  await waitFor(() => expect(action).toBeEnabled());
  await userEvent.click(action);
}
async function expectPublished(canvasElement: HTMLElement, head: number) {
  const canvas = within(canvasElement);
  await expect(await canvas.findByText(m.presentation_editor_published())).toBeVisible();
  await waitFor(() => expect(canvas.getAllByText(m.curation_advice_allowed())).toHaveLength(2));
  const receipt = await openResourceDetails(
    canvas.getByRole('region', { name: m.presentation_editor_publication_details() }),
    m.presentation_editor_publication_details(),
  );
  await expect(
    await receipt.findByText(m.presentation_editor_version_reference({ head, digest: profileDigest(editedProfile) })),
  ).toBeVisible();
}

export const UnknownPublish: Story = {
  args: { scenario: 'unknown-publish' },
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await canvas.findByText(m.curation_unknown());
    await retry(canvasElement, m.curation_retry_original());
    await expectPublished(canvasElement, 8);
  },
};
export const PartialActivation: Story = {
  args: { scenario: 'partial-activation' },
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await canvas.findByText(m.curation_partial());
    await retry(canvasElement, m.curation_retry_activation());
    await expectPublished(canvasElement, 8);
  },
};
export const CurrentHeadConflict: Story = {
  args: { scenario: 'current-head-conflict' },
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await canvas.findByRole('button', { name: m.curation_reconcile() });
    const details = await openResourceDetails(canvasElement, m.presentation_editor_active_version_details());
    await details.findByText(m.curation_actual_head({ head: 9, digest: profileDigest(initialProfile) }));
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('combobox', { name: m.curation_template() })).toHaveTextContent(
      `${m.curation_route()}: /books`,
    );
    await userEvent.click(canvas.getByRole('button', { name: m.curation_reconcile() }));
    await canvas.findByText(m.curation_reconciled());
    await waitFor(() => expect(canvas.getByRole('button', { name: m.curation_publish() })).toBeEnabled());
    await submit(canvasElement);
    await expectPublished(canvasElement, 10);
  },
};
export const RevokedReplay: Story = {
  args: { scenario: 'revoked-replay' },
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await canvas.findByText(m.curation_partial());
    await retry(canvasElement, m.curation_retry_activation());
    await expect(await canvas.findByText(m.curation_forbidden())).toBeVisible();
    await expect(await canvas.findByText(m.curation_advice_denied())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('button', { name: m.curation_retry_activation() })).toBeDisabled());
    await expect(canvas.queryByText(m.presentation_editor_published())).toBeNull();
  },
};

const reviewOriginal: PresentationProfile = {
  format: PROFILE_FORMAT,
  generic: {
    views: {
      overview: {
        root: {
          props: {
            appearance: { density: 'compact', surface: 'cards', radius: 'lg', cover: 'portrait', headingScale: 'lg' },
          },
        },
        content: [
          {
            type: 'Stack',
            props: {
              id: 'reading',
              gap: 'md',
              children: [
                {
                  type: 'Heading',
                  props: {
                    id: 'heading',
                    level: 2,
                    text: {
                      en: 'Reading together',
                      ja: '一緒に読む',
                      de: 'Gemeinsam lesen und neue Geschichten entdecken',
                    },
                  },
                },
                {
                  type: 'Text',
                  props: {
                    id: 'intro',
                    text: {
                      en: 'Notes, editions and conversations for every reader.',
                      fr: 'Notes, éditions et conversations pour toutes les personnes qui lisent.',
                    },
                  },
                },
              ],
            },
          },
        ],
      },
      details: {
        root: { props: {} },
        content: [{ type: 'Statements', props: { id: 'facts', properties: ['schema:name'] } }],
      },
    },
  },
  bases: [],
  types: [
    { type: 'schema:Book', document: { root: { props: {} }, content: [{ type: 'Cover', props: { id: 'cover' } }] } },
  ],
  routes: [],
};
const reviewSaved: PresentationProfile = {
  ...reviewOriginal,
  generic: {
    root: {
      props: {
        appearance: { density: 'comfortable', surface: 'flat', radius: 'lg', cover: 'portrait', headingScale: 'lg' },
      },
    },
    content: [
      {
        type: 'Stack',
        props: {
          id: 'reading',
          gap: 'md',
          children: [
            {
              type: 'Heading',
              props: {
                id: 'heading',
                level: 2,
                text: { en: 'Your reading room', ja: '読書の部屋', de: 'Dein persönlicher Ort zum Lesen' },
              },
            },
            {
              type: 'Text',
              props: {
                id: 'intro',
                text: {
                  en: 'Notes, editions and conversations for every reader.',
                  fr: 'Notes, éditions et conversations pour toutes les personnes qui lisent.',
                },
              },
            },
          ],
        },
      },
    ],
  },
};

function ReviewScenarioStory({ scenario }: { scenario: 'stale' | 'read-failure' | 'invalid' }) {
  const transport = useMemo((): CurationEditorTransport => {
    let attempt = 0;
    return {
      publish: async (input) => {
        attempt++;
        if (scenario === 'stale') return { ok: false, reason: 'stale' };
        if (scenario === 'read-failure') return { ok: false, reason: 'unavailable', outcome: 'unknown' };
        if (attempt === 1)
          return {
            ok: false,
            reason: 'invalid',
            errors: [{ pointer: '/generic/views/overview/content/0/props/children/0/props/text/en', code: 'invalid' }],
          };
        return { ok: true, digest: profileDigest(input.profile), head: input.expectedHead + 1 };
      },
      readOpening: async () => (scenario === 'stale' ? opening(reviewSaved, 9) : opening(reviewOriginal, 7)),
      read: async () => (scenario === 'read-failure' ? { ok: false, reason: 'unavailable' } : opening(reviewSaved, 9)),
    };
  }, [scenario]);
  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-8">
      <PresentationViewEditor
        initial={opening(reviewOriginal, 7)}
        observedSession={{ state: 'signed-in', subject: reader }}
        locale={getLocale()}
        transport={transport}
      />
    </div>
  );
}

export const ReadableComparison: Story = {
  args: { scenario: 'current-head-conflict' },
  render: () => <ReviewScenarioStory scenario="stale" />,
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByRole('region', { name: m.curation_compare() })).toBeVisible();
    await expect(canvas.getAllByText('Reading together')[0]).toBeVisible();
    await expect(canvas.getAllByText('Your reading room')[0]).toBeVisible();
    await expect(canvas.getByText(m.curation_review_discard_help())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.curation_reconcile() })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.curation_discard() })).toBeEnabled();
  },
};
export const InspectionReadFailure: Story = {
  args: { scenario: 'unknown-publish' },
  render: () => <ReviewScenarioStory scenario="read-failure" />,
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.curation_reload_head() }));
    await expect(await canvas.findByText(m.curation_review_read_failed())).toBeVisible();
    await expect(canvas.getByText(m.curation_unknown())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.curation_reload_head() })).toBeEnabled();
    await expect(canvas.queryByRole('region', { name: m.curation_compare() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.curation_discard() })).toBeNull();
  },
};
export const InvalidReplacement: Story = {
  args: { scenario: 'unknown-publish' },
  render: () => <ReviewScenarioStory scenario="invalid" />,
  play: async ({ canvasElement }) => {
    await editDraft(canvasElement);
    const canvas = await submit(canvasElement);
    await expect(await canvas.findByText(m.curation_invalid())).toBeVisible();
    await expect(canvas.getByText(m.curation_review_replace_help())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.curation_new_intent() })).toBeDisabled();
    await expect(canvas.queryByRole('button', { name: m.curation_retry_original() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.curation_correct() }));
  },
};
