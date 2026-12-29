# Games Zone structure decision

This records the original local review. The [maintained Games preview](../../../apps/web/src/zones/previews/games.tsx)
and the Zone and Game Reader owner documents describe current behavior.

## Job and page tree

Find a game by what it is like to play, compare works in the catalogue, then check the exact release for the device. The Zone navigation has Home and All Games. Topic, collection, guide, update and studio links keep their own scope and route. The homepage retains the existing eleven sections in this order:

1. Play-intent chips.
2. Editorial recommendation with its reason and byline.
3. Themed selection.
4. Short-session picks.
5. Recently collected works.
6. Ordered first-play guide.
7. Co-op choices.
8. Work updates.
9. Community selection.
10. Studios and their representative works.
11. Suggested next works with reasons.

The entire catalogue, an operating-system inventory and individual edition promotions are outside the discovery feed. The audience can use a home section title to reach its scoped collection or use the persistent catalogue link to search. An editorial heading with no separate destination stays plain text.

```text
Games Zone
├─ Home → play intent, bounded authored discovery sections
├─ Topic directory → scoped result list
├─ All Games → title/description search, gameplay, player mode, sort, pages
├─ Scope pages → themed collection, guide, studio works, update list or event
└─ Game work → creator/publisher, synopsis, play facts
   ├─ Releases for this work → environment choices, confirmed matches
   │  └─ Exact release → platform, compatibility evidence, language, medium and date
   └─ Related content → independent add-on with a link back to this work
```

### Route and return behavior

The review uses stable sample routes `games`, `games/adventure`, `studios/north-quay`, `subjects/harbour`, `releases/harbour/windows`, `edition/pc` and `related/harbour-soundtrack`. They are ordinary local Storybook anchors. The common native Zone capability is localized home, disclosed configured paths and eligible Subject destinations. The sample path vocabulary and `zoneRoute` transport are review choices.

The catalogue exposes a GET form with text, genre and player-mode filters, stable default or title order, plus numbered continuation. Applying new criteria resets the page. A result opened from a later catalogue window carries the normalized selection and original page. Returning to that window revalidates membership and focuses the opener. Book routing remains unchanged. Opening a work from a topic preserves the topic route by the same return mechanism.

A release filter acts on compatibility facts of editions already related to the selected work. Returning from an exact release restores the compatible filter. Returning through the work reaches the original work list and anchor. The older review PC filter resolves as an alias for Windows. Unknown compatibility stays visible in All, and unconfirmed editions do not enter positive matches. A known environment with zero confirmed results offers the All selection. An invalid local path gives the shared not-found view.

### Identities and owning boundaries

| Identity | Meaning and source |
| --- | --- |
| Game work | Catalogue Subject, e.g. `schema:VideoGame`. Title, developer and publishing organization relationships, synopsis and play characteristics are work facts when disclosed. |
| Edition/release | Separate Catalogue Subject with admitted `schema:exampleOfWork` relationship to this work. A device label or a combination of predicates cannot mint a release. An edition can have several supported environments. |
| Platform and compatibility | Platform/medium are edition facts. A positive compatibility assertion needs a specific environment, architecture or requirements where known, evidence, current disclosure, and origin. Unsupported, unknown and withheld are distinct observations. |
| Format, source listing and event | An installer format, a store offer, a patch event, and an add-on denote separate roles. A soundtrack relation does not put it into the base game's edition set. |
| Zone and list | Zone discloses routes; a saved scope or admitted Collection supplies candidates. Filtered Lists owns matching, ordering, cursors and authority. A visible Zone link supplies no new grant. |

Desktop uses adjacent discovery blocks and a compact catalogue filter grid with visible results. Phone keeps the same reading order with horizontally scrollable topical links, a reflowed form and single-column result rows; the result count and filters remain in the same document. Subordinate game information uses a matching narrow reading column in both layouts.

The local fixture contains two pages of solo works, distinct co-op results, exact releases with positive/unknown compatibility, a no-match environment, a named studio and an independently linked soundtrack. The public native scope `game/releases` and the Game Reader's work-to-release projection are existing source contracts. For live equivalence, owners must supply admitted gameplay/mode predicates, rendering of named credit facts, indexed compatibility and exact release/add-on reads, plus native cursor and return proof. A bounded sample text search and page number do not qualify native indexing or authorization. See [Zones](../../../docs/capabilities/zones/README.md), [Filtered Lists](../../../docs/capabilities/search/filtered-lists.md) and [Game Reader](../../../apps/web/src/features/catalogue/game-reader/README.md).
