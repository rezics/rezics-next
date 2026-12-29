# Two appearances of the same recording on one pressing

[Current contract](../../capabilities/catalogue/music.md#plan-a-track-list)

An editor has the booklet for the fictional pressing *Folio of tides · RI-07-D*. Its second entry and
its twenty-first entry refer to the same recording of *Salt lens*. The second disc numbers that entry
11. The useful outcome is two independently reviewable proposals, each pointing to the line the editor
checked. A correct title or an ordered list of numbers alone cannot establish that identity.

## What other editors preserve

[Discogs tracklisting guidance](https://support.discogs.com/hc/en-us/articles/360005055373-Database-Guidelines-12-Tracklisting)
keeps the sequence on each medium visible, including repeated material on different formats. A disc
designation is useful evidence. REZICS stores the overall positive position separately from a placement
Concept and a source location. A printed disc designation belongs in the evidence when no placement
Concept is available. In that case the contributor must resolve the missing identity before proposing a repeat.

[MusicBrainz’s release guide](https://musicbrainz.org/doc/How_to_Add_a_Release) separates preparing the
track list from assigning recordings and allows reuse from similar releases. Its open source
[recording association logic](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/root/static/scripts/release-editor/recordingAssociation.js#L258-L281)
can restore an earlier association when the name and length remain similar. We studied that behavior
in the [GPL-licensed code](https://github.com/metabrainz/musicbrainz-server/blob/21ea6288a848bb3cf3795e19c69bc2474166463d/COPYING.md)
and consulted the public guides without entering release data.

The counterexample is a second *Salt lens* from 2025. Even an identical title on the same pressing
could mean a different recording. **Repeat track** is therefore a deliberate reuse of one selected
identity. It clears the placement, position and source. A fresh search allows another target. A search
suggestion whose public identity now resolves to a different Type cannot pass review.

## Why this belongs in Add track

The release reader opens the focused relation editor. The existing part form edits one target and
its qualifiers. Ordering corrections start with existing statements. Staging an addition by holder,
property and target would collapse the second occurrence. The [catalogue definitions](../../../packages/definitions/docs/works.md#catalogue-parts)
and emitted release allow two different slots. For a given release and `schema:track` target,
`wdt:P642` is a `skos:Concept` identifier. The string `schema:position` orders the entry.
The local row identifier survives an edit or sort and has no catalogue meaning.

One [worksheet](../../../apps/web/src/features/catalogue/pressing-plan/view.tsx) owns at most 32 entries.
An [individual review](../../../apps/web/src/features/catalogue/pressing-plan/model.ts) refreshes the signed-in
Global holder, definition and propose action, checks a single empty candidate slot, then checks the
exact public target and optional Concept. Unavailable, changed or occupied slots stop there. The proposal
cites this release through `schema:citation` with the contributor’s `rezics:chapterLocator`. A separate
confirmation uses the existing proposal operation with an empty basis. An uncertain result retains the
command and key on that row. There is no whole-release scan, new storage or batch write.

## Local visit and limits

The prior Add track form allowed a contributor to add a qualifier to one relation. Opening its details
on a phone explained the placement requirement but left no view of both entries. The new
[release fixture](../../../apps/web/src/stories/catalogue/albums/pressing-plan.stories.tsx) grants only
proposal access and uses synthetic local reads and responses. The ordinary single-track form remains
available before work starts and after all rows have receipts. Selecting a target in that form keeps
the editor in place.

On a desktop keyboard and compact touch screen, reusing the first placement at 21 left **Stage track**
disabled. Choosing
the second Concept enabled staging. We interrupted the response for 2, submitted 21, then retried 2.
The received statements named the same recording, different Concept IDs and the two booklet locations.
The local transport recognized the first command on replay. Two proposal receipts remained in order.
In the changed-target case we had to edit the 2025 choice and review the 2017 identity afresh.
Focus followed the edited row, then returned to **Plan track list** when leaving for **Single track**.

This is useful when the release, targets and placement Concepts already exist. For a single entry that
needs a missing identity or other evidence, use the ordinary form. For a complete multi-medium import,
a dedicated release editor such as MusicBrainz provides more support. This visit did not exercise live
catalogue writes, external accounts or moderation.
