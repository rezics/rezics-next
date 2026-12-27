import { useState } from 'react';
import { createKernelClient } from '@rezics/client';
import { loadLibraryMatches } from '../../../library/library-match-page';
import { chooseSelectValue } from '../../support/select-option';
import definitions from '../../../kernel/recorded/definitions-release.json';
import type { FilterDocument } from '@rezics/filter';
import { ruleDraftSnapshot } from '../../../library/collections/editor/rules/collection-rule-draft-navigation';
import type { ReadRulePreview } from '../../../library/collections/editor/rules/collection-rule-preview';
import { ruleType } from './saved-queries/rule-type';
import { SavedQueryConditionInput } from '../../../search/saved-query-condition-input';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { savedRuleReadyId, savedRuleUnavailableId } from '../../../kernel/fake/collection-rules';
import active from '../../../kernel/recorded/definitions-active.json';
import { CollectionRuleEditor } from '../../../library/collections/editor/rules/collection-rule-editor';
import { unavailableRuleChoices, type RulePage } from '../../../library/collections/editor/rules/collection-rule-read';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PageStory, PatternStory, pageReady } from '../../page';

const meta = {
  title: 'Library/Collections/Collection Rule',
  id: 'pages-library-collection-rule',
  parameters: {
    layout: 'fullscreen',
    admitted: ['collections', 'collection.create', 'collection_rule.get', 'collection_rule.update'],
    docs: {
      description: {
        component:
          'Source states for Collection review: Draft, ActualCreate, ActualReady, PrivateUnavailable, Denied. PreviewChanges illustrates native query shapes with supplied results, including a failed read and retry. Draft and Denied are supplied PatternStory editor states in the existing app shell. ActualCreate, ActualReady and PrivateUnavailable enter the generated /library/rules/new and /collections/$id/rule routes using the current recorded preview at kernel.local. ActualCreate shows title validation. ActualReady loads the delivered GET rule schema with recorded release choices; PUT and member execution stay unavailable in this preview. Canonical Storybook IDs are unconfirmed until an admitted index. These illustrative stories do not establish native execution, authorization, visual review or promoted-main proof.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const draft: RulePage = {
  state: 'new',
  viewerId: 'story-viewer',
  choices: unavailableRuleChoices(),
  intent: '10000000-0000-4000-8000-000000000001',
};
function UnavailableDraft() {
  return (
    <CollectionRuleEditor
      ConditionInput={SavedQueryConditionInput}
      page={draft}
      viewerId="story-viewer"
      collectionId={null}
      admitted={['collection.create']}
      csrfToken="story-csrf-token"
      save={async () => ({ ok: false, reason: 'unavailable' })}
      reload={async () => draft}
    />
  );
}
export const Draft: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/library/rules/new">
      <AppShell>
        <UnavailableDraft />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    await expect(canvas.getByRole('heading', { level: 1, name: m.library_rule_new() })).toBeVisible();
    await expect(canvas.getByText(m.condition_metadata_unavailable())).toBeVisible();
    await expect(canvas.getByText(m.library_rule_labels_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.library_rule_members() })).toBeNull();
  },
};
export const ActualCreate: Story = {
  render: () => <PageStory visitor="Signed In" path="/library/rules/new" />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_rule_new() })).toBeVisible();
    await expect(canvas.getByText(m.library_rule_labels_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.condition_metadata_unavailable())).toBeNull();
    const title = canvas.getByRole('textbox', { name: m.library_collection_title() });
    await userEvent.click(canvas.getByRole('button', { name: m.library_collection_create() }));
    await expect(title).toBeInvalid();
    await expect(title).toHaveFocus();
    await expect(canvas.getAllByRole('heading', { name: m.library_rule_new() })).toHaveLength(1);
    await expect(canvas.getByRole('link', { name: m.library_rule_conditions() })).toHaveAttribute(
      'href',
      '#rule-conditions',
    );
    await expect(canvas.queryByRole('link', { name: m.library_rule_members() })).toBeNull();
  },
};
export const ActualReady: Story = {
  render: () => <PageStory visitor="Signed In" path={`/collections/${savedRuleReadyId}/rule`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.library_rule_edit() })).toBeVisible();
    await expect(main.querySelector('form')).not.toBeNull();
    await expect(canvas.getByRole('group', { name: m.library_rule_presence() })).toBeVisible();
    await expect(await ruleType(canvas, 'schema:Book')).toBeEnabled();
    await expect(canvas.getByText(m.library_rule_labels_unavailable())).toBeVisible();
    await expect(canvas.queryByText(m.library_rule_denied())).toBeNull();
    await expect(canvas.queryByText(m.library_rule_unavailable())).toBeNull();
    await expect(canvas.getByRole('link', { name: m.library_rule_members() })).toBeVisible();
    const basis = canvas.getByText(m.library_rule_review_saved_basis(), { selector: 'summary' });
    await userEvent.click(basis);
    const release = within(basis.closest('details')!).getByText(m.library_rule_release()).closest('div')!;
    await expect(within(release).getByText(active.digest)).toBeVisible();
    await userEvent.click(basis);
  },
};
export const PrivateUnavailable: Story = {
  render: () => <PageStory visitor="Signed In" path={`/collections/${savedRuleUnavailableId}/rule`} />,
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(canvasElement).getByRole('main');
    const canvas = within(main);
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.library_rule_unavailable());
    await expect(canvas.getByText(m.library_rule_unavailable())).toBeVisible();
    await expect(main.querySelector('form, input, select, textarea')).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.library_rule_members() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_retry() }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_rule_unavailable());
    await expect(main.querySelector('form, input, select, textarea')).toBeNull();
  },
};
export const Denied: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={`/collections/${savedRuleUnavailableId}/rule`}>
      <AppShell>
        <CollectionRuleEditor
          ConditionInput={SavedQueryConditionInput}
          page={{ state: 'denied' }}
          viewerId="story-viewer"
          collectionId={savedRuleUnavailableId}
          admitted={['collection_rule.get', 'collection_rule.update']}
          csrfToken="story-csrf-token"
          save={async () => ({ ok: false, reason: 'forbidden' })}
          reload={async () => ({ state: 'denied' })}
        />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    const canvas = within(main);
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_rule_denied());
    await expect(canvas.getByText(m.library_rule_denied())).toBeVisible();
    await expect(main.querySelector('form, input, select, textarea')).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.library_rule_members() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_retry() }));
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.library_rule_denied());
    await expect(main.querySelector('form, input, select, textarea')).toBeNull();
  },
};

const libraryType = (id: string): FilterDocument => ({ and: [{ owner: { presence: true } }, { type: { in: [id] } }] });
const books = libraryType('schema:Book');
const films = libraryType('schema:Movie');
const comparison = {
  ...draft,
  state: 'ready',
  id: 'weekend',
  title: 'Weekend discoveries',
  rule: {
    filter: books,
    sort: 'id',
    revision: 4,
    collectionRevision: 6,
    sourceGeneration: '12',
    releaseDigest: active.digest,
  },
  choices: {
    labels: { state: 'ready', values: [], next: null },
    release: {
      state: 'ready',
      profiles: [],
      digest: active.digest,
      metadata: {
        types: Object.fromEntries(
          ['schema:Book', 'schema:Movie'].map((id) => [
            id,
            {
              labels: definitions.release.types[id as 'schema:Book' | 'schema:Movie'].labels,
              bases: [],
              facets: [],
            },
          ]),
        ),
        properties: {},
      },
    },
  },
} satisfies RulePage;
const filmTitles = [
  'A Summer in the Hills',
  'The Salt Merchant',
  'Birds Beyond the Harbour',
  'Mile Marker 46',
  'An Evening at the Observatory',
  'Winter Ferry',
  'Letters from the Estuary',
  'Moon over the Library',
  'Streetcar No. 8',
  'Echo Valley',
  'The Last Matinee',
  'A Light in the Orchard',
  'The Paper Bridge',
  'Beneath the Green Roof',
  'Stone and Wind',
  'The Concert',
  'Postcards from the Sea',
  'The Fourth Platform',
  'On the Long Way Home',
  'Local Time',
];
const bookTitles = ['Notebook of the East Wind', 'The Map Room', 'A Field Guide to Distant Stars'];
// Serve only the exact owner source and comparison requests made through the generated client.
function comparisonClient() {
  let interrupted = false;
  return createKernelClient('https://collection-preview.story.invalid', {
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      const { pathname, searchParams } = new URL(request.url);
      const refuse = () => Response.json({ code: 'dependency_unavailable' }, { status: 503 });
      if (request.method !== 'GET' || !request.headers.has('authorization')) return refuse();
      if (
        pathname === '/v1/collections' &&
        searchParams.get('curatorAccountId') === comparison.viewerId &&
        searchParams.get('ownerManagement') === 'true'
      ) {
        return Response.json({
          collections: [
            {
              id: 'weekend-library',
              curatorAccountId: comparison.viewerId,
              title: null,
              description: null,
              visibility: 'private',
              membershipKind: 'dynamic',
              builtinKind: 'everything',
            },
          ],
          next: null,
        });
      }
      if (pathname !== '/v1/collections/weekend-library/members') return refuse();
      const cursor = searchParams.get('cursor');
      const filter = JSON.parse(searchParams.get('filter') ?? 'null');
      const matches = (expected: FilterDocument) => ruleDraftSnapshot(filter) === ruleDraftSnapshot(expected);
      const adding = matches({ and: [films, { not: books }] });
      const removing = matches({ and: [books, { not: films }] });
      if (!adding && !removing && !matches(books) && !matches(films))
        return Response.json({ code: 'unsupported_query' }, { status: 422 });
      const showBooks = removing || matches(books);
      if (cursor && (showBooks || cursor !== 'film-page-2')) return refuse();
      if (removing && !interrupted) {
        interrupted = true;
        return refuse();
      }
      const type = showBooks ? 'schema:Book' : 'schema:Movie';
      const titles = showBooks ? bookTitles : cursor ? ['The Lighthouse Keepers'] : filmTitles;
      return Response.json({
        next: showBooks || cursor ? null : 'film-page-2',
        members: titles.map((label, index) => {
          const id =
            '0193d000-0000-7000-8000-' + String((showBooks ? 100 : cursor ? 200 : 300) + index).padStart(12, '0');
          return { subjectId: id, subject: { id, label, type, types: [type], cover: null } };
        }),
      });
    }) as typeof fetch,
  });
}

function RuleComparison() {
  const [client] = useState(comparisonClient);
  const read: ReadRulePreview = (request) => loadLibraryMatches(client, comparison.viewerId, 'Bearer story', request);
  return (
    <CollectionRuleEditor
      page={comparison}
      viewerId={comparison.viewerId}
      collectionId={comparison.id}
      ConditionInput={SavedQueryConditionInput}
      admitted={['collection_rule.get', 'collection_rule.update', 'library_label.list']}
      csrfToken="story-csrf-token"
      preview={read}
      save={async () => ({ ok: false, reason: 'unavailable' })}
      reload={async () => comparison}
    />
  );
}

export const PreviewChanges: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path="/collections/weekend/rule">
      <AppShell>
        <RuleComparison />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await pageReady({ canvasElement });
    await canvas.findByRole('heading', { name: 'Weekend discoveries' });
    const input = await ruleType(canvas, 'schema:Book');
    await chooseSelectValue(input, 'schema:Movie');
    const opener = canvas.getByRole('button', { name: m.library_rule_preview() });
    await userEvent.click(opener);
    const dialog = within(await body.findByRole('dialog', { name: m.library_rule_preview_title() }));
    await userEvent.click(await dialog.findByRole('button', { name: m.library_rule_preview_add() }));
    await userEvent.click(await dialog.findByRole('button', { name: m.library_next_page() }));
    await expect(await dialog.findByRole('link', { name: /The Lighthouse Keepers/ })).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.library_rule_preview_remove() }));
    await expect(await dialog.findByText(m.library_rule_unavailable())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.library_follow_retry() }));
    await expect(await dialog.findByRole('link', { name: /The Map Room/ })).toBeVisible();
  },
};
