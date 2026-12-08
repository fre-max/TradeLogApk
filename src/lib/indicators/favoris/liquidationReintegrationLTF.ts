/**
 * ==============================================================================
 * 💧 LIQUIDATION & RÉINTÉGRATION LTF (CALIBRÉ SUR VOS TRADES)
 * ==============================================================================
 * Détecte les purges de liquidité (Liquidation + Réintégration) purement par le
 * mouvement du prix autour d'un Support ou d'une Résistance intacte, SANS exiger
 * de pattern rigide de bougies (Doji ou avalement).
 *
 * 🔬 Calibration issue de l'analyse statistique de 249 trades Supabase (214 setups) :
 *   • Sur graphique H4, 76.1% des setups montrent une purge + réintégration en M15.
 *   • Répartition quasi équilibrée : ~45.8% en mèche pure et ~54.2% après clôture
 *     hors du S/R suivie d'une réintégration (d'où le mode MECHE_OU_CLOTURE).
 *   • Durée hors niveau M15 : médiane 1 à 2 bougies (P90 = 6 bougies).
 *   • Critères clés séparant WIN et LOSS : niveaux LTF frais (âge <= 60 bougies)
 *     et déjà retestés au moins 1 fois avant la purge (Lift jusqu'à 1.89x).
 * ==============================================================================
 */

import {
  agregerBougies,
  extraireTimestampSecondes,
  type Bougie,
} from '@/lib/chartDataHelper';
import type {
  VisualLabel,
  VisualLine,
  VisualPoint,
  VisualPrimitives,
} from '@/types/indicatorScript';

// ─── 📊 Types & Interfaces ────────────────────────────────────────────────────

export type ModeLiquidationLTF =
  | 'MECHE_OU_CLOTURE'
  | 'CLOTURE_OBLIGATOIRE'
  | 'MECHE_PURE_SEULEMENT';

/**
 * Paramètres externes configurables de l'indicateur Liquidation & Réintégration LTF
 */
export interface ParametresLiquidationReintegrationLTF {
  // ─── Multi-Timeframe (LTF analysé ➔ projeté sur votre graphique HTF) ───
  timeframeLTF?: string;             // 'AUTO' | 'M5' | 'M15' | 'M30' | 'H1' | 'ACTUEL'
  chartTimeframe?: string;           // Unité de temps actuelle du graphique (ex: '4h')
  donneesM1?: Bougie[];              // Données M1 brutes pour reconstruire le LTF

  // ─── Mécanique pure Prix (Sans pattern Doji) ───
  modeLiquidation?: ModeLiquidationLTF; // Défaut: 'MECHE_OU_CLOTURE' (46% mèche / 54% clôture observés)
  sensibilitePivotLTF?: number;      // Nombre de bougies de chaque côté pour valider un S/R (défaut: 5)
  minRetestsSR?: number;             // Touches préalables minimum avant la purge (défaut: 1)
  maxBougiesHorsSR?: number;         // Durée max hors niveau avant rejet comme vraie cassure (défaut: 6 = P90 M15)
  ageMaxSRBougiesLTF?: number;       // Âge maximal du S/R en bougies LTF pour privilégier les zones fraîches (défaut: 60)
  profondeurMinSweepATR?: number;    // Dépassement min au-delà du S/R en ATR LTF (défaut: 0.15)
  profondeurMaxSweepATR?: number;    // Dépassement max au-delà du S/R en ATR LTF (défaut: 2.5)
  maxLookbackBougiesGraph?: number;  // Nombre de bougies du graphique analysées (défaut: 300)

  // ─── Directions ───
  activerAchat?: boolean;
  activerVente?: boolean;

  // ─── Visuels sur le graphique ───
  modeVisuel?: 'EPURE' | 'COMPLET' | string;
  afficherLigneSR?: boolean;
  afficherPointExtremeSweep?: boolean;
  afficherBadgeSignal?: boolean;
  bullColor?: string;
  bearColor?: string;
}

/**
 * Signal individuel de Liquidation + Réintégration détecté (en LTF ou sur le TF courant)
 */
export interface SignalLiquidationReintegrationLTF {
  id: string;
  direction: 'ACHAT' | 'VENTE';
  modeDetecte: 'MECHE_PURE' | 'CLOTURE_HORS_SR';
  timeframeAnalyse: string;
  niveauSR: number;
  extremeSweep: number;
  profondeurATR: number;
  nbBougiesHorsSR: number;
  nbCloturesHorsSR: number;
  touchesAvant: number;
  ageSRBougiesLTF: number;
  tempsDebutSRGraph: number | string;
  tempsSignalGraph: number | string;
  indexSignalGraph: number;
  tempsReintegrationLTF: number;
}

export interface ResultatLiquidationReintegrationLTF {
  signaux: SignalLiquidationReintegrationLTF[];
  timeframeUtilise: string;
  primitives: VisualPrimitives;
  statistiques: {
    totalSignaux: number;
    totalAchats: number;
    totalVentes: number;
    totalMechesPures: number;
    totalCloturesPuisReint: number;
    profondeurMoyenneATR: number;
    dureeMoyenneHorsSR: number;
  };
}

interface PivotDetecte {
  index: number;
  prix: number;
  tempsSec: number;
}

// ─── ⏱️ Utilitaires Timeframe & Projection Multi-Timeframe ─────────────────────

/**
 * Convertit un code d'unité de temps en durée en secondes.
 *
 * Exemple : tfEnSecondes('4h') // 14400
 */
export function tfEnSecondes(tf?: string): number {
  if (!tf) return 14400;
  const norm = tf.trim().toUpperCase();
  const table: Record<string, number> = {
    '1M': 60, M1: 60,
    '5M': 300, M5: 300,
    '15M': 900, M15: 900,
    '30M': 1800, M30: 1800,
    '1H': 3600, H1: 3600, '60': 3600,
    '4H': 14400, H4: 14400, '240': 14400,
    '1D': 86400, D1: 86400, '1440': 86400,
  };
  return table[norm] ?? 14400;
}

/**
 * Détermine le Lower Timeframe optimal à analyser selon le graphique courant :
 * - En mode 'AUTO', associe H4 ➔ M15 (validé par 76.1% de présence et Top Lift 1.89x),
 *   D1 ➔ H1, H1 ➔ M15, M30/M15 ➔ M5.
 *
 * Exemple : resoudreTimeframeLTF('AUTO', '4h') // 'M15'
 */
export function resoudreTimeframeLTF(
  timeframeLTF?: string,
  chartTimeframe?: string
): string {
  const choix = (timeframeLTF || 'AUTO').trim().toUpperCase();
  if (choix === 'ACTUEL') return 'ACTUEL';

  const aliasDirects: Record<string, string> = {
    M5: 'M5', '5M': 'M5',
    M15: 'M15', '15M': 'M15',
    M30: 'M30', '30M': 'M30',
    H1: 'H1', '1H': 'H1',
  };
  if (aliasDirects[choix]) {
    return aliasDirects[choix];
  }

  // Correspondance automatique HTF ➔ LTF optimale issue de l'analyse des trades
  const tfChartSec = tfEnSecondes(chartTimeframe);
  if (tfChartSec >= 86400) return 'H1';
  if (tfChartSec >= 14400) return 'M15';
  if (tfChartSec >= 3600) return 'M15';
  if (tfChartSec >= 900) return 'M5';
  return 'ACTUEL';
}

/**
 * Projette un timestamp LTF vers l'index exact de la bougie du graphique courant
 * (H4, H1, etc.) qui le contient, afin de tracer les visuels sans décalage.
 */
function projeterSurBougieGraphique(
  tempsLTFSec: number,
  bougiesGraph: Bougie[],
  tempsGraphSec: number[]
): { index: number; time: number | string } {
  let g = 0;
  let d = tempsGraphSec.length - 1;
  let matchIndex = 0;

  while (g <= d) {
    const mid = (g + d) >>> 1;
    if (tempsGraphSec[mid] <= tempsLTFSec) {
      matchIndex = mid;
      g = mid + 1;
    } else {
      d = mid - 1;
    }
  }

  return {
    index: matchIndex,
    time: bougiesGraph[matchIndex].time,
  };
}

/**
 * Reconstruit les bougies LTF à partir de `donneesM1` en coupant strictement
 * à la fin de la dernière bougie affichée sur le graphique (zéro fuite future).
 */
function preparerBougiesAnalyseLTF(
  bougiesGraph: Bougie[],
  tempsGraphSec: number[],
  tfCible: string,
  maxLookbackBougiesGraph: number,
  donneesM1?: Bougie[],
  chartTimeframe?: string
): { bougiesLTF: Bougie[]; timeframeEffectif: string } {
  const memeTimeframe =
    Boolean(chartTimeframe) && tfEnSecondes(chartTimeframe) === tfEnSecondes(tfCible);

  if (tfCible === 'ACTUEL' || memeTimeframe || !donneesM1 || donneesM1.length < 30) {
    const debut = Math.max(0, bougiesGraph.length - maxLookbackBougiesGraph);
    return {
      bougiesLTF: bougiesGraph.slice(debut),
      timeframeEffectif: memeTimeframe && chartTimeframe ? chartTimeframe.toUpperCase() : 'ACTUEL',
    };
  }

  // On inclut toute la dernière bougie visible sur le graphique sans déborder sur la suivante
  const chartSec = tfEnSecondes(chartTimeframe);
  const tempsMaxSec = tempsGraphSec[tempsGraphSec.length - 1] + Math.max(0, chartSec - 60);
  const indexDebutGraph = Math.max(0, bougiesGraph.length - maxLookbackBougiesGraph);
  // Marge de 24h en amont pour amorcer les premiers pivots et l'ATR LTF
  const tempsDebutSec = Math.max(0, tempsGraphSec[indexDebutGraph] - 24 * 3600);

  // Recherche binaire dans donneesM1 pour éviter de parcourir des centaines de milliers de barres
  let g1 = 0;
  let d1 = donneesM1.length - 1;
  let idxDebut = donneesM1.length;
  while (g1 <= d1) {
    const mid = (g1 + d1) >>> 1;
    if (extraireTimestampSecondes(donneesM1[mid].time) >= tempsDebutSec) {
      idxDebut = mid;
      d1 = mid - 1;
    } else {
      g1 = mid + 1;
    }
  }

  let g2 = 0;
  let d2 = donneesM1.length - 1;
  let idxFin = -1;
  while (g2 <= d2) {
    const mid = (g2 + d2) >>> 1;
    if (extraireTimestampSecondes(donneesM1[mid].time) <= tempsMaxSec) {
      idxFin = mid;
      g2 = mid + 1;
    } else {
      d2 = mid - 1;
    }
  }

  if (idxDebut > idxFin || idxFin - idxDebut < 20) {
    const debut = Math.max(0, bougiesGraph.length - maxLookbackBougiesGraph);
    return {
      bougiesLTF: bougiesGraph.slice(debut),
      timeframeEffectif: 'ACTUEL',
    };
  }

  const trancheM1 = donneesM1.slice(idxDebut, idxFin + 1);
  const bougiesLTF = agregerBougies(trancheM1, tfCible);

  if (bougiesLTF.length < 25) {
    const debut = Math.max(0, bougiesGraph.length - maxLookbackBougiesGraph);
    return {
      bougiesLTF: bougiesGraph.slice(debut),
      timeframeEffectif: 'ACTUEL',
    };
  }

  return { bougiesLTF, timeframeEffectif: tfCible };
}

// ─── 📐 Calculs ATR, Pivots S/R et Détection Prix Pure ────────────────────────

function calculerATR14(bougies: Bougie[]): number[] {
  const atrs = new Array<number>(bougies.length).fill(0);
  if (bougies.length === 0) return atrs;

  let sommeTR = 0;
  for (let i = 0; i < bougies.length; i++) {
    const b = bougies[i];
    const tr =
      i === 0
        ? b.high - b.low
        : Math.max(
            b.high - b.low,
            Math.abs(b.high - bougies[i - 1].close),
            Math.abs(b.low - bougies[i - 1].close)
          );

    if (i < 14) {
      sommeTR += tr;
      atrs[i] = sommeTR / (i + 1);
    } else {
      atrs[i] = (atrs[i - 1] * 13 + tr) / 14;
    }
  }
  return atrs;
}

/**
 * Détecte les sommets (Résistances) et creux (Supports) swing locaux sur `bougies`.
 * Un pivot d'index `i` n'est utilisé qu'à partir de `i + sens + 1` pour éviter toute fuite future.
 */
function detecterPivotsSR(
  bougies: Bougie[],
  sens: number
): { supports: PivotDetecte[]; resistances: PivotDetecte[] } {
  const supports: PivotDetecte[] = [];
  const resistances: PivotDetecte[] = [];

  for (let i = sens; i < bougies.length - sens; i++) {
    let estCreux = true;
    let estSommet = true;
    const bas = bougies[i].low;
    const haut = bougies[i].high;

    for (let k = i - sens; k <= i + sens; k++) {
      if (k === i) continue;
      if (bougies[k].low <= bas) estCreux = false;
      if (bougies[k].high >= haut) estSommet = false;
      if (!estCreux && !estSommet) break;
    }

    const tempsSec = extraireTimestampSecondes(bougies[i].time);
    if (estCreux) supports.push({ index: i, prix: bas, tempsSec });
    if (estSommet) resistances.push({ index: i, prix: haut, tempsSec });
  }

  return { supports, resistances };
}

// ─── 🎬 Moteur Principal Liquidation & Réintégration LTF ───────────────────────

/**
 * Détecte les liquidations + réintégrations pures par le mouvement du prix
 * sur un timeframe inférieur (`AUTO` ➔ `M15` en H4) ou courant, puis projette
 * les signaux sur le graphique de trading.
 *
 * Exemple :
 * const res = calculerLiquidationReintegrationLTF(bougiesH4, {
 *   timeframeLTF: 'AUTO',
 *   chartTimeframe: '4h',
 *   donneesM1: bougiesM1,
 * });
 */
export function calculerLiquidationReintegrationLTF(
  bougies: Bougie[],
  parametres: ParametresLiquidationReintegrationLTF = {}
): ResultatLiquidationReintegrationLTF {
  const labels: VisualLabel[] = [];
  const lignes: VisualLine[] = [];
  const points: VisualPoint[] = [];

  const statsVides = {
    totalSignaux: 0,
    totalAchats: 0,
    totalVentes: 0,
    totalMechesPures: 0,
    totalCloturesPuisReint: 0,
    profondeurMoyenneATR: 0,
    dureeMoyenneHorsSR: 0,
  };

  if (!bougies || bougies.length < 25) {
    return {
      signaux: [],
      timeframeUtilise: 'ACTUEL',
      primitives: { labels, lignes, points },
      statistiques: statsVides,
    };
  }

  // 1️⃣ Lecture et sécurisation des paramètres externes (calibrés par l'analyse)
  const modeLiquidation: ModeLiquidationLTF =
    parametres.modeLiquidation || 'MECHE_OU_CLOTURE';
  const sensibilitePivot = Math.max(2, Math.min(12, Math.round(Number(parametres.sensibilitePivotLTF ?? 5))));
  const minRetestsSR = Math.max(0, Math.min(5, Math.round(Number(parametres.minRetestsSR ?? 1))));
  const maxBougiesHorsSR = Math.max(1, Math.min(20, Math.round(Number(parametres.maxBougiesHorsSR ?? 6))));
  const ageMaxSRBougiesLTF = Math.max(10, Math.min(400, Math.round(Number(parametres.ageMaxSRBougiesLTF ?? 60))));
  const profondeurMinSweepATR = Math.max(0.02, Number(parametres.profondeurMinSweepATR ?? 0.15));
  const profondeurMaxSweepATR = Math.max(profondeurMinSweepATR + 0.1, Number(parametres.profondeurMaxSweepATR ?? 2.5));
  const maxLookbackBougiesGraph = Math.max(50, Math.round(Number(parametres.maxLookbackBougiesGraph ?? 300)));

  const activerAchat = parametres.activerAchat !== false;
  const activerVente = parametres.activerVente !== false;

  const modeVisuel = parametres.modeVisuel || 'EPURE';
  const afficherLigneSR = parametres.afficherLigneSR !== false;
  const afficherPointExtremeSweep = parametres.afficherPointExtremeSweep !== false;
  const afficherBadgeSignal = parametres.afficherBadgeSignal !== false;
  const bullColor = parametres.bullColor || '#00E676';
  const bearColor = parametres.bearColor || '#F23645';

  // 2️⃣ Préparation des bougies LTF sans fuite future + table des timestamps du graphique
  const tempsGraphSec = bougies.map((b) => extraireTimestampSecondes(b.time));
  const tfCible = resoudreTimeframeLTF(parametres.timeframeLTF, parametres.chartTimeframe);
  const { bougiesLTF, timeframeEffectif } = preparerBougiesAnalyseLTF(
    bougies,
    tempsGraphSec,
    tfCible,
    maxLookbackBougiesGraph,
    parametres.donneesM1,
    parametres.chartTimeframe
  );

  if (bougiesLTF.length < sensibilitePivot * 2 + 5) {
    return {
      signaux: [],
      timeframeUtilise: timeframeEffectif,
      primitives: { labels, lignes, points },
      statistiques: statsVides,
    };
  }

  // 3️⃣ Calcul des ATR et des pivots S/R sur le timeframe LTF choisi
  const atrsLTF = calculerATR14(bougiesLTF);
  const { supports, resistances } = detecterPivotsSR(bougiesLTF, sensibilitePivot);
  const signauxBruts: SignalLiquidationReintegrationLTF[] = [];

  const analyserDirection = (direction: 'ACHAT' | 'VENTE', pivots: PivotDetecte[]) => {
    const estAchat = direction === 'ACHAT';

    for (const piv of pivots) {
      // On attend que le pivot soit confirmé à droite avant de chercher une liquidation
      const indexDepartScan = piv.index + sensibilitePivot + 1;
      if (indexDepartScan >= bougiesLTF.length) continue;

      let enSweep = false;
      let idxDebutSweep = -1;
      let extremeSweep = piv.prix;
      let nbCloturesHorsSR = 0;
      let touchesAvant = 0;
      let indexDerniereTouche = -999;

      for (let k = indexDepartScan; k < bougiesLTF.length; k++) {
        const b = bougiesLTF[k];
        const atr = Math.max(0.00001, atrsLTF[k]);

        if (!enSweep) {
          // Compte les touches propres dans la zone [±0.30 ATR] qui rebondissent sans casser
          const prixTest = estAchat ? b.low : b.high;
          const rebondPropre = estAchat ? b.close >= piv.prix : b.close <= piv.prix;
          if (Math.abs(prixTest - piv.prix) <= 0.30 * atr && rebondPropre && k - indexDerniereTouche >= 3) {
            touchesAvant++;
            indexDerniereTouche = k;
          }

          const depasseNiveau = estAchat ? b.low < piv.prix : b.high > piv.prix;
          if (!depasseNiveau) continue;

          const clotureDeRetour = estAchat ? b.close > piv.prix : b.close < piv.prix;
          if (clotureDeRetour) {
            // Mèche pure + réintégration sur la même bougie LTF
            const profondeurATR = estAchat ? (piv.prix - b.low) / atr : (b.high - piv.prix) / atr;
            const ageSR = k - piv.index;
            const modeAutorise = modeLiquidation !== 'CLOTURE_OBLIGATOIRE';

            if (
              modeAutorise &&
              touchesAvant >= minRetestsSR &&
              ageSR <= ageMaxSRBougiesLTF &&
              profondeurATR >= profondeurMinSweepATR &&
              profondeurATR <= profondeurMaxSweepATR
            ) {
              const tempsReintSec = extraireTimestampSecondes(b.time);
              const projSignal = projeterSurBougieGraphique(tempsReintSec, bougies, tempsGraphSec);
              const projSR = projeterSurBougieGraphique(piv.tempsSec, bougies, tempsGraphSec);

              signauxBruts.push({
                id: `liq-ltf-${direction}-${k}`,
                direction,
                modeDetecte: 'MECHE_PURE',
                timeframeAnalyse: timeframeEffectif,
                niveauSR: piv.prix,
                extremeSweep: estAchat ? b.low : b.high,
                profondeurATR: Number(profondeurATR.toFixed(2)),
                nbBougiesHorsSR: 1,
                nbCloturesHorsSR: 0,
                touchesAvant,
                ageSRBougiesLTF: ageSR,
                tempsDebutSRGraph: projSR.time,
                tempsSignalGraph: projSignal.time,
                indexSignalGraph: projSignal.index,
                tempsReintegrationLTF: tempsReintSec,
              });
            }
            // Niveau consommé après purge
            break;
          } else {
            // Clôture franche au-delà du S/R ➔ ouverture d'une phase de liquidation potentielle
            enSweep = true;
            idxDebutSweep = k;
            extremeSweep = estAchat ? b.low : b.high;
            nbCloturesHorsSR = 1;
          }
        } else {
          // Mise à jour de l'extrême pendant la phase hors S/R
          if (estAchat && b.low < extremeSweep) extremeSweep = b.low;
          if (!estAchat && b.high > extremeSweep) extremeSweep = b.high;

          const nbBougiesHors = k - idxDebutSweep + 1;
          const clotureDeRetour = estAchat ? b.close > piv.prix : b.close < piv.prix;

          if (clotureDeRetour) {
            const profondeurATR = estAchat
              ? (piv.prix - extremeSweep) / atr
              : (extremeSweep - piv.prix) / atr;
            const ageSR = idxDebutSweep - piv.index;
            const modeAutorise = modeLiquidation !== 'MECHE_PURE_SEULEMENT';

            if (
              modeAutorise &&
              nbBougiesHors <= maxBougiesHorsSR &&
              touchesAvant >= minRetestsSR &&
              ageSR <= ageMaxSRBougiesLTF &&
              profondeurATR >= profondeurMinSweepATR &&
              profondeurATR <= profondeurMaxSweepATR
            ) {
              const tempsReintSec = extraireTimestampSecondes(b.time);
              const projSignal = projeterSurBougieGraphique(tempsReintSec, bougies, tempsGraphSec);
              const projSR = projeterSurBougieGraphique(piv.tempsSec, bougies, tempsGraphSec);

              signauxBruts.push({
                id: `liq-ltf-${direction}-${k}`,
                direction,
                modeDetecte: 'CLOTURE_HORS_SR',
                timeframeAnalyse: timeframeEffectif,
                niveauSR: piv.prix,
                extremeSweep,
                profondeurATR: Number(profondeurATR.toFixed(2)),
                nbBougiesHorsSR: nbBougiesHors,
                nbCloturesHorsSR,
                touchesAvant,
                ageSRBougiesLTF: ageSR,
                tempsDebutSRGraph: projSR.time,
                tempsSignalGraph: projSignal.time,
                indexSignalGraph: projSignal.index,
                tempsReintegrationLTF: tempsReintSec,
              });
            }
            break;
          } else {
            nbCloturesHorsSR++;
            if (nbBougiesHors > maxBougiesHorsSR) {
              // Au-delà du délai, ce n'est plus une purge mais une vraie cassure structurelle
              break;
            }
          }
        }
      }
    }
  };

  if (activerAchat) analyserDirection('ACHAT', supports);
  if (activerVente) analyserDirection('VENTE', resistances);

  // 4️⃣ Déduplication propre par (bougie graphique + direction) : on garde le signal le plus frais / plus profond
  const parBougieEtSens = new Map<string, SignalLiquidationReintegrationLTF>();
  for (const sig of signauxBruts) {
    const cle = `${sig.indexSignalGraph}_${sig.direction}`;
    const existant = parBougieEtSens.get(cle);
    if (!existant || sig.touchesAvant > existant.touchesAvant || sig.profondeurATR > existant.profondeurATR) {
      parBougieEtSens.set(cle, sig);
    }
  }

  const signaux = Array.from(parBougieEtSens.values()).sort(
    (a, b) => a.tempsReintegrationLTF - b.tempsReintegrationLTF
  );

  // Filtrage final dans la fenêtre visuelle des N dernières bougies du graphique
  const indexMinAffichage = Math.max(0, bougies.length - maxLookbackBougiesGraph);
  const signauxVisibles = signaux.filter((s) => s.indexSignalGraph >= indexMinAffichage);

  // 5️⃣ Construction des primitives visuelles propres et lisibles sur le graphique
  let totalAchats = 0;
  let totalVentes = 0;
  let totalMechesPures = 0;
  let totalCloturesPuisReint = 0;
  let sommeProf = 0;
  let sommeDuree = 0;

  for (const sig of signauxVisibles) {
    const estAchat = sig.direction === 'ACHAT';
    const couleur = estAchat ? bullColor : bearColor;

    if (estAchat) totalAchats++;
    else totalVentes++;
    if (sig.modeDetecte === 'MECHE_PURE') totalMechesPures++;
    else totalCloturesPuisReint++;
    sommeProf += sig.profondeurATR;
    sommeDuree += sig.nbBougiesHorsSR;

    if (afficherPointExtremeSweep) {
      points.push({
        id: `${sig.id}-pt`,
        prix: sig.extremeSweep,
        date: sig.tempsSignalGraph,
        couleur,
        rayon: 4,
        style: 'plein',
      });
    }

    if (afficherLigneSR) {
      lignes.push({
        id: `${sig.id}-sr`,
        prix: sig.niveauSR,
        dateDebut: sig.tempsDebutSRGraph,
        dateFin: sig.tempsSignalGraph,
        couleur,
        epaisseur: 1.5,
        style: 'dashed',
        label: modeVisuel === 'COMPLET' ? `S/R ${sig.timeframeAnalyse} (${sig.touchesAvant}T)` : undefined,
      });
    }

    if (afficherBadgeSignal) {
      const texteBadge =
        modeVisuel === 'COMPLET'
          ? `${estAchat ? 'BUY' : 'SELL'} 💧 ${sig.timeframeAnalyse} (${sig.nbBougiesHorsSR}b | ${sig.profondeurATR} ATR)`
          : `${estAchat ? '▲' : '▼'} 💧 ${sig.timeframeAnalyse}`;

      labels.push({
        id: `${sig.id}-lbl`,
        prix: sig.extremeSweep,
        date: sig.tempsSignalGraph,
        texte: texteBadge,
        couleur: '#FFFFFF',
        couleurFond: couleur,
        position: estAchat ? 'below' : 'above',
      });
    }
  }

  const totalSignaux = signauxVisibles.length;
  return {
    signaux: signauxVisibles,
    timeframeUtilise: timeframeEffectif,
    primitives: { labels, lignes, points },
    statistiques: {
      totalSignaux,
      totalAchats,
      totalVentes,
      totalMechesPures,
      totalCloturesPuisReint,
      profondeurMoyenneATR: totalSignaux > 0 ? Number((sommeProf / totalSignaux).toFixed(2)) : 0,
      dureeMoyenneHorsSR: totalSignaux > 0 ? Number((sommeDuree / totalSignaux).toFixed(2)) : 0,
    },
  };
}
