import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ContentItemFrame } from '@rezics/ui/content-item';
import { Button } from '@rezics/ui/shadcn/button';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { CreateAuthorityStatus } from './identity-intake-view';
import { publicationEditorHref, publicationUuid } from './publication-editor-address';

export function PublicationBookPicker({
  isbn,
  work,
  inputId,
  locale,
  search,
  onNavigate,
}: {
  isbn?: string;
  work?: string;
  inputId?: string;
  locale: string;
  search: EntityPickerSearch;
  onNavigate: (href: string) => void;
}) {
  const options = { locale: locale as never };
  return (
    <EntityPicker
      inputId={inputId}
      label={m.publication_choose_book({}, options)}
      inlineResults
      placeholder={m.book_curate_search({}, options)}
      value={[]}
      src={coverSrc}
      search={search}
      onValueChange={([selected]) => {
        if (selected && selected.id !== work && publicationUuid.test(selected.id))
          onNavigate(publicationEditorHref({ locale, work: selected.id, isbn }));
      }}
    />
  );
}

export function PublicationIsbnWorkPicker({
  isbn,
  locale,
  session,
  onRetrySession,
  search,
  onNavigate,
}: {
  isbn: string;
  locale: string;
  session: 'unknown' | 'signed-in' | 'signed-out' | 'unavailable';
  onRetrySession: () => void;
  search: EntityPickerSearch;
  onNavigate: (href: string) => void;
}) {
  const options = { locale: locale as never };
  const chooseBook = m.publication_choose_book({}, options);
  return (
    <article className="mx-auto w-full min-w-0 max-w-2xl space-y-6 px-1 [overflow-wrap:anywhere]">
      <header className="space-y-3">
        <PageHeading>{m.publication_add({}, options)}</PageHeading>
        <p className="font-mono text-lg tracking-wide">
          ISBN <bdi dir="ltr">{isbn}</bdi>
        </p>
      </header>
      <ContentItemFrame as="div" className="min-w-0 space-y-4 border-t border-border bg-transparent pt-5">
        <h2 className="text-lg font-semibold">{chooseBook}</h2>
        {session === 'unknown' ? (
          <p role="status" className="flex min-h-11 items-center md:min-h-9">
            {m.candidate_loading({}, options)}
          </p>
        ) : session === 'unavailable' ? (
          <div className="space-y-2">
            <p role="alert">{m.shell_account_unavailable({}, options)}</p>
            <Button type="button" variant="outline" className="ui-control" onClick={onRetrySession}>
              {m.catalogue_create_retry({}, options)}
            </Button>
          </div>
        ) : (
          <PublicationBookPicker isbn={isbn} locale={locale} search={search} onNavigate={onNavigate} />
        )}
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">{m.publication_intro({}, options)}</p>
      </ContentItemFrame>
      {session === 'signed-out' && (
        <CreateAuthorityStatus
          locale={locale}
          authority={{ state: 'guest' }}
          href={publicationEditorHref({ locale, isbn })}
        />
      )}
    </article>
  );
}
