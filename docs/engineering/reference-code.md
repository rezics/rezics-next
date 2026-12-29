# Reference code

Use this map when a feature needs a concrete implementation comparison. Keep external source in the ignored
`.reference/` directory and only durable links, conclusions, and version pins in Git. Use `.temp/` for downloads,
scratch builds, screenshots, and test runs. The existing [reference index](../../.reference/INDEX.md) covers more topics;
`.reference/LOCAL-INDEX.md`, when present, is the prior local inventory. A dated `inventory-*.json` may also list verified local contents. Research explains what to compare; Rezics owner
documents still define what to implement.

## Where to start

| Question                                                              | Source and pinned revision                                                                                                                                                              | Local path under `.reference/`                              | Inspect first                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| How do people browse and return to communities?                       | [Lemmy UI](https://github.com/LemmyNet/lemmy-ui), `a7b54f8d1f363798273bebb230ba3d67273152b2`                                                                                            | `community-platforms/lemmy-ui` (source snapshot)            | `src/shared/components/community/communities.tsx` and `src/shared/components/search.tsx`: URL-backed filtering/sort, how a changed scope starts a fresh page, how late responses are rejected. Preserve Rezics rows on same-scope refresh rather than copying the reference loading behavior.          |
| How does the backend scope community and post views?                  | [Lemmy](https://github.com/LemmyNet/lemmy), `b424bccb2be72c8fba68f211a1bfcdfd84e6b222`                                                                                                  | `community-platforms/lemmy`                                 | `crates/api/` and `crates/db_views/`: follow relations, list filters, ranking versus visibility.                                                                                                                                                                                                       |
| How do moderators return to the exact review queue?                   | [Discourse](https://github.com/discourse/discourse), `0251c030af58829c98771eb4434427f2b7f71fde`                                                                                         | `community-platforms/discourse`                             | `app/controllers/reviewables_controller.rb`, `app/models/reviewable.rb`, `lib/guardian/category_guardian.rb`: compare queue ordering and category admission separately.                                                                                                                                |
| What should Book-to-Realm publication preserve?                       | [Previous Rezics](https://github.com/rezics/rezics), `95167ceab7173dc1c5fb0ee70568c5c95f1dba8d`                                                                                         | Reuse `../rezics` if available; otherwise `rezics/previous` | `apps/web/app/(app)/units/[type]/[unit]/edit/realms/page.tsx` and `apps/web/features/realm-publications/components/realm-publication-manager.tsx`: select, inspect pending/withdrawn placements, withdraw and republish. Reuse current publication permissions and reviewed writes, not old endpoints. |
| How is book identity kept separate from shelves and reading activity? | [BookWyrm](https://github.com/bookwyrm-social/bookwyrm), `8e3cb8ac7c8830013ef5ea3767eef4e785a9004e`                                                                                     | `community-platforms/bookwyrm`                              | `bookwyrm/models/book.py`, `bookwyrm/models/shelf.py`, and their tests. The repository licence is restrictive; compare behavior, not code to copy.                                                                                                                                                     |
| What belongs in an independent reader?                                | [Readest](https://github.com/readest/readest), `44c90152f6b04e74f71245bb3642d9a7e03042ed`; [KOReader](https://github.com/koreader/koreader), `07d7b22098ef1693f090a881abf27ca5a25fa50a` | `shelves/readest`, `community-platforms/koreader`           | Readest `apps/readest-app/src/store/readerStore.ts` and `src/services/bookContent.ts` beneath that app; KOReader `frontend/apps/reader/modules/reader{bookmark,paging,rolling}.lua`: content loading, persisted location, and input layout are separate concerns.                                      |
| How do menus, dialogs and keyboard events behave?                     | [Base UI](https://github.com/mui/base-ui), `ad7ecda5296b0295b41a51ecb01fce6204acd099`                                                                                                   | `launcher/base-ui` (reuse; do not re-clone by topic)        | Start with menu trigger and popup focus. For a product bug, inspect the actually installed version too; an element's synthetic click need not match real pointer input.                                                                                                                                |
| How can UI be split into reusable primitives and examples?            | [Vercel UI](https://github.com/vercel-labs/ui), `f01f1739644ce83a0ba09fafc591d4050a2bbe83`                                                                                              | `vercel-ui`                                                 | `packages/` and `examples/`: compare primitive boundaries and example coverage before adding another adapter.                                                                                                                                                                                          |

For [Discourse sections, tags and combined lists](../research/communities/forum-classification.md),
follow the category display and tag index into the discovery list, then inspect `lib/topic_query.rb`.
The [source inventory](../research/communities/sources.json) records the files at the revision above.
The [workflow assessment](../research/communities/forum-replacement.md) also covers optional plugins.

Reddit's moderation help and [PieFed's features](https://join.piefed.social/features/) are behavior references, not
local source snapshots. [Community comparisons](../research/communities/responsibilities.md) link to pinned implementations.
For other areas, start with the pinned source sections of the [launcher](../research/launcher/overlays.md#reference-source),
[economy](../research/membership-and-ownership/ledgers.md#pinned-source-references) and
[reader/library](../research/membership-and-ownership/shelves.md) research.

## Web component snapshots

Existing compressed snapshots are kept as received in `.reference/web-source-snapshots/`. Its local `manifest.json`
records the full revision, SHA-256 of the archive, and upstream licence file. These pins also work on a fresh checkout.

| Source                                                                          | Revision                                   | Use                                                                    |
| ------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------- |
| [ARIA-AT](https://github.com/w3c/aria-at)                                       | `6c0044502636c8fa6452579f6e10a0d7ca80b3b1` | Assistive-technology assertions and keyboard expectation wording.      |
| [Pragmatic drag and drop](https://github.com/atlassian/pragmatic-drag-and-drop) | `0d8e7762290a619915bbf1363c4eab412aca4f39` | Drag boundaries, keyboard alternatives and focus recovery.             |
| [xyflow](https://github.com/xyflow/xyflow)                                      | `29ab9e001c2ba320c9d84b00c729c745132d9145` | Viewport interactions and graph rendering ownership.                   |
| [Headless Tree](https://github.com/lukasbach/headless-tree)                     | `8a96358a139c4793f8e572201fd714d1a2d26e83` | Keyboard tree navigation and stable expansion.                         |
| [Immich](https://github.com/immich-app/immich)                                  | `5eed063a72e913238716e8d0f440651e4dae2d2d` | Dense gallery UI and the boundary between metadata and asset requests. |
| [jsdiff](https://github.com/kpdecker/jsdiff)                                    | `db0b12ace208da7fd741cf96d97f009347a9eaa8` | Text diff strategies for revision review.                              |
| [React Query Builder](https://github.com/react-querybuilder/react-querybuilder) | `fe02117f28a57e48ea096e09bffdc623747f5465` | Nested condition groups and input ownership.                           |
| [TanStack Table](https://github.com/TanStack/table)                             | `1cfb2e57cbfecf25e3d4ee1bda32fbd65e4e0327` | Controlled sorting, pagination, and stable row identity.               |
| [TanStack Virtual](https://github.com/TanStack/virtual)                         | `f31da5e053fe31d01db124d49201de2fa1a1859c` | Windowed rendering, dynamic measurement and scroll anchors.            |

## Clone on demand

1. Reuse the indexed local copy if it has the commit you need (`git -C <path> rev-parse HEAD` or
   `git -C <path> cat-file -t <revision>`). Inspect another available revision with `git show` rather than switching
   someone else's checkout.
2. On a machine with normal access to the upstream, fetch only the desired commit into a new directory. Use a full
   commit ID or an upstream tag for fetching, not an abbreviated local commit ID:

   ```sh
   dest=.reference/community-platforms/discourse-reference
   revision=0251c030af58829c98771eb4434427f2b7f71fde
   test ! -e "$dest" &&
     git init "$dest" &&
     git -C "$dest" remote add origin https://github.com/discourse/discourse.git &&
     git -C "$dest" fetch --depth=1 origin "$revision" &&
     git -C "$dest" switch --detach FETCH_HEAD &&
     git -C "$dest" rev-parse HEAD
   ```

3. Record the URL, exact revision, local path, licence, source files and what you learned. Reuse existing clones
   across topics; keep a second snapshot only if comparing revisions matters. Read the upstream licence before
   copying anything; reference code is not a build dependency and should not be staged in the main repository.
