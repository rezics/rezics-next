import type { AtlasDetail, AtlasReference } from '@rezics/document/atlas';
import { ContentActionMenu } from '@rezics/ui/content-actions';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { ChevronLeft, Copy, History, Pencil } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { CopyDiscussionLink } from '../threads/copy-discussion-link';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import { useAtlasSession } from './reader-session';
import { useAtlasCommand, useAtlasDetail } from './api';
import { atlasCopyHref, atlasHref, atlasListHref } from './address';
import { atlasActions, publicCopy, atlasHome, releaseCommand, type ReleaseAction } from './gallery-model';
import {
  AtlasFailure,
  AtlasPending,
  AtlasStatus,
  AtlasSubject,
  control,
  link,
  usePageWindow,
  versionLabel,
} from './gallery-parts';
import { useGalleryReturn } from './gallery-navigation';
import { PublicationReview } from './publication';
import { AtlasReader } from './reader';

function AtlasMetadata({
  atlas,
  writable,
  guest,
  selected,
  management,
}: {
  management?: React.ReactNode;
  atlas: AtlasDetail;
  writable: boolean;
  guest: boolean;
  selected: AtlasReference;
}) {
  const home = atlasHome(atlas);
  const origin = useGalleryReturn(atlas);
  const from = origin ? origin.scope : home.scope;
  const versionTrigger = useRef<HTMLButtonElement>(null);

  const { edit, copy } = atlasActions(atlas, writable);
  return (
    <header className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <a
          className="inline-flex w-fit items-center gap-1 text-sm hover:underline"
          href={origin?.href ?? atlasListHref(home)}
          onClick={origin?.back}
        >
          <ChevronLeft aria-hidden className="size-4" />
          {from === 'realm'
            ? m.atlas_gallery_realm()
            : from === 'mine'
              ? m.atlas_gallery_mine()
              : m.atlas_gallery_title()}
        </a>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {edit ? (
            <a
              className={buttonVariants({ variant: 'outline', className: control })}
              href={atlasHref(selected, 'edit')}
            >
              <Pencil aria-hidden />
              {atlas.revision === atlas.latest ? m.library_collection_edit() : m.tpl_gallery_edit_revision()}
            </a>
          ) : null}
          {copy || (guest && publicCopy(atlas)) ? (
            <a
              className={buttonVariants({ variant: 'outline', className: control })}
              href={guest ? websiteSignInHref(atlasHref(selected, 'copy')) : atlasHref(selected, 'copy')}
            >
              <Copy aria-hidden />
              {m.tpl_gallery_fork()}
            </a>
          ) : null}
          <CopyDiscussionLink
            copyOnly
            href={atlasCopyHref(atlas)}
            triggerRef={versionTrigger}
            renderMenu={([entry]) =>
              entry?.type === 'item' ? (
                <ContentActionMenu
                  title={m.thread_content_more_actions()}
                  contentTitle={versionLabel(atlas.revision)}
                  triggerRef={versionTrigger}
                  triggerSize="icon"
                  closeOnNavigation
                  entries={[{ ...entry, label: m.atlas_reader_copy_version() }]}
                />
              ) : null
            }
          />
        </div>
      </div>
      <PageHeading>{atlas.title}</PageHeading>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <AtlasStatus atlas={atlas} />
        {management}
        {atlas.latest !== atlas.revision && atlas.latest !== atlas.published ? (
          <a className={link} href={atlasHref({ id: atlas.id, revision: atlas.latest })}>
            {m.tpl_gallery_latest()} · {versionLabel(atlas.latest)}
          </a>
        ) : null}
        {atlas.source ? (
          <a className={link} href={atlasHref(atlas.source)}>
            {m.atlas_gallery_source()}
            {' · ' + versionLabel(atlas.source.revision)}
          </a>
        ) : null}
      </div>
    </header>
  );
}

function confirmation(atlas: AtlasDetail, action: ReleaseAction) {
  switch (action) {
    case 'publish':
      return m.atlas_gallery_publish_note({
        revision: atlas.revision,
        audience: atlas.realmId ? m.atlas_gallery_members() : m.library_visibility_public(),
      });
    case 'withdraw':
      return m.atlas_gallery_withdraw_note({ revision: atlas.published! });
    case 'retire':
      return m.atlas_gallery_retire_note();
    case 'restore':
      return m.atlas_gallery_restore_note();
  }
}

type ReleaseProps = {
  atlas: AtlasDetail;
  writable: boolean;
  pending: boolean;
  before: number | undefined;
  turn: (before?: number) => void;
  write: ReturnType<typeof useAtlasCommand>;
  refresh: (version?: number) => void;
};

export function Versions({ atlas, writable, pending, before, turn, write, refresh }: ReleaseProps) {
  const [review, choose] = useState<ReleaseAction | null>(null);
  const { releases } = atlasActions(atlas, writable);
  const action = review && releases.includes(review) ? review : null;
  const labels: Record<ReleaseAction, string> = {
    publish: m.definition_publication_publish() + ' · ' + versionLabel(atlas.revision),
    withdraw: m.realm_publication_review_withdraw(),
    retire: m.atlas_gallery_retire(),
    restore: m.container_lifecycle_restore(),
  };
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' });
  async function confirm() {
    if (!action || pending || write.busy) return;
    const result = await write.submit(releaseCommand(atlas, action));
    choose(null);
    refresh(result?.id === atlas.id ? result.version : undefined);
  }
  return (
    <section className="min-w-0 space-y-2">
      {action ? (
        <fieldset disabled={write.busy || pending} className="grid min-w-0 gap-3 rounded-lg border p-3">
          <legend className="px-1 font-medium">{labels[action]}</legend>
          <p className="text-sm leading-6">{confirmation(atlas, action)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant={action === 'withdraw' || action === 'retire' ? 'destructive' : 'default'}
              className={control}
              onClick={() => void confirm()}
            >
              {labels[action]}
            </Button>
            <Button type="button" variant="outline" className={control} onClick={() => choose(null)}>
              {m.action_cancel()}
            </Button>
          </div>
        </fieldset>
      ) : releases.length ? (
        <div className="flex flex-wrap gap-2">
          {releases.map((name) => (
            <Button
              key={name}
              type="button"
              variant={name === 'publish' || name === 'restore' ? 'default' : 'outline'}
              className={control}
              disabled={pending || write.busy}
              onClick={() => choose(name)}
            >
              {labels[name]}
            </Button>
          ))}
        </div>
      ) : null}
      <details className="min-w-0">
        <NativeDisclosureSummary className="w-fit cursor-pointer py-2 text-sm font-medium">
          <History className="me-2 inline size-4" aria-hidden />
          {m.studio_workspace_versions()}
        </NativeDisclosureSummary>
        {!atlas.history.length ? (
          <p role="status" className="py-3 text-sm text-muted-foreground">
            {atlas.nextHistory ? m.changes_empty_page() : m.catalogue_file_empty()}
          </p>
        ) : null}
        <ul className="divide-y" aria-busy={pending}>
          {atlas.history.map((entry) => (
            <li key={entry.revision}>
              <a
                href={atlasHref({ id: atlas.id, revision: entry.revision })}
                aria-current={entry.revision === atlas.revision ? 'page' : undefined}
                className="flex flex-wrap items-center gap-2 rounded-md p-2 text-sm hover:bg-muted aria-current:bg-muted"
              >
                <span className="font-medium">{versionLabel(entry.revision)}</span>
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">{entry.title}</span>
                {atlas.published === entry.revision ? <span>{m.creator_editions_published()}</span> : null}
                <time dateTime={entry.createdAt}>{date.format(new Date(entry.createdAt))}</time>
              </a>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          {before ? (
            <Button
              type="button"
              className={control}
              variant="outline"
              disabled={pending || write.busy}
              onClick={() => turn()}
            >
              {m.library_collections_first_page()}
            </Button>
          ) : null}
          {atlas.nextHistory ? (
            <Button
              type="button"
              className={control + ' ms-auto'}
              variant="outline"
              disabled={pending || write.busy}
              onClick={() => turn(atlas.nextHistory!)}
            >
              {m.board_directory_next()}
            </Button>
          ) : null}
        </div>
      </details>
    </section>
  );
}

function Publication(props: ReleaseProps) {
  const { atlas, write } = props;
  const [open, show] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      <Button
        ref={trigger}
        variant="outline"
        type="button"
        size="sm"
        className="ui-control-sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => show(true)}
      >
        <History aria-hidden />
        {m.atlas_world_publication()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(next) => {
          if (!write.busy) show(next);
        }}
        title={<bdi>{atlas.title}</bdi>}
        description={m.atlas_world_disclosure()}
        closeLabel={m.post_sections_close()}
        className="sm:max-w-2xl"
        finalFocus={() => trigger.current ?? false}
      >
        {open ? (
          <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
            <AtlasStatus atlas={atlas} />
            <Versions {...props} />
            {!atlas.retired ? <PublicationReview atlas={atlas} /> : null}
          </div>
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

type PageProps = { view: AtlasReference };

function Selection({ view, session }: PageProps & { session: ReturnType<typeof useAtlasSession> }) {
  const [before, turn] = useState<number>();
  const write = useAtlasCommand();
  const [saved, committed] = useState<number>();
  const remote = useAtlasDetail({
    id: view.id,
    ...(view.revision !== undefined ? { revision: view.revision } : {}),
    ...(before ? { before } : {}),
  });
  const { page: atlas, clear } = usePageWindow(remote.status, remote.data);
  const stale = atlas?.editable && saved !== undefined && atlas.version < saved;
  if (remote.status === 'unavailable' || remote.status === 'error' || (stale && remote.status === 'ready'))
    return (
      <>
        <a className={link} href={atlasListHref()}>
          {m.atlas_gallery_title()}
        </a>
        <AtlasFailure unavailable={remote.status === 'unavailable'} retry={remote.retry} />
        <div className="flex flex-wrap items-center gap-3">
          {!session.reader ? (
            <a className={buttonVariants({ className: control })} href={websiteSignInHref(atlasHref(view))}>
              {m.account_sign_in()}
            </a>
          ) : null}
          {view.revision ? (
            <a className={link} href={atlasHref({ id: view.id })}>
              {m.tpl_gallery_latest()}
            </a>
          ) : null}
        </div>
      </>
    );
  if (!atlas || stale) return <AtlasPending />;
  return (
    <PreviewScope identity={atlas.version}>
      {saved === atlas.version ? (
        <p role="status" className="text-sm">
          {m.atlas_gallery_updated()}
        </p>
      ) : null}
      {write.error ? (
        <p role="alert" className="text-sm">
          {write.error}{' '}
          <a className={link} href={atlasHref({ id: view.id })}>
            {m.tpl_gallery_latest()}
          </a>
        </p>
      ) : null}
      <AtlasBody
        guest={!session.reader}
        view={view}
        atlas={atlas}
        writable={session.writable}
        pending={remote.status === 'loading'}
        before={before}
        turn={turn}
        write={write}
        refresh={(version) => {
          // Even a rejected change can mean a revoked role. Recheck access before offering actions again.
          clear();
          committed(version);
          remote.retry();
        }}
      />
    </PreviewScope>
  );
}

export function AtlasBody({ view, guest, ...release }: PageProps & ReleaseProps & { guest: boolean }) {
  const { atlas } = release;
  return (
    <>
      <AtlasReader
        atlas={atlas}
        view={view}
        header={(selected) => (
          <AtlasMetadata
            atlas={atlas}
            writable={release.writable}
            guest={guest}
            selected={selected}
            management={atlas.editable && release.writable ? <Publication key={atlas.version} {...release} /> : null}
          />
        )}
      />
      {atlas.description ? <p className="leading-7 whitespace-pre-wrap wrap-anywhere">{atlas.description}</p> : null}
      {atlas.subjectIds.length ? (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {atlas.subjectIds.map((subjectId) => (
            <AtlasSubject key={subjectId} id={subjectId} href={atlasListHref({ ...atlasHome(atlas), subjectId })} />
          ))}
        </div>
      ) : null}
      {!atlas.editable || !release.writable ? <Versions key={atlas.version} {...release} /> : null}
    </>
  );
}

export function AtlasPage({ view }: PageProps) {
  const session = useAtlasSession();
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-3 px-3 py-2 sm:px-6">
      {session.ready ? (
        <Selection key={JSON.stringify([session.identity, getLocale(), view])} view={view} session={session} />
      ) : (
        <AtlasPending />
      )}
    </div>
  );
}
