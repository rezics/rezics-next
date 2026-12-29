import { lazy, Suspense, useMemo, useState } from 'react';
import type { Locale } from '../../paraglide/runtime';
import { useOperation } from '../application';
import { useRecoveryLifetime } from '../recovery-lifetime';

const SavedStories = lazy(async () => {
  const [{ SavedStories }, { savedStories }] = await Promise.all([
    import('../../narrata/saved-stories'),
    import('../../narrata/reader-client'),
  ]);
  return {
    default: function EditionWindow({
      scope,
      locale,
      preview,
      linked,
    }: {
      scope: ReturnType<typeof useRecoveryLifetime>;
      locale: Locale;
      preview: boolean;
      linked: boolean;
    }) {
      const source = useMemo(
        () =>
          savedStories(
            {
              subject: scope.subject!,
              csrfToken: scope.csrfToken!,
            },
            locale,
            preview,
          ),
        [scope, locale, preview],
      );
      return (
        <SavedStories
          current={scope.current}
          onRetire={scope.onRetire}
          source={source}
          locale={locale}
          preview={preview}
          linked={linked}
        />
      );
    },
  };
});

export function InteractiveReading({
  locale,
  preview = false,
  linked = false,
}: {
  locale: Locale;
  preview?: boolean;
  linked?: boolean;
}) {
  const admitted = useOperation('gamebook_progress.list');
  const scope = useRecoveryLifetime(preview ? 'library' : 'continue', locale);
  const [owner, setOwner] = useState({ scope, episode: 0 });
  if (owner.scope !== scope) {
    setOwner({ scope, episode: owner.episode + 1 });
    return null;
  }
  if (!admitted || !scope.subject || !scope.csrfToken) return null;
  return (
    <Suspense fallback={null}>
      <SavedStories key={owner.episode} scope={scope} locale={locale} preview={preview} linked={linked} />
    </Suspense>
  );
}
