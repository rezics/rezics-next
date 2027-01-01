---
title: "Pages"
description: "Publish as a person or a team, organize articles and decide who can speak for the Page."
---

A Page gives a publisher a name, a team, an audience and a collection of articles. A translator
can run a personal journal and help edit a magazine without mixing the two audiences or sharing
a login. Choose a [Realm](realms.md) when participation is the product, or a [Zone](../knowledge/zones.md)
to present a curated site. [Spaces](../model.md#spaces) explains the distinction.

## Start a Page

1. Sign in and open **My Pages and blogs** at `/my/pages`. Choose **Create Page**. Choose **Create blog**
   to create a Page with a [Blog](../creation/blog.md) in one step.
2. Give it a name, description and primary language. Leave the organization blank to own the
   Page yourself. To publish for an organization, use its ID while signed in as an owner.
3. Keep the Page private while setting up. **Unlisted** lets people read by link. Anyone who
   receives that link can pass it on. Choose **Public** when you want public listings and feeds.
4. Open **Visit** and check the publisher, navigation and audience. Two publishers can use the
   same display name. Copy the address of the right one.

Web puts the current locale before these paths. The Page lives at `/pages/{pageId}`. A Blog
adds `/blogs/{pageId}`. Both use the same articles and settings. Turning off the Blog closes
its site and feeds. Published articles remain readable on the Page under its current audience.
To stop public reading, make the Page private or withdraw the individual article.

## Invite a team

An owner or administrator can give an account or organization a role in **Team**.
Check the account ID before saving. A direct assignment takes precedence over a role inherited
through a contributor organization. Removing one role can leave another route to access.

| Role | What the person can do |
| --- | --- |
| Owner or administrator | Manage settings, team, categories, appearance, releases, comments, audience reports and Trash. The owner is fixed at creation. |
| Editor | Edit articles, select revisions for release, withdraw them and moderate comments. |
| Author | Work on their own drafts and hand them to an editor. |
| Designer | Preview and change the Page’s visual theme. |
| Analyst | Read the counts of followers, subscribers and visible comments. |

A byline credits a contributor. It gives them no editing permission. Use each person’s own
REZICS account when a team publishes together.

If someone saves changes first, the desk reads the current Page. Your edited settings stay
in the form. Unedited values follow the current Page. Check the audience, team member and
role before confirming again. A missing reply keeps the original request available for retry.
A refresh failure after a receipt retries only the read.

## Organize articles

In **Article categories**, add a field for each question you ask about an article.
For a travel journal, make **Region** required with one choice, then add **Japan** and a child
**Kyoto**. Make **Topics** optional with up to three choices such as **Rail**, **Food** and
**Architecture**. A separate **Series** field can keep installments together.

- Choose whether each field is required and how many options an article may select.
  Save a draft before choosing all the required values. Complete the classification before release.
- Reserve **Editors’ picks** for managers. Its children inherit that restriction. Every reader
  who can see the article can see the label. A restricted choice controls who may assign or remove it.
- Select **Japan** in the archive and include descendants to see articles filed directly under **Kyoto**.
  Combine filters with **All** or **Any**. Direct matches remain available.
- Rename or move an option within its field to keep the assignment. Removing it drops the label
  from current listings. Recreating the name starts a new option. If the rules change while
  you edit, review any removed or restricted assignments in **Details**. Compatible choices carry forward.

The archive, My Pages, Trash, comments and moderation check up to four consecutive result
pages when filtering leaves a page empty. Back returns to the previous visible group. If
the search still has results to check, use the next page to continue.

[Page classification](../../../packages/blog/README.md#page-classification) applies even when the
Blog is off. A [Realm’s fields](../../capabilities/community/realm-classification.md) stay with its discussions.

## Follow a publisher

Choose **Follow** on a Page. Open [Library → Following](follows.md) to manage the relationship.
Subscribe to bring the Page to the front of **My Pages and blogs → Following** and see a preview
of a recent article when one is available. For delivery in a feed reader use RSS or Atom on
a public Blog. Subscribing adds no email or Inbox notices.

Unfollowing also stops the preview. If access ends, you can still remove the saved reference.
It carries no publisher details. Following a Page leaves the author’s personal account,
community memberships and editing rights unchanged.
