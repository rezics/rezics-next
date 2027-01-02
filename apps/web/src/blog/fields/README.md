# Article categories

Open the [Page desk](../admin/desks.tsx) as an owner or administrator. Add a field such as
**Section** with one required choice, or **Topics** with multiple optional choices. Add the
options, choose **Done**, then review and save the field. To group a choice under another,
choose its parent in the same field. A manager-only parent restricts every child. A required
field needs at least one unrestricted option so that an author can publish.

[The settings editor](settings.tsx) sends the entire bounded policy with the revision in effect
when editing began. If another manager saves first, the desk reads the current policy and
updates the review in place. Untouched choices, restrictions and other fields follow the
saved version. Changes to the same value appear alongside the proposal. Review any removals
or recreated choices before confirming again. The desk owns the account, retry key and
fresh read after saving. Renaming an option preserves its identity across
publications. Removing an option retires it. Moving or removing its children first avoids
dangling references. Review all the affected labels before saving.

[Article choices](choices.tsx) belong to the [article draft](../editor/details.tsx). When a
policy changes during editing, the editor checks the same option IDs against the new rules.
Compatible selections carry forward. Review and apply any removal of retired choices or
restoration of manager-only choices from the saved revision. A lower limit may require removing choices. If only a manager can remove them, ask a manager
to adjust the draft or the field.

[Reader filters](filters.tsx) combine article categories with the [current search](../reader/search.tsx).
Choose whether an article must match every selected option or any of them. Including children
matches descendants without assigning extra labels. Apply to get a shareable first page.
Dismiss the filter to keep the original selection. Each active filter has a removal link.

[Rules and limits](../../../../../packages/blog/src/classification.ts) · [Interactive examples](fields.stories.tsx)
