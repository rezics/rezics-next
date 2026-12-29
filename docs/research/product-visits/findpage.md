# Which closing checklist should Sam open?

[Current contract](../../capabilities/knowledge/outline.md#find-a-live-page-by-title)

**Use notebook search when Sam knows the beginning of a title and the branch or
document address.** A team can keep last year's checklist for audit and give
both copies the same name. Finding the most recently edited one can send Sam
to the wrong gate. This is the retrieval step in the
[Windows handoff](../reading-and-writing/windows-teams.md#two-documents-called-closing-checklist).
The next person still has to read the procedure and decide whether it is current.

## Where the search runs

On 27 December 2026 UTC I opened Outline's public
[Users & roles](https://docs.getoutline.com/s/guide/doc/users-roles-cwCxXP8R3V)
page, chose **Search Ctrl+K** and entered `history`. The list offered
*Revision history* alongside pages such as *Export documents* and *Users & roles*
with a match in surrounding prose. Selecting the title opened
[Revision history](https://docs.getoutline.com/s/guide/doc/revision-history-AiL6p22Ssq?q=history)
with the query in the address. A mention of history in an export guide would
be useful for a different question. I saw a public guide, without signing
into a team or running an installed Windows client.

Outline's [workspace search guide](https://www.getoutline.com/changelog/search-filters)
describes choosing a collection, adding a title restriction and browsing with
filters alone. In the [1.14.1 server](https://github.com/outline/outline/blob/6172afe9824a23a953f1622ab20aaaae26f31b7d/server/routes/api/documents/documents.ts#L1166-L1290)
([Business Source License 1.1](https://github.com/outline/outline/blob/6172afe9824a23a953f1622ab20aaaae26f31b7d/LICENSE)),
the public path checks whether the share includes children and narrows the
provider request to its scope. The member path checks filter authority and
uses the user search provider. Both pass an offset and limit. This explains
why the public walkthrough cannot establish the results a member would see.

I entered the same term in [Notion Help](https://www.notion.com/help/results?q=history).
One result opened [Page analytics](https://www.notion.com/help/page-analytics#view-page-analytics)
where the relevant history was who viewed the page. Browser Back restored
`history` in the search field. I then followed a different match to the
[Confluence import table](https://www.notion.com/help/import-from-confluence#what-imports-(and-what-doesn't)).
The common word linked very different tasks. Returning to the same query
made it possible to check the second meaning without reconstructing the search.

I also read [Notion's workspace search instructions](https://www.notion.com/help/search).
From sidebar Search, combine **Title only** and **In** to include subpages
under the chosen page. Quotes can narrow a phrase. The same guide describes
database search across titles and properties and sorting by edit time.
These are documented choices. I did not exercise a private Notion database.
Sam can use the parent to narrow a known branch, but choosing the wrong
parent at the outset excludes the page that would correct the mistake.

## Try the two addresses

The REZICS [handbook example](../../../apps/web/src/stories/content/knowledge/title-example.ts)
is synthetic. Run **Find page** in the Knowledge workspace stories at desktop
and phone widths. Start from *Harbour operations* with a reader grant.

1. Type `Closing` in **Filter loaded titles**. The single root match gives
   the paper filing instructions. Expanding branches by hand would require
   knowing which folders to open.
2. Choose **Find page**. It takes the text as a literal title prefix across
   the notebook. Compare the branch and document reference. Nineteen jetty
   records and the root checklist fill page one. Open the root record ending
   in 320, then use **Return to results**. A correction to that page's typo
   need not change its place.
3. Choose page two. Retry the interrupted request. Open 321 under *Summer
   service → North pier*. The two openings agree. Only 321 asks for the
   supervisor's sign-off. Return to page two, then choose page one to check
   the other address. On the phone the path stays with each link.
4. In **Find page after rename**, repeat with `Closing checklist`. The old
   root becomes *Archived closing checklist* during paging. Restarting puts
   the active page in the first twenty. In **Find page access ended**, the
   same continuation loses its grant. No old result can stand in for a
   fresh read.

The notebook sets scope. The current head supplies the title and ancestry.
Choosing the exact document reads it again. A shared URL to that document
carries neither Sam's search nor a grant. Keeping the search in a short
private return avoids putting a sensitive term in browser history. A keyed
continuation lets a reader move through repeated titles without replaying
earlier results. There is no public discovery request or body preview.

## When to keep another search

Rename 321 *North pier shutdown* and leave the phrase “closing checklist”
only in its last paragraph. A title prefix query now ends with the obsolete
procedure alone. Even a complete title index misses the relevant text.
For a team that remembers instructions by wording, keep a permission-aware
body search with inspectable passages. For a team that needs evidence of a
review, require the reviewed revision, reviewer and expiry. Neither an exact
address nor a successful [handover](handover.md) settles those questions.
