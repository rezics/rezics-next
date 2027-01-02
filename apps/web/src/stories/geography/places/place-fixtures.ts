import type { GeoQuery, GeoReaderPort, GeoRow } from '../../../features/geography/model';
import type { GeoSubscription } from '../../../geo-subscriptions/contract';
import type { SubscriptionPort } from '../../../geo-subscriptions/page';

export const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
export const viewer = id(20);

export const cityId = id(1);
export const citySubject = id(2);
export const venueId = id(3);
export const venueSubject = id(4);
const areaSubject = id(5);
export const cityLabel = 'Taipei';
export const venueLabel = 'Taipei Music Center';

const rows: readonly GeoRow[] = [
  {
    id: cityId,
    subjectId: citySubject,
    label: cityLabel,
    kind: 'cities',
    accuracyMeters: null,
    geometry: { type: 'Point', coordinates: [121.55, 25.04] },
  },
  {
    id: venueId,
    subjectId: venueSubject,
    label: venueLabel,
    kind: 'places',
    accuracyMeters: 15,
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

function searchRows(rows: readonly GeoRow[], query: GeoQuery) {
  const { layer, subject, q } = query.search;
  const items = rows.filter(
    (row) =>
      (!layer || layer === 'all' || row.kind === layer) &&
      (!subject || row.subjectId === subject) &&
      (!q || row.label.toLowerCase().includes(q.toLowerCase())) &&
      insideVisibleWindow(row, query.window),
  );
  const window = query.window;
  if (window.kind === 'radius') {
    const [lon, lat] = window.center;
    // Local distances for illustrative points.
    const nearby = items.flatMap((row) => {
      if (row.geometry.type !== 'Point') return [];
      const [x = 0, y = 0] = row.geometry.coordinates;
      const distanceMeters = Math.round(111_195 * Math.hypot((x - lon) * Math.cos((lat * Math.PI) / 180), y - lat));
      return distanceMeters <= window.radiusMeters ? [{ ...row, distanceMeters }] : [];
    });
    nearby.sort((a, b) => a.distanceMeters - b.distanceMeters);
    return { state: 'ready' as const, data: { items: nearby, next: null } };
  }
  return { state: 'ready' as const, data: { items, next: null } };
}

export const mapFixture: GeoReaderPort = {
  basemap: async () => ({
    version: 8,
    sources: {},
    layers: [{ id: 'field', type: 'background', paint: { 'background-color': '#e5ece6' } }],
  }),
  async query(query) {
    return searchRows(rows, query);
  },
  async details(row) {
    if (row.subjectId === venueSubject) {
      return {
        state: 'ready',
        data: {
          address: ['Nangang District', 'Taipei'],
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
};

const secondArea = citySubject.replace('6c1e', '6c2e');
const westVenue: GeoRow = {
  subjectId: id(30),
  id: id(31),
  label: venueLabel,
  kind: 'places',
  accuracyMeters: null,
  geometry: { type: 'Point', coordinates: [121.52, 25.07] },
};

export const namesakeFixture: GeoReaderPort = {
  ...mapFixture,
  async query(query) {
    const { subject, area } = query.search;
    if (subject === secondArea) return searchRows([{ ...rows[0]!, subjectId: secondArea, id: id(32) }], query);
    return searchRows(area === secondArea ? [rows[1]!] : [...rows, westVenue], query);
  },
  async details(row, signal) {
    if (row.subjectId === westVenue.subjectId)
      return { state: 'ready', data: { address: ['West bank'], areas: [], sources: [] } };
    if (row.subjectId !== venueSubject) return mapFixture.details(row, signal);
    return {
      state: 'ready',
      data: {
        address: ['East bank', cityLabel],
        areas: [
          { subjectId: citySubject, label: cityLabel, description: 'Central district' },
          { subjectId: secondArea, label: cityLabel, description: 'Metropolitan region' },
        ],
        sources: [{ label: 'Venue directory', href: 'https://example.org/venue' }],
      },
    };
  },
};

const saved: GeoSubscription = {
  id: id(14),
  revision: 2,
  state: 'paused',
  condition: { kind: 'radius', center: [121.5654, 25.033], radiusMeters: 1500 },
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-05T10:00:00Z',
  enrolledAt: null,
};

export function subscriptionFixture({
  pointOnly = false,
  populated = false,
  uncertainPause = false,
  conflictingRadius = false,
  failDetail = false,
} = {}) {
  let rows: GeoSubscription[] = [saved];
  if (populated)
    rows.unshift(
      { ...saved, id: id(21), state: 'active', condition: { kind: 'area', areaSubjectId: citySubject } },
      { ...saved, id: id(22), condition: { kind: 'area', areaSubjectId: areaSubject } },
    );
  let pending: string | undefined;
  const read = () => ({ kind: 'ready' as const, accountId: viewer, csrfToken: 'illustrative', subscriptions: rows });
  const port: SubscriptionPort = {
    async areas(_, __, ids) {
      if (!ids.includes(citySubject)) return new Map();
      const city = {
        id: citySubject,
        title: cityLabel,
        boundary: !pointOnly,
        center: pointOnly ? ([121.55, 25.04] as [number, number]) : undefined,
      };
      return new Map([[citySubject, city]]);
    },
    async list() {
      return read();
    },
    async detail(_, itemId) {
      if (failDetail) {
        failDetail = false;
        return { kind: 'unavailable' };
      }
      const subscription = rows.find((row) => row.id === itemId);
      return subscription ? { kind: 'ready', subscription } : { kind: 'gone' };
    },
    async write(_, __, { command, key }) {
      if (
        pointOnly &&
        'condition' in command &&
        command.condition.kind === 'area' &&
        command.condition.areaSubjectId === citySubject
      )
        return { kind: 'area_unavailable' };
      if (
        conflictingRadius &&
        command.kind === 'edit' &&
        command.id === saved.id &&
        saved.condition.kind === 'radius'
      ) {
        conflictingRadius = false;
        rows = [{ ...saved, revision: saved.revision + 1, condition: { ...saved.condition, radiusMeters: 2250 } }];
        return { kind: 'conflict' };
      }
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
  return {
    get initial() {
      return read();
    },
    port,
  };
}

const walks = ['Alder', 'Birch', 'Cedar', 'Elm', 'Juniper', 'Willow'];
const landmarks = ['Reading room', 'Gallery', 'Archive', 'Pavilion', 'Workshop', 'Garden'];
const stops: GeoRow[] = walks.flatMap((walk, line) =>
  landmarks.map((name, index) => {
    const n = line * landmarks.length + index;
    const angle = n * 2.4;
    const km = 0.14 + n / 10;
    return {
      id: id(100 + n),
      subjectId: id(200 + n),
      kind: 'places' as const,
      label: walk + ' ' + name,
      geometry: {
        type: 'Point' as const,
        coordinates: [121.56 + (Math.cos(angle) * km) / 101, 25.06 + (Math.sin(angle) * km) / 111] as [number, number],
      },
      accuracyMeters: null,
    };
  }),
);

// The city stream ends on page one. The matching boundary and last point are in the second window.
export const lateArea = { id: id(500), title: 'Park District', boundary: true, center: undefined };
const district: GeoRow = {
  id: id(501),
  subjectId: lateArea.id,
  label: lateArea.title,
  kind: 'areas',
  areaBoundary: true,
  accuracyMeters: null,
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [121.5, 25],
        [121.6, 25],
        [121.6, 25.1],
        [121.5, 25],
      ],
    ],
  },
};
const placeChoices: GeoRow[] = [
  { ...rows[0]!, label: 'Park City' },
  ...stops.map((row) => ({ ...row, kind: 'areas' as const, label: 'Park ' + row.label })),
  district,
];

export const subscriptionChoices: GeoReaderPort['query'] = async (query) => {
  const { items } = searchRows(placeChoices, query).data;
  const next = 'further-' + (query.search.layer ?? 'places');
  if (query.cursor && query.cursor !== next) return { state: 'unavailable', restart: true };
  return {
    state: 'ready',
    data: {
      items: query.cursor ? items.slice(30) : items.slice(0, 30),
      next: items.length > 30 && !query.cursor ? next : null,
    },
  };
};

export type NearbyExample = 'retry' | 'expired' | 'denied';

export function nearbyFixture(interruption: NearbyExample): GeoReaderPort {
  let original: string | undefined;
  let interrupted = false;
  return {
    ...mapFixture,
    async query(query, signal) {
      if (query.window.kind !== 'radius') return mapFixture.query(query, signal);
      const key = JSON.stringify([query.search, query.window]);
      const { items } = searchRows(stops, query).data;
      if (!query.cursor) {
        original = key;
        return { state: 'ready', data: { items: items.slice(0, 30), next: items.length > 30 ? 'more-stops' : null } };
      }
      if (key !== original || query.cursor !== 'more-stops') return { state: 'unavailable', restart: true };
      if (!interrupted) {
        interrupted = true;
        if (interruption === 'denied') return { state: 'denied' };
        if (interruption === 'expired') return { state: 'unavailable', restart: true };
        return { state: 'unavailable' };
      }
      return { state: 'ready', data: { items: items.slice(30), next: null } };
    },
    async details(row, signal) {
      if (!stops.some((stop) => stop.id === row.id)) return mapFixture.details(row, signal);
      return { state: 'ready', data: { areas: [], sources: [{ label: row.label + ' survey' }] } };
    },
  };
}
