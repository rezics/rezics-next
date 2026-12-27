# Knowledge interface

Use this guide for private memos, notebooks and the public document reader.
[Knowledge workspaces](../../../../docs/knowledge-workspaces.md) owns what can be
created, shared and published. The current reader still needs access to the exact
document. Membership alone cannot supply a head, and saving a draft cannot replace
a published revision.

| When the person wants to… | Web guide | Start in code |
| --- | --- | --- |
| Write or reopen a private memo | [Capture a memo](writing.md#capture-a-memo) | [Account entry](memo-route.tsx) and [workspace](memo-workspace.tsx) |
| Find a notebook, expand a branch or continue a draft | [Navigation and writing](writing.md) | [Notebook outline](navigation-page.tsx) and [private editor](private-page.tsx) |
| Read, cite or reuse an exact public passage | [Publication and references](public-reading.md) | [Publication panel](publication-panel.tsx) and [copy visit](transfer-visit.ts) |
| Compare revisions, repair a reference or restore a subtree | [History and recovery](history-recovery.md) | [Revision reads](history.ts) and [lifecycle controller](lifecycle-controller.ts) |

## First-public mounted journey

Use the [mounted Knowledge journey](../../tests/native/knowledge-journey.host.test.ts)
to follow one private draft to its public reader through installed APIs. From the
repository root, run

```sh
bun apps/web/scripts/check.ts --host tests/native/knowledge-journey.host.test.ts
```

Check the [native publication loop](../../../../services/kernel/test/content/knowledge-first-loop.test.ts)
separately. Compare blocked access, changes after publication and return to the private
document. A successful save cannot establish public visibility.

The [workspace stories](../stories/content/knowledge/knowledge-workspace.stories.tsx) mount the editor, shell outline and
public reader with example notebook data. CollaboratorList checks keyboard return, SharedReadingAndReturn opens a
long title without editor controls, and PreviewAndResume saves a retained draft. Exercise these at phone and desktop
widths alongside the [directory retry](../stories/content/knowledge/knowledge-notebook-directory.stories.tsx)
and [Subject filter](../stories/content/knowledge/knowledge-navigation.stories.tsx).
NestedOutlineDraftAndBranchRecovery follows two placements, retries a failed
continuation in its original branch and checks the unsaved title back in the editor. PublicationReturn reviews a saved
revision, confirms its selection, opens the exact public revision and returns to the originating private document.
These interactions exercise Web components with in-memory operations. The Kernel owns native publication and admission.
