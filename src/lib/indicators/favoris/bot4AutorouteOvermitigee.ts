/**
 * ==============================================================================
 * 🛣️ BOT 4 — AUTOROUTE OVERMITIGÉE & GESTION RAPIDE (v1.0)
 * ==============================================================================
 * Base propre, simple et itérative construite à partir des preuves statistiques
 * tirées des vrais trades Supabase :
 *
 *  1️⃣ SIGNATURE D'ENTRÉE (Avant-Départ + Ligne de Départ + Sprint) :
 *     - Zone dense autour de l'entrée (15 bougies, ±1 ATR, >= 3 touches médianes)
 *     - Ligne de Départ compacte de 2 ou 3 bougies (span <= 2.0 ATR)
 *     - Bougie de Sprint clôturant franchement hors de la boîte de départ
 *
 *  2️⃣ AUTOROUTE OVERMITIGÉE CUMULÉE (70 bougies, sans effacer les sous-vagues) :
 *     - Couverture >= 85 % à >= 3 touches entre l'entrée et le TP
 *     - Densité médiane >= 10 touches devant (vs 5–9 touches = presque 2× plus lent)
 *     - Asymétrie Devant / Derrière >= 1.2× (route plus travaillée devant que derrière)
 *     - TP dynamique posé sur le Pivot Intact (D5) coiffant le bassin (arrêté avant
 *       tout gros FVG adverse non comblé >= 0.25 ATR), avec R:R >= rrMinimum
 *
 *  3️⃣ GESTION PENDANT LA GUERRE (issue de l'étude Speed Run M1) :
 *     - Break-Even patient à +2.0 R (évite les pull-backs normaux de ~54 %)
 *     - Time-Stop précoce à +6 bougies UT si encore <= 0 R
 *     - Une seule position ouverte par paire + cooldown de 2 bougies après clôture
 *
 * Exemple d'utilisation :
 * ```ts
 * const res = calculerBot4AutorouteOvermitigee(bougiesH4, {
 *   paireSymbole: 'EURUSD',
 *   timeframeTravail: 'H4',
 *   seuilTouchesMedDevant: 10,
 *   seuilBreakEvenR: 2.0,
 *   bougiesTimeStop: 6,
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
import type {
  VisualBox,
  VisualLabel,
  VisualLine,
  VisualPrimitives,
} from '@/types/indicatorScript';
import type { RapportPerformance, TradeBotSimule } from '@/types/bot';

export type MotifSortieBot4 = 'TP' | 'SL' | 'BE' | 'TIME_STOP' | 'FIN_DONNEES';

// Sélection de la variante Zone de Départ / Propulsion / Renforcement OM (V0, V6, V9, V10–V12)
export type ModeZoneDepartBot4 =
  | 'V0_BASELINE'
  | 'V9_FILTRE_5B'
  | 'V6_BOITE_5B'
  | 'V10_PROPULSION_FREIN'
  | 'V11_ENTONNOIR'
  | 'V12_SURCOUCHE_PROPULSION';

export interface ParametresBot4Autoroute {
  paireSymbole?: string;
  chartTimeframe?: string;
  donneesM1Optionnelles?: Bougie[];

  // 🚦 Mode Zone de Départ (V0 baseline 3b, V9 filtre 5b recommandé H4, V6 boîte 5b recommandé H1)
  modeZoneDepart?: ModeZoneDepartBot4;

  // ⏱️ Unité de travail du bot
  timeframeTravail?: 'H1' | 'H4';
  nbBougiesLigneDepart?: number;      // Défaut : 3 bougies compactes
  maxSpanLigneDepartAtr?: number;     // Défaut : 2.0 ATR
  minRatioCorpsSprint?: number;       // Défaut : 0.40 (corps >= 40 % du range)

  // 🛣️ Autoroute Overmitigée Cumulée (70 bougies)
  fenetreOvermitigation?: number;     // Défaut : 70 bougies
  seuilTouchesMedDevant?: number;     // Défaut : 10 touches médianes
  ratioMinDevantDerriere?: number;    // Défaut : 1.2×
  minCouverture3TouchesPct?: number;  // Défaut : 85 %
  rrMinimum?: number;                 // Défaut : 2.0 R
  coussinSLAtr?: number;              // Défaut : 0.15 ATR

  // ⚔️ Gestion pendant la guerre (désactivée par défaut depuis le benchmark 26 ans)
  seuilBreakEvenR?: number;           // Défaut : 0 (désactivé)
  bougiesTimeStop?: number;           // Défaut : 0 (désactivé)
  cooldownBougies?: number;           // Défaut : 2 bougies après clôture

  // 🕒 Filtre horaire optionnel (clôtures 00h / 16h / 20h UTC)
  filtrerClotures00_16_20?: boolean;  // Défaut : false en v1.0

  // 💸 Frais courtier réalistes
  spreadFraisPips?: number;           // Défaut : 1.0 pip
  commissionPips?: number;            // Défaut : 0.0 pip

  // 🎨 Options visuelles sur le graphique Replay
  afficherCouloirOM?: boolean;
  afficherLigneDepart?: boolean;
  afficherZonesPositions?: boolean;
  afficherBandeauStats?: boolean;
}

export interface TradeDetailBot4 {
  id: string;
  direction: 'long' | 'short';
  indexEntree: number;
  dateEntree: number | string;
  prixEntree: number;
  indexSortie: number;
  dateSortie: number | string;
  prixSortie: number;
  stopLoss: number;
  takeProfit: number;
  statut: 'WIN' | 'LOSS' | 'BE' | 'EN_COURS';
  motifSortie: MotifSortieBot4;
  rrBrut: number;
  rrNet: number;
  resultatRNet: number;
  coutFraisEnR: number;
  tailleStopLossPips: number;
  dureeBougiesUT: number;
  touchesMedDevant: number;
  touchesMedDerriere: number;
  ratioDevantDerriere: number;
  couverture3Pct: number;
  indexDebutLD: number;
  indexFinLD: number;
  ldBas: number;
  ldHaut: number;
  dateDebutOM: number | string;
  // Repères visuels optionnels pour V10 / V11 / V12 (propulsion, freinage, sur-couche)
  indexPropulsion?: number;
  indexFreinage?: number;
  touchesAvant5b?: number;
  description: string;
}

export interface ResultatBot4Autoroute {
  trades: TradeDetailBot4[];
  statistiques: {
    totalTrades: number;
    gagnants: number;
    perdants: number;
    breakeven: number;
    timeStops: number;
    enCours: number;
    winratePourcent: number;
    profitFactorNet: number;
    esperanceNetteR: number;
    totalNetR: number;
    maxDrawdownR: number;
    coutMoyenFraisEnR: number;
    stopLossMedianPips: number;
  };
  primitives: VisualPrimitives;
}

// Convertit n'importe quel timestamp bougie en secondes Unix
function tempsEnSecondes(temps: number | string): number {
  if (typeof temps === 'number' && Number.isFinite(temps)) {
    return temps > 1e11 ? Math.floor(temps / 1000) : Math.floor(temps);
  }
  const n = Number(temps);
  if (Number.isFinite(n)) return n > 1e11 ? Math.floor(n / 1000) : Math.floor(n);
  const ms = Date.parse(String(temps));
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

// Calcule l'ATR(14) de Wilder de manière causale
function calculerATR14(bougies: Bougie[]): number[] {
  const atr = new Array<number>(bougies.length).fill(0);
  for (let i = 0; i < bougies.length; i++) {
    const hl = bougies[i].high - bougies[i].low;
    if (i === 0) {
      atr[0] = hl;
    } else {
      const prevClose = bougies[i - 1].close;
      const tr = Math.max(hl, Math.abs(bougies[i].high - prevClose), Math.abs(bougies[i].low - prevClose));
      atr[i] = i < 14 ? (atr[i - 1] * i + tr) / (i + 1) : (atr[i - 1] * 13 + tr) / 14;
    }
  }
  return atr;
}

// Mesure la densité d'overmitigation cumulée entre p1 et p2 sur [debIdx..finIdx]
function mesurerDensiteCouloir(
  bougies: Bougie[],
  debIdx: number,
  finIdx: number,
  p1: number,
  p2: number,
  atrRef: number
): { touchesMediane: number; couverture3Pct: number } {
  const bas = Math.min(p1, p2);
  const haut = Math.max(p1, p2);
  const hauteur = haut - bas;
  if (hauteur <= 1e-7) return { touchesMediane: 0, couverture3Pct: 0 };

  const nbPaliers = Math.max(8, Math.min(100, Math.ceil(hauteur / Math.max(atrRef * 0.05, 1e-6))));
  const pas = hauteur / nbPaliers;
  const counts: number[] = [];
  let nbCouvert3 = 0;

  for (let p = 0; p < nbPaliers; p++) {
    const mid = bas + (p + 0.5) * pas;
    let touches = 0;
    for (let k = Math.max(0, debIdx); k <= finIdx; k++) {
      if (bougies[k].low <= mid && bougies[k].high >= mid) touches++;
    }
    counts.push(touches);
    if (touches >= 3) nbCouvert3++;
  }

  counts.sort((a, b) => a - b);
  return {
    touchesMediane: counts[Math.floor(counts.length / 2)],
    couverture3Pct: (nbCouvert3 / nbPaliers) * 100,
  };
}

// Trouve le meilleur Pivot Intact (fractale D5 = 2 bougies à gauche / 2 à droite)
// dans la direction du trade, sur la fenêtre du bassin d'overmitigation cumulée.
function trouverPivotIntactTP(
  bougies: Bougie[],
  idxCourant: number,
  fenetreOM: number,
  estAchat: boolean,
  prixEntree: number,
  atrRef: number
): number | null {
  const deb = Math.max(2, idxCourant - fenetreOM);
  const candidats: number[] = [];

  for (let k = deb; k <= idxCourant - 2; k++) {
    const b = bougies[k];
    if (estAchat) {
      if (b.high <= prixEntree + atrRef * 0.8) continue;
      const estSommet =
        b.high >= bougies[k - 1].high &&
        b.high >= bougies[k - 2].high &&
        b.high > bougies[k + 1].high &&
        b.high > bougies[k + 2].high;
      if (!estSommet) continue;

      // Vérifie que ce sommet n'a pas été cassé en clôture depuis k+1
      let intact = true;
      for (let m = k + 1; m <= idxCourant; m++) {
        if (bougies[m].close > b.high) {
          intact = false;
          break;
        }
      }
      if (intact) candidats.push(b.high);
    } else {
      if (b.low >= prixEntree - atrRef * 0.8) continue;
      const estCreux =
        b.low <= bougies[k - 1].low &&
        b.low <= bougies[k - 2].low &&
        b.low < bougies[k + 1].low &&
        b.low < bougies[k + 2].low;
      if (!estCreux) continue;

      let intact = true;
      for (let m = k + 1; m <= idxCourant; m++) {
        if (bougies[m].close < b.low) {
          intact = false;
          break;
        }
      }
      if (intact) candidats.push(b.low);
    }
  }

  if (candidats.length === 0) return null;
  // On prend le pivot intact le plus éloigné dans le bassin (qui coiffe la zone travaillée)
  return estAchat ? Math.max(...candidats) : Math.min(...candidats);
}

// Plafonne le TP juste avant le 1er gros FVG adverse non comblé (>= 0.25 ATR) s'il se trouve sur le chemin
function ajusterTPAvantGrosFvgAdverse(
  bougies: Bougie[],
  idxCourant: number,
  fenetreOM: number,
  estAchat: boolean,
  prixEntree: number,
  prixTPCible: number,
  atrRef: number
): number {
  const deb = Math.max(2, idxCourant - fenetreOM);
  const seuilTailleFvg = atrRef * 0.25;
  let tpAjuste = prixTPCible;

  for (let k = deb; k <= idxCourant; k++) {
    if (estAchat) {
      // Pour un ACHAT, un FVG adverse est un FVG baissier (high[k] < low[k-2])
      const fvgHaut = bougies[k - 2].low;
      const fvgBas = bougies[k].high;
      if (fvgHaut - fvgBas < seuilTailleFvg) continue;
      if (fvgBas <= prixEntree + atrRef * 0.5 || fvgBas >= tpAjuste) continue;

      // Vérifie qu'il n'a pas déjà été comblé après sa création
      let comble = false;
      for (let m = k + 1; m <= idxCourant; m++) {
        if (bougies[m].high >= fvgHaut) {
          comble = true;
          break;
        }
      }
      if (!comble) tpAjuste = fvgBas - atrRef * 0.05;
    } else {
      // Pour une VENTE, un FVG adverse est un FVG haussier (low[k] > high[k-2])
      const fvgBas = bougies[k - 2].high;
      const fvgHaut = bougies[k].low;
      if (fvgHaut - fvgBas < seuilTailleFvg) continue;
      if (fvgHaut >= prixEntree - atrRef * 0.5 || fvgHaut <= tpAjuste) continue;

      let comble = false;
      for (let m = k + 1; m <= idxCourant; m++) {
        if (bougies[m].low <= fvgBas) {
          comble = true;
          break;
        }
      }
      if (!comble) tpAjuste = fvgHaut + atrRef * 0.05;
    }
  }

  return tpAjuste;
}

/**
 * Analyse la boîte compacte des 5 bougies précédant la bougie de sprint `idx` ([idx - 5 .. idx - 1])
 * ainsi que la cadence de fond ([idx - 15 .. idx - 6]) pour détecter les bougies de propulsion,
 * le freinage final et la décélération en entonnoir (modes V6, V9, V10, V11, V12).
 *
 * Exemple :
 * const b5 = analyserBoite5Bougies(bougies, i, atrPrev);
 * if (b5 && b5.picAvantB1 && b5.estPropulsionForte && b5.b1Freine) { ... }
 */
function analyserBoite5Bougies(
  bougies: Bougie[],
  idx: number,
  atrRef: number
): {
  high: number;
  low: number;
  hauteur: number;
  hauteurAtr: number;
  overlapMoyen: number;
  aDoji3b: boolean;
  idxPic: number;
  rangePic: number;
  picEstHaussiere: boolean;
  rangeFondMed: number;
  picAvantB1: boolean;
  estPropulsionForte: boolean;
  b1Freine: boolean;
  estEntonnoir: boolean;
} | null {
  const deb = idx - 5;
  if (deb < 0 || atrRef <= 1e-7) return null;

  // Cadence médiane de fond sur [idx - 15 .. idx - 6] (repli sur atrRef si historique court)
  const rangesFond: number[] = [];
  for (let k = Math.max(0, idx - 15); k < deb; k++) {
    rangesFond.push(Math.max(1e-8, bougies[k].high - bougies[k].low));
  }
  const rangeFondMed = rangesFond.length > 0 ? calculerMediane(rangesFond) : atrRef;

  let high = -Infinity;
  let low = Infinity;
  let aDoji3b = false;
  let sommeOverlap = 0;
  let idxPic = deb;
  let rangePic = -Infinity;
  const ranges5b: number[] = [];

  for (let k = deb; k < idx; k++) {
    const bk = bougies[k];
    if (bk.high > high) high = bk.high;
    if (bk.low < low) low = bk.low;

    const rng = Math.max(1e-8, bk.high - bk.low);
    ranges5b.push(rng);
    if (rng > rangePic) {
      rangePic = rng;
      idxPic = k;
    }

    const corpsRatio = Math.abs(bk.close - bk.open) / rng;
    // Une bougie d'arrêt / doji dans les 3 dernières bougies signale l'essoufflement avant le sprint
    if (k >= idx - 3 && (corpsRatio < 0.3 || rng < 0.65 * atrRef)) {
      aDoji3b = true;
    }

    if (k > deb) {
      const prev = bougies[k - 1];
      const inter = Math.max(0, Math.min(bk.high, prev.high) - Math.max(bk.low, prev.low));
      const minR = Math.min(rng, Math.max(1e-8, prev.high - prev.low));
      sommeOverlap += (inter / minR) * 100;
    }
  }

  const hauteur = high - low;
  if (hauteur <= 1e-7) return null;

  const rangeB1 = ranges5b[4];
  const picBougie = bougies[idxPic];
  const moyDebut = (ranges5b[0] + ranges5b[1]) / 2;
  const moyFin = (ranges5b[3] + ranges5b[4]) / 2;

  return {
    high,
    low,
    hauteur,
    hauteurAtr: hauteur / atrRef,
    overlapMoyen: sommeOverlap / 4,
    aDoji3b,
    idxPic,
    rangePic,
    picEstHaussiere: picBougie.close >= picBougie.open,
    rangeFondMed,
    picAvantB1: idxPic <= idx - 2,
    estPropulsionForte: rangePic >= 1.3 * rangeFondMed || rangePic >= 1.3 * atrRef,
    b1Freine: rangePic > 1e-8 && rangeB1 <= 0.7 * rangePic,
    estEntonnoir: moyDebut >= 1.25 * moyFin,
  };
}

/**
 * Moteur principal de Bot 4 v1.2 : détecte les setups d'Autoroute Overmitigée +
 * Zone de Départ / Propulsion / Sur-couche (V0 / V6 / V9 / V10 / V11 / V12) + Sprint,
 * et retourne les trades, les statistiques et les primitives graphiques.
 */
export function calculerBot4AutorouteOvermitigee(
  bougiesEntree: Bougie[],
  params: ParametresBot4Autoroute = {}
): ResultatBot4Autoroute {
  const paire = String(params.paireSymbole || 'EURUSD').toUpperCase();
  const timeframeTravail = params.timeframeTravail || 'H4';
  const tfCibleStr = timeframeTravail === 'H1' ? '1h' : '4h';
  const dureeBougieSec = timeframeTravail === 'H1' ? 3600 : 14400;

  // Si on dispose de données M1 brutes, on ré-agrège proprement sur l'UT cible de Bot 4
  const bougies =
    Array.isArray(params.donneesM1Optionnelles) && params.donneesM1Optionnelles.length > 500
      ? agregerBougies(params.donneesM1Optionnelles, tfCibleStr)
      : bougiesEntree;

  const modesValides: ModeZoneDepartBot4[] = [
    'V0_BASELINE',
    'V9_FILTRE_5B',
    'V6_BOITE_5B',
    'V10_PROPULSION_FREIN',
    'V11_ENTONNOIR',
    'V12_SURCOUCHE_PROPULSION',
  ];
  const modeZoneDepart: ModeZoneDepartBot4 =
    params.modeZoneDepart && modesValides.includes(params.modeZoneDepart)
      ? params.modeZoneDepart
      : 'V9_FILTRE_5B';
  const tagsModes: Record<ModeZoneDepartBot4, string> = {
    V0_BASELINE: 'V0',
    V9_FILTRE_5B: 'V9',
    V6_BOITE_5B: 'V6',
    V10_PROPULSION_FREIN: 'V10',
    V11_ENTONNOIR: 'V11',
    V12_SURCOUCHE_PROPULSION: 'V12',
  };
  const tagMode = tagsModes[modeZoneDepart];

  const fenetreOM = Math.max(25, Number(params.fenetreOvermitigation ?? 70));
  const nbLD = Math.max(2, Math.min(5, Math.round(Number(params.nbBougiesLigneDepart ?? 3))));
  const labelBoiteLD = modeZoneDepart === 'V0_BASELINE' ? `LD${nbLD}` : `ZD5 (${tagMode})`;
  const maxSpanLDAtr = Number(params.maxSpanLigneDepartAtr ?? 2.0);
  const minRatioCorps = Number(params.minRatioCorpsSprint ?? 0.4);
  const seuilTouchesMed = Number(params.seuilTouchesMedDevant ?? 10);
  const ratioMinDD = Number(params.ratioMinDevantDerriere ?? 1.2);
  const minCouv3 = Number(params.minCouverture3TouchesPct ?? 85);
  const rrMin = Number(params.rrMinimum ?? 2.0);
  const coussinSLAtr = Number(params.coussinSLAtr ?? 0.15);
  const seuilBE = Number(params.seuilBreakEvenR ?? 0);
  const bougiesTS = Math.round(Number(params.bougiesTimeStop ?? 0));
  const cooldown = Math.max(0, Math.round(Number(params.cooldownBougies ?? 2)));
  const filtrerHeures = params.filtrerClotures00_16_20 === true;
  const spreadPips = Math.max(0, Number(params.spreadFraisPips ?? 1.0));
  const commissionPips = Math.max(0, Number(params.commissionPips ?? 0.0));
  const fraisTotalPips = spreadPips + commissionPips;

  const afficherCouloir = params.afficherCouloirOM !== false;
  const afficherLD = params.afficherLigneDepart !== false;
  const afficherZones = params.afficherZonesPositions !== false;
  const afficherStats = params.afficherBandeauStats !== false;

  const primitives: VisualPrimitives = { boites: [], lignes: [], labels: [] };
  const vide: ResultatBot4Autoroute = {
    trades: [],
    statistiques: {
      totalTrades: 0,
      gagnants: 0,
      perdants: 0,
      breakeven: 0,
      timeStops: 0,
      enCours: 0,
      winratePourcent: 0,
      profitFactorNet: 0,
      esperanceNetteR: 0,
      totalNetR: 0,
      maxDrawdownR: 0,
      coutMoyenFraisEnR: 0,
      stopLossMedianPips: 0,
    },
    primitives,
  };

  const indexDebutBoucle = Math.max(fenetreOM + nbLD, fenetreOM + 15);
  if (!Array.isArray(bougies) || bougies.length < indexDebutBoucle + 5) {
    return vide;
  }

  const atr = calculerATR14(bougies);
  const trades: TradeDetailBot4[] = [];
  let tradeOuvert: {
    direction: 'long' | 'short';
    indexEntree: number;
    prixEntree: number;
    stopLoss: number;
    slCourant: number;
    takeProfit: number;
    beActif: boolean;
    touchesMedDevant: number;
    touchesMedDerriere: number;
    ratioDevantDerriere: number;
    couverture3Pct: number;
    indexDebutLD: number;
    indexFinLD: number;
    ldBas: number;
    ldHaut: number;
    dateDebutOM: number | string;
    indexPropulsion?: number;
    indexFreinage?: number;
    touchesAvant5b?: number;
  } | null = null;

  let indexDerniereSortie = -999;

  // Boucle strictement causale barre par barre (aucune lecture de bougie future i+1)
  for (let i = indexDebutBoucle; i < bougies.length; i++) {
    const b = bougies[i];

    // 1️⃣ Gestion de la position ouverte (SL / BE / TP / Time-Stop)
    if (tradeOuvert) {
      const estAchat = tradeOuvert.direction === 'long';
      const risque = Math.abs(tradeOuvert.prixEntree - tradeOuvert.stopLoss);
      const hitSL = estAchat ? b.low <= tradeOuvert.slCourant : b.high >= tradeOuvert.slCourant;
      const hitTP = estAchat ? b.high >= tradeOuvert.takeProfit : b.low <= tradeOuvert.takeProfit;

      let motif: MotifSortieBot4 | null = null;
      let prixSortie = b.close;

      if (hitSL && hitTP) {
        motif = tradeOuvert.beActif ? 'BE' : 'SL';
        prixSortie = tradeOuvert.slCourant;
      } else if (hitSL) {
        motif = tradeOuvert.beActif ? 'BE' : 'SL';
        prixSortie = tradeOuvert.slCourant;
      } else if (hitTP) {
        motif = 'TP';
        prixSortie = tradeOuvert.takeProfit;
      } else {
        // Activation du Break-Even patient (par défaut +2.0R)
        if (seuilBE > 0 && !tradeOuvert.beActif && risque > 0) {
          const mfe = estAchat ? b.high - tradeOuvert.prixEntree : tradeOuvert.prixEntree - b.low;
          if (mfe / risque >= seuilBE) {
            tradeOuvert.beActif = true;
            tradeOuvert.slCourant = tradeOuvert.prixEntree;
          }
        }

        // Time-Stop précoce (par défaut +6 bougies UT si toujours <= 0R)
        const age = i - tradeOuvert.indexEntree;
        if (bougiesTS > 0 && age >= bougiesTS && risque > 0) {
          const gainR = estAchat
            ? (b.close - tradeOuvert.prixEntree) / risque
            : (tradeOuvert.prixEntree - b.close) / risque;
          if (gainR <= 0) {
            motif = 'TIME_STOP';
            prixSortie = b.close;
          }
        }
      }

      if (motif) {
        const gainPrix = estAchat
          ? prixSortie - tradeOuvert.prixEntree
          : tradeOuvert.prixEntree - prixSortie;
        const rBrut = risque > 0 ? gainPrix / risque : 0;
        const rrCible = risque > 0 ? Math.abs(tradeOuvert.takeProfit - tradeOuvert.prixEntree) / risque : 0;
        const impact = calculerImpactFraisCourtier({
          prixEntree: tradeOuvert.prixEntree,
          stopLoss: tradeOuvert.stopLoss,
          takeProfit: tradeOuvert.takeProfit,
          direction: tradeOuvert.direction,
          paire,
          spreadPips,
          commissionPips,
        });
        const rNet = Number((rBrut - impact.coutFraisEnR).toFixed(2));
        const statut: TradeDetailBot4['statut'] =
          motif === 'TP' ? 'WIN' : motif === 'BE' ? 'BE' : rNet > 0 ? 'WIN' : 'LOSS';

        trades.push({
          id: `bot4-${i}-${tradeOuvert.direction}`,
          direction: tradeOuvert.direction,
          indexEntree: tradeOuvert.indexEntree,
          dateEntree: bougies[tradeOuvert.indexEntree].time,
          prixEntree: tradeOuvert.prixEntree,
          indexSortie: i,
          dateSortie: b.time,
          prixSortie,
          stopLoss: tradeOuvert.stopLoss,
          takeProfit: tradeOuvert.takeProfit,
          statut,
          motifSortie: motif,
          rrBrut: Number(rrCible.toFixed(2)),
          rrNet: Number(impact.rrNet.toFixed(2)),
          resultatRNet: rNet,
          coutFraisEnR: impact.coutFraisEnR,
          tailleStopLossPips: impact.tailleStopLossPips,
          dureeBougiesUT: Math.max(1, i - tradeOuvert.indexEntree),
          touchesMedDevant: tradeOuvert.touchesMedDevant,
          touchesMedDerriere: tradeOuvert.touchesMedDerriere,
          ratioDevantDerriere: tradeOuvert.ratioDevantDerriere,
          couverture3Pct: tradeOuvert.couverture3Pct,
          indexDebutLD: tradeOuvert.indexDebutLD,
          indexFinLD: tradeOuvert.indexFinLD,
          ldBas: tradeOuvert.ldBas,
          ldHaut: tradeOuvert.ldHaut,
          dateDebutOM: tradeOuvert.dateDebutOM,
          indexPropulsion: tradeOuvert.indexPropulsion,
          indexFreinage: tradeOuvert.indexFreinage,
          touchesAvant5b: tradeOuvert.touchesAvant5b,
          description: `Bot 4 ${tagMode} (${motif}) · OM ${tradeOuvert.touchesMedDevant}t (${tradeOuvert.ratioDevantDerriere.toFixed(1)}×)${tradeOuvert.touchesAvant5b !== undefined ? ` · Av5b ${tradeOuvert.touchesAvant5b}t` : ''}`,
        });

        tradeOuvert = null;
        indexDerniereSortie = i;
      }
      continue;
    }

    // 2️⃣ Respect du cooldown entre 2 trades
    if (i - indexDerniereSortie <= cooldown) continue;

    // Filtre optionnel sur les bougies de clôture 00h / 16h / 20h UTC
    if (filtrerHeures) {
      const tCloture = tempsEnSecondes(b.time) + dureeBougieSec;
      const hCloture = new Date(tCloture * 1000).getUTCHours();
      if (hCloture !== 0 && hCloture !== 16 && hCloture !== 20) continue;
    }

    const atrRef = atr[i];
    if (atrRef <= 1e-7) continue;
    const atrPrev = atr[i - 1] > 1e-7 ? atr[i - 1] : atrRef;

    const rangeB = b.high - b.low;
    const corpsB = Math.abs(b.close - b.open);
    if (rangeB <= 1e-7 || corpsB / rangeB < minRatioCorps) continue;

    // 3️⃣ & 4️⃣ Zone de Départ + Bougie de Sprint selon le mode choisi (V0 / V6 / V9 / V10–V12)
    let estAchat = false;
    let prixEntree = b.close;
    let stopLoss = 0;
    let indexDebutBoite = i - nbLD;
    const indexFinBoite = i - 1;
    let boiteBas = 0;
    let boiteHaut = 0;
    let atrCalculOM = atrRef;
    let indexPropulsion: number | undefined;
    let indexFreinage: number | undefined;
    let touchesAvant5b: number | undefined;

    if (modeZoneDepart === 'V6_BOITE_5B') {
      // Mode V6 (recommandé H1) : Sprint sortant de la boîte 5 bougies compacte + overlap >= 50% + Doji 3b
      const b5 = analyserBoite5Bougies(bougies, i, atrPrev);
      if (!b5 || b5.hauteurAtr > 2.5 || b5.overlapMoyen < 50 || !b5.aDoji3b) continue;

      const estSprintHausse = b.close > b5.high && b.close > b.open;
      const estSprintBaisse = b.close < b5.low && b.close < b.open;
      if (!estSprintHausse && !estSprintBaisse) continue;

      estAchat = estSprintHausse;
      stopLoss = estAchat ? b5.low - 0.12 * atrPrev : b5.high + 0.12 * atrPrev;
      indexDebutBoite = i - 5;
      boiteBas = b5.low;
      boiteHaut = b5.high;
      atrCalculOM = atrPrev;
    } else {
      // Modes V0, V9, V10, V11, V12 : Sprint hors Ligne de Départ compacte `nbLD` (3 bougies)
      const debLD = i - nbLD;
      let ldHaut = -Infinity;
      let ldBas = Infinity;
      for (let k = debLD; k <= indexFinBoite; k++) {
        if (bougies[k].high > ldHaut) ldHaut = bougies[k].high;
        if (bougies[k].low < ldBas) ldBas = bougies[k].low;
      }
      const spanLD = ldHaut - ldBas;
      if (spanLD <= 1e-7 || spanLD > maxSpanLDAtr * atrRef) continue;

      const estSprintHausse = b.close > ldHaut && b.close > b.open;
      const estSprintBaisse = b.close < ldBas && b.close < b.open;
      if (!estSprintHausse && !estSprintBaisse) continue;

      estAchat = estSprintHausse;
      if (modeZoneDepart === 'V0_BASELINE') {
        // Mode V0 (baseline v1.0) : SL collé derrière la Ligne de Départ 3b
        stopLoss = estAchat ? ldBas - coussinSLAtr * atrRef : ldHaut + coussinSLAtr * atrRef;
        indexDebutBoite = debLD;
        boiteBas = ldBas;
        boiteHaut = ldHaut;
      } else {
        // Modes V9, V10, V11, V12 : compacité 5b (<= 2.5 ATR) + Doji 3b + SL calé derrière 5b
        const b5 = analyserBoite5Bougies(bougies, i, atrPrev);
        if (!b5 || b5.hauteurAtr > 2.5 || !b5.aDoji3b) continue;

        if (modeZoneDepart === 'V10_PROPULSION_FREIN' || modeZoneDepart === 'V12_SURCOUCHE_PROPULSION') {
          // Exige une bougie de propulsion dans le sens du trade (b-5..b-2) suivie d'un freinage sur b-1
          const picAligne = estAchat ? b5.picEstHaussiere : !b5.picEstHaussiere;
          if (!b5.picAvantB1 || !b5.estPropulsionForte || !b5.b1Freine || !picAligne) continue;
          indexPropulsion = b5.idxPic;
          indexFreinage = i - 1;
        } else if (modeZoneDepart === 'V11_ENTONNOIR') {
          // Exige une décélération en entonnoir : début 5b >= 1.25× fin 5b
          if (!b5.estEntonnoir) continue;
          indexPropulsion = i - 5;
          indexFreinage = i - 1;
        }

        if (modeZoneDepart === 'V12_SURCOUCHE_PROPULSION') {
          // Exige une zone 5b DÉJÀ dense avant les 5 dernières bougies (>= 8t) + renforcement local (>= +2t)
          const debHist = Math.max(0, i - fenetreOM);
          const omBoiteAvant = mesurerDensiteCouloir(bougies, debHist, i - 6, b5.low, b5.high, atrRef);
          if (omBoiteAvant.touchesMediane < 8) continue;

          const entreeAvant = mesurerDensiteCouloir(
            bougies,
            debHist,
            i - 6,
            prixEntree - atrRef,
            prixEntree + atrRef,
            atrRef
          );
          const entreeAvec = mesurerDensiteCouloir(
            bougies,
            debHist,
            i - 1,
            prixEntree - atrRef,
            prixEntree + atrRef,
            atrRef
          );
          if (entreeAvec.touchesMediane - entreeAvant.touchesMediane < 2) continue;
          touchesAvant5b = omBoiteAvant.touchesMediane;
        }

        stopLoss = estAchat ? b5.low - 0.12 * atrRef : b5.high + 0.12 * atrRef;
        indexDebutBoite = i - 5;
        boiteBas = b5.low;
        boiteHaut = b5.high;
      }
      atrCalculOM = atrRef;
    }

    const risque = Math.abs(prixEntree - stopLoss);
    if (risque <= 1e-7 || risque > 3.0 * atrCalculOM) continue;

    // 5️⃣ Vérification de la densité locale autour de l'entrée (15 bougies, ±1 ATR >= 3 touches)
    const densiteEntree = mesurerDensiteCouloir(
      bougies,
      i - 1 - 15,
      i - 1,
      prixEntree - atrCalculOM,
      prixEntree + atrCalculOM,
      atrCalculOM
    );
    if (densiteEntree.touchesMediane < 3) continue;

    // 6️⃣ Calcul du TP dynamique sur Pivot Intact du bassin OM (plafonné avant gros FVG adverse)
    const pivotTP = trouverPivotIntactTP(bougies, i - 1, fenetreOM, estAchat, prixEntree, atrCalculOM);
    if (pivotTP === null) continue;

    const takeProfit = ajusterTPAvantGrosFvgAdverse(
      bougies,
      i - 1,
      fenetreOM,
      estAchat,
      prixEntree,
      pivotTP,
      atrCalculOM
    );
    const distTP = estAchat ? takeProfit - prixEntree : prixEntree - takeProfit;
    if (distTP <= 0 || distTP / risque < rrMin) continue;

    // 7️⃣ Validation de l'Autoroute Overmitigée Cumulée (70 bougies) + Asymétrie Devant / Derrière
    const debOM = Math.max(0, i - 1 - fenetreOM);
    const omDevant = mesurerDensiteCouloir(bougies, debOM, i - 1, prixEntree, takeProfit, atrCalculOM);
    if (omDevant.touchesMediane < seuilTouchesMed || omDevant.couverture3Pct < minCouv3) continue;

    const omDerriere = mesurerDensiteCouloir(bougies, debOM, i - 1, prixEntree, stopLoss, atrCalculOM);
    const ratioDD =
      omDerriere.touchesMediane > 0
        ? omDevant.touchesMediane / omDerriere.touchesMediane
        : omDevant.touchesMediane;
    if (ratioDD < ratioMinDD) continue;

    // ✅ Toutes les conditions validées : ouverture causale à la clôture de la bougie de sprint
    tradeOuvert = {
      direction: estAchat ? 'long' : 'short',
      indexEntree: i,
      prixEntree,
      stopLoss,
      slCourant: stopLoss,
      takeProfit,
      beActif: false,
      touchesMedDevant: omDevant.touchesMediane,
      touchesMedDerriere: omDerriere.touchesMediane,
      ratioDevantDerriere: Number(ratioDD.toFixed(2)),
      couverture3Pct: Number(omDevant.couverture3Pct.toFixed(1)),
      indexDebutLD: indexDebutBoite,
      indexFinLD: indexFinBoite,
      ldBas: boiteBas,
      ldHaut: boiteHaut,
      dateDebutOM: bougies[debOM].time,
      indexPropulsion,
      indexFreinage,
      touchesAvant5b,
    };
  }

  // Archive un éventuel trade encore ouvert en fin d'historique
  if (tradeOuvert) {
    const derniere = bougies[bougies.length - 1];
    const estAchat = tradeOuvert.direction === 'long';
    const risque = Math.abs(tradeOuvert.prixEntree - tradeOuvert.stopLoss);
    const rrCible = risque > 0 ? Math.abs(tradeOuvert.takeProfit - tradeOuvert.prixEntree) / risque : 0;
    const impact = calculerImpactFraisCourtier({
      prixEntree: tradeOuvert.prixEntree,
      stopLoss: tradeOuvert.stopLoss,
      takeProfit: tradeOuvert.takeProfit,
      direction: tradeOuvert.direction,
      paire,
      spreadPips,
      commissionPips,
    });
    const gainPrix = estAchat ? derniere.close - tradeOuvert.prixEntree : tradeOuvert.prixEntree - derniere.close;
    const rNet = risque > 0 ? Number((gainPrix / risque - impact.coutFraisEnR).toFixed(2)) : 0;

    trades.push({
      id: `bot4-open-${tradeOuvert.indexEntree}`,
      direction: tradeOuvert.direction,
      indexEntree: tradeOuvert.indexEntree,
      dateEntree: bougies[tradeOuvert.indexEntree].time,
      prixEntree: tradeOuvert.prixEntree,
      indexSortie: bougies.length - 1,
      dateSortie: derniere.time,
      prixSortie: derniere.close,
      stopLoss: tradeOuvert.stopLoss,
      takeProfit: tradeOuvert.takeProfit,
      statut: 'EN_COURS',
      motifSortie: 'FIN_DONNEES',
      rrBrut: Number(rrCible.toFixed(2)),
      rrNet: Number(impact.rrNet.toFixed(2)),
      resultatRNet: rNet,
      coutFraisEnR: impact.coutFraisEnR,
      tailleStopLossPips: impact.tailleStopLossPips,
      dureeBougiesUT: Math.max(1, bougies.length - 1 - tradeOuvert.indexEntree),
      touchesMedDevant: tradeOuvert.touchesMedDevant,
      touchesMedDerriere: tradeOuvert.touchesMedDerriere,
      ratioDevantDerriere: tradeOuvert.ratioDevantDerriere,
      couverture3Pct: tradeOuvert.couverture3Pct,
      indexDebutLD: tradeOuvert.indexDebutLD,
      indexFinLD: tradeOuvert.indexFinLD,
      ldBas: tradeOuvert.ldBas,
      ldHaut: tradeOuvert.ldHaut,
      dateDebutOM: tradeOuvert.dateDebutOM,
      indexPropulsion: tradeOuvert.indexPropulsion,
      indexFreinage: tradeOuvert.indexFreinage,
      touchesAvant5b: tradeOuvert.touchesAvant5b,
      description: `Bot 4 ${tagMode} (En cours) · OM ${tradeOuvert.touchesMedDevant}t`,
    });
  }

  // Statistiques nettes sur trades résolus
  const resolus = trades.filter((t) => t.statut !== 'EN_COURS');
  const gagnants = resolus.filter((t) => t.resultatRNet > 0);
  const perdants = resolus.filter((t) => t.resultatRNet < 0);
  const breakeven = resolus.filter((t) => t.motifSortie === 'BE').length;
  const timeStops = resolus.filter((t) => t.motifSortie === 'TIME_STOP').length;

  const sommeGains = gagnants.reduce((s, t) => s + t.resultatRNet, 0);
  const sommePertes = Math.abs(perdants.reduce((s, t) => s + t.resultatRNet, 0));
  const totalNetR = Number(resolus.reduce((s, t) => s + t.resultatRNet, 0).toFixed(2));

  let cumul = 0;
  let pic = 0;
  let maxDD = 0;
  for (const t of resolus) {
    cumul += t.resultatRNet;
    if (cumul > pic) pic = cumul;
    if (pic - cumul > maxDD) maxDD = pic - cumul;
  }

  const coutMoyenFraisEnR =
    resolus.length > 0
      ? Number((resolus.reduce((s, t) => s + t.coutFraisEnR, 0) / resolus.length).toFixed(3))
      : 0;
  const stopLossMedianPips =
    resolus.length > 0
      ? Number(calculerMediane(resolus.map((t) => t.tailleStopLossPips)).toFixed(1))
      : 0;

  // Primitives visuelles pour le graphique Replay
  const boites: VisualBox[] = [];
  const lignes: VisualLine[] = [];
  const labels: VisualLabel[] = [];

  for (const t of trades.slice(-25)) {
    if (afficherCouloir) {
      boites.push({
        id: `bot4-om-${t.id}`,
        prixHaut: Math.max(t.prixEntree, t.takeProfit),
        prixBas: Math.min(t.prixEntree, t.takeProfit),
        dateDebut: t.dateDebutOM,
        dateFin: t.dateEntree,
        couleurFond: 'rgba(245, 158, 11, 0.09)',
        couleurBordure: 'rgba(245, 158, 11, 0.55)',
        label: `OM ${t.touchesMedDevant}t (${t.ratioDevantDerriere}×)`,
      });
    }

    if (afficherLD) {
      boites.push({
        id: `bot4-ld-${t.id}`,
        prixHaut: t.ldHaut,
        prixBas: t.ldBas,
        dateDebut: bougies[t.indexDebutLD].time,
        dateFin: bougies[t.indexFinLD].time,
        couleurFond: 'rgba(6, 182, 212, 0.24)',
        couleurBordure: '#06b6d4',
        label: labelBoiteLD,
      });

      // Repères visuels Propulsion (🚀 / 🔻) et Freinage (🧊) pour V10, V11 et V12
      if (t.indexPropulsion !== undefined && bougies[t.indexPropulsion]) {
        const bProp = bougies[t.indexPropulsion];
        labels.push({
          id: `bot4-prop-${t.id}`,
          prix: t.direction === 'long' ? bProp.low : bProp.high,
          date: bProp.time,
          texte: modeZoneDepart === 'V11_ENTONNOIR' ? '🔻' : '🚀',
          couleur: '#ffffff',
          couleurFond: modeZoneDepart === 'V11_ENTONNOIR' ? '#7c3aed' : '#0284c7',
          position: t.direction === 'long' ? 'below' : 'above',
        });
      }
      if (t.indexFreinage !== undefined && bougies[t.indexFreinage]) {
        const bFrein = bougies[t.indexFreinage];
        labels.push({
          id: `bot4-frein-${t.id}`,
          prix: t.direction === 'long' ? bFrein.low : bFrein.high,
          date: bFrein.time,
          texte: '🧊',
          couleur: '#ffffff',
          couleurFond: '#0f766e',
          position: t.direction === 'long' ? 'below' : 'above',
        });
      }
    }

    if (afficherZones) {
      boites.push({
        id: `bot4-tp-${t.id}`,
        prixHaut: Math.max(t.prixEntree, t.takeProfit),
        prixBas: Math.min(t.prixEntree, t.takeProfit),
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleurFond: 'rgba(16, 185, 129, 0.14)',
        couleurBordure: '#10b981',
      });
      boites.push({
        id: `bot4-sl-${t.id}`,
        prixHaut: Math.max(t.prixEntree, t.stopLoss),
        prixBas: Math.min(t.prixEntree, t.stopLoss),
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleurFond: 'rgba(239, 68, 68, 0.14)',
        couleurBordure: '#ef4444',
      });
      lignes.push({
        id: `bot4-entry-${t.id}`,
        prix: t.prixEntree,
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleur: '#38bdf8',
        style: 'dashed',
      });
      const iconeSortie =
        t.motifSortie === 'TP'
          ? '✅ TP'
          : t.motifSortie === 'BE'
            ? '🛡️ BE'
            : t.motifSortie === 'TIME_STOP'
              ? '⏱️ TS'
              : t.motifSortie === 'SL'
                ? '❌ SL'
                : '⏳';
      labels.push({
        id: `bot4-lbl-${t.id}`,
        prix: t.prixSortie,
        date: t.dateSortie,
        texte: `${iconeSortie} ${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R`,
        couleur: '#ffffff',
        couleurFond: t.resultatRNet > 0 ? '#059669' : t.motifSortie === 'BE' ? '#475569' : '#dc2626',
        position: t.direction === 'long' ? 'above' : 'below',
      });
    }
  }

  if (afficherStats && bougies.length > 0) {
    const wr = resolus.length > 0 ? Math.round((gagnants.length / resolus.length) * 100) : 0;
    const pf = sommePertes > 0 ? (sommeGains / sommePertes).toFixed(2) : sommeGains > 0 ? '∞' : '0';
    labels.push({
      id: 'bot4-hud',
      prix: bougies[bougies.length - 1].high,
      date: bougies[bougies.length - 1].time,
      texte: `🛣️ Bot 4 v1.2 [${tagMode} · ${timeframeTravail}] | ${resolus.length}t | WR ${wr}% | ${totalNetR >= 0 ? '+' : ''}${totalNetR}R | PF ${pf}`,
      couleur: '#fde68a',
      couleurFond: 'rgba(15, 23, 42, 0.9)',
      position: 'above',
    });
  }

  return {
    trades,
    statistiques: {
      totalTrades: resolus.length,
      gagnants: gagnants.length,
      perdants: perdants.length,
      breakeven,
      timeStops,
      enCours: trades.length - resolus.length,
      winratePourcent: resolus.length > 0 ? Number(((gagnants.length / resolus.length) * 100).toFixed(1)) : 0,
      profitFactorNet: sommePertes > 0 ? Number((sommeGains / sommePertes).toFixed(2)) : sommeGains > 0 ? 99.9 : 0,
      esperanceNetteR: resolus.length > 0 ? Number((totalNetR / resolus.length).toFixed(3)) : 0,
      totalNetR,
      maxDrawdownR: Number(maxDD.toFixed(2)),
      coutMoyenFraisEnR,
      stopLossMedianPips,
    },
    primitives: { boites, lignes, labels },
  };
}

/**
 * Exécute la simulation complète de Bot 4 v1.0 et renvoie un RapportPerformance
 * directement exploitable par BotBacktestWorkspace (tableau de trades + equity curve).
 */
export function executerSimulationBot4Autoroute(
  bougiesSource: Bougie[],
  options: {
    donneesM1?: Bougie[];
    paire?: string;
    timeframe?: string;
    capitalInitial?: number;
    risquePourcent?: number;
    spreadPips?: number;
    commissionPips?: number;
    parametresBot4?: ParametresBot4Autoroute;
  }
): RapportPerformance {
  const capitalInitial = options.capitalInitial || 10000;
  const risquePourcent = options.risquePourcent || 1.0;
  const spreadPips = options.spreadPips ?? 1.0;
  const commissionPips = options.commissionPips ?? 0.0;
  const fraisTotalPips = spreadPips + commissionPips;
  const tfTravail = options.parametresBot4?.timeframeTravail || 'H4';

  const res = calculerBot4AutorouteOvermitigee(bougiesSource, {
    ...(options.parametresBot4 || {}),
    donneesM1Optionnelles: options.donneesM1,
    paireSymbole: options.paire || 'EURUSD',
    chartTimeframe: options.timeframe || '4h',
    spreadFraisPips: spreadPips,
    commissionPips,
    afficherCouloirOM: false,
    afficherLigneDepart: false,
    afficherZonesPositions: false,
    afficherBandeauStats: false,
  });

  const resolus = res.trades.filter((t) => t.statut !== 'EN_COURS');
  let capitalActuel = capitalInitial;
  let capitalPic = capitalInitial;
  let maxDDMontant = 0;
  let totalGains = 0;
  let totalPertes = 0;
  let totalFraisMontant = 0;
  let sommeRRGagnants = 0;
  let nbGagnants = 0;
  let nbPerdants = 0;
  let nbBE = 0;
  let sommeRBrut = 0;

  const tradesSimules: TradeBotSimule[] = [];
  const courbeEquity: Array<{ date: string; capital: number }> = [
    { date: String(bougiesSource[0]?.time || new Date().toISOString()), capital: capitalInitial },
  ];

  for (const t of resolus) {
    const risqueMontant = (capitalActuel * risquePourcent) / 100;
    const fraisMontant = Number((risqueMontant * t.coutFraisEnR).toFixed(2));
    const pnlMontant = Number((risqueMontant * t.resultatRNet).toFixed(2));

    if (t.motifSortie === 'BE' && Math.abs(t.resultatRNet) < 0.05) {
      nbBE++;
    } else if (t.resultatRNet > 0) {
      nbGagnants++;
      totalGains += pnlMontant;
      sommeRRGagnants += t.resultatRNet;
    } else {
      nbPerdants++;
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
      resultat: t.resultatRNet > 0 ? 'win' : t.motifSortie === 'BE' ? 'breakeven' : 'loss',
      pnlMontant,
      pnlPourcentage: Number(((pnlMontant / capitalInitial) * 100).toFixed(2)),
      ratioRR: t.rrNet,
      dureeBougies: t.dureeBougiesUT,
      fraisMontant,
      coutFraisEnR: t.coutFraisEnR,
      tailleStopLossPips: t.tailleStopLossPips,
      commentaire: `${t.description} (${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R)`,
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
    botId: 'bot-4-autoroute-overmitigee',
    botNom: `🛣️ Bot 4 v1.0 — Autoroute Overmitigée (${tfTravail})`,
    periode: {
      debut: String(bougiesSource[0]?.time || ''),
      fin: String(bougiesSource[bougiesSource.length - 1]?.time || ''),
      totalBougies: bougiesSource.length,
    },
    capitalInitial,
    capitalFinal: capitalActuel,
    pnlNetMontant,
    pnlNetPourcentage: Number(((pnlNetMontant / capitalInitial) * 100).toFixed(2)),
    totalTrades,
    tradesGagnants: nbGagnants,
    tradesPerdants: nbPerdants,
    tradesBreakeven: nbBE,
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
