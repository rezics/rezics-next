import type { Locale } from '../paraglide/runtime.js';

export const bookReleaseCopy = {
  en: {
    next: 'Next release',
    replaces: 'Different from the current release',
    same: 'Same version as the current release',
    added: 'New to this release',
    removed: 'Left out of the next release',
    choose:
      'Select every chapter to include. This publishes the versions in the table of contents, even when you have newer drafts.',
    compare: 'Compare versions',
    replaced: 'The change was accepted, but another release is current. Reopen the book to check what readers can see.',
    interrupted: 'This change may already be live. Keep this page open and retry to check the result.',
  },
  'zh-Hant': {
    next: '下次發布',
    replaces: '與已發布的版本不同',
    same: '與目前發布的版本相同',
    added: '新增至本次發布',
    removed: '將從目錄移除',
    choose: '選取要讓讀者看見的所有章節。較新的私人草稿須在目錄選用後才能發布。',
    compare: '比較版本',
    replaced: '變更已獲確認，但目前是另一個發布版本。請重新開啟本書，確認讀者能看到的內容。',
    interrupted: '這項變更可能已生效。請保持頁面開啟並重試以確認結果。',
  },
  'zh-Hans': {
    next: '下次发布',
    replaces: '与已发布的版本不同',
    same: '与当前发布的版本相同',
    added: '新增至本次发布',
    removed: '将从目录移除',
    choose: '选择要让读者看到的所有章节。较新的私人草稿须在目录中选用后才能发布。',
    compare: '比较版本',
    replaced: '更改已确认，但当前是另一个发布版本。请重新打开本书，确认读者能看到的内容。',
    interrupted: '此更改可能已生效。请保持页面打开并重试以确认结果。',
  },
  ja: {
    next: '次の公開版',
    replaces: '公開中の版と異なります',
    same: '現在の公開版と同じ版',
    added: '新たに公開',
    removed: '目次から外れる章',
    choose: '読者に表示する章をすべて選んでください。新しい下書きは目次で選ぶまで非公開です。',
    compare: '版を比較',
    replaced:
      '変更は受け付けられましたが、現在の公開版は別の版です。本を開き直し、読者に表示される内容を確認してください。',
    interrupted: '変更はすでに反映された可能性があります。このページを開いたまま再試行して結果を確認してください。',
  },
  ko: {
    next: '다음 공개본',
    replaces: '현재 공개본과 다른 버전',
    same: '현재 공개본과 같은 버전',
    added: '새로 공개',
    removed: '목차에서 빠질 장',
    choose:
      '독자에게 보여 줄 장을 모두 선택하세요. 더 최근의 비공개 초안은 목차에서 선택하기 전까지 공개되지 않습니다.',
    compare: '버전 비교',
    replaced:
      '변경 사항이 접수되었지만 현재 공개본은 다른 버전입니다. 책을 다시 열어 독자에게 보이는 내용을 확인하세요.',
    interrupted: '이미 변경되었을 수 있습니다. 이 페이지를 열어 둔 채 다시 시도하여 결과를 확인하세요.',
  },
  de: {
    next: 'Nächste Ausgabe',
    replaces: 'Andere Fassung als in der aktuellen Ausgabe',
    same: 'Gleiche Fassung wie in der aktuellen Ausgabe',
    added: 'Neu in dieser Ausgabe',
    removed: 'Entfällt im Inhaltsverzeichnis',
    choose:
      'Wähle alle Kapitel für die Leserschaft aus. Neuere Entwürfe bleiben privat, bis du sie im Inhaltsverzeichnis auswählst.',
    compare: 'Fassungen vergleichen',
    replaced:
      'Die Änderung wurde angenommen, aber jetzt gilt eine andere Ausgabe. Öffne das Buch erneut und prüfe, was die Leser sehen können.',
    interrupted:
      'Die Änderung ist möglicherweise schon sichtbar. Lass die Seite offen und versuche es erneut, um das Ergebnis zu prüfen.',
  },
  fr: {
    next: 'Prochaine édition',
    replaces: 'Version différente de l’édition actuelle',
    same: 'Même version que dans l’édition actuelle',
    added: 'Ajout à cette édition',
    removed: 'Retrait du sommaire',
    choose:
      'Sélectionnez tous les chapitres à montrer aux lecteurs. Un brouillon plus récent reste privé tant qu’il n’est pas choisi dans le sommaire.',
    compare: 'Comparer les versions',
    replaced:
      'La modification a été acceptée, mais une autre édition est en vigueur. Rouvrez le livre pour vérifier ce que les lecteurs peuvent voir.',
    interrupted:
      'La modification est peut-être déjà en ligne. Gardez cette page ouverte et réessayez pour vérifier le résultat.',
  },
  es: {
    next: 'Próxima edición',
    replaces: 'Versión distinta de la edición actual',
    same: 'Misma versión que en la edición actual',
    added: 'Nuevo en esta edición',
    removed: 'Se retira del índice',
    choose:
      'Selecciona todos los capítulos que verán los lectores. Los borradores más recientes seguirán siendo privados hasta que los elijas en el índice.',
    compare: 'Comparar versiones',
    replaced:
      'Se aceptó el cambio, pero ahora hay otra edición vigente. Vuelve a abrir el libro para comprobar qué pueden ver los lectores.',
    interrupted:
      'Es posible que el cambio ya esté visible. Mantén abierta esta página y vuelve a intentarlo para comprobar el resultado.',
  },
} satisfies Record<Locale, Record<string, string>>;
