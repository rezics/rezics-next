# Public profile page binding

## Reading a profile

A contribution can be publicly readable without a current observation of that reader’s controls.
Point to the contribution for current options when no valid action proof is supplied. A failed read
still has a retry. Opening the discussion makes its own reply and reaction decision. Neither a
matching author nor a linked Realm establishes permission.

For a temporary overview failure, identify the requested canonical handle beside Retry. Withhold
the name and private controls until the page and current reader supply them. If Retry had focus,
return it to the recovered profile heading at the same address unless the reader moved elsewhere.
The handle distinguishes the author from a namesake, including when the heading receives focus.

At `/@handle`, show verified representation, automation and the operator with the identity before Follow.
Keep the biography and public links above published previews. Show the contribution title first, then the
kind, author link and date together. Place missing review context after the excerpt. Keep Overview,
Posts and Discussion together only when a second activity destination is available. The strip uses page
links with a current page. A complete preview can still lead to contribution search when the overview
defines that view, the account publishes posts and the reader has search access. Search adds no total.

Keep Reviews, Collections, Realms and other offered reading destinations in a wrapping list after the
public content. Use one column on phones. Omit the list when its only destination is the current page.
Preserve each view's own exact or lower-bound count. Realms requires explicit publication and
Collections navigation requires the current operation grant. Use the
[resolved account views](../../../../../packages/composition/profiles.md#presentation-profile) for Details.
A direct visit to a missing view returns to the same profile with a localized notice. A named
page outside the strip keeps its profile return link and shows the other destinations together. The
full native overview and publication decisions still govern direct visits. Switching views starts a new
list. Back to an existing contribution retains its exact address, selection and focus recovery.

Follow opens the shared account dialog for signed-out readers and returns to the same localized profile
address, including query and fragment. Private management actions occupy their own row under the identity.
Edit profile opens the reader’s own Profile setting or the exact managed account editor when the current
viewer can read and update that profile. Accounts remains available for switching targets.
Only the overview mounts [staff navigation](../staff-navigation/README.md), separately from both public
links and the reader's preferences. Keep the current reader and target checks on each private control.
Withdrawal removes the affected links and counts together. Navigation uses the already resolved overview,
with no additional account, row or Realm reads.

## Page application

Account and Agent list assembly consumes the page-owned `AccountProfilePort`, installed explicitly by
`PublicProfilePage` through `AccountPageApplication` and the Accounts-owned `accountProfilePageBinding`.
No global setter or load-time registration selects the adapter. The ordinary Subject composition has no named
profile route or private action cohort; public profile routes and their stories install the live binding.

The page application owns selection of the resolved profile, the planned collection response, contribution view,
current cursor, raw publication object and admitted row cohort. It renders previews, replacing windows, empty and
failed sections, and selects continuation controls through the port. The port carries plain typed requests and React
capabilities; it imports no Accounts implementation. `page-model.ts` owns the shared page response and planning
context without loading the Subject renderer. Optional catalogue Terms advice remains a Subject renderer extension.
Shared section components live in `overview-section.tsx`, so Account assembly need not evaluate the Overview graph.

Accounts binds the existing collection visit, contribution route controls and contribution action host. The page
application declares watch, reaction, reply, report and session-lifetime capabilities on `AccountProfilePort`.
Threads and Report supply the existing engines through public adapters; the ordinary public-profile route and
stories bind those adapters with `bindAccountProfilePage`. The host uses the session facade for observation and
leases, without a second provider, store, per-row read or Router requirement. Isolated mounts keep QueryClient and
browser address. The concrete binding preserves the exact page, read, source, action selection, publication and row
identities used by reader retirement and receipts. The root still mounts the existing route, action cohort and
reader-response scopes around the Subject page. Their disclosure, verification, observation, continuation and
work-budget rules are unchanged.

The named collection route mounts `AccountCollectionWindowsScope` above cursor-keyed pages and calls
`useAccountCollectionWindows`. The page application plans the response and supplies only an admitted profile/window
projection to the Accounts host. No page means a temporarily absent response; an explicit null means no matching
public profile and retires the visit. Equivalent public profile projections preserve the same publication identity;
changed profiles, denial and exposure loss retire it. No predecessor response bodies are retained.

The public entries are the consumer port and application, pure page model, and concrete Accounts page binding.
The owning module dependencies and architecture baseline do not grow. Other account operations keep their owners.
[Collection windows](collection-windows/README.md) owns the eight-coordinate predecessor bound and native reread
semantics. Contribution windows keep their eight-coordinate predecessor bound, exact URL custody, deliberate retry
and keyboard focus handoff. A bare continuation still selects exactly one distinct planned native list and forwards
its opaque cursor, planned limit and native outcome unchanged.

Focused application tests cover publication matching, equivalent versus missing profile projections, empty final
windows, native failure states and exact contribution receipt inputs. Existing public-contribution-actions host,
adapter and lifetime tests remain the fewest that pin capability composition; stories keep named states only.
Existing continuation and installed host tests retain their assertions. Native, browser and root acceptance run in
the integration verifier.
