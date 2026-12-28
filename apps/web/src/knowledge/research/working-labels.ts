import type { Locale } from '../../paraglide/runtime.js';

export const workingLabels = {
  en: {
    title: 'Private working file',
    privacy:
      'This JSON file covers the whole comparison, including unavailable sources. Anyone with it can read your writing and exact links. It omits source texts.',
    choose: 'Choose a working file',
    incomplete: 'Each source needs a distinct exact link. Retry or remove unresolved links before saving a copy.',
    invalid:
      'Choose a Research working file up to 80 KiB with at most four distinct exact sources. Your work is unchanged.',
    checkHint:
      'Review the links before checking public access. Only the sources will be requested. Your writing stays here.',
    check: 'Check exact sources',
    warning:
      'Replacing discards this page’s sources, writing and undo history. Cancel to keep them or make a copy first.',
    current: 'Claim being replaced',
    replace: 'Replace comparison',
    resume: 'Resume comparison',
    previous: 'Previous assessment',
    reassess: 'Check this reading and choose an assessment again.',
    access: 'Opening or keeping a private working file requires note writing access.',
  },
  'zh-Hans': {
    title: '私人工作文件',
    privacy:
      'JSON 文件保留整个对照，包括暂时无法查阅的来源。拿到文件的人都能看到你的文字和精确链接。文件不含来源正文。',
    choose: '选择工作文件',
    incomplete: '每条来源都需要独立的精确链接。请先重试或移除尚未解析的链接，再保存副本。',
    invalid: '请选择不超过 80 KiB 的研究工作文件，最多包含四条不同的精确来源。当前内容未变。',
    checkHint: '请先查看链接，再核对公开访问权限。只会请求来源，撰写的内容留在本页。',
    check: '核对精确来源',
    warning: '替换后将丢弃本页的来源、文字和撤销记录。可以取消操作以保留当前内容或先保存副本。',
    current: '将被替换的论点',
    replace: '替换当前对照',
    resume: '继续对照',
    previous: '先前的判断',
    reassess: '请核对这段内容，再次选择判断。',
    access: '打开或保存私人工作文件需要笔记写入权限。',
  },
  'zh-Hant': {
    title: '私人工作檔案',
    privacy:
      'JSON 檔案保留整份對照，包括暫時無法查閱的來源。取得檔案的人都能看到你的文字和精確連結。檔案不含來源正文。',
    choose: '選擇工作檔案',
    incomplete: '每條來源都需要獨立的精確連結。請先重試或移除尚未解析的連結，再儲存副本。',
    invalid: '請選擇不超過 80 KiB 的研究工作檔案，最多包含四條不同的精確來源。目前內容未變更。',
    checkHint: '請先查看連結，再核對公開存取權限。只會請求來源，撰寫的內容留在本頁。',
    check: '核對精確來源',
    warning: '取代後將捨棄本頁的來源、文字和復原記錄。可以取消操作以保留目前內容或先儲存副本。',
    current: '即將取代的原論點',
    replace: '取代目前對照',
    resume: '繼續對照',
    previous: '先前的判斷',
    reassess: '請核對這段內容，再次選擇判斷。',
    access: '開啟或儲存私人工作檔案需要筆記寫入權限。',
  },
  ja: {
    title: '個人用の作業ファイル',
    privacy:
      '現在読めない出典も含め、比較全体を JSON ファイルに保存します。ファイルを入手した人は文章と引用先のリンクを読めます。出典の本文は含まれません。',
    choose: '作業ファイルを選ぶ',
    incomplete:
      '各出典に固有の引用リンクが必要です。未確定のリンクを再確認するか削除してからコピーを保存してください。',
    invalid:
      '80 KiB 以下の研究用作業ファイルを選んでください。出典は重複のない版指定のリンクで最大4件です。作業内容は変わっていません。',
    checkHint: 'リンクを見てから公開状況を確認してください。取得するのは出典のみで、書いた文章は送信しません。',
    check: '指定の出典を確認',
    warning:
      '置き換えると、このページの出典、文章、取り消し履歴は失われます。残す場合や先にコピーを保存する場合はキャンセルしてください。',
    current: '置き換える前の主張',
    replace: '比較を置き換える',
    resume: '比較を再開',
    previous: '以前の評価',
    reassess: 'この内容を確認し、改めて評価を選んでください。',
    access: '個人用の作業ファイルを開くには、保存時と同様にノートの書き込み権限が必要です。',
  },
  ko: {
    title: '개인 작업 파일',
    privacy:
      '지금 열 수 없는 출처를 포함해 비교 전체를 JSON 파일에 저장합니다. 파일을 가진 사람은 누구나 글과 인용 링크를 볼 수 있습니다. 출처의 본문은 포함되지 않습니다.',
    choose: '작업 파일 선택',
    incomplete:
      '출처마다 고유한 인용 링크가 필요합니다. 확인되지 않은 링크를 다시 확인하거나 삭제한 뒤 사본을 저장하세요.',
    invalid:
      '서로 다른 버전 지정 출처가 최대 4개인 80 KiB 이하의 연구 작업 파일을 선택하세요. 작업 내용은 바뀌지 않았습니다.',
    checkHint: '링크를 살펴본 뒤 공개 여부를 확인하세요. 출처만 요청하며 작성한 글은 전송하지 않습니다.',
    check: '지정한 출처 확인',
    warning:
      '교체하면 이 페이지의 출처와 글, 실행 취소 기록이 사라집니다. 그대로 두거나 사본을 먼저 저장하려면 취소하세요.',
    current: '교체될 기존 주장',
    replace: '현재 비교 교체',
    resume: '비교 계속하기',
    previous: '이전 평가',
    reassess: '내용을 확인하고 평가를 다시 선택하세요.',
    access: '개인 작업 파일을 열거나 저장하려면 노트 쓰기 권한이 필요합니다.',
  },
  de: {
    title: 'Private Arbeitsdatei',
    privacy:
      'Die JSON-Datei umfasst den ganzen Vergleich, auch nicht verfügbare Quellen. Wer die Datei hat, kann deine Texte und die genauen Links lesen. Die Quelltexte bleiben außen vor.',
    choose: 'Arbeitsdatei auswählen',
    incomplete:
      'Jede Quelle braucht einen eigenen exakten Link. Prüfe unvollständige Links erneut oder entferne sie, bevor du die Kopie speicherst.',
    invalid:
      'Wähle eine Recherchedatei bis 80 KiB mit höchstens vier verschiedenen exakten Quellen. Deine Arbeit bleibt erhalten.',
    checkHint:
      'Sieh dir die Links an, bevor du den öffentlichen Zugriff prüfst. Nur die Quellen werden angefragt. Deine Texte bleiben hier.',
    check: 'Exakte Quellen prüfen',
    warning:
      'Beim Ersetzen gehen die Quellen und Texte dieser Seite sowie der Verlauf zum Rückgängigmachen verloren. Brich ab, um sie zu behalten oder zuerst eine Kopie zu sichern.',
    current: 'Bisherige These',
    replace: 'Vergleich ersetzen',
    resume: 'Vergleich fortsetzen',
    previous: 'Frühere Einschätzung',
    reassess: 'Prüfe den Text und wähle erneut eine Einschätzung.',
    access: 'Zum Öffnen oder Speichern einer privaten Arbeitsdatei brauchst du Schreibzugriff auf Notizen.',
  },
  fr: {
    title: 'Fichier de travail privé',
    privacy:
      'Le fichier JSON contient toute la comparaison, y compris les sources indisponibles. Quiconque possède le fichier peut lire vos écrits et les liens exacts. Le texte des sources est exclu.',
    choose: 'Choisir un fichier de travail',
    incomplete:
      'Chaque source exige un lien exact distinct. Vérifiez à nouveau les liens incomplets ou retirez-les avant de garder une copie.',
    invalid:
      'Choisissez un fichier de travail de recherche de 80 Kio maximum avec au plus quatre sources exactes distinctes. Votre travail est intact.',
    checkHint:
      'Relisez les liens avant de vérifier leur accès public. Seules les sources seront demandées. Vos écrits restent ici.',
    check: 'Vérifier les sources exactes',
    warning:
      'Le remplacement efface les sources, les écrits et l’historique d’annulation de cette page. Annulez pour les garder ou en faire une copie au préalable.',
    current: 'Affirmation à remplacer',
    replace: 'Remplacer la comparaison',
    resume: 'Reprendre la comparaison',
    previous: 'Évaluation précédente',
    reassess: 'Relisez ce passage et choisissez à nouveau une évaluation.',
    access: 'Pour ouvrir ou enregistrer un fichier de travail privé, vous devez pouvoir rédiger des notes.',
  },
  es: {
    title: 'Archivo de trabajo privado',
    privacy:
      'El archivo JSON incluye toda la comparación, incluso las fuentes no disponibles. Quien tenga el archivo podrá leer tus textos y los enlaces exactos. Se excluye el texto de las fuentes.',
    choose: 'Elegir archivo de trabajo',
    incomplete:
      'Cada fuente requiere un enlace exacto distinto. Vuelve a comprobar los enlaces sin resolver o quítalos antes de guardar la copia.',
    invalid:
      'Elige un archivo de trabajo de investigación de hasta 80 KiB con un máximo de cuatro fuentes exactas distintas. Tu trabajo sigue intacto.',
    checkHint:
      'Revisa los enlaces antes de comprobar el acceso público. Solo se solicitarán las fuentes. Tus textos se quedan aquí.',
    check: 'Comprobar fuentes exactas',
    warning:
      'Al reemplazar se perderán las fuentes, los textos y el historial de deshacer de esta página. Cancela para conservarlos o guardar antes una copia.',
    current: 'Afirmación que se sustituirá',
    replace: 'Reemplazar comparación',
    resume: 'Retomar comparación',
    previous: 'Evaluación anterior',
    reassess: 'Revisa este texto y vuelve a elegir una evaluación.',
    access: 'Para abrir o guardar un archivo de trabajo privado necesitas permiso para escribir notas.',
  },
} satisfies Record<Locale, Record<string, string>>;
