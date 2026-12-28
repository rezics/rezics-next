const english = {
  heading: 'Accepted answer',
  open: 'Open accepted reply',
  version: 'The link opens the version that was accepted, even if the reply has since changed.',
};
const copy: Readonly<Record<string, typeof english>> = {
  'zh-Hant': {
    heading: '已採納的回答',
    open: '開啟已採納的回覆',
    version: '連結會開啟回覆獲採納時的版本，即使之後有過編輯。',
  },
  'zh-Hans': {
    heading: '已采纳的回答',
    open: '打开已采纳的回复',
    version: '链接会打开回复被采纳时的版本，即使之后有过编辑。',
  },
  ja: {
    heading: '採用された回答',
    open: '採用された返信を開く',
    version: '返信が後から編集されても、リンク先には採用時の内容が表示されます。',
  },
  ko: {
    heading: '채택된 답변',
    open: '채택된 답글 열기',
    version: '답글이 나중에 수정되어도 링크를 열면 채택 당시의 내용이 표시됩니다.',
  },
  de: {
    heading: 'Akzeptierte Antwort',
    open: 'Akzeptierte Antwort öffnen',
    version: 'Der Link öffnet die akzeptierte Version, auch wenn die Antwort später bearbeitet wurde.',
  },
  fr: {
    heading: 'Réponse acceptée',
    open: 'Ouvrir la réponse acceptée',
    version: 'Le lien ouvre la version acceptée, même si la réponse a été modifiée depuis.',
  },
  es: {
    heading: 'Respuesta aceptada',
    open: 'Abrir la respuesta aceptada',
    version: 'El enlace abre la versión aceptada, aunque la respuesta se haya editado después.',
  },
};

export function acceptedAnswerLabels(locale: string): Readonly<typeof english> {
  return copy[locale] ?? english;
}
