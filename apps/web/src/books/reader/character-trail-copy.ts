import type { Locale } from '../../paraglide/runtime.js';

type TrailCopy = {
  trail: string;
  choose: string;
  together: string;
  shared: string;
  recap: string;
  checkpoint: string;
  through: string;
  how: string;
  places: string;
  leave: string;
  all: string;
  cited: string;
  repair: string;
};

export const characterTrailCopy: Record<Locale, TrailCopy> = {
  en: {
    trail: 'Character trail',
    choose: 'Choose one character or find chapters where two characters both appear.',
    together: 'Find shared chapters',
    shared: 'Both appear in each chapter. They may be in different scenes.',
    recap: 'Catch me up',
    checkpoint: 'Last chapter I finished',
    through: 'Through chapter',
    how: 'Choose the entry where you stopped in this copy. Titles stay hidden.',
    places: 'Latest recorded appearances first. Opening a chapter or its evidence may reveal more.',
    leave: 'Leave recap',
    all: 'Show all appearances',
    cited: 'With citations',
    repair: 'To document an appearance, open the chapter and choose Edit chapter, then Add a character.',
  },
  'zh-Hant': {
    trail: '角色足跡',
    choose: '選一位角色，或尋找兩位角色都登場的章節。',
    together: '尋找共同登場的章節',
    shared: '兩人都在這些章節中登場，但未必同場。',
    recap: '回顧前情',
    checkpoint: '最後讀完的章節',
    through: '回顧至章節',
    how: '請選擇在此版本讀到的條目。章名會保持隱藏。',
    places: '從最近的登場紀錄開始。開啟章節或查證來源可能會看到更多劇情。',
    leave: '離開回顧',
    all: '顯示所有登場章節',
    cited: '附有引文',
    repair: '要記錄登場，請開啟章節，選擇編輯章節，再新增角色。',
  },
  'zh-Hans': {
    trail: '角色足迹',
    choose: '选择一位角色，或查找两位角色都登场的章节。',
    together: '查找共同登场的章节',
    shared: '两人都在这些章节中登场，但未必同场。',
    recap: '回顾前情',
    checkpoint: '最后读完的章节',
    through: '回顾至章节',
    how: '请选择在此版本读到的条目。章名会保持隐藏。',
    places: '从最近的登场记录开始。打开章节或查看证据可能会看到更多剧情。',
    leave: '退出回顾',
    all: '显示所有登场章节',
    cited: '附有引文',
    repair: '要记录登场，请打开章节，选择编辑章节，再添加角色。',
  },
  ja: {
    trail: '登場人物を追う',
    choose: '一人を選ぶか、二人がともに登場する章を探せます。',
    together: '二人が登場する章を探す',
    shared: 'どの章にも二人が登場しますが、同じ場面とは限りません。',
    recap: 'ここまでの振り返り',
    checkpoint: '最後に読み終えた章',
    through: '振り返る章の上限',
    how: 'この版で読み終えた箇所を選んでください。章の題名は表示しません。',
    places: '登場記録の新しい順に表示します。章や根拠を開くと先の展開がわかる場合があります。',
    leave: '振り返りを終了',
    all: '登場する章をすべて表示',
    cited: '出典あり',
    repair: '登場を記録するには、章を開き、章の編集から登場人物を追加してください。',
  },
  ko: {
    trail: '인물 따라가기',
    choose: '한 인물을 고르거나 두 인물이 모두 등장하는 장을 찾으세요.',
    together: '둘 다 등장하는 장 찾기',
    shared: '두 인물 모두 각 장에 등장하지만 같은 장면에 나오는지는 알 수 없습니다.',
    recap: '여기까지 돌아보기',
    checkpoint: '마지막으로 다 읽은 장',
    through: '여기까지',
    how: '이 판본에서 읽은 곳을 선택하세요. 장 제목은 숨겨집니다.',
    places: '최근 등장 기록부터 표시합니다. 장이나 근거를 열면 이후 내용이 나올 수 있습니다.',
    leave: '돌아보기 종료',
    all: '모든 등장 기록 보기',
    cited: '인용 출처 있음',
    repair: '등장을 기록하려면 해당 장을 열고 장 편집에서 인물 추가를 선택하세요.',
  },
  de: {
    trail: 'Figuren folgen',
    choose: 'Wähle eine Figur oder suche nach Kapiteln, in denen beide Figuren vorkommen.',
    together: 'Gemeinsame Kapitel finden',
    shared: 'Beide kommen in jedem Kapitel vor. Es können verschiedene Szenen sein.',
    recap: 'Bisherige Auftritte',
    checkpoint: 'Zuletzt gelesenes Kapitel',
    through: 'Bis Kapitel',
    how: 'Wähle deine letzte Stelle in dieser Ausgabe. Die Kapiteltitel bleiben verborgen.',
    places: 'Die letzten erfassten Auftritte stehen oben. Kapitel und Belege können mehr verraten.',
    leave: 'Rückblick verlassen',
    all: 'Alle Auftritte anzeigen',
    cited: 'Mit Quellen',
    repair:
      'Öffne das Kapitel und wähle „Kapitel bearbeiten“ und dann „Figur hinzufügen“, um einen Auftritt zu belegen.',
  },
  fr: {
    trail: 'Suivre un personnage',
    choose: 'Choisissez un personnage ou cherchez les chapitres où deux personnages apparaissent.',
    together: 'Trouver les chapitres en commun',
    shared: 'Les deux personnages apparaissent dans chaque chapitre, parfois dans des scènes différentes.',
    recap: 'Faire le point',
    checkpoint: 'Dernier chapitre terminé',
    through: 'Jusqu’au chapitre',
    how: 'Choisissez où vous vous êtes arrêté dans cette édition. Les titres restent masqués.',
    places:
      'Les dernières apparitions connues sont en haut. Ouvrir un chapitre ou une source peut en révéler davantage.',
    leave: 'Quitter le récapitulatif',
    all: 'Voir toutes les apparitions',
    cited: 'Avec sources',
    repair:
      'Pour signaler une apparition, ouvrez le chapitre et choisissez Modifier le chapitre, puis Ajouter un personnage.',
  },
  es: {
    trail: 'Seguir a un personaje',
    choose: 'Elige un personaje o busca capítulos en los que aparezcan dos personajes.',
    together: 'Buscar capítulos en común',
    shared: 'Ambos aparecen en cada capítulo. Pueden estar en escenas distintas.',
    recap: 'Ponerme al día',
    checkpoint: 'Último capítulo que terminé',
    through: 'Hasta el capítulo',
    how: 'Elige dónde dejaste la lectura en esta edición. Los títulos quedarán ocultos.',
    places:
      'Primero aparecen los últimos registros. Al abrir un capítulo o una fuente puedes ver más detalles de la trama.',
    leave: 'Salir del resumen',
    all: 'Mostrar todas las apariciones',
    cited: 'Con citas',
    repair: 'Para registrar una aparición, abre el capítulo y elige Editar capítulo y luego Añadir un personaje.',
  },
};
