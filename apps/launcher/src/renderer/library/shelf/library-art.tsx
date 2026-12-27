import { useId } from 'react';
import { FloatingValley } from './library-art-valley';
import { CloudFleet, LastTrain, NightFlight, NorthCape, Ridgeline, Starfall } from './library-art-scenes';

type LibraryArtProps = {
  seed: string;
  kind: 'minecraft' | 'local' | 'visual-novel' | 'favorites' | 'collection';
  compact?: boolean;
};

// Zenith, sky, horizon, distant hills, middle ground, silhouette, accent, light.
type Palette = readonly [string, string, string, string, string, string, string, string];

const scenes = {
  valley: {
    paint: FloatingValley,
    palettes: [
      ['#1663ad', '#57cfe0', '#ffda81', '#679faf', '#28596a', '#0b2836', '#5fbd51', '#e0fb70'],
      ['#6737a1', '#ff8776', '#ffe485', '#b06181', '#593664', '#251937', '#d47732', '#ffce48'],
      ['#091745', '#167799', '#a2ffe0', '#397099', '#274171', '#101641', '#27a994', '#a8ffad'],
    ],
  },
  flight: {
    paint: NightFlight,
    palettes: [
      ['#090e33', '#453287', '#fb685e', '#ad4466', '#432254', '#120f30', '#e34059', '#ffca7d'],
      ['#080d34', '#133668', '#53b9b3', '#23648d', '#1d3262', '#0a1133', '#26b7ce', '#baffd6'],
      ['#230a36', '#782779', '#ff996c', '#b04256', '#631741', '#200a2e', '#f95435', '#ffe4a1'],
    ],
  },
  cape: {
    paint: NorthCape,
    palettes: [
      ['#0a2849', '#287e9e', '#f8cb8c', '#569eae', '#195476', '#0b233d', '#e55037', '#fff1bf'],
      ['#3a1a62', '#ce4773', '#ffb875', '#b15f83', '#4c305d', '#221434', '#e44e43', '#ffefb0'],
      ['#0b1b3e', '#184479', '#70dee1', '#346e98', '#1a3a65', '#0d1936', '#f59642', '#fff1cf'],
    ],
  },
  ridge: {
    paint: Ridgeline,
    palettes: [
      ['#a53537', '#fc7544', '#ffda76', '#d55137', '#7c2034', '#290f25', '#ff432b', '#fff2bc'],
      ['#114477', '#289a9b', '#fff6be', '#318489', '#184961', '#061d35', '#ff623e', '#fff4c5'],
      ['#422771', '#b35292', '#ffae88', '#ac567e', '#48315e', '#180e32', '#fb7042', '#ffdfae'],
    ],
  },
  train: {
    paint: LastTrain,
    palettes: [
      ['#303395', '#e371a3', '#ffcc9d', '#a95c93', '#623d80', '#211943', '#f94f79', '#fff1c7'],
      ['#10215b', '#2e77c9', '#88f8ef', '#4673ad', '#2a3b81', '#131539', '#ef5886', '#fff3c2'],
      ['#753463', '#f16365', '#ffd694', '#c65172', '#622755', '#2e133c', '#ff8664', '#fff4cc'],
    ],
  },
  fleet: {
    paint: CloudFleet,
    palettes: [
      ['#03479b', '#52bfe9', '#fff6ba', '#57adc5', '#2b729a', '#123058', '#f04f32', '#fff2a3'],
      ['#541578', '#f46d75', '#ffce75', '#c35c78', '#723766', '#2c103f', '#ff461b', '#ffeaad'],
      ['#081a46', '#134e80', '#91e2ce', '#3269a1', '#213e77', '#131432', '#ee5935', '#fff28e'],
    ],
  },
  star: {
    paint: Starfall,
    palettes: [
      ['#170d3a', '#772e82', '#ff8764', '#bc5474', '#592354', '#220f39', '#f38530', '#fff19b'],
      ['#0e1548', '#3236a8', '#ff7d99', '#8e58ae', '#432664', '#180d3b', '#ff984b', '#fff9bc'],
      ['#071636', '#114a7d', '#3dc8be', '#337192', '#1c3967', '#0d1033', '#ffa92f', '#fff8a4'],
    ],
  },
} as const satisfies Record<
  string,
  { paint: (props: ArtScene) => React.ReactNode; palettes: [Palette, Palette, Palette] }
>;

export type ArtScene = {
  id: string;
  distant: string;
  mid: string;
  ink: string;
  accent: string;
  light: string;
  compact: boolean;
};

function illustration(kind: LibraryArtProps['kind'], hash: number) {
  switch (kind) {
    case 'minecraft':
      return scenes.valley;
    case 'visual-novel':
      return [scenes.train, scenes.cape, scenes.fleet, scenes.star][hash % 4]!;
    case 'favorites':
      return scenes.star;
    case 'collection':
      return scenes.fleet;
    case 'local':
      return [scenes.flight, scenes.cape, scenes.ridge, scenes.fleet, scenes.star][hash % 5]!;
  }
}

export function LibraryArt({ seed, kind, compact = false }: LibraryArtProps) {
  const id = useId();
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619) >>> 0;
  // Mix the high bits before choosing a scene. Names with a shared suffix otherwise cluster.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  hash = (hash ^ (hash >>> 16)) >>> 0;
  const { paint: Paint, palettes } = illustration(kind, hash);
  const [zenith, sky, horizon, distant, mid, ink, accent, light] = palettes[(hash >>> 8) % palettes.length]!;
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 240 360"
      preserveAspectRatio="xMidYMid slice"
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        objectFit: 'cover',
        filter: 'hue-rotate(' + (((hash >>> 18) % 31) - 15) + 'deg)',
        pointerEvents: 'none',
      }}
    >
      <defs>
        <linearGradient id={id + 'sky'} x2="0" y2="1">
          <stop stopColor={zenith} />
          <stop offset=".42" stopColor={sky} />
          <stop offset=".65" stopColor={horizon} />
          <stop offset="1" stopColor={ink} />
        </linearGradient>
        {!compact && (
          <>
            <linearGradient id={id + 'shade'} x2="0" y2="1">
              <stop stopColor={distant} />
              <stop offset="1" stopColor={mid} />
            </linearGradient>
            <linearGradient id={id + 'glint'} x1="0" y1="0" x2=".32" y2=".9">
              <stop stopColor={light} />
              <stop offset="1" stopColor={accent} />
            </linearGradient>
            <radialGradient id={id + 'glow'}>
              <stop stopColor={light} stopOpacity=".79" />
              <stop offset="1" stopColor={light} stopOpacity="0" />
            </radialGradient>
          </>
        )}
      </defs>
      <path fill={`url(#${id}sky)`} d="M0 0H240V360H0Z" />
      <g transform={hash & 0x8000000 ? 'translate(240) scale(-1 1)' : undefined}>
        <Paint {...{ id, distant, mid, ink, accent, light, compact }} />
      </g>
    </svg>
  );
}
