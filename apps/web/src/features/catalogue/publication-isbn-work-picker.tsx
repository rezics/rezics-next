import { EntityPicker, type EntityPickerSearch } from '@rezics/ui/entity-picker';
import { ContentItemFrame, ContentItemHeading } from '@rezics/ui/content-item';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { PageHeading } from '../../shell/page-heading';
import { CreateAuthorityStatus } from './identity-intake-view';
import { publicationEditorHref, publicationUuid } from './publication-editor-address';

export function PublicationIsbnWorkPicker({
  isbn,
  locale,
  guest,
  search,
  onNavigate,
}: {
  isbn: string;
  locale: string;
  guest: boolean;
  search: EntityPickerSearch;
  onNavigate: (href: string) => void;
}) {
  const options = { locale: locale as never };
  const chooseBook = m.publication_choose_book({}, options);
  return (
    <article className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-1">
      <header className="space-y-3">
        <PageHeading>{m.publication_add({}, options)}</PageHeading>
        <p className="text-muted-foreground">{m.publication_intro({}, options)}</p>
      </header>
      <ContentItemFrame as="div" className="space-y-4 p-4 sm:p-6">
        <ContentItemHeading level={2} className="text-lg font-semibold">
          {chooseBook}
        </ContentItemHeading>
        <p>
          ISBN <bdi>{isbn}</bdi>
        </p>
        <EntityPicker
          label={chooseBook}
          placeholder={m.nav_search({}, options)}
          value={[]}
          src={coverSrc}
          search={search}
          onValueChange={([selected]) => {
            if (selected && publicationUuid.test(selected.id))
              onNavigate(publicationEditorHref({ locale, work: selected.id, isbn }));
          }}
        />
      </ContentItemFrame>
      {guest && (
        <CreateAuthorityStatus
          locale={locale}
          authority={{ state: 'guest' }}
          href={publicationEditorHref({ locale, isbn })}
        />
      )}
    </article>
  );
}
