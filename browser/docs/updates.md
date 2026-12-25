# Updating Chromium Stable

`browser/chromium.pin` holds one upstream source tag for Linux, Windows, macOS and Android.
From the repository root, run `python3 browser/tools/updates/check.py` for a read-only check.
It needs Git, Python 3.10+ and network access. It never changes the pin or contacts GitHub to publish results.

The checker reads the latest ChromiumDash Stable entry for
[Linux](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Linux&num=1),
[Windows](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Windows&num=1),
[Mac](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Mac&num=1) and
[Android](https://chromiumdash.appspot.com/fetch_releases?channel=Stable&platform=Android&num=1).
All four must respond. Releases can be staggered. To pick up fixes promptly, use the highest
numeric four-part version published to **any** of those feeds. A candidate can lead another
platform's release, so inspect the full platform list before adopting it.

Equal or older versions leave the pin alone. A newer version must resolve at
`chromium/src/+/refs/tags/<version>` to the Chromium commit reported by Dash.
The checker then applies the ordered patches to a sparse copy of upstream sources.
To reproduce just that step, check out the recorded REZICS commit in a worktree and run
`python3 browser/tools/browser.py check --version <version>` using the candidate from the issue or PR.

## Enable the workflow

1. The workflow runs in `rezics/rezics-next` on the default branch `dev`. Enable Actions and Issues. Under
   **Settings → Actions → General**, allow GitHub Actions to create pull requests.
   Repository rules must allow the bot to create `codex/browser-chromium-*` branches and draft PRs.
2. Start **Actions → Chromium Stable → Run workflow** on `dev`. The
   [workflow](../../.github/workflows/chromium-stable.yml) also runs daily at 05:17 UTC.
   Runs are serialized. A manual dispatch from another ref skips the jobs.

The GitHub-hosted runner uses the repository's temporary token. Discovery and patch application
have read-only access. Separate jobs can create branches and PRs or maintain issues.
Jobs use the same trusted commit on `dev`, with no persisted credentials. Only the read-only
component builders need the rest of the repository.
Commits elsewhere in the monorepo can land during the check. A concurrent change under
`browser/` stops publication until the next check.
No signing keys, external AI service or personal token are needed.

## Product inputs

A new draft PR, a manual dispatch, an outstanding component issue or an untracked
failure of the preceding platform matrix triggers a build of
both Rust hosts on Linux, Windows and macOS. Linux also assembles Workspace and Vault for
desktop and Android. The matrix uses the trusted product sources that proposed the pin.
It never executes changes from a PR. Components have no dependency on a Chromium checkout.

If a platform fails or cannot obtain a runner, the workflow maintains one separate
component issue with job links and recovery steps. A later successful matrix closes it.
A successful patch check alone leaves it open. If a hosted job is cancelled before
it starts and the tracker is skipped, the next run reads the preceding failed workflow
and retries the incomplete matrix. A deliberate cancellation of the whole workflow
does not request a retry. Run the workflow manually to resume it.
Full native Chromium builds still require dedicated storage and platform dependencies.

## Dedicated builders

Use a clean checkout of an approved `dev` commit on each build host. Install the
[prerequisites](../README.md) and prepare the Vault dependencies before building. Set
`REZICS_BROWSER_WORK` to dedicated storage for that builder. Keep the pinned developer
checkout separate. Run one job per directory. Do not attach a personal workstation as a
[public Actions runner](https://docs.github.com/en/actions/reference/security/secure-use#hardening-for-self-hosted-runners).

```sh
python3 browser/tools/candidate.py --jobs 12
python3 browser/tools/candidate.py --android --jobs 6
python3 browser/tools/candidate.py --android --android-cpu x64 --jobs 6
```

Android defaults to ARM64. Choose `--android-cpu x64` for an x86-64 emulator.
Both builds can reuse an Android checkout sequentially. Each has its own output directory.
Use the same product revision and explicit `--version` for both when comparing results.

Keep each builder's source and output trees at a stable filesystem location between
updates. Copying a populated Chromium tree can invalidate the incremental build even
when only `chrome/VERSION` changed upstream. If a small update starts a large rebuild,
inspect `siso_explain` in the affected output directory. For example, regenerating the
system module map can cause thousands of dependent C++ files to compile again.
After an interruption, wait for the builder to exit and rerun the same command with
the same tag and checkout. Keep the prior build receipt for the profile upgrade check.

The command uses the same Stable discovery and patch check as the scheduled workflow.
It exits without compiling if there is no newer candidate. It fetches the verified tag,
checks the upstream commit before dependency hooks, builds and archives the result locally.
It never checks out a PR branch or edits the repository pin. To reproduce a particular
build, append `--version <four-part-tag>`. This explicitly selects that upstream tag
without consulting release feeds. Keep a build log on the host.

Add `--report` on a trusted builder to send the outcome through the GitHub CLI.
The CLI needs permission to dispatch the
[report workflow](../../.github/workflows/browser-native-result.yml) on `dev`.
Use a dedicated environment without personal data or signing material. The command
removes GitHub token environment variables from build subprocesses. This does not isolate
the machine's credential store from build code. Only run trusted sources.

The workflow accepts a platform, tag, upstream and product commits and either the failed
stage or a successful archive report. It checks the product revision against published
`dev` history and the upstream revision against the tag. Each platform and tag has
its own issue. A report from an older product revision cannot close a newer failure.
The bot receives no local logs, filenames or binaries. Release approval and independent
verification are separate decisions. Dispatch is asynchronous. Inspect the
returned run for tracker failures. Cancellations and modified checkouts do not report
success. Discovery failures remain with Chromium Stable.

The [Android launch and restart check](android.md#check-a-fresh-launch) uses this workflow.
Each Android architecture has independent build and startup issues. For example,
a successful ARM64 build cannot close a failed x86-64 build. An emulator launch
can only resolve a startup issue for the matching architecture and Chromium version.
Run the [APK upgrade check](android.md#check-an-apk-upgrade) on a separate emulator
to verify a profile across an Android package update.

## Desktop profile upgrades

Use two trusted local development archives for the same platform and architecture.
Install Node.js and the Vault workspace dependencies, including Playwright. Use a
current Python release with [tarfile extraction filters](https://docs.python.org/3/library/tarfile.html#extraction-filters)
on Linux and macOS. Pass the receipts beside the archives. The checker verifies
the local checksums and versions. It cannot authenticate a publisher.

```sh
python3 browser/tools/desktop_upgrade.py --upgrade-from /baseline/build.json /candidate/build.json
```

The checker extracts both builds to temporary storage under `REZICS_BROWSER_WORK`.
It creates an offline, sandboxed profile, pins a fictional site and stores a random
login in a new local vault. The baseline must reopen its own profile successfully
before the candidate gets it. The baseline exits unlocked. The candidate must show
the saved link and REZICS Account, start with Vault locked, restore the same login
after unlock and return from Settings without replacing the Authenticator tab.
Locking Authenticator must also lock Passwords. Unlocking Passwords must leave
Authenticator locked. After unlocking both tabs, locking from the profile menu
must return both to their password prompts. The [account check](../tools/upgrade_account.mjs)
keeps the browser offline. It checks that an unavailable issuer shows a connection
error and a retry with an intercepted HTTP 401 shows a signed-out profile.
The checker discards the profile and both extractions.
Keep real profiles out of this flow.

Add `--upgrade-from /baseline/build.json` to the desktop `candidate.py` command
to run this check after archiving. Add `--report` to either command to report the
outcome. Baseline, environment, launch and teardown errors fail locally. A candidate
failure in Workspace, Account or Vault opens or updates an issue for this platform,
architecture, baseline revision, baseline Chromium tag and candidate tag. Only a
successful upgrade covering the same combination can close it. The build result
remains separate. A local upgrade does not qualify installation, signed updates,
hosted sync or removal. For a packaged Linux build, qualify the
[signed Fedora transaction](fedora.md) separately.

## Review a candidate

On success, the updater creates a pin-only commit on `codex/browser-chromium-<version>` and opens a
draft PR against `dev`. An existing PR for the same branch, including a closed one, suppresses
another proposal. Reopen a dismissed PR manually if the decision changes. A newer candidate
gets its own branch. Review any manual work on superseded PRs before closing them.

The sparse check covers patch applicability. Before merging, review the upstream changes
and perform full builds on suitable hosts from the proposed commit.

| Target | Sync | Build |
| --- | --- | --- |
| Linux, Windows or macOS on its own host | `python3 browser/tools/browser.py sync` | `python3 browser/tools/browser.py build` |
| Android on Linux | `python3 browser/tools/browser.py sync --android` | `python3 browser/tools/browser.py build --android` |

Use the Python launcher available on the host. Smoke-test startup, navigation, account and
workspace behavior and each changed integration on the target. Record results in the PR.
[GitHub may require approval](https://docs.github.com/en/actions/concepts/security/github_token)
for PR workflows started by the temporary token. Review and merge manually.
The updater neither merges nor distributes a browser.

## Recover a failed update

The updater maintains one open browser-specific bot issue for the latest failed attempt. It records the stage,
available versions, source revision and workflow log. Keep investigation notes in comments.
Further failures refresh the description. A successful cycle closes the issue, including when
the release is already pinned or has already been proposed. If the runner or issue API itself
is unavailable, check the failed Actions run directly.

- **Discovery or tag mismatch.** The checker retries network and JSON failures twice.
  Inspect all four feeds and the tag. Allow time for replication and retry. Keep the revision check in place.
- **Patch failure.** Give the repair agent the issue, recorded commit and failing patch log.
  Reproduce the check. Adapt the patch and affected product code to the upstream change.
  Keep patch order and intended behavior. Confirm the current pin and the candidate both
  apply before landing a repair on `dev`. If they require incompatible patches, review the
  new pin and repaired series together in a manual PR with the same build checks.
- **Publication failure.** Check branch rules and the Actions PR setting. A retry reuses a
  branch without a PR only if its entire tree and single parent match the expected proposal.
  If `dev` moved or a person edited the branch, inspect it and preserve those changes.
  Finish a manual PR or move the branch aside before retrying. The bot never overwrites a branch.

After landing a repair, dispatch a **new** run on `dev` to pick up its latest commit, or wait
for the next daily run. Re-running an old attempt uses its original checkout.
