# Seed denial diagnostics

Decision: dump acquisition errors use the import request-diagnostic registry for locally constructed operation,
phase, status and source location. Supported operations are `dump-download` and `dump-index`; phases distinguish
network, HTTP, response and integrity failures. The source location contains only URL origin and path, excluding
userinfo, query and fragment. The original cause stays on the private Error chain. `seed-cli.ts` formats only
registered fields, and ordinary Error messages and names never become stderr text. The cross-media CLI preserves
reviewed-catalogue formatting and artifact attribution through `seedFailureDetail`.

Decision: seed HTTP diagnostics capture the first native 401/403 per transport under the importer journal's
`diagnostics/` directory. A private response body preserves exact problem bytes with status, request method/path
and SHA-256 metadata. Structured stderr reports only the HTTP operation stage, status, Subject and artifact path;
it never reports remote text, headers or credentials. This identifies the denied HTTP boundary, not an internal
authorization decision. Denials remain refusals; diagnosis changes neither grants nor replay commands.

Decision: acknowledged commands and review actions do not finish the seed. Current vocabulary publication,
independent public reads, Person merge observation, persona composition and result-file writing still precede the
result handoff. The seed and publication owners emit one bounded stderr line per fixed local phase transition,
including the active phase and remaining eligible phases; conditional phases may be skipped. A completion line
means the operation returned, not that all publication claims were available. No timer, per-record event, remote
text, source identity or credential is logged. A stopped process leaves its last started phase in the boot log.
Unexpected errors retain their original identity and private cause; the existing CLI formatter adds registered
phase metadata. Diagnostics add no journal state and never alter sealed keys, bodies or acknowledged work.

The first seed record import reports selected release preparation, both provider runs, Bangumi Character fidelity,
graph delivery and the subsequent current-read and assembly phases. Before Character vocabulary is bound, a
generation with only proven pending Bangumi covers hands off its current reads so the vocabulary stage can proceed.
The bound fidelity pass must complete its own generation even when its first call finishes the sealed cover run.

Book subphases distinguish planning, record import, credit vocabulary, creator current reads and result assembly.
An unsuccessful source generation registers only its local provider and run-status kind (including
`mass-disappearance`); its diagnostic text stays private. These fields identify a pre-write generation refusal
separately from native transport failures without exposing dump rows or remote responses.

Decision: plan books once, finish the original bounded Person-career and cover enrichment selection, then admit
complete book-family records before the first shared source import. Book-only creators do not consume the base
enrichment bounds. Admission preserves enriched existing records and the complete source generation; incomplete
families retain their ordinary gap-only result. Journal keys, missing-record checks and fresh publication reads
keep their existing contracts.

Decision: a stale dedicated page-data Definitions release is a pre-seed admission failure, not an importer retry.
In the dedicated development page-data environment, run
`bun services/auth/scripts/dev-stack.ts page-data-definitions --check`. Review the active head and intended
bundled digest. If publication is approved, repeat the command with `--activate` to publish and activate against
the observed head. Run `--check` again before resuming. The [development stack](../auth/scripts/dev-stack.ts)
preserves prepared proposal keys and all acknowledged journal work. Importer scopes and field validation are unchanged.

Legacy publication recovery compares an acknowledged proposal's full body independently of its request key:
Importer scopes that key before sending. Source alias, external ID, revision, digest, field group, native subject,
statement and rights remain exact. Sealed enriched proposals retain their original current bindings; recovery does
not replace them with context-free variants. Bangumi reconstruction uses the same bound native-type admission as
import. Missing receipts still require exactly one matching candidate in a complete current listing; incomplete or
ambiguous evidence cannot produce a recovered receipt. The ordinary publication pass independently checks every
retained candidate before acceptance, adoption and public readback.

Final publication resumes prepared selected proposals with their sealed bodies and replays acknowledged proposals
without a candidate ID or whose sealed ID is absent from a complete current listing. The source transport retains
the journal's original command key and body; publication then rereads the candidate and produces the normal artifact
from current review, adoption and anonymous public reads. A selected Bangumi synopsis requires its exact source
record and document snapshot to establish CC-BY-SA-3.0 for the same work; VNDB prose remains outside admitted rights.

Result persistence ends before `publication-completion` begins. An incomplete publication fails that strict final
check with the written artifact path and bounded omission count, while preserving the usable report. A write failure
retains its original error and `result-write` phase; neither outcome implies that omitted claims were published.

Decision: after that post-write refusal, the development seed CLI emits one versioned `Cross-media seed artifact
handoff` JSON line with canonical `version: 1`, `state: "publication-incomplete"`, the exact artifact path,
SHA-256 of the written bytes and omission count. Existing artifact bytes and retained diagnostic logs are not
rewritten, and changing this envelope never replays completed seed writes. It keeps the strict
nonzero exit and ordinary bounded diagnostic. The page-data runner admits only this handoff for its expected result
path and verifies the current bounded regular file against the digest; source failures, development-showcase
incompleteness and old or edited result files remain stops.


Seed journals use one current local schema. A fresh action journal includes nullable native result IDs; the cover
journal stores each exact response digest beside its original source JSON. The cross-media graph includes its
sealed command and retraction payload fields. Normal open never adds missing columns, renames old tables or
rehashes historical rows. A retained older schema requires explicit bounded maintenance after its original
receipts, command bodies, keys and source evidence have been preserved; it is refused before journal data changes.
