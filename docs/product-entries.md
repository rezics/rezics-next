# Product entry plan

A student can bookmark a place to write, follow a friend's reading order and open a cited answer.
Each visit should start at the work the student came to do. Home helps people find another product.
It should never be a required stop on any of those three visits.

**Give Knowledge and Studio the first dedicated workspaces.** Test Conversations as a third
destination with an audience outside books. Give editors a way to run many topic sites with
[Zones](zones.md). Books is the first important example of that model. Support direct links to
useful tools and shared results before giving each a site name.

This is a product plan. The [product guide](products/index.md) describes user journeys,
[scope](scope.md) controls public availability and [product boundaries](product-model.md)
identify the authority behind each record. The address examples below reserve no domains.
[Evidence and alternatives](research/index/product-entries.md) explain the choices.

## Pick a starting point

| Visitor and reason to arrive | First useful result | Next visit | Address to try |
| --- | --- | --- | --- |
| A student with a thought and no project | Save one private line, then close the page | Find it by capture time on another device and connect it to a source | `/knowledge`, then evaluate `notes.example.test` |
| A researcher following a claim | Check the source and save an interpretation in a notebook | Compare revisions and share just the selected analysis | A document link or the same Knowledge workspace |
| A returning author | Continue a draft or write the first chapter before creating a catalogue record | Write chapter two and inspect what readers see | `/studio`, then evaluate `studio.example.test` |
| A reader checking an AI answer | Read the cited reply, inspect its parent and return to the same passage | Reuse the citation or compare an alternative | A published Conversation link. Test `dialogue.example.test` for the author's `/studio/conversations` |
| An editor preparing a club guide | Write a page, check the saved address as a guest and share it | Correct it or end public access at the same address | A [named path](paths.md) or `/zones/{id}`. A selected public Zone can have a dedicated address |
| Someone following a reference | Reach the intended comparison, list entry or board without reconstructing it | Follow a source, continue in order or make a personal comparison | A link to the result, with its own return path |

A short name like **Notes** describes a way into [Knowledge](knowledge-workspaces.md).
Use the same account, records and editor whether the person enters from a pinned shortcut,
a chapter or a research project. Keep **Memo** as the fast path within that workspace.
For a person bringing material from another app, the first success is finding a saved item again
with its text, source and audience intact. Counting imported files misses that question.

## Choose the right owner

| Need | What the visitor gets | Where changes belong |
| --- | --- | --- |
| Do a job repeatedly | A focused workspace with the first action, recent work, help and an empty state | The existing product, including its access rules and recovery |
| Answer one question | An input, a result the recipient can reopen and a way to revise the question | The operation and evidence owner |
| Curate a topic | Named pages, navigation, language, appearance and admitted source selections | A [Zone](zones.md) with saved configuration |
| Recommend a sequence | A reusable order with a separate note for each occurrence | A [Collection](library/collections.md), optionally shown in a Zone |
| Govern participation | Membership, discussion rules and moderation | A [Realm](products/community/realms.md) |
| Identify a person, group or resource | A stable destination behind a name | The owner of the record and [Paths](paths.md) |

Only a distinct task, actual audience and reason to return justify another workspace. A new
address can take someone to any of these destinations. It conveys no ownership, subscription,
editorial power or access. An independent [application or service](product-model.md#applications-and-services)
also needs a reason such as offline work or a different operating boundary.

## Books is a Zone

A books editor and a games editor should be able to make different sites by choosing
different pages, copy, languages, definitions and admitted lists. A third editor can use the
same starter twice for different audiences. Each saved Zone keeps its own identity. Assigning
a name, changing the theme or putting a site in guest navigation must never select an engine.

1. **Start with a plain guide.** Put text on Home and directions on a second page. Copy the
   second link. Changing the site audience affects both pages. Check the saved page as a guest
   before offering it as a public link. Withdrawing it must also stop the old link.
2. **Vary the content.** With the appropriate grants, configure an edition list on one site
   and a game list on the other. Use the same page reader, navigation, paging and return
   behavior. Preserve the Zone, page, list, choice and exact occurrence through a visit to a
   Subject. A list can be empty and still have a continuation.
3. **Try the wrong shortcut.** Point the Books entry at the plain guide. It must not fetch
   a chapter, show reading progress or issue a catalogue query just because of the shortcut.
   A real works list on a different Zone keeps its valid filters without that name. A mixed
   page must keep its other sections usable.
4. **Take a site away.** An optional shortcut with no binding can offer its declared built-in
   destination. A conflicting, invalid, unavailable or withdrawn binding must never widen the
   request to an unrelated catalogue. Keep a retry where appropriate. An explicitly supplied
   ISBN is still an identifier lookup with its own admission.

Keep title, edition, identifier and chapter semantics with [their owners](book-discovery.md).
A [reading position](products/personal/progress.md) belongs to the reader. Editorial page
structure belongs to Zone. When a second topic needs the same layout or action, improve
the shared capability and its callers. Avoid a new application, role, route family, store
or deployment per topic. Use an existing native directory for its own inventory.

The first release allows [static Zone pages](zones.md#public-exposure-boundary).
A starter does not open dynamic sources. Search, scoped catalogue rows, mounted Collections
and each list's underlying data still require the corresponding admission. A product plan,
a preview and a working direct URL cannot change these conditions.

## Portfolio decisions

Choose the next investment by the work someone can complete. These forty cases include
things people already do in REZICS. A later decision about a dedicated entrance leaves the
existing experience available wherever [scope](scope.md) permits it.

### Lead with two workspaces and a reusable site model

| Direction | First decision | Evidence that matters |
| --- | --- | --- |
| [Notes](knowledge-workspaces.md) | Start privately. Organize around a Subject when useful. Publish one chosen notebook revision | A writer reopens a note, follows a reference and shares one analysis without revealing its siblings |
| [Studio](products/creation/studio.md) | Give authors their own start and return, including work with no public record | The author revises a second chapter while the first published version remains readable |
| [Books](products/guides/books.md) | Configure discovery as a Zone and preserve native identifier, Library and reading operations | A guest distinguishes two translations, follows one, returns to the right list and repeats with an unrelated site |

### Try a direct task before opening another site

| Candidate | Where to try it | Keep investing if |
| --- | --- | --- |
| Memo | The first writing field in Knowledge, with no required title or Subject | A phone user can save once, find the older entry on a later page and add a link without making it public |
| Clip | [Connect](products/applications/connect.md), starting with a selected passage | A person comes back to the source and reuses exactly the reviewed text, keeping private annotations optional |
| Research | A published analysis with [exact references](knowledge/references.md) | A reader distinguishes a whole report from its cited paragraph and recovers the argument after one target disappears |
| Dialogue | [Conversations](conversations.md) in Studio and a public reply URL | The recipient can tell a reply's parent from its addressee, check the passage and cite it again |
| Compare | The [same operation](entity-analysis.md) for two editions or two other entries | A new reader can reproduce the question, inspect evidence and replace either side without guessing what missing data means |
| Cite | A record and a reader-supplied locator, such as a print page or recording time | A pasted citation identifies the right source and opens the record again, including when clipboard access fails |
| Lists | A [public Collection](products/personal/collections.md) and the exact starting occurrence | A reader continues after the second of two identical works, even when the curator moves it |
| Rank | A [board](products/community/boards.md) in a shared discussion | A second person reorders a copy, compares it privately and deliberately decides whether to reply |
| Worlds | [Atlas](products/knowledge/atlas.md) and Studio | An author previews a place at a given story date and the recipient sees it before later spoilers, without the author's journal |

Start Dialogue with one export the author can share. Review the selected branch and what is
missing before saving. Preview a public excerpt separately. Let a guest move from its second
identical phrase to the parent question and back. After withdrawal an old citation cannot
silently retarget another answer. If people only send whole conversations, retain the existing
Studio entrance. A new service to run models is unnecessary for this experiment.

### Keep the action where the person already is

| Direction | Existing home | When to reconsider |
| --- | --- | --- |
| Journal | Dates in Notes | People repeatedly plan and review a week independently of individual notes |
| Highlight review | A saved passage and its source | Scheduled review drives repeat use across unrelated works |
| Personal shelves | [Library](products/personal/library.md) | Managing individual physical copies and loans becomes a separate routine |
| Continue reading | Reader, progress and updates | Readers need a queue that spans independent providers |
| Questions | The relevant entry and discussion | Moderators maintain a reusable answer collection across works |
| Corrections | [Wiki](products/knowledge/wiki.md) and source evidence | Contributors need a cross-topic review queue with its own staffing |
| Interactive books | Studio and [Reader](products/applications/reader.md) | Authors and players return for independent playtesting or discovery |
| Author pages | Existing profile and published work | Maintainers need several curated pages, in which case try a Zone |
| Forums | [Realm](products/community/realms.md) membership and discussion | A community needs an editorial front page, which a Zone can supply |
| Updates | [Feeds](products/personal/feeds.md) and follows | People maintain subscriptions across external providers as a separate task |

### Prepare evidence before expanding

| Direction | Smallest useful example | What must be true first |
| --- | --- | --- |
| Read later | Reopen the exact saved passage on a second device | Retention, permissions and source changes are understandable |
| Study cards | Review a card and correct its source | A real schedule, editing and progress justify another daily habit |
| Reading clubs | A chapter-by-chapter group discussion | Organizers reuse a schedule and can manage spoilers and membership |
| Public notebooks | A writer selects a small series of analyses | Withdrawal, ordering and private ancestry remain clear across selections |
| Guide sites | One club authors and maintains a guide in a Zone | Another club can reuse its structure, verify guest visibility and withdraw it. Defer a separate Sites brand |
| Databases and boards | Two views of the same private records | Stable row identity, typed fields, edits and permissions work in both |
| Anime and manga | Where to continue after a season | An editor can maintain two reading routes through reordered or missing material |
| Film journals | A log tied to the cut actually watched | Contributors can distinguish versions and the owner controls the log |
| Soundtrack lookup | One scene and the exact recording | A second editor can verify the cut, time and credit |
| Music collections | Track, recording, release and owned copy | Matching these units survives reissues |
| Games | Follow one release across platforms | Compatible edition and platform data are maintained |
| Software alternatives | Compare options for one job | A named editor can reproduce the feature and version comparison |
| Visual novels | Identify a language patch and its edition | Platform, translation, compatibility and spoiler boundaries are clear |
| Papers | Trace a conclusion through a paper and a correction | Version and citation coverage support a reproducible trail |

### Hold the separate offer

| Direction | Why wait | Evidence that would change the decision |
| --- | --- | --- |
| Team wiki replacement | Page editing covers only part of the work | A group can delegate, remove access, audit changes, transfer ownership and leave with its records |
| Newsletters | A publication link solves distribution for the first experiment | Writers repeatedly need subscriber consent, scheduling, delivery and unsubscribe handling |
| Public model reports | Archive value and comparable evaluation are separate questions | The [benchmark owners](benchmarks.md) admit comparable methods, targets and evidence for public use |
| Recipe sites | A catalogue entry alone cannot support reliable substitutions | A maintainer can explain ingredients, measures, provenance and regional variants |

## Roll out addresses separately

1. **Start with native links.** Reopen a saved task from a bookmark or a message, with a
   fresh session, another language and a second account. Keep the same authorized destination
   through [sign-in](accounts/sessions.md). A shared result needs a durable resource address.
   Keep the sender's transient cursor, draft, local layout history and private notes out of it.
2. **Try a short first-party address.** A configured root can send the visitor to the
   existing workspace or to one confirmed public Zone on the canonical Web origin. Keep
   deep links there. A redirect tests recall and access to the first action. It does not
   demonstrate an independently hosted website. See the [Web contract](../apps/web/docs/public-pages.md).
3. **Host a product in place only when the visit benefits.** Give it an identifiable start,
   local navigation, recovery and help. Verify the actual service origins, callbacks, sign-out,
   uploads, language choice, cross-product returns, link previews and access withdrawal.
   Keep one [canonical public URL](seo.md) per language for the same reading. Existing
   [Handbook](../apps/handbook/README.md) addresses remain reserved.
4. **Make removal cheap.** Keep the ordinary links working if an alias is disabled. Plan
   redirects for issued public links before moving a canonical page. A failed or retired
   Zone must not become an unrelated search page. Domain provisioning, certificates,
   host registration, release and rollback stay with their [operators](../tools/release/README.md).

Do not infer an account, Realm, Zone, publication or product from a host label. An
allowlisted entrance can select a destination. The destination checks current access.
User-owned domains, wildcard allocation and general hosting need separate operating decisions.

## Decide from observed visits

Use comparable cohorts and change one variable at a time. First compare a route through
Home with a direct link to the same task. Then compare that direct link with a short address
to the same page. Separate new and returning users, language, device and acquisition channel.
A person following a public citation should not need an account merely to be counted.

| Decision | Count and denominator | Stop or revise when |
| --- | --- | --- |
| Is entry easier? | First successful task per eligible arrival, plus time to that result and wrong destinations | Faster clicks hide more failed sign-ins, lost work or wrong records |
| Does the workspace earn a return? | People completing another meaningful action within seven days per first completer with seven days of observation | A shortcut works as well as another home, or return requires unrelated navigation |
| Is the shared object useful? | Recipients reaching the intended occurrence, comparing or continuing per admitted shared visit | People only see a title, cannot verify a claim or must recreate the sender's choices |
| Does a name help? | Successful revisits and unaided address recall with the same destination and audience | The name adds no value beyond the route, confuses the audience or increases support work |
| Can the site be maintained? | Time to correct a representative error and remove a withdrawn item across current placements | A new topic requires a fork, stale copies or an unstaffed moderation queue |

Set a minimum useful improvement and observation window before each trial. Report the
denominators, uncertainty and failed visits alongside successes. The seven-day window is
a proposed comparison for frequent tasks. Use a chapter cycle for serials and recipient
success for occasional tools. Record no private bodies, search terms, source URLs or clipboard
data for these counts. Use opt-in research where existing measurement cannot answer the question.
Any unintended disclosure, silent loss or widening of access stops the affected trial.
These are decision criteria. No adoption, retention or search ranking gain is assumed.
