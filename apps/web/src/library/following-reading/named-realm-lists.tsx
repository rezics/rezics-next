import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ListPlus, LockKeyhole } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { MixedRealmSelection } from './mixed-desk';
import { accessNamedLists } from './named-actions';
import {
  validListTitle,
  type NamedIntent,
  type NamedInventory,
  type NamedOperation,
  type NamedResult,
} from './named-lists';

const control = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere sm:min-h-9';
const slots = [1, 2, 3, 4, 5, 6, 7, 8];

type Review = { intent: NamedIntent; names: string[]; prior: string | undefined };
type Notice = 'conflict' | 'uncertain' | 'unavailable' | 'saved' | 'deleted' | 'applied';
type View = { page: NamedInventory | null; title: string; review?: Review; notice?: Notice };

export function NamedRealmLists({
  selected,
  setSelected,
  available,
  busy,
  reader,
  locale,
  credential,
}: MixedRealmSelection) {
  const prefix = useId();
  const [view, setView] = useState<View | null>(null);
  const [working, setWorking] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const alive = useRef(false);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      pending.current?.abort();
      pending.current = null;
    };
  }, []);

  const disabled = working || busy;
  const page = view?.page;
  const picked = page?.selected;
  const current = page?.items.find((item) => item.slot === picked?.slot);
  const remaining = slots.find((slot) => !page?.items.some((row) => row.slot === slot));
  const resolved = picked?.sources.flatMap((source) => (source.state === 'available' ? [source] : [])) ?? [];
  const names = selected.flatMap((id) => {
    const entry = available.find((source) => source.id === id);
    return entry ? [entry.title] : [];
  });
  const title = view?.title.trim() ?? '';
  const canSave = validListTitle(title) && names.length === selected.length && !!names.length;

  async function send(review?: Review, open?: NamedInventory['items'][number]) {
    const csrf = credential();
    if (!csrf || !alive.current || pending.current || busy) return;
    const controller = new AbortController();
    pending.current = controller;
    const live = () => alive.current && pending.current === controller && credential() === csrf;
    setWorking(true);
    if (!review) setView({ page: null, title: '' });
    const request = async (operation: NamedOperation): Promise<NamedResult> => {
      try {
        return await accessNamedLists({
          data: { reader, locale, operation },
          headers: { 'X-CSRF-Token': csrf },
          signal: controller.signal,
        });
      } catch {
        return { kind: operation.kind === 'write' ? 'uncertain' : 'unavailable' };
      }
    };
    try {
      if (review) {
        const result = await request({ kind: 'write', intent: review.intent });
        if (!live()) return;
        if (result.kind === 'uncertain') {
          setView({ page: null, title: '', review, notice: 'uncertain' });
          return;
        }
        if (result.kind !== 'confirmed') {
          setView({ page: null, title: '', notice: result.kind === 'conflict' ? 'conflict' : 'unavailable' });
          return;
        }
      }
      const result = await request(open ? { kind: 'open', slot: open.slot, version: open.version } : { kind: 'all' });
      if (!live()) return;
      const saved = review ? (review.intent.list ? 'saved' : 'deleted') : undefined;
      if (result.kind !== 'ready') {
        setView({ page: null, title: '', notice: saved ?? (result.kind === 'conflict' ? 'conflict' : 'unavailable') });
        return;
      }
      setView({ page: result.value, title: open?.title ?? '', ...(saved ? { notice: saved } : {}) });
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setWorking(false);
        if (credential() !== csrf) setView(null);
      }
    }
  }

  // Confirm the exact selection shown here, even if the surrounding checkboxes change during review.
  function review(action: 'create' | 'replace' | 'delete') {
    if (!page || disabled || !credential() || (action !== 'delete' && !canSave)) return;
    const prior = action === 'create' ? undefined : current;
    const slot = action === 'create' ? remaining : prior?.slot;
    if (slot === undefined) return;
    const list = action === 'delete' ? null : { title, realmIds: [...selected] };
    const intent = { key: crypto.randomUUID(), expectedVersion: prior?.version ?? null, slot, list };
    setView({ page, title, review: { intent, names: list ? names : [], prior: prior?.title } });
  }

  function apply() {
    if (disabled || !page || !resolved.length || !credential()) return;
    const applied = setSelected(
      resolved.map((source) => source.id),
      resolved,
    );
    setView({ page, title, notice: applied ? 'applied' : 'unavailable' });
  }

  const staged = view?.review;
  const notice = view?.notice;
  return (
    <section className="min-w-0 space-y-2 border-y py-2" aria-busy={working} aria-labelledby={prefix}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button
          type="button"
          id={prefix}
          variant="outline"
          className={control}
          disabled={disabled}
          aria-expanded={!!view}
          aria-controls={prefix + '-body'}
          onClick={() => (view ? setView(null) : void send())}
        >
          <LockKeyhole aria-hidden="true" />
          {m.following_lists_title()}
        </Button>
        {view && (!staged || notice === 'uncertain') && (
          <Button type="button" variant="ghost" className={control} disabled={disabled} onClick={() => void send()}>
            {m.managed_refresh()}
          </Button>
        )}
      </div>
      <div id={prefix + '-body'} hidden={!view} className="min-w-0 space-y-2">
        <p role="status" className="empty:hidden">
          {working ? (
            m.candidate_loading()
          ) : (
            <>
              {notice === 'saved' && m.following_lists_saved()}
              {notice === 'deleted' && m.following_lists_deleted()}
              {notice === 'applied' && m.following_lists_applied()}
              {notice === 'uncertain' && m.following_lists_uncertain()}
              {notice === 'conflict' && m.following_lists_conflict()}
              {notice === 'unavailable' && m.following_lists_unavailable()}
            </>
          )}
        </p>
        {staged ? (
          <div className="space-y-2">
            <p>
              {!staged.intent.list
                ? m.following_lists_confirm_delete({ name: staged.prior ?? '' })
                : staged.prior
                  ? m.following_lists_confirm_replace({ prior: staged.prior, name: staged.intent.list.title })
                  : m.following_lists_confirm_save({ name: staged.intent.list.title })}
            </p>
            {staged.names.length > 0 && (
              <ul className="list-inside list-disc">
                {staged.names.map((name, index) => (
                  <li key={index}>
                    <bdi>{name}</bdi>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className={control}
                disabled={disabled}
                variant={staged.intent.list ? 'default' : 'destructive'}
                onClick={() => void send(staged)}
              >
                {notice === 'uncertain'
                  ? m.library_collections_retry()
                  : staged.intent.list
                    ? m.library_copy_save()
                    : m.library_collection_delete()}
              </Button>
              {page && (
                <Button
                  type="button"
                  className={control}
                  disabled={disabled}
                  variant="outline"
                  onClick={() => setView({ page, title: view?.title ?? title })}
                >
                  {m.action_cancel()}
                </Button>
              )}
            </div>
          </div>
        ) : page && view ? (
          <>
            <p className="max-w-prose text-muted-foreground">{m.following_lists_scope()}</p>
            <div className="flex flex-wrap gap-2">
              {page.items.map((item) => (
                <Button
                  type="button"
                  disabled={disabled}
                  key={item.slot}
                  className={control}
                  aria-pressed={item.slot === current?.slot}
                  variant={item.slot === current?.slot ? 'secondary' : 'outline'}
                  onClick={() => void send(undefined, item)}
                >
                  <bdi>{item.title}</bdi>
                </Button>
              ))}
            </div>
            {picked && current && (
              <div className="flex flex-wrap items-center gap-2">
                <ul className="min-w-0 list-inside list-disc">
                  {picked.sources.map((source, index) => (
                    <li key={index}>
                      {source.state === 'available' ? <bdi>{source.title}</bdi> : m.following_lists_missing()}
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  className={control}
                  variant="secondary"
                  disabled={disabled || !resolved.length}
                  onClick={apply}
                >
                  {m.following_lists_use({ count: String(resolved.length) })}
                </Button>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 basis-48 gap-1">
                {m.following_lists_name()}
                <Input
                  dir="auto"
                  autoComplete="off"
                  value={view.title}
                  disabled={disabled}
                  aria-invalid={!!view.title && !validListTitle(title)}
                  onChange={(event) => setView({ page, title: event.target.value })}
                />
              </label>
              {remaining && (
                <Button
                  type="button"
                  className={control}
                  variant="outline"
                  disabled={disabled || !canSave}
                  onClick={() => review('create')}
                >
                  <ListPlus aria-hidden="true" />
                  {m.following_lists_new()}
                </Button>
              )}
              {current && (
                <>
                  <Button
                    type="button"
                    className={control}
                    variant="outline"
                    disabled={disabled || !canSave}
                    onClick={() => review('replace')}
                  >
                    {m.following_lists_replace({ name: current.title })}
                  </Button>
                  <Button
                    type="button"
                    className={control}
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => review('delete')}
                  >
                    {m.library_collection_delete()}
                  </Button>
                </>
              )}
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
