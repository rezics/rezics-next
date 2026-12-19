import { youtubeEmbedOrigin } from './gallery-video';

/** The public IFrame Player API methods used by our controls. */
export type YouTubePlayback = {
  playVideo(): void;
  pauseVideo(): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  isMuted(): boolean;
  mute(): void;
  unMute(): void;
  getVolume(): number;
  setVolume(volume: number): void;
  destroy(): void;
};
type YouTubeApi = {
  Player: new (
    frame: HTMLIFrameElement,
    options: {
      events: {
        onReady(event: { target: YouTubePlayback }): void;
        onError(): void;
        onStateChange(): void;
      };
    },
  ) => YouTubePlayback;
};

let loading: Promise<YouTubeApi> | undefined;
function loadPlayerApi() {
  const host = window as Window & { YT?: YouTubeApi; onYouTubeIframeAPIReady?: () => void };
  if (host.YT?.Player) return Promise.resolve(host.YT);
  if (loading) return loading;
  const pending = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement('script');
    const previous = host.onYouTubeIframeAPIReady;
    const finish = () => {
      window.clearTimeout(timeout);
      if (host.onYouTubeIframeAPIReady === ready) {
        if (previous) host.onYouTubeIframeAPIReady = previous;
        else delete host.onYouTubeIframeAPIReady;
      }
      if (host.YT?.Player) resolve(host.YT);
      else {
        script.remove();
        reject(new Error('The YouTube IFrame API is unavailable.'));
      }
    };
    const ready = () => {
      finish();
      previous?.();
    };
    const timeout = window.setTimeout(finish, 8_000);
    host.onYouTubeIframeAPIReady = ready;
    script.async = true;
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = finish;
    document.head.append(script);
  });
  loading = pending;
  void pending.catch(() => {
    loading = undefined;
  });
  return pending;
}

export type VideoStatus = 'loading' | 'native' | 'failed' | 'ready';

/** The API owns the iframe's lifetime. The surrounding React tree owns only its empty host. */
export function mountYouTube(
  host: HTMLElement,
  src: string,
  title: string,
  cue: { seconds: number } | undefined,
  onStatus: (status: VideoStatus, player?: YouTubePlayback) => void,
  onChange: () => void,
) {
  let retired = false;
  let player: YouTubePlayback | undefined;
  let ready = false;
  const frame = document.createElement('iframe');
  const embed = new URL(src);
  if (cue && cue.seconds > 0) embed.searchParams.set('start', String(cue.seconds));
  frame.src = embed.href;
  frame.title = title;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-presentation');
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  frame.className = 'size-full border-0';
  const fail = () => {
    if (!retired) onStatus('failed');
  };
  const blocked = (event: SecurityPolicyViolationEvent) => {
    if (
      event.effectiveDirective === 'frame-src' &&
      (event.blockedURI === youtubeEmbedOrigin || event.blockedURI.startsWith(`${youtubeEmbedOrigin}/`))
    )
      fail();
  };
  const deadline = window.setTimeout(fail, 12_000);
  frame.addEventListener('error', fail);
  window.addEventListener('securitypolicyviolation', blocked);
  host.replaceChildren(frame);
  void loadPlayerApi()
    .then((api) => {
      if (retired) return;
      player = new api.Player(frame, {
        events: {
          onReady({ target }) {
            if (retired) return;
            window.clearTimeout(deadline);
            ready = true;
            onStatus('ready', target);
          },
          onError: fail,
          onStateChange() {
            if (!retired) onChange();
          },
        },
      });
    })
    .catch(() => {
      if (retired) return;
      // A blocked API script should leave an operable native player.
      const native = new URL(embed.href);
      native.searchParams.delete('controls');
      native.searchParams.delete('enablejsapi');
      frame.addEventListener(
        'load',
        () => {
          window.clearTimeout(deadline);
          if (!retired) onStatus('native');
        },
        { once: true },
      );
      frame.src = native.href;
    });
  return () => {
    retired = true;
    window.clearTimeout(deadline);
    window.removeEventListener('securitypolicyviolation', blocked);
    frame.removeEventListener('error', fail);
    if (cue && ready && player) {
      const state = player.getPlayerState();
      if (state === 0) cue.seconds = 0;
      else if (state > 0 && state !== 5) cue.seconds = Math.floor(player.getCurrentTime() || 0);
    }
    player?.destroy();
    frame.remove();
  };
}
