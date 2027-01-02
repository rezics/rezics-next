# Discussion notifications in a thread

Mount `ThreadMuteEntry` for a signed-in reader with a current, readable thread and available opening.
Key the entry by the viewer and page observation. Pass the exact thread ID, signed-in viewer ID and
the page visit's currentness guard. Retiring the visit unmounts the entry and aborts local work.
A request that already reached the server may still complete.

Opening the disclosure reads the current choice through the existing Inbox conversation mute transport.
The browser observation, viewer, CSRF token and page visit must remain current through dispatch and completion.
Only a confirmed choice offers a change. An interrupted change prompts one status read while the disclosure is
visible and online, respecting a supplied delay. Reopening reads the same discussion. Checking sends no write
and a failed check leaves the change unresolved, with an explicit status check available.

Muting pauses future optional Inbox notices for this thread. Watches, existing notices and required delivery
remain intact. After unmuting, normal preferences and access apply to later activity. The existing
[muted discussions inventory](../settings/notifications.md#muted-discussions) handles removal after access changes.
