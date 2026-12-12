import type { Meta, StoryObj } from '@storybook/react-vite';
import { createMemoryHistory } from '@tanstack/react-router';
import { useCallback, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  geoAddress,
  geoSearch,
  parseGeoBox,
  type GeoQuery,
  type GeoReaderPort,
  type GeoRow,
  type GeoSearch,
} from '../../features/geography/model';
import { LoadingFeedbackProvider } from '@rezics/ui/loading-feedback';
import { layerLabel } from '../../features/geography/results';
import { GeographyWorkspace } from '../../features/geography/workspace';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import { PatternStory } from '../page';

const cityId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
const citySubject = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
const venueId = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
const venueSubject = '0192f3a0-6c1e-7b2a-9d4e-000000000004';
const areaSubject = '0192f3a0-6c1e-7b2a-9d4e-000000000005';
const cityLabel = 'Taipei';
const venueLabel = 'Taipei Music Center';
const cityResult = /^Taipei\b(?! Music Center)/u;
const venueResult = /^Taipei Music Center\b/u;
const position = { lon: 121.56, lat: 25.06, z: 10 };
const initialAddress = geoAddress(position, 'en');
const deviceCoordinates = { longitude: 121.503125, latitude: 25.036842 };

const rows: readonly GeoRow[] = [
  {
    id: cityId,
    subjectId: citySubject,
    label: cityLabel,
    kind: 'cities',
    geometry: { type: 'Point', coordinates: [121.55, 25.04] },
  },
  {
    id: venueId,
    subjectId: venueSubject,
    label: venueLabel,
    kind: 'places',
    description: 'Concert hall, exhibition space and outdoor plaza in Nangang District.',
    geometry: { type: 'Point', coordinates: [121.59, 25.05] },
  },
];

function insideVisibleWindow(row: GeoRow, window: GeoQuery['window']): boolean {
  if (window.kind !== 'viewport' || row.geometry.type !== 'Point') return true;
  const [west, south, east, north] = window.bbox;
  const [longitude = 0, latitude = 0] = row.geometry.coordinates;
  const longitudeFits = west < east ? longitude >= west && longitude <= east : longitude >= west || longitude <= east;
  return longitudeFits && latitude >= south && latitude <= north;
}

type Reader = 'with-grant' | 'without-grant';
type GeographyStoryControls = {
  getAddress: () => string;
  goBack: () => void;
  replaceReader: (reader: Reader) => void;
  reviseVenue: () => void;
  revoke: () => void;
  queries: GeoQuery[];
  denyCount: () => number;
  delay: () => () => void;
};
const storyControls = new WeakMap<HTMLElement, GeographyStoryControls>();

function GeographyExample({ paged = false }: { paged?: boolean }) {
  const [history] = useState(() => createMemoryHistory({ initialEntries: [initialAddress] }));
  const href = useSyncExternalStore(history.subscribe, () => history.location.href);
  const [reader, setReader] = useState<Reader>('with-grant');
  const [denied, setDenied] = useState(false);
  const gate = useRef({ granted: true, denies: 0 });
  const venueVersion = useRef(venueId);
  const failContinuation = useRef(paged);
  const hold = useRef<Promise<void> | undefined>(undefined);
  const queries = useRef<GeoQuery[]>([]);
  const deny = useCallback(() => {
    gate.current.denies++;
    setDenied(true);
  }, []);
  const [port] = useState<GeoReaderPort>(() => ({
    basemap: async () => ({
      version: 8,
      sources: {},
      layers: [{ id: 'field', type: 'background', paint: { 'background-color': '#e5ece6' } }],
    }),
    async query(query) {
      queries.current.push(query);
      if (hold.current) await hold.current;
      if (!gate.current.granted) return { state: 'denied' };
      if (query.cursor && failContinuation.current) {
        failContinuation.current = false;
        return { state: 'unavailable' };
      }
      const { layer, subject, q } = query.search;
      const items = rows.filter(
        (row) =>
          (!layer || layer === 'all' || row.kind === layer) &&
          (!subject || row.subjectId === subject) &&
          (!q || row.label.toLowerCase().includes(q.toLowerCase())) &&
          insideVisibleWindow(row, query.window),
      );
      const slice = !paged ? items : query.cursor ? items.slice(1) : items.slice(0, 1);
      return {
        state: 'ready',
        data: {
          items: slice.map((row) => (row.subjectId === venueSubject ? { ...row, id: venueVersion.current } : row)),
          next: paged && !query.cursor && items.length > 1 ? 'second' : null,
        },
      };
    },
    async details(row) {
      if (!gate.current.granted) return { state: 'denied' };
      if (row.subjectId === venueSubject) {
        return {
          state: 'ready',
          data: {
            areas: [{ subjectId: citySubject, label: cityLabel }],
            sources: [{ label: 'Venue directory', href: 'https://example.org/venue' }],
          },
        };
      }
      return {
        state: 'ready',
        data: {
          areas: [{ subjectId: areaSubject, label: 'Taipei City' }],
          sources: [{ label: 'City source record', href: 'https://example.org/city' }],
        },
      };
    },
  }));
  const url = new URL(href, 'https://geography.example');
  const openDestination = (event: MouseEvent) => {
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    const destination = link && new URL(link.getAttribute('href') ?? '', url);
    if (!destination || destination.origin !== url.origin) return;
    if (!destination.pathname.includes('/subjects/') && !destination.pathname.endsWith('/geography/subscriptions'))
      return;
    event.preventDefault();
    history.push(destination.pathname + destination.search + destination.hash);
  };
  const writeSearch = (search: GeoSearch, replace = false) => {
    const address = geoAddress(search, 'en');
    if (address !== href) history[replace ? 'replace' : 'push'](address);
  };

  return (
    <div
      data-geography-story
      onClickCapture={openDestination}
      ref={(node) => {
        if (!node) return;
        storyControls.set(node, {
          getAddress: () => history.location.href,
          goBack: () => history.back(),
          reviseVenue: () => {
            venueVersion.current = '0192f3a0-6c1e-7b2a-9d4e-000000000006';
          },
          replaceReader: (next) => {
            gate.current.granted = next === 'with-grant';
            setReader(next);
            setDenied(false);
          },
          revoke: () => {
            gate.current.granted = false;
          },
          queries: queries.current,
          denyCount: () => gate.current.denies,
          delay: () => {
            const gate = Promise.withResolvers<void>();
            hold.current = gate.promise;
            return () => {
              hold.current = undefined;
              gate.resolve();
            };
          },
        });
      }}
    >
      {url.pathname.endsWith('/geography/subscriptions') ? (
        <main>
          <h1>{m.geo_subscription_heading()}</h1>
          <p>{url.searchParams.get('area')}</p>
        </main>
      ) : url.pathname.includes('/subjects/') ? (
        <main>
          <h1>{url.pathname.includes(citySubject) ? cityLabel : venueLabel}</h1>
        </main>
      ) : reader === 'with-grant' && !denied ? (
        <GeographyWorkspace
          search={geoSearch(parseSearch(url.search))}
          onSearch={writeSearch}
          port={port}
          onDenied={deny}
        />
      ) : (
        <main>
          <p role="status">Geography access ended.</p>
        </main>
      )}
    </div>
  );
}

const meta = {
  title: 'Geography/Map and list',
  id: 'pages-geography-workspace',
  component: GeographyExample,
  globals: { locale: 'en' },
  decorators: [
    (Story) => (
      <PatternStory visitor="Signed In" path="/geography">
        <LoadingFeedbackProvider label={m.geography_loading_results()}>
          <Story />
        </LoadingFeedbackProvider>
      </PatternStory>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'The shared workspace uses illustrative Taipei records, a local background style, and a controllable reader port.',
      },
    },
  },
} satisfies Meta<typeof GeographyExample>;
export default meta;
type Story = StoryObj<typeof meta>;

function activeControls(canvasElement: HTMLElement): GeographyStoryControls {
  const root = canvasElement.querySelector<HTMLElement>('[data-geography-story]');
  const controls = root && storyControls.get(root);
  if (!controls) throw new Error('The geography story did not mount its controls.');
  return controls;
}

async function mapContains(canvas: ReturnType<typeof within>, count: number) {
  const map = await canvas.findByRole('group', { name: m.geography_map() });
  await waitFor(
    () => {
      expect(map).toHaveAttribute('data-geo-map', 'ready');
      expect(map).toHaveAttribute('data-feature-count', String(count));
    },
    { timeout: 10_000 },
  );
  return map;
}

async function changeLayer(canvas: ReturnType<typeof within>, layer: GeoSearch['layer']) {
  const trigger = canvas.getByRole('combobox', { name: m.geography_layers() });
  await userEvent.click(trigger);
  const option = await within(trigger.ownerDocument.body).findByRole('option', {
    name: layerLabel(layer ?? 'all', 'en'),
  });
  await userEvent.click(option);
}

async function openSources(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByText(m.rwgeoarea_sources({ place: cityLabel }), { selector: 'summary' }));
  return canvas.findByRole('link', { name: 'City source record' });
}

function installDeviceLocation() {
  const previous = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  let pending: PositionCallback | undefined;
  let requests = 0;
  const getCurrentPosition: Geolocation['getCurrentPosition'] = (callback) => {
    requests++;
    pending = callback;
  };
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition } });
  return {
    readCount: () => requests,
    supplyPosition: () => {
      if (!pending) throw new Error('No requested device position is waiting.');
      const callback = pending;
      pending = undefined;
      const coordinates = {
        ...deviceCoordinates,
        accuracy: 16,
        altitude: null,
        altitudeAccuracy: null,
        heading: null,
        speed: null,
      };
      const timestamp = Date.now();
      callback({
        coords: { ...coordinates, toJSON: () => coordinates },
        timestamp,
        toJSON: () => ({ coords: coordinates, timestamp }),
      });
    },
    restore: () => {
      if (previous) Object.defineProperty(navigator, 'geolocation', previous);
      else Reflect.deleteProperty(navigator, 'geolocation');
    },
  };
}

let copiedAddress: string | undefined;

export const BrowseAndReturn: Story = {
  beforeEach: () => {
    const previous = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    copiedAddress = undefined;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          copiedAddress = value;
        },
      },
    });
    return () => {
      if (previous) Object.defineProperty(navigator, 'clipboard', previous);
      else Reflect.deleteProperty(navigator, 'clipboard');
      copiedAddress = undefined;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.geography_title() });
    const controls = activeControls(canvasElement);
    await canvas.findByRole('button', { name: venueResult });
    const map = await mapContains(canvas, 2);
    await changeLayer(canvas, 'cities');
    await canvas.findByRole('button', { name: cityResult });
    await waitFor(() => expect(canvas.queryByRole('button', { name: venueResult })).toBeNull());
    await mapContains(canvas, 1);
    expect(controls.queries.at(-1)?.search.layer).toBe('cities');

    const readsBeforeZoom = controls.queries.length;
    const zoom = within(map).getByRole('button', { name: m.geography_zoom_in() });
    zoom.focus();
    await expect(zoom).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const currentSearch = () =>
      geoSearch(parseSearch(new URL(controls.getAddress(), 'https://geography.example').search));
    await waitFor(() => expect(currentSearch().z).toBeGreaterThan(position.z));
    expect(controls.queries).toHaveLength(readsBeforeZoom);
    const searchArea = await canvas.findByRole('button', { name: m.geography_search_area() });
    await waitFor(() => expect(searchArea).toBeEnabled());
    await userEvent.click(searchArea);
    await waitFor(() => {
      const current = currentSearch();
      expect(current.bounds).toBeDefined();
      expect(controls.queries.at(-1)?.window).toEqual({ kind: 'viewport', bbox: parseGeoBox(current.bounds) });
    });
    await mapContains(canvas, 1);

    const document = canvasElement.ownerDocument;
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    const readsBeforeSelection = controls.queries.length;
    (await canvas.findByRole('button', { name: cityResult })).focus();
    await userEvent.keyboard('{Enter}');
    await expect(await openSources(canvas)).toBeVisible();
    expect(currentSearch().selected).toBe(cityId);
    expect(controls.queries).toHaveLength(readsBeforeSelection);
    const directions = canvas.getByRole<HTMLAnchorElement>('link', { name: m.geography_directions() });
    expect(new URL(directions.href).searchParams.get('to')).toBe('25.04,121.55');
    const visit = controls.getAddress();
    await userEvent.click(await canvas.findByRole('button', { name: m.geography_view_area() }));
    await waitFor(() => expect(controls.queries.at(-1)?.search.area).toBe(citySubject));
    const follow = await canvas.findByRole('link', { name: m.rw_geography_follow() });
    expect(follow).toHaveAccessibleDescription(m.geo_subscription_fixed_area() + ' ' + cityLabel);
    await waitFor(() => expect(follow).toHaveFocus());
    expect(follow.getAttribute('href')).toContain('area=' + citySubject);
    expect(currentSearch()).toEqual({ area: citySubject });
    controls.goBack();
    await openSources(canvas);
    expect(controls.getAddress()).toBe(visit);
    await userEvent.click(canvas.getByRole('button', { name: m.geography_copy_link() }));
    await waitFor(() => expect(copiedAddress).toBe(new URL(visit, window.location.origin).href));
    const destination = await canvas.findByRole('link', { name: m.geography_open_subject() });
    expect(destination.getAttribute('href')).toContain(citySubject);
    destination.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { name: cityLabel });
    controls.goBack();
    await canvas.findByRole('heading', { name: m.geography_title() });
    expect(controls.getAddress()).toBe(visit);
    await mapContains(canvas, 1);
    expect(canvas.getByRole('button', { name: cityResult, pressed: true })).toHaveFocus();
  },
};

export const RetryNextPage: Story = {
  args: { paged: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = activeControls(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.geography_next() }));
    await canvas.findByText(m.geography_results_failed());
    const failedVisit = controls.getAddress();
    const failedPage = controls.queries.at(-1);
    expect(failedPage?.cursor).toBe('second');
    await userEvent.click(canvas.getByRole('button', { name: m.geography_retry() }));
    await canvas.findByRole('button', { name: venueResult });
    expect(controls.getAddress()).toBe(failedVisit);
    expect(controls.queries.at(-1)).toEqual(failedPage);
    await userEvent.click(canvas.getByRole('button', { name: m.geography_previous() }));
    await canvas.findByRole('button', { name: cityResult });
    expect(controls.queries.at(-1)?.cursor).toBeUndefined();
  },
};

export const FollowAreaFromVenue: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = activeControls(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: venueResult }));
    await userEvent.click(await canvas.findByRole('button', { name: cityLabel }));
    const follow = await canvas.findByRole('link', { name: m.rw_geography_follow() });
    await userEvent.click(await canvas.findByRole('button', { name: venueResult }));
    const sources = m.rwgeoarea_sources({ place: venueLabel });
    await userEvent.click(await canvas.findByText(sources, { selector: 'summary' }));
    expect(await canvas.findByRole('link', { name: 'Venue directory' })).toHaveAttribute(
      'href',
      'https://example.org/venue',
    );
    expect(follow).toHaveAccessibleDescription(m.geo_subscription_fixed_area() + ' ' + cityLabel);
    const visit = controls.getAddress();
    expect(visit).toContain('selected=' + venueId);
    await userEvent.click(follow);
    await canvas.findByRole('heading', { name: m.geo_subscription_heading() });
    expect(canvas.getByText(citySubject)).toBeVisible();
    controls.goBack();
    const restored = await canvas.findByRole('button', { name: venueResult, pressed: true });
    await waitFor(() => expect(restored).toHaveFocus());
    expect(controls.getAddress()).toBe(visit);
    await canvas.findByText(sources, { selector: 'summary' });
    await userEvent.click(canvas.getByRole('link', { name: m.geography_open_subject() }));
    await canvas.findByRole('heading', { name: venueLabel });
    controls.reviseVenue();
    controls.goBack();
    await canvas.findByText(m.rwgeoarea_missing());
    expect(canvas.getByRole('button', { name: venueResult, pressed: false })).toBeVisible();
    expect(canvas.getByRole('button', { name: cityResult, pressed: false })).toBeVisible();
    expect(canvas.queryByRole('link', { name: m.geography_open_subject() })).toBeNull();
    expect(canvas.queryByText(sources)).toBeNull();
    await changeLayer(canvas, 'places');
    await mapContains(canvas, 1);
    expect(canvas.queryByRole('button', { name: cityResult })).toBeNull();
    await waitFor(() =>
      expect(canvas.getByRole('link', { name: m.rw_geography_follow() })).toHaveAccessibleDescription(
        m.geo_subscription_fixed_area() + ' ' + cityLabel,
      ),
    );
    const root = canvasElement.ownerDocument.documentElement;
    expect(root.scrollWidth).toBeLessThanOrEqual(root.clientWidth);
  },
};

async function nearbyDevice(canvas: ReturnType<typeof within>) {
  const summary = await canvas.findByText(m.geography_nearby(), { selector: 'summary' });
  const nearby = summary.closest('details');
  if (!nearby) throw new Error('Missing nearby disclosure.');
  if (!nearby.open) await userEvent.click(summary);
  return within(nearby).findByRole('button', { name: m.geography_device_location() });
}

let activeDevice: ReturnType<typeof installDeviceLocation> | undefined;

export const DeviceLocationAndAccess: Story = {
  beforeEach: () => {
    const device = installDeviceLocation();
    activeDevice = device;
    return () => {
      device.restore();
      if (activeDevice === device) activeDevice = undefined;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.geography_title() });
    const device = activeDevice;
    if (!device) throw new Error('The illustrative device position provider was not installed.');
    const controls = activeControls(canvasElement);
    await mapContains(canvas, 2);
    const useDevice = await nearbyDevice(canvas);
    expect(useDevice).toHaveAccessibleDescription(m.rw_geography_privacy());
    expect(device.readCount()).toBe(0);
    const before = controls.getAddress();
    await userEvent.click(useDevice);
    expect(device.readCount()).toBe(1);
    device.supplyPosition();
    await waitFor(() =>
      expect(controls.queries.at(-1)?.window).toMatchObject({
        kind: 'radius',
        center: [deviceCoordinates.longitude, deviceCoordinates.latitude],
      }),
    );
    expect(controls.getAddress()).toBe(before);
    await waitFor(() => expect(canvas.getByRole('button', { name: m.geography_copy_link() })).toBeDisabled());
    await userEvent.click(await canvas.findByRole('button', { name: cityResult }));
    await canvas.findByRole('button', { name: cityResult, pressed: true });
    expect(controls.getAddress()).toBe(before);
    const repeat = await nearbyDevice(canvas);
    await waitFor(() => expect(repeat).toBeEnabled());

    await userEvent.click(repeat);
    expect(device.readCount()).toBe(2);
    const queriesBeforeAccountChange = controls.queries.length;
    controls.replaceReader('without-grant');
    await canvas.findByText('Geography access ended.');
    device.supplyPosition();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(controls.queries).toHaveLength(queriesBeforeAccountChange);
    expect(canvas.queryByRole('group', { name: m.geography_map() })).toBeNull();

    controls.replaceReader('with-grant');
    await canvas.findByRole('heading', { name: m.geography_title() });
    await mapContains(canvas, 2);
    expect(controls.queries.at(-1)?.window.kind).toBe('viewport');
    controls.revoke();
    await changeLayer(canvas, 'cities');
    await canvas.findByText('Geography access ended.');
    expect(controls.denyCount()).toBe(1);
    expect(canvas.queryByRole('group', { name: m.geography_map() })).toBeNull();
    expect(canvas.queryByRole('button', { name: cityResult })).toBeNull();
  },
};

export const UpdateWhileReading: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = activeControls(canvasElement);
    await canvas.findByRole('button', { name: venueResult });
    const release = controls.delay();
    try {
      await changeLayer(canvas, 'cities');
      await canvas.findByRole('progressbar');
      expect(canvas.getByText(venueLabel)).toBeVisible();
      expect(canvas.getByText(m.rw_geography_updating())).toBeVisible();
    } finally {
      release();
    }
    await waitFor(() => expect(canvas.queryByText(venueLabel)).toBeNull());
    expect(canvas.queryByRole('progressbar')).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.rw_geography_tools() }));
    const body = within(canvasElement.ownerDocument.body);
    await body.findByText(m.geo_annotations_title());
    expect(body.queryByText(m.geography_adoptable())).toBeNull();
    await userEvent.keyboard('{Escape}');
  },
};
