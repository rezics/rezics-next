import { useId, useState, type ReactNode, type Ref } from 'react';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../../paraglide/messages.js';
import { ArrowLeft } from 'lucide-react';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { PageHeading } from '../../shell/page-heading';

/** Only a current public reading can supply the linked identity. */
export function SubjectEditHeading({
  title,
  headingRef,
  headingId,
  identity,
  children,
}: {
  title: string;
  headingRef?: Ref<HTMLHeadingElement> | undefined;
  headingId?: string;
  identity?: { href: string; label: string; lang?: string | undefined; type?: string | undefined } | undefined;
  children?: ReactNode;
}) {
  return (
    <header className="min-w-0 space-y-2">
      {identity && (
        <p className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm">
          <a
            href={identity.href}
            className="inline-flex ui-touch-target min-h-9 min-w-0 max-w-full items-center gap-2 font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <ArrowLeft aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            <span lang={identity.lang} className="min-w-0 wrap-anywhere">
              {identity.label}
            </span>
          </a>
          {identity.type && <span className="text-muted-foreground">{identity.type}</span>}
        </p>
      )}
      <PageHeading
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="focus-visible:outline-2 focus-visible:outline-ring"
      >
        {title}
      </PageHeading>
      {children}
    </header>
  );
}

/** Jump inside the mounted reading. Changing the fragment must not retire sibling drafts. */
export function SubjectFieldIndex({
  fields,
  label,
  locale,
}: {
  fields: { id: string; property: string; label: string; lang?: string | undefined }[];
  locale: string;
  label: string;
}) {
  const [query, setQuery] = useState('');
  const input = useId();
  if (fields.length < 3) return null;
  const o = { locale: locale as never };
  const needle = query.trim().toLocaleLowerCase(locale);
  const matches = fields.filter((field) =>
    [field.label, field.property].some((value) => value.toLocaleLowerCase(locale).includes(needle)),
  );
  return (
    <details className="min-w-0 text-sm">
      <NativeDisclosureSummary className="min-h-11 cursor-pointer content-center py-2 font-medium focus-visible:outline-2 focus-visible:outline-ring">
        {label}
      </NativeDisclosureSummary>
      <Field className="min-w-0 py-2">
        <FieldLabel htmlFor={input}>{m.rwguilder_filter({}, o)}</FieldLabel>
        <Input
          type="search"
          id={input}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </Field>
      {!matches.length && <p role="status">{m.rwguilder_no_match({}, o)}</p>}
      <nav aria-label={label} className="grid min-w-0 gap-x-5 py-2 sm:grid-cols-2 lg:grid-cols-3">
        {matches.map((field) => (
          <a
            key={field.id}
            href={`#${field.id}`}
            lang={field.lang}
            className="inline-flex ui-touch-target min-h-9 min-w-0 items-center py-1 wrap-anywhere text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {field.label}
          </a>
        ))}
      </nav>
    </details>
  );
}
