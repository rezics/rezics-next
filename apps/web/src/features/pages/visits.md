# Bind a Subject page to the right visit

[Subject pages](README.md)

Trace public reading separately from the actions available to this viewer.
Use the exact Subject and release, current reader and admitted address. An old
selection must not become current simply because the same URL reappears.

## Route responsibilities

The [overview](subject-overview.tsx) mounts the [Knowledge discovery slot](../../knowledge/subject-discovery.tsx)
after a successful Subject read. Named views keep it in their tools. Both pass the public address including the
locale. Knowledge owns query admission, the original visit and the return link. Private document
authoring belongs to the workspace. [Candidate review](./subject-candidate-curation.tsx) keeps its
current reader and contribution transport on the Subject. The Subject panel and catalogue editors share
[Global candidate reads and confirmations](./subject-candidate-actions.ts). Each request checks the original
reader against the prepared session before reading private candidates or submitting a decision.
Visitors and members share the proposal heading, entry action and source navigation.
Activating the guest action returns through the admitted Details address and review
fragment. Only an authenticated session can mount the private candidate reader. Opening a Subject does not require the
separate [presentation editor](./curate-view.tsx). The production startup graph reports those
dependencies for the overview, thread and private workspace independently.

Account and Agent list assembly uses the consumer-owned `AccountProfilePort`, installed by
`PublicProfilePage` through `AccountPageApplication` and the concrete Accounts `page-binding` adapter. The application
owns profile selection, planned response admission, window composition and the supported contribution
watch/reaction/reply/report/lifetime capabilities; Accounts, Threads and Report retain native reader, receipt,
engine and cursor/focus lifetimes. Ordinary routes bind live adapters. The [binding contract](../../accounts/public-profile/README.md) describes the seam.
`page-model.ts` and `overview-section.tsx` keep Agent reading and Account assembly out of the Subject renderer's value
dependency graph. The native outcomes, publication gates and work bounds are unchanged.

Search owns candidate-reading and page-visit identity behind `PageVisitHost`; Web installs the host at the
route root with session-observation and address-lease adapters, while each reader retains its native disclosure,
continuation, receipt and work-budget rules.

`candidate-reading-application.ts` owns visit identity, retirement and accepted-result binding to candidate, locale and
address. `visit-host-port.ts` defines its session, browser-observation, exposure-observation and address-lease
capabilities. [The Web binding](../../subject/page-visit-binding.tsx) installs the adapters at
[the route root](../../routes/__root.tsx). Graph, producer history,
quotation and source-concept readers use the Search application directly, and keep their existing native outcome,
disclosure, continuation, return-receipt and work-budget behavior. Their return grammar stays page-owned; canonical
Subject base addresses use the already public `subject/load-subject` entry, and language labels use the local
`locale-presentation.ts` helper.

## Session preparation and retained readings

Session preparation preserves an admitted public body; private controls bind to the first matching
prepared `browserObservation` and retire on later identity, credential, disclosure, source, descriptor, Context or
locale replacement. A new source establishes a new reading. Equal question/cache successes preserve rating selection;
actual source replacement retires it. Public DTOs may describe visible controls, but only the current prepared
observation and native admission can make a private action current. Public Person credit inspect reads that prepared
session cache and does not start another session fetch.

The initial unknown/server observation may settle to signed-out for a public source or to that source's matching
reader. This binds its existing lease without changing its generation, remounting facts or invalidating pending
callbacks. An initially mismatched admitted reader is unusable.

Person, Character and nested PeopleFacts
pass optional spoiler and suitability preparation through the existing community lifetime, outside source/address
identity. Undefined keeps conservative rendering; each first prepared preference binds once without restarting
pending definitions or discarding eligible facts, selected windows or evidence. Game retains its optional spoiler
preparation. Later changes to either prepared preference retire the source, including returning to an earlier value.
Ordinary Subject connections and mounted or managed Character associations also keep both preference fields
outside source, descriptor and local window identity. The route's shared `defaultReader` sentinel is conservative
preparation, not an admitted preference; actual settings bind each field independently. Preparation retains pending
native pages, selected relations and exact return frontiers without another read or visit mount. Later replacement
retires the retained window; recovery belongs to a fresh admitted source and keeps deliberate same-address restart.
Browser observation identity owns credential renewal and A/B/A,
including equal successful session replacement and temporary authority loss between React renders. A current
observation's first exposure success may prepare; its replacement, invalidation, removal or failure retires the
reading. Unscoped viewer exposure changes conservatively retire it. Recovery requires a fresh admitted source.

Check [session replacement](../../../tests/subject-community-current-retirement.test.tsx)
and [Character reading](../../../tests/m1-character-public-reading.test.tsx).
Exercise pending definitions, nondefault preferences, replacement during inspection
and late results. Limit definitions to one read per admitted visit. Keep the local
fact projection bounded and one inspection selected. Each association page action
can make one read, without prefetch, per-row hydration or accumulated history.

## Composition render identity

`CompositionRender` keeps its Puck render config while its registry has equal entries and its definitions, root and document root are unchanged, and each slot callback is invoked for its content, so composed controls stay mounted through sibling and route re-renders while a new document or registry entry still remounts them.

## Anonymous published inspection

One inspection owns one cancellation lifetime through the prepared BFF Request and all anonymous native reads.
Close, target edits, locale/read-adapter replacement and unmount retire it; reopening starts a fresh lifetime.
An aborted aggregate starts no profile controls. The two fixed concurrent controls share its signal and retain the
immutable digest/template witness and separately observed active-head checks. Abort is best effort: serial and
current-context fences still discard retired results, and native failure semantics remain unchanged. The transport
strips credentials at the boundary with explicit omit/manual/no-store fetch options; inspection never shares viewer or page query caches.

Community's application host consumes the public `communityPublicationVisitHref` navigation capability from
`subject-visit-navigation.ts`. It composes the existing canonical Subject address, exact Realm operand and admitted
public shelf return. Community does not import Search's private Subject application. The handoff supplies no
membership, publication or access authority; the destination performs its ordinary read admission.
