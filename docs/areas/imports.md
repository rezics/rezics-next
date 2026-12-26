# Imports

## Outcome

A contributor finds a corrected page count on a publisher’s site. They can identify the printing,
report the date on the source or propose a cited correction. Another reader can check which value
the catalogue shows, who supplied the evidence and which editorial choice made it visible.
That visit must still work if the publisher goes offline after the correction.

[Reader and contributor guide](../products/knowledge/sources.md) ·
[Acceptance cases](imports.capabilities.md) · [Public scope](../scope.md#public-systems)

## Done when

Use two editions with the same title. Give one an editorial correction and a competing provider
observation. Record the exact Subject IDs before making a change.

1. A contributor inspects the possible matches, chooses one edition and submits evidence using
   ordinary credentials. The Work and the other edition keep their own facts.
2. A reader can trace the selected page count to the exact citation. A second citation of the
   same observation does not create an independent measurement. Missing pages stay unknown.
3. The source date, time the update was reported, proposal revision and current selection remain
   distinguishable. Reporting a date changes no fact. A different person can inspect that report,
   check the source and decide whether to propose a change.
4. A lost acknowledgement can be recovered without duplicating the proposal. Proposal status
   follows the same candidate through review. Acceptance alone leaves the previous selection
   visible. An independent read after selection shows the correction and its exact evidence.
5. Repeat after the editor loses access and after the source or Subject is withheld. A receipt,
   saved review, cached provider response or retry cannot restore authority.

## Scope

Individual acquisition, cited edits and optional upstream update reports are first-public paths.
A script or personal agent can perform the same authorized operations. A source’s access and reuse
terms apply separately to facts, copied prose and images.

[Provider and operator cases](imports.capabilities.md#operator-and-development-acceptance) cover
explicitly selected jobs and development fixtures. Each official bulk publication needs a separate
dataset, rights and publication decision. No contribution schedules synchronization.
[Personal Library import](../library/import-vndb.md) has its own consent and release boundary.

## Ownership

| Decision | Owner and decisive evidence |
| --- | --- |
| Which record did the caller acquire and submit? | [Importer](../../services/importer/README.md#on-demand-contribution) retains the chosen source, destination and request. Its operator tools also own staging, journals and recovery. |
| What does the external value mean? | [Conversion](../../packages/conversion/README.md) preserves grain, precision, qualifiers and provenance or explains the omission. [Definitions](../../packages/definitions/README.md) owns admitted vocabulary. |
| What does a reader see? | [Semantic](semantic.md) owns Source identities, update reports, candidate decisions and selection. [Web](../catalogue/sources.md) owns comparison, correction and return. [Accounts](accounts.md) checks the current actor and grant on each operation. |
| Who can publish an image or use a score? | [Content](content.md) owns media rights and takedown. [Rating](../../services/kernel/src/rating/docs/provider-figures.md#provider-source-statistics) owns provider statistics. [Library](library.md) owns private imports. |

## Acceptance

Use the [two-contributor case](imports.capabilities.md#on-demand-contribution-acceptance) for the
ordinary journey. For changes to acquisition or publication, follow the affected
[native command](imports.capabilities.md#native-command-acceptance) through recovery, then
[verify the destination](imports.capabilities.md#receiving-browser-and-growth-acceptance).
A converted value, acknowledged command and visible selection answer different questions.
Record the revision, actors and independent read for each result. Keep unsupported functions,
unreached steps and prior observations distinguishable from a pass.
