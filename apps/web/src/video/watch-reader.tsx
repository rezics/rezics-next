import { Tabs } from '@base-ui/react/tabs';
import { ListVideo, TextQuote, TvMinimalPlay, X } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { m } from '../paraglide/messages.js';
import type { WatchTab } from './watch-surface';
import styles from './watch-layout.module.css';

export type WatchSection = { tab: WatchTab; label: string; body: ReactNode };

export function WatchIcon({ tab }: { tab: WatchTab }) {
  const Icon = tab === 'chapters' ? ListVideo : tab === 'sequence' ? TvMinimalPlay : TextQuote;
  return <Icon aria-hidden size={18} />;
}

/** A single section needs no tab stop. */
export function WatchReader({
  id,
  pane,
  sections,
  active,
  select,
  close,
  locale,
  inline,
}: {
  id: string;
  pane: Ref<HTMLElement>;
  sections: WatchSection[];
  active: WatchTab;
  select?: (tab: WatchTab) => void;
  close: () => void;
  locale: string;
  inline?: boolean;
}) {
  const label = sections.find((section) => section.tab === active)?.label;
  if (!label) return null;
  const tabs = sections.length > 1;
  const contents = (
    <>
      <div className={styles.head}>
        {tabs ? (
          <Tabs.List className={styles.tabs} aria-label={label}>
            {sections.map(({ tab, label }) => (
              <Tabs.Tab key={tab} value={tab}>
                <WatchIcon tab={tab} />
                {label}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        ) : (
          <h2>{label}</h2>
        )}
        <button
          type="button"
          className="ui-control"
          aria-label={m.video_player_close({}, { locale: locale as never })}
          onClick={close}
        >
          <X aria-hidden />
        </button>
      </div>
      {sections.map(({ tab, body }) => {
        const slot = 'video-' + tab + '-reader';
        return tabs ? (
          <Tabs.Panel key={tab} value={tab} className={styles.content} data-slot={slot} keepMounted>
            {body}
          </Tabs.Panel>
        ) : (
          <div key={tab} className={styles.content} data-slot={slot}>
            {body}
          </div>
        );
      })}
    </>
  );
  return (
    <aside
      id={id}
      ref={pane}
      className={styles.reader}
      data-inline={inline || undefined}
      data-slot="watch-reader"
      data-watch-panel=""
      tabIndex={-1}
      aria-label={label}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
        event.stopPropagation();
        close();
      }}
    >
      {tabs ? (
        <Tabs.Root
          className={styles.inner}
          value={active}
          onValueChange={(tab) => {
            const match = sections.find((section) => section.tab === tab);
            if (match) select?.(match.tab);
          }}
        >
          {contents}
        </Tabs.Root>
      ) : (
        <div className={styles.inner}>{contents}</div>
      )}
    </aside>
  );
}
