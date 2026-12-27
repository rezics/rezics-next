# Where will a reader find a corrected notebook?

[Current contract](../../../apps/web/src/settings/profile.md#recommend-a-public-notebook)

**Give returning readers the profile and cite a particular reading with the
reviewed notebook link.** A writer has placed a flood study between two reports
both called *Translation notes*. A correction changes the estimate from 12% to
2%. A reader following the recommendation again should see the correction.
Someone comparing the old conclusion with the new one must still be able to tell
which version the writer assigned.

## How does an update reach a reader?

[Notion Sites publishing](https://www.notion.com/help/public-pages-and-web-publishing)
describes automatic updates as the published page changes. Child pages are
published by default, subject to permission controls. The unpublishing advice
also calls out a separate way to allow access to anyone holding the link.
That makes the page a useful destination for a continuously maintained answer.
A REZICS curator could have permission to edit a profile and no rights over
any of the three papers. Applying the same recursive choice here could disclose
a private sibling. Keep selection and access independent at every position.

On the public [MkDocs writing guide](https://www.mkdocs.org/user-guide/writing-your-docs/)
I followed **Next** to [Choosing Your Theme](https://www.mkdocs.org/user-guide/choosing-your-theme/)
and returned with Back. The guide explains that an explicit navigation list
can replace filename order. An omitted page can still be built and reached
directly. In [MkDocs 1.6.1 navigation source](https://github.com/mkdocs/mkdocs/blob/1.6.1/mkdocs/structure/nav.py)
([BSD two-clause license](https://github.com/mkdocs/mkdocs/blob/1.6.1/LICENSE)),
the builder takes pages from the navigation structure and assigns neighbours
in that flat list. The [deployment instructions](https://www.mkdocs.org/user-guide/deploying-your-docs/)
describe building and deploying the changed site, including a warning about
local changes going into a deployment. My inference is that readers can pick
up a changed sequence at an existing page after deployment. I inspected the
public pages, manuals and source without operating either publisher's editor
or deploying a site.

Take the explicit order and independent direct addresses. Keep a separate
confirmation for changing the public entry. A temporary failure to read the
middle paper provides no authority to skip it, change its destination or
reshape a shared reading.

## Try the correction and a withdrawal

The [Web fixtures](../../../apps/web/src/stories/account/profile/showcase.stories.tsx)
use fictional publications. The original profile editor rejected even the
reviewed link. A writer could send the notebook directly, but a reader who
returned through the profile had no route to the updated assignment.

1. In Profile, add the reviewed selection as *River readings*. Publish the
   profile and check the signed-out view. A visitor opens the order and
   selects note two. Reading the profile alone fetches no paper.
2. From the notebook make a new version, check note two and compare the
   two conclusions. Replace only that position. Review the new order and
   paste its link over the same profile row. A [link draft](showdraft.md)
   can keep this proposal off the profile until the writer returns.
3. Compare the publication codes on either side of the changed code. Confirm
   and return as a guest. The profile points to the correction. A reader's
   old link still asks for the original publication, even if the title stayed
   identical. [Public notebook navigation](sitenav.md) owns that reading.
4. If the third paper disappears, a guest can still read the first two.
   The writer can remove the failed position and review the surviving pair.
   With only two remaining, losing another requires a replacement or removal
   of the profile link. Removing a recommendation cannot withdraw a paper.

**Change the recommendation** if the printed QR code on a field manual must
always open the current safety instructions directly and every old photocopy
must pick up corrections. An exact notebook link cannot deliver that promise.
Even a profile requires another choice and a curator who remembers to publish
the replacement. Use a maintained page under the publisher's control for
that job.
