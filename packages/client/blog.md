# Pages and Blogs

Use [`@rezics/client/blog`](src/blog.ts) with one [Kernel client](README.md) per viewer.
The [shared schemas](../blog/src/operations.ts) define each query, command and result. The same
transport serves Web, a standalone Blog, the author CLI and [agent tools](../../apps/web/public/agents/skills/rezics-blog/SKILL.md).

## Read an article

Use a trusted Kernel origin. For a public site, keep credentials out of the client. An authorized
team member can see a private Page at the same address. Start with a fresh client on account changes.

```ts
import { createKernelClient } from '@rezics/client';
import { blogClient } from '@rezics/client/blog';

const reader = blogClient(createKernelClient(kernelOrigin));
const { page, article } = await reader.read({ op: 'entry', pageId, slug });
const thread = await reader.read({ op: 'comments', pageId, articleId: article.articleId });
```

Use `page` for a publisher profile, `entries` for search and archive results and `entry` for an
exact published slug. Check `page.blogEnabled` before presenting the Blog. Repeat a list query
with its non-null `next` as `cursor`, preserving all filters and the viewer even after an empty
result. A static build uses `export: 'yes'` on every anonymous list and article read. Discard an
incomplete build and restart when its `stamp` changes. Unlisted links stay out of the build.

The signed-in `following` inventory prioritizes subscriptions and can include a recent public
article. To follow and subscribe, call `api.setFollow(accountId, pageId, true, true, key)`.
This uses the native follow operation. The session selects the account on the server. Check the
host's session binding before dispatch. The client verifies the returned owner, Page and state.
Read `relationship` to check the subscription. A row with `unavailable: true` retains only the Page
ID. Pass that ID with both flags false to remove its follow, including any public listing.
Use the public RSS or Atom feed for delivery to an external reader.

## Publish a selected revision

Use an authenticated client supplied by the trusted host. The account ID in `change` is the
signed-in actor, including for a team member. Keep the author and publisher on the returned records.
Read the exact revision and confirm the target, rights, audience and release time before sending.

```ts
import type { BlogClient } from '@rezics/client/blog';
import type { PageCommandFor } from '@rezics/blog';

async function publish(api: BlogClient, accountId: string, approved: PageCommandFor<'publish'>, key: string) {
  const receipt = await api.change(accountId, approved, key);
  const { pageId, articleId, revisionId } = approved;
  try {
    const saved = await api.read({ op: 'draft', pageId, articleId, revisionId });
    return { receipt, current: saved.article.current, scheduled: saved.article.scheduled };
  } catch (readError) {
    return { receipt, readError };
  }
}
```

Obtain `expectedVersionId` from the current article and `revisionId` from the reviewed revision.
Store the actor, exact approved command and a fresh UUID key before dispatch. Check the selected
revision in the schedule or the current release, then verify the live slug as the intended reader.
Readback can fail independently of publication. Reconcile before sending any further change.

All methods take an optional final `AbortSignal`. Aborting a write can leave its effect unknown.
An invalid account ID or key raises `TypeError` before dispatch. A `BlogClientError` exposes
`status`, `code` and `failure`. Use the [Kernel recovery rules](README.md) with that failure.
An unexpected receipt is a malformed reply. Keep the original key and command when reconciling.
Pass only reviewed fields across a host boundary.

## Connect an agent

Enable `topics: ['api', 'blog']` explicitly. Start with
[a personal pairing](../../examples/agents/personal.md#select-permissions) and `agent_blog:read`.
For a trusted Bun host, [`@rezics/client/personal-store`](src/personal-store.ts) provides
`openPersonalSessionStore(path)` for the Personal Agent SDK. Use an absolute path in an
owner-only directory outside the project. Close the store when the host stops. The file
contains private credentials and is unencrypted. A resumed session supplies the only Kernel
origin, account ID and request signer for that host.

The host can approve one exact change with
the [review terminal](../../examples/agents/approval.md#review-a-change) or an `authorize` callback.
For example, an approval rule for one release has the shape
`{tool: 'blog_release', exact: {key, change: approved}}`. Grant any readback separately.
Use a `read` selector such as `{tool: 'blog_revisions', read: {pageId, articleId}}` to allow paging
through only that article’s history. The [Blog guide](../../apps/web/public/agents/skills/rezics-blog/SKILL.md)
lists tool names, effects and recovery steps.
