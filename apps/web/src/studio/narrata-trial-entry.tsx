import { Play } from 'lucide-react';
import { createContext, useContext } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { Locale } from '../paraglide/runtime.js';

export const TrialContext = createContext<{
  locale: Locale;
  fromChoice: (markerId: string) => void;
  outlineChanged: (revisionId: string) => void;
} | null>(null);

const ignore = () => {};
export function useTrialOutlineChanged() {
  return useContext(TrialContext)?.outlineChanged ?? ignore;
}

const label: Record<Locale, string> = {
  en: 'Try this choice',
  'zh-Hans': '试选此处',
  'zh-Hant': '試選此處',
  ja: 'この選択を試す',
  ko: '이 선택지 체험',
  de: 'Auswahl testen',
  fr: 'Essayer ce choix',
  es: 'Probar esta decisión',
};

export function TryChoice({ markerId }: { markerId: string }) {
  const trial = useContext(TrialContext);
  if (!trial) return null;
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className="ui-control-sm"
      aria-haspopup="dialog"
      onClick={() => trial.fromChoice(markerId)}
    >
      <Play aria-hidden />
      {label[trial.locale]}
    </Button>
  );
}
