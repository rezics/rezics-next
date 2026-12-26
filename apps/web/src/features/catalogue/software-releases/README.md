# Software releases

The application holds its own cited license declarations and an optional explicit current release.
An upstream release is an independent Subject with its own version, date, application association and cited
license. Changing the application's license or current selection does not alter a past release. An application
license never fills in missing release rights. A declared license identifier, expression or name stays as cited.
Content, catalogue sources, media and Launcher distribution artifacts retain their own rights and identity.
Release subjects and association statements use the ordinary Semantic editor and candidate review.

## Reading and return

The application overview shows the license and the designated release after About. On the overview and
in Releases, a single `rezics:currentSoftwareRelease` selection permits one point read. Check identity,
Context and the release's unique `rezics:releaseOfSoftware` association before marking it current.
Application page metadata includes the released definitions for `schema:softwareVersion` and
`schema:datePublished` to validate the selected release's values. The release owns both facts.
A newer date, position in the list or version suffix establishes neither a designation nor a stable channel.

The routed Releases view reads the planned inverse window of 12 memberships. The standalone links
reader requests 20. Keep native order, the exact membership and the authorized description. Use a
short identifier for rows whose visible content still matches. Keep the continuation even when every
row is unreadable. A denied point read suppresses the corresponding stale destination. A transient
failure leaves independently disclosed history available without a current marker.

The release heading groups the exact version, date, application and cited license. Follow disclosed
`rezics:releaseNotes` to the document, `rezics:distributedOn` to a platform and `rezics:hasFile` to
the individual media record for technical details. A platform listing supplies no runtime requirements.
Use the Subject Sources section for the release's references and the ordinary Details and Credits views
for further inspection.

Ordinary same-tab links preserve the localized origin and Realm. Notes and files return to the release
heading. The history return retains the Releases node and opaque cursor. Restore keyboard focus by
release and membership IDs. If the row has disappeared, identify the change at the list and keep
the remaining rows usable.
