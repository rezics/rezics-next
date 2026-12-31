import { TriangleAlert } from 'lucide-react';
import { isSidebarSettings } from '@rezics/client';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { HostedReviewGroup, usePaymentPending } from '../ai/hosted-review';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { SidebarContext } from '../shell/sidebar-controls';
import { feedLimitReached, removeFeedPreferences } from './model';
import { AdvancedRules, readFields, ruleFields } from './advanced-rules';
import { homeTabNames } from './home-tab-names';
import { HomeReservations } from './home-reservations';
import { ItemFeedback, type Feedback } from './item-feedback';
import { ModelAssist } from './model-assist';
import type { NewMix } from './navigation';
import {
  defaults,
  reservationPreview,
  type HomeTopics,
  lessToday,
  normalize,
  parseDirection,
  rankPage,
  readFormula,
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

const fields = (rule: Signals) => ({
  ...ruleFields(rule),
  more: rule.more.join(', '),
  less: rule.less.join(', '),
  keep: rule.keep.join(', '),
  variety: rule.variety,
});

function Direction({ review, children }: { review: boolean; children: ReactNode }) {
  return review ? <NativeDisclosure label={m.feeds_tune_open()}>{children}</NativeDisclosure> : children;
}

type TuneProps = {
  review: boolean;
  rule: Tuning;
  trial: 'active' | 'saved' | undefined;
  items: Candidate[];
  previous: number[] | undefined;
  initialOrder: string[] | undefined;
  manual: boolean;
  elsewhere: HomeTopics[];
  reservation: string | undefined;
  editReservation: (owner: string, phrase: string) => void;
  selected: Candidate | undefined;
  missingItem: boolean;
  interests: (draft: Tuning) => Interests | undefined;
  hasLearning: (draft: Tuning) => boolean;
  clearLearning: (draft: Tuning) => void;
  home: { stream: 'home' | 'following'; select: (id: string, created?: NewMix) => void } | undefined;
  busy: boolean;
  close: () => void;
  apply: (once: Tuning | undefined, order: string[], nextId?: string, committed?: Tuning) => void;
};

export function TuneFeed(props: TuneProps) {
  const { busy: writing } = useContext(SidebarContext);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !writing) props.close();
      }}
    >
      <DialogContent className="group/tune max-h-[90dvh] overflow-y-auto scroll-pb-32 max-sm:has-[[data-model-assist][open]]:scroll-pb-4 sm:max-w-xl [&>[role=status]]:pe-11">
        <HostedReviewGroup>
          <TuneDraft {...props} />
        </HostedReviewGroup>
      </DialogContent>
    </Dialog>
  );
}

function TuneDraft({
  review,
  rule,
  trial,
  items,
  previous,
  initialOrder,
  manual,
  elsewhere,
  reservation,
  editReservation,
  selected,
  missingItem,
  interests,
  hasLearning,
  clearLearning,
  home,
  busy,
  close,
  apply,
}: TuneProps) {
  const payment = usePaymentPending();
  const [retained, retain] = useState(false);
  // A refresh can remove the item that opened this dialog. Keep only its payment, even if the item returns.
  useLayoutEffect(() => {
    if (!missingItem || retained) return;
    if (payment) retain(true);
    else close();
  }, [missingItem, retained, payment, close]);
  const recovery = missingItem || retained;
  const { settings, save, busy: writing } = useContext(SidebarContext);
  const { id } = rule;
  const existing = settings.feedMixes?.find((mix) => mix.id === id);
  const target = homeTabNames(settings, getLocale()).find((tab) => tab.id === id);
  const [original] = useState(() => JSON.stringify(settings));
  const [originalEdit] = useState(() => ({
    ...fields(rule),
    homeOnly: rule.homeOnly?.join(', ') ?? '',
    today: lessToday(rule).join(', '),
  }));
  const [edit, setEdit] = useState(originalEdit);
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
  const previewRef = useRef<HTMLDivElement>(null);
  const today = terms(edit.today);
  const duplicate = mode === 'new';
  const recommendations = home?.stream === 'home';
  const originalOnly = useRef(edit.homeOnly);
  const onlyInput = useRef<HTMLInputElement>(null);
  const focusPhrase = useRef(reservation);
  const occupied = duplicate && rule.homeOnly?.length ? [...elsewhere, { id, phrases: rule.homeOnly }] : elsewhere;
  const reserved = occupied.flatMap(({ phrases }) => phrases);
  const homeOnly = recommendations ? terms(edit.homeOnly) : [];
  // Keep explicit default weights and other untouched fields through both Try and Save.
  const onlyReservation =
    recommendations &&
    !duplicate &&
    learning === rule.learning &&
    until === (rule.pause?.until ?? 0) &&
    (Object.keys(originalEdit) as (keyof typeof edit)[]).every(
      (key) => key === 'homeOnly' || edit[key] === originalEdit[key],
    );
  const draft: Tuning = onlyReservation
    ? { ...rule }
    : {
        id: duplicate ? mixId : id,
        ...readFields(edit),
        more: terms(edit.more),
        less: terms(edit.less),
        keep: terms(edit.keep),
        ...(today.length && until > Date.now() ? { pause: { phrases: today, until } } : {}),
        variety: edit.variety,
        learning,
      };
  if (homeOnly.length) draft.homeOnly = homeOnly;
  else delete draft.homeOnly;
  const occupiedKeys = new Set([...reserved, ...(draft.exclude ?? [])].map(normalize));
  const conflict =
    homeOnly.some((word) => occupiedKeys.has(normalize(word))) ||
    new Set(homeOnly.map(normalize)).size !== homeOnly.length;
  const valid =
    !conflict &&
    !!readFormula(edit.score) &&
    validSignals(draft) &&
    validSignals({ ...draft, less: today, more: homeOnly });
  const stale = JSON.stringify(settings) !== original;
  const order = model?.key === signature ? model.order : [];
  const page = valid
    ? rankPage(items, (x) => x, draft, interests(draft), order, {
        previous: !duplicate && JSON.stringify(draft.caps) === JSON.stringify(rule.caps) ? previous : undefined,
        reserved,
      })
    : undefined;
  const preview = page?.items ?? [];
  const overlaps = page && recommendations && !stale ? reservationPreview(items, draft, occupied, settings, id) : [];
  const current =
    selected && !manual
      ? rankPage(items, (x) => x, rule, interests(rule), initialOrder, { previous }).matches.get(selected.id)
      : undefined;
  const unchanged =
    !order.length &&
    preview.length === items.length &&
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
    exclude: m.feeds_tune_exclude(),
    homeOnly: m.feeds_tune_only(),
  };
  const unavailable = busy || writing || stale;
  const locked = unavailable || payment || recovery;
  useEffect(() => {
    const input = onlyInput.current;
    const word = focusPhrase.current;
    if (locked || !word || !input) return;
    focusPhrase.current = undefined;
    input.focus();
    const phrases = rule.homeOnly ?? [];
    const index = phrases.indexOf(word);
    if (index >= 0) {
      const offset = phrases.slice(0, index).reduce((length, phrase) => length + phrase.length + 2, 0);
      input.setSelectionRange(offset, offset + word.length);
    }
    input.scrollIntoView({ block: 'center' });
  }, [locked, rule]);
  const full = feedLimitReached(settings);
  const disabled = locked || pendingIntent || !valid || ((duplicate || !!existing) && !name) || (duplicate && full);
  function change(patch: Partial<typeof edit>) {
    if (payment) return;
    if (patch.today !== undefined) setUntil(new Date().setHours(24, 0, 0, 0));
    setEdit((previous) => ({ ...previous, ...patch }));
    setError('');
    setModel(undefined);
  }
  function phraseField(key: 'more' | 'less' | 'today' | 'keep' | 'exclude') {
    return (
      <label key={key} className="grid grid-cols-[min(38%,9rem)_minmax(0,1fr)] items-center gap-2 wrap-anywhere">
        <span>{labels[key]}</span>
        <Input
          value={edit[key]}
          disabled={payment}
          maxLength={800}
          onChange={(event) => change({ [key]: event.target.value })}
        />
      </label>
    );
  }
  function feedback(key: Feedback, word: string) {
    const patch: Partial<typeof edit> = {};
    for (const field of ['more', 'less', 'today', 'exclude', 'homeOnly'] as const) {
      if (field === 'homeOnly' && key !== 'exclude' && key !== field) continue;
      const existing = terms(edit[field]);
      const remaining = existing.filter((phrase) => normalize(phrase) !== normalize(word));
      if (field === key) patch[field] = [...remaining, word].join(', ');
      else if (existing.length !== remaining.length) patch[field] = remaining.join(', ');
    }
    change(patch);
  }
  function propose(signals: Signals | undefined, replace = false) {
    if (!signals) {
      setError(m.feeds_tune_unrecognized());
      return;
    }
    // A short direction or a model suggestion only changes the requested fields.
    // A pasted recipe is an explicit replacement. It still cannot change learning or a pause.
    const offered = fields(signals);
    change(
      replace
        ? offered
        : {
            ...(signals.more.length && { more: offered.more }),
            ...(signals.less.length && { less: offered.less }),
            ...(signals.keep.length && { keep: offered.keep }),
            ...(signals.variety && { variety: true }),
            ...(signals.exclude?.length && { exclude: offered.exclude }),
            ...(signals.allOf?.length && { allOf: offered.allOf }),
            ...(signals.anyOf?.length && { anyOf: offered.anyOf }),
            ...(signals.caps?.length && { caps: offered.caps }),
          },
    );
    setPendingIntent(false);
    requestAnimationFrame(() => {
      const result = previewRef.current;
      result?.focus({ preventScroll: true });
      result?.scrollIntoView({ block: 'nearest' });
    });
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
    } else if (existing && title !== existing.title && settings.feedMixes) {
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
    } else apply(undefined, order, duplicate ? mixId : undefined, draft);
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle className="leading-snug wrap-anywhere">
          {duplicate ? m.feeds_tune_new() : review ? m.feeds_tune_review() : m.feeds_tune_open()}
          {target && !duplicate && (
            <>
              {' · '}
              <bdi>{target.title}</bdi>
            </>
          )}
          {trial === 'active' && !duplicate ? ' · ' + m.feeds_tune_temporary() : ''}
        </DialogTitle>
        <DialogDescription>
          {recovery ? m.feeds_changed() : m.feeds_tune_scope()}{' '}
          {!recovery && home?.stream === 'home' && m.feeds_tune_home_scope()}
        </DialogDescription>
      </DialogHeader>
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
          <fieldset
            disabled={unavailable && !payment && !recovery}
            className="grid min-w-0 gap-3 text-sm"
            onToggle={(event) => {
              const section = event.target;
              // Folding either parent of the review should leave a visible way back.
              if (
                payment &&
                section instanceof HTMLDetailsElement &&
                !section.open &&
                (section.matches('[data-model-assist]') || section.querySelector('[data-model-assist]'))
              )
                section.closest('[role=dialog]')?.scrollTo({ top: 0 });
            }}
          >
            {!recovery && (duplicate || existing) && (
              <label className="grid gap-1">
                {m.library_label_name()}
                <Input
                  ref={nameInput}
                  disabled={payment}
                  value={title}
                  maxLength={80}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>
            )}
            {!recovery && selected && (
              <fieldset disabled={payment} className="min-w-0">
                <ItemFeedback
                  selected={selected}
                  match={current}
                  onChoose={feedback}
                  model={initialOrder?.includes(selected.id) ?? false}
                  manual={manual}
                  home={recommendations}
                  edit={edit}
                />
              </fieldset>
            )}
            <Direction review={review}>
              <div className="grid gap-2">
                <label hidden={recovery} className="grid gap-1 font-medium">
                  {m.feeds_tune_intent()}
                  <Textarea
                    spellCheck={false}
                    value={intent}
                    readOnly={payment}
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
                <div hidden={recovery} className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => propose(parseDirection(intent))}
                    disabled={payment || !intent.trim()}
                  >
                    {m.feeds_tune_parse()}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={payment}
                    onClick={() => {
                      const example = m.feeds_tune_example();
                      setIntent(example);
                      propose(parseDirection(example));
                    }}
                  >
                    {m.feeds_tune_demo()}
                  </Button>
                </div>
                {!recovery && pendingIntent && (
                  <p className="text-xs text-muted-foreground">{m.feeds_tune_pending()}</p>
                )}
                <ModelAssist
                  recoveryOnly={recovery}
                  draftKey={JSON.stringify([draft.id, mode, title, edit, learning, unavailable]) + signature}
                  intent={intent}
                  items={items}
                  onApply={(suggestion) => {
                    propose(suggestion);
                    setModel({ key: signature, order: suggestion.order });
                  }}
                />
              </div>
              <div hidden={recovery} className="grid gap-2">
                {(['more', 'less', 'today', 'keep'] as const).map(phraseField)}
              </div>
            </Direction>
            <fieldset hidden={recovery} disabled={payment || recovery} className="grid min-w-0 gap-3">
              <div className="grid gap-2">
                {phraseField('exclude')}
                <p className="text-xs text-muted-foreground">{m.feeds_tune_phrases()}</p>
                {recommendations && (
                  <>
                    <label className="grid grid-cols-[min(38%,9rem)_minmax(0,1fr)] items-center gap-2 wrap-anywhere">
                      <span>{labels.homeOnly}</span>
                      <Input
                        ref={onlyInput}
                        value={edit.homeOnly}
                        maxLength={800}
                        aria-invalid={conflict}
                        onChange={(event) => change({ homeOnly: event.target.value })}
                      />
                    </label>
                    {trial === 'saved' && !duplicate && <p role="status">{m.feeds_tune_only_edit_saved()}</p>}
                    <p className="text-xs text-muted-foreground">{m.feeds_tune_only_help()}</p>
                    <HomeReservations
                      review={review}
                      current={draft.id}
                      title={name}
                      elsewhere={occupied}
                      overlaps={overlaps}
                      dirty={
                        duplicate ||
                        edit !== originalEdit ||
                        title !== (existing?.title ?? '') ||
                        learning !== rule.learning ||
                        !!intent ||
                        !!transfer
                      }
                      locked={locked}
                      release={(phrase) => {
                        change({ homeOnly: homeOnly.filter((word) => word !== phrase).join(', ') });
                        onlyInput.current?.focus();
                      }}
                      edit={editReservation}
                    />
                  </>
                )}
                <label className="flex min-h-9 items-center gap-2">
                  <Checkbox
                    disabled={payment}
                    checked={edit.variety}
                    onCheckedChange={(checked) => change({ variety: !!checked })}
                  />
                  {m.feeds_tune_variety()}
                </label>
              </div>
              <AdvancedRules edit={edit} change={change} />
              <NativeDisclosure label={m.feeds_tune_options()}>
                <div className="grid gap-2 py-2">
                  <ChoiceField<Tuning['learning']>
                    disabled={payment}
                    label={m.feeds_tune_learning()}
                    value={learning}
                    onValueChange={setLearning}
                    items={[
                      { value: 'off', label: m.feeds_tune_off() },
                      { value: 'private', label: m.feeds_tune_private() },
                      { value: 'shared', label: m.feeds_tune_shared() },
                    ]}
                  />
                  {learning !== 'off' && hasLearning(draft) && (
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
                      maxLength={16_384}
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
                      propose(imported, true);
                    }}
                  >
                    {m.editor_apply()}
                  </Button>
                </div>
              </NativeDisclosure>
            </fieldset>
            {!recovery && items.length > 0 && page && (
              <div
                ref={previewRef}
                tabIndex={-1}
                role="region"
                aria-label={m.editor_preferences_preview()}
                aria-live="polite"
                className="grid scroll-mb-16 gap-1 border-t pt-3 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <strong>{m.editor_preferences_preview()}</strong>
                  <span className="text-xs text-muted-foreground">
                    {m.feeds_tune_count({ visible: preview.length, total: items.length })}
                  </span>
                </div>
                {!preview.length && <p className="text-sm">{m.feeds_tune_filtered()}</p>}
                <ol className="list-inside list-decimal">
                  {preview.slice(0, 4).map((item) => (
                    <li className="truncate py-0.5" key={item.id}>
                      <bdi>{item.title}</bdi>
                      {draft.weights && !order.length && (
                        <span dir="ltr" className="ms-2 text-xs text-muted-foreground tabular-nums">
                          {page.matches.get(item.id)?.score.toFixed(2)}
                        </span>
                      )}
                    </li>
                  ))}
                </ol>
                {order.length > 0 && <p className="text-xs text-muted-foreground">{m.feeds_tune_order()}</p>}
                {unchanged && <p className="text-xs text-muted-foreground">{m.feeds_tune_unchanged()}</p>}
              </div>
            )}
          </fieldset>
          <div hidden={recovery} className="flex flex-wrap items-center gap-1">
            {!duplicate && (
              <Button
                size="sm"
                variant="ghost"
                disabled={locked}
                onClick={() => {
                  change({ ...fields(defaults(id)), today: '', homeOnly: '' });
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
            {trial === 'active' && !duplicate && (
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
                  originalOnly.current = edit.homeOnly;
                  const retained = terms(edit.homeOnly).filter(
                    (word) => !rule.homeOnly?.some((s) => normalize(s) === normalize(word)),
                  );
                  setEdit({ ...edit, homeOnly: retained.join(', ') });
                  setMode('new');
                  setTitle('');
                }}
              >
                {m.feeds_tune_new()}
              </Button>
            )}
          </div>
          <div
            hidden={recovery}
            className="sticky -bottom-6 flex flex-wrap justify-end gap-2 border-t bg-background pt-3 pb-4 max-sm:group-has-[[data-model-assist][open]]/tune:static"
          >
            {overlaps.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="link"
                className="h-auto min-h-9 w-full justify-start px-0 text-start whitespace-normal wrap-anywhere"
                disabled={payment}
                onClick={() => {
                  onlyInput.current?.focus();
                  onlyInput.current?.scrollIntoView({ block: 'center' });
                }}
              >
                <TriangleAlert aria-hidden />
                {m.feeds_tune_only_hidden()}
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={writing || (duplicate && payment)}
              onClick={() => {
                if (!duplicate) return close();
                setEdit({ ...edit, homeOnly: originalOnly.current });
                setMode('edit');
                setTitle(existing?.title ?? '');
              }}
            >
              {m.action_cancel()}
            </Button>
            {!duplicate && (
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
      {!recovery && (stale || error || !valid || (full && duplicate)) && (
        <p className="text-sm text-destructive" role="alert">
          {stale
            ? m.sidebar_save_error()
            : conflict
              ? m.feeds_tune_only_conflict()
              : !valid
                ? m.feeds_tune_limits()
                : full && duplicate
                  ? m.feeds_limit()
                  : error}
        </p>
      )}
    </>
  );
}
