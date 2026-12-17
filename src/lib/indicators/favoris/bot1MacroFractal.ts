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
  | 'LIGNE_DEPART_3B_RETEST_LIMITE'
  | 'DIRECT_H1_6B'
  | 'MINI_BOS_H4'
  | 'D1_DIRECT';
export type ModeEntreeGroupe2 =
  | 'FRACTIONNE_50_OB'
  | 'BOS_H1_APRES_H4'
  | 'MINI_BOS_H4'
  | 'D1_DIRECT';
export type FiltreStructureBosD1 =
  | 'DESACTIVE'
  | 'EXCLURE_ALIGNE_BOS2_PLUS'
  | 'SNIPER_CONTRE_BOS2_PLUS';
export type FiltreAutorouteFvg = 'DESACTIVE' | 'MAX_1_FVG' | 'STRICT_0_FVG';
export type FiltreMaturiteLtf =
  | 'DESACTIVE'
  | 'WYCKOFF_MICRO_W_H1'
  | 'MICROW_OU_LIGNE_DEPART_3B'
  | 'LIGNE_DEPART_3B_H1'
  | 'HYBRIDE_OVERMITIGATION_50';
export type ModeMoneyManagementBot1 =
  | 'FIXE'
  | 'DRAWDOWN_SCALING'
  | 'REDUCTION_APRES_PERTES';
export type ModeCarpetBot1 =
  | 'DESACTIVE'
  | 'TRAIL_FVG_D1'
  | 'TRAIL_FVG_D1_REPLI_H4_48H'
  | 'TRAIL_SWING_H4';
export type ModePropulseurTome4 =
  | 'DESACTIVE'
  | 'SOUPAPE_G_3R_BOOST50'
  | 'PROPULSEUR_C_BOOST50';
export type MoteurMacroTag = 'US2Y_FADE' | 'VIX_PANIC' | 'EURUS_2Y';
export type GroupeBot1 = 'GROUPE_1' | 'GROUPE_2';

export interface EtatStructureBosD1 {
  tendance: 1 | -1 | 0; // +1 haussier, -1 baissier, 0 non initialisé
  rangBos: number;      // 0 = CHoCH (retournement), 1 = 1er BOS, 2 = 2e BOS, 3+ = 3e+ BOS
}

export interface ParametresBot1MacroFractal {
  paireSymbole?: string;
  chartTimeframe?: string;
  // Optionnel : bougies H1 exactes (fournies automatiquement par Studio Bot quand M1 est disponible)
  bougiesH1Optionnelles?: Bougie[];
  // Optionnel : bougies M1 brutes (fournies par le Replay quand le graphique est en H4/D1 pour reconstruire le H1 local)
  donneesM1Optionnelles?: Bougie[];

  // 🧭 SECTION 1 — Détermination du Biais (Étage 1 Macro)
  activerUS2YFade?: boolean;
  activerVIXPanique?: boolean;
  activerEcartEurUs2Y?: boolean;
  seuilChocUS2YBps?: number;          // Défaut : 10 bps (= 0.10 %)
  seuilChocVIXPct?: number;           // Défaut : 20 %
  seuilEcartEurUsBps?: number;        // Défaut : 12 bps (= 0.12 %)
  filtreStructureBosD1?: FiltreStructureBosD1; // Défaut validé : 'EXCLURE_ALIGNE_BOS2_PLUS'
  profondeurPivotD1?: number;         // Profondeur fractale D1 (défaut : 3 jours, plateau 2..5)

  // 🎯 SECTION 2 — Raffinage d'Entrée & Réduction du SL (Étage 2)
  modeEtage2?: ModeEtage2Bot1;        // Rétro-compatibilité
  modeEntreeGroupe1?: ModeEntreeGroupe1; // Défaut : 'MICRO_RETEST_25_TP25R'
  modeEntreeGroupe2?: ModeEntreeGroupe2; // Défaut : 'FRACTIONNE_50_OB'
  fenetreRechercheJours?: number;     // Fenêtre Étage 2 Groupe 1 (défaut validé : 5 jours)
  fenetreRechercheVixJours?: number;  // Fenêtre Étage 2 Groupe 2 VIX (défaut validé : 1 jour = 24h)
  filtreAutorouteFvg?: FiltreAutorouteFvg; // Filtre obstacles FVG couloir (défaut 'DESACTIVE' pour rétro-compatibilité)
  lookbackFvgH4?: number;             // Historique H4 inspecté pour les FVG obstacles (défaut : 100)
  filtreMaturiteLtf?: FiltreMaturiteLtf; // Filtre de maturité sous le 1er BOS H4 (défaut 'DESACTIVE' en appel TS direct)
  fenetreMicroWHeures?: number;       // Fenêtre H1 du Secondary Test Wyckoff (défaut : 16h, plateau 10..24h)
  toleranceMicroWAtr?: number;        // Tolérance Higher-Low / Lower-High en multiple d'ATR H1 (défaut : 1.2)
  seuilHybrideOvermitigationPct?: number; // Seuil % sur-chevauchement déclenchant l'exigence de maturité (défaut : 50)
  exclureRolloverUtc?: boolean;       // Évite les entrées 21h–23h UTC (rollover · réduit MaxDD de ~2.2 pts)

  // ⚔️ SECTION 3 — Gestion Pendant la Guerre (Objectifs, Durées & Frais)
  rrCibleD1?: number;                 // Objectif Grand TP D1 en multiple de SL D1 (défaut : 2.0)
  dureeMaxTradeJours?: number;        // Sortie temps max Groupe 1 (défaut : 20 jours)
  dureeMaxTradeVixJours?: number;     // Sortie temps max Groupe 2 VIX (défaut validé : 10 jours)
  spreadFraisPips?: number;           // Spread courtier réaliste en pips (défaut : 1.0)
  commissionPips?: number;            // Commission optionnelle en pips (défaut : 0.0)
  modeMoneyManagement?: ModeMoneyManagementBot1; // Modulation adaptative du risque (défaut : 'FIXE' en appel TS direct)
  modeCarpet?: ModeCarpetBot1;        // Gestion du reliquat post-TP1 (défaut : 'DESACTIVE' en appel TS direct)
  partCarpetPourcent?: number;        // Part conservée en runner après TP1 en % (défaut : 15, plage 0..50)
  modePropulseurTome4?: ModePropulseurTome4; // Poche Propulseur Tome 4 financée par le Carpet (défaut : 'DESACTIVE')

  // 📊 SECTION 4 — Rendu Visuel
  afficherZonesPositions?: boolean;
  afficherZoneFusee?: boolean;        // Dessine dans chaque trade la zone temporelle (+ marge) où la fusée doit apparaître
  margeZoneFuseePourcent?: number;    // Marge de tolérance en % sur la durée attendue de la fusée (défaut : 25 %)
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
  scoreOvermitigationPct?: number;    // Score (%) d'autoroute sur-chevauchée dans le couloir Entrée -> TP
  nbObstaclesFvg?: number;            // Nombre de FVG opposés non comblés dans le couloir Entrée -> TP
  maturiteLtfDetectee?: string;       // Signature de maturité validée sous le BOS H4 (ex: 'Micro-W H1')
  resultatRunnerR?: number;           // Gain net (en R) du reliquat Carpet après le TP1
  partCarpetUtiliseePct?: number;     // Part du trade (%) gérée en reliquat Carpet
  origineSortieCarpet?: 'FVG_D1' | 'SWING_H4' | 'BE' | 'HORIZON_45J';
  prixSortieCarpet?: number;          // Prix de clôture du runner Carpet
  dateSortieCarpet?: number | string; // Date de clôture du runner Carpet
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
  idxBosH4Reference?: number;         // Indice causal de la bougie 1er Mini-BOS H4 ayant généré le setup
  // Optionnel pour le mode Fractionné (50 % Marché + 50 % Bord OB)
  estFractionneOB?: boolean;
  prixBordOB?: number;
  maxAttenteOBSecondes?: number;
  // Optionnel v2.5 : coordonnées de la boîte Ligne de Départ 3 Bougies pour rendu visuel Replay
  boiteLigneDepart3B?: {
    dateDebut: number | string;
    dateFin: number | string;
    haut: number;
    bas: number;
    overlapPct: number;
  };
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
 * Calcule la structure SMC D1 strictement causale (aucun regard dans le futur) :
 * un pivot situé au jour `k` n'est confirmé qu'à la clôture du jour `k + profondeurL`.
 *
 * Permet d'identifier si le signal macro arrive :
 * - En début de tendance D1 (`rangBos = 0` CHoCH ou `1` = 1er BOS)
 * - En fin de tendance D1 essoufflée (`rangBos >= 2` = 2e+ BOS)
 *
 * Exemple :
 * const structure = calculerStructureBosD1Causale(bougiesD1, 3);
 * console.log(structure[40]); // { tendance: 1, rangBos: 2 } -> 2e BOS haussier D1
 */
export function calculerStructureBosD1Causale(
  bougiesD1: Bougie[],
  profondeurL = 3
): EtatStructureBosD1[] {
  const n = bougiesD1.length;
  const resultat: EtatStructureBosD1[] = new Array(n);
  const L = Math.max(2, Math.min(5, Math.round(profondeurL)));

  let dernierSwingHaut: { prix: number; casse: boolean } | null = null;
  let dernierSwingBas: { prix: number; casse: boolean } | null = null;
  let tendance: 1 | -1 | 0 = 0;
  let rangBos = -1;

  for (let i = 0; i < n; i++) {
    // 1️⃣ Confirmation causale du pivot situé exactement L jours plus tôt (k = i - L)
    const k = i - L;
    if (k >= L) {
      let estHaut = true;
      let estBas = true;
      const hautK = bougiesD1[k].high;
      const basK = bougiesD1[k].low;

      for (let j = k - L; j <= k + L; j++) {
        if (j === k) continue;
        if (bougiesD1[j].high > hautK) estHaut = false;
        if (bougiesD1[j].low < basK) estBas = false;
        if (!estHaut && !estBas) break;
      }

      if (estHaut) dernierSwingHaut = { prix: hautK, casse: false };
      if (estBas) dernierSwingBas = { prix: basK, casse: false };
    }

    // 2️⃣ Détection de cassure en clôture sur le dernier swing confirmé non encore cassé
    const cloture = bougiesD1[i].close;
    const casseHaut = dernierSwingHaut !== null && !dernierSwingHaut.casse && cloture > dernierSwingHaut.prix;
    const casseBas = dernierSwingBas !== null && !dernierSwingBas.casse && cloture < dernierSwingBas.prix;

    if (casseHaut && !casseBas && dernierSwingHaut) {
      dernierSwingHaut.casse = true;
      if (tendance === 1) {
        rangBos += 1; // Continuation : 1er BOS, 2e BOS, 3e+ BOS
      } else {
        tendance = 1;
        rangBos = 0;  // Retournement : CHoCH D1
      }
    } else if (casseBas && !casseHaut && dernierSwingBas) {
      dernierSwingBas.casse = true;
      if (tendance === -1) {
        rangBos += 1;
      } else {
        tendance = -1;
        rangBos = 0;
      }
    }

    resultat[i] = { tendance, rangBos };
  }

  return resultat;
}

/**
 * Formate un libellé court et lisible décrivant le contexte structurel D1 du trade
 * (ex: "Aligné BOS#1 D1" ou "Contre BOS#2 D1").
 */
function formaterContexteStructureD1(etat: EtatStructureBosD1, direction: 1 | -1): string {
  if (etat.tendance === 0 || etat.rangBos < 0) return '';
  const relation = etat.tendance === direction ? 'Aligné' : 'Contre';
  const nomCassure = etat.rangBos === 0 ? 'CHoCH' : `BOS#${etat.rangBos}`;
  return ` · ${relation} ${nomCassure} D1`;
}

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
 * Compte les FVG (imbalances) opposés non comblés dans le couloir [prixEntree -> prixTP].
 * Chaque FVG opposé non comblé agit comme un frein de liquidité entre l'entrée et le TP
 * (validé sur 26 ans : <= 1 obstacle augmente le Win-Rate et le PF sur 6/6 paires en OOS).
 *
 * Exemple :
 * const nbObs = compterObstaclesFvgCouloir(bougiesH4, 150, true, 1.0800, 1.0920, 100);
 */
export function compterObstaclesFvgCouloir(
  bougiesH4: Bougie[],
  idxFin: number,
  estAchat: boolean,
  prixEntree: number,
  prixTP: number,
  lookback = 100
): number {
  const bas = Math.min(prixEntree, prixTP);
  const haut = Math.max(prixEntree, prixTP);
  const fin = Math.min(bougiesH4.length - 1, idxFin);
  const debut = Math.max(2, fin - lookback);
  let obstacles = 0;

  // 1️⃣ Parcours causal jusqu'à idxFin pour ne jamais regarder le futur
  for (let i = debut; i <= fin; i++) {
    const b0 = bougiesH4[i - 2];
    const b2 = bougiesH4[i];

    if (estAchat && b2.high < b0.low) {
      // Pour un achat, un FVG baissier (vendeur) sur la route est un obstacle potentiel
      const fvgHaut = b0.low;
      const fvgBas = b2.high;
      if (fvgHaut > bas && fvgBas < haut) {
        let estComble = false;
        for (let k = i + 1; k <= fin; k++) {
          if (bougiesH4[k].high >= fvgHaut) {
            estComble = true;
            break;
          }
        }
        if (!estComble) obstacles++;
      }
    } else if (!estAchat && b2.low > b0.high) {
      // Pour une vente, un FVG haussier (acheteur) sur la route est un obstacle potentiel
      const fvgBas = b0.high;
      const fvgHaut = b2.low;
      if (fvgHaut > bas && fvgBas < haut) {
        let estComble = false;
        for (let k = i + 1; k <= fin; k++) {
          if (bougiesH4[k].low <= fvgBas) {
            estComble = true;
            break;
          }
        }
        if (!estComble) obstacles++;
      }
    }
  }

  return obstacles;
}

/**
 * Calcule le score d'Overmitigation (%) dans le couloir [prixEntree -> prixTP].
 * Découpe le couloir en 16 paliers et mesure la proportion de paliers déjà
 * traversés au moins 3 fois (corps = 1.0, mèche = 0.25) sur les `fenetre` bougies H4.
 * Plus ce score est élevé (>= 60 %), plus le sprint vers le TP est rapide.
 *
 * Exemple :
 * const score = calculerScoreOvermitigationCouloir(bougiesH4, 150, 1.0800, 1.0920, 30);
 */
export function calculerScoreOvermitigationCouloir(
  bougiesH4: Bougie[],
  idxFin: number,
  prixEntree: number,
  prixTP: number,
  fenetre = 30
): number {
  const bas = Math.min(prixEntree, prixTP);
  const haut = Math.max(prixEntree, prixTP);
  const amplitude = haut - bas;
  if (amplitude <= 1e-6 || bougiesH4.length === 0) return 0;

  const fin = Math.min(bougiesH4.length - 1, Math.max(0, idxFin));
  const debut = Math.max(0, fin - fenetre);
  const NB_PALIERS = 16;
  const pas = amplitude / NB_PALIERS;
  let paliersSurChevauches = 0;

  // 1️⃣ Évalue le trafic réel sur chacun des 16 paliers du couloir
  for (let p = 0; p < NB_PALIERS; p++) {
    const niveau = bas + (p + 0.5) * pas;
    let poids = 0;
    for (let k = debut; k <= fin; k++) {
      const b = bougiesH4[k];
      if (niveau < b.low || niveau > b.high) continue;
      const corpsBas = Math.min(b.open, b.close);
      const corpsHaut = Math.max(b.open, b.close);
      poids += niveau >= corpsBas && niveau <= corpsHaut ? 1.0 : 0.25;
      if (poids >= 3.0) break;
    }
    if (poids >= 3.0) paliersSurChevauches++;
  }

  return Math.round((paliersSurChevauches / NB_PALIERS) * 100);
}

/**
 * Vérifie de manière 100 % causale si un Secondary Test Wyckoff (« Micro-W H1 » en achat,
 * « Micro-M H1 » en vente) s'est formé juste avant la clôture `idxClotureH1` :
 * 1. Premier extrême (Creux 1 ou Sommet 1) dans `[idxClotureH1 - fenetre .. idxClotureH1 - 6]`.
 * 2. Second extrême (Creux 2 > Creux 1 en achat, Sommet 2 < Sommet 1 en vente) à portée d'ATR H1.
 * 3. Clôture de confirmation qui casse l'extrême de la bougie du 2e test.
 *
 * Validé sur 26 ans (`CAL 2000–2018` + `OOS 2019–2025`) : filtre les faux départs en V sous le 1er BOS H4
 * et monte le Win-Rate à 38.4 % (PF 1.50) avec Autoroute <= 1 FVG.
 *
 * Exemple :
 * const estMature = verifierMaturiteWyckoffMicroWH1(bougiesH1, atrH1, 120, true, 16, 1.2);
 */
export function verifierMaturiteWyckoffMicroWH1(
  bougiesH1: Bougie[],
  atrH1: number[],
  idxClotureH1: number,
  estAchat: boolean,
  fenetreHeures = 16,
  toleranceAtr = 1.2
): boolean {
  // 1️⃣ Vérifications de bornes pour garantir l'absence de lecture hors tableau
  if (!bougiesH1 || idxClotureH1 < 8 || idxClotureH1 >= bougiesH1.length) {
    return false;
  }

  const fen = Math.max(8, Math.min(idxClotureH1, Math.round(fenetreHeures)));
  const debutRecherche = idxClotureH1 - fen;
  const finPremierExtreme = idxClotureH1 - 6;
  if (finPremierExtreme < debutRecherche) return false;

  // 2️⃣ Recherche du 1er extrême (SSL en achat, BSL en vente)
  let extr1 = estAchat ? Infinity : -Infinity;
  let idx1 = -1;
  for (let j = debutRecherche; j <= finPremierExtreme; j++) {
    const val = estAchat ? bougiesH1[j].low : bougiesH1[j].high;
    if (estAchat ? val < extr1 : val > extr1) {
      extr1 = val;
      idx1 = j;
    }
  }
  if (idx1 < 0) return false;

  // 3️⃣ Recherche du 2e extrême (Secondary Test) au moins 2h après le 1er
  let extr2 = estAchat ? Infinity : -Infinity;
  let idx2 = -1;
  for (let j = idx1 + 2; j <= idxClotureH1 - 1; j++) {
    const val = estAchat ? bougiesH1[j].low : bougiesH1[j].high;
    if (estAchat ? val < extr2 : val > extr2) {
      extr2 = val;
      idx2 = j;
    }
  }
  if (idx2 <= idx1) return false;

  // 4️⃣ Vérification Higher-Low (achat) ou Lower-High (vente) dans la tolérance ATR
  const atrRef = Math.max(1e-6, atrH1[idxClotureH1] || 0);
  const estSecondTestValide = estAchat
    ? extr2 > extr1 && extr2 <= extr1 + toleranceAtr * atrRef
    : extr2 < extr1 && extr2 >= extr1 - toleranceAtr * atrRef;
  if (!estSecondTestValide) return false;

  // 5️⃣ Validation finale : cassure en clôture de la borne de la bougie du 2e test
  const bougieCloture = bougiesH1[idxClotureH1];
  return estAchat
    ? bougieCloture.close > bougiesH1[idx2].high
    : bougieCloture.close < bougiesH1[idx2].low;
}

/**
 * Vérifie de manière 100 % causale si une « Ligne de Départ » (3 bougies de taille quasi
 * identique stagnant horizontalement au même prix avec Overlap >= 35 %) s'est formée juste
 * avant l'impulsion `idxCloture` et a été cassée dans le sens du biais Macro (`estAchat`).
 *
 * Validé sur 26 ans en v2.5 (`CAL 2000–2018` PF 1.42 / `OOS 2019–2025` PF 1.41, +151.7R, WR 37.4 %).
 *
 * Exemple :
 * const ld = verifierMaturiteLigneDepart3Bougies(bougiesH1, atrH1, idxClotH1, true);
 */
export function verifierMaturiteLigneDepart3Bougies(
  serie: Bougie[],
  atrSerie: number[],
  idxCloture: number,
  estAchat: boolean,
  seuilOverlapPct = 35
): {
  dateDebut: number | string;
  dateFin: number | string;
  haut: number;
  bas: number;
  overlapPct: number;
} | null {
  if (!serie || idxCloture < 6 || idxCloture >= serie.length) return null;

  for (let decalage = 1; decalage <= 3; decalage++) {
    const idxFinBoite = idxCloture - decalage;
    if (idxFinBoite < 3) continue;
    const atrRef = Math.max(1e-8, atrSerie[idxFinBoite] || 0);
    const b1 = serie[idxFinBoite - 2];
    const b2 = serie[idxFinBoite - 1];
    const b3 = serie[idxFinBoite];

    const r1 = Math.max(1e-9, b1.high - b1.low);
    const r2 = Math.max(1e-9, b2.high - b2.low);
    const r3 = Math.max(1e-9, b3.high - b3.low);
    const minR = Math.min(r1, r2, r3);
    const maxR = Math.max(r1, r2, r3);
    const moyR = (r1 + r2 + r3) / 3;
    const haut = Math.max(b1.high, b2.high, b3.high);
    const bas = Math.min(b1.low, b2.low, b3.low);

    const ratioTaille = maxR / minR;
    const stagnation = (haut - bas) / moyR;
    const moyAtr = moyR / atrRef;
    const overlapPct = Number(
      ((Math.max(0, Math.min(b1.high, b2.high, b3.high) - Math.max(b1.low, b2.low, b3.low)) / moyR) * 100).toFixed(1)
    );

    if (
      ratioTaille <= 2.0 &&
      stagnation <= 1.70 &&
      moyAtr >= 0.25 &&
      moyAtr <= 1.35 &&
      overlapPct >= seuilOverlapPct
    ) {
      const casseBoite = estAchat ? serie[idxCloture].close > haut : serie[idxCloture].close < bas;
      if (casseBoite) {
        return {
          dateDebut: b1.time,
          dateFin: b3.time,
          haut,
          bas,
          overlapPct,
        };
      }
    }
  }
  return null;
}

/**
 * Fallback H4 quand ni M1 ni H1 ne sont fournis au moteur : adapte causalement
 * la recherche de Secondary Test (Micro-W / Micro-M) directement sur les bougies H4.
 */
function verifierMaturiteSecondaryTestFallbackH4(
  serieH4: Bougie[],
  atrH4: number[],
  idxBosH4: number,
  estAchat: boolean,
  fenetreHeures: number,
  toleranceAtr: number
): boolean {
  const fenH4 = Math.max(5, Math.min(idxBosH4, Math.round(fenetreHeures / 2)));
  const debut = idxBosH4 - fenH4;
  const finPremier = idxBosH4 - 2;
  if (idxBosH4 < 5 || finPremier < debut) return false;

  let extr1 = estAchat ? Infinity : -Infinity;
  let idx1 = -1;
  for (let j = debut; j <= finPremier; j++) {
    const val = estAchat ? serieH4[j].low : serieH4[j].high;
    if (estAchat ? val < extr1 : val > extr1) {
      extr1 = val;
      idx1 = j;
    }
  }
  if (idx1 < 0) return false;

  let extr2 = estAchat ? Infinity : -Infinity;
  let idx2 = -1;
  for (let j = idx1 + 1; j <= idxBosH4 - 1; j++) {
    const val = estAchat ? serieH4[j].low : serieH4[j].high;
    if (estAchat ? val < extr2 : val > extr2) {
      extr2 = val;
      idx2 = j;
    }
  }
  if (idx2 <= idx1) return false;

  const atrRef = Math.max(1e-6, atrH4[idxBosH4] || 0);
  const testValide = estAchat
    ? extr2 > extr1 && extr2 <= extr1 + toleranceAtr * atrRef
    : extr2 < extr1 && extr2 >= extr1 - toleranceAtr * atrRef;
  if (!testValide) return false;

  return estAchat
    ? serieH4[idxBosH4].close > serieH4[idx2].high
    : serieH4[idxBosH4].close < serieH4[idx2].low;
}

/**
 * Détecte une absorption Wyckoff en H1 (au moins 3 bougies adverses dont l'amplitude
 * rétrécit, suivies d'une bougie englobante dans le sens du trade).
 * Utilisée par le mode Hybride Overmitigation >= 50 %.
 */
function verifierAbsorptionWyckoffH1(
  bougiesH1: Bougie[],
  idxClotureH1: number,
  estAchat: boolean
): boolean {
  if (idxClotureH1 < 7 || idxClotureH1 >= bougiesH1.length) return false;

  let nbAdverses = 0;
  let rangeDebut = 0;
  let rangeFin = 0;

  for (let j = idxClotureH1 - 6; j <= idxClotureH1 - 1; j++) {
    const b = bougiesH1[j];
    const estAdverse = estAchat ? b.close < b.open : b.close > b.open;
    if (estAdverse) {
      nbAdverses++;
      const range = b.high - b.low;
      if (nbAdverses === 1) rangeDebut = range;
      rangeFin = range;
    }
  }

  const derniere = bougiesH1[idxClotureH1];
  const precedente = bougiesH1[idxClotureH1 - 1];
  const estEnglobante = estAchat
    ? derniere.close > derniere.open && derniere.close > precedente.high
    : derniere.close < derniere.open && derniere.close < precedente.low;

  return nbAdverses >= 3 && rangeFin < rangeDebut && estEnglobante;
}

/**
 * Vérifie si la bougie du BOS H4 rebondit sur une bougie opposée alliée (Tremplin OB H4)
 * survenue dans les `lookback` dernières bougies H4.
 */
function verifierTremplinObAllieH4(
  serieH4: Bougie[],
  idxBosH4: number,
  estAchat: boolean,
  lookback = 12
): boolean {
  if (idxBosH4 < 2 || idxBosH4 >= serieH4.length) return false;
  const bougieBos = serieH4[idxBosH4];
  const debut = Math.max(0, idxBosH4 - lookback);

  for (let j = debut; j < idxBosH4 - 1; j++) {
    const b = serieH4[j];
    if (estAchat && b.close < b.open && bougieBos.low <= b.high && bougieBos.low >= b.low * 0.999) {
      return true;
    }
    if (!estAchat && b.close > b.open && bougieBos.high >= b.low && bougieBos.high <= b.high * 1.001) {
      return true;
    }
  }
  return false;
}

/**
 * Extrait causalement une tranche M1 locale (`nbHeures` avant `tFinCausalSec`, sans inclure
 * les bougies >= `tFinCausalSec`) et l'agrège en H1 pour évaluer Micro-W H1 sans surcoût mémoire.
 */
function extraireSerieH1LocaleDepuisM1(
  donneesM1: Bougie[],
  tFinCausalSec: number,
  nbHeures = 48
): Bougie[] {
  const tDebutSec = tFinCausalSec - nbHeures * 3600;
  const idxDebut = trouverIndexParTemps(donneesM1, tDebutSec);
  const idxFinExclu = trouverIndexParTemps(donneesM1, tFinCausalSec);
  if (idxFinExclu - idxDebut < 60) return [];
  return agregerBougies(donneesM1.slice(idxDebut, idxFinExclu), '1h');
}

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

  // 2.5️⃣ Mode v2.5 Cadence : Ligne de Départ 3 Bougies H4 (Overlap >= 30%) + Cassure H1 & Retest Limite Bord 3B
  if (mode === 'LIGNE_DEPART_3B_RETEST_LIMITE') {
    const idxDepH4 = Math.max(3, trouverIndexParTemps(serieH4, tDebutLendemainSec));
    for (let k = idxDepH4; k < serieH4.length - 2; k++) {
      if (convertirTempsEnSecondes(serieH4[k].time) > tFinFenetreSec) break;
      if (estAchat ? serieH4[k].high >= tpD1 || serieH4[k].low <= slD1 : serieH4[k].low <= tpD1 || serieH4[k].high >= slD1) {
        break;
      }
      const atrRef = Math.max(1e-8, atrH4[k] || 0);
      const b1 = serieH4[k - 2];
      const b2 = serieH4[k - 1];
      const b3 = serieH4[k];
      const r1 = Math.max(1e-9, b1.high - b1.low);
      const r2 = Math.max(1e-9, b2.high - b2.low);
      const r3 = Math.max(1e-9, b3.high - b3.low);
      const moyR = (r1 + r2 + r3) / 3;
      const haut = Math.max(b1.high, b2.high, b3.high);
      const bas = Math.min(b1.low, b2.low, b3.low);
      const ratioTaille = Math.max(r1, r2, r3) / Math.min(r1, r2, r3);
      const stagnation = (haut - bas) / moyR;
      const overlapPct = Number(
        ((Math.max(0, Math.min(b1.high, b2.high, b3.high) - Math.max(b1.low, b2.low, b3.low)) / moyR) * 100).toFixed(1)
      );

      if (
        ratioTaille > 2.05 ||
        stagnation > 1.72 ||
        moyR / atrRef < 0.25 ||
        moyR / atrRef > 1.35 ||
        overlapPct < 30
      ) {
        continue;
      }

      const tApresBoiteSec = convertirTempsEnSecondes(b3.time) + pasH4Sec;
      const idxFineDep = trouverIndexParTemps(serieFine, tApresBoiteSec);
      const tMaxCassureSec = tApresBoiteSec + 8 * 3600;

      for (let h = idxFineDep; h < serieFine.length - 2; h++) {
        const bh = serieFine[h];
        if (convertirTempsEnSecondes(bh.time) > tMaxCassureSec) break;
        const casse = estAchat
          ? bh.close > haut && bh.close <= haut + 0.65 * atrRef && bh.close > bh.open
          : bh.close < bas && bh.close >= bas - 0.65 * atrRef && bh.close < bh.open;
        if (!casse) continue;

        const sl = estAchat ? bas - 0.15 * atrRef : haut + 0.15 * atrRef;
        const prixLim = estAchat ? haut : bas;
        const risque = Math.abs(prixLim - sl);
        const tp = estAchat ? prixLim + 2.5 * risque : prixLim - 2.5 * risque;
        const tFinRetestSec = convertirTempsEnSecondes(bh.time) + 6 * 3600;

        for (let r = h + 1; r < serieFine.length - 1; r++) {
          if (convertirTempsEnSecondes(serieFine[r].time) > tFinRetestSec) break;
          if (estAchat ? serieFine[r].low <= prixLim : serieFine[r].high >= prixLim) {
            return {
              serieExec: serieFine,
              idxEntree: r,
              prixEntree: prixLim,
              stopLoss: sl,
              takeProfit: tp,
              modeEntreeUtilise: 'Ligne Départ 3B + Retest Limite',
              idxBosH4Reference: k,
              boiteLigneDepart3B: {
                dateDebut: b1.time,
                dateFin: b3.time,
                haut,
                bas,
                overlapPct,
              },
            };
          }
        }
        break;
      }
    }
    return null;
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
      idxBosH4Reference: bosH4.idxBos,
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
    idxBosH4Reference: bosH4.idxBos,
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
      idxBosH4Reference: bosH4.idxBos,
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
      idxBosH4Reference: bosH4.idxBos,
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
    idxBosH4Reference: bosH4.idxBos,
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
  tp1Atteint: boolean;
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
  let tp1Atteint = false;
  let resultatRBrut = 0;

  // Prudence pour un ordre limite : si la bougie de fill traverse aussi le SL, on compte immédiatement la perte
  if (verifierBougieEntreeSL) {
    const bFill = serie[idxEntree];
    if (estAchat ? bFill.low <= stopLoss : bFill.high >= stopLoss) {
      return {
        idxSortie: idxEntree,
        prixSortie: stopLoss,
        statut: 'LOSS',
        tp1Atteint: false,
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
      tp1Atteint = true;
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
    tp1Atteint,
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
    tp1Atteint: resTrancheA.tp1Atteint,
    rrBrut: rrBrutCombine,
    rrNet: rrNetCombine,
    resultatRNet: rNetCombine,
    coutFraisEnR: fraisCombine,
    tailleStopLossPips: slPipsCombine,
    prixTrancheOB: resTrancheB ? entree.prixBordOB : undefined,
  };
}

// ==============================================================================
// 🧶 CARPET TRAILING HTF (FVG D1 & SWING H4 CAUSAL SUR CLÔTURES)
// ==============================================================================

interface ZoneFvgActive {
  bordArriere: number;
  bordAvant: number;
  atrLoc: number;
}

// Retourne l'indice de la dernière bougie déjà clôturée à l'horodatage tSec (zéro look-ahead)
function dernierIdxClotureAvant(tClosesSec: number[], tSec: number): number {
  let gauche = 0;
  let droite = tClosesSec.length - 1;
  let ans = -1;
  while (gauche <= droite) {
    const milieu = (gauche + droite) >> 1;
    if (tClosesSec[milieu] <= tSec) {
      ans = milieu;
      gauche = milieu + 1;
    } else {
      droite = milieu - 1;
    }
  }
  return ans;
}

// Détecte les FVG dans le sens du trade encore non comblées à l'instant causal `idxMax`
function trouverFvgActifsDansSens(
  bougies: Bougie[],
  atr: number[],
  idxMax: number,
  estAchat: boolean,
  lookback = 40,
  minTailleAtr = 0.08
): ZoneFvgActive[] {
  const zones: ZoneFvgActive[] = [];
  const debut = Math.max(2, idxMax - lookback);
  for (let i = debut; i <= idxMax; i++) {
    const b0 = bougies[i - 2];
    const b2 = bougies[i];
    const a = atr[i] || atr[idxMax] || 1e-4;
    if (estAchat && b2.low - b0.high >= minTailleAtr * a) {
      let minApres = b2.low;
      for (let k = i + 1; k <= idxMax; k++) {
        if (bougies[k].low < minApres) minApres = bougies[k].low;
      }
      if (minApres > b0.high) {
        zones.push({ bordArriere: b0.high, bordAvant: minApres, atrLoc: a });
      }
    } else if (!estAchat && b0.low - b2.high >= minTailleAtr * a) {
      let maxApres = b2.high;
      for (let k = i + 1; k <= idxMax; k++) {
        if (bougies[k].high > maxApres) maxApres = bougies[k].high;
      }
      if (maxApres < b0.low) {
        zones.push({ bordArriere: b0.low, bordAvant: maxApres, atrLoc: a });
      }
    }
  }
  return zones;
}

// Trouve le dernier Swing Low (achat) ou Swing High (vente) confirmé avec `prof` bougies de chaque côté
function trouverDernierSwingConfirme(
  bougies: Bougie[],
  idxMax: number,
  estAchat: boolean,
  prof = 2,
  lookback = 45
): number | null {
  const debut = Math.max(prof, idxMax - lookback);
  for (let p = idxMax - prof; p >= debut; p--) {
    let ok = true;
    for (let j = 1; j <= prof; j++) {
      if (estAchat) {
        if (bougies[p].low > bougies[p - j].low || bougies[p].low >= bougies[p + j].low) {
          ok = false;
          break;
        }
      } else {
        if (bougies[p].high < bougies[p - j].high || bougies[p].high <= bougies[p + j].high) {
          ok = false;
          break;
        }
      }
    }
    if (ok) return estAchat ? bougies[p].low : bougies[p].high;
  }
  return null;
}

// Recule un candidat Swing H4 s'il risque de couper une FVG D1 active non encore comblée
function protegerCandidatContreFvgD1(
  candH4: number,
  fvgsD1: ZoneFvgActive[],
  slCourant: number,
  maxPrixAtteint: number,
  estAchat: boolean
): number {
  let slProtege = candH4;
  for (const z of fvgsD1) {
    const menacee = estAchat
      ? z.bordAvant >= candH4 && z.bordArriere >= slCourant && z.bordArriere < maxPrixAtteint
      : z.bordAvant <= candH4 && z.bordArriere <= slCourant && z.bordArriere > maxPrixAtteint;
    if (menacee) {
      const recul = estAchat ? z.bordArriere - 0.15 * z.atrLoc : z.bordArriere + 0.15 * z.atrLoc;
      slProtege = estAchat ? Math.min(slProtege, recul) : Math.max(slProtege, recul);
    }
  }
  return slProtege;
}

/**
 * Simule la gestion du reliquat Carpet (100 % causal sur clôtures D1 et H4) après atteinte du TP1.
 * Exemple : simulerRunnerCarpetBot1({ modeCarpet: 'TRAIL_FVG_D1_REPLI_H4_48H', ... })
 */
function simulerRunnerCarpetBot1(params: {
  modeCarpet: ModeCarpetBot1;
  serieExec: Bougie[];
  pasExecSec: number;
  idxTP1: number;
  estAchat: boolean;
  prixEntree: number;
  stopLossInitial: number;
  prixTP1: number;
  coutFraisEnR: number;
  bougiesD1: Bougie[];
  atrD1: number[];
  tClosesD1Sec: number[];
  serieH4: Bougie[];
  atrH4: number[];
  tClosesH4Sec: number[];
}): {
  resultatRunnerNetR: number;
  origineSortie: 'FVG_D1' | 'SWING_H4' | 'BE' | 'HORIZON_45J';
  prixSortie: number;
  dateSortie: number | string;
} | null {
  const {
    modeCarpet,
    serieExec,
    pasExecSec,
    idxTP1,
    estAchat,
    prixEntree,
    stopLossInitial,
    prixTP1,
    coutFraisEnR,
    bougiesD1,
    atrD1,
    tClosesD1Sec,
    serieH4,
    atrH4,
    tClosesH4Sec,
  } = params;

  const risque = estAchat ? prixEntree - stopLossInitial : stopLossInitial - prixEntree;
  if (risque <= 1e-6 || idxTP1 >= serieExec.length - 1) return null;

  const tTP1Sec = convertirTempsEnSecondes(serieExec[idxTP1].time) + pasExecSec;
  const tHorizonMaxSec = tTP1Sec + 45 * 86400; // Horizon max validé : 45 jours

  // 1️⃣ Sécurisation immédiate du reliquat au Break-Even (0 R)
  const etatRunner: { slRunner: number; sourceSl: 'BE' | 'FVG_D1' | 'SWING_H4' } = {
    slRunner: prixEntree,
    sourceSl: 'BE',
  };
  let dernierD1Traite = dernierIdxClotureAvant(tClosesD1Sec, tTP1Sec);
  let dernierH4Traite = dernierIdxClotureAvant(tClosesH4Sec, tTP1Sec);
  let maxPrixAtteint = prixTP1;

  // Mise à jour monotone : ne recule jamais le Stop Loss déjà acquis
  const appliquerCand = (cand: number | null, origine: 'FVG_D1' | 'SWING_H4') => {
    if (cand === null || !Number.isFinite(cand)) return;
    if (estAchat ? cand > etatRunner.slRunner : cand < etatRunner.slRunner) {
      etatRunner.slRunner = cand;
      etatRunner.sourceSl = origine;
    }
  };

  for (let f = idxTP1 + 1; f < serieExec.length; f++) {
    const bf = serieExec[f];
    const tBarClose = convertirTempsEnSecondes(bf.time) + pasExecSec;

    // 2️⃣ Test du Stop Loss du runner avant lecture des nouvelles clôtures HTF
    if (estAchat ? bf.low <= etatRunner.slRunner : bf.high >= etatRunner.slRunner) {
      const rBrut = estAchat
        ? (etatRunner.slRunner - prixEntree) / risque
        : (prixEntree - etatRunner.slRunner) / risque;
      const origine: 'FVG_D1' | 'SWING_H4' | 'BE' =
        rBrut <= 0.05 && etatRunner.sourceSl === 'BE' ? 'BE' : etatRunner.sourceSl;
      return {
        resultatRunnerNetR: Number((rBrut - coutFraisEnR).toFixed(2)),
        origineSortie: origine,
        prixSortie: etatRunner.slRunner,
        dateSortie: bf.time,
      };
    }

    if (estAchat && bf.high > maxPrixAtteint) maxPrixAtteint = bf.high;
    if (!estAchat && bf.low < maxPrixAtteint) maxPrixAtteint = bf.low;

    // 3️⃣ Sortie temps max (45 jours) ou dernière bougie disponible
    if (tBarClose >= tHorizonMaxSec || f === serieExec.length - 1) {
      const rBrut = estAchat ? (bf.close - prixEntree) / risque : (prixEntree - bf.close) / risque;
      return {
        resultatRunnerNetR: Number((rBrut - coutFraisEnR).toFixed(2)),
        origineSortie: 'HORIZON_45J',
        prixSortie: bf.close,
        dateSortie: bf.time,
      };
    }

    // 4️⃣ Mise à jour causale sur clôture D1 / H4 selon le mode Carpet choisi
    const iD1 = dernierIdxClotureAvant(tClosesD1Sec, tBarClose);
    const iH4 = dernierIdxClotureAvant(tClosesH4Sec, tBarClose);
    const nouvelleD1 = iD1 > dernierD1Traite;
    const nouvelleH4 = iH4 > dernierH4Traite;
    if (nouvelleD1) dernierD1Traite = iD1;
    if (nouvelleH4) dernierH4Traite = iH4;

    if (nouvelleD1 && iD1 >= 6 && modeCarpet !== 'TRAIL_SWING_H4') {
      const fvgsD1 = trouverFvgActifsDansSens(bougiesD1, atrD1, iD1, estAchat, 40, 0.08);
      if (fvgsD1.length > 0) {
        const derniere = fvgsD1[fvgsD1.length - 1];
        const candD1 = estAchat
          ? derniere.bordArriere - 0.15 * derniere.atrLoc
          : derniere.bordArriere + 0.15 * derniere.atrLoc;
        appliquerCand(candD1, 'FVG_D1');
      }
    }

    if (nouvelleH4 && iH4 >= 6 && modeCarpet !== 'TRAIL_FVG_D1') {
      const swH4 = trouverDernierSwingConfirme(serieH4, iH4, estAchat, 2, 45);
      if (swH4 !== null) {
        const candH4Brut = estAchat ? swH4 - 0.15 * atrH4[iH4] : swH4 + 0.15 * atrH4[iH4];
        if (modeCarpet === 'TRAIL_SWING_H4') {
          appliquerCand(candH4Brut, 'SWING_H4');
        } else if (modeCarpet === 'TRAIL_FVG_D1_REPLI_H4_48H') {
          const apres48h = tBarClose - tTP1Sec > 48 * 3600;
          if (apres48h && etatRunner.sourceSl !== 'FVG_D1' && iD1 >= 6) {
            const fvgsD1 = trouverFvgActifsDansSens(bougiesD1, atrD1, iD1, estAchat, 40, 0.08);
            const candH4Protege = protegerCandidatContreFvgD1(
              candH4Brut,
              fvgsD1,
              etatRunner.slRunner,
              maxPrixAtteint,
              estAchat
            );
            appliquerCand(candH4Protege, 'SWING_H4');
          }
        }
      }
    }
  }

  return null;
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

  // Section 1 : Biais Macro + Filtre Structure BOS D1
  const activerUS2YFade = parametres.activerUS2YFade !== false;
  const activerVIXPanique = parametres.activerVIXPanique !== false;
  const activerEcartEurUs2Y = parametres.activerEcartEurUs2Y !== false;
  const seuilUs2y = Math.max(2, Number(parametres.seuilChocUS2YBps ?? 10)) / 100;
  const seuilVix = Math.max(5, Number(parametres.seuilChocVIXPct ?? 20)) / 100;
  const seuilEurUs = Math.max(4, Number(parametres.seuilEcartEurUsBps ?? 12)) / 100;
  const filtreStructureBosD1: FiltreStructureBosD1 =
    parametres.filtreStructureBosD1 ?? 'EXCLURE_ALIGNE_BOS2_PLUS';
  const profondeurPivotD1 = Math.max(2, Math.min(5, Math.round(Number(parametres.profondeurPivotD1 ?? 3))));

  // Section 2 : Raffinage d'Entrée & Réduction du SL
  const modeEntreeGroupe1: ModeEntreeGroupe1 =
    parametres.modeEntreeGroupe1 ??
    (parametres.modeEtage2 === 'D1_DIRECT' ? 'D1_DIRECT' : 'MICRO_RETEST_25_TP25R');
  const modeEntreeGroupe2: ModeEntreeGroupe2 =
    parametres.modeEntreeGroupe2 ??
    (parametres.modeEtage2 === 'D1_DIRECT' ? 'D1_DIRECT' : 'FRACTIONNE_50_OB');
  const fenetreRechercheJours = Math.max(1, Math.round(Number(parametres.fenetreRechercheJours ?? 5)));
  const fenetreRechercheVixJours = Math.max(1, Math.round(Number(parametres.fenetreRechercheVixJours ?? 1)));
  const filtreAutorouteFvg: FiltreAutorouteFvg = parametres.filtreAutorouteFvg ?? 'DESACTIVE';
  const lookbackFvgH4 = Math.max(20, Math.min(250, Math.round(Number(parametres.lookbackFvgH4 ?? 100))));
  const filtreMaturiteLtf: FiltreMaturiteLtf = parametres.filtreMaturiteLtf ?? 'DESACTIVE';
  const fenetreMicroWHeures = Math.max(10, Math.min(24, Math.round(Number(parametres.fenetreMicroWHeures ?? 16))));
  const toleranceMicroWAtr = Math.max(0.5, Math.min(5.0, Number(parametres.toleranceMicroWAtr ?? 1.2)));
  const seuilHybrideOvermitigationPct = Math.max(
    30,
    Math.min(80, Math.round(Number(parametres.seuilHybrideOvermitigationPct ?? 50)))
  );
  const exclureRolloverUtc = Boolean(parametres.exclureRolloverUtc ?? false);

  // Section 3 : Pendant la Guerre
  const rrCibleD1 = Math.max(0.5, Number(parametres.rrCibleD1 ?? 2.0));
  const dureeMaxTradeJours = Math.max(5, Math.round(Number(parametres.dureeMaxTradeJours ?? 20)));
  const dureeMaxTradeVixJours = Math.max(3, Math.round(Number(parametres.dureeMaxTradeVixJours ?? 10)));
  const spreadFraisPips = Math.max(0, Number(parametres.spreadFraisPips ?? 1.0));
  const commissionPips = Math.max(0, Number(parametres.commissionPips ?? 0.0));
  const modeCarpet: ModeCarpetBot1 = parametres.modeCarpet ?? 'DESACTIVE';
  const partCarpetPourcent = Math.max(0, Math.min(50, Number(parametres.partCarpetPourcent ?? 15)));

  // Section 4 : Visuel
  const afficherZonesPositions = parametres.afficherZonesPositions !== false;
  const afficherZoneFusee = parametres.afficherZoneFusee !== false;
  const margeZoneFuseePourcent = Math.max(0, Math.min(100, Number(parametres.margeZoneFuseePourcent ?? 25)));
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
  const structureBosD1 = calculerStructureBosD1Causale(bougiesD1, profondeurPivotD1);
  const atrH4 = calculerATR14(serieH4);
  const atrFine = serieFine === serieH4 ? atrH4 : calculerATR14(serieFine);
  // Horodatages exacts de clôture D1 / H4 pour le trailing Carpet 100 % causal
  const tClosesD1Sec = bougiesD1.map((b) => Math.floor(Date.parse(`${b.dateYmd}T00:00:00Z`) / 1000) + 86400);
  const tClosesH4Sec = serieH4.map((b) => convertirTempsEnSecondes(b.time) + pasH4Sec);

  // Série H1 disponible d'emblée pour évaluer la maturité LTF sans reconstruction inutile
  const tMaxVisibleSec = convertirTempsEnSecondes(bougies[bougies.length - 1].time) + pasChartSec;
  let serieH1Globale: Bougie[] | null = null;
  if (parametres.bougiesH1Optionnelles && parametres.bougiesH1Optionnelles.length >= 30) {
    serieH1Globale = parametres.bougiesH1Optionnelles;
  } else if (pasChartSec >= 3000 && pasChartSec <= 4000) {
    serieH1Globale = bougies;
  } else if (pasChartSec < 3000) {
    serieH1Globale = agregerBougies(bougies, '1h');
  }
  const atrH1Globale = serieH1Globale
    ? serieH1Globale === serieFine
      ? atrFine
      : calculerATR14(serieH1Globale)
    : null;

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

    // 🧭 SECTION 1 : Détermination du Biais Macro + Filtre Structure BOS D1
    const biais = determinerBiaisMacroJour(pairePropre, jourSignal.dateYmd, {
      activerUS2YFade,
      activerVIXPanique,
      activerEcartEurUs2Y,
      seuilUs2y,
      seuilVix,
      seuilEurUs,
    });
    if (!biais || biais.macroDate === derniereMacroDateUtilisee) continue;

    // Filtre structurel D1 validé sur 26 ans (CAL + OOS, plateau L=2..5, 6/6 paires OOS)
    const etatD1 = structureBosD1[d];
    const estAligneD1 = etatD1.tendance !== 0 && etatD1.tendance === biais.direction;
    const estContreD1 = etatD1.tendance !== 0 && etatD1.tendance !== biais.direction;

    if (filtreStructureBosD1 === 'EXCLURE_ALIGNE_BOS2_PLUS' && estAligneD1 && etatD1.rangBos >= 2) {
      // Évite les entrées tardives dans le sens d'une tendance D1 déjà à son 2e BOS ou plus
      continue;
    }
    if (filtreStructureBosD1 === 'SNIPER_CONTRE_BOS2_PLUS' && !(estContreD1 && etatD1.rangBos >= 2)) {
      // Mode Sniper : uniquement les retournements macro contre une tendance D1 essoufflée (2e+ BOS)
      continue;
    }

    const etiquetteD1 = formaterContexteStructureD1(etatD1, biais.direction);
    const descriptionComplete = `${biais.description}${etiquetteD1}`;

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
        texte: `${estAchat ? '▲' : '▼'} ${descriptionComplete}`,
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

    // 🛣️ Filtre Autoroute FVG + Score Overmitigation (strictement causal jusqu'à l'entrée)
    const tEntreeSec = convertirTempsEnSecondes(entree.serieExec[entree.idxEntree].time);
    if (exclureRolloverUtc) {
      const heureUtc = new Date(tEntreeSec * 1000).getUTCHours();
      if (heureUtc >= 21) continue; // Garde-fou Phase 1 : évite les fills rollover 21h–23h UTC
    }
    const idxBrutH4 = trouverIndexParTemps(serieH4, tEntreeSec);
    const idxH4Ref = Math.max(
      0,
      Math.min(
        serieH4.length - 1,
        idxBrutH4 > 0 &&
          (idxBrutH4 >= serieH4.length || convertirTempsEnSecondes(serieH4[idxBrutH4].time) > tEntreeSec)
          ? idxBrutH4 - 1
          : idxBrutH4
      )
    );
    const nbObstaclesFvg = compterObstaclesFvgCouloir(
      serieH4,
      idxH4Ref,
      estAchat,
      entree.prixEntree,
      entree.takeProfit,
      lookbackFvgH4
    );
    const scoreOvermitigationPct = calculerScoreOvermitigationCouloir(
      serieH4,
      idxH4Ref,
      entree.prixEntree,
      entree.takeProfit,
      30
    );

    if (filtreAutorouteFvg === 'MAX_1_FVG' && nbObstaclesFvg > 1) continue;
    if (filtreAutorouteFvg === 'STRICT_0_FVG' && nbObstaclesFvg > 0) continue;

    // 🧬 Filtre de Maturité LTF (Wyckoff Micro-W H1 ou Hybride Overmitigation >= 50 %) — 100 % causal
    let maturiteLtfDetectee: string | undefined;
    if (filtreMaturiteLtf !== 'DESACTIVE') {
      const idxH4Decision = entree.idxBosH4Reference ?? idxH4Ref;
      const tFinDecisionSec = Math.min(
        tMaxVisibleSec,
        entree.idxBosH4Reference !== undefined
          ? convertirTempsEnSecondes(serieH4[idxH4Decision].time) + pasH4Sec
          : tEntreeSec + Math.min(pasChartSec, 3600)
      );

      let h1Eval: Bougie[] | null = serieH1Globale;
      let atrH1Eval: number[] | null = atrH1Globale;
      let idxClotH1 = -1;

      if (h1Eval && atrH1Eval) {
        idxClotH1 = trouverIndexParTemps(h1Eval, tFinDecisionSec) - 1;
      } else if (parametres.donneesM1Optionnelles && parametres.donneesM1Optionnelles.length > 200) {
        const h1Locale = extraireSerieH1LocaleDepuisM1(parametres.donneesM1Optionnelles, tFinDecisionSec, 48);
        if (h1Locale.length >= 12) {
          h1Eval = h1Locale;
          atrH1Eval = calculerATR14(h1Locale);
          idxClotH1 = h1Locale.length - 1;
        }
      }

      const estMicroW =
        h1Eval && atrH1Eval && idxClotH1 >= 8
          ? verifierMaturiteWyckoffMicroWH1(
              h1Eval,
              atrH1Eval,
              idxClotH1,
              estAchat,
              fenetreMicroWHeures,
              toleranceMicroWAtr
            )
          : verifierMaturiteSecondaryTestFallbackH4(
              serieH4,
              atrH4,
              idxH4Decision,
              estAchat,
              fenetreMicroWHeures,
              toleranceMicroWAtr
            );

      const boiteLD3Mat =
        h1Eval && atrH1Eval && idxClotH1 >= 8
          ? verifierMaturiteLigneDepart3Bougies(h1Eval, atrH1Eval, idxClotH1, estAchat, 35)
          : verifierMaturiteLigneDepart3Bougies(serieH4, atrH4, idxH4Decision, estAchat, 30);

      if (filtreMaturiteLtf === 'WYCKOFF_MICRO_W_H1') {
        if (!estMicroW) continue;
        maturiteLtfDetectee = 'Micro-W H1';
      } else if (filtreMaturiteLtf === 'LIGNE_DEPART_3B_H1') {
        if (!boiteLD3Mat) continue;
        maturiteLtfDetectee = `Ligne Départ 3B (${boiteLD3Mat.overlapPct}%)`;
        if (!entree.boiteLigneDepart3B) entree.boiteLigneDepart3B = boiteLD3Mat;
      } else if (filtreMaturiteLtf === 'MICROW_OU_LIGNE_DEPART_3B') {
        if (!estMicroW && !boiteLD3Mat) continue;
        if (boiteLD3Mat) {
          maturiteLtfDetectee = estMicroW ? 'Micro-W + LD 3B' : `Ligne Départ 3B (${boiteLD3Mat.overlapPct}%)`;
          if (!entree.boiteLigneDepart3B) entree.boiteLigneDepart3B = boiteLD3Mat;
        } else {
          maturiteLtfDetectee = 'Micro-W H1';
        }
      } else {
        // Mode HYBRIDE_OVERMITIGATION_50 : exiger une signature de maturité uniquement en zone dense
        let omBoiteH1 = 0;
        if (h1Eval && idxClotH1 >= 24) {
          let boxHaut = -Infinity;
          let boxBas = Infinity;
          for (let j = idxClotH1 - 24; j <= idxClotH1 - 4; j++) {
            if (h1Eval[j].high > boxHaut) boxHaut = h1Eval[j].high;
            if (h1Eval[j].low < boxBas) boxBas = h1Eval[j].low;
          }
          omBoiteH1 = calculerScoreOvermitigationCouloir(h1Eval, idxClotH1 - 4, boxBas, boxHaut, 20);
        }

        const enZoneDense =
          scoreOvermitigationPct >= seuilHybrideOvermitigationPct ||
          omBoiteH1 >= seuilHybrideOvermitigationPct;

        if (enZoneDense) {
          const estAbsorption =
            h1Eval && idxClotH1 >= 7 ? verifierAbsorptionWyckoffH1(h1Eval, idxClotH1, estAchat) : false;
          const estTremplin = verifierTremplinObAllieH4(serieH4, idxH4Decision, estAchat, 12);
          if (!estMicroW && !estAbsorption && !estTremplin) continue;
          maturiteLtfDetectee = estMicroW ? 'Micro-W H1' : estAbsorption ? 'Absorption H1' : 'Tremplin OB';
        } else {
          maturiteLtfDetectee = 'Couloir Fluide';
        }
      }
    }

    const badgeMaturiteTexte = maturiteLtfDetectee ? ` · 🧬 ${maturiteLtfDetectee}` : '';
    const descriptionAvecAutoroute = `${descriptionComplete} · 🛣️ ${scoreOvermitigationPct}% (${nbObstaclesFvg} FVG)${badgeMaturiteTexte}`;

    // ⚔️ SECTION 3 : Gestion Pendant la Guerre (SL, TP, Durée max & Frais)
    const dureeMaxActive = biais.groupe === 'GROUPE_2' ? dureeMaxTradeVixJours : dureeMaxTradeJours;
    const estOrdreLimite =
      biais.groupe === 'GROUPE_1' &&
      (modeEntreeGroupe1 === 'MICRO_RETEST_25_TP25R' ||
        modeEntreeGroupe1 === 'LIGNE_DEPART_3B_RETEST_LIMITE');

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

    // 🧶 Simulation optionnelle du reliquat Carpet (uniquement quand TP1 est touché)
    let resultatRNetFinal = gestion.resultatRNet;
    let resultatRunnerR: number | undefined;
    let partCarpetUtiliseePct: number | undefined;
    let origineSortieCarpet: 'FVG_D1' | 'SWING_H4' | 'BE' | 'HORIZON_45J' | undefined;
    let prixSortieCarpet: number | undefined;
    let dateSortieCarpet: number | string | undefined;

    if (modeCarpet !== 'DESACTIVE' && partCarpetPourcent > 0 && gestion.tp1Atteint) {
      const pasExecSec =
        entree.serieExec === serieH4 ? pasH4Sec : Math.max(60, estimerPasTempsSecondes(entree.serieExec));
      const simCarpet = simulerRunnerCarpetBot1({
        modeCarpet,
        serieExec: entree.serieExec,
        pasExecSec,
        idxTP1: gestion.idxSortie,
        estAchat,
        prixEntree: entree.prixEntree,
        stopLossInitial: entree.stopLoss,
        prixTP1: entree.takeProfit,
        coutFraisEnR: gestion.coutFraisEnR,
        bougiesD1,
        atrD1,
        tClosesD1Sec,
        serieH4,
        atrH4,
        tClosesH4Sec,
      });
      if (simCarpet) {
        const ratio = partCarpetPourcent / 100;
        resultatRunnerR = simCarpet.resultatRunnerNetR;
        partCarpetUtiliseePct = partCarpetPourcent;
        origineSortieCarpet = simCarpet.origineSortie;
        prixSortieCarpet = simCarpet.prixSortie;
        dateSortieCarpet = simCarpet.dateSortie;
        resultatRNetFinal = Number(
          ((1 - ratio) * gestion.resultatRNet + ratio * simCarpet.resultatRunnerNetR).toFixed(2)
        );
      }
    }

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
      resultatRNet: resultatRNetFinal,
      coutFraisEnR: gestion.coutFraisEnR,
      tailleStopLossPips: gestion.tailleStopLossPips,
      scoreOvermitigationPct,
      nbObstaclesFvg,
      maturiteLtfDetectee,
      resultatRunnerR,
      partCarpetUtiliseePct,
      origineSortieCarpet,
      prixSortieCarpet,
      dateSortieCarpet,
      descriptionSignal: descriptionAvecAutoroute,
    });

    derniereMacroDateUtilisee = biais.macroDate;
    dernierTempsSortieSec = tSortieSec;

    // 📊 SECTION 4 : Primitives visuelles sur le graphique Replay
    if (afficherZonesPositions) {
      const tDebut = bougieEntree.time;
      const tFin = bougieSortie.time;
      const badgeOB = gestion.prixTrancheOB !== undefined ? ' · +OB' : '';
      const badgeAutoroute = ` · 🛣️${scoreOvermitigationPct}%`;
      const badgeMaturite =
        maturiteLtfDetectee?.includes('LD 3B') || maturiteLtfDetectee?.includes('Ligne Départ')
          ? ' · 🚌LD3'
          : maturiteLtfDetectee === 'Micro-W H1'
            ? ' · 🧬MW'
            : '';

      // 🚌 Boîte Cyan « Ligne de Départ 3B » (v2.5) lorsqu'un range de 3 bougies de même taille a lancé le setup
      if (entree.boiteLigneDepart3B) {
        boites.push({
          id: `bot1-ld3b-${d}-${entree.idxEntree}`,
          prixHaut: entree.boiteLigneDepart3B.haut,
          prixBas: entree.boiteLigneDepart3B.bas,
          dateDebut: entree.boiteLigneDepart3B.dateDebut,
          dateFin: tDebut,
          couleurFond: 'rgba(6, 182, 212, 0.24)',
          couleurBordure: '#06B6D4',
          label: `🚌 LD 3B (Ov ${entree.boiteLigneDepart3B.overlapPct}%)`,
        });
      }

      const badgeCarpet =
        origineSortieCarpet && resultatRunnerR !== undefined
          ? ` · 🧶${origineSortieCarpet}(${resultatRunnerR >= 0 ? '+' : ''}${resultatRunnerR}R)`
          : '';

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
            ? `🤖 ${entree.modeEntreeUtilise} (~${gestion.rrNet}R)${badgeAutoroute}${badgeMaturite}`
            : `${gestion.statut === 'WIN' ? '✅' : '❌'} ${resultatRNetFinal >= 0 ? '+' : ''}${resultatRNetFinal}R${badgeOB}${badgeAutoroute}${badgeMaturite}${badgeCarpet}`,
      });

      // Ligne dorée pointillée pour tracer le reliquat Carpet après TP1
      if (prixSortieCarpet !== undefined && dateSortieCarpet !== undefined) {
        lignes.push({
          id: `bot1-carpet-${d}-${entree.idxEntree}`,
          prix: prixSortieCarpet,
          dateDebut: tFin,
          dateFin: dateSortieCarpet,
          couleur: '#F59E0B',
          epaisseur: 2,
          style: 'dotted',
        });
      }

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

      // ⚡ Zone de SPRINT RÉEL (20 % -> 80 % du trajet TP) + marqueur vrai choc exceptionnel
      if (afficherZoneFusee) {
        const distTP = Math.abs(entree.takeProfit - entree.prixEntree);
        const nbBougiesTrade = Math.max(1, gestion.idxSortie - entree.idxEntree);

        // 1) Repère le vrai segment de sprint : dernier passage sous 20 % -> premier passage >= 80 % du trajet TP
        let idxPremier80 = -1;
        for (let k = entree.idxEntree + 1; k <= gestion.idxSortie; k++) {
          const bk = entree.serieExec[k];
          const progMax = (estAchat ? bk.high - entree.prixEntree : entree.prixEntree - bk.low) / Math.max(1e-6, distTP);
          if (progMax >= 0.8) {
            idxPremier80 = k;
            break;
          }
        }

        if (idxPremier80 > entree.idxEntree) {
          let idxDebutSprint = entree.idxEntree;
          for (let k = idxPremier80; k >= entree.idxEntree; k--) {
            const bk = entree.serieExec[k];
            const progMin = (estAchat ? bk.low - entree.prixEntree : entree.prixEntree - bk.high) / Math.max(1e-6, distTP);
            if (progMin <= 0.2) {
              idxDebutSprint = k;
              break;
            }
          }

          // Applique la marge visuelle configurable (en % de la durée du sprint) avant et après le segment
          const dureeSprintBougies = Math.max(1, idxPremier80 - idxDebutSprint);
          const margeBougies = Math.round((dureeSprintBougies * margeZoneFuseePourcent) / 200);
          const idxDebutAffiche = Math.max(entree.idxEntree, idxDebutSprint - margeBougies);
          const idxFinAffiche = Math.min(gestion.idxSortie, idxPremier80 + margeBougies);

          const dureeHeuresSprint = Math.max(
            1,
            Math.round(
              (convertirTempsEnSecondes(entree.serieExec[idxPremier80].time) -
                convertirTempsEnSecondes(entree.serieExec[idxDebutSprint].time)) /
                3600
            )
          );
          const partTempsPct = Math.min(100, Math.round((dureeSprintBougies / nbBougiesTrade) * 100));

          // Boîte dorée précise qui encadre UNIQUEMENT la zone 20 % -> 80 % du TP pendant le vrai sprint
          const prix20 = estAchat ? entree.prixEntree + 0.2 * distTP : entree.prixEntree - 0.2 * distTP;
          const prix80 = estAchat ? entree.prixEntree + 0.8 * distTP : entree.prixEntree - 0.8 * distTP;

          boites.push({
            id: `bot1-fusee-${d}-${entree.idxEntree}`,
            prixHaut: Math.max(prix20, prix80),
            prixBas: Math.min(prix20, prix80),
            dateDebut: entree.serieExec[idxDebutAffiche].time,
            dateFin: entree.serieExec[idxFinAffiche].time,
            couleurFond: 'rgba(245, 158, 11, 0.20)',
            couleurBordure: '#F59E0B',
            label: `⚡ Sprint ${dureeHeuresSprint}h (${partTempsPct}% du trade)`,
          });
        }

        // 2) Marqueur choc uniquement si une bougie parcourt >= 25 % de tout le TP ET >= 3.0× ATR (évite les faux pics nocturnes)
        const atrSerieExec = entree.serieExec === serieH4 ? atrH4 : atrFine;
        let idxBougieChoc = -1;
        let meilleurGainBougie = 0;
        let meilleurRatioAtr = 0;

        for (let k = entree.idxEntree + 1; k <= gestion.idxSortie; k++) {
          const bk = entree.serieExec[k];
          const gainSens = estAchat ? bk.close - bk.open : bk.open - bk.close;
          const atrRef = atrSerieExec[Math.max(0, k - 1)];
          if (gainSens > meilleurGainBougie && atrRef > 1e-6) {
            meilleurGainBougie = gainSens;
            meilleurRatioAtr = (bk.high - bk.low) / atrRef;
            idxBougieChoc = k;
          }
        }

        const partTrajetChoc = distTP > 1e-6 ? meilleurGainBougie / distTP : 0;
        if (idxBougieChoc >= 0 && meilleurRatioAtr >= 3.0 && partTrajetChoc >= 0.25) {
          const bF = entree.serieExec[idxBougieChoc];
          labels.push({
            id: `bot1-choc-${d}-${idxBougieChoc}`,
            prix: estAchat ? bF.high : bF.low,
            date: bF.time,
            texte: `⚡ +${Math.round(partTrajetChoc * 100)}% TP (×${meilleurRatioAtr.toFixed(1)}ATR)`,
            couleur: '#111827',
            couleurFond: '#F59E0B',
            position: estAchat ? 'above' : 'below',
          });
        }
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

  const totalTradesResolus = res.trades.filter((t) => t.statut !== 'EN_COURS');
  const resolus = totalTradesResolus;
  const modeMM: ModeMoneyManagementBot1 = options.parametresBot1?.modeMoneyManagement ?? 'FIXE';
  const modePropulseur: ModePropulseurTome4 = options.parametresBot1?.modePropulseurTome4 ?? 'DESACTIVE';
  let capitalActuel = capitalInitial;
  let capitalPic = capitalInitial;
  let maxDDMontant = 0;
  let pertesConsecutives = 0;
  let pocheBouclier = 0;
  let pochePropulseur = 0;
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
    // Calcul du multiplicateur adaptatif de risque selon le mode choisi (Drawdown Scaling ou Réduction après pertes)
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

    const risqueEffectifPct = risquePourcent * multRisque;
    const risqueBaseMontant = (capitalActuel * risqueEffectifPct) / 100;

    // Poche Propulseur Tome 4 : finance jusqu'à +0.50 % de risque uniquement hors drawdown >= 5 %
    let boostMontant = 0;
    if (modePropulseur !== 'DESACTIVE' && ddCourantPct < 5 && pochePropulseur > 1) {
      const boostPlafond = (capitalActuel * 0.5 * multRisque) / 100;
      boostMontant = Math.min(boostPlafond, pochePropulseur);
    }

    const risqueMontant = risqueBaseMontant + boostMontant;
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

    // Mise à jour causale des poches Bouclier & Propulseur après clôture du trade
    if (modePropulseur !== 'DESACTIVE') {
      if (t.resultatRunnerR !== undefined && t.partCarpetUtiliseePct !== undefined && t.resultatRunnerR > 0) {
        const pnlCarpetMontant = risqueMontant * (t.partCarpetUtiliseePct / 100) * t.resultatRunnerR;
        if (modePropulseur === 'SOUPAPE_G_3R_BOOST50') {
          const cibleBouclier = 3 * ((capitalActuel * risquePourcent) / 100);
          const manqueBouclier = Math.max(0, cibleBouclier - pocheBouclier);
          const versBouclier = Math.min(pnlCarpetMontant, manqueBouclier);
          pocheBouclier += versBouclier;
          pochePropulseur += pnlCarpetMontant - versBouclier;
        } else {
          pochePropulseur += pnlCarpetMontant;
        }
      }
      if (pnlMontant < 0) {
        const perteR = Math.abs(t.resultatRNet);
        pocheBouclier = Math.max(0, pocheBouclier - risqueBaseMontant * perteR);
        pochePropulseur = Math.max(0, pochePropulseur - boostMontant * perteR);
      }
    }

    const boostPctEffectif = capitalActuel > 0 ? (boostMontant / capitalActuel) * 100 : 0;

    totalFraisMontant += fraisMontant;
    sommeRBrut += t.resultatRNet + t.coutFraisEnR;
    capitalActuel = Number((capitalActuel + pnlMontant).toFixed(2));
    if (capitalActuel > capitalPic) capitalPic = capitalActuel;
    else if (capitalPic - capitalActuel > maxDDMontant) maxDDMontant = capitalPic - capitalActuel;

    const infoTrancheOB = t.prixTrancheOB !== undefined ? ` · 2e tranche OB @ ${t.prixTrancheOB.toFixed(5)}` : '';
    const infoCarpet =
      t.origineSortieCarpet && t.resultatRunnerR !== undefined && t.partCarpetUtiliseePct !== undefined
        ? ` · 🧶 Carpet ${t.partCarpetUtiliseePct}% (${t.origineSortieCarpet}: ${t.resultatRunnerR >= 0 ? '+' : ''}${t.resultatRunnerR}R)`
        : '';
    const infoBoost = boostMontant > 0.5 ? ` · 🚀 Boost +${boostPctEffectif.toFixed(2)}%` : '';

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
      commentaire: `${t.descriptionSignal} · ${t.modeEntreeUtilise}${infoTrancheOB}${infoCarpet}${infoBoost} (${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R)`,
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
