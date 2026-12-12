import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useState } from 'react';
import { m } from '../paraglide/messages.js';
import { locales } from '../paraglide/runtime.js';

const labels = {
  en: {
    title: 'Question and answer links',
    question: 'Question as displayed',
    answer: 'Answer as accepted',
    note: 'The question may have been different when the answer was accepted.',
    copyAnswer: 'Copy link to accepted version',
    copy: 'Copy both links',
    copied: 'Both links copied.',
    manual: 'Copy failed. Select and copy the text above.',
  },
  'zh-Hant': {
    title: '問題與回答連結',
    question: '問題（目前顯示的版本）',
    answer: '回答（獲採納時的版本）',
    note: '回答獲採納時，問題的內容可能與目前顯示的不同。',
    copyAnswer: '複製獲採納版本的連結',
    copy: '複製兩個連結',
    copied: '已複製兩個連結。',
    manual: '複製失敗。請選取上方文字並手動複製。',
  },
  'zh-Hans': {
    title: '问题与回答链接',
    question: '问题（当前显示的版本）',
    answer: '回答（被采纳时的版本）',
    note: '回答被采纳时，问题的内容可能与当前显示的不同。',
    copyAnswer: '复制被采纳版本的链接',
    copy: '复制两个链接',
    copied: '已复制两个链接。',
    manual: '复制失败。请选中上方文字并手动复制。',
  },
  ja: {
    title: '質問と回答のリンク',
    question: '質問（現在表示中の版）',
    answer: '回答（採用時の版）',
    note: '回答の採用時には、質問の内容が現在と異なっていた可能性があります。',
    copyAnswer: '採用された版のリンクをコピー',
    copy: '両方のリンクをコピー',
    copied: '両方のリンクをコピーしました。',
    manual: 'コピーできませんでした。上のテキストを選択してコピーしてください。',
  },
  ko: {
    title: '질문 및 답변 링크',
    question: '질문(현재 표시된 버전)',
    answer: '답변(채택 당시 버전)',
    note: '답변이 채택될 당시에는 질문 내용이 지금과 달랐을 수 있습니다.',
    copyAnswer: '채택 당시 버전의 링크 복사',
    copy: '두 링크 복사',
    copied: '두 링크를 복사했습니다.',
    manual: '복사하지 못했습니다. 위 텍스트를 선택하여 복사하세요.',
  },
  de: {
    title: 'Links zu Frage und Antwort',
    question: 'Frage in der angezeigten Fassung',
    answer: 'Antwort in der akzeptierten Fassung',
    note: 'Als die Antwort akzeptiert wurde, kann die Frage anders gelautet haben.',
    copyAnswer: 'Link zur akzeptierten Version kopieren',
    copy: 'Beide Links kopieren',
    copied: 'Beide Links kopiert.',
    manual: 'Kopieren fehlgeschlagen. Bitte den Text oben markieren und kopieren.',
  },
  fr: {
    title: 'Liens vers la question et la réponse',
    question: 'Question dans sa version affichée',
    answer: 'Réponse dans sa version acceptée',
    note: 'La question pouvait être différente au moment de l’acceptation de la réponse.',
    copyAnswer: 'Copier le lien vers la version acceptée',
    copy: 'Copier les deux liens',
    copied: 'Les deux liens ont été copiés.',
    manual: 'Échec de la copie. Sélectionnez et copiez le texte ci-dessus.',
  },
  es: {
    title: 'Enlaces a la pregunta y la respuesta',
    question: 'Pregunta en la versión mostrada',
    answer: 'Respuesta en la versión aceptada',
    note: 'La pregunta podía ser distinta cuando se aceptó la respuesta.',
    copyAnswer: 'Copiar enlace a la versión aceptada',
    copy: 'Copiar ambos enlaces',
    copied: 'Se han copiado ambos enlaces.',
    manual: 'No se pudo copiar. Selecciona y copia el texto de arriba.',
  },
} satisfies Record<(typeof locales)[number], Record<string, string>>;

type Links = { question: string | undefined; answer: string; isCurrent: () => boolean };

export function AcceptedAnswerLinks({ locale, ...links }: Links & { locale: string }) {
  // Keep the guard from the visit that opened the disclosure, even if a new reader sees the same URLs.
  const [visit, setVisit] = useState<(() => boolean) | null>(null);
  const isCurrent = () => Boolean(visit?.() && links.isCurrent());
  const open = isCurrent();
  const language = locales.find((value) => value === locale) ?? 'en';
  const text = labels[language];
  return (
    <details
      className="text-sm"
      open={open}
      onToggle={(event) => {
        const current = event.currentTarget.open && links.isCurrent() ? links.isCurrent : null;
        setVisit(() => current);
      }}
    >
      <summary className="w-fit cursor-pointer py-2 font-medium">
        {links.question ? text.title : m.post_references_revision_link({}, { locale: language })}
      </summary>
      {open ? <LinkOptions {...links} locale={language} isCurrent={isCurrent} /> : null}
    </details>
  );
}

// Mount only after disclosure so the origin comes from this tab, never from the route search or a return token.
function LinkOptions({ question, answer, isCurrent, locale }: Links & { locale: keyof typeof labels }) {
  const [result, setResult] = useState<'pending' | 'copied' | 'manual' | null>(null);
  const [both, setBoth] = useState(!!question);
  const text = labels[locale];
  const origin = window.location.origin;
  const answerUrl = origin + answer;
  const pair = question
    ? [text.question + ' — ' + origin + question, text.answer + ' — ' + answerUrl].join('\n')
    : null;

  async function copy(value: string) {
    if (!isCurrent() || result === 'pending') return;
    setBoth(value === pair);
    setResult('pending');
    try {
      await navigator.clipboard.writeText(value);
      if (isCurrent()) setResult('copied');
    } catch {
      if (isCurrent()) setResult('manual');
    }
  }

  function copyButton(label: string, value: string) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-auto min-h-9 max-w-full whitespace-normal pointer-coarse:min-h-11"
        disabled={result === 'pending'}
        onClick={() => void copy(value)}
      >
        {label}
      </Button>
    );
  }

  return (
    <div className="min-w-0 space-y-2">
      {question ? (
        <>
          <p className="text-muted-foreground">{text.note}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 underline-offset-4">
            <a className="py-2 underline" href={question}>
              {text.question}
            </a>
            <a className="py-2 underline" href={answer}>
              {text.answer}
            </a>
          </div>
        </>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {copyButton(text.copyAnswer, answerUrl)}
        {pair ? copyButton(text.copy, pair) : null}
      </div>
      <Textarea
        readOnly
        rows={both ? 6 : 3}
        aria-label={both ? text.title : text.answer}
        value={both && pair ? pair : answerUrl}
        className="select-text break-all"
        onFocus={(event) => event.currentTarget.select()}
      />
      <p role="status">
        {result === 'copied' ? (both ? text.copied : m.board_feed_link_copied({}, { locale })) : null}
        {result === 'manual' ? text.manual : null}
      </p>
    </div>
  );
}
