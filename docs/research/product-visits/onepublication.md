# Which version did the author recommend?

[Current contract](../../../apps/web/src/settings/profile.md#feature-one-public-note)

A writer publishes a short investigation into two conflicting translation credits.
The public reader offers **Copy exact citation**. On the profile, that address used
to fail even when a guest could read the note. The writer could build a
[reading sequence](seriesprofile.md) by selecting a second document. That makes
sense for a syllabus. It makes a poor introduction to one piece of work.

## One choice has its own audience

[Mastodon’s status API](https://docs.joinmastodon.org/methods/statuses/)
pins and unpins an individual post. Its documented failures include trying to
pin another account’s post and reaching the limit. In v4.4.0 the
[pin model](https://github.com/mastodon/mastodon/blob/v4.4.0/app/models/status_pin.rb)
pairs an account and a status. The
[validator](https://github.com/mastodon/mastodon/blob/v4.4.0/app/validators/status_pin_validator.rb)
rejects boosts, another owner’s status and direct messages, and caps local accounts
at five pins. I read the source under the
[GNU AGPL v3](https://github.com/mastodon/mastodon/blob/v4.4.0/LICENSE)
and the public instructions without changing a live account.

Keep the deliberate choice of a single item. On REZICS the five places already
belong to the curator’s links. Using one place for the investigation leaves four
for reading lists, discussions or other destinations. The writer may also want
to recommend someone else’s correction. A profile editor can choose a link but
cannot confer authorship, make a private note public or reserve future access.
Use the guest’s ability to open that exact publication as the check.

## When should the link change?

[Notion’s publishing guide](https://www.notion.com/help/public-pages-and-web-publishing)
describes a live site that follows page edits. It also warns that separate
link access may survive unpublishing the site. A living programme for tomorrow’s
festival is a good case for that approach. Sending visitors to yesterday’s
timetable after a venue change would be a mistake. For that need, choose a
maintained website or replace the profile link when the timetable changes.

A reader comparing two printings needs the specific claim the writer selected.
In our routed example two versions of the same study even have the same title.
One reports a 12% drop in peak flow. The correction reports 2% with an interval
including zero. The [public reader](../../../apps/web/src/knowledge/public-reading.md#public-citation-identity-and-disclosed-bytes)
can distinguish the original from a republication. Preserve its complete citation
through review and navigation. Mark the version on the profile and distinguish
otherwise identical choices by publication code. A cited passage is narrower
than the work, so ask the curator for a whole-note citation before listing it.

A visitor returning from a withdrawn publication should still be able to use
the other recommendations. Omit the unavailable choice, retry an interrupted
check and leave the decision to replace or remove the saved pair with the editor.
A previously shared address and a published label can outlive access to the work.
