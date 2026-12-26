# Reviewing application access

2026-12-24 · Public support documentation viewed at 2320 × 1311 in a desktop browser. These are documented
journeys. The private views, exact layouts, mobile interaction and authenticated writes were not observed.

## Reference paths

- [Apple](https://support.apple.com/en-us/102571) leads from sign-in and security to a list of apps and
  developers. Inspect information shared with the selected party before ending access. The user may be
  signed out and one developer can represent several apps.
- [Google](https://support.google.com/accounts/answer/13533235?hl=en) distinguishes using an identity to
  sign in, linking accounts and sharing selected data. The right question depends on the connection.
- [GitHub](https://docs.github.com/en/apps/using-github-apps/reviewing-and-revoking-authorization-of-github-apps)
  starts in settings under applications. Find the apps the user authorized, inspect a grant and revoke
  it if needed. An app's management and the user's authorization are separate tasks.

## REZICS decision

Give connected apps a direct route from Account, alongside security checkup, devices and activity.
A directory alone buried this task among device pairing, app ownership and developer settings. Collapsing
every group made a reader open multiple headings to compare choices. The short review group leaves routine
tasks visible and the irreversible account action separate. Keep a side checkup on wide screens and a
short return link on narrow screens. The sign-in forms stay mounted while the reader moves between sections.

Lead with grants, then owned apps. GitHub's list and separate grant review keep the user focused on one
authorization. Google's connection types make the distinction between sign-in and other access visible.
In REZICS a full-width row leaves room for a discriminator and a warning together on phones. A two-column
gallery splits both across lines. Keep one activation per row and put removal in the selected app's review.
Show distinct client IDs when names repeat, with full identifiers available in detail and at confirmation.
An app with no current permissions needs no list of scopes. If descriptions are missing, preserve the exact
identifiers together with one warning. Keep the selected app, intended removals and consequences visible at
confirmation. Authority and recovery stay with [Auth](../../apps/auth/security.md#security).

## Reproduction

Use Account Storybook at 390 and 1280 with Traditional Chinese and long identifiers. Compare Account Home
signed in with new activity and a failed identity read. In Account Security, follow Connected apps, use
Back and press Tab. On a direct visit, the target appears only after the private read. In Consent Permissions
compare Unnamed Applications with Review Unnamed Applications. Enter review, cancel and check which button
receives focus. [Account examples](../../apps/auth/src/stories/account/) include the role-specific fixtures.
UX-RENEW UX-01 and UX-02 exercised these interactions in local Chromium. Native authentication, persistence
and a live revocation need separate evidence.
