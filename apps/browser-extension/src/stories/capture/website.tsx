import { useLayoutEffect, useRef, useState } from 'react';
import { BrowserFrame } from '../browser-frame';
import { ConnectStory } from '../connect-story';
import { useRecord } from '../record';
import { annotated, eastGarden, gardens, steam, wiki } from './fixtures';
import { createCapture } from './runtime';
import { createTab } from './tab';
import './website.css';

function StoreArt() {
  return (
    <svg className="tides-art" viewBox="0 0 800 234" role="img" aria-label="A lighthouse above the sea at night">
      <path fill="#416777" d="M0 0H800V234H0z" />
      <circle cx="601" cy="112" r="77" fill="#e7c292" />
      <path fill="#314959" d="M0 80L122 122L263 147L344 134L490 173L716 132L800 135V234H0Z" />
      <path fill="#102b3f" d="M0 94L148 135L248 145L301 166L463 181L543 169L700 159L800 146V234H0Z" />
      <path fill="#78a6aa" d="M0 185H800V234H0z" />
      <path stroke="#f4dcaf" strokeWidth="3" d="M541 192H658M556 202H672M592 211H653M544 219H645M511 227H656" />
      <path fill="#132631" d="M0 181L136 147L218 156L249 184L304 197L177 200L0 223Z" />
      <path fill="#faf0ce" d="M144 153L154 69H170L182 154Z" />
      <path fill="#203442" d="M144 72V66H150V50H144L162 34L180 50H174V66H180V72ZM157 155V138H165V155Z" />
      <path fill="#ffedbf" d="M154 53H170V65H154Z" />
      <path fill="#ffedbf" opacity=".36" d="M174 53L522 5L483 94L174 65Z" />
    </svg>
  );
}

export interface WebsiteProps {
  visit: 'passage' | 'template' | 'steam' | 'discussion' | 'denied' | 'changed' | 'missing' | 'gardens';
}

export function Website({ visit }: WebsiteProps) {
  const store = visit === 'steam' || visit === 'denied';
  const garden = visit === 'gardens';
  const source = store
    ? steam
    : garden
      ? gardens
      : visit === 'changed'
        ? { ...wiki, passage: 'Even near one another, ports often have different high-water times.' }
        : wiki;
  const record = useRecord();
  const [tab] = useState(() => createTab(source, visit === 'passage'));
  const [services] = useState(() =>
    createCapture(record, garden ? { tab, clips: [eastGarden] } : { tab, denyOnce: visit === 'denied' }),
  );
  const mount = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    mount.current!.append(tab.root);
    tab.root.querySelector('mark')?.scrollIntoView({ block: 'nearest' });
    return () => {
      tab.dispose();
      tab.root.remove();
    };
  }, [tab]);
  const openSaved = garden ? eastGarden : visit === 'discussion' || visit === 'changed' ? annotated : undefined;
  const site = (
    <div className={store ? 'demo-article demo-store' : 'demo-article'}>
      <header>
        <strong>{source.site}</strong>
        <span>{store ? 'Store / Adventure' : garden ? 'Walking guide' : 'The free encyclopedia'}</span>
      </header>
      {store && <StoreArt />}
      <div ref={mount} />
      <footer>
        {store ? 'Released ' + source.published + ' · Windows · macOS' : 'Last edited ' + source.published}
      </footer>
    </div>
  );
  return (
    <BrowserFrame url={source.url} site={site}>
      <ConnectStory
        section="clip"
        captureServices={services}
        capture={{
          initialAction: store ? 'subjects' : openSaved ? 'saved' : visit === 'template' ? 'template' : 'selection',
          initialClip: openSaved,
        }}
      />
    </BrowserFrame>
  );
}
