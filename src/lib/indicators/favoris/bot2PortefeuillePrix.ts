/**
 * ==============================================================================
 * 🤖 BOT 2 — PORTEFEUILLE PRIX DÉCORRÉLÉ (CONNORS RSI(2) D1 + SMC V2 SIMPLE H4)
 * ==============================================================================
 * Bot 100 % autonome sur le prix (zéro flux macro externe requis), combinant deux
 * briques très faiblement corrélées (corrélation mensuelle : 0.19) et toutes deux
 * validées sur 26 ans (3 016 trades, +206.3R net, 19/26 années positives) :
 *
 *  1️⃣ BRIQUE 1 — Haut Winrate (Connors RSI(2) < 10 + EMA 200 en Journalier D1) :
 *     - Tendance de fond haussière (Prix > EMA 200) + excès baissier court (RSI(2) < 10)
 *     - Stop Loss = 2 × ATR(14) D1 · Take Profit = retour sur EMA 10 D1
 *     - Recommandé sur les paires majeures USD (EURUSD, GBPUSD, USDJPY, USDCAD)
 *
 *  2️⃣ BRIQUE 2 — Gros R:R Asymétrique (SMC Vague 2 Simple en H4) :
 *     - Vague 2 (1er BOS après CHoCH, Swing = 8) + Order Block Extrême + Coussin SL +10 %
 *     - Cible = sommet/creux BOS de la vague (R:R net >= 2.0), SANS empilement de filtres
 *       sur-ajustés (c'est la version qui a tenu hors-échantillon sur 14 nouvelles paires)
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

export type BriqueBot2Tag = 'CONNORS_D1' | 'SMC_SIMPLE_H4';

export interface ParametresBot2Portefeuille {
  paireSymbole?: string;
  chartTimeframe?: string;
  activerConnorsD1?: boolean;
  activerSMCSimpleH4?: boolean;
  seuilRSIConnors?: number;           // Défaut : 10 (< 10 achat, > 90 vente)
  multiplicateurSLConnors?: number;   // Défaut : 2.0 (× ATR 14 D1)
  swingLengthSMC?: number;            // Défaut : 8
  coussinSLSMCPourcent?: number;      // Défaut : 10 % au-delà de l'Order Block
  rrMinimumSMC?: number;              // Défaut : 2.0
  spreadFraisPips?: number;           // Défaut : 1.0 pip
  commissionPips?: number;            // Défaut : 0.0 pip
  afficherZonesPositions?: boolean;
  afficherBandeauStats?: boolean;
}

export interface TradeDetailBot2 {
  id: string;
  brique: BriqueBot2Tag;
  direction: 'long' | 'short';
  indexEntree: number;
  dateEntree: number | string;
  prixEntree: number;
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
  description: string;
}

export interface ResultatBot2Portefeuille {
  trades: TradeDetailBot2[];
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
    tradesConnors: number;
    tradesSMC: number;
  };
  primitives: VisualPrimitives;
}

function extraireDateYmd(temps: number | string): string {
  let ms = 0;
  if (typeof temps === 'number') ms = temps > 1e11 ? temps : temps * 1000;
  else {
    const n = Number(temps);
    ms = Number.isFinite(n) ? (n > 1e11 ? n : n * 1000) : Date.parse(temps);
  }
  return Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 10) : '';
}

function convertirTempsEnSecondes(temps: number | string): number {
  if (typeof temps === 'number') return temps > 1e11 ? Math.floor(temps / 1000) : temps;
  const n = Number(temps);
  if (Number.isFinite(n)) return n > 1e11 ? Math.floor(n / 1000) : n;
  const ms = Date.parse(temps);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

// Associe un timestamp à l'index le plus proche sur les bougies affichées du graphique
function trouverIndexLePlusProche(bougies: Bougie[], tempsSecondes: number): number {
  let gauche = 0;
  let droite = bougies.length - 1;
  let trouve = 0;
  while (gauche <= droite) {
    const milieu = (gauche + droite) >> 1;
    const t = convertirTempsEnSecondes(bougies[milieu].time);
    if (t <= tempsSecondes) {
      trouve = milieu;
      gauche = milieu + 1;
    } else {
      droite = milieu - 1;
    }
  }
  return trouve;
}

function calculerIndicateursConnors(bougiesD1: Bougie[]) {
  const n = bougiesD1.length;
  const ema10 = new Array<number>(n).fill(0);
  const ema200 = new Array<number>(n).fill(0);
  const atr14 = new Array<number>(n).fill(0);
  const rsi2 = new Array<number>(n).fill(50);

  const k10 = 2 / 11;
  const k200 = 2 / 201;
  let gain2 = 0;
  let perte2 = 0;

  for (let i = 0; i < n; i++) {
    const b = bougiesD1[i];
    if (i === 0) {
      ema10[0] = ema200[0] = b.close;
      atr14[0] = Math.max(0, b.high - b.low);
      rsi2[0] = 50;
    } else {
      ema10[i] = b.close * k10 + ema10[i - 1] * (1 - k10);
      ema200[i] = b.close * k200 + ema200[i - 1] * (1 - k200);
      const prev = bougiesD1[i - 1];
      const tr = Math.max(b.high - b.low, Math.abs(b.high - prev.close), Math.abs(b.low - prev.close));
      atr14[i] = i < 14 ? (atr14[i - 1] * i + tr) / (i + 1) : (atr14[i - 1] * 13 + tr) / 14;

      const diff = b.close - prev.close;
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;
      if (i <= 2) {
        gain2 += g / 2;
        perte2 += l / 2;
      } else {
        gain2 = (gain2 + g) / 2;
        perte2 = (perte2 + l) / 2;
      }
      rsi2[i] = perte2 < 1e-12 ? 100 : 100 - 100 / (1 + gain2 / perte2);
    }
  }
  return { ema10, ema200, atr14, rsi2 };
}

function construireD1DepuisBougies(bougies: Bougie[]): Bougie[] {
  const map = new Map<string, Bougie>();
  for (const b of bougies) {
    const ymd = extraireDateYmd(b.time);
    if (!ymd) continue;
    const e = map.get(ymd);
    if (!e) map.set(ymd, { ...b });
    else {
      if (b.high > e.high) e.high = b.high;
      if (b.low < e.low) e.low = b.low;
      e.close = b.close;
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => convertirTempsEnSecondes(a.time) - convertirTempsEnSecondes(b.time)
  );
}

// Exécute la Brique 1 : Connors RSI(2) < 10 + EMA 200 en D1
function executerBriqueConnors(
  bougiesAffichage: Bougie[],
  bougiesD1: Bougie[],
  paire: string,
  seuilRSI: number,
  multSL: number,
  spreadPips: number,
  commissionPips: number
): TradeDetailBot2[] {
  if (bougiesD1.length < 210) return [];
  const ind = calculerIndicateursConnors(bougiesD1);
  const trades: TradeDetailBot2[] = [];
  let dernierIdxSortieD1 = -1;

  for (let i = 202; i < bougiesD1.length - 1; i++) {
    if (i <= dernierIdxSortieD1) continue;
    const b = bougiesD1[i];
    const atr = ind.atr14[i];
    if (atr <= 1e-6) continue;

    let direction: 1 | -1 | 0 = 0;
    if (b.close > ind.ema200[i] && ind.rsi2[i] < seuilRSI) direction = 1;
    else if (b.close < ind.ema200[i] && ind.rsi2[i] > 100 - seuilRSI) direction = -1;
    if (direction === 0) continue;

    const estAchat = direction === 1;
    const prixEntree = b.close;
    const stopLoss = estAchat ? prixEntree - multSL * atr : prixEntree + multSL * atr;
    const takeProfit = estAchat
      ? Math.max(prixEntree + 0.3 * atr, ind.ema10[i])
      : Math.min(prixEntree - 0.3 * atr, ind.ema10[i]);

    const impactFrais = calculerImpactFraisCourtier({
      prixEntree,
      stopLoss,
      takeProfit,
      direction: estAchat ? 'long' : 'short',
      paire,
      spreadPips,
      commissionPips,
    });
    if (impactFrais.tailleStopLossPips < 5) continue;

    let statut: 'WIN' | 'LOSS' | 'EN_COURS' = 'EN_COURS';
    let idxSortieD1 = bougiesD1.length - 1;
    let prixSortie = bougiesD1[idxSortieD1].close;
    let rBrut = 0;

    const limiteD1 = Math.min(bougiesD1.length - 1, i + 60);
    for (let k = i + 1; k <= limiteD1; k++) {
      const bk = bougiesD1[k];
      if (estAchat ? bk.low <= stopLoss : bk.high >= stopLoss) {
        statut = 'LOSS';
        idxSortieD1 = k;
        prixSortie = stopLoss;
        rBrut = -1;
        break;
      }
      if (estAchat ? bk.high >= takeProfit : bk.low <= takeProfit) {
        statut = 'WIN';
        idxSortieD1 = k;
        prixSortie = takeProfit;
        rBrut = impactFrais.rrBrut;
        break;
      }
      if (k === limiteD1 && limiteD1 < bougiesD1.length - 1) {
        idxSortieD1 = k;
        prixSortie = bk.close;
        rBrut = (estAchat ? bk.close - prixEntree : prixEntree - bk.close) / Math.abs(prixEntree - stopLoss);
        statut = rBrut - impactFrais.coutFraisEnR > 0 ? 'WIN' : 'LOSS';
      }
    }

    const resultatRNet =
      statut === 'EN_COURS' ? 0 : Number((rBrut - impactFrais.coutFraisEnR).toFixed(2));
    const idxChartEnt = trouverIndexLePlusProche(bougiesAffichage, convertirTempsEnSecondes(b.time));
    const idxChartSort = trouverIndexLePlusProche(
      bougiesAffichage,
      convertirTempsEnSecondes(bougiesD1[idxSortieD1].time)
    );

    trades.push({
      id: `bot2-connors-${i}`,
      brique: 'CONNORS_D1',
      direction: estAchat ? 'long' : 'short',
      indexEntree: idxChartEnt,
      dateEntree: bougiesAffichage[idxChartEnt].time,
      prixEntree,
      indexSortie: Math.max(idxChartEnt, idxChartSort),
      dateSortie: bougiesAffichage[Math.max(idxChartEnt, idxChartSort)].time,
      prixSortie,
      stopLoss,
      takeProfit,
      statut,
      rrBrut: impactFrais.rrBrut,
      rrNet: impactFrais.rrNet,
      resultatRNet,
      coutFraisEnR: impactFrais.coutFraisEnR,
      tailleStopLossPips: impactFrais.tailleStopLossPips,
      description: `📈 Connors D1 · RSI(2)=${ind.rsi2[i].toFixed(1)} ${estAchat ? '< ' + seuilRSI : '> ' + (100 - seuilRSI)}`,
    });
    dernierIdxSortieD1 = idxSortieD1;
  }

  return trades;
}

// Exécute la Brique 2 : SMC Vague 2 Simple (SANS filtres sur-ajustés)
function executerBriqueSMCSimple(
  bougiesAffichage: Bougie[],
  paire: string,
  swingLength: number,
  coussinSLPct: number,
  rrMin: number,
  spreadPips: number,
  commissionPips: number
): TradeDetailBot2[] {
  if (bougiesAffichage.length < swingLength * 3 + 10) return [];
  const L = swingLength;

  // 1️⃣ Détection structurelle CHoCH (V1) -> 1er BOS (V2)
  const vagues: Array<{
    direction: 1 | -1;
    numeroVague: number;
    indexOrigine: number;
    prixOrigine: number;
    prixCassure: number;
    indexCassure: number;
  }> = [];

  let tendance = 0;
  let numeroVague = 0;
  let dernierHigh: { index: number; prix: number; utilise: boolean } | null = null;
  let dernierLow: { index: number; prix: number; utilise: boolean } | null = null;

  for (let i = L * 2; i < bougiesAffichage.length; i++) {
    const p = i - L;
    const basP = bougiesAffichage[p].low;
    const hautP = bougiesAffichage[p].high;
    let estCreux = true;
    let estSommet = true;

    for (let k = p - L; k <= p + L; k++) {
      if (k === p) continue;
      if (bougiesAffichage[k].low <= basP) estCreux = false;
      if (bougiesAffichage[k].high >= hautP) estSommet = false;
      if (!estCreux && !estSommet) break;
    }

    if (estSommet) dernierHigh = { index: p, prix: hautP, utilise: false };
    if (estCreux) dernierLow = { index: p, prix: basP, utilise: false };

    const b = bougiesAffichage[i];
    if (dernierHigh && !dernierHigh.utilise && b.close > dernierHigh.prix) {
      let idxOrig: number = dernierHigh.index;
      let prixOrig: number = bougiesAffichage[idxOrig].low;
      for (let k = dernierHigh.index; k < i; k++) {
        if (bougiesAffichage[k].low < prixOrig) {
          prixOrig = bougiesAffichage[k].low;
          idxOrig = k;
        }
      }
      numeroVague = tendance === 1 ? numeroVague + 1 : 1;
      tendance = 1;
      vagues.push({
        direction: 1,
        numeroVague,
        indexOrigine: idxOrig,
        prixOrigine: prixOrig,
        prixCassure: dernierHigh.prix,
        indexCassure: i,
      });
      dernierHigh.utilise = true;
      if (!dernierLow || idxOrig > dernierLow.index) {
        dernierLow = { index: idxOrig, prix: prixOrig, utilise: false };
      }
      continue;
    }

    if (dernierLow && !dernierLow.utilise && b.close < dernierLow.prix) {
      let idxOrig: number = dernierLow.index;
      let prixOrig: number = bougiesAffichage[idxOrig].high;
      for (let k = dernierLow.index; k < i; k++) {
        if (bougiesAffichage[k].high > prixOrig) {
          prixOrig = bougiesAffichage[k].high;
          idxOrig = k;
        }
      }
      numeroVague = tendance === -1 ? numeroVague + 1 : 1;
      tendance = -1;
      vagues.push({
        direction: -1,
        numeroVague,
        indexOrigine: idxOrig,
        prixOrigine: prixOrig,
        prixCassure: dernierLow.prix,
        indexCassure: i,
      });
      dernierLow.utilise = true;
      if (!dernierHigh || idxOrig > dernierHigh.index) {
        dernierHigh = { index: idxOrig, prix: prixOrig, utilise: false };
      }
    }
  }

  // 2️⃣ OB Extrême dans chaque Vague 2 -> entrée directe au bord proximal, SL avec coussin +10 %, TP = sommet/creux BOS
  const trades: TradeDetailBot2[] = [];
  let dernierIndexSortie = -1;

  for (const v of vagues) {
    if (v.numeroVague !== 2) continue;
    const estAchat = v.direction === 1;

    let ob: { haut: number; bas: number } | null = null;
    for (let j = v.indexOrigine; j < v.indexCassure - 1; j++) {
      const b0 = bougiesAffichage[j];
      const b1 = bougiesAffichage[j + 1];
      const b2 = j + 2 < bougiesAffichage.length ? bougiesAffichage[j + 2] : null;
      if (
        estAchat
          ? b0.close < b0.open &&
            ((b1.close > b0.high && b1.close > b1.open) ||
              (b2 && b2.close > b0.high && b2.close > b2.open))
          : b0.close > b0.open &&
            ((b1.close < b0.low && b1.close < b1.open) ||
              (b2 && b2.close < b0.low && b2.close < b2.open))
      ) {
        ob = { haut: b0.high, bas: b0.low };
        break;
      }
    }
    if (!ob) ob = { haut: bougiesAffichage[v.indexOrigine].high, bas: bougiesAffichage[v.indexOrigine].low };

    const hauteurOB = ob.haut - ob.bas;
    if (hauteurOB <= 1e-6) continue;

    const prixEntree = estAchat ? ob.haut : ob.bas;
    const stopLoss = estAchat
      ? ob.bas - (coussinSLPct / 100) * hauteurOB
      : ob.haut + (coussinSLPct / 100) * hauteurOB;

    let takeProfit = estAchat
      ? Math.max(v.prixCassure, bougiesAffichage[v.indexCassure].high)
      : Math.min(v.prixCassure, bougiesAffichage[v.indexCassure].low);

    let idxTouche = -1;
    for (let k = v.indexCassure + 1; k < bougiesAffichage.length; k++) {
      const bk = bougiesAffichage[k];
      if (estAchat ? bk.low <= prixEntree : bk.high >= prixEntree) {
        idxTouche = k;
        break;
      }
      if (estAchat && bk.high > takeProfit) takeProfit = bk.high;
      if (!estAchat && bk.low < takeProfit) takeProfit = bk.low;
    }

    if (idxTouche < 0 || idxTouche <= dernierIndexSortie) continue;

    const impactFrais = calculerImpactFraisCourtier({
      prixEntree,
      stopLoss,
      takeProfit,
      direction: estAchat ? 'long' : 'short',
      paire,
      spreadPips,
      commissionPips,
    });
    if (impactFrais.tailleStopLossPips < 4 || impactFrais.rrNet < rrMin || impactFrais.rrBrut > 25) {
      continue;
    }

    let statut: 'WIN' | 'LOSS' | 'EN_COURS' = 'EN_COURS';
    let idxSortie = bougiesAffichage.length - 1;
    let prixSortie = bougiesAffichage[idxSortie].close;
    let rBrut = 0;

    for (let k = idxTouche + 1; k < bougiesAffichage.length; k++) {
      const bk = bougiesAffichage[k];
      if (estAchat ? bk.low <= stopLoss : bk.high >= stopLoss) {
        statut = 'LOSS';
        idxSortie = k;
        prixSortie = stopLoss;
        rBrut = -1;
        break;
      }
      if (estAchat ? bk.high >= takeProfit : bk.low <= takeProfit) {
        statut = 'WIN';
        idxSortie = k;
        prixSortie = takeProfit;
        rBrut = impactFrais.rrBrut;
        break;
      }
    }

    const resultatRNet =
      statut === 'EN_COURS' ? 0 : Number((rBrut - impactFrais.coutFraisEnR).toFixed(2));

    trades.push({
      id: `bot2-smc-${v.indexCassure}-${idxTouche}`,
      brique: 'SMC_SIMPLE_H4',
      direction: estAchat ? 'long' : 'short',
      indexEntree: idxTouche,
      dateEntree: bougiesAffichage[idxTouche].time,
      prixEntree,
      indexSortie: idxSortie,
      dateSortie: bougiesAffichage[idxSortie].time,
      prixSortie,
      stopLoss,
      takeProfit,
      statut,
      rrBrut: impactFrais.rrBrut,
      rrNet: impactFrais.rrNet,
      resultatRNet,
      coutFraisEnR: impactFrais.coutFraisEnR,
      tailleStopLossPips: impactFrais.tailleStopLossPips,
      description: `🛡️ SMC V2 Simple · OB Extrême (~${impactFrais.rrNet}R)`,
    });
    dernierIndexSortie = idxSortie;
  }

  return trades;
}

/**
 * Exécute Bot 2 — Portefeuille Prix Décorrélé (Connors D1 + SMC V2 Simple H4)
 * et retourne les trades détaillés + primitives visuelles pour le graphique Replay.
 *
 * Exemple :
 * const res = calculerBot2PortefeuillePrix(bougies, { paireSymbole: 'GBPUSD', spreadFraisPips: 1.0 });
 */
export function calculerBot2PortefeuillePrix(
  bougies: Bougie[],
  parametres: ParametresBot2Portefeuille = {}
): ResultatBot2Portefeuille {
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
    tradesConnors: 0,
    tradesSMC: 0,
  };

  if (!bougies || bougies.length < 30) {
    return { trades: [], statistiques: statsVides, primitives: { boites, lignes, labels } };
  }

  const pairePropre = (parametres.paireSymbole || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const activerConnorsD1 = parametres.activerConnorsD1 !== false;
  const activerSMCSimpleH4 = parametres.activerSMCSimpleH4 !== false;
  const seuilRSIConnors = Math.max(2, Math.min(30, Number(parametres.seuilRSIConnors ?? 10)));
  const multSLConnors = Math.max(0.5, Number(parametres.multiplicateurSLConnors ?? 2.0));
  const swingLengthSMC = Math.max(3, Math.min(20, Math.round(Number(parametres.swingLengthSMC ?? 8))));
  const coussinSLSMC = Math.max(0, Math.min(50, Number(parametres.coussinSLSMCPourcent ?? 10)));
  const rrMinSMC = Math.max(1.0, Number(parametres.rrMinimumSMC ?? 2.0));
  const spreadPips = Math.max(0, Number(parametres.spreadFraisPips ?? 1.0));
  const commissionPips = Math.max(0, Number(parametres.commissionPips ?? 0.0));
  const afficherZonesPositions = parametres.afficherZonesPositions !== false;
  const afficherBandeauStats = parametres.afficherBandeauStats !== false;

  const bougiesD1 = construireD1DepuisBougies(bougies);
  const tradesConnors = activerConnorsD1
    ? executerBriqueConnors(bougies, bougiesD1, pairePropre, seuilRSIConnors, multSLConnors, spreadPips, commissionPips)
    : [];
  const tradesSMC = activerSMCSimpleH4
    ? executerBriqueSMCSimple(bougies, pairePropre, swingLengthSMC, coussinSLSMC, rrMinSMC, spreadPips, commissionPips)
    : [];

  const trades = [...tradesConnors, ...tradesSMC].sort(
    (a, b) => convertirTempsEnSecondes(a.dateEntree) - convertirTempsEnSecondes(b.dateEntree)
  );

  // Primitives visuelles : violet/bleu pour Connors D1, ambre/émeraude pour SMC Simple H4
  if (afficherZonesPositions) {
    for (const t of trades) {
      const estConnors = t.brique === 'CONNORS_D1';
      boites.push({
        id: `${t.id}-tp`,
        prixHaut: Math.max(t.prixEntree, t.takeProfit),
        prixBas: Math.min(t.prixEntree, t.takeProfit),
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleurFond: estConnors ? 'rgba(59, 130, 246, 0.16)' : 'rgba(16, 185, 129, 0.18)',
        couleurBordure: estConnors ? '#3B82F6' : '#10B981',
        label:
          t.statut === 'EN_COURS'
            ? `${estConnors ? '📈 Connors' : '🛡️ SMC'} (~${t.rrNet}R)`
            : `${estConnors ? '📈' : '🛡️'} ${t.statut === 'WIN' ? '✅' : '❌'} ${t.resultatRNet >= 0 ? '+' : ''}${t.resultatRNet}R`,
      });
      boites.push({
        id: `${t.id}-sl`,
        prixHaut: Math.max(t.prixEntree, t.stopLoss),
        prixBas: Math.min(t.prixEntree, t.stopLoss),
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleurFond: 'rgba(239, 68, 68, 0.12)',
        couleurBordure: '#EF4444',
      });
      lignes.push({
        id: `${t.id}-ent`,
        prix: t.prixEntree,
        dateDebut: t.dateEntree,
        dateFin: t.dateSortie,
        couleur: estConnors ? '#60A5FA' : '#F59E0B',
        epaisseur: 1,
        style: 'dashed',
      });
    }
  }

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
      id: 'bot2-resume-stats',
      prix: derniereBougie.high,
      date: derniereBougie.time,
      texte: `🤖 Bot 2 Prix (${pairePropre}) : ${resolus.length} tr (C:${tradesConnors.length} / S:${tradesSMC.length}) · WR ${winratePourcent}% · PF ${profitFactorNet} · Net ${eqR >= 0 ? '+' : ''}${eqR.toFixed(1)}R`,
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
      tradesConnors: tradesConnors.length,
      tradesSMC: tradesSMC.length,
    },
    primitives: { boites, lignes, labels },
  };
}

/**
 * Exécute Bot 2 — Portefeuille Prix pour le Studio Bot et génère un RapportPerformance complet.
 *
 * Exemple :
 * const rapport = executerSimulationBot2PortefeuillePrix(bougies, { paire: 'GBPUSD', capitalInitial: 10000 });
 */
export function executerSimulationBot2PortefeuillePrix(
  bougiesSource: Bougie[],
  options: {
    donneesM1?: Bougie[];
    paire?: string;
    timeframe?: string;
    capitalInitial?: number;
    risquePourcent?: number;
    spreadPips?: number;
    commissionPips?: number;
    parametresBot2?: ParametresBot2Portefeuille;
  } = {}
): RapportPerformance {
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const spreadPips = Math.max(0, Number(options.spreadPips ?? 1.0));
  const commissionPips = Math.max(0, Number(options.commissionPips ?? 0.0));
  const fraisTotalPips = Number((spreadPips + commissionPips).toFixed(2));

  const bougiesTravail =
    options.donneesM1 && options.donneesM1.length > 200
      ? agregerBougies(options.donneesM1, '4h')
      : bougiesSource;

  const res = calculerBot2PortefeuillePrix(bougiesTravail, {
    ...(options.parametresBot2 || {}),
    paireSymbole: options.paire || 'EURUSD',
    chartTimeframe: options.timeframe || '4h',
    spreadFraisPips: spreadPips,
    commissionPips,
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
  let sommeRBrut = 0;

  const tradesSimules: TradeBotSimule[] = [];
  const courbeEquity: Array<{ date: string; capital: number }> = [
    { date: String(bougiesTravail[0]?.time || new Date().toISOString()), capital: capitalInitial },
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
    botId: 'bot-2-portefeuille-prix',
    botNom: '🤖 Bot 2 — Portefeuille Prix (Connors D1 + SMC V2 Simple H4)',
    periode: {
      debut: String(bougiesTravail[0]?.time || ''),
      fin: String(bougiesTravail[bougiesTravail.length - 1]?.time || ''),
      totalBougies: bougiesTravail.length,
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
