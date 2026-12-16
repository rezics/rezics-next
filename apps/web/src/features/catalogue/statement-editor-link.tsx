import { m } from '../../paraglide/messages.js';
import { useSession } from '../../session/query';
import { subjectHref } from '../../subject/load-subject';

/** Insert-only join from a current selected fact. Relation, document and term editors keep their owners. */
export function StatementCorrectionLink({
  id,
  title,
  statement,
  property,
  datatype,
  locale,
}: {
  id: string;
  title: string;
  statement: string;
  property: string;
  datatype: string;
  locale: string;
}) {
  const { state } = useSession();
  if (
    state !== 'signed-in' ||
    (!(['schema:image', 'rezics:galleryImage'].includes(property) && datatype === 'media') &&
      !['string', 'external-id', 'url', 'monolingualtext', 'time', 'quantity'].includes(datatype)) ||
    ['schema:name', 'schema:alternateName', 'schema:description'].includes(property)
  )
    return null;
  const href = subjectHref({ id, label: title }, locale).href;
  return (
    <a
      className="ms-2 inline-flex items-center text-sm text-primary underline-offset-4 hover:underline"
      href={`${href}/edit?${new URLSearchParams({ property, statement })}`}
    >
      {datatype === 'media'
        ? m.editor_media_image_properties({}, { locale: locale as never })
        : m.correction_title({}, { locale: locale as never })}
    </a>
  );
}
