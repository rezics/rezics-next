import { catalogueWebUrl } from '@rezics/definitions/contract';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Plus } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { coverSrc } from '../../../media/cover-src';
import { m } from '../../../paraglide/messages.js';
import { useSession } from '../../../session/query';
import { candidateSession, useCatalogueLifetime } from '../../pages/candidate-reading-application';
import { subjectHref } from '../../../subject/subject-href';
import { catalogueEntries } from '../catalogue-entry';
import { CatalogueLanguageInput } from '../catalogue-name-fields';
import type { CreateResult, CreateSubjectCommand } from '../create-subject';
import { createCatalogueSubject, readCatalogueCreateEligibility } from '../create-subject-actions';
import { editorRequest } from '../editor-request';
import type { CreateAuthority } from '../identity-intake';
import { CreateAuthorityStatus } from '../identity-intake-view';
import { relationTargetSearch, useCatalogueTargetSearch } from '../relation-editor-search';
import { blankQuote, createQuoteCommand, type QuoteDraft } from './create';

type Entry = {
  locale: string;
  returnTo: string;
  onPublished?: () => void;
  title: string;
  subjectType?: string | undefined;
} & ({ id: string; selection?: () => QuoteDraft | null } | { id?: never; selection: () => QuoteDraft | null });

export const AddQuote = candidateSession(function AddQuote(props: Entry) {
  const reader = useCatalogueLifetime('quote-create');
  const { state, csrfToken } = useSession();
  return (
    <QuoteAction
      {...props}
      authority={async () =>
        state === 'signed-out'
          ? { state: 'guest' }
          : reader.live()
            ? readCatalogueCreateEligibility()
            : { state: 'unknown', reason: 'unavailable' }
      }
      submit={(command) =>
        createCatalogueSubject({
          data: editorRequest(command, reader),
          headers: { 'X-CSRF-Token': csrfToken ?? '' },
        })
      }
    />
  );
});

export type QuoteTransport = {
  editionSearch?: EntityPickerSearch;
  authority: () => Promise<CreateAuthority>;
  submit: (command: CreateSubjectCommand) => Promise<CreateResult>;
};

function editionTargets(type?: string) {
  if (type === 'schema:SoftwareApplication' || type === 'rezics:SoftwareRelease') return ['rezics:SoftwareRelease'];
  if (type === 'rezics:AIModel' || type === 'rezics:AIModelRelease') return ['rezics:AIModelRelease'];
  if (type === 'rezics:CreativeAsset' || type === 'rezics:AssetVersion') return ['rezics:AssetVersion'];
  if (type === 'schema:ComicSeries' || type === 'schema:PublicationVolume') return ['schema:PublicationVolume'];
  if (type === 'schema:Chapter')
    return ['bf:Instance', 'schema:PublicationVolume', 'rezics:DocumentWork', 'wd:Q20631656'];
  if (type === 'schema:VideoGame' || type === 'wd:Q689445' || type === 'wd:Q209163' || type?.startsWith('rezics:Game'))
    return ['wd:Q20631656', 'rezics:GameEdition'];
  if (type === 'rezics:Scene') return ['rezics:AnimeRelease', 'rezics:VideoWork'];
  if (type === 'rezics:Performance' || type === 'schema:MusicEvent')
    return ['schema:MusicRecording', 'rezics:VideoWork'];
  if (type?.startsWith('schema:Music')) return ['schema:MusicRelease'];
  if (type === 'schema:Book' || type === 'schema:BookSeries' || type === 'bf:Instance') return ['bf:Instance'];
  if (type === 'rezics:Package' || type === 'rezics:PackageRelease') return ['rezics:PackageRelease'];
  if (
    type === 'rezics:AnimeRelease' ||
    type === 'schema:Episode' ||
    type === 'schema:Movie' ||
    type?.startsWith('schema:TV')
  )
    return ['rezics:AnimeRelease'];
  return [];
}

export function QuoteAction(props: Entry & QuoteTransport) {
  const { locale, title } = props;
  const o = { locale: locale as never };
  const trigger = useRef<HTMLButtonElement>(null);
  const prefix = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(() => blankQuote(locale));
  const [source, setSource] = useState<EntityPickerSubject>();
  const [edition, setEdition] = useState<EntityPickerSubject>();
  const search = useCatalogueTargetSearch(locale);
  const [authority, setAuthority] = useState<CreateAuthority>();
  const [result, setResult] = useState<CreateResult>();
  const [submitting, setSubmitting] = useState(false);
  const attempt = useRef(0);
  const command = useRef<CreateSubjectCommand | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const editions = editionTargets(props.subjectType ?? source?.types[0]);
  const work = props.id ? { id: props.id, title } : source;
  const uncertain = result && !result.ok && result.reason === 'unavailable';
  const locked = submitting || !!uncertain;

  useLayoutEffect(() => {
    if (result) {
      status.current?.focus();
      controls.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [result]);

  async function check() {
    const ticket = ++attempt.current;
    setAuthority(undefined);
    const response = await props.authority().catch(() => ({ state: 'unknown', reason: 'unavailable' }) as const);
    if (ticket === attempt.current) setAuthority(response);
  }

  function start() {
    if (props.selection && !uncertain) {
      const passage = props.selection();
      if (!passage) return;
      setDraft(passage);
    }
    setOpen(true);
    void check();
  }

  function close() {
    if (submitting) return;
    attempt.current++;
    setOpen(false);
    if (!uncertain) {
      setResult(undefined);
      setSource(undefined);
      setEdition(undefined);
      setDraft(blankQuote(locale));
      command.current = null;
    }
  }

  function edit(patch: Partial<QuoteDraft>) {
    if (locked) return;
    setDraft({ ...draft, ...patch });
    setResult(undefined);
    command.current = null;
  }

  async function publish(event: FormEvent) {
    event.preventDefault();
    if (!work || !draft.text.trim() || submitting || authority?.state !== 'allowed') return;
    if (!/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/.test(draft.language.trim())) {
      setResult({ ok: false, reason: 'invalid', errors: [{ pointer: '/language', code: 'invalid_format' }] });
      return;
    }
    if (draft.url.trim() && !catalogueWebUrl(draft.url.trim())) {
      setResult({ ok: false, reason: 'invalid', errors: [{ pointer: '/url', code: 'invalid_format' }] });
      return;
    }
    // A retry must keep the document block IDs as well as the native command key.
    command.current ??= createQuoteCommand(work, draft, edition?.id);
    setSubmitting(true);
    let response: CreateResult;
    try {
      response = await props.submit(command.current);
    } catch {
      response = { ok: false, reason: 'unavailable' };
    }
    setSubmitting(false);
    setResult(response);
    if (response.ok) props.onPublished?.();
  }

  const fields = [
    ['edition', m.quote_edition({}, o), ''],
    ['section', m.quote_section({}, o), ''],
    ['pages', m.quote_pages({}, o), '38–39'],
    ['time', m.quote_time({}, o), '01:24–01:48'],
    ['url', m.relation_citation({}, o), 'https://'],
  ] as const;
  const invalidURL = result && !result.ok && result.errors?.some(({ pointer }) => pointer.includes('url'));
  const invalidLanguage = result && !result.ok && result.errors?.some(({ pointer }) => pointer.includes('language'));
  const success =
    work &&
    result?.ok &&
    result.reader.state === 'ready' &&
    result.reader.identity?.id === result.id &&
    result.reader.identity.type === 'schema:Quotation'
      ? catalogueEntries.quotations({
          id: result.id,
          label: result.reader.identity.label,
          locale,
          returnTo:
            props.id && props.selection ? props.returnTo : subjectHref({ id: work.id, label: work.title }, locale).href,
        })
      : null;
  return (
    <>
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        size="sm"
        className="ui-control-sm"
        onMouseDown={props.selection ? (event) => event.preventDefault() : undefined}
        onClick={start}
      >
        <Plus aria-hidden className="size-4" />
        {m.quote_add({}, o)}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={(value) => {
          if (!value) close();
        }}
        title={m.quote_add({}, o)}
        description={<bdi className="wrap-anywhere">{title}</bdi>}
        closeLabel={m.library_entry_reading_close({}, o)}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-xl"
      >
        {open &&
          (result?.ok ? (
            <div ref={status} tabIndex={-1} role="status" className="grid gap-3">
              <p>{m.quote_published({}, o)}</p>
              {success && 'href' in success ? (
                <a className="ui-touch-target text-destination underline underline-offset-4" href={success.href}>
                  {m.quote_read({}, o)}
                </a>
              ) : (
                <p>{m.catalogue_create_reader_unavailable({}, o)}</p>
              )}
            </div>
          ) : authority?.state === 'guest' ? (
            <a
              className="ui-touch-target inline-flex items-center font-medium text-destination underline underline-offset-4"
              href={`/auth/sign-in?return_to=${encodeURIComponent(props.returnTo)}`}
            >
              {m.account_sign_in({}, o)}
            </a>
          ) : authority?.state !== 'allowed' ? (
            <CreateAuthorityStatus
              locale={locale}
              href={props.returnTo}
              authority={authority}
              pending={!authority}
              onRetry={check}
            />
          ) : (
            <form onSubmit={publish} className="@container grid min-w-0 gap-4 pb-2" aria-busy={submitting}>
              {!props.id && (
                <Field>
                  <FieldLabel>{m.quotation_work({}, o)}</FieldLabel>
                  <EntityPicker
                    label={m.quotation_work({}, o)}
                    src={coverSrc}
                    disabled={locked}
                    search={(text, signal) => relationTargetSearch(text, signal, locale, 'work')}
                    value={source ? [source] : []}
                    onValueChange={([selected]) => {
                      setSource(selected);
                      setEdition(undefined);
                      edit({});
                    }}
                  />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor={prefix + '-text'}>{m.quotation_text({}, o)}</FieldLabel>
                <Textarea
                  id={prefix + '-text'}
                  required
                  dir="auto"
                  rows={4}
                  className="min-h-24 text-base"
                  maxLength={4096}
                  value={draft.text}
                  disabled={locked}
                  onChange={(event) => edit({ text: event.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={prefix + '-language'}>{m.quotation_language({}, o)}</FieldLabel>
                <CatalogueLanguageInput
                  id={prefix + '-language'}
                  bounded
                  locale={locale}
                  disabled={locked}
                  value={draft.language}
                  onChange={(language) => edit({ language })}
                  aria-invalid={!!invalidLanguage}
                />
              </Field>
              <NativeDisclosure label={m.quote_locators({}, o)} open={!!props.selection}>
                <div className="grid min-w-0 gap-3 pt-2 @sm:grid-cols-2">
                  {editions.length > 0 && (
                    <Field className="col-span-full">
                      <FieldLabel>{m.quote_link_edition({}, o)}</FieldLabel>
                      <EntityPicker
                        label={m.quote_link_edition({}, o)}
                        src={coverSrc}
                        disabled={locked}
                        search={props.editionSearch ?? ((text, signal) => search(text, signal, editions))}
                        value={edition ? [edition] : []}
                        onValueChange={([selected]) => {
                          setEdition(selected);
                          edit({});
                        }}
                      />
                    </Field>
                  )}
                  {fields.map(([key, label, placeholder]) => (
                    <Field key={key} className={key === 'url' ? 'col-span-full' : ''}>
                      <FieldLabel htmlFor={prefix + '-' + key}>{label}</FieldLabel>
                      <Input
                        id={prefix + '-' + key}
                        disabled={locked}
                        type={key === 'url' ? 'url' : 'text'}
                        aria-invalid={key === 'url' && !!invalidURL}
                        placeholder={placeholder}
                        maxLength={key === 'url' ? 2048 : 250}
                        value={draft[key]}
                        onChange={(event) => edit({ [key]: event.target.value })}
                      />
                    </Field>
                  ))}
                </div>
              </NativeDisclosure>
              <p className="text-sm leading-relaxed text-muted-foreground">{m.quote_public({}, o)}</p>
              {result && (
                <div role="alert" tabIndex={-1} ref={status} className="text-sm text-destructive">
                  {invalidLanguage
                    ? m.catalogue_create_validation_language({}, o)
                    : result.reason === 'denied'
                      ? m.catalogue_create_denied({}, o)
                      : result.reason === 'signed-out'
                        ? m.catalogue_create_signed_out({}, o)
                        : result.reason === 'conflict'
                          ? m.catalogue_create_conflict({}, o)
                          : uncertain
                            ? m.quote_retry({}, o)
                            : m.quote_invalid({}, o)}
                </div>
              )}
              <div ref={controls} className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" disabled={submitting} onClick={close}>
                  {m.action_cancel({}, o)}
                </Button>
                <Button type="submit" disabled={submitting || !work || !draft.text.trim()}>
                  {uncertain ? m.catalogue_create_retry({}, o) : m.quote_publish({}, o)}
                </Button>
              </div>
            </form>
          ))}
      </ResponsiveDialog>
    </>
  );
}
