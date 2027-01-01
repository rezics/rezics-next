# Following in Storybook

[Library and progress](library.md#following) · [Reader guide](../../../../docs/products/community/follows.md)

The [browser route](../../src/routes/library/following.tsx) leaves the first read to the [list](../../src/library/mine-following-page.tsx).
Unavailable (503) and Error (500) keep the retry control in the list. FirstListRecovery retries the initial
unfiltered read. SameCursorRetry starts with a successful read.

| Route | Outcome | Viewer | Story |
| --- | --- | --- | --- |
| apps/web/src/routes/library/following.tsx | Browse different target types | member | apps/web/src/stories/library/following/library-following.stories.tsx#SignedIn |
| apps/web/src/routes/library/following.tsx | Distinguish same-name Pages and remove a withheld publisher | member | apps/web/src/stories/library/following/library-following.stories.tsx#PublisherPages |
| apps/web/src/routes/library/following.tsx | Nothing followed yet | member | apps/web/src/stories/library/following/library-following.stories.tsx#Empty |
| apps/web/src/routes/library/following.tsx | Twenty items | member | apps/web/src/stories/library/following/library-following.stories.tsx#LongContent |
| apps/web/src/routes/library/following.tsx | Recover inline when the first list request fails | member | apps/web/src/stories/library/following/library-following.stories.tsx#FirstListRecovery |
| apps/web/src/routes/library/following.tsx | Retry the same Collection filter and cursor after an interruption | member | apps/web/src/stories/library/following/library-following.stories.tsx#SameCursorRetry |
| apps/web/src/routes/library/following.tsx | Only the selected target’s inspection is denied | member | apps/web/src/stories/library/following/library-following.stories.tsx#InspectionDenied |
| apps/web/src/routes/library/following.tsx | Reopen a changed target after losing and regaining list access | member | apps/web/src/stories/library/following/library-following.stories.tsx#ReturnReadmission |
| apps/web/src/routes/library/following.tsx | Unavailable target | member | apps/web/src/stories/library/following/library-following.stories.tsx#HiddenTarget |
| apps/web/src/routes/library/following.tsx | Unfollow a target that can no longer be opened | member | apps/web/src/stories/library/following/library-following.stories.tsx#RemoveUnavailableTarget |
| apps/web/src/routes/library/following.tsx | Unfollow fails | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowFailure |
| apps/web/src/routes/library/following.tsx | Open Kokoro from its row | member | apps/web/src/stories/library/following/library-following.stories.tsx#ListRowBehavior |
| apps/web/src/routes/library/following.tsx | Open the unfollow sheet on phone or menu on desktop | member | apps/web/src/stories/library/following/library-following.stories.tsx#UnfollowMenu |
