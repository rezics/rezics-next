import { youtubeEmbedOrigin } from './gallery-video';

type YouTubePlayback = {
  getCurrentTime(): number;
  getPlayerState(): number;
  pauseVideo(): void;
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

/** Native controls keep provider captions, playback settings and accessibility available,
 * including when the optional API script fails. An autoplay block still leaves a Play button. */
export function mountYouTube(
  host: HTMLElement,
  src: string,
  title: string,
  ready: () => void,
  fault: () => void,
  position: (seconds: number) => void,
) {
  let retired = false;
  let player: YouTubePlayback | undefined;
  const frame = document.createElement('iframe');
  frame.src = src;
  frame.title = title;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.sandbox.add('allow-scripts', 'allow-same-origin', 'allow-presentation');
  frame.allow = 'encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  frame.className = 'size-full border-0';
  function fail() {
    if (!retired) fault();
  }
  const blocked = (event: SecurityPolicyViolationEvent) => {
    if (
      event.effectiveDirective === 'frame-src' &&
      (event.blockedURI === youtubeEmbedOrigin || event.blockedURI.startsWith(`${youtubeEmbedOrigin}/`))
    )
      fail();
  };
  const deadline = window.setTimeout(fail, 12_000);
  const loaded = () => {
    if (retired) return;
    window.clearTimeout(deadline);
    ready();
  };
  let frameReady = false;
  let native = false;
  frame.onload = () => {
    frameReady = true;
    if (native) loaded();
  };
  frame.onerror = fail;
  const pause = () => {
    if (document.hidden) player?.pauseVideo?.();
  };
  document.addEventListener('visibilitychange', pause);
  window.addEventListener('securitypolicyviolation', blocked);
  host.replaceChildren(frame);
  void loadPlayerApi()
    .then((api) => {
      if (retired) return;
      player = new api.Player(frame, {
        events: {
          onReady: loaded,
          onError: fail,
          onStateChange() {
            if (!retired && player) position(player.getPlayerState() === 0 ? 0 : player.getCurrentTime());
          },
        },
      });
    })
    .catch(() => {
      native = true;
      if (frameReady) loaded();
    });
  return () => {
    retired = true;
    window.clearTimeout(deadline);
    window.removeEventListener('securitypolicyviolation', blocked);
    document.removeEventListener('visibilitychange', pause);
    frame.onerror = frame.onload = null;
    player?.destroy();
    frame.remove();
  };
}
