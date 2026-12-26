import { useCallback, useState, type ReactNode } from 'react';
import { DocumentImageViewer } from './document-image-inspector';
import { PostImageViewerContext, type PostImageItem, type PostImageViewer } from './post-image-viewer';

type Visit = {
  trigger: HTMLButtonElement;
  item: PostImageItem;
  items: readonly PostImageItem[];
};

/** One post or revision owns its ready occurrences, including repeated uses of the same media. */
export function PostImageViewerProvider({
  children,
  locale,
  onPreviewReturn,
}: {
  children: ReactNode;
  locale: string;
  onPreviewReturn?: (trigger: HTMLButtonElement) => void;
}) {
  const [visit, setVisit] = useState<Visit | null>(null);
  const [viewer] = useState<PostImageViewer>(() => {
    const ready = new Map<HTMLButtonElement, PostImageItem>();
    return {
      register(item) {
        ready.set(item.trigger, item);
        return () => {
          if (ready.get(item.trigger) !== item) return;
          ready.delete(item.trigger);
          setVisit((current) => {
            if (!current || !current.items.includes(item)) return current;
            if (current.item === item || current.trigger === item.trigger) return null;
            return { ...current, items: current.items.filter((entry) => entry !== item) };
          });
        };
      },
      open(trigger) {
        const item = ready.get(trigger);
        if (!item) return;
        // Capture disclosure before the modal makes the reader inert. Load order can differ from authored order.
        const items = [...ready.values()]
          .filter(
            ({ trigger }) =>
              trigger.isConnected &&
              !trigger.disabled &&
              !trigger.closest('[hidden], [inert], [aria-hidden="true"], details:not([open])'),
          )
          .sort(({ trigger: a }, { trigger: b }) =>
            a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
          );
        if (items.includes(item)) setVisit({ trigger, item, items });
      },
    };
  });
  const select = useCallback((index: number) => {
    setVisit((current) => {
      const item = current?.items[index];
      return current && item ? { ...current, item } : current;
    });
  }, []);

  return (
    <PostImageViewerContext.Provider value={viewer}>
      {children}
      {visit && (
        <DocumentImageViewer
          image={visit.item.image}
          alt={visit.item.alt}
          title={visit.item.title}
          locale={locale}
          onUnavailable={visit.item.onUnavailable}
          count={visit.items.length}
          index={visit.items.indexOf(visit.item)}
          onSelect={select}
          finite={!!onPreviewReturn}
          onClose={() => {
            onPreviewReturn?.(visit.item.trigger);
            setVisit(null);
          }}
          trigger={onPreviewReturn ? visit.item.trigger : visit.trigger}
        />
      )}
    </PostImageViewerContext.Provider>
  );
}
