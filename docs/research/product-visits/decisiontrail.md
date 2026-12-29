# The hardback correction was accepted. Why does it still say 352?

[Current contract](../../products/knowledge/wiki.md#check-a-proposal-after-review)

A contributor counts a map and proposes 356 pages. A reviewer accepts the proposal.
The book still says 352 and the reply now mentions 368. Which count did the reviewer
accept? Which one can readers verify?

## Where the old path lost the reader

The receipt already opened the exact revision. History already distinguished an
accepted proposal from a selected statement. But the title in History could describe
either printing. In proposal review a message implied that acceptance was still ahead
even when the proposal said **Accepted, not selected**. Opening the citation took
the reader away from both columns via a long, unlabelled address.

## Three useful distinctions

- [Wikidata’s book sourcing instructions](https://www.wikidata.org/wiki/Help:Sources)
  distinguish the edition being cited from the underlying work. Its richer book
  references can identify a particular edition as an item. An ordinary URL alone
  cannot offer that assurance. Keep the binding, date, language and ISBN near the
  decision and the displayed value. A matching ISBN still warrants checking
  [both printings](replypairs.md).
- [Wikidata’s rank guide](https://www.wikidata.org/wiki/Help:Ranking) allows several
  preferred statements. Rank affects how consumers choose values. It cannot tell us
  which proposal a reviewer accepted here. Use the recorded decision for that question
  and the selected statement in the relevant Context for what appears today.
- [MediaWiki 1.43.0’s permanent link implementation](https://github.com/wikimedia/mediawiki/blob/1.43.0/includes/specials/SpecialPermanentLink.php#L28-L48)
  passes the revision number as `oldid`. I read the
  [GPL-2.0-or-later source](https://github.com/wikimedia/mediawiki/blob/1.43.0/includes/specials/SpecialPermanentLink.php#L1-L15)
  and the Wikidata guides. I made no edits on those sites. Here a cited post version
  needs both the post and revision IDs. Preserve its canonical URL, including its
  language, and let the destination check whether it can still be read.

## Revisit the decision

In the [synthetic edition visit](../../../apps/web/src/stories/catalogue/changes-and-corrections/catalogue-statement-editor.stories.tsx)
I opened proposal 2 on the 2018 English hardback. Decision 3 accepted it. Global
still used another statement. In the comparison, the proposed 356 had separate
links to the imprint and a recorded reply. The public 352 cited the publisher’s
catalogue. The [decision record](../../capabilities/catalogue/changes.md#individual-revision-explanation)
contains no reviewer explanation. The map is the contributor’s evidence.

I opened the cited version ending in 8104 and read the sentence about the map.
**Compare with current reply** followed by **Next difference** showed the later
paperback claim of 368 in version 8105. Back in the comparison, **Return to changes**
restored proposal 2. **Why this value** showed the source for 352 pages on that hardback.
**Current facts** opened that edition.

History uses its existing public Subject read. The comparison checks the exact
candidate with the current reader’s access. The public fact link and edition line
in **Why this value** use the same confirmed public statement. Only a canonical
same-site post revision in a URL citation gets the version shortcut. Opening it
makes no claim about continued availability. A missing version never sends the
reader to the newer text.
