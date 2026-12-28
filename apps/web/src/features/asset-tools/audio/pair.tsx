import { useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Difference } from './signal';

type Reading = Difference[] | 'layout' | 'error';

// One scan per mounted pair. The same result travels with each picker when the panes stack.
export function useAudioPair(locale: string) {
  const [a, setA] = useState<AudioBuffer>();
  const [b, setB] = useState<AudioBuffer>();
  const [read, setRead] = useState<{ a: AudioBuffer; b: AudioBuffer; value: Reading }>();
  useEffect(() => {
    setRead(undefined);
    if (!a || !b) return;
    const request = new AbortController();
    function finish(value: Reading) {
      if (!request.signal.aborted && a && b) setRead({ a, b, value });
    }
    void import('./signal')
      .then(({ firstDifferences }) => firstDifferences(a, b, request.signal))
      .then(finish, () => finish('error'));
    return () => request.abort();
  }, [a, b]);

  const panes = { A: setA, B: setB };
  if (!a || !b) return { ...panes, summary: null, cue: undefined };
  const result = read?.a === a && read.b === b ? read.value : undefined;
  const o = { locale: locale as never };
  const equalLength = a.length === b.length;
  const stereo = a.numberOfChannels === 2;
  const mono = m.asset_media_mono({}, o);
  const sides = stereo ? [m.asset_media_pair_left({}, o), m.asset_media_pair_right({}, o)] : [mono];
  // The final decoded frame of a one-second clip is inside 0.999 s, even if rounding shows 1.000.
  const seconds = (frame: number) => Math.floor((frame * 1000) / a.sampleRate) / 1000;
  const time = (frame: number) => seconds(frame).toLocaleString(locale, { minimumFractionDigits: 3 });
  const common = Math.min(a.length, b.length);
  const first = Array.isArray(result) ? (result[0]?.frame ?? (equalLength ? undefined : common)) : undefined;
  const summary = (
    <div className="space-y-1 rounded-lg bg-muted px-3 py-2 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums">
        <strong className="font-medium">{m.asset_media_pair_title({}, o)}</strong>
        {result === undefined ? (
          <span>{m.asset_media_pair_loading({}, o)}</span>
        ) : result === 'error' ? (
          <span>{m.asset_media_pair_error({}, o)}</span>
        ) : result === 'layout' ? (
          <span>{m.asset_media_pair_layout({ pane: stereo ? 'B' : 'A' }, o)}</span>
        ) : (
          <>
            {result.length === 0 && (
              <span>{equalLength ? m.asset_media_pair_match({}, o) : m.asset_media_pair_prefix({}, o)}</span>
            )}
            {result.map(({ channel, frame }) => (
              <span key={channel}>
                {m.asset_media_pair_first(
                  { channel: sides[channel]!, seconds: time(frame), frame: (frame + 1).toLocaleString(locale) },
                  o,
                )}
              </span>
            ))}
            {equalLength && stereo && result.length === 1 && (
              <span>{m.asset_media_pair_same_side({ channel: sides[1 - result[0]!.channel]! }, o)}</span>
            )}
            {!equalLength && (
              <span>
                {m.asset_media_pair_extra(
                  {
                    pane: a.length > b.length ? 'A' : 'B',
                    count: Math.abs(a.length - b.length).toLocaleString(locale),
                    seconds: time(common),
                  },
                  o,
                )}
              </span>
            )}
          </>
        )}
      </div>
      <p className="text-xs text-muted-foreground">{m.asset_media_pair_scope({}, o)}</p>
    </div>
  );
  return { ...panes, summary, cue: first === undefined ? undefined : seconds(first) };
}
