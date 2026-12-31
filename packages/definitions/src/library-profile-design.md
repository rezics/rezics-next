# Library profile ABI

[Library and Collections](../../../docs/capabilities/library/README.md) owns product behavior.
[Library profile consumers](../../../docs/capabilities/library/profile-consumers.md) specifies acceptance and historical reads.

## Canonical immutable data

`Release.libraryProfiles?: Record<string, LibraryProfile>` is the sole immutable canonical registry. A registry key
must equal its object's `id`. `TypeDefinition.library?: { profileId: string }` is a closed reference, never an inline
profile. Intern each unique canonically labelled object once. Repeated identical declarations deduplicate;
conflicting semantic bodies or labels with the same ID reject. All references must resolve in the same release.
There is no numeric profile revision, second authority, mutable service or table.

Resolve the nearest whole source declaration during compilation, following the existing bounded ancestry rules.
A bridge with no declaration inherits. A nearer declaration replaces the entire profile, including absent fields
and empty lists: no field fallback, list union or runtime ancestry traversal. A declaration with only `id` is valid
and enables no state/progress/copy/import operations. A source annotation cannot be null, a scalar, an array, or an
empty object; there is no implicit suppression syntax. Older releases with neither registry nor references remain
valid, byte/digest stable, with no silently installed defaults. An optional empty registry is valid too.

## Exact closed output

All object members in this shape are exhaustive. Source uses the same nested shapes except that every `labels`
and `countForms` member is absent. Numeric strings must remain strings while parsing YAML/JSON; numeric bounds must reject without
coercion. JSON Schema, source validation and release semantic validation must agree, including recursive closure.

```ts
type Labels = { en: string } & Partial<Record<'de' | 'es' | 'fr' | 'ja' | 'ko' | 'zh-Hans' | 'zh-Hant', string>>;
type Id = string;
type Mode = 'scalar_amount' | 'cursor_position' | 'completed_units';
type LibraryProfile = {
  id: Id;
  entryStateSet?: {
    id: Id;
    states: { id: Id; labels: Labels; role?: 'planned' | 'active' | 'completed' | 'paused' | 'dropped' }[];
  };
  progress?: {
    allowed: {
      mode: Mode;
      units: {
        id: Id;
        labels: Labels;
        countForms?: Partial<
          Record<
            keyof Labels,
            { other: string; zero?: string; one?: string; two?: string; few?: string; many?: string }
          >
        >;
        dimension?: Id;
        minimum?: string;
        maximum?: string;
        precision?: number;
        totalPolicy?: 'optional' | 'required' | 'forbidden';
        identity: { kind: 'none' } | { kind: 'session_local' };
        structure: { kind: 'none' };
      }[];
    }[];
  };
  copies?: {
    kinds: { id: Id; labels: Labels; condition?: 'physical-v1'; statuses: { id: Id; labels: Labels }[] }[];
  };
  importSources?: { id: Id; mappingVersion: Id; recordKinds: Id[] }[];
};
```

Copy condition admission requires explicit `condition: 'physical-v1'` on the accepting released kind;
omission grants no capability, and unknown values or null are invalid. Compilation preserves authored admission
without inferring it from kind IDs or labels. Historical descriptors remain valid without this optional field.
Library owns the [condition vocabulary and field semantics](../../../docs/capabilities/library/copies.md#physical-copy-condition).

Use bounded ASCII data identifiers for profile/state-set/state/unit/dimension/copy-kind/status/source/mapping-version
and record-kind IDs: 1–64 characters, first `[a-z]`, remaining `[a-z0-9_.-]`. Match the entire string, including rejecting
a trailing newline (`^[a-z][a-z0-9_.-]{0,63}$` with an explicit entire-input check). This accommodates
`in_progress`, `game.playing`, `seed-tray.v2` and `v1.0`. Unit IDs and import record-kind
IDs are data, not backend enums or declarations that a provider/adapter exists. Import consumers still require an
implemented mapping for their supported record kinds; a new identifier alone enables nothing. There is no new
length cap or profile identifier grammar imposed on `acceptingType`, which is an existing real type identifier.

Labels are 1–80 Unicode code points. Exactly the eight launch locales are allowed, English is mandatory; each launch
leaf has all eight. Reject unknown locale keys, missing English, empty and oversized labels. Do not invent labels
on profiles, state sets, modes, import sources, identity or structure. Labels and semantic roles are not identifiers.

Each present state set has 1–64 states. There are 0–3 allowed modes, each with 1–32 units; 0–16 copy kinds, each with
1–64 statuses; 0–32 import sources, each with 1–16 record-kind IDs. Reject duplicate state IDs within a set, modes,
unit IDs within a mode, kind IDs, statuses within a kind, source IDs, and record kinds within a source. A unit may
appear under several modes with different metadata and labels. Status IDs may repeat in different kinds. Distinct
profiles may reuse vocabulary IDs; no global unit-name rules exist. Check missing/invalid registry references,
key/ID mismatch, hostile keys and unknown members at every nesting level, including descriptors and presentation.
Do not accept credentials, endpoints, executable configuration, conversions, grants or adapter enablement flags.

## Source and presentation homes

The annotation is a native YAML mapping, or an object in JSON schema input, never serialized JSON text in a scalar.
A minimal example in `catalogue/book.yaml` is:

```yaml
classes:
  ReadingBase:
    abstract: true
    annotations:
      library:
        id: book.reading
        entryStateSet:
          id: legacy-five
          states: [{ id: planned, role: planned }]
        progress:
          allowed:
            - mode: scalar_amount
              units:
                - id: page
                  minimum: '0'
                  maximum: '999999999999.999999'
                  totalPolicy: optional
                  identity: { kind: none }
                  structure: { kind: none }
        copies:
          kinds: [{ id: physical, statuses: [{ id: owned }] }]
        importSources: []
```

Labels live in the declaration's existing schema presentation group, for example
`presentation/book/en.yaml` under `libraryProfiles["book.reading"]`. The exhaustive leaf homes are:

```yaml
libraryProfiles:
  book.reading:
    states: { planned: Planned }
    units:
      scalar_amount: { page: page }
    copyKinds: { physical: physical }
    copyStatuses:
      physical: { owned: owned }
```

Only unit leaves additionally accept a closed `{ label: string, countForms }` object;
all other leaves remain strings. Each count-form object requires `other` and permits
`zero`, `one`, `two`, `few` and `many`, all 1–80 code points. It binds only to that
unit's locale in the optional released `countForms` map. Missing maps remain valid;
no locale's forms fall back to another locale. These are presentation metadata only,
excluded recursively from source declarations, with no effect on percent rendering,
numeric semantics, references or provenance. Launch data supplies forms for page,
chapter, episode, minute and volume; cooking currently declares minutes, and there
is no declared cooking/session count unit to invent.

`states[stateId]` labels the declared state's `labels[locale]`; `units[mode][unitId]` labels exactly that pair;
`copyKinds[kindId]` labels the kind; `copyStatuses[kindId][statusId]` labels that status in that kind. These four
optional maps are the only presentation members; maps for absent capabilities must be absent. An empty capability
may have an empty map. `units` is always mode-nested, including when only one mode is present. Thus scalar percent
and cursor percent have unambiguous independent homes. No `profile`, `stateSet` or `importSources` presentation leaf
exists. Unknown profiles, modes, units, kinds, states or statuses reject; misplaced/duplicate contributions reject.
English is required for every declared label leaf. Inheritance references the already labelled object; a child
cannot relabel it at a different home. Repeated source declarations in different schema groups may contribute only
canonically identical fully labelled objects. Conflicting labels reject just like conflicting semantic bodies.

## Progress meaning

Metadata belongs to a mode/unit pair. `dimension` is optional inert vocabulary: never conversion, arithmetic or a
unit-name compatibility rule. Bounds are nonnegative exact decimal strings, using the existing parser grammar:
`0` or a nonzero-leading sequence of at most 12 integer digits, optionally followed by a dot and 1–6 fractional
digits. No signs, whitespace, exponents or leading zeros. Compare digit strings exactly, padding fractions for
comparison, rather than converting to floating point. If both bounds are present require minimum <= maximum.
Optional `precision` is an integer 0–6; absence retains the parser's 12-integer/6-fraction acceptance, including
fractional pages/counts. No implicit precision zero or integer-only count rule is permitted.

`totalPolicy` is optional/required/forbidden. Absence means the algorithm's existing default: scalar optional,
cursor and completed sets forbidden. Cursor/completed explicit policies must be forbidden. Scalar bounds apply
to amount and a supplied total. They are not a percentage conversion or a fixed total. Percent is an ordinary unit
ID. Its bounds belong to the selected mode’s descriptor.

Scalar and cursor identity is exactly `{kind:'none'}`. Completed-unit identity is exactly
`{kind:'session_local'}`. Structure is exactly `{kind:'none'}` for all three modes. No provider, revision or extra
member is accepted. Completed sets are valid personal assertions of exact opaque keys scoped to a session, not
verified episodes/achievements or an ordinal range. A reread has a new session/keyspace. Existing bounds from
`services/kernel/src/library/progress.ts` are 1–128 ASCII characters `[A-Za-z0-9_.:~-]` per sparse key, at most
100 add/remove IDs combined per command, no duplicates or add/remove overlap, and 20,000 stored completed keys per
session. Sparse `{1,3,7}` stays sparse; cardinality is separate from decimal position/amount bounds. A cursor locator
retains the existing 1–256 character bound. Package tests prove descriptors/data, not execution of these algorithms.
A future provider-backed identity/structure needs a separately implemented and agreed kernel contract.

## Release provenance and lookup policy

```ts
type LibraryProfilePin = { provenance: 'profile'; releaseDigest: string; acceptingType: string; profileId: string };
```

`releaseDigest` contains `sha256:` followed by 64 lowercase hex digits. The accepting type and profile ID
are nonempty strings. Kernel records the actual type and its compiled reference at acceptance. On historical
reads, the stored release must resolve the same type to the exact profile ID. Missing release data or a
mismatched reference makes that meaning unavailable. The release itself contains no consumer pins or receipts.

Publish immutable bytes, then explicitly activate through Global expected-head CAS. A changed profile body or
label creates a new digest. Reusing an ID in a later release or rolling back activation leaves every previously
accepted fact attached to its original digest.

## Launch data and release cost

These eleven profiles support tracking. Keep work and edition or release distinct. Unrelated agent and concept
types remain absent. Each normal profile uses `libraryProfile` in the fixture helper: the five states and roles declared by the catalogue,
a primary scalar unit with minimum `0`, optional total, absent precision and no identity or structure.
Both book profiles also support [elapsed seconds and percent](../../../docs/capabilities/library/progress-measures.md#listening-and-percent).
The game work profile supports minutes and percent independently. A session can report both
120 minutes and 35%. Percent accepts 0 through 100 with up to two decimal places and no total.
A genre correction or a different default display unit leaves the session and its measures intact.
Copies are physical `{owned,disposed}` and digital `{owned}` personal assertions, and imports empty.

| Source            | Class            | Accepting type   | Profile ID           | Primary |
| ----------------- | ---------------- | ---------------- | -------------------- | ------- |
| book.yaml         | Work             | schema:Book      | book.reading         | page    |
| book.yaml         | Edition          | bf:Instance      | book.edition         | page    |
| anime.yaml        | TVSeries         | schema:TVSeries  | anime.series         | episode |
| anime.yaml        | TVSeason         | schema:TVSeason  | anime.season         | episode |
| anime.yaml        | Episode          | schema:Episode   | anime.episode        | minute  |
| anime.yaml        | Movie            | schema:Movie     | anime.film           | minute  |
| parts.yaml        | VideoWork        | rezics:VideoWork | video.work           | minute  |
| game.yaml         | VideoGame        | schema:VideoGame | game.playing         | minute  |
| game.yaml         | VideoGameRelease | wd:Q20631656     | game.release         | minute  |
| game.yaml         | GameAddOn        | wd:Q209163       | game.addon           | minute  |
| recipe.yaml       | Recipe           | schema:Recipe    | recipe.cooking       | minute  |

For copy-only types, `catalogue.copies` provides the shared physical and digital choices.
[MusicRelease](../catalogue/works.yaml) declares the full `music.release` profile to add
`physical-v1` only to its physical kind. These profiles supply no tracking state or progress unit.

Compilation touches bounded source ancestry, presentation data and each canonical registry object once, memoizing
nearest declarations. Runtime touches one type reference and one registry point, no account traversal. The complete
canonical release retains the existing limits: 4 MiB UTF-8, 1,024 types, 4,096 properties. Reject oversize bytes before
expensive semantic validation. The superseded per-inline-copy 16 KiB limit is not an additional profile cap: the
agreed 64/3x32/16x64/32x16 maxima and 80-code-point labels have an executable full-cardinality byte witness under the
actual release limit. The full-cardinality candidate with eight 80-code-point CJK labels at every label home is
2,435,593 canonical profile bytes (2,436,026 bytes in the minimal candidate release); this is byte accounting of
the proposed data, not a claim that the missing compiler/schema already accepts it. No cardinality or
complete-release limit is narrowed.

The expansion fixture uses `services/kernel/test/support/manifests.ts`: each of 10/100 manifests adds three types,
twelve properties, eight presentation files. Work/edition inherit from a structural abstract base; the agent does
not. Even manifests share one canonical profile ID; odd manifests introduce gardening `seed-tray.v2` units and
unique profiles with source/presentation only. Canonical byte delta charges each new registry key/object once and
each type's closed reference, including commas/colons/member names. Removing those members recovers the entire plain
baseline; existing bundled types, properties, contexts and filters stay equal. There is no wall-time benchmark,
per-vertical backend/table/deployment work or per-account catalogue copy.
