import type { TemplateDetail, TemplateVisibility } from '@rezics/document/template-library';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Link, useLocation, useRouter } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Copy, History, Pencil } from 'lucide-react';
import { lazy, Suspense, useRef, useState } from 'react';
import { realmHomePath } from '../community/realm-destination';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { Choice } from '../subject/artwork-controls';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../threads/authoring-departure';
import { CopyDiscussionLink } from '../threads/copy-discussion-link';
import { PreviewScope } from '../threads/subject-boards/preview-scope';
import {
  detailHref,
  galleryAddress,
  galleryHref,
  templateId,
  type DetailAddress,
  type GalleryAddress,
} from './address';
import { readTemplate } from './api';
import { CurrentVersion, changedTemplate } from './current-version';
import { TemplateArchiveDownload } from './archive';
import { Favorite, kindNames, SubjectName, TemplateInfo, visibilityNames } from './common';
import { answerMessages, TemplateUse } from './insert';
import { TemplateFill } from './insert-fill';
import { PortableTools } from './portable-tools';
import { actionClass, ReadFailure, TemplateBoundary, templateReads, useTemplateVisit, useTemplateWrite } from './visit';

const Editor = lazy(() => import('./editor').then(({ TemplateEditor }) => ({ default: TemplateEditor })));
const anchor = 'text-sm underline underline-offset-4 wrap-anywhere';

function galleryOf(card: TemplateDetail): GalleryAddress {
  return card.realmId
    ? { scope: 'realm', realmId: card.realmId }
    : card.editable && card.visibility === 'private'
      ? { scope: 'mine' }
      : {};
}

function Metadata({ card }: { card: TemplateDetail }) {
  const locale = getLocale();
  const gallery = galleryOf(card);
  return (
    <header className="grid min-w-0 gap-3">
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <PageHeading lang={card.language} className="min-w-0 flex-1 wrap-anywhere">
          {card.title}
        </PageHeading>
        <div className="flex min-w-0 flex-wrap items-center gap-1">
          {card.editable ? <TemplateArchiveDownload card={card} /> : null}
          <Favorite card={card} compact />
          <CopyDiscussionLink copyOnly href={detailHref(locale, card.id, card.revision)} />
        </div>
      </div>
      <TemplateInfo card={card} compact />
      {card.description ? (
        <p className="leading-7 whitespace-pre-wrap wrap-anywhere" lang={card.language}>
          {card.description}
        </p>
      ) : null}
      <details className="min-w-0 text-sm">
        <NativeDisclosureSummary className="w-fit cursor-pointer font-medium">
          {m.tpl_post_about()}
        </NativeDisclosureSummary>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-muted-foreground">{m.tpl_gallery_stats({ uses: card.uses, saves: card.saves })}</span>
          {card.realmId ? (
            <a className={anchor} href={'/' + locale + realmHomePath(card.realmId)}>
              {m.tpl_gallery_realm()}
            </a>
          ) : null}
          <a className={anchor} href={galleryHref(locale, { ...gallery, ownerId: card.ownerId })}>
            {m.tpl_gallery_author()}
          </a>
          {card.source ? (
            <a className={anchor} href={detailHref(locale, card.source.id, card.source.revision)}>
              {m.tpl_gallery_source()} · {m.tpl_gallery_revision({ revision: card.source.revision })}
            </a>
          ) : null}
          {card.tags.map((tag) => (
            <a key={tag} className={anchor} href={galleryHref(locale, { ...gallery, tag })}>
              #{tag}
            </a>
          ))}
        </div>
      </details>
      {card.subjectIds.length ? (
        <div className="flex flex-wrap gap-2" aria-label={m.tpl_gallery_related()}>
          {card.subjectIds.map((id) => (
            <SubjectName key={id} id={id} href={galleryHref(locale, { ...gallery, subjectId: id })} />
          ))}
        </div>
      ) : null}
    </header>
  );
}

function Versions({ card, before }: { card: TemplateDetail; before: number | undefined }) {
  const locale = getLocale();
  const format = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const href = (revision: number, page?: number) => detailHref(locale, card.id, revision, page);
  return (
    <section className="grid min-w-0 gap-2 border-t pt-4">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        <a className={anchor} href={href(card.latest)}>
          {m.tpl_gallery_latest()} · {m.tpl_gallery_revision({ revision: card.latest })}
        </a>
        {card.published ? (
          <a className={anchor} href={href(card.published)}>
            {m.creator_editions_published()} · {m.tpl_gallery_revision({ revision: card.published })} ·{' '}
            {visibilityNames()[card.visibility]}
          </a>
        ) : null}
      </div>
      <details open={!!before}>
        <NativeDisclosureSummary className="cursor-pointer py-2 font-semibold">
          <History aria-hidden className="me-2 inline size-4" />
          {m.studio_workspace_versions()}
        </NativeDisclosureSummary>
        <ul className="divide-y">
          {card.history.map((entry) => (
            <li key={entry.revision}>
              <a
                className="flex flex-wrap items-center gap-2 rounded-md p-2 text-sm hover:bg-muted aria-current:bg-muted"
                aria-current={card.revision === entry.revision ? 'page' : undefined}
                href={href(entry.revision, before)}
              >
                <span className="font-medium">{m.tpl_gallery_revision({ revision: entry.revision })}</span>
                <span className="min-w-0 flex-1 basis-40 wrap-anywhere">{entry.title}</span>
                <span className="text-muted-foreground">{kindNames()[entry.kind]}</span>
                <time dateTime={entry.createdAt}>{format.format(new Date(entry.createdAt))}</time>
              </a>
            </li>
          ))}
        </ul>
        <VisitedPageNavigation
          current={before?.toString()}
          offered={card.nextHistory?.toString()}
          section={m.studio_workspace_versions()}
          href={(target) => href(card.revision, target ? Number(target) : undefined)}
        />
      </details>
    </section>
  );
}

type Lifecycle = 'publish' | 'retire' | 'restore';
function Publication({ card, enabled }: { card: TemplateDetail; enabled: boolean }) {
  const write = useTemplateWrite();
  const [review, choose] = useState<Lifecycle | null>(null);
  const [visibility, set] = useState<TemplateVisibility>(card.visibility);
  const [committed, complete] = useState(false);
  const names = visibilityNames();
  const action =
    review === 'restore'
      ? m.container_lifecycle_restore()
      : review === 'retire'
        ? m.tpl_gallery_retire()
        : m.definition_publication_publish();
  const publish = () => {
    if (!review || committed || (!enabled && review !== 'retire')) return;
    const expected = { id: card.id, version: card.version };
    void write.send(
      review === 'publish'
        ? { ...expected, action: review, revision: card.revision, visibility }
        : { ...expected, action: review },
      () => {
        choose(null);
        complete(true);
      },
    );
  };
  if (changedTemplate(write.failure)) return <CurrentVersion source={card} />;
  const note =
    review === 'retire'
      ? m.tpl_gallery_retire_note()
      : review === 'restore'
        ? m.tpl_gallery_restore_note()
        : visibility === 'private'
          ? m.tpl_gallery_private_note()
          : m.tpl_gallery_publish_note({ revision: card.revision, visibility: names[visibility] });
  return (
    <div className="min-w-0 space-y-3">
      {!review ? (
        <div className="flex flex-wrap gap-2">
          {card.retired ? (
            <Button type="button" className={actionClass} disabled={committed} onClick={() => choose('restore')}>
              {m.container_lifecycle_restore()}
            </Button>
          ) : (
            <>
              {enabled ? (
                <Button type="button" className={actionClass} disabled={committed} onClick={() => choose('publish')}>
                  {m.definition_publication_publish()} · {m.tpl_gallery_revision({ revision: card.revision })}
                </Button>
              ) : null}
              <Button
                type="button"
                className={actionClass}
                variant="outline"
                disabled={committed}
                onClick={() => choose('retire')}
              >
                {m.tpl_gallery_retire()}
              </Button>
            </>
          )}
        </div>
      ) : (
        <fieldset disabled={write.busy} className="grid min-w-0 gap-3 rounded-xl border p-3">
          {review === 'publish' ? (
            card.realmId ? (
              <Choice<'private' | 'realm'>
                label={m.collection_review_visibility()}
                options={{ private: names.private, realm: names.realm }}
                value={visibility === 'realm' ? 'realm' : 'private'}
                onChange={(v) => set(v)}
              />
            ) : (
              <Choice<'private' | 'public'>
                label={m.collection_review_visibility()}
                options={{ private: names.private, public: names.public }}
                value={visibility === 'public' ? 'public' : 'private'}
                onChange={(v) => set(v)}
              />
            )
          ) : null}
          <p className="text-sm leading-6">{note}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={review === 'retire' ? 'destructive' : 'default'}
              className={actionClass}
              disabled={review === 'publish' && card.published === card.revision && visibility === card.visibility}
              onClick={publish}
            >
              {action}
            </Button>
            <Button type="button" className={actionClass} variant="outline" onClick={() => choose(null)}>
              {m.action_cancel()}
            </Button>
          </div>
        </fieldset>
      )}
      {write.notice}
      {write.failure ? (
        <a className={anchor} href={detailHref(getLocale(), card.id)}>
          {m.tpl_gallery_latest()}
        </a>
      ) : null}
    </div>
  );
}

function Selection({ card, before }: { card: TemplateDetail; before: number | undefined }) {
  const visit = useTemplateVisit();
  const [editor, open] = useState<'edit' | 'fork' | null>(null);
  const [inputs, fill] = useState<Record<string, unknown>>({});
  const [ready, setReady] = useState(false);
  const transferring = useRef(false);
  useAuthoringDeparture(
    () => !transferring.current && Object.keys(inputs).length > 0,
    false,
    card.id + '-' + card.revision,
    undefined,
    undefined,
    undefined,
    answerMessages(),
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  const enabled = visit.capabilities.kinds.includes(card.kind);
  const active = enabled && !card.retired && visit.capabilities.mode === 'active';
  const editable = visit.writable && enabled && card.editable;
  const canFork = active && visit.writable && (!card.realmId || card.editable);
  if (editor)
    return (
      <div className="grid min-w-0 gap-5">
        <PageHeading>
          {editor === 'fork' ? m.tpl_gallery_fork() : m.library_collection_edit()} ·{' '}
          {m.tpl_gallery_revision({ revision: card.revision })}
        </PageHeading>
        <Suspense fallback={<p role="status">{m.candidate_loading()}</p>}>
          <Editor initial={card.definition} card={card} fork={editor === 'fork'} cancel={() => open(null)} />
        </Suspense>
      </div>
    );
  return (
    <>
      <Metadata card={card} />
      {!enabled ? <p role="status">{m.tpl_gallery_disabled()}</p> : null}
      <div className="grid min-w-0 gap-4 border-t pt-4">
        <TemplateFill
          guided
          definition={card.definition}
          initial={inputs}
          onInputs={fill}
          onChange={(body) => setReady(!!body)}
        />
        <div className="flex flex-wrap-reverse items-center gap-3">
          {active ? (
            <TemplateUse
              id={card.id}
              revision={card.revision}
              inputs={inputs}
              ready={ready}
              transferring={transferring}
            />
          ) : null}
          {active && visit.writable ? (
            <p className="min-w-0 flex-1 basis-48 text-sm text-muted-foreground">{m.tpl_post_global()}</p>
          ) : null}
        </div>
      </div>
      {canFork || (editable && active) ? (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          {canFork ? (
            <Button type="button" variant="outline" className={actionClass} onClick={() => open('fork')}>
              <Copy aria-hidden />
              {m.tpl_gallery_fork()}
            </Button>
          ) : null}
          {editable && active ? (
            <Button type="button" variant="outline" className={actionClass} onClick={() => open('edit')}>
              <Pencil aria-hidden />
              {card.revision === card.latest ? m.library_collection_edit() : m.tpl_gallery_edit_revision()}
            </Button>
          ) : null}
        </div>
      ) : null}
      <PortableTools definition={card.definition} language={card.language} />
      {card.editable ? <Versions card={card} before={before} /> : null}
      {visit.writable && card.editable && (enabled || !card.retired) ? (
        <Publication key={card.version + '-' + enabled} card={card} enabled={enabled} />
      ) : null}
    </>
  );
}

type PageProps = { id: string; address: DetailAddress };
function LoadSelection({ id, address }: PageProps) {
  const visit = useTemplateVisit();
  const locale = getLocale();
  const { invalid, before, revision } = address;
  const router = useRouter();
  // Memory history POP skips router blockers. Ask the mounted authoring owner before this explicit return.
  const { requestNavigation } = useAuthoringDeparture(false, false, id);
  const origin = useLocation({ select: (location) => location.state.templateGallery });
  const gallery =
    origin?.id === id && origin.reader === visit.key && origin.address ? galleryAddress(origin.address) : undefined;
  const selection = {
    ...(before ? { before: Number(before) } : {}),
    ...(revision ? { revision: Number(revision) } : {}),
  };
  const valid = templateId.test(id) && !invalid;
  const query = useQuery({
    queryKey: [...templateReads, visit.key, 'detail', id, selection],
    queryFn: ({ signal }) => readTemplate({ id, ...selection }, signal),
    enabled: valid,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const card = query.data;
  if (
    !valid ||
    (card && (card.id !== id || (selection.revision !== undefined && card.revision !== selection.revision)))
  )
    return <p role="alert">{m.tpl_gallery_invalid()}</p>;
  const back = gallery && !gallery.invalid && !gallery.new ? gallery : undefined;
  const directory = back ?? (card ? galleryOf(card) : {});
  const returnLink = (
    <Link
      to="/templates"
      search={directory}
      className="inline-flex w-fit items-center gap-1 text-sm"
      onClick={(event) => {
        if (
          !back ||
          event.button ||
          event.metaKey ||
          event.altKey ||
          event.ctrlKey ||
          event.shiftKey ||
          !router.history.canGoBack()
        )
          return;
        event.preventDefault();
        requestNavigation(() => router.history.back());
      }}
    >
      <ChevronLeft aria-hidden />
      {directory.scope === 'realm'
        ? m.tpl_gallery_realm()
        : directory.scope === 'saved'
          ? m.tpl_gallery_saved_title()
          : m.tpl_gallery_title()}
    </Link>
  );
  if (query.isError)
    return (
      <>
        {returnLink}
        {selection.revision ? <PageHeading>{m.tpl_post_version({ revision: selection.revision })}</PageHeading> : null}
        <ReadFailure error={query.error} retry={() => void query.refetch()} />
        {!visit.signedIn ? (
          <a
            className={buttonVariants({ className: 'ui-control' })}
            href={websiteSignInHref(detailHref(locale, id, selection.revision))}
          >
            {m.account_sign_in()}
          </a>
        ) : null}
        {selection.revision ? (
          <div className="grid justify-items-start gap-2">
            <p>{m.tpl_post_version_help()}</p>
            <Link
              className={buttonVariants({ className: 'ui-control w-fit' })}
              to="/templates/$id"
              params={{ id }}
              search={{}}
            >
              {m.tpl_gallery_latest()}
            </Link>
          </div>
        ) : null}
      </>
    );
  if (!card) return <p role="status">{m.candidate_loading()}</p>;
  return (
    <>
      {returnLink}
      <Selection key={card.id + '-' + card.revision} card={card} before={selection.before} />
    </>
  );
}

export function TemplatePage(props: PageProps) {
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5 py-4 sm:px-6 sm:py-6">
      <TemplateBoundary scope={JSON.stringify([props.id, props.address])}>
        <PreviewScope>
          <AuthoringDepartureBoundary>
            <LoadSelection {...props} />
          </AuthoringDepartureBoundary>
        </PreviewScope>
      </TemplateBoundary>
    </div>
  );
}
