# Staff permissions

Staff permissions opens the [resource grant editor](../../accounts/resource-access/README.md) for the Global
Context. The [session page](../../accounts/resource-access/session-page.tsx) binds the current reader.
Activity history and the editor share [role labels](../../accounts/resource-access/permission-presentation.ts).
Admission comes from the native Global grant read. This roster shows active and scheduled grants on
the current page, including indirect grants. It describes sources of authority, with no separate employment flag.
A link from User accounts filters this window and addresses a new grant by immutable ID. Paging
checks each new window. Display the matching handle from the current read in the header and editor while keeping the
exact ID filter. Leave duty templates in a disclosure so the roster stays visible. A recipient must still be looked up and confirmed before review.

For a platform duty, show a template only if the acting account can currently delegate each listed permission,
including any required exposure gate. Choosing one starts a direct grant to one actor account. The manual editor
also supports individual permissions and installed roles. Review names the resource, acting authority, recipient,
exact actions and optional start and end. Confirmation uses one ordinary grant command. Its actions appear in
separate rows on subsequent reads and each row has its own change and revocation review. Native Access rechecks
authority, client consent and previous values. A grant alone does not guarantee access through a particular client.

For a local review, select a joined Realm or one of your collections by name. A reviewer outside those
lists can use an exact resource ID or a Realm, collection or access link from the site. This opens the existing resource
access route with that resource's own grant and role choices. It reads the resource under the current credential
before showing the editor. The fixed return link reopens the Staff permissions page and checks Global access again.
