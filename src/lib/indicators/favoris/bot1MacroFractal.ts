/**
 * ==============================================================================
 * 🤖 BOT 1 — MACRO-FRACTAL v2.0.0 (ARCHITECTURE MODULAIRE EN 4 SECTIONS)
 * ==============================================================================
 * Validé sur 26 ans (2000–2025, Calibrage 2000–2018 vs Hors-Échantillon 2019–2025)
 * avec spreads réels et séparation en 2 groupes homogènes :
 *
 *  🧭 SECTION 1 — Détermination du Biais (Étage 1 Macro — Direction à haut Win-Rate)
 *     - Groupe 1 (Majeures USD) : Choc US 2 ans (|Δ| >= 10 bps) + Écart 2Y EUR-US (EURUSD)
 *     - Groupe 2 (Risk-On / Yen pur) : Panique VIX (+20 % en 1j) sur AUDJPY, GBPJPY, CADJPY
 *
 *  🎯 SECTION 2 — Raffinage d'Entrée & Réduction du SL (Étage 2 — Meilleur R:R + WR)
 *     - Groupe 1 (défaut) : Micro-Retest 25 % bougie Mini-BOS H4 + TP 2.5R (WR 33.6 %, G/DD 5.55)
 *       Alternatives : Direct H1 6b (SL -41 %, R:R 7.82), Mini-BOS H4 Classique, D1 Direct
 *     - Groupe 2 (défaut) : Fractionné 50 % Marché H4 + 50 % Limite Bord OB (WR 47.5 %, R:R 2.46, PF 1.81)
 *       Alternatives : BOS H1 après Setup H4 (SL -42 %, R:R 3.82, PF 1.99), Mini-BOS H4, D1 Direct
 *
 *  ⚔️ SECTION 3 — Gestion Pendant la Guerre (TP, SL, Durée Max par groupe & Frais Courtier)
 *     - Groupe 1 : Fenêtre 5 jours, Durée max 20 jours
 *     - Groupe 2 : Fenêtre 1 jour (24h), Durée max 10 jours
 *
 *  📊 SECTION 4 — Rendu Visuel & Statistiques (Graphique Replay + Studio Bot)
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

export type ModeEtage2Bot1 = 'MINI_BOS_H4' | 'D1_DIRECT';
export type ModeEntreeGroupe1 =
  | 'MICRO_RETEST_25_TP25R'
  | 'DIRECT_H1_6B'
  | 'MINI_BOS_H4'
  | 'D1_DIRECT';
export type ModeEntreeGroupe2 =
  | 'FRACTIONNE_50_OB'
  | 'BOS_H1_APRES_H4'
  | 'MINI_BOS_H4'
  | 'D1_DIRECT';
export type MoteurMacroTag = 'US2Y_FADE' | 'VIX_PANIC' | 'EURUS_2Y';
export type GroupeBot1 = 'GROUPE_1' | 'GROUPE_2';

export interface ParametresBot1MacroFractal {
  paireSymbole?: string;
  chartTimeframe?: string;
  // Optionnel : bougies H1 exactes (fournies automatiquement par Studio Bot quand M1 est disponible)
  bougiesH1Optionnelles?: Bougie[];

  // 🧭 SECTION 1 — Détermination du Biais (Étage 1 Macro)
  activerUS2YFade?: boolean;
  activerVIXPanique?: boolean;
  activerEcartEurUs2Y?: boolean;
  seuilChocUS2YBps?: number;          // Défaut : 10 bps (= 0.10 %)
  seuilChocVIXPct?: number;           // Défaut : 20 %
  seuilEcartEurUsBps?: number;        // Défaut : 12 bps (= 0.12 %)

  // 🎯 SECTION 2 — Raffinage d'Entrée & Réduction du SL (Étage 2)
  modeEtage2?: ModeEtage2Bot1;        // Rétro-compatibilité
  modeEntreeGroupe1?: ModeEntreeGroupe1; // Défaut : 'MICRO_RETEST_25_TP25R'
  modeEntreeGroupe2?: ModeEntreeGroupe2; // Défaut : 'FRACTIONNE_50_OB'
  fenetreRechercheJours?: number;     // Fenêtre Étage 2 Groupe 1 (défaut validé : 5 jours)
  fenetreRechercheVixJours?: number;  // Fenêtre Étage 2 Groupe 2 VIX (défaut validé : 1 jour = 24h)

  // ⚔️ SECTION 3 — Gestion Pendant la Guerre (Objectifs, Durées & Frais)
  rrCibleD1?: number;                 // Objectif Grand TP D1 en multiple de SL D1 (défaut : 2.0)
  dureeMaxTradeJours?: number;        // Sortie temps max Groupe 1 (défaut : 20 jours)
  dureeMaxTradeVixJours?: number;     // Sortie temps max Groupe 2 VIX (défaut validé : 10 jours)
  spreadFraisPips?: number;           // Spread courtier réaliste en pips (défaut : 1.0)
  commissionPips?: number;            // Commission optionnelle en pips (défaut : 0.0)

  // 📊 SECTION 4 — Rendu Visuel
  afficherZonesPositions?: boolean;
  afficherSignauxMacro?: boolean;
  afficherBandeauStats?: boolean;
}

export interface TradeDetailBot1 {
  id: string;
  groupe: GroupeBot1;
  moteur: MoteurMacroTag;
  modeEntreeUtilise: string;
  direction: 'long' | 'short';
  macroDate: string;
  indexEntree: number;
  dateEntree: number | string;
  prixEntree: number;
  prixTrancheOB?: number;             // Renseigné si la 2e tranche (50 % Bord OB) a été exécutée
  indexSortie: number;
  dateSortie: number | string;
  prixSortie: number;
  stopLoss: number;
  takeProfit: number;
  statut: 'WIN' | 'LOSS' | 'EN_COURS';
  rrBrut: number;
  rrNet: number;
  resultatRNet: number;
  coutFraisEnR: number;
  tailleStopLossPips: number;
  descriptionSignal: string;
}

export interface ResultatBot1MacroFractal {
  trades: TradeDetailBot1[];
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
  };
  primitives: VisualPrimitives;
}

interface BiaisMacroDetecte {
  direction: 1 | -1;
  moteur: MoteurMacroTag;
  groupe: GroupeBot1;
  macroDate: string;
  description: string;
}

interface EntreeDetectee {
  serieExec: Bougie[];
  idxEntree: number;
  prixEntree: number;
  stopLoss: number;
  takeProfit: number;
  modeEntreeUtilise: string;
  // Optionnel pour le mode Fractionné (50 % Marché + 50 % Bord OB)
  estFractionneOB?: boolean;
  prixBordOB?: number;
  maxAttenteOBSecondes?: number;
}

// Groupe 2 (Panique VIX) : uniquement les 3 paires pures Risk-On / Yen refuge
// Validé en calibrage (2000–2018) ET hors-échantillon (2019–2025) : retire EURJPY, AUDUSD et NZDUSD
const PAIRES_RISK_ON_VIX = new Set(['AUDJPY', 'GBPJPY', 'CADJPY']);

// ==============================================================================
// 🛠️ UTILITAIRES DE BASE (DATES, ATR, AGRÉGATION JOURNALIÈRE)
// ==============================================================================

// Convertit un timestamp de bougie (secondes, ms ou ISO) en date 'YYYY-MM-DD' UTC
function extraireDateYmd(temps: number | string): string {
  let ms = 0;
  if (typeof temps === 'number') {
    ms = temps > 1e11 ? temps : temps * 1000;
  } else {
    const n = Number(temps);
    ms = Number.isFinite(n) ? (n > 1e11 ? n : n * 1000) : Date.parse(temps);
  }
  if (!Number.isFinite(ms) || ms <= 0) return '';
  return new Date(ms).toISOString().slice(0, 10);
}

// Convertit n'importe quel horodatage de bougie en secondes Unix pour comparer les fenêtres temporelles
function convertirTempsEnSecondes(temps: number | string): number {
  if (typeof temps === 'number') return temps > 1e11 ? Math.floor(temps / 1000) : temps;
  const n = Number(temps);
  if (Number.isFinite(n)) return n > 1e11 ? Math.floor(n / 1000) : n;
  const ms = Date.parse(temps);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

// Calcule l'ATR 14 classique (Wilder) sur une série de bougies
function calculerATR14(bougies: Bougie[]): number[] {
  const atr = new Array<number>(bougies.length).fill(0);
  for (let i = 0; i < bougies.length; i++) {
    const b = bougies[i];
    if (i === 0) {
      atr[0] = Math.max(0, b.high - b.low);
    } else {
      const prev = bougies[i - 1];
      const tr = Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
      atr[i] = i < 14 ? (atr[i - 1] * i + tr) / (i + 1) : (atr[i - 1] * 13 + tr) / 14;
    }
  }
  return atr;
}

// Agrège proprement les bougies en D1 calendrier (YYYY-MM-DD) pour l'Étage 1 Macro
function construireBougiesJournalieres(bougies: Bougie[]): Array<Bougie & { dateYmd: string }> {
  const mapJours = new Map<string, Bougie & { dateYmd: string }>();
  for (const b of bougies) {
    const ymd = extraireDateYmd(b.time);
    if (!ymd) continue;
    const existant = mapJours.get(ymd);
    if (!existant) {
      mapJours.set(ymd, { ...b, dateYmd: ymd });
    } else {
      if (b.high > existant.high) existant.high = b.high;
      if (b.low < existant.low) existant.low = b.low;
      existant.close = b.close;
    }
  }
  return Array.from(mapJours.values()).sort((a, b) => (a.dateYmd < b.dateYmd ? -1 : 1));
}

// Trouve par recherche binaire le premier indice dont le temps en secondes est >= tCibleSec
function trouverIndexParTemps(bougies: Bougie[], tCibleSec: number): number {
  let gauche = 0;
  let droite = bougies.length;
  while (gauche < droite) {
    const milieu = (gauche + droite) >> 1;
    if (convertirTempsEnSecondes(bougies[milieu].time) < tCibleSec) gauche = milieu + 1;
    else droite = milieu;
  }
  return gauche;
}

// Estime l'espacement médian en secondes d'une série de bougies (ex : 3600s pour H1, 14400s pour H4)
function estimerPasTempsSecondes(bougies: Bougie[]): number {
  if (bougies.length < 3) return 14400;
  const ecarts: number[] = [];
  const limite = Math.min(bougies.length - 1, 40);
  for (let i = 1; i <= limite; i++) {
    const dt = convertirTempsEnSecondes(bougies[i].time) - convertirTempsEnSecondes(bougies[i - 1].time);
    if (dt > 0 && dt <= 86400) ecarts.push(dt);
  }
  return ecarts.length > 0 ? calculerMediane(ecarts) : 14400;
}

// ==============================================================================
// 🧭 SECTION 1 — DÉTERMINATION DU BIAIS (ÉTAGE 1 MACRO — DIRECTION HAUT WIN-RATE)
// ==============================================================================

/**
 * Détermine le biais directionnel journalier à partir des données macro officielles (zéro fuite du futur).
 *
 * Exemple :
 * const biais = determinerBiaisMacroJour('EURUSD', '2023-03-13', optionsBiais);
 */
function determinerBiaisMacroJour(
  pairePropre: string,
  dateYmd: string,
  options: {
    activerUS2YFade: boolean;
    activerVIXPanique: boolean;
    activerEcartEurUs2Y: boolean;
    seuilUs2y: number;
    seuilVix: number;
    seuilEurUs: number;
  }
): BiaisMacroDetecte | null {
  const contientUSD = pairePropre.includes('USD');
  const signeUSD = pairePropre.startsWith('USD') ? 1 : -1;

  // 1️⃣ GROUPE 2 : Panique VIX (+20 % en 1 jour) -> Vente sur les 3 paires pures Risk-On / Yen
  if (options.activerVIXPanique && PAIRES_RISK_ON_VIX.has(pairePropre)) {
    const vNow = lireVIX(dateYmd, 0);
    const vPrev = lireVIX(dateYmd, 1);
    if (vNow && vPrev && vPrev.valeur > 0) {
      const variationPct = (vNow.valeur - vPrev.valeur) / vPrev.valeur;
      if (variationPct >= options.seuilVix) {
        return {
          direction: -1,
          moteur: 'VIX_PANIC',
          groupe: 'GROUPE_2',
          macroDate: vNow.date,
          description: `🚨 VIX +${(variationPct * 100).toFixed(0)}% (${vPrev.valeur.toFixed(1)}➔${vNow.valeur.toFixed(1)})`,
        };
      }
    }
  }

  // 2️⃣ GROUPE 1 : Contre-pied d'un choc violent d'1 jour sur US 2Y (|Δ| >= 10 bps) sur paires USD
  if (options.activerUS2YFade && contientUSD) {
    const uNow = lireUS2Y(dateYmd, 0);
    const uPrev = lireUS2Y(dateYmd, 1);
    if (uNow && uPrev) {
      const delta = uNow.valeur - uPrev.valeur;
      if (delta >= options.seuilUs2y) {
        return {
          direction: (-signeUSD) as 1 | -1,
          moteur: 'US2Y_FADE',
          groupe: 'GROUPE_1',
          macroDate: uNow.date,
          description: `⚡ US2Y +${Math.round(delta * 100)}bp (Fade USD)`,
        };
      }
      if (delta <= -options.seuilUs2y) {
        return {
          direction: signeUSD as 1 | -1,
          moteur: 'US2Y_FADE',
          groupe: 'GROUPE_1',
          macroDate: uNow.date,
          description: `⚡ US2Y ${Math.round(delta * 100)}bp (Fade USD)`,
        };
      }
    }
  }

  // 3️⃣ GROUPE 1 : Momentum sur 10 jours de l'écart obligataire 2 ans EUR - US (EURUSD)
  if (options.activerEcartEurUs2Y && pairePropre === 'EURUSD') {
    const e0 = lireEUR2Y(dateYmd, 0);
    const u0 = lireUS2Y(dateYmd, 0);
    const e10 = lireEUR2Y(dateYmd, 10);
    const u10 = lireUS2Y(dateYmd, 10);
    if (e0 && u0 && e10 && u10) {
      const deltaEcart = (e0.valeur - u0.valeur) - (e10.valeur - u10.valeur);
      if (deltaEcart >= options.seuilEurUs) {
        return {
          direction: 1,
          moteur: 'EURUS_2Y',
          groupe: 'GROUPE_1',
          macroDate: e0.date,
          description: `📈 Écart 2Y EUR-US +${Math.round(deltaEcart * 100)}bp`,
        };
      }
      if (deltaEcart <= -options.seuilEurUs) {
        return {
          direction: -1,
          moteur: 'EURUS_2Y',
          groupe: 'GROUPE_1',
          macroDate: e0.date,
          description: `📉 Écart 2Y EUR-US ${Math.round(deltaEcart * 100)}bp`,
        };
      }
    }
  }

  return null;
}

// ==============================================================================
// 🎯 SECTION 2 — RAFFINAGE D'ENTRÉE & RÉDUCTION DU SL (ÉTAGE 2)
// ==============================================================================

/**
 * Détecte la 1re cassure Mini-BOS (clôture au-delà des `nbLookback` bougies précédentes)
 * dans la fenêtre autorisée, et place le SL protégé derrière le creux/sommet local.
 */
function detecterMiniBosSurSerie(
  serie: Bougie[],
  atrSerie: number[],
  idxDebut: number,
  tFinFenetreSec: number,
  estAchat: boolean,
  slInvalide: number,
  tpInvalide: number,
  nbLookback: number
): { idxBos: number; prixCloture: number; stopLoss: number } | null {
  for (let k = idxDebut; k < serie.length - 1; k++) {
    const bk = serie[k];
    if (convertirTempsEnSecondes(bk.time) > tFinFenetreSec) break;
    // Si le TP ou le SL de référence est déjà atteint avant la cassure, le scénario expire
    if (estAchat ? bk.high >= tpInvalide || bk.low <= slInvalide : bk.low <= tpInvalide || bk.high >= slInvalide) {
      break;
    }
    if (k < nbLookback + 1) continue;

    let maxLookback = -Infinity;
    let minLookback = Infinity;
    let maxProtection = -Infinity;
    let minProtection = Infinity;

    for (let j = k - nbLookback; j < k; j++) {
      if (serie[j].high > maxLookback) maxLookback = serie[j].high;
      if (serie[j].low < minLookback) minLookback = serie[j].low;
    }
    for (let j = k - nbLookback - 1; j <= k; j++) {
      if (serie[j].high > maxProtection) maxProtection = serie[j].high;
      if (serie[j].low < minProtection) minProtection = serie[j].low;
    }

    if (estAchat && bk.close > maxLookback && bk.close > bk.open) {
      return { idxBos: k, prixCloture: bk.close, stopLoss: minProtection - 0.25 * atrSerie[k] };
    }
    if (!estAchat && bk.close < minLookback && bk.close < bk.open) {
      return { idxBos: k, prixCloture: bk.close, stopLoss: maxProtection + 0.25 * atrSerie[k] };
    }
  }
  return null;
}

// Repère le bord d'entrée de l'Order Block SMC (dernière bougie de couleur opposée avant le Mini-BOS)
function trouverBordOrderBlock(serie: Bougie[], idxBos: number, estAchat: boolean): number {
  let idxOB = -1;
  for (let j = idxBos - 1; j >= Math.max(1, idxBos - 6); j--) {
    const b = serie[j];
    const estOpposee = estAchat ? b.close < b.open : b.close > b.open;
    if (estOpposee) {
      idxOB = j;
      break;
    }
  }
  if (idxOB < 0) idxOB = Math.max(0, idxBos - 1);
  return estAchat ? serie[idxOB].high : serie[idxOB].low;
}

/**
 * SECTION 2A — Recherche l'entrée optimale pour le Groupe 1 (Majeures USD)
 * Modes disponibles :
 * - 'MICRO_RETEST_25_TP25R' (Recommandé) : Micro-retest 25 % de la bougie BOS H4 + TP 2.5R (WR 33.6 %, G/DD 5.55)
 * - 'DIRECT_H1_6B' : Étage 2 direct en H1 (Mini-BOS 6 bougies H1) -> SL -41 %, R:R 7.82
 * - 'MINI_BOS_H4' : Classique clôture Mini-BOS 3b H4 -> Grand TP D1
 * - 'D1_DIRECT' : Entrée immédiate à l'ouverture du lendemain
 */
function rechercherEntreeGroupe1(params: {
  mode: ModeEntreeGroupe1;
  serieH4: Bougie[];
  atrH4: number[];
  serieFine: Bougie[];
  atrFine: number[];
  tDebutLendemainSec: number;
  fenetreJours: number;
  estAchat: boolean;
  openLendemain: number;
  slD1: number;
  tpD1: number;
  pasH4Sec: number;
}): EntreeDetectee | null {
  const {
    mode,
    serieH4,
    atrH4,
    serieFine,
    atrFine,
    tDebutLendemainSec,
    fenetreJours,
    estAchat,
    openLendemain,
    slD1,
    tpD1,
    pasH4Sec,
  } = params;

  const tFinFenetreSec = tDebutLendemainSec + fenetreJours * 86400;

  // 1️⃣ Mode D1 Direct : entrée dès l'ouverture J+1
  if (mode === 'D1_DIRECT') {
    const idx0 = trouverIndexParTemps(serieH4, tDebutLendemainSec);
    if (idx0 >= serieH4.length - 1) return null;
    return {
      serieExec: serieH4,
      idxEntree: idx0,
      prixEntree: openLendemain,
      stopLoss: slD1,
      takeProfit: tpD1,
      modeEntreeUtilise: 'D1 Direct',
    };
  }

  // 2️⃣ Mode Direct H1 (Mini-BOS 6 bougies H1 dès Open J+1 : divise le SL par ~2)
  if (mode === 'DIRECT_H1_6B') {
    const idxDebutFine = trouverIndexParTemps(serieFine, tDebutLendemainSec);
    const bosH1 = detecterMiniBosSurSerie(serieFine, atrFine, idxDebutFine, tFinFenetreSec, estAchat, slD1, tpD1, 6);
    if (!bosH1) return null;
    return {
      serieExec: serieFine,
      idxEntree: bosH1.idxBos,
      prixEntree: bosH1.prixCloture,
      stopLoss: bosH1.stopLoss,
      takeProfit: tpD1,
      modeEntreeUtilise: 'Direct H1 (BOS 6b)',
    };
  }

  // 3️⃣ Détection préalable du Mini-BOS H4 (commun à MINI_BOS_H4 et MICRO_RETEST_25_TP25R)
  const idxDebutH4 = trouverIndexParTemps(serieH4, tDebutLendemainSec);
  const bosH4 = detecterMiniBosSurSerie(serieH4, atrH4, idxDebutH4, tFinFenetreSec, estAchat, slD1, tpD1, 3);
  if (!bosH4) return null;

  if (mode === 'MINI_BOS_H4') {
    return {
      serieExec: serieH4,
      idxEntree: bosH4.idxBos,
      prixEntree: bosH4.prixCloture,
      stopLoss: bosH4.stopLoss,
      takeProfit: tpD1,
      modeEntreeUtilise: 'Mini-BOS H4',
    };
  }

  // 4️⃣ Mode recommandé Groupe 1 : Micro-Retest 25 % de la bougie BOS H4 + TP 2.5R (booste WR & G/DD)
  const bougieBos = serieH4[bosH4.idxBos];
  const tailleBougieBos = Math.max(0, bougieBos.high - bougieBos.low);
  const prixLimite25 = estAchat
    ? bosH4.prixCloture - 0.25 * tailleBougieBos
    : bosH4.prixCloture + 0.25 * tailleBougieBos;

  // On attend le micro-retest dans les 12h suivant la clôture de la bougie BOS H4
  const tApresBosSec = convertirTempsEnSecondes(bougieBos.time) + pasH4Sec;
  const idxDepartAttente = trouverIndexParTemps(serieFine, tApresBosSec);
  const tFinAttenteSec = tApresBosSec + 12 * 3600;

  let idxFill = -1;
  for (let k = idxDepartAttente; k < serieFine.length - 1; k++) {
    const bk = serieFine[k];
    if (convertirTempsEnSecondes(bk.time) > tFinAttenteSec) break;
    // Ordre limite touché (même si la bougie descend ensuite jusqu'au SL, il est exécuté !)
    if (estAchat ? bk.low <= prixLimite25 : bk.high >= prixLimite25) {
      idxFill = k;
      break;
    }
    if (estAchat ? bk.high >= tpD1 : bk.low <= tpD1) break;
  }
  if (idxFill < 0) return null;

  const risque = Math.abs(prixLimite25 - bosH4.stopLoss);
  const tp25R = estAchat ? prixLimite25 + 2.5 * risque : prixLimite25 - 2.5 * risque;

  return {
    serieExec: serieFine,
    idxEntree: idxFill,
    prixEntree: prixLimite25,
    stopLoss: bosH4.stopLoss,
    takeProfit: tp25R,
    modeEntreeUtilise: 'Micro-Retest 25% + TP 2.5R',
  };
}

/**
 * SECTION 2B — Recherche l'entrée optimale pour le Groupe 2 (Panique VIX sur JPY pures)
 * Modes disponibles :
 * - 'FRACTIONNE_50_OB' (Recommandé) : 50 % Marché H4 + 50 % Limite Bord OB (WR 47.5 %, R:R 2.46, PF 1.81)
 * - 'BOS_H1_APRES_H4' (Setup dans le Setup) : BOS 3b H1 dans les 12h après Mini-BOS H4 (SL -42 %, PF 1.99)
 * - 'MINI_BOS_H4' : Classique clôture Mini-BOS 3b H4 -> Grand TP D1
 * - 'D1_DIRECT' : Entrée immédiate à l'ouverture du lendemain
 */
function rechercherEntreeGroupe2(params: {
  mode: ModeEntreeGroupe2;
  serieH4: Bougie[];
  atrH4: number[];
  serieFine: Bougie[];
  atrFine: number[];
  tDebutLendemainSec: number;
  fenetreVixJours: number;
  estAchat: boolean;
  openLendemain: number;
  slD1: number;
  tpD1: number;
  pasH4Sec: number;
}): EntreeDetectee | null {
  const {
    mode,
    serieH4,
    atrH4,
    serieFine,
    atrFine,
    tDebutLendemainSec,
    fenetreVixJours,
    estAchat,
    openLendemain,
    slD1,
    tpD1,
    pasH4Sec,
  } = params;

  const tFinFenetreSec = tDebutLendemainSec + fenetreVixJours * 86400;

  if (mode === 'D1_DIRECT') {
    const idx0 = trouverIndexParTemps(serieH4, tDebutLendemainSec);
    if (idx0 >= serieH4.length - 1) return null;
    return {
      serieExec: serieH4,
      idxEntree: idx0,
      prixEntree: openLendemain,
      stopLoss: slD1,
      takeProfit: tpD1,
      modeEntreeUtilise: 'D1 Direct',
    };
  }

  // Détection du Mini-BOS H4 dans la fenêtre courte VIX (24h par défaut)
  const idxDebutH4 = trouverIndexParTemps(serieH4, tDebutLendemainSec);
  const bosH4 = detecterMiniBosSurSerie(serieH4, atrH4, idxDebutH4, tFinFenetreSec, estAchat, slD1, tpD1, 3);
  if (!bosH4) return null;

  if (mode === 'MINI_BOS_H4') {
    return {
      serieExec: serieH4,
      idxEntree: bosH4.idxBos,
      prixEntree: bosH4.prixCloture,
      stopLoss: bosH4.stopLoss,
      takeProfit: tpD1,
      modeEntreeUtilise: 'Mini-BOS H4 (24h)',
    };
  }

  // Mode « Setup dans le Setup » : attend un BOS 3b H1 dans les 12h suivant la clôture du Mini-BOS H4
  if (mode === 'BOS_H1_APRES_H4') {
    const tApresBosSec = convertirTempsEnSecondes(serieH4[bosH4.idxBos].time) + pasH4Sec;
    const idxDepartH1 = trouverIndexParTemps(serieFine, tApresBosSec);
    const bosH1 = detecterMiniBosSurSerie(
      serieFine,
      atrFine,
      idxDepartH1,
      tApresBosSec + 12 * 3600,
      estAchat,
      bosH4.stopLoss,
      tpD1,
      3
    );
    if (!bosH1) return null;
    return {
      serieExec: serieFine,
      idxEntree: bosH1.idxBos,
      prixEntree: bosH1.prixCloture,
      stopLoss: bosH1.stopLoss,
      takeProfit: tpD1,
      modeEntreeUtilise: 'BOS H1 après H4',
    };
  }

  // Mode recommandé Groupe 2 : Fractionné 50 % Marché H4 + 50 % Limite Bord OB (zéro fusée ratée !)
  const bordOB = trouverBordOrderBlock(serieH4, bosH4.idxBos, estAchat);
  const tClotureBosSec = convertirTempsEnSecondes(serieH4[bosH4.idxBos].time) + pasH4Sec - 1;
  const idxEntreeFine = Math.max(0, trouverIndexParTemps(serieFine, tClotureBosSec) - 1);

  return {
    serieExec: serieFine,
    idxEntree: idxEntreeFine,
    prixEntree: bosH4.prixCloture,
    stopLoss: bosH4.stopLoss,
    takeProfit: tpD1,
    modeEntreeUtilise: '50% Marché + 50% Bord OB',
    estFractionneOB: true,
    prixBordOB: bordOB,
    maxAttenteOBSecondes: 16 * 3600,
  };
}

// ==============================================================================
// ⚔️ SECTION 3 — GESTION PENDANT LA GUERRE (SL, TP, DURÉE MAX & FRAIS COURTIER)
// ==============================================================================

interface ResultatGestionPosition {
  idxSortie: number;
  prixSortie: number;
  statut: 'WIN' | 'LOSS' | 'EN_COURS';
  rrBrut: number;
  rrNet: number;
  resultatRNet: number;
  coutFraisEnR: number;
  tailleStopLossPips: number;
  prixTrancheOB?: number;
}

// Simule une tranche unique de position sur `serie` avec priorité conservatrice au Stop Loss
function simulerTrancheSimple(params: {
  serie: Bougie[];
  idxEntree: number;
  verifierBougieEntreeSL: boolean;
  tFinTradeSec: number;
  estAchat: boolean;
  prixEntree: number;
  stopLoss: number;
  takeProfit: number;
  pairePropre: string;
  spreadFraisPips: number;
  commissionPips: number;
}): ResultatGestionPosition | null {
  const {
    serie,
    idxEntree,
    verifierBougieEntreeSL,
    tFinTradeSec,
    estAchat,
    prixEntree,
    stopLoss,
    takeProfit,
    pairePropre,
    spreadFraisPips,
    commissionPips,
  } = params;

  const risque = estAchat ? prixEntree - stopLoss : stopLoss - prixEntree;
  const gainPotentiel = estAchat ? takeProfit - prixEntree : prixEntree - takeProfit;
  if (risque <= 1e-6 || gainPotentiel <= risque * 0.8) return null;

  const impactFrais = calculerImpactFraisCourtier({
    prixEntree,
    stopLoss,
    takeProfit,
    direction: estAchat ? 'long' : 'short',
    paire: pairePropre,
    spreadPips: spreadFraisPips,
    commissionPips,
  });
  if (impactFrais.tailleStopLossPips < 6) return null;

  let idxSortie = serie.length - 1;
  let prixSortie = serie[idxSortie].close;
  let statut: 'WIN' | 'LOSS' | 'EN_COURS' = 'EN_COURS';
  let resultatRBrut = 0;

  // Prudence pour un ordre limite : si la bougie de fill traverse aussi le SL, on compte immédiatement la perte
  if (verifierBougieEntreeSL) {
    const bFill = serie[idxEntree];
    if (estAchat ? bFill.low <= stopLoss : bFill.high >= stopLoss) {
      return {
        idxSortie: idxEntree,
        prixSortie: stopLoss,
        statut: 'LOSS',
        rrBrut: impactFrais.rrBrut,
        rrNet: impactFrais.rrNet,
        resultatRNet: Number((-1 - impactFrais.coutFraisEnR).toFixed(2)),
        coutFraisEnR: impactFrais.coutFraisEnR,
        tailleStopLossPips: impactFrais.tailleStopLossPips,
      };
    }
  }

  for (let k = idxEntree + 1; k < serie.length; k++) {
    const bk = serie[k];
    const slTouche = estAchat ? bk.low <= stopLoss : bk.high >= stopLoss;
    const tpTouche = estAchat ? bk.high >= takeProfit : bk.low <= takeProfit;

    if (slTouche) {
      statut = 'LOSS';
      idxSortie = k;
      prixSortie = stopLoss;
      resultatRBrut = -1;
      break;
    }
    if (tpTouche) {
      statut = 'WIN';
      idxSortie = k;
      prixSortie = takeProfit;
      resultatRBrut = impactFrais.rrBrut;
      break;
    }
    if (convertirTempsEnSecondes(bk.time) >= tFinTradeSec) {
      idxSortie = k;
      prixSortie = bk.close;
      resultatRBrut = (estAchat ? bk.close - prixEntree : prixEntree - bk.close) / risque;
      statut = resultatRBrut - impactFrais.coutFraisEnR > 0 ? 'WIN' : 'LOSS';
      break;
    }
  }

  const resultatRNet =
    statut === 'EN_COURS'
      ? 0
      : Number((resultatRBrut - impactFrais.coutFraisEnR).toFixed(2));

  return {
    idxSortie,
    prixSortie,
    statut,
    rrBrut: impactFrais.rrBrut,
    rrNet: impactFrais.rrNet,
    resultatRNet,
    coutFraisEnR: impactFrais.coutFraisEnR,
    tailleStopLossPips: impactFrais.tailleStopLossPips,
  };
}

/**
 * Simule la gestion complète d'une position détectée (simple OU fractionnée 50 % Marché + 50 % Bord OB).
 */
function simulerGestionPosition(params: {
  entree: EntreeDetectee;
  dureeMaxJours: number;
  estAchat: boolean;
  pairePropre: string;
  spreadFraisPips: number;
  commissionPips: number;
  estOrdreLimite: boolean;
}): ResultatGestionPosition | null {
  const { entree, dureeMaxJours, estAchat, pairePropre, spreadFraisPips, commissionPips, estOrdreLimite } = params;
  const tEntreeSec = convertirTempsEnSecondes(entree.serieExec[entree.idxEntree].time);
  const tFinTradeSec = tEntreeSec + dureeMaxJours * 86400;

  // 1️⃣ Tranche principale (100 % en mode simple, ou 50 % en mode fractionné)
  const resTrancheA = simulerTrancheSimple({
    serie: entree.serieExec,
    idxEntree: entree.idxEntree,
    verifierBougieEntreeSL: estOrdreLimite,
    tFinTradeSec,
    estAchat,
    prixEntree: entree.prixEntree,
    stopLoss: entree.stopLoss,
    takeProfit: entree.takeProfit,
    pairePropre,
    spreadFraisPips,
    commissionPips,
  });
  if (!resTrancheA) return null;

  if (!entree.estFractionneOB || entree.prixBordOB === undefined) {
    return resTrancheA;
  }

  // 2️⃣ Mode Fractionné : cherche si le marché revient toucher le Bord OB pour activer la 2e tranche (50 %)
  const tFinAttenteOBSec = tEntreeSec + (entree.maxAttenteOBSecondes ?? 16 * 3600);
  let resTrancheB: ResultatGestionPosition | null = null;

  for (let k = entree.idxEntree + 1; k <= resTrancheA.idxSortie; k++) {
    const bk = entree.serieExec[k];
    if (convertirTempsEnSecondes(bk.time) > tFinAttenteOBSec) break;
    if (estAchat ? bk.low <= entree.prixBordOB : bk.high >= entree.prixBordOB) {
      resTrancheB = simulerTrancheSimple({
        serie: entree.serieExec,
        idxEntree: k,
        verifierBougieEntreeSL: true,
        tFinTradeSec,
        estAchat,
        prixEntree: entree.prixBordOB,
        stopLoss: entree.stopLoss,
        takeProfit: entree.takeProfit,
        pairePropre,
        spreadFraisPips,
        commissionPips,
      });
      break;
    }
  }

  // 3️⃣ Fusion propre des deux tranches (0.5R sur Marché + 0.5R sur Bord OB si exécuté)
  const rNetCombine = resTrancheB
    ? Number((0.5 * resTrancheA.resultatRNet + 0.5 * resTrancheB.resultatRNet).toFixed(2))
    : Number((0.5 * resTrancheA.resultatRNet).toFixed(2));
  const rrNetCombine = resTrancheB
    ? Number((0.5 * resTrancheA.rrNet + 0.5 * resTrancheB.rrNet).toFixed(2))
    : resTrancheA.rrNet;
  const rrBrutCombine = resTrancheB
    ? Number((0.5 * resTrancheA.rrBrut + 0.5 * resTrancheB.rrBrut).toFixed(2))
    : resTrancheA.rrBrut;
  const slPipsCombine = resTrancheB
    ? Number((0.5 * resTrancheA.tailleStopLossPips + 0.5 * resTrancheB.tailleStopLossPips).toFixed(1))
    : resTrancheA.tailleStopLossPips;
  const fraisCombine = resTrancheB
    ? Number((0.5 * resTrancheA.coutFraisEnR + 0.5 * resTrancheB.coutFraisEnR).toFixed(3))
    : resTrancheA.coutFraisEnR;

  const statutFinal: 'WIN' | 'LOSS' | 'EN_COURS' =
    resTrancheA.statut === 'EN_COURS' ? 'EN_COURS' : rNetCombine > 0 ? 'WIN' : 'LOSS';

  return {
    idxSortie: resTrancheA.idxSortie,
    prixSortie: resTrancheA.prixSortie,
    statut: statutFinal,
    rrBrut: rrBrutCombine,
    rrNet: rrNetCombine,
    resultatRNet: rNetCombine,
    coutFraisEnR: fraisCombine,
    tailleStopLossPips: slPipsCombine,
    prixTrancheOB: resTrancheB ? entree.prixBordOB : undefined,
  };
}

// ==============================================================================
// 📊 SECTION 4 — ORCHESTRATION, RENDU VISUEL & STATISTIQUES
// ==============================================================================

/**
 * Exécute Bot 1 — Macro-Fractal v2.0.0 sur les bougies fournies et génère :
 * - Les trades simulés détaillés (avec frais courtier réalistes)
 * - Les primitives visuelles (boîtes TP/SL + étiquettes Biais + ligne OB) pour le Replay
 *
 * Exemple :
 * const resultat = calculerBot1MacroFractal(bougiesH4, { paireSymbole: 'GBPJPY', spreadFraisPips: 2.0 });
 */
export function calculerBot1MacroFractal(
  bougies: Bougie[],
  parametres: ParametresBot1MacroFractal = {}
): ResultatBot1MacroFractal {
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
  };

  if (!bougies || bougies.length < 30) {
    return { trades: [], statistiques: statsVides, primitives: { boites, lignes, labels } };
  }

  // 1️⃣ Lecture propre des paramètres par section
  const pairePropre = (parametres.paireSymbole || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // Section 1 : Biais Macro
  const activerUS2YFade = parametres.activerUS2YFade !== false;
  const activerVIXPanique = parametres.activerVIXPanique !== false;
  const activerEcartEurUs2Y = parametres.activerEcartEurUs2Y !== false;
  const seuilUs2y = Math.max(2, Number(parametres.seuilChocUS2YBps ?? 10)) / 100;
  const seuilVix = Math.max(5, Number(parametres.seuilChocVIXPct ?? 20)) / 100;
  const seuilEurUs = Math.max(4, Number(parametres.seuilEcartEurUsBps ?? 12)) / 100;

  // Section 2 : Raffinage d'Entrée & Réduction du SL
  const modeEntreeGroupe1: ModeEntreeGroupe1 =
    parametres.modeEntreeGroupe1 ??
    (parametres.modeEtage2 === 'D1_DIRECT' ? 'D1_DIRECT' : 'MICRO_RETEST_25_TP25R');
  const modeEntreeGroupe2: ModeEntreeGroupe2 =
    parametres.modeEntreeGroupe2 ??
    (parametres.modeEtage2 === 'D1_DIRECT' ? 'D1_DIRECT' : 'FRACTIONNE_50_OB');
  const fenetreRechercheJours = Math.max(1, Math.round(Number(parametres.fenetreRechercheJours ?? 5)));
  const fenetreRechercheVixJours = Math.max(1, Math.round(Number(parametres.fenetreRechercheVixJours ?? 1)));

  // Section 3 : Pendant la Guerre
  const rrCibleD1 = Math.max(0.5, Number(parametres.rrCibleD1 ?? 2.0));
  const dureeMaxTradeJours = Math.max(5, Math.round(Number(parametres.dureeMaxTradeJours ?? 20)));
  const dureeMaxTradeVixJours = Math.max(3, Math.round(Number(parametres.dureeMaxTradeVixJours ?? 10)));
  const spreadFraisPips = Math.max(0, Number(parametres.spreadFraisPips ?? 1.0));
  const commissionPips = Math.max(0, Number(parametres.commissionPips ?? 0.0));

  // Section 4 : Visuel
  const afficherZonesPositions = parametres.afficherZonesPositions !== false;
  const afficherSignauxMacro = parametres.afficherSignauxMacro !== false;
  const afficherBandeauStats = parametres.afficherBandeauStats !== false;

  // 2️⃣ Préparation des 3 échelles fractales : D1 (Biais) -> H4 (Structure) -> Fine/H1 (Entrée précise)
  const pasChartSec = estimerPasTempsSecondes(bougies);
  const serieFine: Bougie[] =
    parametres.bougiesH1Optionnelles && parametres.bougiesH1Optionnelles.length >= 30
      ? parametres.bougiesH1Optionnelles
      : bougies;
  const serieH4: Bougie[] = pasChartSec <= 4000 ? agregerBougies(bougies, '4h') : bougies;
  const pasH4Sec = Math.max(estimerPasTempsSecondes(serieH4), 3600);

  const bougiesD1 = construireBougiesJournalieres(serieH4);
  if (bougiesD1.length < 18) {
    return { trades: [], statistiques: statsVides, primitives: { boites, lignes, labels } };
  }

  const atrD1 = calculerATR14(bougiesD1);
  const atrH4 = calculerATR14(serieH4);
  const atrFine = serieFine === serieH4 ? atrH4 : calculerATR14(serieFine);

  // Index rapide : dateYmd -> timestamp d'ouverture de la journée sur la série H4
  const tOuvertureParJour = new Map<string, { tSec: number; open: number; low: number; high: number; time: number | string }>();
  for (const b of serieH4) {
    const ymd = extraireDateYmd(b.time);
    if (ymd && !tOuvertureParJour.has(ymd)) {
      tOuvertureParJour.set(ymd, {
        tSec: convertirTempsEnSecondes(b.time),
        open: b.open,
        low: b.low,
        high: b.high,
        time: b.time,
      });
    }
  }

  // 3️⃣ Boucle chronologique : Section 1 (Biais) -> Section 2 (Entrée) -> Section 3 (Guerre) -> Section 4 (Visuel)
  const trades: TradeDetailBot1[] = [];
  let dernierTempsSortieSec = -1;
  let derniereMacroDateUtilisee = '';

  for (let d = 15; d < bougiesD1.length - 1; d++) {
    const jourSignal = bougiesD1[d];
    const jourLendemain = bougiesD1[d + 1];
    const atrJour = atrD1[d];
    if (atrJour <= 1e-6) continue;

    // 🧭 SECTION 1 : Détermination du Biais Macro
    const biais = determinerBiaisMacroJour(pairePropre, jourSignal.dateYmd, {
      activerUS2YFade,
      activerVIXPanique,
      activerEcartEurUs2Y,
      seuilUs2y,
      seuilVix,
      seuilEurUs,
    });
    if (!biais || biais.macroDate === derniereMacroDateUtilisee) continue;

    const infoLendemain = tOuvertureParJour.get(jourLendemain.dateYmd);
    if (!infoLendemain || infoLendemain.tSec <= dernierTempsSortieSec) continue;

    const estAchat = biais.direction === 1;
    const slD1 = estAchat ? infoLendemain.open - 2.0 * atrJour : infoLendemain.open + 2.0 * atrJour;
    const rrDuMoteur = biais.moteur === 'VIX_PANIC' ? Math.min(rrCibleD1, 1.5) : rrCibleD1;
    const tpD1 = estAchat
      ? infoLendemain.open + 2.0 * atrJour * rrDuMoteur
      : infoLendemain.open - 2.0 * atrJour * rrDuMoteur;

    if (afficherSignauxMacro) {
      labels.push({
        id: `bot1-biais-${d}-${biais.moteur}`,
        prix: estAchat ? infoLendemain.low : infoLendemain.high,
        date: infoLendemain.time,
        texte: `${estAchat ? '▲' : '▼'} ${biais.description}`,
        couleur: '#FFFFFF',
        couleurFond: estAchat ? '#059669' : '#DC2626',
        position: estAchat ? 'below' : 'above',
      });
    }

    // 🎯 SECTION 2 : Raffinage de l'Entrée & Réduction du SL (selon le groupe)
    const entree =
      biais.groupe === 'GROUPE_1'
        ? rechercherEntreeGroupe1({
            mode: modeEntreeGroupe1,
            serieH4,
            atrH4,
            serieFine,
            atrFine,
            tDebutLendemainSec: infoLendemain.tSec,
            fenetreJours: fenetreRechercheJours,
            estAchat,
            openLendemain: infoLendemain.open,
            slD1,
            tpD1,
            pasH4Sec,
          })
        : rechercherEntreeGroupe2({
            mode: modeEntreeGroupe2,
            serieH4,
            atrH4,
            serieFine,
            atrFine,
            tDebutLendemainSec: infoLendemain.tSec,
            fenetreVixJours: fenetreRechercheVixJours,
            estAchat,
            openLendemain: infoLendemain.open,
            slD1,
            tpD1,
            pasH4Sec,
          });

    if (!entree) continue;

    // ⚔️ SECTION 3 : Gestion Pendant la Guerre (SL, TP, Durée max & Frais)
    const dureeMaxActive = biais.groupe === 'GROUPE_2' ? dureeMaxTradeVixJours : dureeMaxTradeJours;
    const estOrdreLimite = biais.groupe === 'GROUPE_1' && modeEntreeGroupe1 === 'MICRO_RETEST_25_TP25R';

    const gestion = simulerGestionPosition({
      entree,
      dureeMaxJours: dureeMaxActive,
      estAchat,
      pairePropre,
      spreadFraisPips,
      commissionPips,
      estOrdreLimite,
    });
    if (!gestion) continue;

    const bougieEntree = entree.serieExec[entree.idxEntree];
    const bougieSortie = entree.serieExec[gestion.idxSortie];
    const tSortieSec = convertirTempsEnSecondes(bougieSortie.time);

    trades.push({
      id: `bot1-${d}-${entree.idxEntree}`,
      groupe: biais.groupe,
      moteur: biais.moteur,
      modeEntreeUtilise: entree.modeEntreeUtilise,
      direction: estAchat ? 'long' : 'short',
      macroDate: biais.macroDate,
      indexEntree: entree.idxEntree,
      dateEntree: bougieEntree.time,
      prixEntree: entree.prixEntree,
      prixTrancheOB: gestion.prixTrancheOB,
      indexSortie: gestion.idxSortie,
      dateSortie: bougieSortie.time,
      prixSortie: gestion.prixSortie,
      stopLoss: entree.stopLoss,
      takeProfit: entree.takeProfit,
      statut: gestion.statut,
      rrBrut: gestion.rrBrut,
      rrNet: gestion.rrNet,
      resultatRNet: gestion.resultatRNet,
      coutFraisEnR: gestion.coutFraisEnR,
      tailleStopLossPips: gestion.tailleStopLossPips,
      descriptionSignal: biais.description,
    });

    derniereMacroDateUtilisee = biais.macroDate;
    dernierTempsSortieSec = tSortieSec;

    // 📊 SECTION 4 : Primitives visuelles sur le graphique Replay
    if (afficherZonesPositions) {
      const tDebut = bougieEntree.time;
      const tFin = bougieSortie.time;
      const badgeOB = gestion.prixTrancheOB !== undefined ? ' · +OB' : '';

      // Zone Take Profit (verte)
      boites.push({
        id: `bot1-tp-${d}-${entree.idxEntree}`,
        prixHaut: Math.max(entree.prixEntree, entree.takeProfit),
        prixBas: Math.min(entree.prixEntree, entree.takeProfit),
        dateDebut: tDebut,
        dateFin: tFin,
        couleurFond: gestion.statut === 'WIN' ? 'rgba(16, 185, 129, 0.20)' : 'rgba(16, 185, 129, 0.10)',
        couleurBordure: '#10B981',
        label:
          gestion.statut === 'EN_COURS'
            ? `🤖 ${entree.modeEntreeUtilise} (~${gestion.rrNet}R)`
            : `${gestion.statut === 'WIN' ? '✅' : '❌'} ${gestion.resultatRNet >= 0 ? '+' : ''}${gestion.resultatRNet}R${badgeOB}`,
      });

      // Zone Stop Loss (rouge)
      boites.push({
        id: `bot1-sl-${d}-${entree.idxEntree}`,
        prixHaut: Math.max(entree.prixEntree, entree.stopLoss),
        prixBas: Math.min(entree.prixEntree, entree.stopLoss),
        dateDebut: tDebut,
        dateFin: tFin,
        couleurFond: gestion.statut === 'LOSS' ? 'rgba(239, 68, 68, 0.22)' : 'rgba(239, 68, 68, 0.10)',
        couleurBordure: '#EF4444',
      });

      // Ligne d'entrée principale (bleu ciel)
      lignes.push({
        id: `bot1-entree-${d}-${entree.idxEntree}`,
        prix: entree.prixEntree,
        dateDebut: tDebut,
        dateFin: tFin,
        couleur: '#38BDF8',
        epaisseur: 1,
        style: 'dashed',
      });

      // Ligne de 2e tranche Bord OB (violette) quand l'entrée fractionnée est exécutée
      if (gestion.prixTrancheOB !== undefined) {
        lignes.push({
          id: `bot1-ob-${d}-${entree.idxEntree}`,
          prix: gestion.prixTrancheOB,
          dateDebut: tDebut,
          dateFin: tFin,
          couleur: '#A855F7',
          epaisseur: 1,
          style: 'dotted',
        });
      }
    }
  }

  // 4️⃣ Calcul final des statistiques nettes (Win-Rate en priorité)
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

  for (const t of resolus) {
    if (t.resultatRNet >= 0) gainsR += t.resultatRNet;
    else pertesR += Math.abs(t.resultatRNet);
    eqR += t.resultatRNet;
    if (eqR > picR) picR = eqR;
    if (picR - eqR > maxDDR) maxDDR = picR - eqR;
    sommeFraisR += t.coutFraisEnR;
  }

  const winratePourcent = resolus.length > 0 ? Number(((gagnants / resolus.length) * 100).toFixed(1)) : 0;
  const profitFactorNet = pertesR > 0 ? Number((gainsR / pertesR).toFixed(2)) : gainsR > 0 ? 99 : 0;
  const esperanceNetteR = resolus.length > 0 ? Number((eqR / resolus.length).toFixed(2)) : 0;
  const coutMoyenFraisEnR = resolus.length > 0 ? Number((sommeFraisR / resolus.length).toFixed(3)) : 0;
  const stopLossMedianPips = calculerMediane(resolus.map((t) => t.tailleStopLossPips));

  const derniereBougie = bougies[bougies.length - 1];
  if (afficherBandeauStats && derniereBougie) {
    labels.push({
      id: 'bot1-resume-stats',
      prix: derniereBougie.high,
      date: derniereBougie.time,
      texte: `🤖 Bot 1 v2 (${pairePropre}) : WR ${winratePourcent}% · ${resolus.length} tr · PF ${profitFactorNet} · Net ${eqR >= 0 ? '+' : ''}${eqR.toFixed(1)}R · SLm ${stopLossMedianPips}p`,
      couleur: '#FFFFFF',
      couleurFond: '#1E293B',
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
    },
    primitives: { boites, lignes, labels },
  };
}

/**
 * Exécute Bot 1 — Macro-Fractal v2.0.0 pour le Studio Bot et retourne un RapportPerformance standard.
 * Quand les données M1 sont chargées, agrège automatiquement en H4 ET en H1 pour une fidélité exacte.
 *
 * Exemple :
 * const rapport = executerSimulationBot1MacroFractal(bougies, { paire: 'GBPJPY', capitalInitial: 10000 });
 */
export function executerSimulationBot1MacroFractal(
  bougiesSource: Bougie[],
  options: {
    donneesM1?: Bougie[];
    paire?: string;
    timeframe?: string;
    capitalInitial?: number;
    risquePourcent?: number;
    spreadPips?: number;
    commissionPips?: number;
    parametresBot1?: ParametresBot1MacroFractal;
  } = {}
): RapportPerformance {
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const spreadPips = Math.max(0, Number(options.spreadPips ?? 1.0));
  const commissionPips = Math.max(0, Number(options.commissionPips ?? 0.0));
  const fraisTotalPips = Number((spreadPips + commissionPips).toFixed(2));

  // Agrège en H4 + H1 si on dispose de M1 pour exécuter fidèlement les modes fractals H4/H1
  const aDonneesM1 = Boolean(options.donneesM1 && options.donneesM1.length > 200);
  const bougiesH4Travail = aDonneesM1 ? agregerBougies(options.donneesM1!, '4h') : bougiesSource;
  const bougiesH1Travail = aDonneesM1 ? agregerBougies(options.donneesM1!, '1h') : undefined;

  const res = calculerBot1MacroFractal(bougiesH4Travail, {
    ...(options.parametresBot1 || {}),
    paireSymbole: options.paire || 'EURUSD',
    chartTimeframe: options.timeframe || '4h',
    bougiesH1Optionnelles: bougiesH1Travail,
    spreadFraisPips: spreadPips,
    commissionPips,
    afficherZonesPositions: false,
    afficherSignauxMacro: false,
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
  let sommeRBrut = 0;

  const tradesSimules: TradeBotSimule[] = [];
  const courbeEquity: Array<{ date: string; capital: number }> = [
    { date: String(bougiesH4Travail[0]?.time || new Date().toISOString()), capital: capitalInitial },
  ];

  for (const t of resolus) {
    const risqueMontant = (capitalActuel * risquePourcent) / 100;
    const fraisMontant = Number((risqueMontant * t.coutFraisEnR).toFixed(2));
    const pnlMontant = Number((risqueMontant * t.resultatRNet).toFixed(2));
    const estWin = t.resultatRNet > 0;

    if (estWin) {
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

    const infoTrancheOB = t.prixTrancheOB !== undefined ? ` · 2e tranche OB @ ${t.prixTrancheOB.toFixed(5)}` : '';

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
      commentaire: `${t.descriptionSignal} · ${t.modeEntreeUtilise}${infoTrancheOB} (${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R)`,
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
    botId: 'bot-1-macro-fractal',
    botNom: '🤖 Bot 1 v2.0 — Macro-Fractal (Biais ➔ Entrée LTF ➔ Guerre)',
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
