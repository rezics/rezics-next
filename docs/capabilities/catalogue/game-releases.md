# Compare game releases

Start with a [game and its editions](games.md#read-a-game-work-and-its-editions).
[Filter by platform and language](games.md#choose-a-release-for-a-language-or-patch),
then open a release to check its requirements and terms.

## Check a device against a build

On the release's **Requirements** page choose **Compare a device**. Selecting a device fills
in one reported configuration. Check the build, system, graphics and input before relying on it.
The choices stay on this page. No device scanning or installation data is involved.

A device report is a separate cited statement for a single platform. Record who reported it,
the device model, system, graphics, input, build, report date and the last day it applies.
Include text legibility and accessibility options when tested. An author statement, player report
and platform review remain separate. A source label describes the linked report and confers no
platform endorsement. Conflicting reports remain visible. The supplied review deadline uses a UTC
calendar day. A changed configuration, missing report or expired result gives no positive assurance.

## Release access

`rezics:gameAccessStage` identifies one exact release as `demo`, `playtest`, `early-access` or `full`.
Keep eligibility, sign-up, feedback and save transfer on that assertion with a source. A playtest needs
an end day and eligibility. Its application form needs an application deadline. Use Gregorian UTC
calendar days, including both endpoints. Record any invitation batches in the eligibility terms.
Use a separate release for a full version, even when its saves are compatible with a demo.

The release page offers the provider's form through its deadline. The provider manages invitations,
entry and revocation. An ended or ambiguous window suppresses the release's acquisition actions.
An ended test keeps feedback and navigation to the related work's releases. No automatic fallback
opens another release. A change of stage never edits Library status, grants or save data.

## Compare editions and add-ons

Choose **Compare editions and add-ons** from the game or open **Contents**. Use **Compare** on
up to four entries and **View comparison** to return to the comparison. Select the actual release
for each entry that has more than one. On a named content edition or bundle, `rezics:includedWork`
describes the contents. A distribution links to that edition or bundle with
`rezics:gameDistributionOf`. Add-on releases continue to use `schema:exampleOfWork`, with separate
assertions when several works share a distribution.

Each selection rereads its disclosed membership, one release page, one included-work page where
applicable and at most one selected release. Use the full entry to inspect further contents.
Only explicit, cited `rezics:gameIncludedRelease` and `rezics:gameRequiredRelease` assertions identify a
particular package component or required base distribution. Use the software version qualifier
for its exact version. Publish `rezics:gameMarket` and `rezics:softwareLicense` on the distribution.

In Global, signed-in players with Wallet shop access can expand the private offer list. Select
the base or component as well to compare its license. A single matching target and version on
this Wallet page can establish a separate license or show the current listed price. Price
differences compare unowned listings in that same asset before buyer-specific promotions and
dependency costs. Wallet rechecks the exact offer and prepares the final quote. No inferred
discount or grant follows from a shared work, a trial, local files or a release on another platform.
