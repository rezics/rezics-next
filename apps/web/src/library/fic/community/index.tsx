import { control, useFic } from '../visit';
import { readCopy } from '../read-copy';
import type { Entry } from './actions';
import type { FicPoint } from '@rezics/operations/fic';
import { ficTitle } from '@rezics/operations/fic-post';
import { Button } from '@rezics/ui/shadcn/button';
import { useState } from 'react';
import { RealmPicker } from '../../../community/realm-picker';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceMoreActions } from '../../../report/content-actions';
import { threadLocation } from '../../../threads/thread-href';
import { pointReadiness } from '../model';
import { formatFicPoint } from '../point';
import { FicPostShelf } from '../post-shelf';
import { useEntry } from './entry';
import { communityCopy, type Copy } from './copy';
import { Confirm } from './delivery';
import { GroupBoard } from './group';
import { ficHref, FicPostLink } from './href';
import { PrivateList, type Placement } from './private-list';
import { Wording } from './wording';
import { Write } from './write';

export { FicPostLink };
type Visit = { viewer: string; isCurrent: () => boolean; labels: Copy };
type Start = {
  postId?: string | undefined;
  posted?: boolean | undefined;
  realmId?: string | undefined;
  viewer: string | null;
  isCurrent: () => boolean;
};
type Edit = 'request' | 'recommendation' | 'reply' | 'edit' | 'withdraw';

export function FicRequest({
  viewer,
  isCurrent,
  cancel,
  sent,
}: Pick<Start, 'viewer' | 'isCurrent'> & {
  cancel: () => void;
  sent: (id: string) => void;
}) {
  const labels = communityCopy(getLocale());
  if (!viewer) return <FicCommunity viewer={null} isCurrent={isCurrent} />;
  return (
    <Write
      kind="request"
      viewer={viewer}
      labels={labels}
      isCurrent={isCurrent}
      cancel={cancel}
      refresh={cancel}
      sent={sent}
    />
  );
}

export function FicCommunity({ postId, realmId, viewer, isCurrent, posted = false }: Start) {
  const locale = getLocale();
  const labels = communityCopy(locale);
  if (!viewer) {
    const returnTo = ficHref(locale, postId, realmId) + (postId || realmId ? '' : '&task=ask');
    return (
      <a
        href={'/auth/sign-in?return_to=' + encodeURIComponent(returnTo)}
        className="ui-control inline-flex items-center gap-2 text-sm font-medium underline underline-offset-4"
      >
        {m.account_sign_in()} · {postId ? ficTitle : labels.ask}
      </a>
    );
  }
  const visit = { viewer, isCurrent, labels };
  const key = JSON.stringify([viewer, locale, postId, realmId]);
  return postId ? (
    <Conversation key={key} {...visit} postId={postId} posted={posted} />
  ) : (
    <StartPost key={key} {...visit} realmId={realmId} />
  );
}

function Sent({ postId, labels }: { postId: string; labels: Copy }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3" role="status">
      <span className="font-semibold">{labels.posted}</span>
      <FicPostLink postId={postId} />
    </div>
  );
}

function StartPost({ realmId, ...visit }: Visit & { realmId?: string | undefined }) {
  const { group, savedShelf } = useFic();
  const [kind, setKind] = useState<'request' | 'recommendation'>();
  const [published, publish] = useState<string>();
  const { labels } = visit;
  const cancel = () => setKind(undefined);
  if (kind)
    return (
      <Write
        {...visit}
        kind={kind}
        realmId={realmId}
        cancel={cancel}
        refresh={cancel}
        sent={(postId) => {
          publish(postId);
          cancel();
        }}
      />
    );
  const actions = (
    <div className="space-y-2">
      {!realmId && <p className="leading-relaxed text-muted-foreground">{labels.audience}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" className={control} onClick={() => setKind('request')}>
          {labels.ask}
        </Button>
        <Button type="button" className={control} variant="outline" onClick={() => setKind('recommendation')}>
          {labels.suggest}
        </Button>
      </div>
    </div>
  );
  return (
    <div className="max-w-prose min-w-0 space-y-4">
      {published && <Sent labels={labels} postId={published} />}
      {realmId ? (
        <GroupBoard {...visit} realmId={realmId} actions={actions} />
      ) : (
        <>
          <h2 className="text-lg font-semibold">{labels.group}</h2>
          {actions}
          <div className="border-t pt-4">
            <RealmPicker
              label={labels.openings}
              emptyLabel={labels.browse}
              viewer={visit.viewer}
              value={null}
              onValueChange={(choice) => {
                if (choice?.viewer === visit.viewer && visit.isCurrent()) group(choice.realmId);
              }}
            />
          </div>
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-4 border-t">
        <Button type="button" className={control} variant="link" onClick={savedShelf}>
          {readCopy[getLocale()].groups}
        </Button>
        <a
          className="ui-control inline-flex items-center text-destination hover:underline"
          href={'/' + getLocale() + '/realms'}
        >
          {m.realms_heading()}
        </a>
        <a
          className="ui-control inline-flex items-center text-destination hover:underline"
          href={'/' + getLocale() + '/realms/new'}
        >
          {m.realm_setup_create_realm()}
        </a>
      </div>
    </div>
  );
}

type CardProps = {
  postId: string;
  versionId: string;
  viewer: string;
  canon?: FicPoint | undefined;
  isCurrent: () => boolean;
  onOpen?: (postId: string) => void;
};
export function FicCardStatus(props: CardProps) {
  return <CardStatus key={JSON.stringify([getLocale(), props.viewer, props.postId])} {...props} />;
}

function CardStatus(props: CardProps) {
  const { entry, error, refresh } = useEntry(props);
  const locale = getLocale();
  const labels = communityCopy(locale);
  if (error)
    return (
      <span className="inline-flex max-w-full flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
        {labels.unavailable}
        <button type="button" className="ui-control underline underline-offset-4" onClick={refresh}>
          {labels.retry}
        </button>
      </span>
    );
  if (!entry)
    return (
      <span className="text-sm text-muted-foreground" role="status">
        {m.access_loading()}
      </span>
    );
  return <CurrentCard {...props} entry={entry} />;
}

export function CurrentCard({ entry, ...props }: CardProps & { entry: Entry }) {
  const locale = getLocale();
  const labels = communityCopy(locale);
  const { post, author, group } = entry;
  const text = (
    <>
      <span className="block text-destination group-hover:underline group-focus-visible:underline">
        <bdi className="font-medium">{author ?? m.lifecycle_unnamed_account()}</bdi> · <bdi>{group.title}</bdi>
      </span>
      <span className="block text-muted-foreground">
        {post.kind === 'recommendation' ? labels[pointReadiness(post.waiting, props.canon)] : labels[post.kind]}
        {post.waiting && (
          <>
            {' '}
            · <bdi>{formatFicPoint(post.waiting, locale)}</bdi>
          </>
        )}
        {' · '}
        <time dateTime={post.createdAt} className="whitespace-nowrap">
          {new Date(post.createdAt).toLocaleDateString(locale, { dateStyle: 'medium' })}
        </time>
      </span>
    </>
  );
  const style =
    'group ui-control block max-w-full py-1 text-start text-sm whitespace-normal underline-offset-4 wrap-anywhere';
  return props.onOpen ? (
    <button
      data-fic-return={post.postId + '/' + props.versionId}
      className={style}
      type="button"
      onClick={() => {
        if (props.isCurrent()) props.onOpen?.(post.postId);
      }}
    >
      {text}
    </button>
  ) : (
    <a className={style} href={ficHref(locale, post.postId)}>
      {text}
    </a>
  );
}

function Conversation({ postId, posted, ...visit }: Visit & { postId: string; posted: boolean }) {
  const { viewer, labels, isCurrent } = visit;
  const locale = getLocale();
  const [edit, setEdit] = useState<Edit>();
  const [receipt, setReceipt] = useState(posted ? postId : undefined);
  const [withdrawn, setWithdrawn] = useState(false);
  const [placement, remember] = useState<Placement>();
  const [sourceChanged, setSourceChanged] = useState(false);
  const { entry, error, busy, clear, refresh, read, cover } = useEntry({ ...visit, postId }, withdrawn, () =>
    setEdit(undefined),
  );

  if (withdrawn) return <p role="status">{labels.withdrawn}</p>;
  if (error)
    return (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert">{labels[error]}</p>
        <Button type="button" variant="outline" className={control} onClick={refresh}>
          {labels.retry}
        </Button>
      </div>
    );
  if (!entry)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        {m.access_loading()}
      </p>
    );

  const { post, group, author, recipient, subjects } = entry;
  const { words, remark, revisionId, waiting } = post;
  const owner = post.authorId === viewer;
  const discussion = threadLocation(locale, { id: post.threadId }, undefined, postId);
  const cancel = () => setEdit(undefined);
  function sent(id: string) {
    setReceipt(id);
    cancel();
    if (edit === 'edit') refresh();
  }
  const delivery = { ...visit, cancel, sent };
  const details = (
    <div className="space-y-3">
      {words && (
        <Wording words={words} subjects={subjects} labels={labels} disclosure={{ viewer, postId, revisionId }} />
      )}
      {words && !edit && (
        <Button type="button" variant="ghost" className={control} disabled={busy} onClick={cover}>
          {labels.hide}
        </Button>
      )}
    </div>
  );
  return (
    <article className="max-w-prose min-w-0 space-y-4 wrap-anywhere" aria-busy={busy}>
      <header className="space-y-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <bdi className="font-semibold">{author ?? m.lifecycle_unnamed_account()}</bdi>
              {words?.mention && (
                <>
                  → <bdi>{recipient ?? m.lifecycle_unnamed_account()}</bdi>
                </>
              )}
              <time className="text-muted-foreground" dateTime={post.createdAt}>
                {new Date(post.createdAt).toLocaleDateString(locale, { dateStyle: 'medium' })}
              </time>
            </div>
            <h2 className="text-lg font-semibold tracking-tight">{labels[post.kind]}</h2>
            <p className="text-sm text-muted-foreground">
              {labels.group} ·{' '}
              <a className="underline underline-offset-4" href={'/' + locale + '/realms/' + post.realmId}>
                <bdi>{group.title}</bdi>
              </a>
            </p>
          </div>
          <ResourceMoreActions
            target={{ kind: 'post', id: postId }}
            ruleSource={{ kind: 'place', id: post.realmId }}
            revisionId={revisionId}
            favoriteMode="none"
            verification={entry.verification}
            sourceIsCurrent={isCurrent}
            shareTitle={ficTitle}
            contentTitle={ficTitle}
            canonicalHref={ficHref(locale, postId)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 text-sm">
          <a className="ui-control inline-flex items-center font-medium underline underline-offset-4" href={discussion}>
            {labels.conversation}
          </a>
          {post.parentId && (
            <a
              className="ui-control inline-flex items-center underline underline-offset-4"
              href={ficHref(locale, post.parentId)}
            >
              {m.thread_branch_parent_destination()}
            </a>
          )}
        </div>
        {entry.parentChanged && <p className="text-sm text-muted-foreground">{labels.parentChanged}</p>}
      </header>
      {receipt === postId ? <p role="status">{labels.posted}</p> : receipt && <Sent postId={receipt} labels={labels} />}
      {post.kind === 'recommendation' ? (
        <>
          {waiting && (
            <div className="space-y-1 border-s-2 ps-3">
              <p className="text-sm text-muted-foreground">{labels.boundary}</p>
              <bdi className="font-medium">{formatFicPoint(waiting, locale)}</bdi>
            </div>
          )}
          <FicPostShelf viewer={viewer} postId={postId} revisionId={revisionId} waiting={waiting} cover={cover}>
            {({ canon, chapter }) => {
              const status = pointReadiness(waiting, canon);
              const ready = status === 'ready';
              return (
                <section className="min-w-0 space-y-4">
                  {words ? (
                    details
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                      <p className="text-sm font-medium">{labels[status]}</p>
                      <Button
                        type="button"
                        className={control}
                        variant={ready ? 'default' : 'outline'}
                        disabled={busy}
                        onClick={() => void read({ view: 'details', revisionId })}
                      >
                        {ready ? labels.reveal : labels.peek}
                      </Button>
                    </div>
                  )}
                  {words && post.remarkAfter && (
                    <div className="space-y-2 border-t pt-3">
                      <p className="font-medium">
                        {labels.after} {post.remarkAfter.toLocaleString(locale)}
                      </p>
                      {remark ? (
                        <p className="leading-relaxed whitespace-pre-wrap" dir="auto">
                          {remark.text}
                        </p>
                      ) : (
                        <Button
                          type="button"
                          className={control}
                          variant="outline"
                          disabled={busy}
                          onClick={() => void read({ view: 'remark', revisionId })}
                        >
                          {chapter !== undefined && chapter >= post.remarkAfter ? labels.reveal : labels.peek}
                        </Button>
                      )}
                    </div>
                  )}
                </section>
              );
            }}
          </FicPostShelf>
          {sourceChanged && <p role="alert">{labels.changed}</p>}
          <PrivateList
            key={revisionId}
            viewer={viewer}
            postId={postId}
            revisionId={revisionId}
            placement={placement}
            remember={(item) => {
              remember(item);
              setSourceChanged(false);
            }}
            isCurrent={isCurrent}
            refresh={() => {
              setSourceChanged(true);
              refresh();
            }}
          />
        </>
      ) : words ? (
        details
      ) : (
        <Button
          type="button"
          className={control}
          disabled={busy}
          onClick={() => void read({ view: 'details', revisionId })}
        >
          {labels.reveal}
        </Button>
      )}
      {edit === 'withdraw' ? (
        <div className="space-y-3 border-t pt-3">
          <p>{labels.confirm}</p>
          <Confirm
            {...delivery}
            refresh={refresh}
            change={{ action: 'withdraw', postId }}
            sent={() => {
              clear();
              setWithdrawn(true);
            }}
          />
        </div>
      ) : edit ? (
        <Write
          {...delivery}
          refresh={refresh}
          entry={entry}
          kind={edit === 'edit' ? post.kind : edit}
          edit={edit === 'edit'}
        />
      ) : (
        <footer className="flex flex-wrap items-center gap-2 border-t pt-3">
          {words && group.publishing && (
            <>
              {post.kind === 'request' && (
                <Button className={control} type="button" disabled={busy} onClick={() => setEdit('recommendation')}>
                  {labels.suggest}
                </Button>
              )}
              <Button
                type="button"
                className={control}
                disabled={busy}
                variant="outline"
                onClick={() => setEdit('reply')}
              >
                {labels.respond}
              </Button>
              {owner && (!post.remarkAfter || remark) && (
                <Button
                  type="button"
                  className={control}
                  disabled={busy}
                  variant="ghost"
                  onClick={() => setEdit('edit')}
                >
                  {labels.correct}
                </Button>
              )}
            </>
          )}
          {owner && (
            <Button
              type="button"
              className={control}
              variant="ghost"
              disabled={busy}
              onClick={() => setEdit('withdraw')}
            >
              {labels.withdraw}
            </Button>
          )}
        </footer>
      )}
    </article>
  );
}
