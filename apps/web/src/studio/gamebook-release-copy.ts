import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

const en = {
  enable: 'Let readers play this book',
  entry: 'Gamebook starting chapter',
  pick: 'Choose a starting chapter',
  help: 'Include the starting chapter and every chapter its choices lead to.',
  reviewHelp: 'Review checks the starting choice, destinations and translations without publishing.',
  ordinary: 'This release will offer reading only.',
  missing_entry: 'Include the starting chapter or choose another one.',
  empty_entry: 'Add a choice to the starting chapter or choose a chapter with choices.',
  blockedEntry:
    'Readers cannot make the first decision. Check the minimum selection and the conditions on each option.',
  invalid_choice:
    'Check the rules for choices and conditional text. Each decision, option and alternative needs a distinct ID.',
  missing_destination: 'Include the destination chapter or change the choice that leads to it.',
  translation_mismatch: 'Match the default chapter’s choices, destinations and conditions. The wording can differ.',
  missingRule: 'Rule missing',
  translationHelp: (section: string) => `After saving, attach the new version in ${section}.`,
};
export const gamebookReleaseCopy = {
  en,
  'zh-Hant': {
    enable: '讓讀者遊玩本書',
    entry: '遊戲書起始章節',
    pick: '選擇起始章節',
    help: '請納入起始章節和所有選項指向的章節。',
    reviewHelp: '審核會檢查第一個選擇、目標章節和翻譯，不會發布本書。',
    ordinary: '此版本僅供閱讀。',
    missing_entry: '請納入起始章節或另選一章。',
    empty_entry: '請在起始章節加入選擇，或改選已有選擇的章節。',
    blockedEntry: '讀者無法完成第一個選擇。請檢查最少需選幾項以及各選項的條件。',
    invalid_choice: '請檢查選擇與條件文字的規則。決策、選項和替代段落各需獨立的 ID。',
    missing_destination: '請納入目標章節或修改指向該章節的選項。',
    translation_mismatch: '請對照預設章節，確認選項、去向與條件一致。譯文可以不同。',
    missingRule: '缺少這條規則',
    translationHelp: (section: string) => `儲存後，請在「${section}」中連結新版本。`,
  },
  'zh-Hans': {
    enable: '让读者游玩本书',
    entry: '游戏书起始章节',
    pick: '选择起始章节',
    help: '请包含起始章节和所有选项指向的章节。',
    reviewHelp: '审核会检查第一个选择、目标章节和译文，不会发布本书。',
    ordinary: '此版本仅供阅读。',
    missing_entry: '请包含起始章节或另选一章。',
    empty_entry: '请在起始章节添加选择，或改选已有选择的章节。',
    blockedEntry: '读者无法完成第一个选择。请检查最少要选几项，以及各选项的条件。',
    invalid_choice: '请检查选择与条件文本的规则。决策、选项和替代段落各需独立的 ID。',
    missing_destination: '请包含目标章节或修改指向该章节的选项。',
    translation_mismatch: '请对照默认章节，确保选项、去向和条件一致。译文可以不同。',
    missingRule: '缺少这条规则',
    translationHelp: (section: string) => `保存后，在“${section}”里关联新版本。`,
  },
  ja: {
    enable: '読者がこの本をプレイできるようにする',
    entry: 'ゲームブックの開始章',
    pick: '開始章を選択',
    help: '開始章とすべての選択肢の移動先を含めてください。',
    reviewHelp: 'レビューでは最初の選択肢、移動先、翻訳を確認します。この段階では公開されません。',
    ordinary: 'この版は閲覧専用です。',
    missing_entry: '開始章を含めるか別の章を選んでください。',
    empty_entry: '開始章に選択肢を追加するか、選択肢のある章を選んでください。',
    blockedEntry: '最初の選択を完了できません。最低選択数と各選択肢の条件を確認してください。',
    invalid_choice: '選択と条件付き文章のルールを確認し、選択、選択肢、代替文にそれぞれ異なる ID を使ってください。',
    missing_destination: '移動先の章を含めるか、移動先を変更してください。',
    translation_mismatch: '選択肢、移動先、条件を既定の章に合わせてください。文言は変えてかまいません。',
    missingRule: 'このルールがありません',
    translationHelp: (section: string) => `保存後に「${section}」で新しい版を関連付けてください。`,
  },
  ko: {
    enable: '독자가 이 책을 플레이할 수 있도록 허용',
    entry: '게임북 시작 장',
    pick: '시작 장 선택',
    help: '시작 장과 모든 선택지가 가리키는 장을 포함하세요.',
    reviewHelp: '검토 단계에서는 첫 선택지, 이동할 장, 번역을 확인합니다. 아직 출판되지 않습니다.',
    ordinary: '이 버전은 읽기 전용입니다.',
    missing_entry: '시작 장을 포함하거나 다른 장을 선택하세요.',
    empty_entry: '시작 장에 선택지를 추가하거나 선택지가 있는 장을 고르세요.',
    blockedEntry: '독자가 첫 선택을 완료할 수 없습니다. 최소 선택 개수와 각 선택지의 조건을 확인하세요.',
    invalid_choice: '선택과 조건부 문구 규칙을 확인하세요. 각 선택, 선택지와 대체 문구에 고유 ID가 필요합니다.',
    missing_destination: '대상 장을 포함하거나 해당 장으로 이어지는 선택지를 변경하세요.',
    translation_mismatch: '선택지, 이동할 장, 조건을 기본 장과 맞춰 주세요. 문구는 달라도 됩니다.',
    missingRule: '이 규칙이 없습니다',
    translationHelp: (section: string) => `저장한 후 ‘${section}’에서 새 버전을 연결하세요.`,
  },
  de: {
    enable: 'Dieses Buch zum Spielen freigeben',
    entry: 'Startkapitel des Spielbuchs',
    pick: 'Startkapitel wählen',
    help: 'Nimm das Startkapitel und alle über Entscheidungen erreichbaren Kapitel auf.',
    reviewHelp:
      'Die Prüfung umfasst die erste Entscheidung, die Ziele und die Übersetzungen. Dabei wird nichts veröffentlicht.',
    ordinary: 'Diese Ausgabe ist nur zum Lesen bestimmt.',
    missing_entry: 'Nimm das Startkapitel auf oder wähle ein anderes.',
    empty_entry: 'Füge dem Startkapitel eine Entscheidung hinzu oder wähle ein Kapitel mit Entscheidungen.',
    blockedEntry:
      'Die erste Entscheidung ist nicht möglich. Prüfe die Mindestzahl und die Bedingungen der einzelnen Optionen.',
    invalid_choice:
      'Prüfe Regeln für Entscheidungen und bedingte Texte. Jede Entscheidung, Option und Alternative braucht eine eigene ID.',
    missing_destination: 'Nimm das Zielkapitel auf oder ändere die Option, die dorthin führt.',
    translation_mismatch:
      'Gleiche Auswahlmöglichkeiten, Ziele und Bedingungen mit dem Standardkapitel ab. Der Wortlaut darf sich unterscheiden.',
    missingRule: 'Diese Regel fehlt',
    translationHelp: (section: string) => `Ordne nach dem Speichern unter „${section}“ die neue Version zu.`,
  },
  fr: {
    enable: 'Permettre de jouer à ce livre',
    entry: 'Premier chapitre du livre-jeu',
    pick: 'Choisir un chapitre de départ',
    help: 'Incluez le chapitre de départ et tous les chapitres accessibles par les choix.',
    reviewHelp: 'La vérification porte sur le premier choix, les destinations et les traductions. Elle ne publie rien.',
    ordinary: 'Cette édition sera réservée à la lecture.',
    missing_entry: 'Incluez le chapitre de départ ou choisissez-en un autre.',
    empty_entry: 'Ajoutez un choix au chapitre de départ ou choisissez un chapitre qui en contient.',
    blockedEntry:
      'Le premier choix est bloqué. Vérifiez le nombre minimal de réponses et les conditions de chaque option.',
    invalid_choice:
      'Vérifiez les règles des choix et des textes conditionnels. Chaque décision, option et variante doit avoir un identifiant distinct.',
    missing_destination: 'Incluez le chapitre de destination ou modifiez le choix qui y mène.',
    translation_mismatch:
      'Vérifiez que les choix, les destinations et les conditions correspondent au chapitre par défaut. La formulation peut varier.',
    missingRule: 'Règle manquante',
    translationHelp: (section: string) => `Après avoir enregistré, associez la nouvelle version dans « ${section} ».`,
  },
  es: {
    enable: 'Permitir que los lectores jueguen con este libro',
    entry: 'Capítulo inicial del librojuego',
    pick: 'Elegir un capítulo inicial',
    help: 'Incluye el capítulo inicial y todos los capítulos a los que llevan las opciones.',
    reviewHelp: 'La revisión comprueba la primera decisión, los destinos y las traducciones sin publicar nada.',
    ordinary: 'Esta edición será solo de lectura.',
    missing_entry: 'Incluye el capítulo inicial o elige otro.',
    empty_entry: 'Añade una decisión al capítulo inicial o elige un capítulo que ya tenga alguna.',
    blockedEntry: 'No se puede tomar la primera decisión. Revisa el mínimo de opciones y las condiciones de cada una.',
    invalid_choice:
      'Revisa las reglas de decisión y texto condicional. Cada decisión, opción y alternativa necesita un ID único.',
    missing_destination: 'Incluye el capítulo de destino o cambia la opción que lleva a él.',
    translation_mismatch:
      'Comprueba que las opciones, los destinos y las condiciones coincidan con el capítulo predeterminado. El texto puede variar.',
    missingRule: 'Falta esta regla',
    translationHelp: (section: string) => `Tras guardar, vincula la nueva versión en «${section}».`,
  },
} satisfies Record<Locale, typeof en>;

export function translationAttachmentHelp(locale: Locale) {
  return gamebookReleaseCopy[locale].translationHelp(m.studio_book_language_heading({}, { locale }));
}
