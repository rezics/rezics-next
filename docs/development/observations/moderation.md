# Earlier results for reports and moderation

[Earlier acceptance results](../continuous-improvement.md)

Read each observation against its named revision and environment. Check [current release scope](../../scope.md) before relying on an earlier result.

## CI-MOD-01 · Board signal disposition · verified

Community and Moderation owns the [Content signal](../../../services/kernel/src/content/publication-frequency.md) and its
Web queue. The review command, pending/history controls and generated contracts are on `dev` at `7717c80e2b4b`.
Six focused Web cases passed. The mounted HTTP case passed 47 assertions for precise disposition, replay and
revoked authority. Public Storybook at `41e3a62d8248` passed eight desktop and phone cases with no accessibility
violations. The physical keyboard and touch journeys preserved the receipt and queue destination.

## CI-MOD-02 · Open the exact Catalogue report · verified

Community and Moderation published the Workbench-to-Catalogue link and exact report read in `41e3a62d8248`.
Nineteen focused Web cases passed, covering exact identity, refresh, return and hidden Subject refusal.
The landmark fix `dc06c23f64dc` passed ten focused Catalogue cases. The
[routed Storybook](https://storybook.rezics.com/?path=/story/pages-moderation-catalogue-workbench--queue)
passed built-in interaction and an independent keyboard and touch replay at 1280 and 390 pixels on the same
public artifact. The exact case, captured queue, Back and Forward were exercised with synthetic responses.
Both viewports exposed one AppShell main landmark and axe reported zero violations.

## CI-MOD-03 · Report an exact public Account profile · verified

Content and Moderation owns the ordinary profile report journey. Accounts and Access own the exact profile
evidence and reviewer authority. Accept an eligible reporter's receipt, a scoped human review of the same case,
withdrawal, and refusal without exposing private profile or suspension information. Profile contributions retain
their individual report targets. Focused Web coverage passed 27 cases and 541 assertions. The unified producer
`94cc9b66c0b6` emitted the official artifacts with the installed Collection contract preserved. The corrected
Account-only run B `mx6woqmc-530be469` passed 124 assertions through the mounted Auth and Kernel entry points.
Origin `ddddde6e5d2c` includes the native Account journey and the generated contracts. The
[public story](https://storybook.rezics.com/?path=/story/pages-accounts-public-profile--report-profile)
at `0b4af9e08e522` passed built-in play and separate physical keyboard and touch replays at 1280 and
390 pixels. The fixture asserts one report, the exact Account and profile version, and a private read of the
same receipt. Each manual replay opened that exact receipt, exposed one main landmark and had zero axe violations.
[Public Storybook build](https://github.com/rezics/rezics-next/actions/runs/47018818061)

## CI-MOD-04 · Observe six Board publications across a minute boundary · verified in shadow

The native aligned baseline `fcef06dde64f3` passed 73 assertions on B `mx6xi2m9-151f068d`. Six committed first
publications across two UTC minutes in 24 seconds produced no aligned signal. The same-minute 25-second group
produced one. The sparse and exact 60-second controls stayed below the rule.

The durable event-time shadow on `e00011a9f345` passed eight native tests and 310 assertions on B
`mx706zt7-c8408fcf`. It retained the exact cross-minute anchor, settled while idle, and covered out-of-order delivery,
replay, withdrawal, microsecond boundaries, and explicit incomplete coverage. Real Account deletion closed admission
while a prior permit was in flight. Content acknowledgement waited for the Board state and its Account locator to be
removed, and stale replay could not recreate them. The existing Board queue, human review and classifier kept their
existing entry points. Official Content schema and client declarations came from A `mx6z1qd6-ff873ac1`.
[Content owner contract](../../../services/kernel/src/content/publication-frequency.md#event-time-shadow-comparison)

## W32 · Follow a scoped Post report through decision and appeal · verified

The [native Post case](../../../apps/web/tests/native/native-moderation.host.test.ts) matches the reporter's
form, Website response, receipt link and native report ID. `290d54e438daf` bound the preview fixture key.
`80b13f958398c` covered staff admission and cross-Realm refusal. The scoped Realm case passed on
`d961896271e95`. The Post stopped when its author could no longer open the private decision after takedown.
`443f7f94e5187` restored that link without exposing the withdrawn Post.

On `03593dab772de` the Post case reached the exact report, receipt, out-of-scope refusal, decision,
private notice and first appeal (HTTP 201). The second form timed out before proving duplicate refusal.
`69dc046b28030` prepares both drafts before either conflicts and uses the current workbench link.

The native Post case passed on `04bbaa4d9fbf1` with the production Web bundle. The first prepared appeal
returned 201. The second returned 409 and left the same pending appeal. The wrong publication place and
self-review were refused. An independent authorized reviewer reversed the decision, the original Post
became readable again and the resolved appeal left the active queue. The reporter's final receipt matched
the original report and kept the private decision and appeal statements hidden.

That case restored a published Post. Subsequent changes in `8455a66801ef3` and `885a9cd011ffe` preserve the
prior visibility and independent holds for a whole Post or Thread. Their draft, protected and overlapping
decision paths have source review only.
