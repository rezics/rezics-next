# Search Subjects by a description

Use `@rezics/operations/subject-choice` to prepare or interpret a request locally. Use
`@rezics/client/subject-choice` for a search window. The caller chooses About articles,
catalogue names and About articles, or playable music. Read the
[commands and review steps](../../examples/assets/README.md#find-music-for-a-scene) for the full flow.

## Install scene Concepts

The [reviewed source](src/scene-vocabulary.ts) defines one multilingual `skos:ConceptScheme`
for each group. Mood, atmosphere, setting and story moments work across media.
Instrument, style, energy, vocals and creation method describe a particular rendition or asset.
Style uses `schema:genre`. Every other group uses `schema:keywords`.
The initial set covers 55 Concepts in the eight interface languages.
A label or code alone cannot identify a Subject. Use native catalogue IDs in statements.

Preview all labels, externally stable codes and property choices offline before installing.
The installer uses the ordinary Subject create operation. Run it against an installation
whose catalogue editor has permission to create and publish those exact records.

```sh
bun --no-env-file examples/assets/scene-vocabulary.ts
bun --no-env-file examples/assets/scene-vocabulary.ts --publish --bind > .temp/scene-ids.json
```

Set `REZICS_ORIGIN` to the trusted bare Kernel HTTPS origin or loopback HTTP origin.
For publication supply that editor's `REZICS_ACCESS_TOKEN` through the environment.
Each scheme and Concept has its own stable idempotency key. Retry an interrupted publish
with the same editor, deployment and source revision. Keep the manifest for future builds.
Avoid re-creating an installed scheme under a different editor or after a receipt expires.

To reuse verified IDs on a later checkout, use the saved manifest with the same origin.
This command reads the public catalogue anonymously.

```sh
bun --no-env-file examples/assets/scene-vocabulary.ts --existing .temp/scene-ids.json --bind
```

The manifest holds two maps of public UUIDs, `schemes` by group and `concepts` by code.
Every readback must agree with the expected Type, labels, canonical vocabulary URI
(`schema:sameAs`) and `skos:inScheme` link before `--bind` replaces
[src/scene-concepts.json](src/scene-concepts.json). Build the Web and agent clients from
that checkout. Keep deployment-specific IDs out of the shared source tree. Without bindings,
preferences can still supply text. An exact requirement with no native ID stops the request.
An unknown vocal arrangement cannot prove instrumental music.

## Propose and apply a plan

`literalSubjectPlan` splits short clauses, recognizes exact labels, and keeps free text.
A clause such as “黄昏的教堂” also offers “黄昏” and “教堂” as literal alternatives.
Explicit standalone phrases such as “no vocals”, “75–80 BPM”, “CC0-1.0” or “loopable”
create editable requirements. Unhandled exclusions such as “no drums” stay unresolved.
`subjectPlanTask` accepts a description and a fresh round ticket. Show `subjectPrompt(task)`
before the user chooses to send text to a model. `subjectConstraint(task)` supplies the JSON
shape for a local model. `readSubjectPlan` checks the ticket, closed shape, vocabulary,
bounds and contradictions. Reject an invalid reply and retain the current plan.

Each list holds up to eight entries. Require each code in `required`. A native match for a
`preferred` code is an alternative to the words in `terms`. Check explicit `loop`, inclusive
`minBpm` and `maxBpm` and `license` against the version. A null criterion imposes no demand.
Edit unsupported requests in `unresolved` before searching. Keep account, scope, language,
cursor and any authorization decisions outside model output.

`chooseSubjects` reads one bounded native window. A sparse result can still have a
`nextCursor`. Keep all operands fixed when advancing. Music results are joined to current
approved releases. Catalogue prose alone cannot grant file access.

Use `subjectRankTask` with the chosen rows, description and a fresh ticket to order one
window. Only titles, short excerpts and one-based row numbers enter the prompt.
`readSubjectOrder` returns zero-based indices only for a full unique permutation with the
same ticket. Discard the round if its request or page changes. Apply the permutation to
the original rows so displayed evidence and recording identities stay together.
