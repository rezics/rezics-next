import { LocaleProvider, useLocale } from '@rezics/ui/locale';
import { Button } from '@rezics/ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@rezics/ui/shadcn/dropdown-menu';
import { Check, Languages } from 'lucide-react';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { gameText, useGameText } from './game-text';

const languages = { auto: '', en: 'English', 'zh-Hans': '简体中文', 'zh-Hant': '繁體中文' };
type Language = keyof typeof languages;
const key = 'rezics.library.language';
const Preferences = createContext<{ choice: Language; set: (next: Language) => void; temporary: boolean } | null>(null);

function saved(): Language {
  try {
    const value = window.localStorage.getItem(key);
    if (value && Object.hasOwn(languages, value)) return value as Language;
  } catch {
    // A locked profile can still follow the shared locale.
  }
  return 'auto';
}

export function LibraryLanguage({ children }: { children: ReactNode }) {
  const inherited = useLocale().locale;
  const [choice, select] = useState(saved);
  const [temporary, setTemporary] = useState(false);
  const locale = choice === 'auto' ? gameText(inherited)('en', 'zh-Hans', 'zh-Hant') : choice;
  function set(next: Language) {
    select(next);
    try {
      window.localStorage.setItem(key, next);
      setTemporary(false);
    } catch {
      setTemporary(true);
    }
  }
  useEffect(() => {
    const documentRoot = document.documentElement;
    const prior = documentRoot.lang;
    documentRoot.lang = locale;
    return () => {
      documentRoot.lang = prior;
    };
  }, [locale]);
  return (
    <LocaleProvider locale={locale}>
      <Preferences value={{ choice, set, temporary }}>{children}</Preferences>
    </LocaleProvider>
  );
}

export function LanguageMenu() {
  const preference = useContext(Preferences);
  const t = useGameText();
  if (!preference) return null;
  const label = t('Language', '语言', '語言');
  return (
    <div className="grid justify-items-start gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-label={label} />}>
          <Languages aria-hidden="true" />
          {label}
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {(Object.keys(languages) as Language[]).map((option) => (
            <DropdownMenuItem
              key={option}
              onClick={() => preference.set(option)}
              lang={option === 'auto' ? undefined : option}
            >
              {languages[option] || t('Follow app or system', '跟随应用或系统', '跟隨應用程式或系統')}
              {option === preference.choice && <Check aria-label={t('Selected', '已选择', '已選擇')} />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {preference.temporary && (
        <span role="status">
          {t('Language applies to this window only.', '语言仅在此窗口生效。', '語言僅在此視窗生效。')}
        </span>
      )}
    </div>
  );
}
