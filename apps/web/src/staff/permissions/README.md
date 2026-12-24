# Staff permissions

Staff permissions opens the [resource grant editor](../../accounts/resource-access/README.md) for the Global
Context. Admission comes from the native Global grant read. This roster shows active and scheduled grants on
the current page, including indirect grants. It describes sources of authority, with no separate employment flag.
A link from User accounts filters this window by immutable ID and pre-fills that ID for a new grant. Paging
checks each new window. Display the matching handle from the current read in the header while keeping the
exact ID filter. Leave duty templates in a disclosure so the roster stays visible. A recipient must still be looked up and confirmed before review.

For a platform duty, show a template only if the acting account can currently delegate each listed permission,
including any required exposure gate. Choosing one starts a direct grant to one actor account. The manual editor
also supports individual permissions and installed roles. Review names the resource, acting authority, recipient,
exact actions and optional start and end. Confirmation uses one ordinary grant command. Its actions appear in
separate rows on subsequent reads and each row has its own change and revocation review. Native Access rechecks
authority, client consent and previous values. A grant alone does not guarantee access through a particular client.

To limit work to a specific resource, enter its ID under the scope selector. This opens the existing resource
access route with that resource's own grant and role choices. It reads the resource under the current credential
before showing the editor. The fixed return link reopens the Staff permissions page and checks Global access again.
