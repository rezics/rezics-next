import { CreatorCommerceNavigation } from './creator-commerce-navigation';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@rezics/ui/shadcn/select';
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { useRouter } from '@tanstack/react-router';
import { QueryClientContext } from '@tanstack/react-query';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Field, FieldDescription, FieldLabel } from '@rezics/ui/shadcn/field';
import { editionRevisionDate, editionSubjectName } from '../content-editions/edition-identity';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import {
  CreatorOfferDraftNavigation,
  CreatorOfferDraftState,
  useCreatorOfferDraftNavigation,
} from './creator-offer-draft-navigation';
import type { CreatorEditionReview } from './capabilities';
import { creatorPreviewGuard, useCreatorCurrentOrigin, useCreatorIntent } from './creator-current-origin';
import { validateCreatorPrice, type CreatorPriceIssue } from './creator-price';
import { formatMinorAmount } from './money';
import type { ConfiguredSaleCurrencyRule } from './money-schema';
import {
  manageCreatorOffer,
  type CreatorEditorPageData,
  type CreatorFailure,
  type CreatorOfferGuard,
  type CreatorOfferMutation,
  type CreatorOfferResult,
} from './creator-offers';
import {
  CreatorOfferWorkspace,
  CreatorOfferWorkspaceDisclosure,
  CreatorOfferWorkspacePanel,
} from './creator-offer-workspace';

export function creatorNotice(
  kind: CreatorFailure['kind'] | 'price-unavailable' | 'retry' | 'saved' | 'conflict',
): string {
  switch (kind) {
    case 'conflict':
      return m.container_lifecycle_conflict();
    case 'denied':
      return m.creator_denied();
    case 'closed':
      return m.creator_closed();
    case 'unavailable':
      return m.creator_unavailable();
    case 'price-unavailable':
      return m.creator_price_unavailable();
    case 'rejected':
      return m.creator_rejected();
    case 'retry':
      return m.creator_uncertain();
    case 'saved':
      return m.creator_saved();
  }
}

export function parsedPrice(text: string, rule?: ConfiguredSaleCurrencyRule): number | null {
  const result = rule ? validateCreatorPrice(text, rule) : null;
  return result?.kind === 'valid' ? result.amountMinor : null;
}

function priceIssueText(issue: CreatorPriceIssue, locale: string, rule?: ConfiguredSaleCurrencyRule): string {
  const format = (minor: number) =>
    rule ? (formatMinorAmount(locale, rule.currency, minor, rule.unit, 'summary') ?? String(minor)) : String(minor);
  switch (issue) {
    case 'malformed-decimal':
      return m.creator_price_malformed_decimal();
    case 'unsupported-currency':
      return m.creator_price_unsupported_currency();
    case 'policy-unavailable':
      return m.creator_price_unavailable();
    case 'minimum':
      return m.creator_price_minimum({ min: format(rule?.minAmountMinor ?? 0) });
    case 'maximum':
      return m.creator_price_maximum({ max: format(rule?.maxAmountMinor ?? 0) });
    case 'increment':
      return m.creator_price_increment({ increment: format(rule?.chargeMultiple ?? 1) });
    case 'unsafe-integer':
      return m.creator_price_unsafe_integer();
  }
}

const CreatorOfferOriginContext = createContext<CreatorEditionReview | null>(null);

/** Static capability binding. Neither receipts nor session authority are copied into checkout. */
export function CreatorOfferOriginScope({
  token,
  editionId,
  review,
  children,
}: {
  token?: string | undefined;
  editionId?: string | undefined;
  review?: CreatorEditionReview | undefined;
  children: ReactNode;
}) {
  const content = (
    <CreatorOfferOriginContext.Provider value={token && review ? review : null}>
      {children}
    </CreatorOfferOriginContext.Provider>
  );
  return token && review ? (
    <review.Origin token={token} editionId={editionId}>
      {content}
    </review.Origin>
  ) : (
    content
  );
}

function CreatorOfferOriginPanelSlot() {
  const origin = useContext(CreatorOfferOriginContext);
  const router = useRouter({ warn: false });
  const requestNavigation = useCreatorOfferDraftNavigation();
  if (!origin) return null;
  const navigate = (href: string) => {
    if (requestNavigation) void requestNavigation(href);
    else if (router) void router.navigate({ href });
  };
  return <origin.Panel navigate={navigate} />;
}

export function CreatorOfferOriginAddressPanel() {
  return <CreatorOfferOriginPanelSlot />;
}

/** Native text input keeps the adopted dot convention in every locale; only the preview is localized. */
export function CreatorPriceField({
  rule,
  text,
  onChange,
  locale,
  disabled = false,
  policyUnavailable = false,
}: {
  rule?: ConfiguredSaleCurrencyRule | undefined;
  text: string;
  onChange(text: string): void;
  locale: string;
  disabled?: boolean;
  policyUnavailable?: boolean;
}) {
  const id = useId();
  const validation = rule ? validateCreatorPrice(text, rule) : null;
  const raw = validation?.kind === 'valid' ? validation.amountMinor : null;
  const preview = rule && raw !== null ? formatMinorAmount(locale, rule.currency, raw, rule.unit, 'summary') : null;
  const issue = policyUnavailable
    ? 'policy-unavailable'
    : text
      ? validation?.kind === 'invalid'
        ? validation.issue
        : rule
          ? null
          : 'unsupported-currency'
      : null;
  return (
    <Field className="min-w-0">
      <FieldLabel htmlFor={id}>{m.creator_amount()}</FieldLabel>
      <Input
        id={id}
        name="price"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        maxLength={32}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        disabled={disabled || policyUnavailable || !rule}
        required
        aria-invalid={!!issue}
        aria-describedby={`${id}-help ${id}-preview`}
        className="min-h-11 tabular-nums"
      />
      <div id={`${id}-help`} className="space-y-1 text-sm leading-relaxed text-muted-foreground">
        <p>{m.creator_price_convention()}</p>
        {rule && (
          <>
            <p>
              {m.creator_price_range({
                min: formatMinorAmount(locale, rule.currency, rule.minAmountMinor, rule.unit, 'summary') ?? '',
                max: formatMinorAmount(locale, rule.currency, rule.maxAmountMinor, rule.unit, 'summary') ?? '',
              })}
            </p>
            <p>
              {m.creator_price_meaning({
                currency: rule.currency.toUpperCase(),
                exponent: String(rule.unit.exponent),
                tax: m.commerce_before_tax(),
              })}
            </p>
          </>
        )}
      </div>
      <p
        id={`${id}-preview`}
        className={`rounded-lg bg-muted px-3 py-2.5 text-sm font-medium tabular-nums [overflow-wrap:anywhere] ${issue ? 'text-destructive' : 'text-foreground'}`}
        aria-live="polite"
      >
        {issue
          ? priceIssueText(issue, locale, rule)
          : preview && rule
            ? `${preview} · ${rule.currency.toUpperCase()} · ${m.commerce_before_tax()}`
            : text
              ? m.creator_invalid_price()
              : m.creator_price_preview()}
      </p>
    </Field>
  );
}

export type CreatorPriceIntent = { currency: string; text: string };
export function CreatorPriceFields({
  rules,
  intent,
  onChange,
  locale,
  disabled = false,
}: {
  rules: readonly ConfiguredSaleCurrencyRule[];
  intent: CreatorPriceIntent;
  onChange(intent: CreatorPriceIntent): void;
  locale: string;
  disabled?: boolean;
}) {
  const id = useId();
  const rule = rules.find((row) => row.currency === intent.currency);
  return (
    <>
      <Field className="min-w-0">
        <FieldLabel htmlFor={id}>{m.creator_currency()}</FieldLabel>
        <Select
          items={[
            { value: '', label: m.creator_select_currency() },
            ...rules.map((row) => ({ value: row.currency, label: row.currency.toUpperCase() })),
          ]}
          name="currency"
          required
          value={intent.currency}
          disabled={disabled}
          onValueChange={(value) => onChange({ currency: value!, text: '' })}
        >
          <SelectTrigger id={id} aria-describedby={`${id}-help`} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="">{m.creator_select_currency()}</SelectItem>
              {rules.map((row) => (
                <SelectItem key={row.currency} value={row.currency}>
                  {row.currency.toUpperCase()}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <FieldDescription id={`${id}-help`}>{m.creator_currency_change()}</FieldDescription>
      </Field>
      <CreatorPriceField
        rule={rule}
        text={intent.text}
        onChange={(text) => onChange({ ...intent, text })}
        locale={locale}
        disabled={disabled}
      />
    </>
  );
}

export function CreatorOfferEditor({
  data,
  locale,
  guard,
  onReview,
}: {
  data: CreatorEditorPageData;
  locale: string;
  guard?: CreatorOfferGuard;
  onReview?: (() => Promise<CreatorEditorPageData['editor'] | null>) | undefined;
}) {
  return (
    <CreatorOfferDraftNavigation>
      <CreatorOfferWorkspace>
        <CreatorOfferOriginPanelSlot />
        {guard ? (
          <CreatorOfferForm data={data} locale={locale} createKey={data.createKey} guard={guard} onReview={onReview} />
        ) : (
          <StandaloneCreatorOfferEditor data={data} locale={locale} />
        )}
      </CreatorOfferWorkspace>
    </CreatorOfferDraftNavigation>
  );
}

function StandaloneCreatorOfferEditor({ data, locale }: { data: CreatorEditorPageData; locale: string }) {
  const client = useContext(QueryClientContext);
  return client ? (
    <ObservedCreatorOfferEditor data={data} locale={locale} />
  ) : (
    <CreatorOfferForm data={data} locale={locale} createKey={data.createKey} guard={creatorPreviewGuard} />
  );
}

function ObservedCreatorOfferEditor({ data, locale }: { data: CreatorEditorPageData; locale: string }) {
  const edition = data.editor.kind === 'ready' ? data.editor.edition : undefined;
  const current = useCreatorCurrentOrigin(
    'offer.list',
    JSON.stringify([locale, edition?.editionId ?? data.editor.kind]),
    edition?.creatorAccountId,
  );
  return (
    <CreatorOfferForm
      key={current.origin.id}
      data={data}
      locale={locale}
      createKey={current.seed ? data.createKey : current.origin.id}
      guard={current.origin}
    />
  );
}

type CreateIntent = {
  editor: CreatorEditorPageData['editor'];
  rules: readonly ConfiguredSaleCurrencyRule[];
  intent: CreatorPriceIntent;
  title: string;
  taxCode: string;
  pending: CreatorOfferMutation | null;
  key: string;
  result: CreatorOfferResult | null;
};

function CreatorOfferForm({
  data,
  locale,
  createKey,
  guard,
  onReview,
}: {
  data: CreatorEditorPageData;
  locale: string;
  createKey: string;
  guard: CreatorOfferGuard;
  onReview?: (() => Promise<CreatorEditorPageData['editor'] | null>) | undefined;
}) {
  const memory = useCreatorIntent<CreateIntent>(guard, 'create');
  const sender = useCreatorIntent<(data: CreatorOfferMutation) => Promise<CreatorOfferResult>>(guard, 'create-sender');
  const [resume] = useState(memory.value);
  const [intent, setIntent] = useState<CreatorPriceIntent>(resume?.intent ?? { currency: '', text: '' });
  const { currency, text } = intent;
  const [title, setTitle] = useState(resume?.title ?? '');
  const [taxCode, setTaxCode] = useState(resume?.taxCode ?? '');
  const [result, setResult] = useState<CreatorOfferResult | null>(resume?.result ?? null);
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const reading = useRef(false);
  const pending = useRef<CreatorOfferMutation | null>(resume?.pending ?? null);
  const submittedRules = useRef<readonly ConfiguredSaleCurrencyRule[] | null>(resume?.rules ?? null);
  const locked = useRef(!!resume?.result && resume.result.kind !== 'retry');
  const key = useRef(resume?.key ?? createKey);
  const lifetime = useRef({ active: false });
  useLayoutEffect(() => {
    const current = { active: true };
    lifetime.current = current;
    return () => {
      // The write can still commit; its completion belongs only to this form lifetime.
      current.active = false;
    };
  }, []);
  const fieldId = useId();
  // The selected edition and its price facts are the observed create operand, including on retry.
  const [draftEditor, setDraftEditor] = useState(resume?.editor);
  const editor = draftEditor ?? data.editor;
  // The draft pins the sale terms. Only a matching current read can disclose the work's title.
  const currentEdition =
    data.editor.kind === 'ready' || data.editor.kind === 'price-unavailable' ? data.editor.edition : null;
  const identity =
    editor.kind === 'ready' &&
    currentEdition?.editionId === editor.edition.editionId &&
    currentEdition.creatorAccountId === editor.edition.creatorAccountId &&
    currentEdition.editionRevision === editor.edition.editionRevision &&
    currentEdition.revisionId === editor.edition.revisionId &&
    currentEdition.sha256 === editor.edition.sha256 &&
    currentEdition.targetSubjectId === editor.edition.targetSubjectId
      ? currentEdition.identity
      : undefined;
  if (!draftEditor && !pending.current && !result) key.current = createKey;
  const rules = submittedRules.current ?? (editor.kind === 'ready' ? editor.schema.configuredSaleCurrencies : []);
  const rule = rules.find((row) => row.currency === currency);
  const amount = parsedPrice(text, rule);
  const uncertain = result?.kind === 'retry';
  const requiresReview = !!result && result.kind !== 'retry' && result.kind !== 'saved';
  const frozen = busy || checking || uncertain || result?.kind === 'saved';
  const canSubmit = data.selling && guard.isCurrent() && !!guard.csrfToken();

  function keepDraft(changes: Partial<Pick<CreateIntent, 'intent' | 'title' | 'taxCode'>> = {}) {
    setDraftEditor(editor);
    memory.value = {
      editor,
      rules,
      intent,
      title,
      taxCode,
      pending: pending.current,
      key: key.current,
      result,
      ...changes,
    };
  }

  async function reviewCurrent() {
    if (!onReview || reading.current || !guard.isCurrent()) return;
    const current = lifetime.current;
    reading.current = true;
    setChecking(true);
    try {
      const reviewed = await onReview();
      if (!current.active || !guard.isCurrent() || reviewed?.kind !== 'ready') return;
      // A separate correction adopts the current Edition and price facts together.
      // Reviewing never dispatches a command or rewrites the seller's typed draft.
      const next: CreateIntent = {
        editor: reviewed,
        rules: reviewed.schema.configuredSaleCurrencies,
        intent,
        title,
        taxCode,
        pending: null,
        key: crypto.randomUUID(),
        result: null,
      };
      memory.value = next;
      setDraftEditor(reviewed);
      submittedRules.current = next.rules;
      key.current = next.key;
      locked.current = false;
      setResult(null);
    } finally {
      reading.current = false;
      if (current.active && guard.isCurrent()) setChecking(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = lifetime.current;
    const csrfToken = guard.csrfToken();
    if (
      !current.active ||
      reading.current ||
      locked.current ||
      !guard.isCurrent() ||
      !data.selling ||
      !csrfToken ||
      editor.kind !== 'ready' ||
      requiresReview ||
      result?.kind === 'saved'
    )
      return;
    if (!pending.current) {
      if (amount === null || !rule || !title.trim() || !taxCode.trim()) return;
      pending.current = {
        operation: 'create',
        idempotencyKey: key.current,
        contentEditionId: editor.edition.editionId,
        title,
        currency: rule.currency,
        unitAmountMinor: amount,
        taxCode,
      };
      submittedRules.current = rules;
      const execute = manageCreatorOffer;
      sender.value = (data) => execute({ data, headers: { 'X-CSRF-Token': csrfToken } });
    }
    setDraftEditor(editor);
    memory.value = {
      editor,
      rules,
      intent,
      title,
      taxCode,
      pending: pending.current,
      key: key.current,
      result: { kind: 'retry' },
    };
    locked.current = true;
    setBusy(true);
    let saved = false;
    let definitive = false;
    try {
      const next = await sender.value!(pending.current);
      if (!current.active || !guard.isCurrent()) return;
      saved = next.kind === 'saved';
      setResult(next);
      definitive = next.kind !== 'saved' && next.kind !== 'retry';
      if (definitive) {
        pending.current = null;
      }
      memory.value = {
        editor,
        rules,
        intent,
        title,
        taxCode,
        pending: pending.current,
        key: key.current,
        result: next,
      };
    } catch {
      if (current.active && guard.isCurrent()) setResult({ kind: 'retry' });
    } finally {
      if (current.active && guard.isCurrent()) {
        locked.current = saved || definitive;
        setBusy(false);
      }
    }
  }

  return (
    <article className="@container/editor mx-auto max-w-5xl min-w-0 space-y-6 text-foreground">
      {data.selling &&
        (editor.kind === 'choose-edition' || editor.kind === 'ready' || editor.kind === 'price-unavailable') && (
          <CreatorCommerceNavigation section="offers" detail locale={locale} />
        )}
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <PageHeading>{m.creator_new_offer()}</PageHeading>
        {data.selling && (
          <a
            href={`/${locale}/creator/offers`}
            className="inline-flex items-center text-primary underline underline-offset-4"
          >
            {m.creator_offers_heading()}
          </a>
        )}
      </header>
      {editor.kind === 'price-unavailable' ? (
        <CreatorOfferWorkspacePanel role="status" className="space-y-4">
          <p>{m.creator_price_unavailable()}</p>
          {currency && <p className="text-sm text-muted-foreground">{currency.toUpperCase()}</p>}
          <CreatorPriceField text={text} onChange={() => {}} locale={locale} disabled policyUnavailable />
          {result && <p role="alert">{creatorNotice(result.kind)}</p>}
        </CreatorOfferWorkspacePanel>
      ) : editor.kind !== 'ready' ? (
        <CreatorOfferWorkspacePanel role="status" className="space-y-3">
          {editor.kind === 'choose-edition' && data.selling ? (
            <>
              <p className="max-w-prose leading-relaxed">{m.rw_creator_edition_choice()}</p>
              <div className="flex flex-wrap gap-3">
                <a href={`/${locale}/editions`} className={buttonVariants()}>
                  {m.creator_editions_heading()}
                </a>
                <a href={`/${locale}/editions/new`} className={buttonVariants({ variant: 'outline' })}>
                  {m.creator_publish_edition()}
                </a>
              </div>
            </>
          ) : (
            <p>{editor.kind === 'choose-edition' ? m.creator_denied() : creatorNotice(editor.kind)}</p>
          )}
        </CreatorOfferWorkspacePanel>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-6 border-t pt-5 @min-[48rem]/editor:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @min-[48rem]/editor:gap-10">
            <section aria-labelledby={`${fieldId}-version`} className="min-w-0">
              <CreatorOfferWorkspacePanel className="space-y-4">
                <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
                  <h2 id={`${fieldId}-version`} className="text-sm font-medium text-muted-foreground">
                    {m.creator_edition()}
                  </h2>
                  <p className="text-xl leading-snug font-semibold">
                    <bdi lang={identity?.subject.label?.language}>{editionSubjectName(identity?.subject)}</bdi>
                  </p>
                  <p className="text-sm font-medium">
                    {m.creator_editions_version({ version: editor.edition.editionRevision })}
                  </p>
                  {identity?.revisionCreatedAt && (
                    <p className="text-sm text-muted-foreground">
                      {m.edition_identity_revision_date({ date: editionRevisionDate(identity.revisionCreatedAt) })}
                    </p>
                  )}
                </div>
                <dl className="flex min-w-0 flex-wrap gap-x-2 gap-y-1 border-y py-3 text-sm">
                  <dt className="text-muted-foreground">{m.creator_licence()}</dt>
                  <dd className="min-w-0 font-medium [overflow-wrap:anywhere]">{editor.edition.licence}</dd>
                </dl>
                <p className="text-sm leading-relaxed text-muted-foreground">{m.creator_fixed_version()}</p>
                <p className="text-sm leading-relaxed">{m.creator_current_rights()}</p>
                {data.editor.kind === 'price-unavailable' && (
                  <p role="status" className="text-sm leading-relaxed">
                    {m.creator_price_unavailable()}
                  </p>
                )}
              </CreatorOfferWorkspacePanel>
            </section>
            <form
              onSubmit={submit}
              className="min-w-0 space-y-5 border-t pt-5 @min-[48rem]/editor:border-t-0 @min-[48rem]/editor:pt-0"
            >
              <CreatorOfferDraftState
                guard={guard}
                dirty={result?.kind !== 'saved' && !!(title || taxCode || currency || text)}
                mayCommit={busy || uncertain}
                discard={() => {
                  delete memory.value;
                  setTitle('');
                  setTaxCode('');
                  setIntent({ currency: '', text: '' });
                  setDraftEditor(undefined);
                  setResult(null);
                }}
              />
              <FormSection>
                <Field>
                  <FieldLabel htmlFor={`${fieldId}-title`}>{m.creator_title()}</FieldLabel>
                  <Input
                    id={`${fieldId}-title`}
                    name="title"
                    required
                    maxLength={1024}
                    value={title}
                    disabled={frozen}
                    onChange={(event) => {
                      if (guard.isCurrent() && !frozen) {
                        keepDraft({ title: event.target.value });
                        setTitle(event.target.value);
                      }
                    }}
                  />
                </Field>
              </FormSection>
              <FormSection title={m.offer_price()} className="border-t pt-5">
                <FormFields>
                  <CreatorPriceFields
                    rules={rules}
                    intent={intent}
                    onChange={(next) => {
                      if (guard.isCurrent() && !frozen) {
                        keepDraft({ intent: next });
                        setIntent(next);
                      }
                    }}
                    locale={locale}
                    disabled={frozen}
                  />
                </FormFields>
                {rules.length === 0 && (
                  <p role="status" className="text-sm text-muted-foreground">
                    {m.creator_price_unavailable()}
                  </p>
                )}
              </FormSection>
              <FormSection>
                <Field>
                  <FieldLabel htmlFor={`${fieldId}-tax`}>{m.creator_tax_code()}</FieldLabel>
                  <Input
                    id={`${fieldId}-tax`}
                    name="taxCode"
                    required
                    maxLength={256}
                    value={taxCode}
                    disabled={frozen}
                    aria-describedby={`${fieldId}-tax-help`}
                    onChange={(event) => {
                      if (guard.isCurrent() && !frozen) {
                        keepDraft({ taxCode: event.target.value });
                        setTaxCode(event.target.value);
                      }
                    }}
                  />
                  <FieldDescription id={`${fieldId}-tax-help`}>{m.creator_tax_code_hint()}</FieldDescription>
                </Field>
              </FormSection>
              <div className="grid gap-3 wrap-anywhere">
                {result && <p role={result.kind === 'saved' ? 'status' : 'alert'}>{creatorNotice(result.kind)}</p>}
                <FormActions>
                  {requiresReview && onReview && (
                    <Button
                      type="button"
                      size="lg"
                      className="h-auto min-h-10 py-2 text-center whitespace-normal"
                      disabled={checking}
                      onClick={() => void reviewCurrent()}
                    >
                      {checking ? m.creator_offers_preparing() : m.offer_review_terms()}
                    </Button>
                  )}
                  {result?.kind === 'saved' ? (
                    <a
                      href={`/${locale}/offers/${result.id}`}
                      className={buttonVariants({
                        size: 'lg',
                        className: 'h-auto min-h-11 max-w-full py-2 text-center whitespace-normal',
                      })}
                    >
                      {m.creator_view_offer()}
                    </a>
                  ) : (
                    <Button
                      type="submit"
                      size="lg"
                      variant={requiresReview ? 'outline' : 'default'}
                      className="h-auto min-h-10 py-2 text-center whitespace-normal"
                      disabled={
                        busy ||
                        checking ||
                        requiresReview ||
                        !canSubmit ||
                        (!uncertain && (amount === null || !title.trim() || !taxCode.trim()))
                      }
                    >
                      {busy ? m.creator_saving() : uncertain ? m.creator_retry() : m.creator_create()}
                    </Button>
                  )}
                </FormActions>
              </div>
            </form>
          </div>
          <CreatorOfferWorkspaceDisclosure
            title={m.creator_edition_details_summary()}
            className="border-t border-border pt-5"
          >
            <dl className="min-w-0 space-y-3 text-sm">
              {[
                [m.creator_edition_details_edition_id(), editor.edition.editionId],
                [m.creator_edition_details_revision_id(), editor.edition.revisionId],
                [m.creator_edition_details_digest(), editor.edition.sha256],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 select-text break-all font-mono text-xs">{value}</dd>
                </div>
              ))}
            </dl>
          </CreatorOfferWorkspaceDisclosure>
        </>
      )}
    </article>
  );
}
