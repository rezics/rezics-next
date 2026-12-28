import { FIC_POST_LIMIT, type FicItem, type FicPoint } from '@rezics/operations/fic';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { identityPeers } from '@rezics/ui/short-identifier';
import { BookmarkPlus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { ficCopy } from './copy';
import { currentFicReading, ficDraft } from './model';
import { FicOriginalLinks, formatFicPoint } from './point';
import { Position, QuickProgress } from './quick-progress';
import { readCopy } from './read-copy';
import { covered } from './today';
import { control, useFic, useFicEdit, useFicVersion, useFicWindow, WindowActions } from './visit';

type Props = {
  viewer: string;
  postId: string;
  revisionId: string;
  waiting?: FicPoint | undefined;
  cover: () => void;
  children: (reading: { canon?: FicPoint | undefined; chapter?: number | undefined }) => ReactNode;
};

export function FicPostShelf(props: Props) {
  const { shelf, viewer } = useFic();
  if (shelf.kind !== 'account' || !shelf.isCurrent() || viewer !== props.viewer) return props.children({});
  return <Reference key={props.postId + props.revisionId} {...props} />;
}

function versionLabel(item: FicItem) {
  return covered(item)
    ? formatFicPoint(item.waiting!, getLocale())
    : [item.label, item.version, item.author].filter(Boolean).join(' · ');
}

function Reference({ postId, children, waiting, cover }: Props) {
  const { open, refresh, version } = useFic();
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const links = useFicWindow(postId);
  const [selected, choose] = useState(version);
  const exact = useFicVersion(selected);
  const linked = links.page?.items;
  const single = !links.cursor && !links.page?.next && linked?.length === 1;
  const item = selected
    ? exact?.item?.postIds?.includes(postId)
      ? exact.item
      : undefined
    : single
      ? linked[0]
      : undefined;
  const alternatives = linked?.filter((row) => row.id !== item?.id);
  const [mode, show] = useState<'save' | 'progress'>();
  const focusAfter = useRef<string | undefined>(undefined);
  const target = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (item && item.id === focusAfter.current && target.current) {
      focusAfter.current = undefined;
      target.current.focus();
    }
  }, [item]);
  const close = () => show(undefined);
  const reset = () => {
    close();
    refresh();
  };
  return (
    <div className="min-w-0 space-y-3">
      {waiting && <FicOriginalLinks waiting={waiting} canon={item?.canon} />}
      {selected && !exact && <p role="status">{copy.loading}</p>}
      {selected && exact && !item && (
        <div className="space-y-1">
          <p role="alert">{exact.error ?? copy.changed}</p>
          <Button type="button" variant="outline" className={control} onClick={reset}>
            {text.retry}
          </Button>
        </div>
      )}
      {item && (
        <div className="space-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2">
            <button
              ref={target}
              type="button"
              className="ui-control inline-flex min-w-0 items-center text-start font-semibold text-destination hover:underline"
              onClick={() => open(item)}
            >
              <bdi>{versionLabel(item)}</bdi>
            </button>
            {!single && <ResourceIdentifier value={item.id} label={text.label} />}
          </div>
          <Position item={item} />
        </div>
      )}
      {!!alternatives?.length || links.cursor || links.page?.next ? (
        <NativeDisclosure key={item?.id ?? 'choose'} label={copy.all} open={!item}>
          {!!alternatives?.length && (
            <VersionRows
              items={alternatives}
              select={(row) => {
                cover();
                focusAfter.current = row.id;
                choose(row.id);
                close();
              }}
            />
          )}
          <WindowActions page={links} />
        </NativeDisclosure>
      ) : links.error || (!links.page && !selected) ? (
        <WindowActions page={links} />
      ) : null}
      {children({ canon: item?.canon, chapter: item && currentFicReading(item)?.chapter })}
      {mode === 'save' ? (
        <SaveReference
          postId={postId}
          close={close}
          reset={reset}
          saved={(id) => {
            cover();
            focusAfter.current = id;
            choose(id);
            links.first();
            close();
          }}
        />
      ) : mode === 'progress' && item ? (
        <QuickProgress key={item.id} item={item} close={close} updated={reset} />
      ) : (
        links.page && (
          <div className="flex flex-wrap items-center gap-2">
            {item && (
              <Button className={control} type="button" variant="outline" onClick={() => show('progress')}>
                {copy.progress}
              </Button>
            )}
            <Button className={control} type="button" variant={item ? 'ghost' : 'outline'} onClick={() => show('save')}>
              <BookmarkPlus aria-hidden className="size-4" />
              {item ? copy.newVersion : copy.saveLinked}
            </Button>
          </div>
        )
      )}
    </div>
  );
}

function SaveReference({
  postId,
  close,
  reset,
  saved,
}: {
  postId: string;
  close: () => void;
  reset: () => void;
  saved: (id: string) => void;
}) {
  const locale = getLocale();
  const copy = readCopy[locale];
  const text = ficCopy[locale];
  const [label, setLabel] = useState('');
  const [existing, choose] = useState(false);
  const [item, select] = useState<FicItem>();
  const { busy, save, issue, failure } = useFicEdit();
  const locked = busy || failure === 'unknown';
  return (
    <form
      autoComplete="off"
      className="min-w-0 space-y-3 border-s-2 ps-3 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        if ((existing && !item) || (!existing && !label.trim())) return;
        const draft = item ? ficDraft(item) : { label: label.trim() };
        void save({ item, draft: { ...draft, postIds: [...(item?.postIds ?? []), postId] } }, saved);
      }}
    >
      <p className="max-w-prose leading-relaxed text-muted-foreground">{copy.linkNote}</p>
      {!existing && (
        <label className="grid gap-1 font-medium">
          {text.label}
          <Input
            value={label}
            autoComplete="off"
            required
            maxLength={160}
            disabled={locked}
            onChange={(event) => setLabel(event.target.value)}
          />
        </label>
      )}
      {!locked && (
        <Button
          className={control}
          type="button"
          variant="link"
          onClick={() => {
            select(undefined);
            choose(!existing);
          }}
        >
          {existing ? copy.newVersion : copy.useExisting}
        </Button>
      )}
      {existing &&
        (item ? (
          <div>
            <p className="font-semibold">
              <bdi>{versionLabel(item)}</bdi>
            </p>
            <ResourceIdentifier value={item.id} label={text.label} />
            <Position item={item} />
            {!locked && (
              <Button type="button" variant="ghost" className={control} onClick={() => select(undefined)}>
                {text.back}
              </Button>
            )}
          </div>
        ) : (
          <Match postId={postId} select={select} />
        ))}
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {failure === 'changed' ? (
          <Button type="button" className={control} onClick={reset}>
            {copy.reload}
          </Button>
        ) : (
          <Button className={control} type="submit" disabled={busy || (existing ? !item : !label.trim())}>
            {failure === 'unknown' ? text.retry : item ? copy.confirmLink : text.save}
          </Button>
        )}
        <Button type="button" variant="ghost" className={control} disabled={busy} onClick={close}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}

function Match({ postId, select }: { postId: string; select: (item: FicItem) => void }) {
  const window = useFicWindow(undefined, 8);
  const items = window.page?.items.filter(
    (row) => !row.postIds?.includes(postId) && (row.postIds?.length ?? 0) < FIC_POST_LIMIT,
  );
  return (
    <>
      {items && <VersionRows items={items} select={select} />}
      <WindowActions page={window} />
    </>
  );
}

function VersionRows({ items, select }: { items: FicItem[]; select: (item: FicItem) => void }) {
  const text = ficCopy[getLocale()];
  const peers = identityPeers(
    items,
    (row) => row.id,
    (row) => [versionLabel(row)],
  );
  return items.length ? (
    <ul className="divide-y border-y">
      {items.map((item) => (
        <li className="flex flex-wrap items-center gap-x-2" key={item.id}>
          <button
            type="button"
            className="ui-control text-start font-medium text-destination hover:underline"
            onClick={() => select(item)}
          >
            <bdi>{versionLabel(item)}</bdi>
          </button>
          <ResourceIdentifier value={item.id} label={text.label} peers={peers.get(item.id)} />
        </li>
      ))}
    </ul>
  ) : (
    <p>{text.noItems}</p>
  );
}
