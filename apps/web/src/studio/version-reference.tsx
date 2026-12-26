import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';

/** Let each language position the copyable revision inside its own sentence. */
export function RevisionReference({
  value,
  message,
  locale = getLocale(),
  peers,
  full = false,
}: {
  value: string;
  full?: boolean;
  locale?: Locale;
  peers?: readonly string[] | undefined;
  message: (input: { revision: string; revisionId: string }, options: { locale: Locale }) => string;
}) {
  const text = message({ revision: value, revisionId: value }, { locale });
  return (
    <ReferenceMessage
      value={value}
      text={text}
      locale={locale}
      peers={peers}
      label={m.studio_revision_id({}, { locale })}
      full={full}
    />
  );
}

export function ReferenceMessage({
  value,
  text,
  label,
  locale,
  peers,
  full = false,
}: {
  value: string;
  text: string;
  label: string;
  locale: Locale;
  peers?: readonly string[] | undefined;
  full?: boolean;
}) {
  const index = text.lastIndexOf(value);
  if (index < 0) return <>{text}</>;
  const before = text.slice(0, index);
  const after = text.slice(index + value.length);
  return (
    <>
      {before}
      <ResourceIdentifier full={full} value={value} peers={peers} locale={locale} label={label} />
      {after}
    </>
  );
}
