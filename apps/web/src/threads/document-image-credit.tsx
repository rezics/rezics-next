import { createContext, useContext, useEffect, useId, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { m } from '../paraglide/messages.js';
import { DocumentImageCredit, type CreditProps } from './document-image-credit-text';
import { PostImageViewerProvider } from './post-image-viewer-provider';

const PostSources = createContext<HTMLUListElement | null>(null);
const RequestSources = createContext<((requested: boolean) => void) | null>(null);

/** A catalogue image can require attribution even on posts with no attachments. */
export function PostPreviewSource({ description, children }: { description: string; children: ReactNode }) {
  const list = useContext(PostSources);
  const request = useContext(RequestSources);
  useEffect(() => {
    if (!list) request?.(true);
  }, [list, request]);
  if (!list) return null;
  return createPortal(
    <li>
      <bdi className="me-2 inline-block max-w-full truncate align-bottom sm:max-w-60" title={description}>
        {description}
      </bdi>
      {children}
    </li>,
    list,
  );
}

/** Each disclosed image owns its entry. Concealment, failure and replacement remove it with the image. */
export function PostImageSources({
  children,
  locale,
  enabled,
  headingLevel,
}: {
  children: ReactNode;
  locale: string;
  enabled: boolean;
  headingLevel?: 2 | 3 | 4 | 5;
}) {
  const [list, setList] = useState<HTMLUListElement | null>(null);
  const [requested, request] = useState(false);
  const heading = useId();
  const Label = headingLevel ? (`h${headingLevel}` as const) : 'p';
  return (
    <PostSources.Provider value={list}>
      <RequestSources.Provider value={request}>
        <PostImageViewerProvider locale={locale}>{children}</PostImageViewerProvider>
      </RequestSources.Provider>
      {enabled || requested ? (
        <div
          data-slot="post-image-sources"
          className="mt-4 hidden min-w-0 border-t pt-3 text-xs leading-relaxed text-muted-foreground has-[li]:block [overflow-wrap:anywhere]"
        >
          <Label id={heading} className="mb-1 font-medium">
            {m.document_image_credit({}, { locale: locale as never })}
          </Label>
          <ul aria-labelledby={heading} ref={setList} className="space-y-1" />
        </div>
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
