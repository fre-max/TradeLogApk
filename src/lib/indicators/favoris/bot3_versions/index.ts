/**
 * ==============================================================================
 * 🗂️ HISTORIQUE DES VERSIONS DE BOT 3 — OVERMITIGATION & LIGNE DE DÉPART (v1.0 -> v1.1)
 * ==============================================================================
 * Permet de conserver et ré-exécuter à l'identique n'importe quelle version
 * historique de Bot 3 (v1.0 initiale et variantes v1.1 calibrées sur les 251
 * trades manuels Supabase + validation 26 ans 2000–2025 CAL/OOS) :
 *
 *  - `v1.0-cadence`      : v1.0 initiale Cadence Retest Limite (UOP court ~1.0 ATR + R:R fixe 2.45)
 *  - `v1.0-sniper`       : v1.0 initiale Sniper Chirurgical (Purge+BOS + LD3 H4 + R:R fixe 2.2)
 *  - `v1.1-cadence-om`   : v1.1 Cadence Bassin OM + TP Pivot Intact (~4.9 ATR · 2 285 tr · PF OOS 1.12)
 *  - `v1.1-carpet-om`    : v1.1 Carpet 75% TP1 + 25% Sommet Bassin OM (2 478 tr · WR OOS 38.4% · PF OOS 1.21)
 *  - `v1.1-sniper-om`    : v1.1 Sniper Bassin OM + TP Pivot Intact (WR OOS 40.6% · PF OOS 1.31)
 *  - `v1.1-fractal-h1`   : v1.1 Ligne de Départ Fractale H1/H4 (Purge+BOS H4 ➔ Boîte 3B H1 + TP Pivot OM)
 *  - `v1.1-plein-bassin` : v1.1 Plein Bassin Manuel (100% sur Dernier Pivot Intact du Bassin OM ~4.4 ATR)
 *
 * Exemple d'utilisation :
 * ```ts
 * const resV10 = executerVersionBot3('v1.0-cadence', bougiesH4, { paireSymbole: 'EURUSD' });
 * const resV11 = executerVersionBot3('v1.1-sniper-om', bougiesH4, { paireSymbole: 'EURUSD' });
 * ```
 * ==============================================================================
 */

import type { Bougie } from '@/lib/chartDataHelper';
import {
  calculerBot3LigneDepartUop,
  type ParametresBot3LigneDepart,
  type ResultatBot3LigneDepart,
} from '../bot3LigneDepartUop';

export type VersionHistoriqueBot3 =
  | 'v1.0-cadence'
  | 'v1.0-sniper'
  | 'v1.1-cadence-om'
  | 'v1.1-carpet-om'
  | 'v1.1-sniper-om'
  | 'v1.1-fractal-h1'
  | 'v1.1-plein-bassin';

export const PRESETS_VERSIONS_BOT3: Record<
  VersionHistoriqueBot3,
  {
    nomCourt: string;
    description: string;
    parametres: Partial<ParametresBot3LigneDepart>;
  }
> = {
  'v1.0-cadence': {
    nomCourt: '⏪ v1.0 Cadence (UOP + RR Fixe)',
    description: 'Version 1.0 initiale : UOP non-mitigé court + Retest Limite Bord 3B H4 + TP fixe 2.45R',
    parametres: {
      versionMoteur: 'v1.0',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'RR_FIXE_V10',
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      modeExecution: 'RETEST_LIMITE_BORD',
      seuilOverlapPourcent: 30,
      exigerPurgeEtLegerBos: false,
      ratioRRCible: 2.45,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.0-sniper': {
    nomCourt: '⏪ v1.0 Sniper (RR Fixe 2.2)',
    description: 'Version 1.0 initiale : Purge+BOS + LD3 H4 (Ov>=42%) + TP fixe 2.2R',
    parametres: {
      versionMoteur: 'v1.0',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'RR_FIXE_V10',
      profilStrategie: 'SNIPER_CHIRURGICAL',
      modeExecution: 'CASSURE_FRACTALE_H1',
      seuilOverlapPourcent: 42,
      exigerPurgeEtLegerBos: true,
      ratioRRCible: 2.2,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.1-cadence-om': {
    nomCourt: '🚀 v1.1 Cadence Bassin OM + Pivot',
    description: 'Bassin Overmitigé Cumulé (~4.9 ATR) + TP Pivot Intact & Sécurité FVG (2 285 tr · PF OOS 1.12)',
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'PIVOT_EQUILIBRE_BASSIN_OM',
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      modeExecution: 'RETEST_LIMITE_BORD',
      seuilOverlapPourcent: 30,
      exigerPurgeEtLegerBos: false,
      ratioRRCible: 2.45,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.1-carpet-om': {
    nomCourt: '🪄 v1.1 Carpet Sommet Bassin OM',
    description: '75% sécurisés TP1 + 25% Runner vers Sommet Complet du Bassin OM (~4.9 ATR · WR OOS 38.4% · PF OOS 1.21)',
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'CARPET_75_TP1_25_SOMMET_OM',
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      modeExecution: 'RETEST_LIMITE_BORD',
      seuilOverlapPourcent: 30,
      exigerPurgeEtLegerBos: false,
      ratioRRCible: 2.45,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.1-sniper-om': {
    nomCourt: '🎯 v1.1 Sniper Bassin OM + Pivot',
    description: 'Purge+BOS + LD3 H4 + Bassin OM (~4.8 ATR) + TP Pivot Intact (WR OOS 40.6% · PF OOS 1.31)',
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'PIVOT_EQUILIBRE_BASSIN_OM',
      profilStrategie: 'SNIPER_CHIRURGICAL',
      modeExecution: 'CASSURE_FRACTALE_H1',
      seuilOverlapPourcent: 42,
      exigerPurgeEtLegerBos: true,
      ratioRRCible: 2.2,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.1-fractal-h1': {
    nomCourt: '🔬 v1.1 Ligne Départ H1 / H4',
    description: 'Détecte aussi les 3 bougies de Ligne de Départ en H1 après Purge+BOS H4 (60% de tes setups manuels)',
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'HYBRIDE_H4_OU_H1',
      modePlacementTP: 'PIVOT_EQUILIBRE_BASSIN_OM',
      profilStrategie: 'FRACTAL_H1_BASSIN_OM',
      modeExecution: 'CASSURE_FRACTALE_H1',
      seuilOverlapPourcent: 42,
      exigerPurgeEtLegerBos: true,
      ratioRRCible: 2.4,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
  'v1.1-plein-bassin': {
    nomCourt: '🧭 v1.1 Plein Bassin Manuel (~4.4 ATR)',
    description: '100% du TP ancré sur le Dernier Pivot Intact coiffant tout le Bassin OM (Ratio 1.006 vs tes trades)',
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'DERNIER_PIVOT_PLEIN_BASSIN_OM',
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      modeExecution: 'RETEST_LIMITE_BORD',
      seuilOverlapPourcent: 30,
      exigerPurgeEtLegerBos: false,
      ratioRRCible: 3.2,
      modeMoneyManagement: 'DRAWDOWN_SCALING',
    },
  },
};

/**
 * Exécute n'importe quelle version historique de Bot 3 en 1 ligne.
 *
 * Exemple :
 * const res = executerVersionBot3('v1.1-sniper-om', bougiesH4, { paireSymbole: 'GBPUSD' });
 */
export function executerVersionBot3(
  version: VersionHistoriqueBot3,
  bougies: Bougie[],
  surcharges: ParametresBot3LigneDepart = {}
): ResultatBot3LigneDepart {
  const preset = PRESETS_VERSIONS_BOT3[version];
  return calculerBot3LigneDepartUop(bougies, {
    ...preset.parametres,
    ...surcharges,
  });
}
