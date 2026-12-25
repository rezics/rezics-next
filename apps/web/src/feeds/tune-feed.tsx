import { isSidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useContext, useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { SidebarContext } from '../shell/sidebar-controls';
import { removeFeedPreferences } from './model';
import { ModelAssist } from './model-assist';
import {
  defaults,
  lessToday,
  parseDirection,
  rank,
  readRecipe,
  recipe,
  terms,
  validSignals,
  withTuning,
  type Tuning,
  type Candidate,
  type Interests,
  type Signals,
} from './tuning';

const fields = ({ more, less, keep, variety }: Signals) => ({
  more: more.join(', '),
  less: less.join(', '),
  keep: keep.join(', '),
  variety,
});

export function TuneFeed({
  rule,
  temporary,
  items,
  initialOrder,
  selected,
  interests,
  clearLearning,
  home,
  busy,
  close,
  apply,
}: {
  rule: Tuning;
  temporary: boolean;
  items: Candidate[];
  initialOrder: string[] | undefined;
  selected: Candidate | undefined;
  interests: (draft: Tuning) => Interests | undefined;
  clearLearning: (draft: Tuning) => void;
  home: { stream: 'home' | 'following'; select: (id: string) => void } | undefined;
  busy: boolean;
  close: () => void;
  apply: (once: Tuning | undefined, order: string[], nextId?: string) => void;
}) {
  const { settings, save, busy: writing } = useContext(SidebarContext);
  const { id } = rule;
  const existing = settings.feedMixes?.find((mix) => mix.id === id);
  const [original] = useState(() => JSON.stringify(settings));
  const [edit, setEdit] = useState(() => ({
    ...fields(selected ? { ...rule, less: [...new Set([...rule.less, selected.label])] } : rule),
    today: lessToday(rule).join(', '),
  }));
  const [until, setUntil] = useState(rule.pause?.until ?? 0);
  const [intent, setIntent] = useState('');
  const [pendingIntent, setPendingIntent] = useState(false);
  const [learning, setLearning] = useState(rule.learning);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [mode, setMode] = useState<'edit' | 'new' | 'remove'>('edit');
  const [error, setError] = useState('');
  const [transfer, setTransfer] = useState('');
  const signature = JSON.stringify(items);
  const [model, setModel] = useState(() => (initialOrder ? { key: signature, order: initialOrder } : undefined));
  const [mixId] = useState(() => crypto.randomUUID());
  const nameInput = useRef<HTMLInputElement>(null);
  const today = terms(edit.today);
  const duplicate = mode === 'new';
  const draft: Tuning = {
    id: duplicate ? mixId : id,
    more: terms(edit.more),
    less: terms(edit.less),
    keep: terms(edit.keep),
    ...(today.length && until > Date.now() ? { pause: { phrases: today, until } } : {}),
    variety: edit.variety,
    learning,
  };
  const valid = validSignals(draft) && validSignals({ ...draft, less: today });
  const stale = JSON.stringify(settings) !== original;
  const order = model?.key === signature ? model.order : [];
  const preview = valid ? rank(items, (x) => x, draft, interests(draft), order) : [];
  const unchanged =
    !order.length &&
    (draft.more.length || draft.less.length || draft.pause) &&
    preview.every((item, index) => item.id === items[index]?.id);
  useEffect(() => {
    if (duplicate) nameInput.current?.focus();
  }, [duplicate]);
  const name = title.trim();
  const labels = {
    more: m.feeds_tune_more(),
    less: m.feeds_tune_less(),
    today: m.feeds_tune_today(),
    keep: m.feeds_tune_keep(),
  };
  const locked = busy || writing || stale;
  const full = (settings.feeds?.length ?? 0) + (settings.feedMixes?.length ?? 0) >= 32;
  const disabled = locked || pendingIntent || !valid || ((duplicate || !!existing) && !name) || (duplicate && full);
  function change(patch: Partial<typeof edit>) {
    if (patch.today !== undefined) setUntil(new Date().setHours(24, 0, 0, 0));
    setEdit((previous) => ({ ...previous, ...patch }));
    setError('');
    setModel(undefined);
  }
  function propose(signals: Signals | undefined) {
    if (!signals) {
      setError(m.feeds_tune_unrecognized());
      return;
    }
    change(fields(signals));
    setPendingIntent(false);
  }
  async function commit() {
    if (!save || locked) return;
    let next = withTuning(settings, draft);
    if (duplicate && home) {
      next = withTuning(
        {
          ...settings,
          feedMixes: [...(settings.feedMixes ?? []), { id: mixId, title: name, stream: home.stream }],
          feedTabs: [...(settings.feedTabs ?? ['home', 'following']), mixId],
        },
        draft,
      );
    } else if (mode === 'remove' && existing) {
      next = removeFeedPreferences(
        { ...settings, feedMixes: settings.feedMixes?.filter((mix) => mix.id !== id) ?? [] },
        id,
      );
    } else if (existing && settings.feedMixes) {
      next.feedMixes = settings.feedMixes.map((mix) => (mix.id === id ? { ...mix, title: name } : mix));
    }
    if (!isSidebarSettings(next)) {
      setError(m.feeds_tune_limits());
      return;
    }
    if (!(await save(next, 'inline'))) {
      setError(m.sidebar_save_error());
      return;
    }
    if (mode === 'remove') {
      apply(undefined, []);
      home?.select(existing!.stream);
    } else apply(undefined, order, duplicate ? mixId : undefined);
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !writing) close();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto scroll-pb-32 sm:max-w-xl">
        <DialogTitle>
          {duplicate ? m.feeds_tune_new() : m.feeds_tune_open()}
          {existing && !duplicate ? ' · ' + existing.title : ''}
        </DialogTitle>
        <DialogDescription>{m.feeds_tune_scope()}</DialogDescription>
        {mode === 'remove' && existing ? (
          <>
            <p className="text-sm wrap-anywhere">{m.feeds_delete_confirm({ name: existing.title })}</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setMode('edit')}>
                {m.action_cancel()}
              </Button>
              <Button variant="destructive" disabled={locked} onClick={() => void commit()}>
                {m.library_collection_delete()}
              </Button>
            </div>
          </>
        ) : (
          <>
            <fieldset disabled={locked} className="grid min-w-0 gap-3 text-sm">
              {(duplicate || existing) && (
                <label className="grid gap-1">
                  {m.library_label_name()}
                  <Input
                    ref={nameInput}
                    value={title}
                    maxLength={80}
                    onChange={(event) => setTitle(event.target.value)}
                  />
                </label>
              )}
              {selected && (
                <p className="text-sm wrap-anywhere">
                  {m.feeds_tune_less_like()} · <bdi>{selected.title}</bdi>
                </p>
              )}
              <div className="grid gap-2">
                <label className="grid gap-1 font-medium">
                  {m.feeds_tune_intent()}
                  <Textarea
                    spellCheck={false}
                    value={intent}
                    maxLength={1000}
                    rows={2}
                    placeholder={m.feeds_tune_example()}
                    onChange={(event) => {
                      setIntent(event.target.value);
                      setPendingIntent(!!event.target.value.trim());
                      setError('');
                      setModel(undefined);
                    }}
                  />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => propose(parseDirection(intent))}
                    disabled={!intent.trim()}
                  >
                    {m.feeds_tune_parse()}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      const example = m.feeds_tune_example();
                      setIntent(example);
                      propose(parseDirection(example));
                    }}
                  >
                    {m.feeds_tune_demo()}
                  </Button>
                </div>
                {pendingIntent && <p className="text-xs text-muted-foreground">{m.feeds_tune_pending()}</p>}
                <ModelAssist
                  draftKey={JSON.stringify([edit, locked])}
                  intent={intent}
                  items={items}
                  onApply={(suggestion) => {
                    propose(suggestion);
                    setModel({ key: signature, order: suggestion.order });
                  }}
                />
              </div>
              <div className="grid gap-2">
                {(['more', 'less', 'today', 'keep'] as const).map((key) => (
                  <label
                    key={key}
                    className="grid grid-cols-[min(38%,9rem)_minmax(0,1fr)] items-center gap-2 wrap-anywhere"
                  >
                    <span>{labels[key]}</span>
                    <Input
                      value={edit[key]}
                      maxLength={800}
                      onChange={(event) => change({ [key]: event.target.value })}
                    />
                  </label>
                ))}
                <p className="text-xs text-muted-foreground">{m.feeds_tune_phrases()}</p>
                <label className="flex min-h-9 items-center gap-2">
                  <Checkbox checked={edit.variety} onCheckedChange={(checked) => change({ variety: !!checked })} />
                  {m.feeds_tune_variety()}
                </label>
              </div>
              <details>
                <summary className="cursor-pointer py-1.5">{m.feeds_tune_options()}</summary>
                <div className="grid gap-2 py-2">
                  <label className="grid gap-1">
                    {m.feeds_tune_learning()}
                    <NativeSelect
                      className="w-full"
                      value={learning}
                      onChange={(event) => setLearning(event.target.value as Tuning['learning'])}
                    >
                      <NativeSelectOption value="off">{m.feeds_tune_off()}</NativeSelectOption>
                      <NativeSelectOption value="private">{m.feeds_tune_private()}</NativeSelectOption>
                      <NativeSelectOption value="shared">{m.feeds_tune_shared()}</NativeSelectOption>
                    </NativeSelect>
                  </label>
                  {!!interests(draft)?.size && learning !== 'off' && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="justify-self-start"
                      onClick={() => clearLearning(draft)}
                    >
                      {learning === 'shared' ? m.feeds_tune_clear_shared() : m.feeds_tune_clear()}
                    </Button>
                  )}
                  <label className="grid gap-1">
                    {m.feeds_tune_share()}
                    <Textarea
                      rows={2}
                      readOnly
                      value={valid ? recipe(draft) : ''}
                      onFocus={(event) => event.target.select()}
                    />
                  </label>
                  <label className="grid gap-1">
                    {m.feeds_tune_import()}
                    <Textarea
                      rows={2}
                      maxLength={8192}
                      value={transfer}
                      onChange={(event) => setTransfer(event.target.value)}
                    />
                  </label>
                  <Button
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    disabled={!transfer.trim()}
                    onClick={() => {
                      const imported = readRecipe(transfer);
                      if (imported) setIntent('');
                      propose(imported);
                    }}
                  >
                    {m.editor_apply()}
                  </Button>
                </div>
              </details>
              {preview.length > 0 && (
                <div aria-live="polite" className="grid gap-1 border-t pt-3">
                  <strong>{m.editor_preferences_preview()}</strong>
                  <ol className="list-inside list-decimal">
                    {preview.slice(0, 4).map((item) => (
                      <li className="truncate py-0.5" key={item.id}>
                        <bdi>{item.title}</bdi>
                      </li>
                    ))}
                  </ol>
                  {order.length > 0 && <p className="text-xs text-muted-foreground">{m.feeds_tune_order()}</p>}
                  {unchanged && <p className="text-xs text-muted-foreground">{m.feeds_tune_unchanged()}</p>}
                </div>
              )}
            </fieldset>
            <div className="flex flex-wrap items-center gap-1">
              {!duplicate && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={locked}
                  onClick={() => {
                    change({ ...fields(defaults(id)), today: '' });
                    setLearning('off');
                    setIntent('');
                    setPendingIntent(false);
                  }}
                >
                  {m.editor_preferences_reset()}
                </Button>
              )}
              {existing && !duplicate && (
                <Button size="sm" variant="ghost" disabled={locked} onClick={() => setMode('remove')}>
                  {m.library_collection_delete()}
                </Button>
              )}
              {temporary && !duplicate && (
                <Button size="sm" variant="ghost" disabled={locked} onClick={() => apply(undefined, [])}>
                  {m.feeds_tune_undo()}
                </Button>
              )}
              {home && save && !duplicate && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="ms-auto"
                  disabled={locked}
                  onClick={() => {
                    setMode('new');
                    setTitle('');
                  }}
                >
                  {m.feeds_tune_new()}
                </Button>
              )}
            </div>
            <div className="sticky -bottom-6 flex flex-wrap justify-end gap-2 border-t bg-background pt-3 pb-4">
              {duplicate ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setMode('edit');
                    setTitle(existing?.title ?? '');
                  }}
                >
                  {m.action_cancel()}
                </Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={locked || pendingIntent || !valid}
                  onClick={() => apply(draft, order)}
                >
                  {m.feeds_tune_once()}
                </Button>
              )}
              {save && (
                <Button disabled={disabled} onClick={() => void commit()}>
                  {duplicate ? m.feeds_new() : m.library_copy_save()}
                </Button>
              )}
            </div>
          </>
        )}
        {(stale || error || !valid || (full && duplicate)) && (
          <p className="text-sm text-destructive" role="alert">
            {stale
              ? m.sidebar_save_error()
              : !valid
                ? m.feeds_tune_limits()
                : full && duplicate
                  ? m.feeds_limit()
                  : error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
