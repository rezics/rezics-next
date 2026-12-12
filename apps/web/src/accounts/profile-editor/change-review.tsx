import { m } from '../../paraglide/messages.js';
import type { ProfilePatch } from '../../settings/ports/profile-editor';

/** Review only the fields in this command. Link text is inert, even in an earlier, unconfirmed attempt. */
export function ChangeReview({ patch }: { patch: ProfilePatch }) {
  const activity = [
    [m.settings_public_posts(), patch.publicViews?.posts],
    [m.settings_public_reviews(), patch.publicViews?.reviews],
    [m.settings_public_collections(), patch.publicViews?.collections],
    [m.settings_public_realms(), patch.publicViews?.realms],
    [m.settings_public_speakers(), patch.speakersListed],
  ] as const;
  return (
    <dl className="min-w-0 divide-y border-y text-start text-sm wrap-anywhere">
      {patch.displayName !== undefined && (
        <div className="grid gap-1 py-3">
          <dt className="font-semibold">{m.settings_profile_display_name()}</dt>
          <dd dir="auto">{patch.displayName || m.rw_identity_remove()}</dd>
        </div>
      )}
      {patch.biography !== undefined && (
        <div className="grid gap-1 py-3">
          <dt className="font-semibold">{m.settings_profile_biography()}</dt>
          <dd className="whitespace-pre-wrap" dir="auto">
            {patch.biography || m.rw_identity_remove()}
          </dd>
        </div>
      )}
      {patch.avatar !== undefined && (
        <div className="flex flex-wrap justify-between gap-2 py-3">
          <dt className="font-semibold">{m.settings_profile_avatar()}</dt>
          <dd>{patch.avatar ? m.rw_identity_replace_image() : m.rw_identity_remove()}</dd>
        </div>
      )}
      {patch.links && (
        <div className="grid gap-1 py-3">
          <dt className="font-semibold">{m.settings_profile_links()}</dt>
          {patch.links.length ? (
            patch.links.map(({ label, url }, index) => (
              <dd key={index} className="min-w-0">
                <bdi>{label}</bdi>
                <span dir="ltr" className="block text-muted-foreground">
                  {url}
                </span>
              </dd>
            ))
          ) : (
            <dd>{m.rw_identity_remove()}</dd>
          )}
        </div>
      )}
      {activity.map(
        ([label, listed]) =>
          listed !== undefined && (
            <div key={label} className="flex flex-wrap justify-between gap-2 py-3">
              <dt className="font-semibold">{label}</dt>
              <dd>{listed ? m.rw_identity_show() : m.rw_identity_hide()}</dd>
            </div>
          ),
      )}
    </dl>
  );
}
