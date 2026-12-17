/**
 * ==============================================================================
 * 🗂️ HISTORIQUE DES VERSIONS DE BOT 1 — MACRO-FRACTAL (v2.2 -> v2.5)
 * ==============================================================================
 * Permet de conserver et ré-exécuter à l'identique n'importe quelle version
 * historique validée de Bot 1 sans jamais perdre une version précédente :
 *
 *  - `v2.2` : Baseline Macro (US2Y + EUR-US 2Y + VIX) + Filtre Structure BOS D1
 *  - `v2.3` : + Autoroute Overmitigation (<= 1 obstacle FVG)
 *  - `v2.4` : + Maturité Wyckoff Micro-W H1 + Drawdown Scaling (PF 1.50, +136.7R)
 *  - `v2.5` : + Maturité Hybride Micro-W OU Ligne de Départ 3 Bougies (PF 1.42 CAL=OOS, +151.7R, 586 tr)
 *  - `v2.5-cadence` : Entrée directe Ligne de Départ 3B H4 + Retest Limite (898 tr, +77.2R)
 *
 * Exemple d'utilisation :
 * ```ts
 * const resV24 = executerVersionBot1('v2.4', bougiesH4, { paireSymbole: 'EURUSD' });
 * const resV25 = executerVersionBot1('v2.5', bougiesH4, { paireSymbole: 'EURUSD' });
 * ```
 * ==============================================================================
 */

import type { Bougie } from '@/lib/chartDataHelper';
import {
  calculerBot1MacroFractal,
  type ParametresBot1MacroFractal,
  type ResultatBot1MacroFractal,
} from '../bot1MacroFractal';

export type VersionHistoriqueBot1 = 'v2.2' | 'v2.3' | 'v2.4' | 'v2.5' | 'v2.5-cadence' | 'v2.6-carpet';

export const PRESETS_VERSIONS_BOT1: Record<
  VersionHistoriqueBot1,
  {
    nomCourt: string;
    description: string;
    parametres: Partial<ParametresBot1MacroFractal>;
  }
> = {
  'v2.2': {
    nomCourt: 'v2.2 Baseline',
    description: 'Biais Macro + Structure BOS D1 + Micro-Retest 25% (Risque fixe)',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeMoneyManagement: 'FIXE',
      modeCarpet: 'DESACTIVE',
      modePropulseurTome4: 'DESACTIVE',
      exclureRolloverUtc: false,
    },
  },
  'v2.3': {
    nomCourt: 'v2.3 + Autoroute FVG',
    description: 'Ajoute le filtre Autoroute Overmitigation <= 1 FVG (6/6 paires OOS)',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'MAX_1_FVG',
      filtreMaturiteLtf: 'DESACTIVE',
      modeMoneyManagement: 'FIXE',
      modeCarpet: 'DESACTIVE',
      modePropulseurTome4: 'DESACTIVE',
      exclureRolloverUtc: false,
    },
  },
  'v2.4': {
    nomCourt: 'v2.4 + Micro-W H1',
    description: 'Ajoute le Secondary Test Wyckoff Micro-W H1 + Drawdown Scaling (PF 1.50, +136.7R)',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'MAX_1_FVG',
      filtreMaturiteLtf: 'WYCKOFF_MICRO_W_H1',
      modeMoneyManagement: 'DRAWDOWN_SCALING',
      modeCarpet: 'DESACTIVE',
      modePropulseurTome4: 'DESACTIVE',
      exclureRolloverUtc: false,
    },
  },
  'v2.5': {
    nomCourt: '🚀 v2.5 + Ligne Départ 3B',
    description: 'Micro-W H1 OU Ligne de Départ 3 Bougies (WR 37.4%, PF 1.42 CAL=OOS, +151.7R, 586 tr)',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'MAX_1_FVG',
      filtreMaturiteLtf: 'MICROW_OU_LIGNE_DEPART_3B',
      modeMoneyManagement: 'DRAWDOWN_SCALING',
      modeCarpet: 'DESACTIVE',
      modePropulseurTome4: 'DESACTIVE',
      exclureRolloverUtc: false,
    },
  },
  'v2.5-cadence': {
    nomCourt: '⚡ v2.5 Cadence LD3 Limite',
    description: 'Entrée directe sur Ligne de Départ 3B H4 + Retest Limite Bord 3B (898 tr, +77.2R)',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'LIGNE_DEPART_3B_RETEST_LIMITE',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'MAX_1_FVG',
      filtreMaturiteLtf: 'DESACTIVE',
      modeMoneyManagement: 'DRAWDOWN_SCALING',
      modeCarpet: 'DESACTIVE',
      modePropulseurTome4: 'DESACTIVE',
      exclureRolloverUtc: false,
    },
  },
  'v2.6-carpet': {
    nomCourt: '🧶 v2.6 + Carpet FVG D1',
    description: 'v2.5 + Runner Carpet (FVG D1 + Repli Swing H4 > 48h) + Propulseur Tome 4 + Hors Rollover',
    parametres: {
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      filtreAutorouteFvg: 'MAX_1_FVG',
      filtreMaturiteLtf: 'MICROW_OU_LIGNE_DEPART_3B',
      modeMoneyManagement: 'DRAWDOWN_SCALING',
      modeCarpet: 'TRAIL_FVG_D1_REPLI_H4_48H',
      partCarpetPourcent: 15,
      modePropulseurTome4: 'SOUPAPE_G_3R_BOOST50',
      exclureRolloverUtc: true,
    },
  },
};

/**
 * Exécute n'importe quelle version historique de Bot 1 en 1 ligne.
 *
 * Exemple :
 * const res = executerVersionBot1('v2.4', bougiesH4, { paireSymbole: 'GBPUSD' });
 */
export function executerVersionBot1(
  version: VersionHistoriqueBot1,
  bougies: Bougie[],
  surcharges: ParametresBot1MacroFractal = {}
): ResultatBot1MacroFractal {
  const preset = PRESETS_VERSIONS_BOT1[version];
  return calculerBot1MacroFractal(bougies, {
    ...preset.parametres,
    ...surcharges,
  });
}
