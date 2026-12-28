import type { Locale } from '../paraglide/runtime';

export function visitSearchCopy(locale: Locale) {
  const t = (en: string, zh: string, tw: string, ja: string, ko: string, de: string, fr: string, es: string) =>
    ({ en, 'zh-Hans': zh, 'zh-Hant': tw, ja, ko, de, fr, es })[locale];
  return {
    find: t(
      'Find choices',
      '查找选择',
      '尋找選擇',
      '選択を探す',
      '선택 찾기',
      'Wahl suchen',
      'Trouver un choix',
      'Buscar decisiones',
    ),
    words: t(
      'Choice, reply or chapter title',
      '选项、回应或章节标题',
      '選項、回應或章節標題',
      '選択肢、返答、章のタイトル',
      '선택지, 응답 또는 장 제목',
      'Auswahl, Antwort oder Kapiteltitel',
      'Choix, réponse ou titre de chapitre',
      'Decisión, respuesta o título del capítulo',
    ),
    scope: t(
      'Review choices across all your paths without moving your place.',
      '查看所有路线中的选择，不会改变阅读位置。',
      '檢視所有路線中的選擇，不會改變閱讀位置。',
      '現在の位置を変えずに、たどったすべての経路の選択を確認できます。',
      '현재 위치를 바꾸지 않고 모든 경로의 선택을 확인합니다.',
      'Sieh dir deine Entscheidungen auf allen Wegen an. Dein Lesestand bleibt erhalten.',
      'Consultez vos choix sur tous vos parcours sans perdre votre place.',
      'Revisa tus decisiones en todas las rutas sin perder tu lugar.',
    ),
    none: t(
      'No matching choices in these visits.',
      '这些足迹中没有匹配的选择。',
      '這些足跡中沒有符合的選擇。',
      'この範囲に一致する選択はありません。',
      '이 구간에 일치하는 선택이 없습니다.',
      'In diesen Besuchen gibt es keine Treffer.',
      'Aucun choix correspondant dans ces visites.',
      'No hay decisiones que coincidan en estas visitas.',
    ),
    omitted: t(
      'Some choices are no longer available.',
      '部分选择已不可用。',
      '部分選擇已無法查看。',
      '一部の選択は表示できなくなりました。',
      '일부 선택을 더 이상 볼 수 없습니다.',
      'Einige Entscheidungen sind nicht mehr verfügbar.',
      'Certains choix ne sont plus disponibles.',
      'Algunas decisiones ya no están disponibles.',
    ),
    results: t(
      'Back to results',
      '返回结果',
      '返回結果',
      '結果に戻る',
      '결과로 돌아가기',
      'Zurück zu den Ergebnissen',
      'Retour aux résultats',
      'Volver a los resultados',
    ),
    review: t(
      'Review choice',
      '查看选择',
      '檢視選擇',
      '選択を確認',
      '선택 확인',
      'Wahl ansehen',
      'Revoir le choix',
      'Revisar decisión',
    ),
  };
}
