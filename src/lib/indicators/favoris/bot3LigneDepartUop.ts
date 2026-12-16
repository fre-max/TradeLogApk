/**
 * ==============================================================================
 * 🚌 BOT 3 — SPRINT OVERMITIGATION & LIGNE DE DÉPART (3 BOUGIES) v1.1.0
 * ==============================================================================
 * Calibré à la fois sur 26 ans d'historique (2000–2025, split strict CAL 2000–2018
 * vs OOS 2019–2025, spreads réels déduits) ET sur la radiographie des 251 trades
 * manuels enregistrés dans Supabase :
 *
 *  - v1.0 (conservée) : Autoroute UOP non-mitigée courte (~1.0 ATR) + TP R:R fixe + LD3 H4.
 *  - v1.1 (nouveau moteur par défaut) :
 *      1️⃣ GARDE-FOU ARRIÈRE UOP : vérifie qu'il ne reste pas d'aimant non-mitigé
 *         derrière le Stop Loss (évite les chasses de liquidité vers le SL).
 *      2️⃣ BASSIN D'OVERMITIGATION CUMULÉE DEVANT (75 bougies H4, sans effacer
 *         les sous-vagues revisitées !) : restitue la vraie taille visuelle du
 *         couloir travaillé (~4.4 à 4.9 ATR au lieu de 1.0 ATR !).
 *      3️⃣ PLACEMENT DYNAMIQUE DU TP SUR PIVOT INTACT DU BASSIN : ancre le Take Profit
 *         sur le Sommet / Creux Intact coiffant la plage overmitigée (avec arrêt
 *         automatique de sécurité avant tout gros FVG adverse non comblé >= 0.25 ATR),
 *         ou mode Carpet 75 % TP1 + 25 % Sommet Complet du Bassin (~4.9 ATR).
 *      4️⃣ LIGNE DE DÉPART FRACTALE H4 / H1 / HYBRIDE : détecte la boîte de 3 bougies
 *         de même taille soit en H4, soit en H1 à l'intérieur d'une Purge+BOS H4.
 *
 * Exemple d'utilisation :
 * ```ts
 * const res = calculerBot3LigneDepartUop(bougiesH4, {
 *   paireSymbole: 'EURUSD',
 *   versionMoteur: 'v1.1',
 *   timeframeLigneDepart: 'H4',
 *   modePlacementTP: 'PIVOT_EQUILIBRE_BASSIN_OM',
 * });
 * ```
 * ==============================================================================
 */

import { agregerBougies, type Bougie } from '@/lib/chartDataHelper';
import {
  calculerImpactFraisCourtier,
  calculerMediane,
  evaluerAlerteFraisStrategie,
} from '@/lib/brokerFees';
import { lireUS2Y, lireEUR2Y, lireVIX } from '@/data/macroDailyData';
import type {
  VisualBox,
  VisualLabel,
  VisualLine,
  VisualPrimitives,
} from '@/types/indicatorScript';
import type { RapportPerformance, TradeBotSimule } from '@/types/bot';

export type VersionMoteurBot3 = 'v1.0' | 'v1.1';

export type TimeframeLigneDepartBot3 = 'H4' | 'H1' | 'HYBRIDE_H4_OU_H1';

export type ModePlacementTPBot3 =
  | 'PIVOT_EQUILIBRE_BASSIN_OM'
  | 'CARPET_75_TP1_25_SOMMET_OM'
  | 'DERNIER_PIVOT_PLEIN_BASSIN_OM'
  | 'RR_FIXE_V10';

export type ProfilStrategieBot3 =
  | 'CADENCE_RETEST_LIMITE'
  | 'CADENCE_PURGE_ELARGIE'
  | 'SNIPER_CHIRURGICAL'
  | 'FRACTAL_H1_BASSIN_OM'
  | 'PERSONNALISE';

export type ModeExecutionBot3 =
  | 'RETEST_LIMITE_BORD'
  | 'CASSURE_FRACTALE_H1'
  | 'FRACTIONNE_50_CASSURE_50_LIMITE';

export type ModeMoneyManagementBot3 =
  | 'FIXE'
  | 'DRAWDOWN_SCALING'
  | 'REDUCTION_APRES_PERTES';

export interface ParametresBot3LigneDepart {
  paireSymbole?: string;
  chartTimeframe?: string;
  bougiesH1Optionnelles?: Bougie[];
  donneesM1Optionnelles?: Bougie[];

  // 🗂️ Version & Architecture v1.1 (Overmitigation Cumulée + TP Pivot + LD3 H1/H4)
  versionMoteur?: VersionMoteurBot3;
  timeframeLigneDepart?: TimeframeLigneDepartBot3;
  modePlacementTP?: ModePlacementTPBot3;
  fenetreBassinOvermitigationH4?: number; // Fenêtre du bassin cumulé H4 (défaut calibré : 75 bougies)

  // 🎚️ Sélecteur de Profil (Cadence Retest Limite par défaut, bascule en 1 clic vers Sniper ou Fractal H1)
  profilStrategie?: ProfilStrategieBot3;
  modeExecution?: ModeExecutionBot3;

  // 🚌 Géométrie de la Ligne de Départ (3 Bougies H4 ou H1)
  nbBougiesLigneDepart?: number;       // Optimum prouvé sur 26 ans : 3 bougies
  seuilOverlapPourcent?: number;       // Surface partagée par les 3 bougies (30% Cadence, 42% Sniper/H1)
  maxRatioTailleBougies?: number;      // Homogénéité MaxRange/MinRange (défaut : 1.95 - 2.00)
  maxRatioStagnation?: number;         // SpanTotal / MoyRange (défaut : 1.65 - 1.70)

  // 🛣️ Autoroute Overmitigation & Garde-fou UOP Opposé
  minAutorouteDevantAtr?: number;      // Hauteur minimale devant (défaut : 1.0 ATR)
  maxAutorouteOpposeeAtr?: number;     // Hauteur non-mitigée max derrière SL (route opposée vide : 0.65 - 0.75 ATR)
  maxFvgAdverses?: number;             // Nombre max de FVG obstacles sur le trajet (défaut : 1)
  exigerPurgeEtLegerBos?: boolean;     // Exige Sweep opposé + léger BOS avant les 3 bougies
  fenetrePurgeBougiesH4?: number;      // Fenêtre de recherche du Sweep opposé (défaut : 12 bougies H4)
  activerTurboMacroOptionnel?: boolean;// Option désactivée par défaut (100% Price Action pur)

  // ⚔️ Gestion Pendant la Guerre & Frais Courtier
  ratioRRCible?: number;               // R:R de référence / fallback si aucun pivot intact dans la plage
  activerCarpetRunner15?: boolean;     // Garde 15% de la position à Break-Even vers 4R (mode v1.0)
  dureeMaxTradeJours?: number;         // Clôture temporelle de sécurité (défaut : 12 jours)
  spreadFraisPips?: number;            // Spread courtier réaliste en pips (défaut : 1.0)
  commissionPips?: number;             // Commission courtier en pips (défaut : 0.0)
  modeMoneyManagement?: ModeMoneyManagementBot3;

  // 🎨 Rendu Visuel sur le Graphique Replay
  afficherBoiteLigneDepart?: boolean;  // Dessine la boîte cyan des 3 bougies (H4 ou H1)
  afficherCouloirUop?: boolean;        // Dessine le vrai Bassin d'Overmitigation Cumulée (~4.5 ATR en v1.1)
  afficherMarqueurPurge?: boolean;     // Affiche le marqueur de Purge + léger BOS opposé
  afficherZonesPositions?: boolean;    // Dessine les boîtes TP (verte) / SL (rouge)
  afficherBandeauStats?: boolean;      // Affiche le résumé statistique net (Win-Rate en 1er)
}

export interface GeometrieLigneDepart3B {
  idxDebut: number;
  idxFin: number;
  haut: number;
  bas: number;
  span: number;
  moyenneRange: number;
  moyenneAtr: number;
  ratioTailleMaxMin: number;
  ratioStagnation: number;
  overlapPourcent: number;
}

export interface MesureDirectionUop {
  goudronAtr: number;
  ouvertsAtr: number;
  cibleUopPrix: number;
}

export interface CartographieUopBilaterale {
  haut: MesureDirectionUop;
  bas: MesureDirectionUop;
}

export interface PivotIntactOvermitige {
  idxBougie: number;
  prixPivotBrut: number;
  prixCibleSecurise: number;
  distanceAtr: number;
  ratioRR: number;
  tauxCouvertureOvermitigationPct: number;
}

export interface BassinOvermitigationCumulee {
  tailleBassinAtr: number;
  prixFinBassin: number;
  plafondAvantGrosFvgPrix: number | null;
  pivotsIntacts: PivotIntactOvermitige[];
  tpPivotEquilibre: number;
  tpDernierPivotPleinBassin: number;
  ancreUtiliseeLabel: string;
}

export interface InfoPurgeEtBos {
  seqAchat: boolean;
  seqVente: boolean;
  idxPurgeBas: number;
  prixPurgeBas: number;
  idxPurgeHaut: number;
  prixPurgeHaut: number;
}

export interface TradeDetailBot3 {
  id: string;
  versionMoteur: VersionMoteurBot3;
  timeframeLigneDepartUtilise: 'H4' | 'H1';
  profilUtilise: ProfilStrategieBot3;
  modeExecutionUtilise: string;
  modePlacementTPUtilise: string;
  direction: 'long' | 'short';
  indexEntree: number;
  dateEntree: number | string;
  prixEntree: number;
  indexSortie: number;
  dateSortie: number | string;
  prixSortie: number;
  stopLoss: number;
  takeProfit: number;
  takeProfitSommetBassin?: number;
  statut: 'WIN' | 'LOSS' | 'EN_COURS';
  rrBrut: number;
  rrNet: number;
  resultatRNet: number;
  coutFraisEnR: number;
  tailleStopLossPips: number;
  overlap3BPourcent: number;
  goudronDevantAtr: number;
  tailleBassinOvermitigationAtr: number;
  goudronOpposeAtr: number;
  nbObstaclesFvg: number;
  purgeDetectee: boolean;
  dateDebut3B: number | string;
  dateFin3B: number | string;
  haut3B: number;
  bas3B: number;
  descriptionSignal: string;
}

export interface ResultatBot3LigneDepart {
  trades: TradeDetailBot3[];
  statistiques: {
    totalTrades: number;
    gagnants: number;
    perdants: number;
    enCours: number;
    winratePourcent: number;
    profitFactorNet: number;
    esperanceNetteR: number;
    totalNetR: number;
    maxDrawdownR: number;
    coutMoyenFraisEnR: number;
    stopLossMedianPips: number;
    tailleMoyenneBassinAtr: number;
  };
  primitives: VisualPrimitives;
}

// ==============================================================================
// 🛠️ UTILITAIRES TEMPORELS & ATR CAUSAL
// ==============================================================================

// Convertit n'importe quel format de date de bougie en secondes Unix
function convertirTempsEnSecondes(temps: number | string): number {
  if (typeof temps === 'number') return temps > 1e11 ? Math.floor(temps / 1000) : temps;
  const n = Number(temps);
  if (Number.isFinite(n)) return n > 1e11 ? Math.floor(n / 1000) : n;
  const ms = Date.parse(temps);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

// Extrait 'YYYY-MM-DD' UTC pour l'option facultative Turbo Macro
function extraireDateYmd(temps: number | string): string {
  const sec = convertirTempsEnSecondes(temps);
  if (sec <= 0) return '';
  return new Date(sec * 1000).toISOString().slice(0, 10);
}

// Estime la durée d'une bougie de la série en secondes (ex: 3600 pour H1, 14400 pour H4)
function estimerPasTempsSecondes(bougies: Bougie[]): number {
  if (bougies.length < 2) return 14400;
  const ecarts: number[] = [];
  const maxVerif = Math.min(bougies.length - 1, 25);
  for (let i = 1; i <= maxVerif; i++) {
    const dt = convertirTempsEnSecondes(bougies[i].time) - convertirTempsEnSecondes(bougies[i - 1].time);
    if (dt > 0) ecarts.push(dt);
  }
  if (ecarts.length === 0) return 14400;
  ecarts.sort((a, b) => a - b);
  return ecarts[ecarts.length >> 1];
}

// Recherche binaire du premier index dont le temps est >= tCibleSec
function trouverIndexParTemps(bougies: Bougie[], tCibleSec: number): number {
  let g = 0;
  let d = bougies.length;
  while (g < d) {
    const m = (g + d) >> 1;
    if (convertirTempsEnSecondes(bougies[m].time) < tCibleSec) g = m + 1;
    else d = m;
  }
  return g;
}

// Calcule l'ATR(14) de Wilder sans aucun biais futur
function calculerATR14(bougies: Bougie[]): number[] {
  const atr = new Array<number>(bougies.length).fill(0);
  for (let i = 0; i < bougies.length; i++) {
    const b = bougies[i];
    const hl = Math.max(0, b.high - b.low);
    if (i === 0) {
      atr[0] = hl;
    } else {
      const pc = bougies[i - 1].close;
      const tr = Math.max(hl, Math.abs(b.high - pc), Math.abs(b.low - pc));
      atr[i] = i < 14 ? (atr[i - 1] * i + tr) / (i + 1) : (atr[i - 1] * 13 + tr) / 14;
    }
  }
  return atr;
}

// ==============================================================================
// 🚌 BRIQUE 1 — DÉTECTION GÉOMÉTRIQUE DE LA « LIGNE DE DÉPART » (3 BOUGIES H4 OU H1)
// ==============================================================================

/**
 * Mesure si les `nbBougies` (3 par défaut) se terminant à `idxFin` forment une
 * « Ligne de Départ » : bougies de tailles quasi identiques stagnant horizontalement au même prix.
 *
 * Exemple :
 * const ld = mesurerBoiteLigneDepart3Bougies(serieH4, atrH4[idx], idx, 3);
 * if (ld && ld.overlapPourcent >= 40 && ld.ratioTailleMaxMin <= 1.95) { ... }
 */
export function mesurerBoiteLigneDepart3Bougies(
  bougies: Bougie[],
  atrRef: number,
  idxFin: number,
  nbBougies = 3
): GeometrieLigneDepart3B | null {
  const n = Math.max(2, Math.min(5, Math.round(nbBougies)));
  if (idxFin < n + 3 || idxFin >= bougies.length || atrRef <= 1e-9) return null;

  let minR = Infinity;
  let maxR = -Infinity;
  let sommeR = 0;
  let haut = -Infinity;
  let bas = Infinity;
  let interHaut = Infinity;
  let interBas = -Infinity;

  const idxDebut = idxFin - n + 1;
  for (let k = idxDebut; k <= idxFin; k++) {
    const b = bougies[k];
    const r = Math.max(1e-9, b.high - b.low);
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    sommeR += r;
    if (b.high > haut) haut = b.high;
    if (b.low < bas) bas = b.low;
    if (b.high < interHaut) interHaut = b.high;
    if (b.low > interBas) interBas = b.low;
  }

  const moyenneRange = sommeR / n;
  const span = haut - bas;
  const overlapPourcent = Number(
    ((Math.max(0, interHaut - interBas) / Math.max(1e-9, moyenneRange)) * 100).toFixed(1)
  );

  return {
    idxDebut,
    idxFin,
    haut,
    bas,
    span,
    moyenneRange,
    moyenneAtr: moyenneRange / atrRef,
    ratioTailleMaxMin: maxR / Math.max(1e-9, minR),
    ratioStagnation: span / Math.max(1e-9, moyenneRange),
    overlapPourcent,
  };
}

// ==============================================================================
// 🛣️ BRIQUE 2A — GARDE-FOU ARRIÈRE UOP (VÉRIFICATION DE ROUTE OPPOSÉE VIDE)
// ==============================================================================

/**
 * Calcule causalement à l'instant `idxFin` l'asymétrie UOP non-mitigée :
 * - Sert en v1.0 à tracer le petit couloir UOP (~1.0 ATR).
 * - Sert en v1.1 de garde-fou arrière indispensable : garantit qu'il ne reste plus
 *   de poche de liquidité non-mitigée derrière notre Stop Loss (`rDer.goudronAtr <= max`).
 *
 * Exemple :
 * const uop = calculerAutorouteUopMultiVagues(serieH4, atrH4, idx, boite3B);
 */
export function calculerAutorouteUopMultiVagues(
  bougies: Bougie[],
  atr: number[],
  idxFin: number,
  boite: { haut: number; bas: number },
  nbBougiesBoite = 3,
  multZigZagAtr = 1.5,
  lookbackBars = 200
): CartographieUopBilaterale | null {
  const atrRef = atr[idxFin];
  if (!atrRef || atrRef <= 1e-9) return null;

  const debut = Math.max(15, idxFin - lookbackBars);
  const lenFenetre = idxFin - debut + 1;
  if (lenFenetre < 40) return null;

  const pivots: Array<{ idx: number; prix: number; estHaut: boolean }> = [];
  let dir = 0;
  let extPrix = bougies[debut].close;
  let extIdx = debut;

  for (let i = debut + 1; i <= idxFin; i++) {
    const b = bougies[i];
    const seuil = Math.max(1e-8, (atr[i] || atrRef) * multZigZagAtr);
    if (dir === 0) {
      if (b.high - extPrix >= seuil) {
        pivots.push({ idx: debut, prix: bougies[debut].low, estHaut: false });
        dir = 1;
        extPrix = b.high;
        extIdx = i;
      } else if (extPrix - b.low >= seuil) {
        pivots.push({ idx: debut, prix: bougies[debut].high, estHaut: true });
        dir = -1;
        extPrix = b.low;
        extIdx = i;
      }
    } else if (dir === 1) {
      if (b.high > extPrix) {
        extPrix = b.high;
        extIdx = i;
      } else if (extPrix - b.low >= seuil) {
        pivots.push({ idx: extIdx, prix: extPrix, estHaut: true });
        dir = -1;
        extPrix = b.low;
        extIdx = i;
      }
    } else {
      if (b.low < extPrix) {
        extPrix = b.low;
        extIdx = i;
      } else if (b.high - extPrix >= seuil) {
        pivots.push({ idx: extIdx, prix: extPrix, estHaut: false });
        dir = 1;
        extPrix = b.high;
        extIdx = i;
      }
    }
  }

  if (dir !== 0 && pivots.length > 0 && extIdx > pivots[pivots.length - 1].idx) {
    pivots.push({ idx: extIdx, prix: extPrix, estHaut: dir === 1 });
  }
  if (pivots.length < 3) return null;

  const pas = atrRef * 0.20;
  const NB_DEMI = 32;
  const NB_PALIERS = 64;
  const centre = 0.5 * (boite.haut + boite.bas);
  const plancher = centre - NB_DEMI * pas;

  const maxFutur = new Float64Array(lenFenetre + 1);
  const minFutur = new Float64Array(lenFenetre + 1);
  maxFutur[lenFenetre] = -Infinity;
  minFutur[lenFenetre] = Infinity;
  for (let k = idxFin; k >= debut; k--) {
    const o = k - debut;
    maxFutur[o] = bougies[k].high > maxFutur[o + 1] ? bougies[k].high : maxFutur[o + 1];
    minFutur[o] = bougies[k].low < minFutur[o + 1] ? bougies[k].low : minFutur[o + 1];
  }

  const sommeBougies = new Int16Array(NB_PALIERS);
  const vDebut = Math.max(0, pivots.length - 11);

  for (let v = vDebut; v < pivots.length - 1; v++) {
    const iA = pivots[v].idx;
    const iB = Math.min(idxFin - nbBougiesBoite, pivots[v + 1].idx);
    if (iB <= iA + 1) continue;

    const compteVague = new Int16Array(NB_PALIERS);
    for (let k = iA; k <= iB; k++) {
      const bk = bougies[k];
      const p0 = Math.max(0, Math.floor((bk.low - plancher) / pas));
      const p1 = Math.min(NB_PALIERS - 1, Math.floor((bk.high - plancher) / pas));
      for (let p = p0; p <= p1; p++) compteVague[p]++;
    }

    const offsetVerif = Math.max(0, Math.min(idxFin, iB + 2) - debut);
    const plusHautApres = maxFutur[offsetVerif];
    const plusBasApres = minFutur[offsetVerif];

    for (let p = 0; p < NB_PALIERS; p++) {
      if (compteVague[p] === 0) continue;
      const pBas = plancher + p * pas;
      const pHaut = pBas + pas;
      const estMitige = plusHautApres >= pBas && plusBasApres <= pHaut;
      if (!estMitige) sommeBougies[p] += compteVague[p];
    }
  }

  function mesurerSens(sens: 1 | -1): MesureDirectionUop {
    const depart = sens === 1 ? boite.haut : boite.bas;
    const pDepart = Math.floor((depart - plancher) / pas);
    let goudron = 0;
    let trou = 0;
    let trousAbsorbes = 0;
    let demarre = false;
    let dernierStep = 0;
    let ouverts = 0;

    for (let s = 1; s <= 26; s++) {
      const p = sens === 1 ? pDepart + s : pDepart - s;
      if (p < 0 || p >= NB_PALIERS) break;
      const sb = sommeBougies[p];
      if (sb > 0) ouverts++;
      const estGoudron = sb >= 3;

      if (!demarre) {
        if (estGoudron && s <= 6) {
          demarre = true;
          goudron = 1;
          dernierStep = s;
        }
      } else if (estGoudron) {
        const ratioTrou = (trousAbsorbes + trou) / (goudron + 1 + trousAbsorbes + trou);
        if (trou <= 2 || ratioTrou <= 0.12) {
          trousAbsorbes += trou;
          trou = 0;
          goudron++;
          dernierStep = s;
        } else {
          break;
        }
      } else {
        trou++;
        if (trou > 3) break;
      }
    }

    return {
      goudronAtr: Number(((goudron * pas) / atrRef).toFixed(2)),
      ouvertsAtr: Number(((ouverts * pas) / atrRef).toFixed(2)),
      cibleUopPrix:
        sens === 1
          ? depart + Math.max(2, dernierStep) * pas
          : depart - Math.max(2, dernierStep) * pas,
    };
  }

  return {
    haut: mesurerSens(1),
    bas: mesurerSens(-1),
  };
}

// ==============================================================================
// 🧭 BRIQUE 2B (NOUVEAU v1.1) — BASSIN D'OVERMITIGATION CUMULÉE & AIMANT PIVOT TP
// ==============================================================================

/**
 * Reproduit fidèlement la lecture visuelle du trader en backtest manuel (validée sur 251 trades Supabase) :
 * - Ne supprime PAS les sous-vagues revisitées par des pull-backs internes : plus plusieurs sous-vagues
 *   ont traversé un niveau, PLUS la route est over-mitigée (16 bougies/palier en médiane sur ~4.4 ATR !).
 * - Détecte le 1er gros FVG adverse non comblé (>= 0.25 ATR) pour bloquer le TP juste avant l'imbalance.
 * - Identifie tous les Sommets/Creux Intacts (D5) coiffant cette plage d'Overmitigation Cumulée (>= 85% couverte).
 *
 * Exemple :
 * const bassin = calculerBassinOvermitigationCumuleeEtPivots(serieH4, atrH4, idxH4, 1, 1.0820, 1.0790, 2.4, 75);
 * console.log(bassin.tailleBassinAtr, bassin.tpPivotEquilibre);
 */
export function calculerBassinOvermitigationCumuleeEtPivots(
  bougiesH4: Bougie[],
  atrH4: number[],
  idxH4: number,
  sens: 1 | -1,
  prixEntree: number,
  stopLoss: number,
  rrFallback = 2.4,
  fenetreBougiesH4 = 75
): BassinOvermitigationCumulee {
  const atrRef = atrH4[idxH4] || 1e-4;
  const estAchat = sens === 1;
  const risque = Math.max(1e-7, Math.abs(prixEntree - stopLoss));
  const lookback = Math.max(35, Math.min(160, Math.round(fenetreBougiesH4)));
  const debut = Math.max(8, idxH4 - lookback);

  // 1️⃣ Découpage vertical fin (0.10 ATR jusqu'à 8.0 ATR devant le prix d'entrée)
  const pas = atrRef * 0.10;
  const MAX_STEPS = 80;
  const touchesCumulees = new Int16Array(MAX_STEPS);

  for (let k = debut; k <= idxH4; k++) {
    const b = bougiesH4[k];
    for (let s = 0; s < MAX_STEPS; s++) {
      const niveau = estAchat ? prixEntree + (s + 0.5) * pas : prixEntree - (s + 0.5) * pas;
      if (niveau >= b.low && niveau <= b.high) {
        touchesCumulees[s]++;
      }
    }
  }

  // 2️⃣ Mesure de la portée continue de l'Overmitigation Cumulée (>= 3 bougies, micro-trou <= 0.40 ATR toléré)
  let finStep = 0;
  let trou = 0;
  for (let s = 0; s < MAX_STEPS; s++) {
    if (touchesCumulees[s] >= 3) {
      finStep = s + 1;
      trou = 0;
    } else {
      trou++;
      if (trou > 4) break;
    }
  }

  const tailleBassinAtr = Number(((finStep * pas) / atrRef).toFixed(2));
  const distBassinBrute = Math.max(2.0 * pas, finStep * pas);
  const prixFinBassinBrut = estAchat ? prixEntree + distBassinBrute : prixEntree - distBassinBrute;

  // 3️⃣ Détection du 1er gros FVG adverse non comblé (>= 0.25 ATR de haut) situé au-delà de 1.7R
  let plafondFvg: number | null = null;
  for (let m = idxH4; m >= Math.max(2, idxH4 - 95); m--) {
    const b0 = bougiesH4[m - 2];
    const b2 = bougiesH4[m];
    if (estAchat && b2.high < b0.low) {
      let maxDepuis = -Infinity;
      for (let q = m + 1; q <= idxH4; q++) {
        if (bougiesH4[q].high > maxDepuis) maxDepuis = bougiesH4[q].high;
      }
      const basRestant = Math.max(b2.high, maxDepuis);
      if (b0.low - basRestant >= 0.25 * atrRef && basRestant > prixEntree + 1.7 * risque) {
        if (plafondFvg === null || basRestant < plafondFvg) plafondFvg = basRestant;
      }
    } else if (!estAchat && b2.low > b0.high) {
      let minDepuis = Infinity;
      for (let q = m + 1; q <= idxH4; q++) {
        if (bougiesH4[q].low < minDepuis) minDepuis = bougiesH4[q].low;
      }
      const hautRestant = Math.min(b2.low, minDepuis);
      if (hautRestant - b0.high >= 0.25 * atrRef && hautRestant < prixEntree - 1.7 * risque) {
        if (plafondFvg === null || hautRestant > plafondFvg) plafondFvg = hautRestant;
      }
    }
  }

  // 4️⃣ Identification des Sommets / Creux Intacts (D5) coiffant le bassin d'Overmitigation (>= 85% couverts)
  const pivotsIntacts: PivotIntactOvermitige[] = [];
  for (let i = idxH4 - 5; i >= Math.max(6, debut); i--) {
    const val = estAchat ? bougiesH4[i].high : bougiesH4[i].low;
    const dist = estAchat ? val - prixEntree : prixEntree - val;
    const distAtr = dist / atrRef;
    const rr = dist / risque;
    if (distAtr < 1.3 || rr < 1.7 || distAtr > 7.5) continue;

    let estPivot = true;
    for (let d = 1; d <= 5; d++) {
      if (estAchat) {
        if (bougiesH4[i - d].high > val || bougiesH4[i + d].high >= val) {
          estPivot = false;
          break;
        }
      } else if (bougiesH4[i - d].low < val || bougiesH4[i + d].low <= val) {
        estPivot = false;
        break;
      }
    }
    if (!estPivot) continue;

    // Doit être encore INTACT (non purgé entre sa création et idxH4)
    let intact = true;
    for (let k = i + 1; k <= idxH4; k++) {
      if (estAchat ? bougiesH4[k].high > val : bougiesH4[k].low < val) {
        intact = false;
        break;
      }
    }
    if (!intact) continue;

    const nbStepsVerif = Math.max(3, Math.min(MAX_STEPS, Math.floor((dist - 0.15 * atrRef) / pas)));
    let stepsSolides = 0;
    for (let s = 0; s < nbStepsVerif; s++) {
      if (touchesCumulees[s] >= 3) stepsSolides++;
    }
    const pctCouverture = Number(((stepsSolides / nbStepsVerif) * 100).toFixed(1));
    if (pctCouverture < 85) continue;

    // Évite les pivots situés derrière un gros mur FVG adverse non comblé
    if (plafondFvg !== null) {
      if (estAchat && val > plafondFvg + 0.05 * atrRef) continue;
      if (!estAchat && val < plafondFvg - 0.05 * atrRef) continue;
    }

    const prixCibleSecurise = estAchat ? val - 0.05 * atrRef : val + 0.05 * atrRef;
    pivotsIntacts.push({
      idxBougie: i,
      prixPivotBrut: val,
      prixCibleSecurise,
      distanceAtr: Number(distAtr.toFixed(2)),
      ratioRR: Number((Math.abs(prixCibleSecurise - prixEntree) / risque).toFixed(2)),
      tauxCouvertureOvermitigationPct: pctCouverture,
    });
  }

  pivotsIntacts.sort((a, b) => a.distanceAtr - b.distanceAtr);

  // 5️⃣ Sélection de l'ancre optimale (Zone 41.9% WR des WINs manuels [1.9R .. 3.4R] vs Plein Bassin complet)
  let tpBase = estAchat ? prixEntree + rrFallback * risque : prixEntree - rrFallback * risque;
  if (plafondFvg !== null) {
    if (estAchat && tpBase > plafondFvg) tpBase = plafondFvg;
    if (!estAchat && tpBase < plafondFvg) tpBase = plafondFvg;
  }

  const pivotsEquilibres = pivotsIntacts.filter((p) => p.ratioRR >= 1.9 && p.ratioRR <= 3.45);
  let tpPivotEquilibre = tpBase;
  let ancreUtiliseeLabel = plafondFvg !== null && tpBase === plafondFvg ? 'Plafond avant FVG' : `Cible OM ${rrFallback}R`;

  if (pivotsEquilibres.length > 0) {
    const choisi = pivotsEquilibres[pivotsEquilibres.length - 1];
    tpPivotEquilibre = choisi.prixCibleSecurise;
    ancreUtiliseeLabel = `Pivot Intact OM (${choisi.distanceAtr} ATR)`;
  }

  const dernierPivot = pivotsIntacts.length > 0 ? pivotsIntacts[pivotsIntacts.length - 1] : null;
  const tpDernierPivotPleinBassin = dernierPivot ? dernierPivot.prixCibleSecurise : prixFinBassinBrut;
  const prixFinBassin = dernierPivot ? dernierPivot.prixPivotBrut : prixFinBassinBrut;

  return {
    tailleBassinAtr,
    prixFinBassin,
    plafondAvantGrosFvgPrix: plafondFvg,
    pivotsIntacts,
    tpPivotEquilibre,
    tpDernierPivotPleinBassin,
    ancreUtiliseeLabel,
  };
}

// ==============================================================================
// 🧹 BRIQUE 3 — PURGE DE LIQUIDITÉ OPPOSÉE + LÉGER BOS & OBSTACLES FVG
// ==============================================================================

/**
 * Détecte si, juste avant la Ligne de Départ (H4 ou H1), le marché est allé purger la liquidité opposée
 * (Sweep d'un sommet/creux de 25 bougies H4) puis a effectué un léger BOS interne sans violer cet extrême.
 *
 * Exemple :
 * const purge = detecterPurgeEtLegerBosOpposes(serieH4, atrH4, idx, boite3B, 12);
 */
export function detecterPurgeEtLegerBosOpposes(
  bougies: Bougie[],
  atr: number[],
  idxFin: number,
  boite: { haut: number; bas: number },
  fenetrePurge = 12,
  fenetreStructure = 25,
  margeBoite = 3
): InfoPurgeEtBos {
  const vide: InfoPurgeEtBos = {
    seqAchat: false,
    seqVente: false,
    idxPurgeBas: idxFin,
    prixPurgeBas: boite.bas,
    idxPurgeHaut: idxFin,
    prixPurgeHaut: boite.haut,
  };

  const atrRef = atr[idxFin];
  if (!atrRef || atrRef <= 1e-9) return vide;

  const debut = idxFin - fenetrePurge;
  if (debut < fenetreStructure + 2) return vide;

  let idxMin = -1;
  let valMin = Infinity;
  let idxMax = -1;
  let valMax = -Infinity;

  const finRecherchePurge = Math.max(debut, idxFin - Math.max(1, margeBoite));
  for (let k = debut; k <= finRecherchePurge; k++) {
    if (bougies[k].low < valMin) {
      valMin = bougies[k].low;
      idxMin = k;
    }
    if (bougies[k].high > valMax) {
      valMax = bougies[k].high;
      idxMax = k;
    }
  }

  let purgeSsl = false;
  let bosHaussier = false;
  if (idxMin > fenetreStructure) {
    let plusBasAvant = Infinity;
    for (let j = idxMin - fenetreStructure; j < idxMin; j++) {
      if (bougies[j].low < plusBasAvant) plusBasAvant = bougies[j].low;
    }
    purgeSsl = valMin < plusBasAvant && plusBasAvant - valMin <= 2.0 * atrRef;
    const plafondBougieSweep = bougies[idxMin].high;
    let viole = false;
    for (let k = idxMin + 1; k <= idxFin; k++) {
      if (bougies[k].low < valMin) viole = true;
      if (bougies[k].close > plafondBougieSweep) bosHaussier = true;
    }
    if (viole) bosHaussier = false;
  }

  let purgeBsl = false;
  let bosBaissier = false;
  if (idxMax > fenetreStructure) {
    let plusHautAvant = -Infinity;
    for (let j = idxMax - fenetreStructure; j < idxMax; j++) {
      if (bougies[j].high > plusHautAvant) plusHautAvant = bougies[j].high;
    }
    purgeBsl = valMax > plusHautAvant && valMax - plusHautAvant <= 2.0 * atrRef;
    const plancherBougieSweep = bougies[idxMax].low;
    let viole = false;
    for (let k = idxMax + 1; k <= idxFin; k++) {
      if (bougies[k].high > valMax) viole = true;
      if (bougies[k].close < plancherBougieSweep) bosBaissier = true;
    }
    if (viole) bosBaissier = false;
  }

  const seqAchat =
    purgeSsl &&
    bosHaussier &&
    boite.bas >= valMin &&
    boite.bas - valMin <= 2.2 * atrRef;

  const seqVente =
    purgeBsl &&
    bosBaissier &&
    boite.haut <= valMax &&
    valMax - boite.haut <= 2.2 * atrRef;

  return {
    seqAchat,
    seqVente,
    idxPurgeBas: idxMin >= 0 ? idxMin : idxFin,
    prixPurgeBas: Number.isFinite(valMin) ? valMin : boite.bas,
    idxPurgeHaut: idxMax >= 0 ? idxMax : idxFin,
    prixPurgeHaut: Number.isFinite(valMax) ? valMax : boite.haut,
  };
}

// Compte causalement les FVG adverses non comblés dans le couloir [prixEntree -> prixCible]
function compterObstaclesFvgAdverses(
  bougies: Bougie[],
  idxCourant: number,
  estAchat: boolean,
  prixEntree: number,
  prixCible: number,
  lookback = 90
): number {
  const bas = Math.min(prixEntree, prixCible);
  const haut = Math.max(prixEntree, prixCible);
  let obstacles = 0;

  for (let i = Math.max(2, idxCourant - lookback); i <= idxCourant; i++) {
    const b0 = bougies[i - 2];
    const b2 = bougies[i];
    if (estAchat && b2.high < b0.low && b0.low > bas && b2.high < haut) {
      let comble = false;
      for (let k = i + 1; k <= idxCourant; k++) {
        if (bougies[k].high >= b0.low) {
          comble = true;
          break;
        }
      }
      if (!comble) obstacles++;
    } else if (!estAchat && b2.low > b0.high && b2.low > bas && b0.high < haut) {
      let comble = false;
      for (let k = i + 1; k <= idxCourant; k++) {
        if (bougies[k].low <= b0.high) {
          comble = true;
          break;
        }
      }
      if (!comble) obstacles++;
    }
  }
  return obstacles;
}

// Évalue l'option facultative Turbo Macro (100% causale sur données obligataires / VIX J-1)
function lireBiaisTurboMacroOptionnel(pairePropre: string, dateYmd: string): 1 | -1 | 0 {
  if (!dateYmd) return 0;
  const estJpyCross = pairePropre.endsWith('JPY') && !pairePropre.startsWith('USD');
  if (estJpyCross) {
    const v1 = lireVIX(dateYmd, 1);
    const v6 = lireVIX(dateYmd, 6);
    if (v1 && v6) {
      const dv = (v1.valeur - v6.valeur) / Math.max(10, v6.valeur);
      if (dv <= -0.05) return 1;
      if (dv >= 0.08) return -1;
    }
    return 0;
  }

  const u1 = lireUS2Y(dateYmd, 1);
  const u6 = lireUS2Y(dateYmd, 6);
  if (pairePropre === 'EURUSD') {
    const e1 = lireEUR2Y(dateYmd, 1);
    const e6 = lireEUR2Y(dateYmd, 6);
    if (u1 && u6 && e1 && e6) {
      const diff = e1.valeur - u1.valeur - (e6.valeur - u6.valeur);
      if (diff >= 0.04) return 1;
      if (diff <= -0.04) return -1;
    }
    return 0;
  }

  if (u1 && u6) {
    const signeUSD: 1 | -1 = pairePropre.startsWith('USD') ? 1 : -1;
    const du = u1.valeur - u6.valeur;
    if (du >= 0.05) return signeUSD;
    if (du <= -0.05) return signeUSD === 1 ? -1 : 1;
  }
  return 0;
}

// Résout les paramètres effectifs à partir de la version (v1.0 ou v1.1) et du profil sélectionné en 1 clic
export function resoudreProfilBot3(parametres: ParametresBot3LigneDepart) {
  const version: VersionMoteurBot3 = parametres.versionMoteur ?? 'v1.1';
  const profil: ProfilStrategieBot3 = parametres.profilStrategie ?? 'CADENCE_RETEST_LIMITE';
  const modeTPDefautVersion: ModePlacementTPBot3 =
    version === 'v1.0' ? 'RR_FIXE_V10' : 'PIVOT_EQUILIBRE_BASSIN_OM';

  if (profil === 'CADENCE_RETEST_LIMITE') {
    return {
      version,
      profil,
      timeframeLD: (parametres.timeframeLigneDepart ?? 'H4') as TimeframeLigneDepartBot3,
      modePlacementTP: (parametres.modePlacementTP ?? modeTPDefautVersion) as ModePlacementTPBot3,
      modeExecution: (parametres.modeExecution ?? 'RETEST_LIMITE_BORD') as ModeExecutionBot3,
      nbBougies: 3,
      seuilOverlapPct: 30,
      maxRatioTaille: 2.0,
      maxStagnation: 1.70,
      minGoudronDevant: 1.0,
      maxGoudronOppose: 0.75,
      minRatioAsym: 1.5,
      minBassinOmAtr: version === 'v1.1' ? 2.2 : 0,
      exigerPurgeBos: false,
      maxFvg: 1,
      rrCible: parametres.ratioRRCible ?? 2.45,
    };
  }

  if (profil === 'CADENCE_PURGE_ELARGIE') {
    return {
      version,
      profil,
      timeframeLD: (parametres.timeframeLigneDepart ?? 'H4') as TimeframeLigneDepartBot3,
      modePlacementTP: (parametres.modePlacementTP ?? modeTPDefautVersion) as ModePlacementTPBot3,
      modeExecution: (parametres.modeExecution ?? 'CASSURE_FRACTALE_H1') as ModeExecutionBot3,
      nbBougies: 3,
      seuilOverlapPct: 30,
      maxRatioTaille: 2.0,
      maxStagnation: 1.70,
      minGoudronDevant: 0.9,
      maxGoudronOppose: 0.8,
      minRatioAsym: 1.3,
      minBassinOmAtr: version === 'v1.1' ? 2.2 : 0,
      exigerPurgeBos: true,
      maxFvg: 1,
      rrCible: parametres.ratioRRCible ?? 2.2,
    };
  }

  if (profil === 'SNIPER_CHIRURGICAL') {
    return {
      version,
      profil,
      timeframeLD: (parametres.timeframeLigneDepart ?? 'H4') as TimeframeLigneDepartBot3,
      modePlacementTP: (parametres.modePlacementTP ?? modeTPDefautVersion) as ModePlacementTPBot3,
      modeExecution: (parametres.modeExecution ?? 'CASSURE_FRACTALE_H1') as ModeExecutionBot3,
      nbBougies: 3,
      seuilOverlapPct: 42,
      maxRatioTaille: 1.95,
      maxStagnation: 1.65,
      minGoudronDevant: 1.1,
      maxGoudronOppose: 0.65,
      minRatioAsym: 1.5,
      minBassinOmAtr: version === 'v1.1' ? 2.2 : 0,
      exigerPurgeBos: true,
      maxFvg: 1,
      rrCible: parametres.ratioRRCible ?? 2.2,
    };
  }

  if (profil === 'FRACTAL_H1_BASSIN_OM') {
    return {
      version: 'v1.1' as VersionMoteurBot3,
      profil,
      timeframeLD: (parametres.timeframeLigneDepart ?? 'HYBRIDE_H4_OU_H1') as TimeframeLigneDepartBot3,
      modePlacementTP: (parametres.modePlacementTP ?? 'PIVOT_EQUILIBRE_BASSIN_OM') as ModePlacementTPBot3,
      modeExecution: (parametres.modeExecution ?? 'CASSURE_FRACTALE_H1') as ModeExecutionBot3,
      nbBougies: 3,
      seuilOverlapPct: 42,
      maxRatioTaille: 1.95,
      maxStagnation: 1.65,
      minGoudronDevant: 0.85,
      maxGoudronOppose: 0.65,
      minRatioAsym: 1.4,
      minBassinOmAtr: 2.5,
      exigerPurgeBos: true,
      maxFvg: 1,
      rrCible: parametres.ratioRRCible ?? 2.4,
    };
  }

  // Mode PERSONNALISE : respecte intégralement chaque curseur manuel
  return {
    version,
    profil,
    timeframeLD: (parametres.timeframeLigneDepart ?? 'H4') as TimeframeLigneDepartBot3,
    modePlacementTP: (parametres.modePlacementTP ?? modeTPDefautVersion) as ModePlacementTPBot3,
    modeExecution: (parametres.modeExecution ?? 'RETEST_LIMITE_BORD') as ModeExecutionBot3,
    nbBougies: Math.max(2, Math.min(5, Math.round(Number(parametres.nbBougiesLigneDepart ?? 3)))),
    seuilOverlapPct: Math.max(15, Math.min(75, Number(parametres.seuilOverlapPourcent ?? 35))),
    maxRatioTaille: Math.max(1.3, Math.min(3.0, Number(parametres.maxRatioTailleBougies ?? 1.95))),
    maxStagnation: Math.max(1.2, Math.min(2.3, Number(parametres.maxRatioStagnation ?? 1.65))),
    minGoudronDevant: Math.max(0.4, Math.min(3.0, Number(parametres.minAutorouteDevantAtr ?? 1.0))),
    maxGoudronOppose: Math.max(0.2, Math.min(2.0, Number(parametres.maxAutorouteOpposeeAtr ?? 0.7))),
    minRatioAsym: 1.4,
    minBassinOmAtr: version === 'v1.1' ? 2.0 : 0,
    exigerPurgeBos: Boolean(parametres.exigerPurgeEtLegerBos ?? false),
    maxFvg: Math.max(0, Math.min(5, Math.round(Number(parametres.maxFvgAdverses ?? 1)))),
    rrCible: Math.max(1.0, Math.min(6.0, Number(parametres.ratioRRCible ?? 2.4))),
  };
}

// ==============================================================================
// ⚔️ BRIQUE 4 — SIMULATION D'UNE POSITION (SPREADS RÉELS & CARPET SOMMET BASSIN)
// ==============================================================================

function simulerSortieTradeBot3(params: {
  serieExec: Bougie[];
  idxEntree: number;
  verifierSlMemeBougie: boolean;
  tFinMaxSec: number;
  estAchat: boolean;
  prixEntree: number;
  stopLoss: number;
  takeProfit: number;
  takeProfitRunnerSommetOm?: number;
  poidsRunnerSommetOm?: number;
  pairePropre: string;
  spreadFraisPips: number;
  commissionPips: number;
  activerCarpet15: boolean;
  minSlPips?: number;
}) {
  const {
    serieExec,
    idxEntree,
    verifierSlMemeBougie,
    tFinMaxSec,
    estAchat,
    prixEntree,
    stopLoss,
    takeProfit,
    takeProfitRunnerSommetOm,
    poidsRunnerSommetOm = 0,
    pairePropre,
    spreadFraisPips,
    commissionPips,
    activerCarpet15,
    minSlPips = 6,
  } = params;

  const risque = estAchat ? prixEntree - stopLoss : stopLoss - prixEntree;
  const gainPot = estAchat ? takeProfit - prixEntree : prixEntree - takeProfit;
  if (risque <= 1e-6 || gainPot <= risque * 0.6) return null;

  const impact = calculerImpactFraisCourtier({
    prixEntree,
    stopLoss,
    takeProfit,
    direction: estAchat ? 'long' : 'short',
    paire: pairePropre,
    spreadPips: spreadFraisPips,
    commissionPips,
  });
  if (impact.tailleStopLossPips < minSlPips) return null;

  if (verifierSlMemeBougie) {
    const b0 = serieExec[idxEntree];
    if (estAchat ? b0.low <= stopLoss : b0.high >= stopLoss) {
      return {
        idxSortie: idxEntree,
        prixSortie: stopLoss,
        statut: 'LOSS' as const,
        rrBrut: impact.rrBrut,
        rrNet: impact.rrNet,
        resultatRNet: Number((-1 - impact.coutFraisEnR).toFixed(2)),
        coutFraisEnR: impact.coutFraisEnR,
        tailleStopLossPips: impact.tailleStopLossPips,
      };
    }
  }

  // Runner : soit Carpet Sommet Bassin OM (25% vers le sommet complet ~4.8 ATR), soit Carpet 15% classique vers 4R
  const utiliserCarpetSommetOm =
    poidsRunnerSommetOm > 0 &&
    takeProfitRunnerSommetOm !== undefined &&
    (estAchat ? takeProfitRunnerSommetOm > takeProfit : takeProfitRunnerSommetOm < takeProfit);

  const activerRunner = utiliserCarpetSommetOm || activerCarpet15;
  const partRunner = utiliserCarpetSommetOm ? poidsRunnerSommetOm : 0.15;
  const partTp1 = 1 - partRunner;
  const tpRunner = utiliserCarpetSommetOm
    ? takeProfitRunnerSommetOm!
    : estAchat
      ? prixEntree + 4.0 * risque
      : prixEntree - 4.0 * risque;
  const rrRunnerBrut = Math.abs(tpRunner - prixEntree) / risque;

  let tp1Atteint = false;
  let idxSortie = serieExec.length - 1;
  let prixSortie = serieExec[idxSortie].close;
  let statut: 'WIN' | 'LOSS' | 'EN_COURS' = 'EN_COURS';
  let rBrutRealise = 0;

  for (let k = idxEntree + 1; k < serieExec.length; k++) {
    const bk = serieExec[k];
    if (!tp1Atteint) {
      const hitSL = estAchat ? bk.low <= stopLoss : bk.high >= stopLoss;
      const hitTP = estAchat ? bk.high >= takeProfit : bk.low <= takeProfit;

      if (hitSL) {
        statut = 'LOSS';
        idxSortie = k;
        prixSortie = stopLoss;
        rBrutRealise = -1;
        break;
      }
      if (hitTP) {
        if (!activerRunner) {
          statut = 'WIN';
          idxSortie = k;
          prixSortie = takeProfit;
          rBrutRealise = impact.rrBrut;
          break;
        }
        tp1Atteint = true;
      }
    } else {
      const hitBE = estAchat ? bk.low <= prixEntree : bk.high >= prixEntree;
      const hitRunner = estAchat ? bk.high >= tpRunner : bk.low <= tpRunner;
      if (hitBE) {
        statut = 'WIN';
        idxSortie = k;
        prixSortie = takeProfit;
        rBrutRealise = partTp1 * impact.rrBrut;
        break;
      }
      if (hitRunner) {
        statut = 'WIN';
        idxSortie = k;
        prixSortie = tpRunner;
        rBrutRealise = partTp1 * impact.rrBrut + partRunner * rrRunnerBrut;
        break;
      }
    }

    if (convertirTempsEnSecondes(bk.time) >= tFinMaxSec) {
      idxSortie = k;
      prixSortie = bk.close;
      const rCloture = (estAchat ? bk.close - prixEntree : prixEntree - bk.close) / risque;
      rBrutRealise = tp1Atteint ? partTp1 * impact.rrBrut + partRunner * Math.max(0, rCloture) : rCloture;
      statut = rBrutRealise - impact.coutFraisEnR > 0 ? 'WIN' : 'LOSS';
      break;
    }
  }

  const resultatRNet =
    statut === 'EN_COURS' ? 0 : Number((rBrutRealise - impact.coutFraisEnR).toFixed(2));
  const rrAffiche = utiliserCarpetSommetOm
    ? Number((partTp1 * impact.rrBrut + partRunner * rrRunnerBrut).toFixed(2))
    : impact.rrBrut;

  return {
    idxSortie,
    prixSortie,
    statut,
    rrBrut: rrAffiche,
    rrNet: Number(Math.max(0, rrAffiche - impact.coutFraisEnR).toFixed(2)),
    resultatRNet,
    coutFraisEnR: impact.coutFraisEnR,
    tailleStopLossPips: impact.tailleStopLossPips,
  };
}

// ==============================================================================
// 🚀 MOTEUR PRINCIPAL & RENDU VISUEL REPLAY DE BOT 3 (v1.0 & v1.1)
// ==============================================================================

/**
 * Exécute Bot 3 (v1.0 ou v1.1) sur les bougies fournies et génère toutes les primitives
 * visuelles Replay : Boîte 3B (H4 ou H1), Bassin Complet d'Overmitigation Cumulée (~4.5 ATR),
 * Ligne d'Aimant Pivot TP, Marqueur Purge+BOS et Boîtes TP/SL.
 *
 * Exemple :
 * const res = calculerBot3LigneDepartUop(bougies, { paireSymbole: 'EURUSD', versionMoteur: 'v1.1' });
 */
export function calculerBot3LigneDepartUop(
  bougies: Bougie[],
  parametres: ParametresBot3LigneDepart = {}
): ResultatBot3LigneDepart {
  const boites: VisualBox[] = [];
  const lignes: VisualLine[] = [];
  const labels: VisualLabel[] = [];

  const statsVides = {
    totalTrades: 0,
    gagnants: 0,
    perdants: 0,
    enCours: 0,
    winratePourcent: 0,
    profitFactorNet: 0,
    esperanceNetteR: 0,
    totalNetR: 0,
    maxDrawdownR: 0,
    coutMoyenFraisEnR: 0,
    stopLossMedianPips: 0,
    tailleMoyenneBassinAtr: 0,
  };

  if (!bougies || bougies.length < 60) {
    return { trades: [], statistiques: statsVides, primitives: { boites, lignes, labels } };
  }

  const pairePropre = (parametres.paireSymbole || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cfg = resoudreProfilBot3(parametres);
  const fenetrePurge = Math.max(6, Math.min(24, Math.round(Number(parametres.fenetrePurgeBougiesH4 ?? 12))));
  const fenetreBassinH4 = Math.max(40, Math.min(150, Math.round(Number(parametres.fenetreBassinOvermitigationH4 ?? 75))));
  const activerTurboMacro = Boolean(parametres.activerTurboMacroOptionnel ?? false);
  const activerCarpet15 = Boolean(parametres.activerCarpetRunner15 ?? false);
  const dureeMaxJours = Math.max(4, Math.min(30, Math.round(Number(parametres.dureeMaxTradeJours ?? 12))));
  const spreadFraisPips = Math.max(0, Number(parametres.spreadFraisPips ?? 1.0));
  const commissionPips = Math.max(0, Number(parametres.commissionPips ?? 0.0));

  const afficherBoiteLD = parametres.afficherBoiteLigneDepart !== false;
  const afficherCouloirUop = parametres.afficherCouloirUop !== false;
  const afficherMarqueurPurge = parametres.afficherMarqueurPurge !== false;
  const afficherZonesPositions = parametres.afficherZonesPositions !== false;
  const afficherBandeauStats = parametres.afficherBandeauStats !== false;

  // 1️⃣ Construction des séries H4 (Bassin Overmitigation) et H1 (Ligne de Départ H1 & Déclencheur fractal)
  const pasChartSec = estimerPasTempsSecondes(bougies);
  const serieH4: Bougie[] = pasChartSec <= 4000 ? agregerBougies(bougies, '4h') : bougies;
  if (serieH4.length < 55) {
    return { trades: [], statistiques: statsVides, primitives: { boites, lignes, labels } };
  }
  const pasH4Sec = Math.max(estimerPasTempsSecondes(serieH4), 14400);
  const atrH4 = calculerATR14(serieH4);

  let serieH1: Bougie[] | null = null;
  if (parametres.bougiesH1Optionnelles && parametres.bougiesH1Optionnelles.length >= 60) {
    serieH1 = parametres.bougiesH1Optionnelles;
  } else if (pasChartSec >= 3000 && pasChartSec <= 4000) {
    serieH1 = bougies;
  } else if (pasChartSec < 3000) {
    serieH1 = agregerBougies(bougies, '1h');
  } else if (parametres.donneesM1Optionnelles && parametres.donneesM1Optionnelles.length > 500) {
    const tMaxReplaySec = convertirTempsEnSecondes(bougies[bougies.length - 1].time) + pasChartSec;
    const idxFinM1 = trouverIndexParTemps(parametres.donneesM1Optionnelles, tMaxReplaySec);
    if (idxFinM1 > 120) {
      serieH1 = agregerBougies(parametres.donneesM1Optionnelles.slice(0, idxFinM1), '1h');
    }
  }
  const atrH1 = serieH1 ? calculerATR14(serieH1) : null;

  const trades: TradeDetailBot3[] = [];
  let dernierTempsSortieSec = -1;

  // 2️⃣ Parcours chronologique H4 (100% causal, une seule position active à la fois)
  const idxDepartBoucle = Math.min(120, Math.max(45, Math.floor(serieH4.length * 0.15)));

  for (let i = idxDepartBoucle; i < serieH4.length - 2; i++) {
    const tFinH4Sec = convertirTempsEnSecondes(serieH4[i].time) + pasH4Sec;
    if (tFinH4Sec <= dernierTempsSortieSec) continue;

    const atrRef = atrH4[i];
    if (atrRef <= 1e-8) continue;

    // A. Recherche de la Ligne de Départ (3 Bougies) en H4 et/ou en H1 selon `cfg.timeframeLD`
    let ldSelectionnee: {
      tfSource: 'H4' | 'H1';
      geom: GeometrieLigneDepart3B;
      dateDebut: number | string;
      dateFin: number | string;
      tFinBoiteSec: number;
      coussinSl: number;
      exigerPurgePourCetteBoite: boolean;
    } | null = null;

    if (cfg.timeframeLD === 'H4' || cfg.timeframeLD === 'HYBRIDE_H4_OU_H1') {
      const ld4 = mesurerBoiteLigneDepart3Bougies(serieH4, atrRef, i, cfg.nbBougies);
      if (
        ld4 &&
        ld4.ratioTailleMaxMin <= cfg.maxRatioTaille &&
        ld4.ratioStagnation <= cfg.maxStagnation &&
        ld4.moyenneAtr >= 0.25 &&
        ld4.moyenneAtr <= 1.35 &&
        ld4.overlapPourcent >= cfg.seuilOverlapPct
      ) {
        ldSelectionnee = {
          tfSource: 'H4',
          geom: ld4,
          dateDebut: serieH4[ld4.idxDebut].time,
          dateFin: serieH4[ld4.idxFin].time,
          tFinBoiteSec: tFinH4Sec,
          coussinSl: 0.15 * atrRef,
          exigerPurgePourCetteBoite: cfg.exigerPurgeBos,
        };
      }
    }

    // Détection Ligne de Départ Fractale en H1 (3 bougies H1 en fin de bougie H4, protégée par Purge+BOS H4 contre le bruit intraday)
    if (
      !ldSelectionnee &&
      serieH1 &&
      atrH1 &&
      (cfg.timeframeLD === 'H1' || cfg.timeframeLD === 'HYBRIDE_H4_OU_H1')
    ) {
      const idxH1Fin = trouverIndexParTemps(serieH1, tFinH4Sec) - 1;
      if (idxH1Fin >= 25 && idxH1Fin < serieH1.length - 4) {
        const atrRef1 = atrH1[idxH1Fin] || atrRef * 0.45;
        const ld1 = mesurerBoiteLigneDepart3Bougies(serieH1, atrRef1, idxH1Fin, cfg.nbBougies);
        const seuilOvH1 = Math.max(40, cfg.seuilOverlapPct);
        if (
          ld1 &&
          ld1.ratioTailleMaxMin <= Math.min(1.95, cfg.maxRatioTaille) &&
          ld1.ratioStagnation <= 1.65 &&
          ld1.moyenneAtr >= 0.30 &&
          ld1.moyenneAtr <= 1.35 &&
          ld1.overlapPourcent >= seuilOvH1
        ) {
          ldSelectionnee = {
            tfSource: 'H1',
            geom: ld1,
            dateDebut: serieH1[ld1.idxDebut].time,
            dateFin: serieH1[ld1.idxFin].time,
            tFinBoiteSec: convertirTempsEnSecondes(serieH1[idxH1Fin].time) + 3600,
            // Coussin SL calibré pour éviter qu'un micro-range H1 soit dévoré par le spread courtier
            coussinSl: Math.max(0.35 * atrRef1, 0.20 * atrRef),
            // En H1, exiger la Purge + léger BOS H4 élimine les micro-compressions aléatoires de milieu de tendance
            exigerPurgePourCetteBoite: true,
          };
        }
      }
    }

    if (!ldSelectionnee) continue;
    const ld = ldSelectionnee.geom;

    // B. Détection Purge opposée + Léger BOS en H4
    const margePurge = ldSelectionnee.tfSource === 'H1' ? 1 : 3;
    const purge = detecterPurgeEtLegerBosOpposes(serieH4, atrH4, i, ld, fenetrePurge, 25, margePurge);
    if (ldSelectionnee.exigerPurgePourCetteBoite && !purge.seqAchat && !purge.seqVente) continue;

    // C. Garde-fou d'asymétrie UOP (vérifie que la route opposée derrière le SL est vide d'aimants non-mitigés)
    const uop = calculerAutorouteUopMultiVagues(
      serieH4,
      atrH4,
      i,
      ld,
      ldSelectionnee.tfSource === 'H1' ? 1 : cfg.nbBougies,
      1.5,
      200
    );
    if (!uop) continue;

    const biaisMacro = activerTurboMacro
      ? lireBiaisTurboMacroOptionnel(pairePropre, extraireDateYmd(serieH4[i].time))
      : 0;

    // D. Sélection des directions qualifiées (+1 ACHAT / -1 VENTE)
    const candidats: Array<{
      sens: 1 | -1;
      rDev: MesureDirectionUop;
      rDer: MesureDirectionUop;
      score: number;
      aPurge: boolean;
    }> = [];

    for (const sens of [1, -1] as const) {
      const aPurge = sens === 1 ? purge.seqAchat : purge.seqVente;
      if (ldSelectionnee.exigerPurgePourCetteBoite && !aPurge) continue;
      if (activerTurboMacro && biaisMacro !== sens) continue;

      const rDev = sens === 1 ? uop.haut : uop.bas;
      const rDer = sens === 1 ? uop.bas : uop.haut;
      if (rDev.goudronAtr < cfg.minGoudronDevant) continue;
      if (rDer.goudronAtr > cfg.maxGoudronOppose) continue;

      const scoreDev = rDev.ouvertsAtr + rDev.goudronAtr;
      const scoreDer = rDer.ouvertsAtr + rDer.goudronAtr + 0.15;
      if (scoreDev / scoreDer < cfg.minRatioAsym) continue;

      candidats.push({
        sens,
        rDev,
        rDer,
        score: rDev.goudronAtr - rDer.goudronAtr + (aPurge ? 0.5 : 0),
        aPurge,
      });
    }
    if (candidats.length === 0) continue;
    candidats.sort((a, b) => b.score - a.score);

    // Helper : résout le TP final et le Bassin d'Overmitigation Cumulée pour un candidat d'entrée
    const resoudreTpEtBassin = (sens: 1 | -1, prixEntreeCand: number, slCand: number) => {
      const estAchatCand = sens === 1;
      const risqueCand = Math.abs(prixEntreeCand - slCand);
      const bassin = calculerBassinOvermitigationCumuleeEtPivots(
        serieH4,
        atrH4,
        i,
        sens,
        prixEntreeCand,
        slCand,
        cfg.rrCible,
        fenetreBassinH4
      );
      if (cfg.minBassinOmAtr > 0 && bassin.tailleBassinAtr < cfg.minBassinOmAtr) return null;

      let tpPrincipal = estAchatCand
        ? prixEntreeCand + risqueCand * cfg.rrCible
        : prixEntreeCand - risqueCand * cfg.rrCible;
      let tpRunnerSommet: number | undefined;
      let poidsRunner = 0;
      let modeTpLabel = `R:R Fixe ${cfg.rrCible}R (v1.0)`;

      if (cfg.modePlacementTP === 'PIVOT_EQUILIBRE_BASSIN_OM') {
        tpPrincipal = bassin.tpPivotEquilibre;
        modeTpLabel = bassin.ancreUtiliseeLabel;
      } else if (cfg.modePlacementTP === 'DERNIER_PIVOT_PLEIN_BASSIN_OM') {
        tpPrincipal = bassin.tpDernierPivotPleinBassin;
        modeTpLabel = `Sommet Plein Bassin OM (${bassin.tailleBassinAtr} ATR)`;
      } else if (cfg.modePlacementTP === 'CARPET_75_TP1_25_SOMMET_OM') {
        let base = estAchatCand ? prixEntreeCand + 2.15 * risqueCand : prixEntreeCand - 2.15 * risqueCand;
        if (bassin.plafondAvantGrosFvgPrix !== null) {
          if (estAchatCand && base > bassin.plafondAvantGrosFvgPrix) base = bassin.plafondAvantGrosFvgPrix;
          if (!estAchatCand && base < bassin.plafondAvantGrosFvgPrix) base = bassin.plafondAvantGrosFvgPrix;
        }
        tpPrincipal = base;
        tpRunnerSommet = bassin.tpDernierPivotPleinBassin;
        poidsRunner = 0.25;
        modeTpLabel = `75% TP1 + 25% Sommet OM (${bassin.tailleBassinAtr} ATR)`;
      }

      // Vérifie que le TP offre au moins 1.55R après ajustement FVG/Pivot
      const gainCand = estAchatCand ? tpPrincipal - prixEntreeCand : prixEntreeCand - tpPrincipal;
      if (gainCand < risqueCand * 1.55) return null;

      return { bassin, tpPrincipal, tpRunnerSommet, poidsRunner, modeTpLabel };
    };

    // E. Déclenchement fractal H1 (ou fallback H4 causal si uniquement H4 chargé)
    let entreeTrouvee: {
      serieExec: Bougie[];
      idxEntree: number;
      verifierSlMemeBougie: boolean;
      sens: 1 | -1;
      prixEntree: number;
      stopLoss: number;
      takeProfit: number;
      tpRunnerSommet?: number;
      poidsRunner: number;
      bassinOm: BassinOvermitigationCumulee;
      modeLabel: string;
      modeTpLabel: string;
      rDev: MesureDirectionUop;
      rDer: MesureDirectionUop;
      nbFvg: number;
      aPurge: boolean;
      prixTrancheLimite?: number;
      idxEntreeLimite?: number;
    } | null = null;

    if (serieH1 && serieH1.length >= 60) {
      const idxH1Depart = trouverIndexParTemps(serieH1, ldSelectionnee.tFinBoiteSec);
      const idxH1Max = Math.min(serieH1.length - 2, idxH1Depart + 8);

      for (let h = idxH1Depart; h <= idxH1Max; h++) {
        const bh1 = serieH1[h];
        for (const cand of candidats) {
          const estAchat = cand.sens === 1;
          const casseBoiteH1 = estAchat
            ? bh1.close > ld.haut && bh1.close <= ld.haut + 0.65 * atrRef && bh1.close > bh1.open
            : bh1.close < ld.bas && bh1.close >= ld.bas - 0.65 * atrRef && bh1.close < bh1.open;
          if (!casseBoiteH1) continue;

          const sl = estAchat
            ? ld.bas - ldSelectionnee.coussinSl
            : ld.haut + ldSelectionnee.coussinSl;

          if (cfg.modeExecution === 'RETEST_LIMITE_BORD') {
            const prixLim = estAchat ? ld.haut : ld.bas;
            const infoTp = resoudreTpEtBassin(cand.sens, prixLim, sl);
            if (!infoTp) continue;
            const nbFvg = compterObstaclesFvgAdverses(serieH4, i, estAchat, prixLim, infoTp.tpPrincipal, 90);
            if (nbFvg > cfg.maxFvg) continue;

            for (let r = h + 1; r <= Math.min(serieH1.length - 2, h + 5); r++) {
              const br = serieH1[r];
              if (estAchat ? br.low <= prixLim : br.high >= prixLim) {
                entreeTrouvee = {
                  serieExec: serieH1,
                  idxEntree: r,
                  verifierSlMemeBougie: true,
                  sens: cand.sens,
                  prixEntree: prixLim,
                  stopLoss: sl,
                  takeProfit: infoTp.tpPrincipal,
                  tpRunnerSommet: infoTp.tpRunnerSommet,
                  poidsRunner: infoTp.poidsRunner,
                  bassinOm: infoTp.bassin,
                  modeLabel: `Retest Limite Bord 3B (${ldSelectionnee.tfSource})`,
                  modeTpLabel: infoTp.modeTpLabel,
                  rDev: cand.rDev,
                  rDer: cand.rDer,
                  nbFvg,
                  aPurge: cand.aPurge,
                };
                break;
              }
            }
          } else {
            const infoTp = resoudreTpEtBassin(cand.sens, bh1.close, sl);
            if (!infoTp) continue;
            const nbFvg = compterObstaclesFvgAdverses(serieH4, i, estAchat, bh1.close, infoTp.tpPrincipal, 90);
            if (nbFvg > cfg.maxFvg) continue;

            let prixLimOpt: number | undefined;
            let idxLimOpt: number | undefined;
            if (cfg.modeExecution === 'FRACTIONNE_50_CASSURE_50_LIMITE') {
              const bord = estAchat ? ld.haut : ld.bas;
              for (let r = h + 1; r <= Math.min(serieH1.length - 2, h + 5); r++) {
                if (estAchat ? serieH1[r].low <= bord : serieH1[r].high >= bord) {
                  prixLimOpt = bord;
                  idxLimOpt = r;
                  break;
                }
              }
            }

            entreeTrouvee = {
              serieExec: serieH1,
              idxEntree: h,
              verifierSlMemeBougie: false,
              sens: cand.sens,
              prixEntree: bh1.close,
              stopLoss: sl,
              takeProfit: infoTp.tpPrincipal,
              tpRunnerSommet: infoTp.tpRunnerSommet,
              poidsRunner: infoTp.poidsRunner,
              bassinOm: infoTp.bassin,
              modeLabel:
                cfg.modeExecution === 'FRACTIONNE_50_CASSURE_50_LIMITE'
                  ? `50% Cassure H1 + 50% Bord 3B (${ldSelectionnee.tfSource})`
                  : `Cassure Fractale H1 (LD ${ldSelectionnee.tfSource})`,
              modeTpLabel: infoTp.modeTpLabel,
              rDev: cand.rDev,
              rDer: cand.rDer,
              nbFvg,
              aPurge: cand.aPurge,
              prixTrancheLimite: prixLimOpt,
              idxEntreeLimite: idxLimOpt,
            };
          }

          if (entreeTrouvee) break;
        }
        if (entreeTrouvee) break;
      }
    } else {
      // Fallback H4 causal quand seule une série H4 est disponible
      const b4 = serieH4[i + 1];
      for (const cand of candidats) {
        const estAchat = cand.sens === 1;
        const casseH4 = estAchat
          ? b4.close > ld.haut && b4.close <= ld.haut + 0.85 * atrRef && b4.close > b4.open
          : b4.close < ld.bas && b4.close >= ld.bas - 0.85 * atrRef && b4.close < b4.open;
        if (!casseH4) continue;
        const sl = estAchat ? ld.bas - 0.15 * atrRef : ld.haut + 0.15 * atrRef;
        const infoTp = resoudreTpEtBassin(cand.sens, b4.close, sl);
        if (!infoTp) continue;
        const nbFvg = compterObstaclesFvgAdverses(serieH4, i, estAchat, b4.close, infoTp.tpPrincipal, 90);
        if (nbFvg > cfg.maxFvg) continue;

        entreeTrouvee = {
          serieExec: serieH4,
          idxEntree: i + 1,
          verifierSlMemeBougie: false,
          sens: cand.sens,
          prixEntree: b4.close,
          stopLoss: sl,
          takeProfit: infoTp.tpPrincipal,
          tpRunnerSommet: infoTp.tpRunnerSommet,
          poidsRunner: infoTp.poidsRunner,
          bassinOm: infoTp.bassin,
          modeLabel: 'Cassure Boîte 3B (H4)',
          modeTpLabel: infoTp.modeTpLabel,
          rDev: cand.rDev,
          rDer: cand.rDer,
          nbFvg,
          aPurge: cand.aPurge,
        };
        break;
      }
    }

    if (!entreeTrouvee) continue;

    const estAchat = entreeTrouvee.sens === 1;
    const tEntreeSec = convertirTempsEnSecondes(
      entreeTrouvee.serieExec[entreeTrouvee.idxEntree].time
    );
    const tFinMaxSec = tEntreeSec + dureeMaxJours * 86400;
    const minSlPipsSecurite = ldSelectionnee.tfSource === 'H1' ? 12 : 6;

    // F. Simulation complète de la sortie
    const resPrincipal = simulerSortieTradeBot3({
      serieExec: entreeTrouvee.serieExec,
      idxEntree: entreeTrouvee.idxEntree,
      verifierSlMemeBougie: entreeTrouvee.verifierSlMemeBougie,
      tFinMaxSec,
      estAchat,
      prixEntree: entreeTrouvee.prixEntree,
      stopLoss: entreeTrouvee.stopLoss,
      takeProfit: entreeTrouvee.takeProfit,
      takeProfitRunnerSommetOm: entreeTrouvee.tpRunnerSommet,
      poidsRunnerSommetOm: entreeTrouvee.poidsRunner,
      pairePropre,
      spreadFraisPips,
      commissionPips,
      activerCarpet15,
      minSlPips: minSlPipsSecurite,
    });
    if (!resPrincipal) continue;

    let rNetFinal = resPrincipal.resultatRNet;
    let rrNetFinal = resPrincipal.rrNet;
    let rrBrutFinal = resPrincipal.rrBrut;
    let fraisFinal = resPrincipal.coutFraisEnR;
    let slPipsFinal = resPrincipal.tailleStopLossPips;
    let statutFinal = resPrincipal.statut;

    if (cfg.modeExecution === 'FRACTIONNE_50_CASSURE_50_LIMITE') {
      if (
        entreeTrouvee.prixTrancheLimite !== undefined &&
        entreeTrouvee.idxEntreeLimite !== undefined &&
        entreeTrouvee.idxEntreeLimite <= resPrincipal.idxSortie
      ) {
        const resLim = simulerSortieTradeBot3({
          serieExec: entreeTrouvee.serieExec,
          idxEntree: entreeTrouvee.idxEntreeLimite,
          verifierSlMemeBougie: true,
          tFinMaxSec,
          estAchat,
          prixEntree: entreeTrouvee.prixTrancheLimite,
          stopLoss: entreeTrouvee.stopLoss,
          takeProfit: entreeTrouvee.takeProfit,
          takeProfitRunnerSommetOm: entreeTrouvee.tpRunnerSommet,
          poidsRunnerSommetOm: entreeTrouvee.poidsRunner,
          pairePropre,
          spreadFraisPips,
          commissionPips,
          activerCarpet15,
          minSlPips: minSlPipsSecurite,
        });
        if (resLim) {
          rNetFinal = Number((0.5 * resPrincipal.resultatRNet + 0.5 * resLim.resultatRNet).toFixed(2));
          rrNetFinal = Number((0.5 * resPrincipal.rrNet + 0.5 * resLim.rrNet).toFixed(2));
          rrBrutFinal = Number((0.5 * resPrincipal.rrBrut + 0.5 * resLim.rrBrut).toFixed(2));
          fraisFinal = Number((0.5 * resPrincipal.coutFraisEnR + 0.5 * resLim.coutFraisEnR).toFixed(3));
          slPipsFinal = Number((0.5 * resPrincipal.tailleStopLossPips + 0.5 * resLim.tailleStopLossPips).toFixed(1));
        } else {
          rNetFinal = Number((0.5 * resPrincipal.resultatRNet).toFixed(2));
        }
      } else {
        rNetFinal = Number((0.5 * resPrincipal.resultatRNet).toFixed(2));
      }
      statutFinal = resPrincipal.statut === 'EN_COURS' ? 'EN_COURS' : rNetFinal > 0 ? 'WIN' : 'LOSS';
    }

    const bougieEntree = entreeTrouvee.serieExec[entreeTrouvee.idxEntree];
    const bougieSortie = entreeTrouvee.serieExec[resPrincipal.idxSortie];
    dernierTempsSortieSec = convertirTempsEnSecondes(bougieSortie.time);

    const dateDebut3B = ldSelectionnee.dateDebut;
    const dateFin3B = ldSelectionnee.dateFin;
    const tagPurge = entreeTrouvee.aPurge ? '🧹 Purge+BOS · ' : '';
    const descriptionSignal =
      cfg.version === 'v1.0'
        ? `${tagPurge}🚌 LD 3B (Ov ${ld.overlapPourcent}%) · 🛣️ UOP ${entreeTrouvee.rDev.goudronAtr} ATR (Opp ${entreeTrouvee.rDer.goudronAtr}) · ${entreeTrouvee.nbFvg} FVG`
        : `${tagPurge}🚌 LD 3B ${ldSelectionnee.tfSource} (Ov ${ld.overlapPourcent}%) · 🧭 Bassin OM ${entreeTrouvee.bassinOm.tailleBassinAtr} ATR · 🎯 ${entreeTrouvee.modeTpLabel}`;

    trades.push({
      id: `bot3-${cfg.version}-${i}-${entreeTrouvee.idxEntree}`,
      versionMoteur: cfg.version,
      timeframeLigneDepartUtilise: ldSelectionnee.tfSource,
      profilUtilise: cfg.profil,
      modeExecutionUtilise: entreeTrouvee.modeLabel,
      modePlacementTPUtilise: entreeTrouvee.modeTpLabel,
      direction: estAchat ? 'long' : 'short',
      indexEntree: entreeTrouvee.idxEntree,
      dateEntree: bougieEntree.time,
      prixEntree: entreeTrouvee.prixEntree,
      indexSortie: resPrincipal.idxSortie,
      dateSortie: bougieSortie.time,
      prixSortie: resPrincipal.prixSortie,
      stopLoss: entreeTrouvee.stopLoss,
      takeProfit: entreeTrouvee.takeProfit,
      takeProfitSommetBassin: entreeTrouvee.bassinOm.prixFinBassin,
      statut: statutFinal,
      rrBrut: rrBrutFinal,
      rrNet: rrNetFinal,
      resultatRNet: rNetFinal,
      coutFraisEnR: fraisFinal,
      tailleStopLossPips: slPipsFinal,
      overlap3BPourcent: ld.overlapPourcent,
      goudronDevantAtr: entreeTrouvee.rDev.goudronAtr,
      tailleBassinOvermitigationAtr: entreeTrouvee.bassinOm.tailleBassinAtr,
      goudronOpposeAtr: entreeTrouvee.rDer.goudronAtr,
      nbObstaclesFvg: entreeTrouvee.nbFvg,
      purgeDetectee: entreeTrouvee.aPurge,
      dateDebut3B,
      dateFin3B,
      haut3B: ld.haut,
      bas3B: ld.bas,
      descriptionSignal,
    });

    // 3️⃣ RENDU VISUEL COMPLET SUR LE GRAPHIQUE REPLAY
    // A. Boîte Cyan de la « Ligne de Départ (3 Bougies H4 ou H1) »
    if (afficherBoiteLD) {
      boites.push({
        id: `bot3-ld3b-${i}`,
        prixHaut: ld.haut,
        prixBas: ld.bas,
        dateDebut: dateDebut3B,
        dateFin: bougieEntree.time,
        couleurFond: 'rgba(6, 182, 212, 0.24)',
        couleurBordure: '#06B6D4',
        label: `🚌 Ligne Départ 3B ${ldSelectionnee.tfSource} (Ov ${ld.overlapPourcent}%)`,
      });
    }

    // B. Couloir Ambré de l'Overmitigation :
    // En v1.1, trace toute la VRAIE hauteur du Bassin d'Overmitigation Cumulée (~4.5 ATR) jusqu'au sommet du bassin !
    if (afficherCouloirUop) {
      const bordDepartOm = estAchat ? ld.haut : ld.bas;
      const cibleCouloirVisuel =
        cfg.version === 'v1.0'
          ? entreeTrouvee.rDev.cibleUopPrix
          : entreeTrouvee.bassinOm.prixFinBassin;
      const labelCouloir =
        cfg.version === 'v1.0'
          ? `🛣️ Autoroute UOP ${entreeTrouvee.rDev.goudronAtr} ATR (Opp ${entreeTrouvee.rDer.goudronAtr})`
          : `🧭 Bassin Overmitigé ${entreeTrouvee.bassinOm.tailleBassinAtr} ATR · 🎯 ${entreeTrouvee.modeTpLabel}`;

      boites.push({
        id: `bot3-uop-${i}`,
        prixHaut: Math.max(bordDepartOm, cibleCouloirVisuel),
        prixBas: Math.min(bordDepartOm, cibleCouloirVisuel),
        dateDebut: dateFin3B,
        dateFin: bougieSortie.time,
        couleurFond: 'rgba(245, 158, 11, 0.09)',
        couleurBordure: '#F59E0B',
        label: labelCouloir,
      });

      // En v1.1, trace en pointillé doré le Pivot Intact d'ancrage du TP (et le Runner Sommet Bassin si Carpet actif)
      if (cfg.version === 'v1.1') {
        lignes.push({
          id: `bot3-aimant-pivot-${i}`,
          prix: entreeTrouvee.takeProfit,
          dateDebut: dateFin3B,
          dateFin: bougieSortie.time,
          couleur: '#F59E0B',
          epaisseur: 1,
          style: 'dashed',
        });
      }
    }

    // C. Marqueur de Purge de liquidité opposée + Léger BOS
    if (afficherMarqueurPurge && entreeTrouvee.aPurge) {
      const idxPurge = estAchat ? purge.idxPurgeBas : purge.idxPurgeHaut;
      const prixPurge = estAchat ? purge.prixPurgeBas : purge.prixPurgeHaut;
      labels.push({
        id: `bot3-purge-${i}`,
        prix: prixPurge,
        date: serieH4[idxPurge].time,
        texte: estAchat ? '🧹 Purge SSL + BOS' : '🧹 Purge BSL + BOS',
        couleur: '#FFFFFF',
        couleurFond: '#7C3AED',
        position: estAchat ? 'below' : 'above',
      });
    }

    // D. Boîtes Position Entrée / TP (verte) / SL (rouge)
    if (afficherZonesPositions) {
      boites.push({
        id: `bot3-tp-${i}`,
        prixHaut: Math.max(entreeTrouvee.prixEntree, entreeTrouvee.takeProfit),
        prixBas: Math.min(entreeTrouvee.prixEntree, entreeTrouvee.takeProfit),
        dateDebut: bougieEntree.time,
        dateFin: bougieSortie.time,
        couleurFond: statutFinal === 'WIN' ? 'rgba(16, 185, 129, 0.22)' : 'rgba(16, 185, 129, 0.10)',
        couleurBordure: '#10B981',
        label:
          statutFinal === 'EN_COURS'
            ? `🚌 ${entreeTrouvee.modeLabel} (~${rrNetFinal}R)`
            : `${statutFinal === 'WIN' ? '✅' : '❌'} ${rNetFinal >= 0 ? '+' : ''}${rNetFinal}R · 🚌${ldSelectionnee.tfSource} Ov${Math.round(ld.overlapPourcent)}%`,
      });

      boites.push({
        id: `bot3-sl-${i}`,
        prixHaut: Math.max(entreeTrouvee.prixEntree, entreeTrouvee.stopLoss),
        prixBas: Math.min(entreeTrouvee.prixEntree, entreeTrouvee.stopLoss),
        dateDebut: bougieEntree.time,
        dateFin: bougieSortie.time,
        couleurFond: statutFinal === 'LOSS' ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.10)',
        couleurBordure: '#EF4444',
      });

      lignes.push({
        id: `bot3-entree-${i}`,
        prix: entreeTrouvee.prixEntree,
        dateDebut: bougieEntree.time,
        dateFin: bougieSortie.time,
        couleur: '#06B6D4',
        epaisseur: 1,
        style: 'dashed',
      });
    }
  }

  // 4️⃣ Synthèse statistique nette (Win-Rate en 1ère position)
  const resolus = trades.filter((t) => t.statut !== 'EN_COURS');
  const gagnants = resolus.filter((t) => t.statut === 'WIN').length;
  const perdants = resolus.filter((t) => t.statut === 'LOSS').length;
  const enCours = trades.length - resolus.length;

  let gainsR = 0;
  let pertesR = 0;
  let eqR = 0;
  let picR = 0;
  let maxDDR = 0;
  let sommeFraisR = 0;
  let sommeBassinAtr = 0;

  for (const t of resolus) {
    if (t.resultatRNet >= 0) gainsR += t.resultatRNet;
    else pertesR += Math.abs(t.resultatRNet);
    eqR += t.resultatRNet;
    if (eqR > picR) picR = eqR;
    if (picR - eqR > maxDDR) maxDDR = picR - eqR;
    sommeFraisR += t.coutFraisEnR;
    sommeBassinAtr += t.tailleBassinOvermitigationAtr;
  }

  const winratePourcent = resolus.length > 0 ? Number(((gagnants / resolus.length) * 100).toFixed(1)) : 0;
  const profitFactorNet = pertesR > 0 ? Number((gainsR / pertesR).toFixed(2)) : gainsR > 0 ? 99 : 0;
  const esperanceNetteR = resolus.length > 0 ? Number((eqR / resolus.length).toFixed(2)) : 0;
  const coutMoyenFraisEnR = resolus.length > 0 ? Number((sommeFraisR / resolus.length).toFixed(3)) : 0;
  const stopLossMedianPips = calculerMediane(resolus.map((t) => t.tailleStopLossPips));
  const tailleMoyenneBassinAtr =
    resolus.length > 0 ? Number((sommeBassinAtr / resolus.length).toFixed(2)) : 0;

  const derniereBougie = bougies[bougies.length - 1];
  if (afficherBandeauStats && derniereBougie) {
    labels.push({
      id: 'bot3-resume-stats',
      prix: derniereBougie.high,
      date: derniereBougie.time,
      texte: `🚌 Bot 3 ${cfg.version} (${pairePropre} · LD ${cfg.timeframeLD}) : WR ${winratePourcent}% · ${resolus.length} tr · PF ${profitFactorNet} · Net ${eqR >= 0 ? '+' : ''}${eqR.toFixed(1)}R · OMm ${tailleMoyenneBassinAtr} ATR`,
      couleur: '#FFFFFF',
      couleurFond: '#0F172A',
      position: 'above',
    });
  }

  return {
    trades,
    statistiques: {
      totalTrades: resolus.length,
      gagnants,
      perdants,
      enCours,
      winratePourcent,
      profitFactorNet,
      esperanceNetteR,
      totalNetR: Number(eqR.toFixed(2)),
      maxDrawdownR: Number(maxDDR.toFixed(2)),
      coutMoyenFraisEnR,
      stopLossMedianPips,
      tailleMoyenneBassinAtr,
    },
    primitives: { boites, lignes, labels },
  };
}

/**
 * Exécute la simulation complète de Bot 3 (v1.0 ou v1.1) pour le Studio & Journal des Bots TradeLog.
 * Agrège automatiquement les bougies M1 en H4 + H1 lorsque disponibles pour une précision exacte.
 *
 * Exemple :
 * const rapport = executerSimulationBot3LigneDepartUop(bougies, { paire: 'EURUSD', capitalInitial: 10000 });
 */
export function executerSimulationBot3LigneDepartUop(
  bougiesSource: Bougie[],
  options: {
    donneesM1?: Bougie[];
    paire?: string;
    timeframe?: string;
    capitalInitial?: number;
    risquePourcent?: number;
    spreadPips?: number;
    commissionPips?: number;
    parametresBot3?: ParametresBot3LigneDepart;
  } = {}
): RapportPerformance {
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const spreadPips = Math.max(0, Number(options.spreadPips ?? 1.0));
  const commissionPips = Math.max(0, Number(options.commissionPips ?? 0.0));
  const fraisTotalPips = Number((spreadPips + commissionPips).toFixed(2));

  const aDonneesM1 = Boolean(options.donneesM1 && options.donneesM1.length > 200);
  const bougiesH4Travail = aDonneesM1 ? agregerBougies(options.donneesM1!, '4h') : bougiesSource;
  const bougiesH1Travail = aDonneesM1 ? agregerBougies(options.donneesM1!, '1h') : undefined;

  const paramsEffectifs = options.parametresBot3 || {};
  const versionLabel = paramsEffectifs.versionMoteur ?? 'v1.1';
  const tfLdLabel = paramsEffectifs.timeframeLigneDepart ?? 'H4';

  const res = calculerBot3LigneDepartUop(bougiesH4Travail, {
    ...paramsEffectifs,
    paireSymbole: options.paire || 'EURUSD',
    chartTimeframe: options.timeframe || '4h',
    bougiesH1Optionnelles: bougiesH1Travail,
    spreadFraisPips: spreadPips,
    commissionPips,
    afficherBoiteLigneDepart: false,
    afficherCouloirUop: false,
    afficherMarqueurPurge: false,
    afficherZonesPositions: false,
    afficherBandeauStats: false,
  });

  const resolus = res.trades.filter((t) => t.statut !== 'EN_COURS');
  const modeMM: ModeMoneyManagementBot3 =
    paramsEffectifs.modeMoneyManagement ?? 'DRAWDOWN_SCALING';

  let capitalActuel = capitalInitial;
  let capitalPic = capitalInitial;
  let maxDDMontant = 0;
  let pertesConsecutives = 0;
  let totalGains = 0;
  let totalPertes = 0;
  let totalFraisMontant = 0;
  let sommeRRGagnants = 0;
  let nbGagnants = 0;
  let nbPerdants = 0;
  let sommeRBrut = 0;

  const tradesSimules: TradeBotSimule[] = [];
  const courbeEquity: Array<{ date: string; capital: number }> = [
    { date: String(bougiesH4Travail[0]?.time || new Date().toISOString()), capital: capitalInitial },
  ];

  for (const t of resolus) {
    const ddCourantPct = capitalPic > 0 ? ((capitalPic - capitalActuel) / capitalPic) * 100 : 0;
    let multRisque = 1.0;
    if (modeMM === 'DRAWDOWN_SCALING') {
      if (ddCourantPct >= 10) multRisque = 0.4;
      else if (ddCourantPct >= 5) multRisque = 0.6;
    } else if (modeMM === 'REDUCTION_APRES_PERTES') {
      if (pertesConsecutives === 1) multRisque = 0.8;
      else if (pertesConsecutives === 2) multRisque = 0.6;
      else if (pertesConsecutives >= 3) multRisque = 0.5;
    }

    const risqueMontant = (capitalActuel * (risquePourcent * multRisque)) / 100;
    const fraisMontant = Number((risqueMontant * t.coutFraisEnR).toFixed(2));
    const pnlMontant = Number((risqueMontant * t.resultatRNet).toFixed(2));
    const estWin = t.resultatRNet > 0;

    if (estWin) {
      nbGagnants++;
      pertesConsecutives = 0;
      totalGains += pnlMontant;
      sommeRRGagnants += t.resultatRNet;
    } else {
      nbPerdants++;
      pertesConsecutives++;
      totalPertes += Math.abs(pnlMontant);
    }

    totalFraisMontant += fraisMontant;
    sommeRBrut += t.resultatRNet + t.coutFraisEnR;
    capitalActuel = Number((capitalActuel + pnlMontant).toFixed(2));
    if (capitalActuel > capitalPic) capitalPic = capitalActuel;
    else if (capitalPic - capitalActuel > maxDDMontant) maxDDMontant = capitalPic - capitalActuel;

    tradesSimules.push({
      id: t.id,
      direction: t.direction,
      indexEntree: t.indexEntree,
      dateEntree: String(t.dateEntree),
      prixEntree: Number(t.prixEntree.toFixed(5)),
      indexSortie: t.indexSortie,
      dateSortie: String(t.dateSortie),
      prixSortie: Number(t.prixSortie.toFixed(5)),
      stopLoss: Number(t.stopLoss.toFixed(5)),
      takeProfit: Number(t.takeProfit.toFixed(5)),
      resultat: estWin ? 'win' : 'loss',
      pnlMontant,
      pnlPourcentage: Number(((pnlMontant / capitalInitial) * 100).toFixed(2)),
      ratioRR: t.rrNet,
      dureeBougies: Math.max(1, t.indexSortie - t.indexEntree),
      fraisMontant,
      coutFraisEnR: t.coutFraisEnR,
      tailleStopLossPips: t.tailleStopLossPips,
      commentaire: `${t.descriptionSignal} · ${t.modeExecutionUtilise} (${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R)`,
    });

    courbeEquity.push({ date: String(t.dateSortie), capital: capitalActuel });
  }

  const totalTrades = tradesSimules.length;
  const esperanceBruteR = totalTrades > 0 ? Number((sommeRBrut / totalTrades).toFixed(3)) : 0;
  const diagnosticFrais = evaluerAlerteFraisStrategie({
    esperanceBruteR,
    coutMoyenFraisEnR: res.statistiques.coutMoyenFraisEnR,
    stopLossMedianPips: res.statistiques.stopLossMedianPips,
    fraisTotalPips,
    totalTrades,
  });

  const pnlNetMontant = Number((capitalActuel - capitalInitial).toFixed(2));
  return {
    botId: 'bot-3-ligne-depart-uop',
    botNom:
      versionLabel === 'v1.0'
        ? '🚌 Bot 3 v1.0 — Sprint Overmitigation UOP & Ligne de Départ (3B H4)'
        : `🚌 Bot 3 v1.1 — Bassin Overmitigation Cumulée & TP Pivot (LD 3B ${tfLdLabel})`,
    periode: {
      debut: String(bougiesH4Travail[0]?.time || ''),
      fin: String(bougiesH4Travail[bougiesH4Travail.length - 1]?.time || ''),
      totalBougies: bougiesH4Travail.length,
    },
    capitalInitial,
    capitalFinal: capitalActuel,
    pnlNetMontant,
    pnlNetPourcentage: Number(((pnlNetMontant / capitalInitial) * 100).toFixed(2)),
    totalTrades,
    tradesGagnants: nbGagnants,
    tradesPerdants: nbPerdants,
    tradesBreakeven: 0,
    winratePourcentage: totalTrades > 0 ? Number(((nbGagnants / totalTrades) * 100).toFixed(1)) : 0,
    profitFactor: totalPertes > 0 ? Number((totalGains / totalPertes).toFixed(2)) : totalGains > 0 ? 99.9 : 0,
    maxDrawdownPourcentage: capitalInitial > 0 ? Number(((maxDDMontant / capitalInitial) * 100).toFixed(2)) : 0,
    ratioRRMoyen: nbGagnants > 0 ? Number((sommeRRGagnants / nbGagnants).toFixed(2)) : 0,
    fraisTotalPips,
    totalFraisMontant: Number(totalFraisMontant.toFixed(2)),
    coutMoyenFraisEnR: diagnosticFrais.coutMoyenFraisEnR,
    stopLossMedianPips: diagnosticFrais.stopLossMedianPips,
    esperanceBruteR: diagnosticFrais.esperanceBruteR,
    esperanceNetteR: diagnosticFrais.esperanceNetteR,
    niveauAlerteFrais: diagnosticFrais.niveau,
    messageAlerteFrais: diagnosticFrais.message,
    courbeEquity,
    trades: tradesSimules,
  };
}
