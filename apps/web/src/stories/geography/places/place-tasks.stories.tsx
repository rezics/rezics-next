import { AppShell } from '../../../shell/shell';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useLocation, useRouter } from '@tanstack/react-router';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { GeoReview } from '../../../features/geography/review';
import { geoReviewSearch, type GeoReviewPort } from '../../../features/geography/review-model';
import { GeographyLink } from '../../../geo/controls';
import { spatialAnnotationSearch, type SpatialAnnotation } from '../../../geo/spatial-model';
import { SpatialAnnotationsView } from '../../../geo/spatial-view';
import { parseGeoSubscriptionId } from '../../../geo-subscriptions/contract';
import { SubscriptionInventory } from '../../../geo-subscriptions/page';
import { m } from '../../../paraglide/messages.js';
import { parseSearch } from '../../../router-search';
import { PageHeading } from '../../../shell/page-heading';
import { PatternStory } from '../../page';
import { GeographyWorkspace } from '../../../features/geography/workspace';
import { geoSearch } from '../../../features/geography/model';
import {
  cityLabel,
  citySubject as area,
  id,
  mapFixture,
  lateArea,
  subscriptionChoices,
  subscriptionFixture,
  viewer,
} from './place-fixtures';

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

function SubscriptionVisit({
  populated = false,
  manyChoices = false,
  changed = false,
  uncertainPause = false,
  conflictingRadius = false,
  failDetail = false,
  retryList = false,
}: {
  populated?: boolean;
  manyChoices?: boolean;
  changed?: boolean;
  uncertainPause?: boolean;
  conflictingRadius?: boolean;
  failDetail?: boolean;
  retryList?: boolean;
}) {
  const [fixture] = useState(() => {
    const visit = subscriptionFixture({ populated, uncertainPause, conflictingRadius, failDetail });
    if (manyChoices) {
      const lookup = visit.port.areas;
      visit.port.areas = async (viewer, locale, ids, signal) => {
        const matches = await lookup(viewer, locale, ids, signal);
        if (ids.includes(lateArea.id)) matches.set(lateArea.id, lateArea);
        return matches;
      };
    }
    return visit;
  });
  const router = useRouter();
  const location = useLocation();
  const search = parseSearch(location.searchStr);
  if (location.pathname.endsWith('/geography')) {
    return (
      <GeographyWorkspace
        search={geoSearch(search)}
        onSearch={(next, replace = false) => void router.navigate({ to: '/geography', search: next, replace })}
        port={mapFixture}
        onDenied={() => {
          throw new Error('The map fixture denied its signed-in reader.');
        }}
      />
    );
  }
  return (
    <SubscriptionInventory
      initial={retryList ? { kind: 'unavailable' } : fixture.initial}
      port={fixture.port}
      areaQuery={manyChoices ? subscriptionChoices : mapFixture.query}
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
      <AppShell>
        <SubscriptionVisit />
      </AppShell>
    </PatternStory>
  );
}

function mapReturn(canvas: ReturnType<typeof within>) {
  const link = canvas.getByRole('link', { name: m.geography_view_map() });
  if (!(link instanceof HTMLAnchorElement)) throw new Error('Expected a map link');
  expect(link.closest('form')).toBeNull();
  const url = new URL(link.href);
  expect(url.pathname).toMatch(/\/geography$/u);
  expect(url.search).toBe('?area=' + area);
  expect(url.hash).toBe('');
  expect(link).toHaveAccessibleDescription(m.rwgeoorigin_area() + ' ' + cityLabel);
  return link;
}

export const SavedAreas: Story = {
  render: () => (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <AppShell>
        <SubscriptionVisit populated />
      </AppShell>
    </PatternStory>
  ),
};

export const MorePlaceChoices: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Start a subscription and search for Park. The second page includes Park District for an area and Park Willow Garden for a fixed radius.',
      },
    },
  },
  render: () => (
    <PatternStory path="/geography/subscriptions" visitor="Signed In">
      <AppShell>
        <SubscriptionVisit manyChoices />
      </AppShell>
    </PatternStory>
  ),
};

// The inventory knows a boundary while the new search returned only a point for the same Subject.
export const PointInsteadOfSavedBoundary: Story = {
  ...SavedAreas,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: m.geo_subscription_new_heading() }));
    await userEvent.type(await canvas.findByRole('combobox', { name: m.geography_areas() }), cityLabel);
    await userEvent.click(await body.findByRole('option', { name: new RegExp(cityLabel) }));
    expect(await canvas.findByRole('button', { name: m.geo_subscription_fixed_radius() })).toBeVisible();
    expect(canvas.queryByRole('button', { name: m.settings_notification_save() })).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.geo_subscription_change_area() }));
    await userEvent.type(await canvas.findByRole('combobox', { name: m.geography_areas() }), '/subjects/' + area);
    await userEvent.click(await body.findByRole('option', { name: new RegExp(cityLabel) }));
    expect(await canvas.findByRole('button', { name: m.settings_notification_save() })).toBeEnabled();
    expect(canvas.queryByText(area)).toBeNull();
    mapReturn(canvas);
  },
};

export const FollowArea: Story = {
  render: FollowAreaVisit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByRole('heading', { name: cityLabel })).toBeVisible();
    expect(canvas.queryByText(area)).toBeNull();
    mapReturn(canvas);
    fits(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: m.settings_notification_save() }));
    const subject = await canvas.findByRole('link', { name: m.geography_open_subject() });
    const areaRow = subject.closest('li');
    if (!areaRow) throw new Error('Missing saved area.');
    expect(within(areaRow).getByRole('heading', { name: cityLabel })).toBeVisible();
    mapReturn(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.geo_subscription_pause() }));
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.geo_subscription_resume() })).toHaveLength(2));
    const create = canvas.getByRole('button', { name: m.geo_subscription_new_heading() });
    await userEvent.click(create);
    expect(await canvas.findByRole('combobox', { name: m.geography_areas() })).toHaveValue('');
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
    await userEvent.click(remove);
    const reopened = await within(canvasElement.ownerDocument.body).findByRole('alertdialog');
    await userEvent.click(within(reopened).getByRole('button', { name: m.library_collection_delete() }));
    await waitFor(() => expect(row).not.toBeInTheDocument());
    expect(canvas.getByRole('link', { name: m.geography_open_subject() })).toBeVisible();
    fits(canvasElement);
  },
};

export const ReopenSavedRadius: Story = {
  render: () => (
    <PatternStory path="/geography/subscriptions" visitor="Signed In">
      <AppShell>
        <SubscriptionVisit failDetail conflictingRadius />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = (await canvas.findByText(/121\.5654/u)).closest('li');
    if (!row) throw new Error('Missing saved radius.');
    await userEvent.click(within(row).getByRole('button', { name: m.library_collection_edit() }));
    await within(row).findByRole('alert');
    await userEvent.click(within(row).getByRole('button', { name: m.geography_retry() }));
    expect(await canvas.findByLabelText(m.geo_subscription_longitude())).toHaveValue(121.5654);
    const latitude = canvas.getByLabelText(m.geo_subscription_latitude());
    await userEvent.clear(latitude);
    await userEvent.type(latitude, '0');
    await userEvent.click(canvas.getByRole('button', { name: m.settings_notification_save() }));
    const comparison = await canvas.findByRole('alert');
    expect(comparison).toHaveTextContent(m.geo_subscription_changed());
    expect(comparison).toHaveTextContent('2,250');
    expect(canvas.getByLabelText(m.geo_subscription_latitude())).toHaveValue(0);
    expect(canvas.getByLabelText(m.geo_subscription_radius_meters())).toHaveValue(1500);
    await userEvent.click(canvas.getByRole('button', { name: m.settings_notification_save() }));
    await canvas.findByText(
      m.geo_subscription_distance_from({ distance: '1,500', latitude: '0', longitude: '121.5654' }),
    );
  },
};

export const CancelAreaPrefill: Story = {
  render: () => (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <AppShell>
        <SubscriptionVisit retryList />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.geo_subscription_unavailable());
    await userEvent.click(canvas.getByRole('button', { name: m.guide_retry() }));
    expect(await canvas.findByRole('heading', { name: cityLabel })).toBeVisible();
    expect(canvas.queryByText(area)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.action_cancel() }));
    const create = await canvas.findByRole('button', { name: m.geo_subscription_new_heading() });
    await waitFor(() => expect(create).toHaveFocus());
    expect(canvas.queryByRole('link', { name: m.geography_open_subject() })).toBeNull();
    mapReturn(canvas);
    await userEvent.keyboard('{Enter}');
    expect(await canvas.findByRole('combobox', { name: m.geography_areas() })).toHaveValue('');
    expect(canvas.getByRole('heading', { name: m.geo_subscription_new_heading() })).toHaveFocus();
    fits(canvasElement);
  },
};

export const OriginalAreaFromDraft: Story = {
  render: FollowAreaVisit,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.geo_subscription_change_area() }));
    const input = await canvas.findByRole('combobox', { name: m.geography_areas() });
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
    const follow = await canvas.findByRole('link', { name: m.rw_geography_follow() });
    expect(follow).toHaveAccessibleDescription(m.geo_subscription_fixed_area() + ' ' + cityLabel);
    expect(follow.getAttribute('href')).toContain('area=' + area);
  },
};

export const RetryBeforeReturning: Story = {
  render: () => (
    <PatternStory path={'/geography/subscriptions?area=' + area} visitor="Signed In">
      <AppShell>
        <SubscriptionVisit uncertainPause />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.settings_notification_save() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.geo_subscription_pause() }));
    const warning = await canvas.findByRole('alert');
    expect(warning).toHaveTextContent(m.geo_subscription_uncertain());
    expect(warning).toHaveTextContent(m.geo_subscription_pause());
    expect(warning).toHaveTextContent(area);
    expect(within(warning.closest('section')!).queryByRole('link')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.guide_retry() }));
    await waitFor(() => expect(canvas.getAllByRole('button', { name: m.geo_subscription_resume() })).toHaveLength(2));
    await userEvent.click(mapReturn(canvas));
    await canvas.findByRole('heading', { name: m.geography_title() });
    const follow = await canvas.findByRole('link', { name: m.rw_geography_follow() });
    expect(follow).toHaveAccessibleDescription(m.geo_subscription_fixed_area() + ' ' + cityLabel);
    expect(follow.getAttribute('href')).toContain('area=' + area);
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
    await userEvent.type(
      canvas.getByRole('textbox'),
      '/en/threads/' + annotation.source.threadId + '?post=' + post + '#post-' + post,
    );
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
    expect(canvas.queryByRole('textbox')).toBeNull();
    expect(canvas.getByRole('button', { name: m.geo_annotations_change() })).toBeVisible();
    await userEvent.click(canvas.getByRole('link', { name: m.av_first_page() }));
    const reopened = await canvas.findByRole('link', { name: m.geo_annotations_open_revision() });
    expect(reopened.getAttribute('href')).toBe(revision.getAttribute('href'));
    expect(canvas.queryByRole('textbox')).toBeNull();
    expect(canvas.getByRole('button', { name: m.geo_annotations_change() })).toBeVisible();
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
    await userEvent.type(
      await canvas.findByLabelText(m.geography_review_candidate()),
      '/geography/review?subject=' + area + '&candidate=' + candidate,
    );
    await userEvent.click(canvas.getByRole('button', { name: m.geography_review_open() }));
    await canvas.findByText(m.rw_geography_accuracy_unknown());
    const heading = canvas.getByRole('heading', { name: /Taipei/u });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(heading).toHaveTextContent(m.rwgeoentry_proposal());
    const references = canvas.getByText(m.geography_review_references());
    await userEvent.click(references);
    await waitFor(() => expect(canvas.getByText(area)).toBeVisible());
    expect(canvas.getByText(candidate)).toBeVisible();
    await userEvent.click(references);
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
    await userEvent.click(summary.getByText(m.geography_review_references()));
    await waitFor(() => expect(summary.getByText(area)).toBeVisible());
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
    await userEvent.click(retry.getByText(m.geography_review_references()));
    await waitFor(() => expect(retry.getByText('Q1867$' + id(11))).toBeVisible());
    expect(canvas.queryByRole('link', { name: m.rwgeoentry_another() })).toBeNull();
    expect(canvas.queryByRole('radio')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.geography_retry() }));
    const receipt = await canvas.findByText(m.geography_review_recorded());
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
    expect(
      canvas.getByRole('group', { name: m.geography_review_subject() }).querySelector('input[name="subject"]'),
    ).toHaveValue(area);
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
      <AppShell>
        <SubscriptionVisit changed />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText(m.geo_subscription_denied());
    expect(canvas.queryByText(m.rwgeoorigin_area())).toBeNull();
    expect(canvas.queryByText(area)).toBeNull();
    expect(canvas.queryByRole('link', { name: m.geography_view_map() })).toBeNull();
    expect(canvas.queryByText(/121\.5654/u)).toBeNull();
    expect(canvas.queryByLabelText(m.geo_subscription_area_link())).toBeNull();
    expect(canvas.queryByRole('button', { name: m.geo_subscription_resume() })).toBeNull();
  },
};
