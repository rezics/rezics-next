import { m } from '../../paraglide/messages.js';
import { websiteSignInHref } from '../../session/return-target';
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
  gallery = false,
}: {
  id: string;
  title: string;
  statement: string;
  property: string;
  datatype: string;
  locale: string;
  gallery?: boolean;
}) {
  const { state } = useSession();
  if (
    (state !== 'signed-in' && !(gallery && state === 'signed-out')) ||
    (!(['schema:image', 'rezics:galleryImage'].includes(property) && datatype === 'media') &&
      !['string', 'external-id', 'url', 'monolingualtext', 'time', 'quantity'].includes(datatype)) ||
    ['schema:name', 'schema:alternateName', 'schema:description'].includes(property)
  )
    return null;
  const href = subjectHref({ id, label: title }, locale).href;
  // Image properties compares every adopted frame before choosing the specific crop to edit.
  const edit =
    href + '/edit?' + new URLSearchParams(property === 'schema:image' ? { property } : { property, statement });
  return (
    <a
      className={
        gallery
          ? 'ui-control inline-flex items-center text-sm font-medium underline-offset-4 hover:underline'
          : 'ms-2 inline-flex items-center text-sm text-primary underline-offset-4 hover:underline'
      }
      href={state === 'signed-out' ? websiteSignInHref(edit) : edit}
    >
      {datatype === 'media' && !gallery
        ? m.editor_media_image_properties({}, { locale: locale as never })
        : m.correction_title({}, { locale: locale as never })}
    </a>
  );
}
