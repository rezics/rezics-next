import { isBlogLanguage, isBlogUrl, type ManagedPage, type PageSettings, type PageVisibility } from '@rezics/blog';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Switch } from '@rezics/ui/shadcn/switch';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useAuthoringDeparture } from '../../threads/authoring-departure';
import { getBlogLinks, type BlogPrivateProps } from '../bridge';
import { actions, audience, Confirm, heading, secondary, subheading } from './controls';
import { useDeskWrite } from './operations';

export const accountIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const visibility: PageVisibility[] = ['private', 'unlisted', 'public'];
const label = 'grid min-w-0 gap-1.5 text-sm font-medium';
const toggle = 'flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium';

function initial(page: ManagedPage | undefined, language: string, blogEnabled: boolean) {
  return {
    name: page?.name ?? '',
    description: page?.description ?? '',
    language: page?.language ?? language,
    visibility: page?.visibility ?? 'private',
    blogEnabled: page?.blogEnabled ?? blogEnabled,
    commentsEnabled: page?.commentsEnabled ?? blogEnabled,
    website: page?.website ?? '',
    avatarUrl: page?.avatarUrl ?? '',
    coverUrl: page?.coverUrl ?? '',
    organizationId: '',
  };
}

export function Settings({
  owner,
  page,
  blog = false,
  refresh,
}: {
  owner: BlogPrivateProps;
  page?: ManagedPage;
  blog?: boolean;
  refresh?: () => void;
}) {
  const links = getBlogLinks(owner.locale);
  const start = initial(page, owner.locale, blog);
  const [draft, edit] = useState(start);
  const [commentsChosen, setCommentsChosen] = useState(false);
  const { submit, busy, notice } = useDeskWrite(owner);
  const dirty = JSON.stringify(draft) !== JSON.stringify(start);
  const { release } = useAuthoringDeparture(
    dirty || busy,
    busy,
    JSON.stringify(draft),
    undefined,
    undefined,
    undefined,
    {
      title: m.settings_drafts_leave_title(),
      pending: m.benchmark_leave_pending(),
      unsaved: m.benchmark_leave_unsaved(),
    },
  );
  const { name, description, language, visibility: access, blogEnabled, commentsEnabled } = draft;
  const website = draft.website.trim();
  const avatarUrl = draft.avatarUrl.trim();
  const coverUrl = draft.coverUrl.trim();
  const organizationId = draft.organizationId.trim().toLowerCase();
  const invalidOrg = !!organizationId && !accountIdPattern.test(organizationId);
  const invalidLanguage = !isBlogLanguage(language.trim());
  const urls = [
    ['website', m.blog_admin_website()],
    ['avatarUrl', m.blog_admin_avatar()],
    ['coverUrl', m.blog_admin_cover()],
  ] as const;
  const badUrl = (value: string) => !!value.trim() && !isBlogUrl(value.trim());
  const invalid = !name.trim() || invalidOrg || invalidLanguage || urls.some(([key]) => badUrl(draft[key]));
  const create = blogEnabled ? m.blog_admin_create_blog() : m.blog_admin_create_page();
  const save = page ? m.thread_edit_save() : create;
  const scope = {
    private: m.blog_admin_private(),
    public: m.blog_admin_public(),
    unlisted: m.blog_admin_unlisted(),
  }[access];

  function apply() {
    if (busy || invalid) return;
    const settings: PageSettings = {
      name: name.trim(),
      description: description.trim(),
      language: language.trim(),
      visibility: access,
      blogEnabled,
      commentsEnabled,
      ...(website && { website }),
      ...(avatarUrl && { avatarUrl }),
      ...(coverUrl && { coverUrl }),
    };
    void submit(
      page
        ? { op: 'updatePage', pageId: page.id, expectedVersionId: page.versionId, settings }
        : { op: 'createPage', settings, ...(organizationId && { organizationId }) },
      (receipt) => {
        release();
        if (page) refresh?.();
        else window.location.assign(links.manage(receipt.pageId));
      },
    );
  }

  return (
    <div className="max-w-2xl space-y-5">
      {page ? <h2 className={subheading}>{m.settings_heading()}</h2> : <h1 className={heading}>{create}</h1>}
      <fieldset disabled={busy} className="grid min-w-0 gap-4">
        <label className={label}>
          {m.blog_admin_name()}
          <Input value={name} maxLength={80} required onChange={(e) => edit({ ...draft, name: e.target.value })} />
        </label>
        {page && (
          <label className={label}>
            {m.subject_about()}
            <Textarea
              value={description}
              maxLength={1024}
              onChange={(e) => edit({ ...draft, description: e.target.value })}
            />
          </label>
        )}
        <div className="grid gap-4 grid-cols-2 items-end">
          <label className={label}>
            {m.editor_behavior_language_tag()}
            <Input
              value={language}
              maxLength={35}
              required
              aria-invalid={invalidLanguage}
              onChange={(e) => edit({ ...draft, language: e.target.value })}
            />
            {invalidLanguage && <span role="alert">{m.editor_behavior_invalid_language()}</span>}
          </label>
          <ChoiceField
            label={m.settings_privacy_visibility_label()}
            items={visibility.map((value) => ({ value, label: audience(value) }))}
            value={access}
            disabled={busy}
            onValueChange={(visibility) => edit({ ...draft, visibility })}
          />
        </div>
        <p className={secondary}>{scope}</p>
        <div>
          <label className={toggle}>
            <Switch
              checked={blogEnabled}
              disabled={busy}
              onCheckedChange={(blogEnabled) =>
                edit({
                  ...draft,
                  blogEnabled,
                  ...(!page && !commentsChosen && { commentsEnabled: blogEnabled }),
                })
              }
            />
            {m.blog_admin_enable_blog()}
          </label>
          <p className={secondary}>{m.blog_admin_blog_help()}</p>
          <label className={toggle}>
            <Switch
              checked={commentsEnabled}
              disabled={busy}
              onCheckedChange={(commentsEnabled) => {
                setCommentsChosen(true);
                edit({ ...draft, commentsEnabled });
              }}
            />
            {m.blog_admin_allow_comments()}
          </label>
        </div>
        {page ? (
          urls.map(([key, title]) => (
            <label className={label} key={key}>
              {title}
              <Input
                type="url"
                placeholder="https://"
                value={draft[key]}
                maxLength={2048}
                aria-invalid={badUrl(draft[key])}
                onChange={(e) => edit({ ...draft, [key]: e.target.value })}
              />
              {badUrl(draft[key]) && <span role="alert">{m.blog_admin_https()}</span>}
            </label>
          ))
        ) : (
          <label className={label}>
            {m.acctdirectory_organization_id()}
            <Input
              value={draft.organizationId}
              aria-invalid={invalidOrg}
              autoComplete="off"
              maxLength={36}
              onChange={(e) => edit({ ...draft, organizationId: e.target.value })}
            />
            <span className={secondary}>{m.blog_admin_organization()}</span>
            {invalidOrg && <span role="alert">{m.blog_admin_id_error()}</span>}
          </label>
        )}
      </fieldset>
      {notice}
      <div className={actions}>
        {(page &&
          (page.visibility !== access ||
            page.blogEnabled !== blogEnabled ||
            page.commentsEnabled !== commentsEnabled)) ||
        organizationId ? (
          <Confirm label={save} title={name} detail={scope} disabled={busy || invalid} confirm={apply}>
            <p>{blogEnabled ? m.blog_admin_blog_on() : m.blog_admin_blog_off()}</p>
            <p>{commentsEnabled ? m.blog_admin_comments_on() : m.blog_admin_comments_off()}</p>
            {organizationId && (
              <p className="wrap-anywhere">
                {m.access_role_owner()} · {organizationId}
              </p>
            )}
          </Confirm>
        ) : (
          <Button className="ui-control" disabled={busy || invalid || !dirty} onClick={apply}>
            {save}
          </Button>
        )}
        {dirty && (
          <Button
            className="ui-control"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setCommentsChosen(false);
              edit(start);
            }}
          >
            {m.action_cancel()}
          </Button>
        )}
      </div>
      {page && (
        <section className="space-y-3 border-t pt-5">
          <p className={secondary}>{m.blog_admin_trash_help()}</p>
          <Confirm
            label={m.thread_delete_confirm()}
            title={page.name}
            detail={m.blog_admin_trash_help()}
            disabled={busy || dirty}
            destructive
            confirm={() =>
              void submit({ op: 'trashPage', pageId: page.id, expectedVersionId: page.versionId }, () => {
                release();
                window.location.assign(links.desk() + '#trash');
              })
            }
          />
        </section>
      )}
    </div>
  );
}
