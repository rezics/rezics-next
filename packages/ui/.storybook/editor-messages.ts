import { readFileSync } from 'node:fs';
import { uiLocales } from '../src/i18n/copy.ts';

// The standalone UI catalogue has no Web runtime. Include only the editor's message templates.
export function editorMessages() {
  return Object.fromEntries(
    uiLocales.map((locale) => {
      const file = new URL(`../../../apps/web/messages/${locale}.json`, import.meta.url);
      const messages: Record<string, string> = JSON.parse(readFileSync(file, 'utf8'));
      const copy: Record<'labels' | 'preferencesLabels' | 'workbenchLabels' | 'emoji', Record<string, string>> = {
        labels: {},
        preferencesLabels: {},
        workbenchLabels: {},
        emoji: {},
      };
      for (const [id, value] of Object.entries(messages)) {
        if (!id.startsWith('editor_')) continue;
        const key = id.slice('editor_'.length);
        const prefix = /^(behavior|formatting|media|table|preferences|workbench|emoji)_/.exec(key);
        const field = key.slice(prefix?.[0].length ?? 0);
        const group = prefix?.[1];
        const target =
          group === 'preferences'
            ? copy.preferencesLabels
            : group === 'workbench'
              ? copy.workbenchLabels
              : group === 'emoji'
                ? copy.emoji
                : copy.labels;
        const name = field === 'double_circle' ? 'double-circle' : field.replace(/_(\w)/g, (_, c) => c.toUpperCase());
        target[name] = value;
      }
      return [locale, copy];
    }),
  );
}
