# Character and People results

The header edits the name in the selected mode and submits the same criteria form.
Escape restores the applied name. Draft selection edits hide results until Apply.
[Work and role selection](character-person-selection/selection.md) owns those operands.
Preserve mode, name, ordered work IDs, optional role, credited work kinds, ordered languages,
threshold and sort through [characterPersonHref](character-person.ts) and its receiving parser.

The observer makes one current initial read. Each subsequent read uses the same release-bound
reader and the exact cursor. Ignore late completions after the request, locale, reader or
browser entry changes. Each retained batch resolves only its own credit role labels.
Private, no-store reads never restore row data from history.

[Continuous Search](results.md#result-traversal-and-native-windows) owns the retained batches,
keyboard actions and scroll anchoring. On Back read the selected batch directly and refresh
only neighboring batches that were also visible. A new checkpoint retires earlier batches.
[DiscoveryResults](discovery-results.tsx) owns native destinations.

An opaque deep link offers the cursor-free request without inferring a predecessor.
An empty batch with a continuation waits for an explicit action. Retry temporary failures at
the same cursor and retain the last successful rows. A denial or a required restart withdraws
those rows. Only an explicit restart requests the cursor-free address.
