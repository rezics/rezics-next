import type { Locale } from '../paraglide/runtime.js';

export const bookReleaseCopy = {
  en: {
    next: 'Next release',
    one: 'Add or correct one chapter. All other chapters keep their public versions.',
    position: 'Choose a part or insert before another chapter',
    whole: 'Replace the table of contents',
    selection:
      'Checked chapters use the versions in the draft outline, including any corrections selected there. Unchecked chapters leave the next release.',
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
    one: '新增或修正一章，其他章節維持目前的公開版本。',
    position: '選擇分部或插在其他章節之前',
    whole: '替換整份目錄',
    selection: '勾選的章節將採用草稿目錄中的版本，包含已選用的修正。未勾選的章節會從下次發布的目錄中移除。',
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
    one: '新增或修正一章，其他章节保留当前公开的版本。',
    position: '选择分部或插在其他章节之前',
    whole: '替换整份目录',
    selection: '勾选的章节将使用草稿目录中的版本，包括已选用的修正。未勾选的章节会从下次发布的目录中移除。',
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
    one: '一章だけを追加または修正します。他の章の公開版は変わりません。',
    position: '部を選ぶか、別の章の前に挿入する',
    whole: '目次全体を差し替える',
    selection: '選んだ章は下書きの目次で指定した修正も含めて公開されます。選ばなかった章は次の公開版から外れます。',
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
    one: '한 장만 추가하거나 수정합니다. 다른 장은 현재 공개된 버전을 유지합니다.',
    position: '부를 선택하거나 다른 장 앞에 삽입',
    whole: '전체 목차 교체',
    selection:
      '선택한 장은 초안 목차에서 지정한 수정 사항까지 포함해 공개됩니다. 선택하지 않은 장은 다음 공개본에서 빠집니다.',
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
    one: 'Füge ein Kapitel hinzu oder korrigiere es. Alle anderen Kapitel behalten ihre veröffentlichte Fassung.',
    position: 'Teil wählen oder vor einem anderen Kapitel einfügen',
    whole: 'Gesamtes Inhaltsverzeichnis ersetzen',
    selection:
      'Für markierte Kapitel gilt die Fassung im Entwurf des Inhaltsverzeichnisses, einschließlich der dort gewählten Korrekturen. Nicht markierte Kapitel entfallen in der nächsten Ausgabe.',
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
    one: 'Ajoutez ou corrigez un chapitre. Les autres gardent leur version publiée.',
    position: 'Choisir une partie ou insérer avant un autre chapitre',
    whole: 'Remplacer tout le sommaire',
    selection:
      'Les chapitres cochés reprennent la version choisie dans le sommaire du brouillon, corrections comprises. Les chapitres décochés seront absents de la prochaine édition.',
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
    one: 'Añade o corrige un capítulo. Los demás conservan su versión publicada.',
    position: 'Elegir una parte o insertar antes de otro capítulo',
    whole: 'Sustituir todo el índice',
    selection:
      'Los capítulos marcados usarán la versión elegida en el índice del borrador, con las correcciones que hayas seleccionado. Los que dejes sin marcar quedarán fuera de la próxima edición.',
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
