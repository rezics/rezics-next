import type { CSSProperties } from 'react';
import type { BlogThemeSettings } from '@rezics/blog';

const paper = { background: '#fbf8f1', foreground: '#29241e' };
const white = { background: '#ffffff', foreground: '#17191e' };
const ink = { background: '#191b20', foreground: '#f1f2f4' };

function rgb(hex: string) {
  return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
}

function luminance(values: number[]) {
  const linear = values.map((n) => n / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return linear[0]! * 0.2126 + linear[1]! * 0.7152 + linear[2]! * 0.0722;
}

/** Keep the chosen accent for ornaments. For small text, move it toward the ink until it reads on the paper. */
function linkColor(accent: string, colors: typeof white) {
  const base = luminance(rgb(colors.background));
  const fg = rgb(colors.foreground);
  const chosen = rgb(accent);
  for (let step = 0; step <= 20; step++) {
    const channels = chosen.map((n, i) => Math.round(n + ((fg[i]! - n) * step) / 20));
    const light = luminance(channels);
    if ((Math.max(base, light) + 0.05) / (Math.min(base, light) + 0.05) >= 5.5)
      return 'rgb(' + channels.join(' ') + ')';
  }
  return colors.foreground;
}

export function palette({ surface, accent }: BlogThemeSettings): CSSProperties {
  const colors = surface === 'paper' ? paper : surface === 'ink' ? ink : white;
  const scheme = (light: string, dark: string) =>
    surface === 'auto' ? 'light-dark(' + light + ', ' + dark + ')' : light;
  return {
    colorScheme: surface === 'auto' ? 'light dark' : surface === 'ink' ? 'dark' : 'light',
    '--blog-accent': accent,
    '--background': scheme(colors.background, ink.background),
    '--foreground': scheme(colors.foreground, ink.foreground),
    '--destination': scheme(linkColor(accent, colors), linkColor(accent, ink)),
  } as CSSProperties;
}
