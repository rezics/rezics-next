# Who will be responsible for the new automated account?

[Current contract](../../../apps/auth/automation.md#automated-account-creation)

The chosen operator appears in the account’s [public identity](../../products/platform/automated-accounts.md).

Avery manages Atlas Editors. They want a digest under `@atlas_digest`, with the
organization publicly responsible for it. If the last button says only that it
will create an actor, Avery has to guess whether this means a new person, an
organization member or a bot. If the form asks for a username directly below
Atlas Editors, they might enter the organization's existing handle.

## What other interfaces make explicit

The [GitLab service account manual](https://docs.gitlab.com/user/profile/service_accounts/#create-a-service-account)
describes a named account for automation. The creation steps establish context
and ask for the account's name and username. Tokens have a separate operation.
GitLab's [Pajamas button guidance](https://design.gitlab.com/components/button)
distinguishes navigation from performing an action. That distinction matters
when the directory link, review step and approval can all sound like creation.

Grafana v11.5.0 groups the account creation controls together in the
[English catalog](https://github.com/grafana/grafana/blob/v11.5.0/public/locales/en-US/grafana.json#L2945-L2965).
Its [Simplified Chinese copy](https://github.com/grafana/grafana/blob/v11.5.0/public/locales/zh-Hans/grafana.json#L2306-L2309)
distinguishes service accounts for automation from teams. This is a useful
example of carrying a product noun into management tasks. The comparison covers
public documentation and [AGPL-3.0 release source](https://github.com/grafana/grafana/blob/v11.5.0/LICENSE).
It establishes neither live behavior nor equivalent account permissions.

## A choice that changes the public result

In REZICS, starting from Atlas Editors cannot settle who takes responsibility.
Avery could also be creating a personal digest. In that case they should choose
their own account, even after following the organization link. The destination
can suggest an operator. Only the current advice can supply that operator's
name and kind. An unnamed organization still needs its type and comparable ID.
Avery should stop if the ID is unfamiliar.

The [directory](../../../apps/web/src/accounts/management/pages.tsx) used one
noun in the heading and another in the creation link. The final action in
Chinese changed it again. Use the automated account term from the public profile
through the creation receipt. Give the handle field to the **new account**.
[Review](../../../apps/auth/src/automated-account-create-page.tsx) shows the
proposed handle first, the responsible operator next and the person acting
when different. It keeps each existing ID with its role. A proposed handle
has no new ID yet. The extra role line costs vertical space on a small phone
and uses only data already present.

Explain the consequences before asking for confirmation. The operator is
public. Creation supplies no login, publishing key or inherited permissions.
Changing responsibility requires its own authorization. A refusal concerns
the current decision. An earlier missing reply still requires the original
request. An unavailable check gives no decision about approval.

## What was visible

Mounted Traditional and Simplified Chinese screens covered 320, 390 and 1280
CSS pixels. Web links retained their destinations and the organization
suggestion. From Auth home, opening the explainer and following the creation
link led to the operator choices. Choosing Atlas Editors after the personal
choice and reviewing `atlas_digest` left approval disabled. For an unnamed
operator, keyboard selection enabled approval, Tab exposed its action label,
and clearing confirmation disabled it again.

The [refusal fixture](../../../apps/auth/src/stories/account/managed-accounts/creation-fixture.tsx)
previously returned an empty error response, so the page displayed an
unavailable check. The fixture now gives the documented refusal advice.
Separate offline and unknown-result examples keep the recovery choices visible.
The [receipt excerpt](../../../apps/auth/src/stories/account/managed-accounts/identity-labels.stories.tsx)
shows the created account label with synthetic names. The visits stopped before
submission. They did not exercise real account creation, access decisions,
credentials, live routing between origins or deletion.
