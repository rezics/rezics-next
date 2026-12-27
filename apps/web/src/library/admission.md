# Observe and retire a Library visit

[Library](README.md)

[Library application](application.tsx) supplies the current caller to shell
consumers and routes. The [session adapter](../session/library-application.tsx)
installs the host capabilities. Use the current observation for disclosure and
preserve the original command when the outcome is uncertain.

## Application reading boundary

Library declares its session, operation-admission, workspace and current-reader capabilities in `application.tsx`.
The ordinary root boundary binds the existing Session and reader producers through
`session/library-application.tsx`. Root mounts it under the installed Router and QueryClient around the reader host,
AppShell and route outlet, so shell consumers, route errors and closed states receive the same real capabilities.
The adapter owns no account store, fetch, cache or alternative admission authority. Its one root lifetime keeps Search
bindings and completed archive custody alive across route changes; each archive reader still retires its own route and
locale scope. Default isolated readers bind the same adapter. Presentation and query contracts retain their existing
owners, including Continue's exposure presentation. Use that adapter in isolated fixtures too.

Each archive section keeps an independent controller. Recovery observes actual session and exposure query
incarnations, update counts and the browser reader observation rather than serialized session values. Replacement,
including equal-value A/B/A, retires callbacks synchronously; route and locale replacement retire the local scope.
Completed archive custody survives route changes for the current owner and erases its copied bytes synchronously
when the application observes another owner or sign-out. Native envelopes, original uncertain operands, independent
frontiers, bounded selection and admitted focus restoration remain with their existing controllers.

The installed capability inventory is `session/index.ts` for `sessionQuery`, `useSession`, `sessionCsrfToken` and
`AnonymousSessionContext`; `session/reader.ts` for workspace/operation admission and address/current-response
provenance; and the pure `session/reading-policy.ts` for public/personal read defaults, credential-mode query keys
and platform-closed recognition. These forward existing producers without new state or authority reads. Ordinary
Library query and closed-state bindings use those entries. The existing exposure presentation and shell heading are
public producer entries and keep their implementations, including Continue's independent exposure presentation.

Check an equal-value replacement, a switch away and back, and recreation of the
session query. Retire archive sections independently. At sign-out erase completed
bytes before React can show the next viewer. Returning to the same account must
not bring back the retired bytes.

## Browser reader admission

History/current-origin and workspace admission execute in Web's [reader infrastructure](../session/README.md).
Library exports thin naming adapters for existing callers. Its operation episodes and retained grants keep draft
retention distinct from dispatch authority; healthy same-account credential rotation can retain native intent while
all prior callbacks retire. Copy and label reading require current read admission, not mutation credentials.
Library action adapters continue to own exact uncertain-command recovery and original operands, credential and key.

Label continuation claims synchronous admission for one bounded read per query/cursor lifetime, retaining
it through owner callbacks. Only that request releases admission; replacement and unmount retire it. Ordinary
failure retries the same query/cursor, while explicit stale-cursor recovery restarts the same query without a cursor.
Owning currentness and page provenance remain authoritative.

Served Shelf viewers keep last-complete native rows and summaries during a counter-only rebuild. Field
backfill `503 dependency_unavailable` is `preparing`, never an empty success. Named-label FULL shelves use the same
native generation reader and map that code to `preparing`; the Labels catalogue still treats it as unavailable.

A 503 cannot confirm publication. Reopen the same label after publication
and inspect the [label shelf](label-shelf-read.ts), [summary](shelf-summary-read.ts)
and [type list](shelf-types-read.ts) separately. Check backfill and counter-only
rebuild with the owner’s signed-in account and bundled Definition resource types.
Reading that owner’s shelf uses the same admission as listing their entries.
