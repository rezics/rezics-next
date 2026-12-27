import type { Locale } from '../paraglide/runtime.js';

export function trialMenuCopy(locale: Locale) {
  const t = (en: string, zh: string, tw: string, ja: string, ko: string, de: string, fr: string, es: string) =>
    ({ en, 'zh-Hans': zh, 'zh-Hant': tw, ja, ko, de, fr, es })[locale];
  return {
    menu: t(
      'Play draft',
      '试玩草稿',
      '試玩草稿',
      '下書きを試す',
      '초안 플레이',
      'Entwurf spielen',
      'Jouer au brouillon',
      'Probar borrador',
    ),
    report: t(
      'Open playtest report',
      '打开试玩报告',
      '開啟試玩報告',
      'テストレポートを開く',
      '테스트 보고서 열기',
      'Testbericht öffnen',
      'Ouvrir un rapport de test',
      'Abrir informe de prueba',
    ),
    play: t(
      'Play from opening',
      '从开头试玩',
      '從開頭試玩',
      '冒頭から試す',
      '처음부터 플레이',
      'Von Anfang an spielen',
      'Jouer depuis le début',
      'Jugar desde el inicio',
    ),
    resume: t(
      'Resume trial',
      '继续试玩',
      '繼續試玩',
      '試し読みを再開',
      '이어서 플레이',
      'Test fortsetzen',
      'Reprendre l’essai',
      'Reanudar prueba',
    ),
    audit: t(
      'Check draft routes',
      '检查草稿路线',
      '檢查草稿路線',
      '下書きの経路を検査',
      '초안 경로 점검',
      'Entwurfswege prüfen',
      'Vérifier les parcours',
      'Revisar rutas del borrador',
    ),
    inspect: t(
      'Route inspector',
      '路线检查',
      '路線檢查',
      '経路を確認',
      '경로 검사',
      'Wege prüfen',
      'Inspecter les parcours',
      'Inspeccionar rutas',
    ),
    replay: t(
      'Replay after edits',
      '修改后重放',
      '修改後重播',
      '編集後に再生',
      '수정 후 재생',
      'Nach Änderungen wiederholen',
      'Rejouer après modification',
      'Repetir tras editar',
    ),
  };
}
