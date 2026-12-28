# Supplied Person and Character names

`PeopleNamesEntry` reads only the supplied public labels and aliases through the bounded
[model](model.ts). Person and Character mount it through
[ProfileFactDetails](../people-facts/visit.tsx). The entry never fetches names or infers spellings,
language roles or permissions.

Preparing reader preferences, including default values, and refreshing equal-valued preferences
preserve the open disclosure, local spelling filter, language/name windows and current
Sources/Terms handoff. Preparation during pending native advice keeps that existing request and
allows its current reply. Spoiler and suitability disclosure retirement belongs to
[PeopleFacts](../people-facts/visit.tsx), not this supplied-name identity.

The entry still binds public observation and release identity plus exact Subject, type, revision,
Context and locale. The shared [names lifetime](../work-names/lifetime.ts) owns browser observation,
viewer/credential and departure retirement, including permanent retirement on source reuse after
replacement. Preference preparation cannot restore withdrawn names, old advice or old links.

[Native advice](../work-names/advice.ts) keeps its existing lifetime and explicit retry policy.
[Names handoff](../work-names/navigation.tsx) owns frozen return operands and surviving exact-name
focus. [Local navigation](navigation.ts) binds the supplied origin and selected Realm. Sources and
Terms keep their [reading](../subject-sources-page.tsx) and [command](../subject-terms-session.tsx)
contracts. Preference observations neither replace a return binding nor move focus off a connected
control.

## Choosing and copying a spelling

Person and Character give **Names and aliases** its own row below the primary facts. Opening the list keeps the
biography and identifying facts in view without opening the citation controls or secondary profile fields.
The [Subject caller](../../pages/subject.tsx) keeps the same public reading across unrelated renders.
A changed source, subject, related material, account or summary creates a new observation. Work overviews
offer **Titles and aliases** separately from their tools and retain their own original-language evidence.

The unpartitioned Global overview is public for every visitor. Its anonymous page read does not identify
the browser viewer. In that case [Work titles](../work-names/entry.tsx) use the browser observation and
request current edit advice only when opened. Preserve the requested reader for Realm, board and
reader-specific visits. Profile edits remain subject to the destination’s admission and readback.

Show the language in the interface language and its own script when they differ. Label the spelling that
matches both the displayed language and exact page name. Each spelling has its own direction and language.
Keep names, aliases and titles distinct and retain both roles when an exact spelling has both. Search only
the current list. Keep punctuation, accents and scripts intact. Expand short groups and matches directly.
Retain eight language groups per page, 24 spellings per group page and the shared 8192-byte handoff bound.

Copy uses the exact spelling. A blocked attempt leaves focus on Copy and adds a read-only field next in
keyboard order. Tapping or focusing that field selects its contents for manual copying. Manual recovery
belongs to the same spelling. Keep the method out of navigation state.

## Return from Sources or editing

[Names navigation](../work-names/navigation.tsx) restores the disclosure, filter and window before
orienting to the surviving language, role and exact spelling. Changing the filter discards the old group
indices. Keep Details independent even on return. When a returned row is still focused and delayed content
moves it beyond the reading area, bring it back into view. Stop on visitor input, another focus, retirement
or departure. A deliberate collapse leaves focus on a visible summary.

The [routed Person story](../../../stories/subjects/people/people-profile-reading.stories.tsx) follows
the Japanese spelling to Sources and back. The [mixed-script example](../../../stories/subjects/people/people-names.stories.tsx)
compares similar aliases and exercises long lists. The mounted [name](../../../../tests/people-names.test.tsx)
and [source return](../../../../tests/people-names-source-visit.test.tsx) cases cover preparation, retirement,
copy recovery and exact return.
