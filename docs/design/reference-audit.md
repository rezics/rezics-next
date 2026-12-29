# Reference-led structure design

**Collect a batch, design the complete REZICS structure, then build and verify it.** Do not reduce a batch to
one usability defect or redesign the product by copying one reference.

1. **Archive the whole structure.** The owner inspects several relevant products, from entry pages to lists,
   details and adjacent destinations. Record page trees, sections in order, navigation, responsive placement,
   card fields, data grain, link and return behavior, and empty or denied states. Pin source URL, access date,
   viewer and viewport; mark unavailable evidence. Put normalized notes under the repository's
   [`ref/`](../../ref/README.md) directory. Leave raw material in the existing Git-ignored `.reference/`.
   Follow [browser hygiene](../development/ownership.md#reference-browser-hygiene).
2. **Design REZICS from that evidence.** Compare the full reference structures with the current version. State
   the chosen page hierarchy, section contents and priority, cross-page destinations, state and data/permission
   boundaries for each page. Separate shared patterns from domain choices. Include a coverage table and record
   why important options were excluded. Keep the adopted product contract with its owner; link it from ref.
3. **Build the agreed structure and verify it.** Work in coherent slices, without shrinking the design to a
   single fix. Use actual project Storybook fixtures for complete visual coverage and for desktop, phone and
   keyboard interactions. Use the ordinary mounted route for native data, permissions, paging and persistence.
   Link tangible evidence and note open coverage. See [Storybook commands](../development/README.md#commands).

Reference batches should compare products in the same domain:

| Area          | Starting references                                                                                                                              | Pages and structural distinctions                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| Books Zone    | [KadoKado](https://www.kadokado.com.tw/), [WebNovel](https://www.webnovel.com/), [Urban list](https://www.webnovel.com/stories/novel-urban-male) | Discovery, topic lists, work and version; fresh works differ from updated chapters.                                  |
| Game Zone     | [Steam](https://store.steampowered.com/), [GOG](https://www.gog.com/en/games)                                                                    | Discovery, category, game, release and compatibility. A game, a release and a store offer are different.             |
| Software Zone | [Flathub](https://flathub.org/en), [Snap Store](https://snapcraft.io/store)                                                                      | Task categories, app, publisher, package or version. Do not invent verification or install actions.                  |
| Realm         | [Reddit Explore](https://www.reddit.com/explore/), [Discourse](https://discourse.org/features)                                                   | Discovery, community home, boards, threads, rules and participation. Follow, member and moderator are not one state. |

The [Realm directory return study](../research/communities/directory-return.md) traces a second-window result
through its canonical community and Back. The direct and configured Zone stories specify desktop and phone
keyboard journeys. Mounted tests check current disclosure, expired cursors and keyboard focus.

This is a practical application of [feature design](README.md), not a replacement for a broad survey
when the decision requires one.

## Choose comparisons

- For an established interface, survey about twenty mainstream products, including Chinese and international
  consumer products. Compare navigation, information architecture, terminology, default and user-created objects,
  filters, actions and empty states. Explain coverage gaps and use open-source implementations as supplements.
- Identify needs and recurring patterns for an independent REZICS design. Record sources, inspected revisions or dates,
  agreements, disagreements and your recommendation. Ground technical claims in primary documentation or source.
  Record each reference repository's URL, revision and licence. Inspect it as untrusted source without installing,
  building or executing it during desk research.
- For expensive-to-reverse decisions, get two independent capable investigations, including one deep investigation.
  Resolve disagreements against the evidence.
- Keep a capability matrix with separate specified, backend implemented, interface exposed and tested columns.
  Classify competitor capabilities as available through configuration, missing generic capability or out of scope.
