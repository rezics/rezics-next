import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { GeoReview } from '../../features/geography/review';
import { geoReviewSearch, type GeoReviewPort } from '../../features/geography/review-model';
import { GeographyLink } from '../../geo/controls';
import { spatialAnnotationSearch, type SpatialAnnotation } from '../../geo/spatial-model';
import { SpatialAnnotationsView } from '../../geo/spatial-view';
import { parseGeoSubscriptionId, type GeoSubscription } from '../../geo-subscriptions/contract';
import { SubscriptionInventory, type SubscriptionPort } from '../../geo-subscriptions/page';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { PageHeading } from '../../shell/page-heading';
import { PatternStory } from '../page';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const viewer = id(1);
const area = id(2);
const candidate = id(3);
const post = id(4);
const annotation: SpatialAnnotation = {
  binding: { id: id(5), versionId: id(6) },
  frame: { scope: 'realm', definition: { kind: 'cartesian' } },
  anchor: {
    description:
      'Second floor, near the south stairs. The platform was moved after this edition of the exhibition plan.',
  },
  source: {
    kind: 'discussion',
    label: 'Where did the old train platform stand? A field guide to the Taipei Railway Workshop exhibition',
    threadId: id(7),
    postId: post,
    revisionId: id(8),
  },
};

function AnnotationVisit({ denied = false }: { denied?: boolean }) {
  const router = useRouter();
  const address = useLocation();
  const search = spatialAnnotationSearch(parseSearch(address.searchStr));
  const matches = search.sourceKind === 'discussion' && search.postId === post && !search.cursor;
  return (
    <SpatialAnnotationsView
      search={search}
      load={
        denied
          ? { kind: 'denied' }
          : {
              kind: 'ready',
              viewer,
              csrfToken: null,
              page:
                search.frameId || search.postId
                  ? { items: matches ? [annotation] : [], next: matches ? 'page-two' : null }
                  : null,
            }
      }
      onSearch={(next) => void router.navigate({ to: '/geo/annotations', search: next })}
      retry={() => void router.invalidate()}
    />
  );
}

function ReviewVisit({ denied = false }: { denied?: boolean }) {
  const search = geoReviewSearch(parseSearch(useLocation().searchStr));
  const router = useRouter();
  const [port] = useState<GeoReviewPort>(() => {
    let first: string | undefined;
    return {
      async read(target) {
        if (denied) return { state: 'denied' };
        if (target.subjectId !== area || target.candidateId !== candidate) return { state: 'missing' };
        return {
          state: 'ready',
          data: {
            ...target,
            currentVersionId: id(10),
            snapshot: {
              citation: 'https://www.wikidata.org/wiki/Q1867',
              source: { external_id: 'Q1867', record_revision: '22334455' },
              names: [
                { kind: 'primary', value: 'Taipei', language: 'en' },
                { kind: 'primary', language: 'zh-Hant', value: '臺北市' },
              ],
              points: [{ coordinates: [121.5654, 25.033], accuracyMeters: null, claimId: 'Q1867$' + id(11) }],
              parents: [{ claimId: 'Q1867$' + id(12), externalId: 'Q865' }],
            },
          },
        };
      },
      async readBoundary() {
        return { state: 'missing' };
      },
      async adopt(input, key) {
        if (!first) {
          first = JSON.stringify([input, key]);
          return { state: 'unavailable' };
        }
        if (first !== JSON.stringify([input, key]) || input.expectedVersionId !== id(10)) return { state: 'conflict' };
        return { state: 'ready', data: { subjectId: area, versionId: id(13) } };
      },
    };
  });
  return (
    <section className="mx-auto max-w-5xl space-y-5 wrap-anywhere">
      <header>
        <GeographyLink />
        <PageHeading>{m.geography_review_title()}</PageHeading>
      </header>
      <GeoReview
        key={JSON.stringify(search)}
        search={search}
        port={port}
        onDenied={() => {}}
        onTarget={(next) => void router.navigate({ to: '/geography/review', search: next })}
      />
    </section>
  );
}

const saved: GeoSubscription = {
  id: id(14),
  revision: 2,
  state: 'paused',
  condition: { kind: 'radius', center: [121.5654, 25.033], radiusMeters: 1500 },
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z',
  enrolledAt: null,
};

function subscriptionFixture(uncertainPause: boolean) {
  let rows = [saved];
  let pending: string | undefined;
  const read = () => ({ kind: 'ready' as const, accountId: viewer, csrfToken: 'illustrative', subscriptions: rows });
  const initial = read();
  const port: SubscriptionPort = {
    async list() {
      return read();
    },
    async detail(_, itemId) {
      const subscription = rows.find((row) => row.id === itemId);
      return subscription ? { kind: 'ready', subscription } : { kind: 'gone' };
    },
    async write(_, __, { command, key }) {
      if (uncertainPause && command.kind === 'state') {
        const attempt = JSON.stringify([command, key]);
        if (!pending) {
          pending = attempt;
          return { kind: 'uncertain' };
        }
        if (pending !== attempt) return { kind: 'conflict' };
        pending = undefined;
      }
      if (command.kind === 'create') {
        rows = [
          { ...saved, id: id(15 + rows.length), condition: command.condition, revision: 1, state: 'active' },
          ...rows,
        ];
      } else {
        const row = rows.find((item) => item.id === command.id);
        if (!row || row.revision !== command.expectedRevision) return { kind: 'conflict' };
        rows = rows.filter((item) => item !== row);
        if (command.kind !== 'delete') {
          rows = [
            {
              ...row,
              revision: row.revision + 1,
              ...(command.kind === 'state' ? { state: command.state } : { condition: command.condition }),
            },
            ...rows,
          ];
        }
      }
      return { kind: 'saved', observation: read() };
    },
  };
  return { initial, port };
}

function SubscriptionVisit({ changed = false, uncertainPause = false }: { changed?: boolean; uncertainPause?: boolean }) {
  const [fixture] = useState(() => subscriptionFixture(uncertainPause));
  const location = useLocation();
  const search = parseSearch(location.searchStr);
  if (location.pathname.endsWith('/geography')) {
    return (
      <main>
        <PageHeading>{m.geography_title()}</PageHeading>
        <code>{location.searchStr}</code>
      </main>
    );
  }
  return (
    <SubscriptionInventory
      {...fixture}
      viewer={changed ? id(40) : viewer}
      credential={fixture.initial.csrfToken}
      area={parseGeoSubscriptionId(search.area)}
    />
  );
}

const meta = {
  title: 'Geography/Places/Area and source tasks',
  globals: { locale: 'en' },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: { component: 'Signed-in memory routes with illustrative observations. Writes stay in the story.' },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function fits(element: HTMLElement) {
  const root = element.ownerDocument.documentElement;
  expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
}

function FollowAreaVisit() {
  return (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <SubscriptionVisit />
    </PatternStory>
  );
}

function mapReturn(canvas: ReturnType<typeof within>) {
  const link = canvas.getByRole<HTMLAnchorElement>('link', { name: m.geography_view_map() });
  expect(link.closest('form')).toBeNull();
  const url = new URL(link.href);
  expect(url.pathname).toMatch(/\/geography$/u);
  expect(url.search).toBe('?area=' + area);
  expect(url.hash).toBe('');
  expect(link).toHaveAccessibleDescription(m.rwgeoorigin_area() + ' ' + area);
  return link;
}

export const FollowArea: Story = {
  render: FollowAreaVisit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByLabelText(m.geo_subscription_area_id())).toHaveValue(area);
    mapReturn(canvas);
    fits(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.settings_notification_save() }));
    const subject = await canvas.findByRole('link', { name: area });
    const areaRow = subject.closest('li');
    if (!areaRow) throw new Error('Missing saved area.');
    expect(within(areaRow).getByText(m.rwgeoorigin_area())).toBeVisible();
    mapReturn(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.geo_subscription_pause() }));
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.geo_subscription_resume() })).toHaveLength(2));
    const create = canvas.getByRole('button', { name: m.geo_subscription_new_heading() });
    await userEvent.click(create);
    expect(await canvas.findByLabelText(m.geo_subscription_area_id())).toHaveValue('');
    await userEvent.click(canvas.getByRole('button', { name: m.action_cancel() }));
    await waitFor(() => expect(create).toHaveFocus());
    const row = canvas.getByText(/121\.5654/u).closest('li');
    if (!row) throw new Error('Missing saved radius.');
    const edit = within(row).getByRole('button', { name: m.library_collection_edit() });
    await userEvent.click(edit);
    expect(await canvas.findByLabelText(m.geo_subscription_latitude())).toHaveValue(25.033);
    expect(canvas.getByLabelText(m.geo_subscription_longitude())).toHaveValue(121.5654);
    mapReturn(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.action_cancel() }));
    await waitFor(() => expect(edit).toHaveFocus());
    const remove = within(row).getByRole('button', { name: m.library_collection_delete() });
    await userEvent.click(remove);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('alertdialog', {
      name: m.geo_subscription_delete_heading(),
    });
    const confirmation = within(dialog);
    await waitFor(() => expect(confirmation.getByText(/121\.5654/u)).toBeVisible());
    const cancel = confirmation.getByRole('button', { name: m.action_cancel() });
    await waitFor(() => expect(cancel).toHaveFocus());
    await userEvent.click(cancel);
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(remove).toHaveFocus());
    expect(canvas.getByText(/121\.5654/u)).toBeVisible();
    fits(canvasElement);
  },
};

export const CancelAreaPrefill: Story = {
  render: FollowAreaVisit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByLabelText(m.geo_subscription_area_id())).toHaveValue(area);
    await userEvent.click(canvas.getByRole('button', { name: m.action_cancel() }));
    const create = await canvas.findByRole('button', { name: m.geo_subscription_new_heading() });
    await waitFor(() => expect(create).toHaveFocus());
    expect(canvas.queryByRole('link', { name: area })).toBeNull();
    mapReturn(canvas);
    await userEvent.keyboard('{Enter}');
    expect(await canvas.findByLabelText(m.geo_subscription_area_id())).toHaveValue('');
    expect(canvas.getByRole('heading', { name: m.geo_subscription_new_heading() })).toHaveFocus();
    fits(canvasElement);
  },
};

export const OriginalAreaFromDraft: Story = {
  render: FollowAreaVisit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByLabelText(m.geo_subscription_area_id());
    await userEvent.clear(input);
    await userEvent.type(input, id(32));
    mapReturn(canvas);
    await userEvent.click(canvas.getByRole('combobox', { name: m.geo_subscription_condition() }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('option', { name: m.geo_subscription_fixed_radius() }));
    await userEvent.type(canvas.getByLabelText(m.geo_subscription_latitude()), '25.033');
    await userEvent.type(canvas.getByLabelText(m.geo_subscription_longitude()), '121.5654');
    await userEvent.type(canvas.getByLabelText(m.geo_subscription_radius_meters()), '1500');
    mapReturn(canvas).focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: m.geography_title() });
    expect(canvas.getByText('?area=' + area)).toBeVisible();
  },
};

export const RetryBeforeReturning: Story = {
  render: () => (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <SubscriptionVisit uncertainPause />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.settings_notification_save() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.geo_subscription_pause() }));
    await canvas.findByText(m.geo_subscription_uncertain());
    expect(canvas.queryByRole('link')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.guide_retry() }));
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.geo_subscription_resume() })).toHaveLength(2));
    await userEvent.click(mapReturn(canvas));
    await canvas.findByRole('heading', { name: m.geography_title() });
    expect(canvas.getByText('?area=' + area)).toBeVisible();
  },
};

export const OpeningRevision: Story = {
  render: () => (
    <PatternStory path="/geo/annotations" visitor="Signed In">
      <AnnotationVisit />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('combobox'));
    await userEvent.click(
      await within(canvasElement.ownerDocument.body).findByRole('option', { name: m.geo_annotations_discussion() }),
    );
    await canvas.findByText(m.rw_geography_opening());
    await userEvent.type(canvas.getByRole('textbox'), post);
    await userEvent.click(canvas.getByRole('button', { name: m.search_submit() }));
    const revision = await canvas.findByRole('link', { name: m.geo_annotations_open_revision() });
    expect(revision.getAttribute('href')).toContain('/posts/' + post + '/revisions/' + annotation.source.revisionId);
    expect(canvas.getByRole('link', { name: m.geo_annotations_open_discussion() }).getAttribute('href')).toContain(
      '#post-' + post,
    );
    const next = canvas.getByRole('link', { name: m.geography_next() });
    expect(next.getAttribute('href')).toContain('cursor=page-two');
    fits(canvasElement);
    await userEvent.click(next);
    await canvas.findByText(m.geo_annotations_empty());
    expect(canvas.getByRole('textbox')).toHaveValue(post);
    await userEvent.click(canvas.getByRole('link', { name: m.av_first_page() }));
    const reopened = await canvas.findByRole('link', { name: m.geo_annotations_open_revision() });
    expect(reopened.getAttribute('href')).toBe(revision.getAttribute('href'));
    expect(canvas.getByRole('textbox')).toHaveValue(post);
    fits(canvasElement);
  },
};

export const ReviewAndRetry: Story = {
  render: () => (
    <PatternStory path={'/geography/review?subject=' + area} visitor="Signed In">
      <ReviewVisit />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByLabelText(m.geography_review_candidate()), candidate);
    await userEvent.click(canvas.getByRole('button', { name: m.geography_review_open() }));
    await canvas.findByText(m.rw_geography_accuracy_unknown());
    const heading = canvas.getByRole('heading', { name: /Taipei/u });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveTextContent(m.rwgeoentry_proposal());
    expect(canvas.getByText(area)).toBeVisible();
    expect(canvas.getByText(candidate)).toBeVisible();
    expect(canvas.queryByLabelText(m.geography_review_candidate())).toBeNull();
    expect(canvas.getByRole('link', { name: /Wikidata Q1867 · 22334455/u })).toHaveAttribute(
      'href',
      'https://www.wikidata.org/wiki/Q1867',
    );
    expect(canvas.getByRole('link', { name: m.geography_open_subject() }).getAttribute('href')).toContain(
      '/subjects/' + area,
    );
    fits(canvasElement);
    await userEvent.click(canvas.getByRole('radio', { name: /121\.5654/u }));
    await userEvent.click(canvas.getByRole('button', { name: m.geography_review_continue() }));
    const confirm = await canvas.findByRole('button', { name: m.geography_review_confirm() });
    await waitFor(() => expect(confirm).toHaveFocus());
    const summary = within(canvas.getByRole('region', { name: m.rw_geography_decision() }));
    expect(summary.getByText(area)).toBeVisible();
    expect(summary.getByText(candidate)).toBeVisible();
    expect(summary.getByText('121.5654, 25.033')).toBeVisible();
    expect(summary.getByText(id(10))).toBeVisible();
    expect(summary.getByText('Q1867$' + id(11))).toBeVisible();
    fits(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.access_cancel() }));
    const review = canvas.getByRole('button', { name: m.geography_review_continue() });
    await waitFor(() => expect(review).toHaveFocus());
    expect(canvas.getByRole('radio', { name: /121\.5654/u })).toBeChecked();
    await userEvent.keyboard('{Enter}');
    const ready = await canvas.findByRole('button', { name: m.geography_review_confirm() });
    await waitFor(() => expect(ready).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(m.geography_review_uncertain());
    const retry = within(canvas.getByRole('region', { name: m.rw_geography_decision() }));
    expect(retry.getByText('Q1867$' + id(11))).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.rwgeoentry_another() })).toBeNull();
    expect(canvas.queryByRole('radio')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.geography_retry() }));
    const receipt = await canvas.findByText(m.geography_review_recorded({ version: id(13) }));
    await waitFor(() => expect(receipt).toHaveFocus());
    expect(canvas.queryByText(id(10))).toBeNull();
    expect(canvas.getByRole('link', { name: m.geography_open_subject() }).getAttribute('href')).toContain(
      '/subjects/' + area,
    );
    fits(canvasElement);
  },
};

export const ReviewAnotherCandidate: Story = {
  render: () => (
    <PatternStory path={'/geography/review?subject=' + area + '&candidate=' + candidate} visitor="Signed In">
      <ReviewVisit />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('link', { name: m.rwgeoentry_another() }));
    const field = await canvas.findByLabelText(m.geography_review_candidate());
    expect(field).toHaveValue('');
    expect(canvas.getByLabelText(m.geography_review_subject())).toHaveValue(area);
    expect(canvas.queryByText('Taipei')).toBeNull();
    await userEvent.type(field, id(31));
    await userEvent.click(canvas.getByRole('button', { name: m.geography_review_open() }));
    await canvas.findByText(m.geography_review_missing());
    expect(canvas.queryByRole('link', { name: m.geography_open_subject() })).toBeNull();
    expect(canvas.queryByRole('radio')).toBeNull();
    expect(canvas.queryByText('Taipei')).toBeNull();
    fits(canvasElement);
  },
};

export const AccessEnded: Story = {
  render: () => (
    <PatternStory path={'/geography/review?subject=' + area + '&candidate=' + candidate} visitor="Signed In">
      <ReviewVisit denied />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.geography_access_denied());
    expect(canvas.queryByRole('textbox')).toBeNull();
    expect(canvas.queryByRole('radio')).toBeNull();
    expect(canvas.queryByText('Taipei')).toBeNull();
    expect(canvas.queryByText(area)).toBeNull();
    expect(canvas.queryByText(candidate)).toBeNull();
    expect(canvas.queryByRole('link', { name: m.geography_open_subject() })).toBeNull();
    expect(canvas.queryByRole('link', { name: m.rwgeoentry_another() })).toBeNull();
  },
};

export const PrivateAnnotationWithheld: Story = {
  render: () => (
    <PatternStory
      path={'/geo/annotations?sourceKind=discussion&postId=' + post + '&cursor=page-two'}
      visitor="Signed In"
    >
      <AnnotationVisit denied />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.geo_annotations_denied());
    expect(canvas.queryByRole('combobox')).toBeNull();
    expect(canvas.queryByRole('link', { name: m.geo_annotations_open_revision() })).toBeNull();
    expect(canvas.queryByRole('link', { name: m.av_first_page() })).toBeNull();
  },
};

export const InventoryViewerChanged: Story = {
  render: () => (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <SubscriptionVisit changed />
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.geo_subscription_denied());
    expect(canvas.queryByText(m.rwgeoorigin_area())).toBeNull();
    expect(canvas.queryByText(area)).toBeNull();
    expect(canvas.queryByRole('link', { name: m.geography_view_map() })).toBeNull();
    expect(canvas.queryByText(/121\.5654/u)).toBeNull();
    expect(canvas.queryByLabelText(m.geo_subscription_area_id())).toBeNull();
    expect(canvas.queryByRole('button', { name: m.geo_subscription_resume() })).toBeNull();
  },
};
