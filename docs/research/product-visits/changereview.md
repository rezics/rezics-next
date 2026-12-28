# A correct handle with the wrong operator

[Current contract](../../../apps/auth/automation.md#automated-account-creation)

Avery enters `Atlas_Digest` from Atlas Editors. The review shows
`@atlas_digest`, as expected. But **My account** would make Avery personally
responsible for the digest. Choosing Atlas Editors instead changes who the
public will see as the operator. Checking the spelling alone misses that
mistake.

The [original review](accountdecision.md) showed the operator, the handle and a final checkbox.
There was no way to fix either answer on the page. Browser Back could leave
the task. The sibling [account switch](../../../apps/auth/src/operator-session-opening-page.tsx)
has a Cancel link to Account and checks the current session after an uncertain
switch. Cancel suits someone abandoning a switch. It would throw away useful
work here.

## Returning to the decision

The [GOV.UK Check answers pattern](https://design-system.service.gov.uk/patterns/check-answers/#let-users-go-back-and-change-their-answers)
places a change action by each section. It recommends repopulating the answers,
asking any newly necessary questions and returning directly to review.
[GOV.UK Frontend v5.10.2](https://github.com/alphagov/govuk-frontend/blob/v5.10.2/packages/govuk-frontend/src/govuk/components/summary-list/template.njk#L3-L18)
supports distinct destinations and accessible descriptions for repeated actions
in the summary list. This comparison covers the public manual and the
[MIT-licensed template](https://github.com/alphagov/govuk-frontend/blob/v5.10.2/LICENSE.txt).

Separate links work well when answers came from different pages.
Here both answers share one short form and require one new review together.
Use one **Change details** button beside the heading. The button returns to
the selected radio, or opens the manual field and focuses the typed account
ID. The handle follows it in the same form. The reader can correct either
answer without leaving the page or touching the approval button.

In the [mounted organization example](../../../apps/auth/src/stories/account/managed-accounts/create-operated-actor.stories.tsx),
returning to the personal choice restores `Atlas_Digest`. The linked organization
can appear with only its short ID when the latest advice names Avery. Selecting
it and reviewing again obtains the current name before a new confirmation.
The earlier checkmark cannot approve that change. The operator and handle
still pass through the ordinary validation and selected-operator read.

## When to withhold the action

Suppose the same account and handle are visible after a reply was lost.
The original creation might already exist under Avery. Offering a corrected
creation under Atlas Editors could produce a second operation while the first
is unresolved. Keep the same-request recovery path even after the reader
dismisses the history. The review must still match the exact unsent attempt
at activation. If that attempt changed or cannot be cleared, stop editing.

Local synthetic visits covered Traditional and Simplified Chinese. Touch at
320 CSS pixels changed Atlas Editors to Avery. Keyboard at 390 and 1280
changed Avery to Atlas Editors. Both directions kept the handle, returned
focus and required fresh confirmation. The manual ID and restored review
used the disclosure. Refusal and unknown-result screens offered no change
action. A synthetic submission marker arriving after the review appeared
blocked correction and allowed only the original review on Retry. These
visits stopped before submission. They provide no evidence of
live authorization, command delivery, or browser history across real origins.
