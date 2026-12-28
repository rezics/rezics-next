import { downloadLocalBlob } from '../../shell/local-download';

const messages = {
  en: [
    'Check your downloads. If the file is missing, choose “{select}” and copy the text.',
    'Couldn’t start the download. Choose “{select}” and copy the text.',
  ],
  de: [
    'Prüfe deine Downloads. Fehlt die Datei, wähle „{select}“ und kopiere den Text.',
    'Der Download konnte nicht gestartet werden. Wähle „{select}“ und kopiere den Text.',
  ],
  es: [
    'Revisa tus descargas. Si falta el archivo, elige «{select}» y copia el texto.',
    'No se pudo iniciar la descarga. Elige «{select}» y copia el texto.',
  ],
  fr: [
    'Vérifiez vos téléchargements. Si le fichier manque, choisissez « {select} » et copiez le texte.',
    'Impossible de lancer le téléchargement. Choisissez « {select} » et copiez le texte.',
  ],
  ja: [
    'ダウンロードを確認してください。ファイルがない場合は「{select}」を選んでテキストをコピーしてください。',
    'ダウンロードを開始できませんでした。「{select}」を選んでテキストをコピーしてください。',
  ],
  ko: [
    '다운로드 목록을 확인하세요. 파일이 없으면 ‘{select}’을 눌러 텍스트를 복사하세요.',
    '다운로드를 시작할 수 없습니다. ‘{select}’을 눌러 텍스트를 복사하세요.',
  ],
  'zh-Hans': [
    '请检查下载列表。如果找不到文件，请选择“{select}”并复制文本。',
    '无法开始下载。请选择“{select}”并复制文本。',
  ],
  'zh-Hant': [
    '請檢查下載清單。如果找不到檔案，請選取「{select}」並複製文字。',
    '無法開始下載。請選取「{select}」並複製文字。',
  ],
} as const;

export type TransferNotice = string | { manual: string };

// A browser can accept a delayed click that Desktop declines. Neither returns a save receipt.
export function downloadReviewedText(
  text: string,
  filename: 'rezics-reading-report.txt' | 'ratings-and-reviews.txt',
  locale: string,
  select: string,
): TransferNotice {
  const [check, failed] = Object.hasOwn(messages, locale) ? messages[locale as keyof typeof messages] : messages.en;
  try {
    const delayed = navigator.userActivation?.isActive === false;
    downloadLocalBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
    const guidance = check.replace('{select}', select);
    return delayed ? { manual: guidance } : guidance;
  } catch {
    return { manual: failed.replace('{select}', select) };
  }
}
