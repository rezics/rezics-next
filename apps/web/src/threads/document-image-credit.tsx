import { createContext, useContext, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m } from '../paraglide/messages.js';
import type { DocumentImagePresentation } from './document-media';

type CreditProps = { credit: NonNullable<DocumentImagePresentation['credit']>; locale: string };

export function DocumentImageCredit({ credit, locale }: CreditProps) {
  return (
    <>
      <bdi>{credit.rightsHolder}</bdi> · {m.document_image_via({}, { locale: locale as never })}{' '}
      <a
        href={credit.via.url}
        rel="noopener noreferrer nofollow ugc"
        className="underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [overflow-wrap:anywhere]"
      >
        {credit.via.name}
      </a>
      {' · '}
      <bdi>{credit.license}</bdi>
    </>
  );
}

const PostSources = createContext<HTMLUListElement | null>(null);

/** Each disclosed image owns its entry. Concealment, failure and replacement remove it with the image. */
export function PostImageSources({
  children,
  locale,
  enabled,
  headingLevel = 3,
}: {
  children: ReactNode;
  locale: string;
  enabled: boolean;
  headingLevel?: 2 | 3 | 5;
}) {
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const heading = useId();
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 5 ? 'h5' : 'h3';
  return (
    <PostSources.Provider value={list}>
      {children}
      {enabled ? (
        <section
          aria-labelledby={heading}
          data-slot="post-image-sources"
          className="mt-4 hidden min-w-0 border-t pt-3 text-xs leading-relaxed text-muted-foreground has-[li]:block [overflow-wrap:anywhere]"
        >
          <Heading id={heading} className="mb-1 font-medium">
            {m.subject_sources({}, { locale: locale as never })}
          </Heading>
          <ul ref={setList} className="space-y-1" />
        </section>
      ) : null}
    </PostSources.Provider>
  );
}

export function DocumentImageCaption({
  credit,
  locale,
  description,
  stage,
}: CreditProps & { description: string | undefined; stage: boolean }) {
  const list = useContext(PostSources);
  const content = <DocumentImageCredit credit={credit} locale={locale} />;
  // Retain the native caption for unenhanced documents and standalone previews.
  if (list && !stage)
    return createPortal(
      <li>
        {description ? (
          <bdi className="me-2 inline-block max-w-full truncate align-bottom sm:max-w-60" title={description}>
            {description}
          </bdi>
        ) : null}
        {content}
      </li>,
      list,
    );
  return (
    <figcaption
      className={
        stage
          ? 'absolute start-0 bottom-0 max-h-1/3 max-w-[80%] overflow-auto rounded-md bg-background/90 px-2 py-1 text-xs text-muted-foreground [overflow-wrap:anywhere]'
          : 'max-w-full text-sm text-muted-foreground [overflow-wrap:anywhere]'
      }
      aria-label={m.document_image_credit({}, { locale: locale as never })}
    >
      {content}
    </figcaption>
  );
}
