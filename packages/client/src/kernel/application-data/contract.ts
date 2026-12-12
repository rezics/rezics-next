import { Type, type Static } from 'typebox';
import { Value } from 'typebox/value';

/** Public portable values. A device binding, capability or third-party payload is never a record kind. */
export const applicationDataLimits = {
  records: 4096,
  bytes: 8 * 1024 * 1024,
  recordBytes: 192 * 1024,
  page: 50,
} as const;
export const applicationDataNamespace = 'launcher';
export const launcherShortcuts = ['ctrl-shift-space', 'ctrl-shift-f9', 'ctrl-shift-f10'] as const;

const closed = { additionalProperties: false } as const;
const choices = <const T extends readonly string[]>(values: T) =>
  Type.Unsafe<T[number]>(Type.Union(values.map((value) => Type.Literal(value))));
const unique = { uniqueItems: true } as const;
const facet = <const T extends readonly string[]>(values: T) =>
  Type.Optional(Type.Array(choices(values), { maxItems: values.length, ...unique }));
const gameKinds = ['minecraft', 'local', 'visual-novel'] as const;
const statuses = ['plan', 'reading', 'paused', 'completed', 'dropped'] as const;
const uuid = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const identifier = Type.String({ pattern: '^' + uuid + '$' });
const label = (maxLength: number, minLength = 1) =>
  Type.String({
    minLength,
    maxLength,
    pattern: '^[^\\u0000-\\u001f\\u007f\\u202a-\\u202e\\u2066-\\u2069]*$',
  });
const token = '[A-Za-z0-9][A-Za-z0-9._+-]{0,127}';
const artifactId = Type.String({ pattern: '^' + token + '$' });
const version = Type.String({ pattern: '^(?:' + token + ')?$' });
const provider = Type.String({
  maxLength: 128,
  pattern: '^(?:' + token + '|[a-z][a-z0-9-]{0,47}\\.[a-z][a-z0-9-]{0,47}/[a-z][a-z0-9_-]*)?$',
});

const filter = Type.Object(
  {
    query: Type.Optional(label(160, 0)),
    kinds: facet(gameKinds),
    loaders: facet(['vanilla', 'fabric', 'forge', 'neoforge']),
    setup: facet(['installed', 'unprepared']),
    history: facet(['played', 'unplayed']),
    reading: facet(statuses),
    favorite: Type.Optional(Type.Boolean()),
    linked: Type.Optional(Type.Boolean()),
    openSource: Type.Optional(Type.Boolean()),
  },
  closed,
);

// The local Library contract allows explicitly absent optional facets. On the wire they are omitted.
type Facets = Static<typeof filter>;
const collectionFilter = Type.Unsafe<{ [K in keyof Facets]?: Facets[K] | undefined }>(filter);

const artifact = Type.Object(
  {
    source: choices(['local', 'rezics', 'modrinth']),
    id: artifactId,
    releaseId: version,
    version,
    digest: Type.String({ pattern: '^[a-f0-9]{64}(?:[a-f0-9]{64})?$' }),
    enabled: Type.Boolean(),
    requires: Type.Array(artifactId, { maxItems: 64, ...unique }),
  },
  closed,
);

export const applicationDataSchemas = {
  settings: Type.Object(
    {
      overlay: Type.Optional(
        Type.Object(
          {
            enabled: Type.Boolean(),
            shortcut: choices(launcherShortcuts),
          },
          closed,
        ),
      ),
      favoriteExtensions: Type.Optional(
        Type.Array(Type.String({ pattern: '^[a-z][a-z0-9-]{0,47}\\.[a-z][a-z0-9-]{0,47}$', maxLength: 97 }), {
          maxItems: 100,
          ...unique,
        }),
      ),
    },
    closed,
  ),
  sources: Type.Object(
    {
      sources: Type.Array(
        Type.Union([
          Type.Object({ kind: Type.Literal('collection'), id: identifier }, closed),
          Type.Object({ kind: Type.Literal('shelf'), id: choices(['visual-novels', 'video-games']) }, closed),
        ]),
        { maxItems: 32, ...unique },
      ),
    },
    closed,
  ),
  profile: Type.Object(
    {
      label: label(80),
      kind: choices(gameKinds),
      subjectId: Type.Union([Type.String({ pattern: '^' + uuid.replaceAll('a-f', 'a-fA-F') + '$' }), Type.Null()]),
      edition: label(80, 0),
      patch: label(80, 0),
    },
    closed,
  ),
  journal: Type.Object(
    {
      status: choices(statuses),
      rating: Type.Union([Type.Integer({ minimum: 1, maximum: 10 }), Type.Null()]),
      routes: Type.Array(Type.Object({ name: label(120), completed: Type.Boolean() }, closed), { maxItems: 100 }),
      notes: Type.Union([Type.String({ maxLength: 16000, pattern: '^[^\\u0000]*$' }), Type.Null()]),
    },
    closed,
  ),
  collection: Type.Union([
    Type.Object(
      {
        title: label(80),
        mode: Type.Literal('manual'),
        members: Type.Array(identifier, { maxItems: 2048, ...unique }),
      },
      closed,
    ),
    Type.Object({ title: label(80), mode: Type.Literal('dynamic'), filter: collectionFilter }, closed),
  ]),
  mods: Type.Object(
    {
      game: provider,
      version,
      loader: provider,
      loaderVersion: version,
      artifacts: Type.Array(artifact, { maxItems: 512 }),
    },
    closed,
  ),
} as const;

export type ApplicationDataKind = keyof typeof applicationDataSchemas;
export type ApplicationDataValues = { [K in ApplicationDataKind]: Static<(typeof applicationDataSchemas)[K]> };
export type LauncherPreferences = ApplicationDataValues['settings'];
export type ApplicationDataKey<K extends ApplicationDataKind = ApplicationDataKind> = { kind: K; id: string };
export type ApplicationDataRecord<K extends ApplicationDataKind = ApplicationDataKind> = ApplicationDataKey<K> & {
  value: ApplicationDataValues[K] | null;
  revision: number;
  generation: number;
};
export type ApplicationDataPage = {
  items: ApplicationDataRecord[];
  cursor: string;
  hasMore: boolean;
  generation: number;
  writable: boolean;
};

export const applicationDataKeySchema = Type.Union([
  Type.Object({ kind: choices(['settings', 'sources']), id: Type.Literal('default') }, closed),
  Type.Object({ kind: choices(['profile', 'journal', 'collection', 'mods']), id: identifier }, closed),
]);

export function isApplicationDataKey(value: unknown): value is ApplicationDataKey {
  return Value.Check(applicationDataKeySchema, value);
}

function portableLabel(text: string) {
  return text.isWellFormed() && !/(?:[a-z]:[\\/]|\\\\|(?:^|\s)(?:\/|~\/|\.\.?[\\/])|:\/\/)/iu.test(text);
}

function validFields(kind: ApplicationDataKind, value: unknown) {
  switch (kind) {
    case 'profile': {
      const { label, edition, patch } = value as ApplicationDataValues['profile'];
      return !!label.trim() && [label, edition, patch].every(portableLabel);
    }
    case 'collection': {
      const item = value as ApplicationDataValues['collection'];
      return (
        !!item.title.trim() &&
        portableLabel(item.title) &&
        (item.mode === 'manual' || portableLabel(item.filter.query ?? ''))
      );
    }
    case 'journal': {
      const { routes, notes } = value as ApplicationDataValues['journal'];
      const names = routes.map(({ name }) => name.trim().normalize().toLowerCase());
      return (
        (notes === null || (notes.length <= 16000 && notes.isWellFormed())) &&
        routes.every(({ name }) => !!name.trim() && name.length <= 120 && name.isWellFormed()) &&
        new Set(names).size === names.length
      );
    }
    case 'mods': {
      const { artifacts } = value as ApplicationDataValues['mods'];
      return (
        new Set(artifacts.map(({ id }) => id)).size === artifacts.length &&
        artifacts.every(({ id, requires }) => !requires.includes(id))
      );
    }
    default:
      return true;
  }
}

export function isApplicationDataValue<K extends ApplicationDataKind>(
  kind: K,
  value: unknown,
): value is ApplicationDataValues[K] {
  if (
    typeof kind !== 'string' ||
    !Object.hasOwn(applicationDataSchemas, kind) ||
    value === null ||
    typeof value !== 'object' ||
    (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
    !Value.Check(applicationDataSchemas[kind], value) ||
    !validFields(kind, value)
  )
    return false;
  return new TextEncoder().encode(JSON.stringify(value)).byteLength <= applicationDataLimits.recordBytes;
}

export function isLauncherPreferences(value: unknown): value is LauncherPreferences {
  return isApplicationDataValue('settings', value);
}
