# Work tag reading

Apply the current spoiler preference before projecting tag rows, counts and local
pagination. Hidden associations contribute no placeholders or counts. A native
window may be empty and still offer a continuation.
Repeated labels retain their original Concept identities. Disclosed associations retain their
statement, source weight, citation and qualification when navigating to Concepts.
The [assessment](../../../../../../docs/capabilities/catalogue/scores.md#classification-assessment-on-pages)
uses the same visible rows. The Subject slot supplies local assessment controls only in the full reader.
Short Concept references distinguish namesakes. Short association references distinguish multiple assertions
for the same Concept in a group. Both comparisons use only rows admitted at the current preference.

In full classification, plain tags can share a line. A collision, spoiler marker or source metric
keeps the tag and its evidence in a separate row. The browse link describes that row's warning and
weight. Citations and inspection links name the same tag and any distinguishing reference.
Where the Subject slot can bind the disclosed association, a reader can inspect a repeated statement by
its reference or compare namesakes with **Show meaning**. Give the meaning and voting controls
separate rows below the tag link. Keep both definitions visible while switching between reading and voting. The [Concept reader](../source-concept-explorer/index.ts) supplies each
definition and its disclosed schemes on request. The overview stays compact.

The overview shows six basic links. Categories initially uses the supplied
Subject summary. **Browse tags by category** offers the released multi-value
classification fields even when the summary contains no visible tags. It uses
up to four [outbound Connections reads](../../pages/subject-connections.ts) per move.
Skip a page only when the same projection and spoiler preference leave it empty.
Retry at the failed position, continue after the limit, revisit eight visible
coordinates or restart. Changing category or page goes through
the same draft guard as closing the ballot. A Concept link carries the current
property, statement and opaque relation window. Returning rechecks that one
window before focusing the disclosed statement. A later inspection rechecks
the association independently of pagination through its candidate history.

- Reading the supplied list requires no extra requests. Assessment reads start on explicit selection.
- The supplied summary uses one pass over facet statements, with pages of 12 disclosed
  associations. Only labelled rows contribute to the visible count. The page uses the
  supplied order for a native relation window and selects the best rank on a full read.
  Source weights stay with the original statement. No metric means no badge.
  Unknown, malformed or unsupported evidence cannot produce a score.
  A [released VNDB aggregate](../../../../../../services/kernel/src/semantic/docs/import-values.md#released-source-weighted-classification-tags)
  retains its exact decimal, unit and citations. A weight never becomes a spoiler filter.
- `apps/web/tests/work-tag-reading.test.tsx` compares one visible
  association with the same association preceded by 24 hidden associations;
  `apps/web/tests/subject-concept-tags.test.tsx` exercises mounted navigation and
  preference replacement. In `pages-work-tag-reading--browse-by-category`, the
  first window has twelve spoiler-qualified assertions. The next contains two
  different Concepts called Time loop and one saved assessment.

The Ever17 Storybook example uses the public VNDB v17 tag hierarchy captured at
each of the three spoiler levels. Its source-specific view preserves each
published row's tag identity, order, level, displayed score, vote link and
spoiler marker. Wide views flow into columns, and narrow views keep the list
in source order in one column. The preview's spoiler control changes the
selected public snapshot for that visit. The example provides ODbL 1.0 and
DbCL 1.0 attribution. The native facet reader uses the current bounded
classification associations and their validated source evidence.

## Realm labels on Books

On a Book, open **Categories** and choose **Realm labels**. The separate **Vote on tags**
action records a reader’s view of an existing statement. Realm labels use the club’s
[own decision](../../../../../../services/kernel/src/community/docs/book-labels.md), even with no
catalogue tags or ballots. The control requires a signed-in session with the `realm.book_labels`
[operation marker](../../../../../../services/kernel/src/access/gates/README.md#admission).
Search and Review also need the independent `realm.decide_book_label` marker and the
selected Realm's current management permission.

[Choose a Realm](../../../community/realm-picker.tsx) from My Realms or enter its address
(`r/night-ferry` or `night-ferry`), link or ID. This also works for managers outside
the membership list. The page’s editorial Context never selects the club. Choose Genre
or Topic. **Change** keeps that choice and opens the other Realm’s first page for the
same Book. The new club supplies its own labels and permissions.

A manager can search for a Concept by name or paste its ID for an exact review. Check the
Book, Realm, visibility, label type and Concept before confirming. If the response is lost,
the dialog withholds the endorsement status. Only **Retry same request** repeats the write.
**Reload** checks the current decision without repeating the write. A changed decision
requires another review.

Open a label to see the club’s Books with that exact classification. Both lists identify the
manager’s decision. Members may disagree. Book links open a separate tab.
Back returns to the originating label and page when still available. Closing returns
focus to Realm labels. Each move reloads one private window. Returning to the tab rechecks
the current list page or exact review, including access, once. An in-flight decision finishes
before its review reloads. The dialog retains up to eight previous cursor positions per
direction and discards the visit when the reader changes.

For a public Realm, **Discussions that link to this book** opens the
[linked discussion directory](../../../community/realm-catalogue-navigation.md#linked-discussion-subjects)
in a new tab. The link needs either private directory access or current public admission.
It uses only the Realm and the original Book. A discussion qualifies by linking that Book
in its opening, even when the Realm has no configured fields. The reference says nothing
about the author’s membership or position on a label. Showing this link requires no
membership, reply or poll data.

In the [Book examples](../../../stories/book/works/realm-book-labels.stories.tsx), open
`night-ferry` and try the two identically named topics on *The Atlas of Borrowed Days*.
*A Map Still Unfolding* starts with no catalogue tags and no Realm endorsements. In either
example, paste `0193b000-0000-7000-8000-000000000963` to review *Night watches*.
In **Reader**, follow *Dream of the Red Chamber* to its discussions in Readers Across Languages.
Choose Topic and change to `r/night-ferry` to compare *Family relationships* with *Night watches*.
Compare **Private Directory** and **Without Directory** with the same labels and reader.
