# Interactive Books

Readers enter an interactive publication from the ordinary Book reader. The hosted catalogue and native publication
revision still choose the chapter snapshots, translations, account and access. Narrata owns the program, checked saves
and graph projections. Its independent Hosted Book remains the SDK and service reference.
[Narrata integration contract](https://github.com/rezics/narrata/blob/f0db749c401842db5aa2e89da9ed540fece318b8/docs/integrations/rezics.md)

## Reading and returning

Interactive reading opens from a bound publication as a separate signed-in destination. The play URL carries
the reader's bounded public selection for the return journey. Only the release enters playback admission.
The chapter and Contents links rebuild local reader addresses for the same catalogue and release, preserving
the exact body, selected language, branch window and admitted chooser or work return. Each visit checks access
again. Direct play links without a chapter return to the release contents. Private blocks, session evidence and
interactive saves stay out of these links. An older saved artifact does not rewrite the reading origin.

A chapter label uses the [reader address](../books/reader/README.md#production-admission-and-links) for the
source selected by current publication metadata. A manuscript returns through `bodyDocument` and a reused Post
through `bodyPost`. For playback, fetch that same occurrence, language, source, revision and digest. If the body
belongs to another catalogue or source, withhold it even when the bytes match.

During play the reader owns the main landmark and exits. Contents restores site navigation. Keep the passage,
available decisions, disabled reasons and save result together. The story language changes the controller context
independently of the interface language. Native passages use the same local display settings as the chapter reader.

A choice advances the story. Previous step returns to the current visit's parent. Visited passages reopens an
exact visit, including the choices available at that point. Two visits to the same passage can have different
outcomes. Resolve titles against each visit's artifact and distinguish repeated titles by list position and
parent. Only the current controller's checked history supplies destinations. Use its checkout for both actions.
Keep identifiers out of links and browser storage. Dismissing the list returns focus to its trigger. A choice
or checkout moves focus to the passage heading once any dialog has released focus.

During save recovery, defer further decisions and checkouts to the controller. Verify an uncertain save by
retrying its pending operation. A conflicting write requires reloading the confirmed state before choosing
again. Story progress and the ordinary chapter checkpoint are independent.

My route and Full story map are optional disclosures. Mount only the selected map. My route requires a ready,
confirmed save. Offer Full story map only for the publisher's grant on the active artifact. A save can
restore an earlier edition with a different grant. The manifest supplies that hint without loading a map.
Recheck the grant for every full map read. For both maps, check chapter availability in the story language
and use only the chapter addresses returned with the current projection. Escape closes the map and returns
focus to its opener. Neither map is a prerequisite for revisiting passages.

Open a map at reading size. Show the current passage when available, or the entry and its branches.
Narrow diagrams progress down the page. Wide diagrams progress across it. Fit shows the whole graph.
The chapter or place chooser lists and searches only the current projection. A selection from that list
brings its card into view, and returning from a detailed map marks the branch that led there.

Opening a native chapter from the map uses a separate tab. Keep the admitted chapter address intact and
leave the interactive session, selected details and viewport available in the original tab.

## Atlas blocks in a passage

Use the stable Narrata option ID (`option:` followed by 32 hexadecimal characters) as an Atlas choice
condition. A visible Atlas block can check the confirmed route for the current saved cursor. Only options
on traversed edges count. An offered option, a pending selection and a choice in another artifact provide
no evidence. Checkout or an unconfirmed save retires the previous result. If the route cannot be read,
the passage stays available with the Atlas spoiler controls intact.

The check shares one lazy route read across blocks in the same saved passage. It neither opens the
interactive story map nor requests the publisher's full graph. [Hosted book reading](../books/reader/README.md)

## Storybook acceptance

The Storm Ledger is a backend-free Harbor Lights story. Its atlas lets the reviewer drill from eight districts
into forty sections, inspect a localized choice and its destination, then open the chapter excerpt. The same
fixture provides a dense view with all 1,000 chapters and a saved route with only revealed chapters and choices.
The playable preview keeps its own history while visiting the Harbor Lights chapter or Contents. Browser Back
returns to the current interactive passage. Refreshing the preview starts over. The confirmed map and the
simulated competing tab have separate fixtures. These examples use no live account or persistent save.

- [Thousand-chapter atlas](https://storybook.rezics.com/?path=/story/book-reader-interactive-map-harbor-lights--thousand-chapter-atlas)
- [The First Warning choice graph](https://storybook.rezics.com/?path=/story/book-reader-interactive-map-harbor-lights--first-warning)
- [Every chapter](https://storybook.rezics.com/?path=/story/book-reader-interactive-map-harbor-lights--every-chapter)
- [Revealed storm route](https://storybook.rezics.com/?path=/story/book-reader-interactive-map-harbor-lights--revealed-storm-route)
- [Playable reader](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--storm-ledger)
- [Revisit either ending](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--return-to-ending)
- [Another tab changed progress](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--progress-changed)
- [Confirmed route and map](https://storybook.rezics.com/?path=/story/book-reader-interactive-reading--confirmed-route-and-map)
- [Studio choice editing](https://storybook.rezics.com/?path=/story/connected-studio-narrata-choices--large-interactive-book)

## Harbor Lights pilot

- The Web owner wires the ordinary reader, exact interactive entry, account lifetime and native document rendering.
  The reader uses one online library per Narrata work and REZICS account. A saved cursor loads its exact retained
  artifact, including across release changes. The server rechecks the bound native publication on each request.
- The confirmed reader route and bounded publication views lay out passages in horizontal layers derived from
  directed connections. Arrows show where branches lead, with dashed paths for connections that return to earlier
  layers. Large views draw the graph on canvas, replacing markers with chapter cards as the reader zooms in.
  Readers can search titles with the keyboard in large views. Both views support pointer-centered wheel zoom, pinch,
  and drag. Hover and focus reveal full titles and incident connections. Activation opens persistent details with
  branch navigation and chapter links generated from admitted exact chapter metadata. The reader projection reads
  one server-confirmed cursor and supplies no unvisited targets to this UI.
- The Studio owner inserts and edits a stable `narrata-choice` marker in a native chapter draft. The active authoring
  binding must own checked, durable author revisions and staged labels. The published pilot can be read before that
  authoring dependency is available. [Studio choice contract](../studio/README.md#interactive-chapter-choices)

## Provisioning

Publish ordinary Harbor Lights chapters and their translations through Content. Keep the authored block IDs and
choice points from Narrata's seven-chapter export. Run the upstream `task hosted-book:export`, register the checked
publication with Choice Graph, and point the trusted reader service at the same export's `releases.json`.
Use the hosts, grants and configuration from the [Narrata service](https://github.com/rezics/narrata/blob/f0db749c401842db5aa2e89da9ed540fece318b8/services/choice-graph/README.md).

Set `NARRATA_BOOKS` to an array of immutable release bindings. Each entry includes the native `catalogueId` and
`release`, the Narrata `workId`, `publicationId` and `artifactId`, a `chapters` map from Narrata content keys to
native occurrence IDs, a `labels` map from a Narrata label key to `{ en, "zh-Hans" }`, and `fullGraph` if the
publisher gives signed-in readers access to the full map. Include the export's `choicesByNode` to label related
choices in the full map's section view. Supply the option aliases from `host.json` under
`option-id.<option ID>` for visited edges. Chapter label and link requests resolve the current native disclosure.
Keep readable historical bindings while saves reference them. Each work keeps one native catalogue, and each
artifact in that work identifies one exact native release. Retain those associations when publishing an update.

Configure `NARRATA_READER_ORIGIN` and `NARRATA_READER_TOKEN` for the trusted reader service. Configure
`NARRATA_GRAPH_ORIGIN`, `NARRATA_GRAPH_ISSUER`, `NARRATA_GRAPH_AUDIENCE` and the PKCS#8 ES256 secret
`NARRATA_GRAPH_KEY` for signed graph reads. The browser uses the existing REZICS cookie and CSRF checks. The reader
endpoint receives the trusted account ID and dedicated service token. Choice Graph receives the signed request proof.
The two origins can be the same Narrata deployment.

The first integration supports 16 release bindings with up to 20 chapter occurrences per binding and English and
Simplified Chinese chapter content. Each content request resolves at most four bodies or a batch of 256 labels.
The pilot admits both map projections only while every mapped native chapter remains available. This admission
cost is bounded for the pilot. The larger catalogue needs a native work-level graph visibility reference and
bounded disclosed chapter resolution before increasing the binding size.

## Acceptance and next increments

1. The reader owner exercises a seven-chapter native book with a saved detour, a reload and a language switch. Test
   stale accounts, withdrawn publication and chapter access, save contention, and resuming an older exact release.
2. The map owner checks mouse hover, keyboard focus and Enter, a touch tap, detail navigation, and native chapter
   opening. The reader map check inspects the confirmed cursor and verifies that an unvisited branch title is absent.
   The complete map check exercises work, group and section navigation under the publisher's graph visibility.
3. The map owner measures first paint, zoom, drag and selection with the backend-free 1,000-chapter, 1,853-edge
   Storybook fixture. Check both the whole-book canvas and the bounded First Warning section, including a choice,
   convergence, return, loop and ending. Check the same gestures at desktop and phone sizes.
4. Narrata and Studio add a durable source revision, exact passage ranges and revisioned option labels, then connect
   Studio's authoring port. Stage the checked Narrata artifact and graph against selected native chapter revisions.
   Verify readiness and reject changed revisions before the Content owner changes the current playable release.
   Exercise marker edits, release-validation errors and retries, and ensure old saves keep their original artifacts.
   The verified editable Harbor Lights export seeds this work.
   [Narrata authoring boundary](https://github.com/rezics/narrata/blob/763c29581da3c01259cc41f132aebe6e03fd5af6/docs/integrations/rezics-authoring.md)

The browser acceptance harness ran against the real Narrata PostgreSQL reader and graph service, using fixture
account and Content responses. It exercised nested save and restoration, a language switch, a state-dependent
final choice, revealed-route disclosure, localized full-map choices, and 390-pixel touch interaction.
The Web admission probe also exercised live artifact access, save and confirmed-map capture, signed graph reads,
CSRF refusal, account substitution and withdrawn chapter/publication refusal using fixture session and Content
observations. Full native Content and Website account acceptance is tracked separately.

The production-built map harness loaded the checked 1,000-chapter work overview with 1,039 nodes and 2,967 edges
in 1.49 seconds. Its pan frame median was 16.7 ms and its peak was 83.3 ms. Zoom, pointer selection, group and
section entry, and return navigation passed. The largest section contained 64 nodes.
