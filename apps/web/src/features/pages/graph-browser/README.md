# Subject graph public navigation

[`public-address.ts`](public-address.ts) owns public graph intent, its address budget and the localized Subject
destination pattern. It depends only on the literal candidate Context and the [raw path check](../subject-return-path.ts)
that Graph, Subject returns and Check-in apply before URL normalization. Each caller admits its own destinations.
Check-in extracts only the Subject ID from an accepted link.

[`public-visit.ts`](public-visit.ts) exposes graph navigation and composes canonical Subject links. The broader
Subject return parser reads graph intent directly from `public-address.ts`, which imports neither consumer.

## Selection and return

Filter and selection changes create normal browser history entries. Companion and correction returns preserve
only the admitted filter, direction, depth and exact selected node or edge identity, then reread the bounded native
page and detail. Returned intent never restores a response or correction authority.

Graph exploration opens in the readable list. The table and diagram buttons switch views without another read
or a history entry. Switching keeps focus on the chosen button and reveals the current selection in that view.
Both views use one current response index for supplied node and forward relation labels, expose exact
statement identity in the adjacent inspector, and offer a choice when several native branches remain. Content-sized HTML
controls determine diagram geometry. Unknown relation names remain unavailable.

The table leads with each directed statement. Its source and target are the node controls. Only isolated nodes
need a separate list. An omitted endpoint has no node action or drawn connection. In the diagram, focus or
pointer inspection highlights the connected paths. Right from a node reaches its first statement. Left and
Right from a statement reach its source and target. Up and Down on statements move focus. These moves cost
no reads. Up and Down on nodes retain the existing explicit selection behavior.

## Continuing a branch

Choose a branch moves focus to disclosed continuations. Back to graph returns focus to the shortcut.
Neither action fetches anything. Continue this branch chooses the exact node, property and direction.
A graph with only its anchor and one admitted continuation can follow that branch in place. If the
chosen branch has no additional visible result, it may continue only that branch. One request can
follow three empty positions while visible and online. Never extend a selected node, statement, preview,
restoration or source inspection. Stop on a repeated cursor, read failure or change of reader.
Each read starts
from a fresh bounded graph, requires that node, property and direction to still be available, then follows one
opaque cursor with the graph's original Accept-Language chain. Kernel owns expiry. Only that branch's cursor
is replaced. Another branch starts again from the current graph, without accumulating older pages.

Controls introduced by the current continuation offer Preview. Stored base identities distinguish these
controls from ordinary navigation. They cannot supply labels or evidence. Preview rechecks the branch, the
exact directed statement, both endpoints and the requested detail under the same reader. The original
selection and applied filters stay in the address. Closing or pressing Escape in the inspector rereads the
selection with that branch and returns focus to the opener when available. A stale branch drops the preview
and offers the original graph without a cursor. A transient failure allows an exact retry. Session, cursor
and preview state stay out of links and browser history.

## Inspector and evidence

The inspector follows the reading order on phones and sits beside the same controls on wide screens.
View evidence on a confirmed statement focuses its supplied qualifiers and citation groups. Back to statement
returns to the same numbered edge, even when another statement connects the same pair. Neither action
changes history or reads again. Both endpoints must be present on the current page. The Global source read
must match the statement ID, property, direction and exact target. A missing related preview cannot borrow a
link from the graph. Rechecking an edge during expansion retires the old evidence until the new read agrees.
Return focuses the current occurrence, or the matching visible control after a display change. Filter requests
keep the previous table with its applied labels during the wait. Confirmed refusal retires the read.
A route carrying multiple admitted properties retains that set when changing direction or depth.

Focused source regressions cover projection, exact selection, sparse retry and current-read retirement. Mounted
native journeys and eight-locale phone/desktop review remain separate verifier acceptance.

## Review selected relationships

**Ask assistant** works from the table and diagram. The chooser numbers statements as the graph does and
searches the disclosed page locally. Select one to eight statements. The question and the selected forward
relationships can leave the page after an explicit share. The [graph contract](../../../../../../packages/operations/src/agent-handoff-graph.ts)
includes endpoint IDs and names, relation ID and name, statement ID, revision, release, rank, qualifier count and
citation count. A position in a reply refers to the selected array, even when the visible numbering has gaps.
The host resolves each position back to the numbered statement. There is no URL or correction target in a reply.

[Evidence verification](evidence.ts) checks the current reader and the applied query under a 15-second deadline.
A confirmation needs at most two definition reads, three for the anchor, counts and graph, one continuation
and eight anonymous source reads, grouped by source ID. It reuses the public anchor for a guest. No other branch
is followed. A source over 262,144 bytes, a redirected endpoint, a spoiler or an ambiguous statement fails
the entire selection. The graph cursor stays with its reader. Anonymous Global evidence must independently
confirm the directed assertion and both endpoint labels. Raw qualifiers, references, tokens, unselected rows and
the local evidence digest stay out of the prompt.

Each suggestion begins unchecked. Edit the wording, choose what to keep and inspect the original statement
before using **Propose a correction**. The inspector verifies the anchor and the full assertion again before
offering native links. Even a base statement can be previewed while a continuation is open. A checklist belongs
to one mounted graph visit. Reopening, returning to the tab, receiving a reply, keeping and inspecting all
require fresh admission. Retry repeats the whole verification. Changed evidence expires the checklist. A new
reader, query, branch or visit starts over. No check, question or reply is saved or placed in browser history.

[Focused regressions](../../../../tests/subject-graph-checklist.test.ts) cover duplicate identities, substitutions,
visibility, undisclosed reference changes and reply scope. See the graph stories `ReviewRelationships`,
`ChangedStatement` and `RetrySelection` for the return path and recovery.

## Public address admission

Graph origin and Global return addresses retain their existing encoding, selectors, fallback and 2,048-character
and byte limits. A graph return names only its immediate Subject heading with its matching locale, Context and
optional Realm. Heading admission shares the Subject path grammar, including encoded-path rejection and the
existing Context/Realm casing rules. It never admits nested return navigation, evidence or credentials.

The existing [public-origin witness](../../../../tests/graph-public-origin.test.tsx) pins origin/Global handoffs and
return admission; [navigation witnesses](../../../../tests/subject-graph-browser-navigation.test.tsx) retain
Back/Forward, selected node/edge and correction return assertions. Existing
[graph stories](../../../stories/subjects/relationships/subject-graph-browser.stories.tsx) cover `MeaningfulRelations`,
`LongMultilingualLabels`, `ExactEdgeInspection`, `TwoBranches`, `ExpiredPreview`, `SparseExpansion`, `PendingSelection`, `FailureRecovery` and
`ReturnedSelection`. Pure address extraction needs no additional story states.
