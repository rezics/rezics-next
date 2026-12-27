# Which build should I take to an offline Android device?

[Current contract](../../../apps/web/src/features/catalogue/software-releases/README.md#choosing-one-file)

**Use REZICS to compare cited releases and choose a file for further checking. Keep the
distribution’s build page open for device and channel requirements.** Suppose a field team
is replacing Todoist. It needs offline tasks on Android 7, arm64 hardware and a known licence.
A second team needs Android XR. A recommendation for the same app can change twice before
anyone opens an installer.

## From a recommendation to a specific file

I read indexed public views of [AlternativeTo’s open source Android alternatives to Todoist](https://alternativeto.net/software/todoist/?license=opensource&platform=android)
and the [Tasks.org entry](https://alternativeto.net/software/tasks-astrid-to-do-list-clone--org-tasks/about/).
One view narrows the application list. The other separates pricing, licence, platforms,
features and reader experience. Offline use and subscription concerns both deserve investigation.
Neither a community endorsement nor the presence of F-Droid among the platforms identifies a build.
Browser verification blocked a direct visit. I could not confirm how a saved selection survives a
change of filters there.

I opened the public F-Droid listings and compared their **Versions** sections. Each offered
a suggested version, older builds, permissions, a source archive, a build log and a signature.
These are observations of the displayed records. I did not download, install or run either package.

| F-Droid entry | What the record settles | What still needs checking |
| --- | --- | --- |
| [Tasks.org](https://f-droid.org/en/packages/org.tasks/) 15.15, code 151504 | The listing names GPL-3.0-only. The build lists arm64-v8a and three other ABIs, Android 8.0 minimum and a 25 MiB APK. | Switching to 15.14.2 (151414) reduces the listed size to 24 MiB but leaves the same minimum. A build for this CPU can still exclude the device. |
| [Super Productivity](https://f-droid.org/en/packages/com.superproductivity.superproductivity/) 20.4.0, code 2004009000 | The listing names MIT, describes offline use and shows an 18 MiB APK requiring Android 7.0 or newer. | No ABI line appeared for that build in my visit. I would investigate it first on Android 7, leaving arm64 and the actual offline workflow open. The listing alone cannot establish the rights of every file. |

**Change the requirement to Android XR.** The [Tasks 15.15 changelog](https://github.com/tasks/tasks/blob/15.15/CHANGELOG.md)
mentions the board view on XR. The F-Droid page mentions XR too, specifically limiting support to
Google Play. Matching those words twice would recommend the wrong channel. In the
[15.15 app build script](https://github.com/tasks/tasks/blob/15.15/app/build.gradle.kts) I found
separate generic and Google Play variants with store-specific dependencies. Its
[version catalogue](https://github.com/tasks/tasks/blob/15.15/gradle/libs.versions.toml) sets the
minimum SDK to 26. The [tag’s licence](https://github.com/tasks/tasks/blob/15.15/LICENSE) is GPL v3.
This explains why I would check the store variant. The script alone does not prove what ran in a
particular build. Even the [upstream release list](https://github.com/tasks/tasks/releases) marked
15.16 latest while the F-Droid view suggested 15.15.

## Carry the decision back to the catalogue

The [discovery study](alternatives.md) starts with a task and no second name. The next decision
belongs to the software release reader. A public Compare link still describes two subjects. The
team’s private requirements, discarded results and file choice do not belong in that link.

| Action | REZICS result | Limit |
| --- | --- | --- |
| Keep alternatives from different search pages | The [finder](../../../apps/web/src/features/catalogue/software-alternatives/finder.tsx) retains exact release IDs. The shortlist has one editable set of requirements. | Existing Search permissions apply. A listing filter narrows discovery only. Changing search words does not silently change the shortlist. |
| Check a candidate again | [Fresh readings](../../../apps/web/src/features/catalogue/software-alternatives/candidate.ts) separate the release version and licence statements from descriptive text. Follow the release or inspect the citations. | Exact spelling and a visible source can support a licence match. No inference from the parent application, a licence family or the file extension. |
| Decide between same-name builds | Follow the release’s file pages. Check descriptions against the target and inspect technical facts and their sources. Choose or replace one file. | No score combines a text mention with a sourced fact. File identity, size and hash cannot establish compatibility, installation rights or behaviour. |
| Leave and return | Reopen the shortlist in this tab. A changed or missing association requires fresh inspection. Correct a requirement or remove an unavailable candidate without losing the rest. | This is local working state. It neither syncs to another device nor requests package contents. |

In the fictional [interrupted Web example](../../../apps/web/src/stories/subjects/software/software-showcase.stories.tsx),
keep Sky Ledger before retrying the second page. Its Linux mention says export support ended.
Keep Birch and Tern next. Tern has no declared version. Birch has two identically named files
after twelve map archives. An arm64 mention distinguishes one description, which also names
glibc 2.36. A machine with an older runtime changes the decision again. I would leave that
file unconfirmed until the publisher supplies applicable evidence. A stronger recommendation
would require release and build specific platform facts with provenance and a way to account
for withdrawn support.
