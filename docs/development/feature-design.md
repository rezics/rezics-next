# Feature design

Design a feature area before briefing its interface. Run [reference-led structure design](reference-audit.md) to
archive a batch of complete reference structures, design the REZICS structure, and verify the implementation.

1. State the user's job and concrete outcomes.
2. Map the job to REZICS's graph, definitions and shared capabilities.
3. Derive the capabilities that must follow wherever those abstractions appear.
4. Survey mainstream products and relevant standards.
5. Choose the behaviour, document it with its owner and define acceptance.

For an established interface area, survey about twenty relevant mainstream products, including Chinese and
international consumer products. Examine navigation, information architecture, terminology, default and user-created
objects, filters, actions and empty states. Explain coverage gaps. Open-source implementations supplement this survey.

References reveal needs and established patterns; they do not prescribe a copied layout. Record sources, inspected
revisions or dates, shared patterns, disagreements and the recommendation. Use primary documentation and source for
technical claims.

Keep reference repositories as untrusted reading material. Do not install, build or execute them during desk
research. Record their URL, revision and licence. Implement the design for this repository rather than copying files.

For an expensive-to-reverse decision, obtain two independent capable investigations, including one deep
investigation. Resolve disagreement by checking evidence.

Maintain a capability matrix with separate columns for specified, backend implemented, interface exposed and tested.
Classify competitor capabilities as existing configuration, a missing generic capability or an explicit scope boundary.

Design at the upper bound. Push every quantity the design depends on to its realistic limit before choosing it: a
person in hundreds of Realms and Spaces, 200,000 kinds, thousands of follows, millions of items in one Collection,
every Context a page could be scored in. A layout with one block, tab or section per Realm, kind or Context fails at
those numbers; so does ranking that only works for a handful of Contexts. Show what the design renders and costs at
the limit, not only in the fixture.

Before implementation, the product owner records data cardinalities, distinguishing product limits from step bounds,
and exact indexes (keys and ordering). State point/page cost and total work, including preparation, maintenance,
disclosure, migration and cleanup, under the [architecture's step and total-size rules](../architecture.md).
Include seeded growth witnesses that exceed one request's bounds and grow unrelated siblings and descendants;
show the ordinary journey still completes and the stated costs hold.

## Information placement

Use the default overview for the information or actions that help almost everyone complete the primary job
(roughly 90 percent). Use a tab for a distinct, recurring journey that helps a large majority (roughly 70
percent). These are design heuristics, not measured thresholds. Give less frequent material a single link to
its owning page, or an inline disclosure when it still supports the current job. Do not duplicate a complete
secondary list in an overview. For a Book, identity, synopsis, ratings and a small review sample help readers
decide what to read; related works belong in their own view.

Interface text gives the action the user needs, its outcome, any meaningful consequence and recovery. It keeps
real domain distinctions, including uncertainty, privacy, licensing and destructive effects, and does not repeat
a heading or explain an obvious control. Place internal design intent and transport, projection, native, bounded
and readback mechanics in the owning document rather than in a visible helper paragraph. Give useful uncommon
detail through the existing inline disclosure.

Keep the global sidebar to a few essential destinations and a compact list of the user's actual subscriptions.
A task-specific tool belongs in its owning view or menu. Read current destinations from the shared native
follow contract; the shell neither creates another subscription model nor infers destinations from ownership.
Treat future personalization as an extension of these placement policies, not a prerequisite for useful defaults.

For all content, one of the core designs is that it is easy to extend and iterate: what content declares has a
versioned specification, so it can be extended and changed without breaking what already exists. A kind's filter
conditions and presentation are one example.

Write acceptance in user terms. For Collections, examples include light novels tagged harem, books over one million
words and combined filters. Name missing properties, indexes and owner ports before claiming support.

A capability must hold wherever its abstraction appears. Run the same scenarios across curated Collections,
built-in Everything and state Collections, public/unlisted/private visibility and mounted Zones. Vary definitions
and fixture data rather than adding surface-specific code.

For filtering acceptance, a reader can find light novels tagged harem, books over 1,000,000 words, and both together
in a public Zone, a public Collection, their library and their library with their state. Exactly 1,000,000 words and
absent word counts do not satisfy “over”. Sparse matches behind many non-matches still yield useful pages or explicit
preparation. Withholding a tag must prevent disclosure through membership, exclusion, order and counts. These are
cross-surface acceptance examples; the filter, freshness and disclosure contracts stay with their product owners.

Include cost, disclosure, lifecycle, accessibility and cross-surface consistency. Adopt the result in the owning
product document. A research recommendation or attractive mockup is not an accepted contract.

Before briefing an adopted design, apply the [brief preflight](delivery.md#brief-preflight) to every concrete
repository premise, including paths, counts and package ownership. Design evidence does not substitute for checking
the current base.
