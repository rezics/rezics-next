# Validate a document or Zone starter

[Composition](README.md)

Use [`validateComposition`](src/validate.ts) for a page and [`validateProfile`](profiles.md#profile-validation)
for a set of templates. Check limits before trusting any nested node. Schema validation alone cannot
establish read cost, unique IDs or the selected view.

## Limits

`validateComposition` is pure, does not mutate its input, and does not throw on parsed JSON.
Publication validates the document once. Each later read uses the admitted document.

| Limit                         | Maximum      | Pointer                       |
| ----------------------------- | ------------ | ----------------------------- |
| RFC 8785 canonical UTF-8 JSON | 65,536 bytes | `""`                          |
| Nodes in the document         | 256          | `/content`                    |
| Node depth                    | 8            | the first node past the limit |
| Distinct page reads           | 16           | `/content`                    |
| Page read cost                | 128          | `/content`                    |

A node in `content` has depth 1. A child in a slot adds one level to its parent’s depth. Size is
checked first. A document over the node budget returns only the node limit, including when it
is also too deep. A document inside that budget and past the depth limit returns only that
depth violation.
When no other violation exists, validation plans reads with the placeholder subject
`00000000-0000-8000-8000-000000000000`. More than 16 distinct reads, or a sum of their costs
over 128, returns only `{ pointer: '/content', code: 'limit' }`. Validation checks all reachable tab choices, including inactive lists.

Integer and Number values that meet their numeric type requirements but exceed inclusive or exclusive
bounds produce `limit` at the value's pointer (HTTP `out_of_range`). Wrong types, fractional Integer
values and nonfinite numbers remain `invalid` (HTTP `invalid_format`); validation never coerces values.

A paged list’s raw `limit` is checked before the clamp to twelve. For example, a `TypeList`
with `paged: true` and `limit: 30` fails with `limit` at `/content/0/props/limit`.
[Public-entry cases](test/public-entry.test.ts) cover this ordering and rejection of executable `javascript:` links.

## Safety

Every string a registry admits is one of:

- `plainText({ maxLength })`: no control character other than tab and newline, and no `<`
  followed by an ASCII letter, `/`, `!` or `?` (`3 < 4` is text; `<b>` is not);
- `href()`: at most 2,048 characters. A site path starts with `/`, the next character is not
  `/` or `\`, and the value contains no whitespace, backslash, `<`, `>`, `"` or `'`. An
  absolute `https:` URL has a host name, an optional decimal port from 0 through 65,535 and
  no user information. Any other scheme, a protocol-relative URL or a control character is
  refused;
- `curie()`: `^[a-z][a-z0-9]*:[A-Za-z][A-Za-z0-9_]*$`, at most 128 characters;
- `subjectId()`: a lowercase canonical UUID;
- `localizedText({ maxLength })`: `plainText({ maxLength })`, or an object of 1 to 16 entries
  whose keys match `^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$` and whose values are plain text of
  that maximum length;
- a TypeBox literal or a union of literals.

`defineRegistry` throws when a string is anything else. The message includes `<Type>.<prop>`.
The same rules are patterns on the generated JSON Schema, so a consumer that only validates
against that schema applies the same safety. Localized text is an `anyOf` of the string and
the object, and the object uses `propertyNames` for its keys.

The editor preserves authored scalar/map forms and locale entries; clearing an existing map entry saves empty text, while a blank new locale control adds no translation.

## Violations

`validateComposition` returns `{ pointer, code }[]` with RFC 6901 pointers.

| Code           | Meaning                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------ |
| `invalid`      | Envelope or value shape, an unknown key, a missing required key, or a schema mismatch      |
| `unknown_type` | `type` is not registered; that node's props are not checked                                |
| `unsafe`       | A string fails a plain-text, link, CURIE or subject UUID pattern                           |
| `duplicate`    | A repeated `props.id` after its first occurrence                                           |
| `limit`        | Numeric bounds, canonical size, node count, depth, distinct page reads or their total cost |

A document has at most one page heading. A `SubjectHeader` is the page heading of any
document that contains one, so every level-1 `Heading` in that document is a `duplicate`
at its `props/level`. Otherwise the first level-1 `Heading` in document order is the page
heading and each later one is a `duplicate`. A document with more than one `SubjectHeader`
gets no heading violations. `validateProfile` applies the rule to each template.

Document order visits a node before its slot children, and slots in registry order. One
violation is kept per pointer, and `unsafe` wins over `invalid`. Results are sorted by
pointer in code-unit order and capped at 64.

## Localized text

`Heading.text` (200), `Text.text` (2,000), `SubjectList.title` and `TypeList.title` (120),
`SearchBox.placeholder` (80), and each `LinkGrid` link label (60) are `localizedText`. A
string is checked as `plainText`. An object reports a bad key as `invalid` at that key, a bad
value as `unsafe` or `invalid` at that value, and too few or too many entries as `invalid` at
the property. Any other JSON value is `invalid` at the property.

`localeChain(locale)` is the reader's one fallback list: the locale, its primary language, the other
scripts of that language in a fixed order, then English. `zh-Hans` reads `zh-Hans`, `zh`, `zh-Hant`, `en`;
`zh-Hant` reads `zh-Hant`, `zh`, `zh-Hans`, `en`; `ja` reads `ja`, `en`. Every label, title, description and
summary the site chooses itself goes through it; the site's kernel client sends the same list as
`Accept-Language` with descending q-values, so the kernel chooses embedded labels the same way.

`pickText(value, locale, original?)` returns `{ text, lang }`. A string yields `{ text: value, lang: null }`.
An object walks the chain over its entries that hold text. After the chain it offers other regions or scripts of the
reader's language (in code-unit order), then the `original` language when the caller knows it (the language of the
subject's original title or `schema:inLanguage`), then English, then the first key in code-unit order. For an
English reader the original follows English. `lang` is the key chosen. `pickLanguage(languages, locale,
original?)` is the same choice over bare language keys, for values that are not strings, such as alias lists. Tags
match without regard to casing; when equivalent keys coexist, an exact fallback spelling wins, then existing keys
use code-unit order.

Localized text multiplies a text property's size by at most 16 entries, and the document
stays inside `MAX_COMPOSITION_BYTES`. `pickText` is one pass over at most 16 keys and
a chain of at most five tags.

From the package directory, `bun scripts/schema.ts` writes
[`schema/composition-v1.schema.json`](schema/composition-v1.schema.json).
`bun scripts/schema.ts --check` detects stale output. The schema describes closed shapes
and safety patterns. Runtime validation also enforces size, node count, depth,
unique IDs, distinct reads and total cost.

## Zone starters

A Zone starter is inert presentation data. For an example see the
[Book starter](../definitions/presentation/book/zone.json) and its
[Web consumer](../../apps/web/src/kernel/fake/zone-candidates/book.ts).
The files live under `packages/definitions/presentation/<vertical>/zone.json`.

```json
{
  "labels": {
    "en": "Books",
    "zh-Hant": "Books",
    "zh-Hans": "Books",
    "ja": "Books",
    "ko": "Books",
    "de": "Books",
    "fr": "Books",
    "es": "Books"
  },
  "pages": [
    {
      "id": "9ba29021-f190-4f7f-8e75-1d03ff47234d",
      "route": "",
      "aliases": ["start"],
      "document": { "root": { "props": {} }, "content": [] }
    }
  ],
  "scope": ["books/fiction"]
}
```

Labels have exactly the eight UI locale keys (`en`, `zh-Hant`, `zh-Hans`, `ja`, `ko`, `de`,
`fr` and `es`). Each label is non-empty safe plain text of at most 80 characters. A starter
has at most 16 pages, sorted by primary route. Each page has a stable Zone-local UUID v4,
a composition document, one primary route and up to 16 nonempty aliases. All paths are unique
in the Zone. The required home page has the empty primary route. `isZoneRoute` checks the
relative path syntax and `zonePageIndex` finds an exact route or alias. See
[Zone paths](../../docs/capabilities/zones/reading.md#page-paths) for the reader and owner rules.
The scope contains at most 16 distinct saved-filter IDs defined by the same
definition release. `validateZoneStarter` checks this envelope and validates each page with
`validateComposition`.

Saved Zones use [`ZoneConfiguration`](src/zone.ts). Each save requires `primaryLanguage` and a
nonblank name in that supported language. Other names are optional. Saved Zones can also include
introductions, a header mode and media IDs for the avatar and header artwork.
Use `validateZoneConfiguration` for these settings. Starter and composition-label rules remain independent.

[`pickZoneName`](src/zone-language.ts) selects the requested readable name, then the disclosed
primary name. If neither is readable it returns an empty name. Withholding the primary language
leaves requested translations available without revealing which name was primary.

Check [document violations](test/validate.test.ts), [localized text](test/localized.test.ts),
[Zone starters](test/zone.test.ts) and [saved names](test/zone-names.test.ts).
