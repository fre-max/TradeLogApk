/**
 * ==============================================================================
 * 🛡️ ORDER BLOCKS PROTÉGÉS PAR VAGUE DE STRUCTURE (V1 vs V2 vs V3+)
 * ==============================================================================
 * Indicateur conçu pour tester une hypothèse SMC précise :
 * « Les Order Blocks situés dans la 1ère vague après un changement de structure
 * (CHoCH) sont-ils mieux protégés que ceux de la 2ème vague (1er BOS) ? »
 *
 * Fonctionnement linéaire :
 *  1️⃣ Détection chronologique de la structure (CHoCH ➔ Vague 1, 1er BOS ➔ Vague 2, etc.).
 *  2️⃣ Détection de tous les Order Blocks dans la jambe [Origine ➔ Cassure] (Option B),
 *     avec option de n'afficher que l'OB extrême ou tous les OB.
 *  3️⃣ Évaluation structurelle pure de chaque OB (Option A) :
 *       • PROTÉGÉ ✅ : le prix touche l'OB puis repart casser le sommet/creux de la
 *         vague en clôture SANS avoir clôturé au-delà de l'OB.
 *       • CASSÉ ❌   : le prix clôture au-delà de la borne extrême de l'OB.
 *  4️⃣ Statistiques par vague (`Vague 1`, `Vague 2`, `Vague 3+`) et filtre visuel
 *     externe pour afficher V1 seule, V2 seule, V1 & V2, ou toutes les vagues.
 * ==============================================================================
 */

import type { Bougie } from '@/lib/chartDataHelper';
import {
  calculerImpactFraisCourtier,
  calculerMediane,
  calculerResultatRNetApresFrais,
  evaluerAlerteFraisStrategie,
} from '@/lib/brokerFees';
import type {
  VisualBox,
  VisualLabel,
  VisualLine,
  VisualPrimitives,
} from '@/types/indicatorScript';

// ─── 📊 Types & Interfaces ────────────────────────────────────────────────────

export type FiltreVagueOB =
  | 'TOUTES'
  | 'VAGUE_1'
  | 'VAGUE_2'
  | 'VAGUES_1_ET_2'
  | 'VAGUE_3_PLUS';

export type ModeSelectionOBVague = 'TOUS' | 'EXTREME_SEUL';
export type ModeInvalidationOB = 'MECHE_SL_REEL' | 'CLOTURE';
export type StatutProtectionOB = 'NON_TOUCHE' | 'EN_COURS' | 'PROTEGE' | 'CASSE' | 'BREAKEVEN';
export type ModeDelaiMaturation = 'AUTO_UT' | 'MANUEL' | 'AUCUN';
export type ZoneFibonacciOB =
  | 'PREMIUM_SUP_50'
  | 'DISCOUNT_50_62'
  | 'OTE_62_79'
  | 'EXTREME_79_100';
export type RaisonSortieGuerre =
  | 'TP_ATTEINT'
  | 'SL_INITIAL'
  | 'SL_REDUIT_MOITIE'
  | 'BREAKEVEN_65PCT'
  | 'RETRAITE_CHOCH_INVERSE'
  | 'SORTIE_ENLISEMENT_OB';

/**
 * Paramètres externes configurables de l'indicateur
 */
export interface ParametresOrderBlocksVagues {
  chartTimeframe?: string;                   // UT active du graphique ('15m', '1h', '4h', '1d') pour adapter les délais
  filtreVague?: FiltreVagueOB;              // Quelle vague afficher sur le graphique (défaut: 'TOUTES')
  modeSelectionOB?: ModeSelectionOBVague;    // 'EXTREME_SEUL' (défaut recommandé) ou 'TOUS'
  modeInvalidationOB?: ModeInvalidationOB;   // 'MECHE_SL_REEL' (traversée SL broker, défaut) ou 'CLOTURE' (clôture au-delà)
  swingLength?: number;                      // Bougies à gauche/droite pour valider un pivot structurel (défaut: 5)
  exigerFVG?: boolean;                       // Ne retenir que les OB ayant créé un FVG (défaut: false)
  exigerSweepLiquiditeAvant?: boolean;       // Filtre cœur : l'origine / OB doit balayer un pivot intact précédent (défaut: true)
  exigerInducementDevantOB?: boolean;        // Optionnel : exige un inducement balayé juste devant l'OB (défaut: false)
  exigerAlignementTendanceFond?: boolean;    // Optionnel : exige que le cours soit aligné avec l'EMA de tendance (défaut: false)
  rejeterOBZonePremium?: boolean;            // Rejette les OB situés au-dessus de 50 % de la jambe (zone Premium perdante)
  activerPlanDeGuerre?: boolean;             // Active les règles Avant + Pendant la guerre (Maturation UT, Survie, R:R, BE 65%, CHoCH inverse)
  modeDelaiMaturation?: ModeDelaiMaturation; // 'AUTO_UT' (adapté au timeframe), 'MANUEL' ou 'AUCUN'
  delaiMaturationMinBougies?: number;        // Délai min (en bougies) utilisé en mode 'MANUEL' (défaut: 18)
  delaiExpirationMaxBougies?: number;        // Expiration max d'un OB en bougies en mode 'MANUEL' (0 = illimité ; auto: M15=96b, H1=500b, H4=0)
  bougiesSurvieApresTouche?: number;         // Bougies de survie après contact avant entrée (défaut: 2 en Swing, 0 en <= M15 auto)
  rrMinimumEntree?: number;                  // Ratio R:R potentiel minimum exigé à l'entrée (défaut: 2.0)
  activerBreakeven65Pct?: boolean;           // Passe le SL à Breakeven à 65 % du chemin vers le TP (défaut: true)
  reduireSlMoitieApresBougies?: number;      // Remonte le SL à -0.5R après N bougies sans TP (défaut: 18 en Swing, 0 en <= M15 auto)
  sortirSurChochInverse?: boolean;           // Clôture la position si un CHoCH opposé se confirme (défaut: false)
  rejeterEnlisementAvantEntree?: boolean;    // Refuse l'entrée si trop de bougies de survie restent clôturées dans l'OB (défaut: true)
  maxCloturesDansOBAvantEntree?: number;     // Maximum autorisé de bougies clôturées dans l'OB avant d'entrer (défaut: 2 sur 3)
  maxCloturesDansOBPendantGuerre?: number;  // Sortie d'urgence si N bougies clôturent dans l'OB avant Breakeven (défaut: 6 en Swing, 0 = off)
  margeStopLossPct?: number;                 // Coussin en % de la hauteur de l'OB ajouté au-delà du bord pour le Stop Loss (défaut: 10 = 110 %)
  spreadFraisPips?: number;                  // Frais courtier réalistes (spread + commission) en pips déduits de chaque trade (défaut catalogue: 1.0)
  paireSymbole?: string;                     // Symbole optionnel (ex: 'EURUSD', 'USDJPY', 'XAUUSD') pour calibrer la taille exacte du pip
  afficherReperesGuerre?: boolean;           // Trace les lignes TP, BE 65% et SL -0.5R sur les OB actifs/en attente
  periodeEMATendance?: number;               // Période de l'EMA de tendance (défaut: 200)
  lookbackSweepBougies?: number;             // Fenêtre amont pour chercher la liquidité balayée (défaut: 100)
  afficherNiveauSweep?: boolean;             // Trace une fine ligne sur le niveau de liquidité balayé avant l'OB (défaut: true)
  afficherStructure?: boolean;               // Tracer les lignes CHoCH / BOS sur le graphique (défaut: true)
  afficherBandeauStats?: boolean;            // Afficher un badge de stats V1 vs V2 sur la dernière bougie (défaut: true)
  masquerOBCasses?: boolean;                 // Masquer les boîtes d'OB déjà cassés (défaut: false pour l'audit)
  masquerOBProteges?: boolean;               // Masquer les boîtes d'OB déjà terminés/protégés (défaut: false)
  maxLookbackBougies?: number;               // Nombre max de bougies analysées depuis la fin (défaut: 600)
  modeVisuel?: 'EPURE' | 'COMPLET' | string;
}

/**
 * Vague structurelle délimitée par son origine (creux/sommet) et sa cassure (CHoCH ou BOS)
 */
export interface CassureVagueStructure {
  id: string;
  type: 'CHoCH' | 'BOS';
  direction: 1 | -1; // +1 Haussier, -1 Baissier
  numeroVague: number; // 1 = CHoCH, 2 = 1er BOS, 3+ = continuations suivantes
  indexOrigine: number;
  prixOrigine: number;
  tempsOrigine: number | string;
  indexNiveauCasse: number;
  prixCassure: number;
  indexCassure: number;
  tempsCassure: number | string;
}

/**
 * Order Block détecté dans une vague, avec son verdict structurel (Protégé vs Cassé)
 */
export interface OrderBlockVague {
  id: string;
  vagueId: string;
  typeCassure: 'CHoCH' | 'BOS';
  numeroVague: number;
  direction: 1 | -1;
  index: number;
  temps: number | string;
  haut: number;
  bas: number;
  estOBExtreme: boolean;
  aUnFVG: boolean;
  nbOBDansVague: number;            // Nombre total d'OB détectés dans la jambe (1 vs >= 2)
  estRetesteAvantBOS: boolean;      // True si déjà touché sans casser le SL avant la cassure BOS/CHoCH
  profondeurFiboPct: number;        // Retracement en % entre prixObjectifBOS (0%) et prixOrigine (100%)
  zoneFibonacci: ZoneFibonacciOB;   // Tranche Fibonacci de l'OB
  statut: StatutProtectionOB;
  estTouche: boolean;
  indexTouche?: number;
  tempsTouche?: number | string;
  prixObjectifBOS: number;
  indexResolution?: number;
  tempsResolution?: number | string;
  prixEntree?: number;              // Prix d'entrée réel (bord proximal ou clôture après survie)
  prixSLInitial?: number;
  prixBreakeven65Pct?: number;      // Niveau de prix correspondant à 65 % du trajet vers TP
  prixSlMoitie?: number;            // Niveau du Stop Loss resserré à -0.5R
  rrInitial?: number;               // R:R potentiel net calculé à l'entrée (après frais courtier si activés)
  resultatR?: number;               // Résultat final réalisé en R (+R, 0, -0.5, -1, net des frais courtier)
  coutFraisEnR?: number;            // Coût des frais courtier (spread + commission) en fraction de R
  tailleStopLossPips?: number;      // Taille du Stop Loss initial en pips
  raisonSortie?: RaisonSortieGuerre;
  dureeMaturationBougies?: number;  // Bougies écoulées entre la cassure BOS et le 1er contact
  aSweepLiquiditeAvant: boolean;
  prixLiquiditeBalayee?: number;
  tempsLiquiditeBalayee?: number | string;
  aInducementDevant: boolean;
  prixInducement?: number;
  aligneTendanceFond: boolean;
}

export type CandidatOrderBlockVague = Omit<
  OrderBlockVague,
  | 'profondeurFiboPct'
  | 'zoneFibonacci'
  | 'statut'
  | 'estTouche'
  | 'indexTouche'
  | 'tempsTouche'
  | 'prixObjectifBOS'
  | 'indexResolution'
  | 'tempsResolution'
  | 'prixEntree'
  | 'prixSLInitial'
  | 'prixBreakeven65Pct'
  | 'prixSlMoitie'
  | 'rrInitial'
  | 'resultatR'
  | 'coutFraisEnR'
  | 'tailleStopLossPips'
  | 'raisonSortie'
  | 'dureeMaturationBougies'
  | 'aSweepLiquiditeAvant'
  | 'prixLiquiditeBalayee'
  | 'tempsLiquiditeBalayee'
  | 'aInducementDevant'
  | 'prixInducement'
  | 'aligneTendanceFond'
>;

/**
 * Compteurs statistiques pour une vague donnée (incluant Winrate + R:R)
 */
export interface StatsVagueOB {
  totalOB: number;
  nonTouches: number;
  enCours: number;
  touches: number; // proteges + casses + breakevens + enCours
  proteges: number;
  casses: number;
  breakevens: number;
  tauxProtectionPourcent: number; // proteges / (proteges + casses + breakevens) * 100
  rrMoyen: number;                // Moyenne des R réalisés sur les trades PROTEGE
  profitFactor: number;           // Somme des gains R / Somme absolue des pertes R
  totalR: number;                 // Somme nette en R sur les trades résolus
}

export interface ResultatOrderBlocksVagues {
  vagues: CassureVagueStructure[];
  orderBlocks: OrderBlockVague[];
  orderBlocksAffiches: OrderBlockVague[];
  statistiquesParVague: {
    vague1: StatsVagueOB;
    vague2: StatsVagueOB;
    vague3Plus: StatsVagueOB;
    global: StatsVagueOB;
  };
  primitives: VisualPrimitives;
}

// ─── 📐 1. Détection des Vagues de Structure (CHoCH = V1, BOS = V2, V3...) ──

/**
 * Détecte chronologiquement les cassures de structure en clôture (sans fuite future) :
 *  - Un renversement (`CHoCH`) démarre toujours une **Vague 1**.
 *  - Chaque continuation dans le même sens (`BOS`) incrémente (`Vague 2`, `Vague 3`...).
 *
 * Exemple :
 * const vagues = detecterVaguesStructure(bougies, 5);
 * console.log(vagues.filter(v => v.numeroVague === 1).length); // Nb de Vagues 1
 */
export function detecterVaguesStructure(
  bougies: Bougie[],
  swingLength = 5
): CassureVagueStructure[] {
  const L = Math.max(2, Math.min(20, Math.round(swingLength)));
  if (!bougies || bougies.length < L * 2 + 2) return [];

  const vagues: CassureVagueStructure[] = [];
  let tendance: 0 | 1 | -1 = 0;
  let numeroVague = 0;

  let dernierSwingHigh: { index: number; prix: number; utilise: boolean } | null = null;
  let dernierSwingLow: { index: number; prix: number; utilise: boolean } | null = null;

  for (let i = L * 2; i < bougies.length; i++) {
    // 1️⃣ Confirmation stricte du pivot situé à (i - L) sans regarder après i
    const p = i - L;
    const basP = bougies[p].low;
    const hautP = bougies[p].high;
    let estCreux = true;
    let estSommet = true;

    for (let k = p - L; k <= p + L; k++) {
      if (k === p) continue;
      if (bougies[k].low <= basP) estCreux = false;
      if (bougies[k].high >= hautP) estSommet = false;
      if (!estCreux && !estSommet) break;
    }

    if (estSommet) {
      dernierSwingHigh = { index: p, prix: hautP, utilise: false };
    }
    if (estCreux) {
      dernierSwingLow = { index: p, prix: basP, utilise: false };
    }

    const b = bougies[i];

    // 2️⃣ Cassure haussière en clôture au-dessus du dernier sommet intact
    if (dernierSwingHigh && !dernierSwingHigh.utilise && b.close > dernierSwingHigh.prix) {
      // L'origine de la jambe haussière est le point le plus bas entre le sommet cassé et la bougie i-1
      let indexOrigine: number = dernierSwingHigh.index;
      let prixOrigine: number = bougies[indexOrigine].low;
      for (let k = dernierSwingHigh.index; k < i; k++) {
        if (bougies[k].low < prixOrigine) {
          prixOrigine = bougies[k].low;
          indexOrigine = k;
        }
      }

      const type: 'CHoCH' | 'BOS' = tendance === 1 ? 'BOS' : 'CHoCH';
      numeroVague = type === 'CHoCH' ? 1 : numeroVague + 1;
      tendance = 1;

      vagues.push({
        id: `vague-${i}-H`,
        type,
        direction: 1,
        numeroVague,
        indexOrigine,
        prixOrigine,
        tempsOrigine: bougies[indexOrigine].time,
        indexNiveauCasse: dernierSwingHigh.index,
        prixCassure: dernierSwingHigh.prix,
        indexCassure: i,
        tempsCassure: b.time,
      });

      dernierSwingHigh.utilise = true;
      // Met à jour le plancher structurel sur le creux d'origine s'il est plus récent
      if (!dernierSwingLow || indexOrigine > dernierSwingLow.index) {
        dernierSwingLow = { index: indexOrigine, prix: prixOrigine, utilise: false };
      }
      continue;
    }

    // 3️⃣ Cassure baissière en clôture sous le dernier creux intact
    if (dernierSwingLow && !dernierSwingLow.utilise && b.close < dernierSwingLow.prix) {
      // L'origine de la jambe baissière est le point le plus haut entre le creux cassé et la bougie i-1
      let indexOrigine: number = dernierSwingLow.index;
      let prixOrigine: number = bougies[indexOrigine].high;
      for (let k = dernierSwingLow.index; k < i; k++) {
        if (bougies[k].high > prixOrigine) {
          prixOrigine = bougies[k].high;
          indexOrigine = k;
        }
      }

      const type: 'CHoCH' | 'BOS' = tendance === -1 ? 'BOS' : 'CHoCH';
      numeroVague = type === 'CHoCH' ? 1 : numeroVague + 1;
      tendance = -1;

      vagues.push({
        id: `vague-${i}-B`,
        type,
        direction: -1,
        numeroVague,
        indexOrigine,
        prixOrigine,
        tempsOrigine: bougies[indexOrigine].time,
        indexNiveauCasse: dernierSwingLow.index,
        prixCassure: dernierSwingLow.prix,
        indexCassure: i,
        tempsCassure: b.time,
      });

      dernierSwingLow.utilise = true;
      if (!dernierSwingHigh || indexOrigine > dernierSwingHigh.index) {
        dernierSwingHigh = { index: indexOrigine, prix: prixOrigine, utilise: false };
      }
    }
  }

  return vagues;
}

// ─── 🧱 2. Détection des Order Blocks dans la Jambe [Origine ➔ Cassure] ─────

/**
 * Détecte les Order Blocks à l'intérieur d'une vague donnée (Option B : tous les OB
 * de la jambe par défaut, ou l'OB extrême seul si demandé).
 *
 * Exemple :
 * const obs = detecterOrderBlocksDansVague(bougies, vague, { modeSelectionOB: 'TOUS' });
 */
export function detecterOrderBlocksDansVague(
  bougies: Bougie[],
  vague: CassureVagueStructure,
  options: {
    modeSelectionOB?: ModeSelectionOBVague;
    exigerFVG?: boolean;
  } = {}
): CandidatOrderBlockVague[] {
  // Par défaut, on retient l'OB extrême seul (validé sur 78 années-paires comme meilleur rang)
  const modeSelection = options.modeSelectionOB || 'EXTREME_SEUL';
  const exigerFVG = Boolean(options.exigerFVG ?? false);
  const estAchat = vague.direction === 1;

  const debut = Math.max(0, vague.indexOrigine);
  const fin = Math.min(bougies.length - 2, vague.indexCassure - 1);
  if (debut > fin) return [];

  const trouves: Array<{
    index: number;
    haut: number;
    bas: number;
    aUnFVG: boolean;
    confirmIdx: number;
    dejaCasseAvantBOS: boolean;
    estRetesteAvantBOS: boolean;
  }> = [];

  for (let j = debut; j <= fin; j++) {
    const bOB = bougies[j];
    const bImp1 = bougies[j + 1];
    const bImp2 = j + 2 < bougies.length ? bougies[j + 2] : undefined;
    if (!bOB || !bImp1) continue;

    if (estAchat) {
      const estBougieBaisse = bOB.close < bOB.open;
      const imp1Valide = bImp1.close > bOB.high && bImp1.close > bImp1.open;
      const imp2Valide = Boolean(bImp2 && bImp2.close > bOB.high && bImp2.close > bImp2.open);
      if (!estBougieBaisse || (!imp1Valide && !imp2Valide)) continue;

      const aUnFVG = Boolean(bImp2 && bImp2.low > bOB.high);
      if (exigerFVG && !aUnFVG) continue;

      const confirmIdx = Math.min(vague.indexCassure, imp1Valide ? j + 1 : j + 2);
      trouves.push({
        index: j,
        haut: bOB.high,
        bas: bOB.low,
        aUnFVG,
        confirmIdx,
        dejaCasseAvantBOS: false,
        estRetesteAvantBOS: false,
      });
    } else {
      const estBougieHausse = bOB.close > bOB.open;
      const imp1Valide = bImp1.close < bOB.low && bImp1.close < bImp1.open;
      const imp2Valide = Boolean(bImp2 && bImp2.close < bOB.low && bImp2.close < bImp2.open);
      if (!estBougieHausse || (!imp1Valide && !imp2Valide)) continue;

      const aUnFVG = Boolean(bImp2 && bImp2.high < bOB.low);
      if (exigerFVG && !aUnFVG) continue;

      const confirmIdx = Math.min(vague.indexCassure, imp1Valide ? j + 1 : j + 2);
      trouves.push({
        index: j,
        haut: bOB.high,
        bas: bOB.low,
        aUnFVG,
        confirmIdx,
        dejaCasseAvantBOS: false,
        estRetesteAvantBOS: false,
      });
    }
  }

  // Fallback propre sur la bougie d'origine si la jambe ne contient pas de bougie opposée classique
  if (trouves.length === 0 && !exigerFVG) {
    const bOrig = bougies[debut];
    if (bOrig) {
      trouves.push({
        index: debut,
        haut: bOrig.high,
        bas: bOrig.low,
        aUnFVG: false,
        confirmIdx: Math.min(vague.indexCassure, debut + 1),
        dejaCasseAvantBOS: false,
        estRetesteAvantBOS: false,
      });
    }
  }

  if (trouves.length === 0) return [];

  // Vérifie pour chaque OB s'il a été re-testé (signe de défense) ou cassé avant même le BOS
  const nbOBDansVague = trouves.length;
  for (const item of trouves) {
    for (let m = item.confirmIdx + 1; m <= vague.indexCassure; m++) {
      const bm = bougies[m];
      if (!bm) continue;
      if (estAchat ? bm.low <= item.bas : bm.high >= item.haut) {
        item.dejaCasseAvantBOS = true;
        item.estRetesteAvantBOS = true;
        break;
      }
      if (estAchat ? bm.low <= item.haut : bm.high >= item.bas) {
        item.estRetesteAvantBOS = true;
      }
    }
  }

  // En mode EXTREME_SEUL : uniquement le tout premier OB depuis l'origine ;
  // en mode TOUS : on conserve l'extrême + les OB intermédiaires encore intacts au moment du BOS
  const retenus =
    modeSelection === 'EXTREME_SEUL'
      ? [{ item: trouves[0], estExtreme: true }]
      : trouves
          .map((item, idx) => ({ item, estExtreme: idx === 0 }))
          .filter((entry) => entry.estExtreme || !entry.item.dejaCasseAvantBOS);

  return retenus.map(({ item, estExtreme }) => ({
    id: `${vague.id}-ob-${item.index}`,
    vagueId: vague.id,
    typeCassure: vague.type,
    numeroVague: vague.numeroVague,
    direction: vague.direction,
    index: item.index,
    temps: bougies[item.index].time,
    haut: item.haut,
    bas: item.bas,
    estOBExtreme: estExtreme,
    aUnFVG: item.aUnFVG,
    nbOBDansVague,
    estRetesteAvantBOS: item.estRetesteAvantBOS && !item.dejaCasseAvantBOS,
  }));
}

// ─── 🧪 3. Évaluation Structurelle Pure de la Protection (Option A) ──────────

/**
 * Évalue le sort réel de l'Order Block après la cassure de la vague :
 *  - On mémorise le sommet (en Achat) ou creux (en Vente) atteint avant le retour (`prixObjectifBOS`).
 *  - Si une bougie clôture au-delà de l'OB (`close < bas` en Achat / `close > haut` en Vente) ➔ `CASSE`.
 *  - Si le prix touche l'OB puis repart clôturer au-delà de `prixObjectifBOS` sans casser l'OB ➔ `PROTEGE`.
 *
 * Exemple :
 * const verdict = evaluerProtectionOBStructure(bougies, obCandidat, vague);
 */
export function evaluerProtectionOBStructure(
  bougies: Bougie[],
  ob: CandidatOrderBlockVague,
  vague: CassureVagueStructure,
  modeInvalidation: ModeInvalidationOB = 'MECHE_SL_REEL',
  margeStopLossPct = 0
): OrderBlockVague {
  const contexteParDefaut = {
    aSweepLiquiditeAvant: false,
    aInducementDevant: false,
    aligneTendanceFond: false,
  };
  const estModeSLReel = modeInvalidation !== 'CLOTURE';
  const estAchat = ob.direction === 1;
  const hauteurOB = Math.max(0, ob.haut - ob.bas);
  // Ajoute le coussin de sécurité (ex: 10 % de la hauteur de l'OB) au-delà du bord distal pour éviter les chasses aux mèches
  const coussinSL = (Math.max(0, margeStopLossPct) / 100) * hauteurOB;
  const entreeInitiale = estAchat ? ob.haut : ob.bas;
  const slInitial = estAchat ? ob.bas - coussinSL : ob.haut + coussinSL;
  const risqueInitial = Math.abs(entreeInitiale - slInitial);

  const bCassure = bougies[vague.indexCassure];
  let prixObjectifBOS = estAchat
    ? Math.max(vague.prixCassure, bCassure ? bCassure.high : vague.prixCassure)
    : Math.min(vague.prixCassure, bCassure ? bCassure.low : vague.prixCassure);

  let estTouche = false;
  let indexTouche: number | undefined;
  let tempsTouche: number | string | undefined;

  for (let k = vague.indexCassure + 1; k < bougies.length; k++) {
    const b = bougies[k];
    if (!b) continue;

    // 1. Invalidation : par défaut dès que la mèche traverse le Stop Loss (avec coussin éventuel),
    // ou uniquement en clôture si l'utilisateur choisit le mode CLOTURE
    const casseOB = estModeSLReel
      ? estAchat
        ? b.low <= slInitial
        : b.high >= slInitial
      : estAchat
        ? b.close < slInitial
        : b.close > slInitial;

    if (casseOB) {
      const idxContact = indexTouche ?? k;
      const fibo = calculerZoneFibonacciOB(estAchat, vague.prixOrigine, prixObjectifBOS, entreeInitiale);
      const rrInitial =
        risqueInitial > 1e-9 ? Number((Math.abs(prixObjectifBOS - entreeInitiale) / risqueInitial).toFixed(2)) : 0;
      return {
        ...ob,
        ...contexteParDefaut,
        ...fibo,
        statut: 'CASSE',
        estTouche: true,
        indexTouche: idxContact,
        tempsTouche: tempsTouche ?? b.time,
        prixObjectifBOS,
        indexResolution: k,
        tempsResolution: b.time,
        prixEntree: entreeInitiale,
        prixSLInitial: slInitial,
        rrInitial,
        resultatR: -1,
        raisonSortie: 'SL_INITIAL',
        dureeMaturationBougies: idxContact - vague.indexCassure,
      };
    }

    // 2. Détection de l'entrée/touche du prix dans la zone de l'OB
    if (!estTouche) {
      const toucheZone = estAchat ? b.low <= ob.haut : b.high >= ob.bas;
      if (toucheZone) {
        estTouche = true;
        indexTouche = k;
        tempsTouche = b.time;
      } else {
        // Tant que le prix n'est pas revenu dans l'OB, l'objectif à casser pour prouver le rebond continue de monter/descendre
        if (estAchat && b.high > prixObjectifBOS) prixObjectifBOS = b.high;
        if (!estAchat && b.low < prixObjectifBOS) prixObjectifBOS = b.low;
      }
      continue;
    }

    // 3. Après touche dans l'OB : objectif atteint (sur mèche en mode SL réel, ou en clôture sinon) ➔ PROTÉGÉ !
    const objectifAtteint = estModeSLReel
      ? estAchat
        ? b.high >= prixObjectifBOS
        : b.low <= prixObjectifBOS
      : estAchat
        ? b.close > prixObjectifBOS
        : b.close < prixObjectifBOS;

    if (objectifAtteint) {
      const fibo = calculerZoneFibonacciOB(estAchat, vague.prixOrigine, prixObjectifBOS, entreeInitiale);
      const rrRealise =
        risqueInitial > 1e-9 ? Number((Math.abs(prixObjectifBOS - entreeInitiale) / risqueInitial).toFixed(2)) : 0;
      return {
        ...ob,
        ...contexteParDefaut,
        ...fibo,
        statut: 'PROTEGE',
        estTouche: true,
        indexTouche,
        tempsTouche,
        prixObjectifBOS,
        indexResolution: k,
        tempsResolution: b.time,
        prixEntree: entreeInitiale,
        prixSLInitial: slInitial,
        rrInitial: rrRealise,
        resultatR: rrRealise,
        raisonSortie: 'TP_ATTEINT',
        dureeMaturationBougies: (indexTouche ?? k) - vague.indexCassure,
      };
    }
  }

  const fibo = calculerZoneFibonacciOB(estAchat, vague.prixOrigine, prixObjectifBOS, entreeInitiale);
  const rrInitial =
    risqueInitial > 1e-9 ? Number((Math.abs(prixObjectifBOS - entreeInitiale) / risqueInitial).toFixed(2)) : 0;

  return {
    ...ob,
    ...contexteParDefaut,
    ...fibo,
    statut: estTouche ? 'EN_COURS' : 'NON_TOUCHE',
    estTouche,
    indexTouche,
    tempsTouche,
    prixObjectifBOS,
    prixEntree: entreeInitiale,
    prixSLInitial: slInitial,
    rrInitial,
    dureeMaturationBougies:
      (indexTouche ?? Math.max(vague.indexCassure, bougies.length - 1)) - vague.indexCassure,
  };
}

// ─── ⚔️ 3b. Utilitaires Plan de Guerre (Fibonacci, Délais UT, Gestion) ───────

/**
 * Classe la profondeur Fibonacci d'un Order Block dans sa jambe [Origine ➔ TP BOS] :
 * - 0 % = niveau du TP BOS ; 100 % = origine de la vague.
 * - Au-dessus de 50 % (profondeurFiboPct < 50) = Zone Premium (à éviter).
 *
 * Exemple :
 * const fibo = calculerZoneFibonacciOB(true, 1.00, 1.10, 1.03);
 * // fibo => { profondeurFiboPct: 70, zoneFibonacci: 'OTE_62_79' }
 */
export function calculerZoneFibonacciOB(
  estAchat: boolean,
  prixOrigine: number,
  prixObjectif: number,
  prixEntree: number
): { profondeurFiboPct: number; zoneFibonacci: ZoneFibonacciOB } {
  const amplitude = estAchat ? prixObjectif - prixOrigine : prixOrigine - prixObjectif;
  if (amplitude <= 1e-9) {
    return { profondeurFiboPct: 100, zoneFibonacci: 'EXTREME_79_100' };
  }

  const brut = ((estAchat ? prixObjectif - prixEntree : prixEntree - prixObjectif) / amplitude) * 100;
  const borne = Math.max(0, Math.min(100, brut));
  const profondeurFiboPct = Number(borne.toFixed(1));

  let zoneFibonacci: ZoneFibonacciOB = 'EXTREME_79_100';
  if (profondeurFiboPct < 50) zoneFibonacci = 'PREMIUM_SUP_50';
  else if (profondeurFiboPct < 61.8) zoneFibonacci = 'DISCOUNT_50_62';
  else if (profondeurFiboPct < 78.6) zoneFibonacci = 'OTE_62_79';

  return { profondeurFiboPct, zoneFibonacci };
}

function convertirTimestampEnSecondes(temps: number | string | undefined): number {
  if (typeof temps === 'number' && Number.isFinite(temps)) {
    return temps > 1e11 ? Math.round(temps / 1000) : temps;
  }
  if (typeof temps === 'string') {
    const ms = Date.parse(temps);
    return Number.isNaN(ms) ? 0 : Math.round(ms / 1000);
  }
  return 0;
}

/**
 * Détermine la durée d'une bougie en secondes depuis le timeframe fourni ou l'espacement médian des bougies.
 *
 * Exemple :
 * const pas = detecterPasTemporelSecondes(bougies, '4h'); // 14400
 */
export function detecterPasTemporelSecondes(
  bougies: Bougie[],
  chartTimeframe?: string
): number {
  if (chartTimeframe) {
    const tf = chartTimeframe.trim().toLowerCase();
    const tableTF: Record<string, number> = {
      '1m': 60,
      m1: 60,
      '5m': 300,
      m5: 300,
      '15m': 900,
      m15: 900,
      '30m': 1800,
      m30: 1800,
      '1h': 3600,
      h1: 3600,
      '4h': 14400,
      h4: 14400,
      '1d': 86400,
      d1: 86400,
      '1w': 604800,
      w1: 604800,
    };
    if (tableTF[tf]) return tableTF[tf];
  }

  const diffs: number[] = [];
  const limite = Math.min(bougies.length, 21);
  for (let i = 1; i < limite; i++) {
    const t1 = convertirTimestampEnSecondes(bougies[i - 1]?.time);
    const t2 = convertirTimestampEnSecondes(bougies[i]?.time);
    const d = t2 - t1;
    if (d > 0) diffs.push(d);
  }
  if (diffs.length === 0) return 14400;

  diffs.sort((a, b) => a - b);
  return diffs[Math.floor(diffs.length / 2)];
}

/**
 * Calcule automatiquement les délais de maturation, d'expiration et de gestion adaptés à l'UT (validés sur 78 ans).
 * - <= M15 : pas de délai min, mais expiration à 96 bougies (24h) pour éliminer les vieux OB perdants.
 * - M30 / H1 : fenêtre optimale 48 à 500 bougies (2 jours à 3 semaines).
 * - H4 / >= D1 : maturation minimale (18b / 24b) sans expiration forcée (0 = illimité).
 *
 * Exemple :
 * const delais = resoudreDelaisPlanDeGuerre(3600, { modeDelaiMaturation: 'AUTO_UT' });
 * // delais => { delaiMaturationBougies: 48, delaiExpirationMaxBougies: 500, bougiesSurvie: 2, bougiesReductionSL: 18 }
 */
export function resoudreDelaisPlanDeGuerre(
  pasSecondes: number,
  parametres: ParametresOrderBlocksVagues
): {
  delaiMaturationBougies: number;
  delaiExpirationMaxBougies: number;
  bougiesSurvie: number;
  bougiesReductionSL: number;
} {
  const mode: ModeDelaiMaturation = parametres.modeDelaiMaturation || 'AUTO_UT';
  const survieDefaut = Math.max(0, Math.round(Number(parametres.bougiesSurvieApresTouche ?? 2)));
  const reductionDefaut = Math.max(0, Math.round(Number(parametres.reduireSlMoitieApresBougies ?? 18)));

  if (mode === 'MANUEL') {
    return {
      delaiMaturationBougies: Math.max(0, Math.round(Number(parametres.delaiMaturationMinBougies ?? 18))),
      delaiExpirationMaxBougies: Math.max(0, Math.round(Number(parametres.delaiExpirationMaxBougies ?? 0))),
      bougiesSurvie: survieDefaut,
      bougiesReductionSL: reductionDefaut,
    };
  }

  if (mode === 'AUCUN') {
    return {
      delaiMaturationBougies: 0,
      delaiExpirationMaxBougies: 0,
      bougiesSurvie: survieDefaut,
      bougiesReductionSL: reductionDefaut,
    };
  }

  // Mode AUTO_UT : proportionnel à l'UT du graphique (calibré sur 78 années-paires)
  if (pasSecondes <= 900) {
    // Intraday <= M15 : pas de maturation min, mais expiration au bout de 96 bougies (24 heures)
    return { delaiMaturationBougies: 0, delaiExpirationMaxBougies: 96, bougiesSurvie: 0, bougiesReductionSL: 0 };
  }
  if (pasSecondes <= 3600) {
    // M30 / H1 : attendre 48 bougies (2 jours) et laisser expirer après 500 bougies (3 semaines)
    return {
      delaiMaturationBougies: 48,
      delaiExpirationMaxBougies: 500,
      bougiesSurvie: survieDefaut,
      bougiesReductionSL: reductionDefaut,
    };
  }
  if (pasSecondes <= 14400) {
    // H4 : 18 bougies (3 jours) de maturation, sans expiration forcée
    return {
      delaiMaturationBougies: 18,
      delaiExpirationMaxBougies: 0,
      bougiesSurvie: survieDefaut,
      bougiesReductionSL: reductionDefaut,
    };
  }
  // >= D1 : 24 bougies de maturation, sans expiration forcée
  return {
    delaiMaturationBougies: 24,
    delaiExpirationMaxBougies: 0,
    bougiesSurvie: survieDefaut,
    bougiesReductionSL: reductionDefaut,
  };
}

/**
 * Applique le Plan de Guerre complet (« Avant » + « Pendant ») sur un Order Block candidat.
 * - Avant la guerre : Maturation minimale, survie N bougies, rejet si enlisement 3/3 et R:R minimum.
 * - Pendant la guerre : Breakeven à 65 % du TP, sortie si enlisement prolongé (6 bougies dans l'OB),
 *   retrait optionnel sur CHoCH inverse, ou SL remonté à -0.5R.
 *
 * Exemple :
 * const verdict = evaluerPlanDeGuerreOB(
 *   bougies,
 *   obBase,
 *   vague,
 *   {
 *     delais,
 *     modeInvalidation: 'MECHE_SL_REEL',
 *     rrMinimumEntree: 2,
 *     activerBreakeven65Pct: true,
 *     sortirSurChochInverse: false,
 *     rejeterEnlisementAvantEntree: true,
 *     maxCloturesDansOBAvantEntree: 2,
 *     maxCloturesDansOBPendantGuerre: 6,
 *   },
 *   chochMap
 * );
 */
export function evaluerPlanDeGuerreOB(
  bougies: Bougie[],
  obBase: OrderBlockVague,
  vague: CassureVagueStructure,
  options: {
    delais: {
      delaiMaturationBougies: number;
      delaiExpirationMaxBougies?: number;
      bougiesSurvie: number;
      bougiesReductionSL: number;
    };
    modeInvalidation: ModeInvalidationOB;
    rrMinimumEntree: number;
    activerBreakeven65Pct: boolean;
    sortirSurChochInverse: boolean;
    rejeterEnlisementAvantEntree?: boolean;
    maxCloturesDansOBAvantEntree?: number;
    maxCloturesDansOBPendantGuerre?: number;
    margeStopLossPct?: number;
    spreadFraisPips?: number;
    paireSymbole?: string;
  },
  chochParIndex: Map<number, 1 | -1>
): { qualifie: boolean; ob?: OrderBlockVague } {
  const estAchat = vague.direction === 1;
  const estModeSLReel = options.modeInvalidation !== 'CLOTURE';
  const hauteurOB = Math.max(0, obBase.haut - obBase.bas);
  // Coussin de sécurité sous l'OB (en achat) ou au-dessus (en vente) pour protéger contre les balayages de mèches
  const coussinSL = (Math.max(0, Number(options.margeStopLossPct ?? 0)) / 100) * hauteurOB;
  const slInitial = estAchat ? obBase.bas - coussinSL : obBase.haut + coussinSL;
  const borneBasZone = Math.min(estAchat ? obBase.haut : obBase.bas, slInitial);
  const borneHautZone = Math.max(estAchat ? obBase.haut : obBase.bas, slInitial);
  const tp = obBase.prixObjectifBOS;

  const expirationMaxBougies = Math.max(
    0,
    Math.round(Number(options.delais.delaiExpirationMaxBougies ?? 0))
  );

  // 1️⃣ OB pas encore touché : on vérifie qu'il n'est pas déjà expiré, puis on expose ses futurs niveaux
  if (!obBase.estTouche || obBase.indexTouche === undefined) {
    const ageActuelBougies = Math.max(0, bougies.length - 1 - vague.indexCassure);
    if (expirationMaxBougies > 0 && ageActuelBougies > expirationMaxBougies) {
      return { qualifie: false };
    }
    const prixEntree = estAchat ? obBase.haut : obBase.bas;
    const risque = Math.abs(prixEntree - slInitial);
    const rrInitial = risque > 1e-9 ? Number((Math.abs(tp - prixEntree) / risque).toFixed(2)) : 0;
    const prixBreakeven65Pct = estAchat
      ? prixEntree + 0.65 * (tp - prixEntree)
      : prixEntree - 0.65 * (prixEntree - tp);
    const prixSlMoitie = estAchat ? prixEntree - 0.5 * risque : prixEntree + 0.5 * risque;

    return {
      qualifie: true,
      ob: {
        ...obBase,
        prixEntree,
        prixSLInitial: slInitial,
        prixBreakeven65Pct,
        prixSlMoitie,
        rrInitial,
        dureeMaturationBougies: ageActuelBougies,
      },
    };
  }

  // 2️⃣ AVANT LA GUERRE : Vérification de la fenêtre d'âge [maturation min .. expiration max]
  const indexTouche = obBase.indexTouche;
  const dureeMaturation = indexTouche - vague.indexCassure;
  if (dureeMaturation < options.delais.delaiMaturationBougies) {
    return { qualifie: false };
  }
  if (expirationMaxBougies > 0 && dureeMaturation > expirationMaxBougies) {
    return { qualifie: false };
  }

  const { bougiesSurvie, bougiesReductionSL } = options.delais;
  let indexEntree = indexTouche;
  let prixEntree = estAchat ? obBase.haut : obBase.bas;

  // 3️⃣ AVANT LA GUERRE : Vérification de survie N bougies après le contact de l'OB
  if (bougiesSurvie > 0) {
    const finFenetreSurvie = Math.min(bougies.length - 1, indexTouche + bougiesSurvie);
    for (let k = indexTouche; k <= finFenetreSurvie; k++) {
      const b = bougies[k];
      if (!b) continue;
      const casseSL = estModeSLReel
        ? estAchat
          ? b.low <= slInitial
          : b.high >= slInitial
        : estAchat
          ? b.close < slInitial
          : b.close > slInitial;
      if (casseSL) return { qualifie: false };

      if (k > indexTouche) {
        const tpDejaAtteint = estModeSLReel
          ? estAchat
            ? b.high >= tp
            : b.low <= tp
          : estAchat
            ? b.close > tp
            : b.close < tp;
        if (tpDejaAtteint) return { qualifie: false };
      }
    }

    // Fenêtre de survie encore en cours sur les bougies actuelles du graphique
    if (indexTouche + bougiesSurvie >= bougies.length) {
      return {
        qualifie: true,
        ob: {
          ...obBase,
          statut: 'EN_COURS',
          prixEntree,
          prixSLInitial: slInitial,
          dureeMaturationBougies: dureeMaturation,
        },
      };
    }

    indexEntree = indexTouche + bougiesSurvie;
    prixEntree = bougies[indexEntree].close;

    // Anti-enlisement Avant la guerre : refuse d'entrer si le prix reste scotché en clôture dans l'OB (ex: 3 bougies sur 3)
    if (
      options.rejeterEnlisementAvantEntree &&
      options.maxCloturesDansOBAvantEntree !== undefined
    ) {
      let nbCloturesSurvieDansOB = 0;
      for (let k = indexTouche; k <= indexEntree; k++) {
        const bSurvie = bougies[k];
        if (bSurvie && bSurvie.close >= borneBasZone && bSurvie.close <= borneHautZone) {
          nbCloturesSurvieDansOB++;
        }
      }
      if (nbCloturesSurvieDansOB > options.maxCloturesDansOBAvantEntree) {
        return { qualifie: false };
      }
    }
  }

  // 4️⃣ AVANT LA GUERRE : Validation géométrique & R:R potentiel minimum (défaut >= 2.0)
  const risque = Math.abs(prixEntree - slInitial);
  if (risque <= 1e-9) return { qualifie: false };
  if (estAchat ? !(prixEntree > slInitial && tp > prixEntree) : !(prixEntree < slInitial && tp < prixEntree)) {
    return { qualifie: false };
  }

  const rrBrut = Math.abs(tp - prixEntree) / risque;
  const spreadFraisPips = Math.max(0, Number(options.spreadFraisPips ?? 0));
  const impactFrais =
    spreadFraisPips > 0
      ? calculerImpactFraisCourtier({
          prixEntree,
          stopLoss: slInitial,
          takeProfit: tp,
          direction: estAchat ? 'long' : 'short',
          paire: options.paireSymbole,
          spreadPips: spreadFraisPips,
        })
      : null;
  const coutFraisEnR = impactFrais?.coutFraisEnR ?? 0;
  const tailleStopLossPips = impactFrais?.tailleStopLossPips;
  const rrNet = Math.max(0, rrBrut - coutFraisEnR);

  if (rrNet < options.rrMinimumEntree || rrBrut > 50) {
    return { qualifie: false };
  }

  const rrInitial = Number(rrNet.toFixed(2));
  const prixBreakeven65Pct = estAchat
    ? prixEntree + 0.65 * (tp - prixEntree)
    : prixEntree - 0.65 * (prixEntree - tp);
  const prixSlMoitie = estAchat ? prixEntree - 0.5 * risque : prixEntree + 0.5 * risque;

  // Cas M15 (bougiesSurvie === 0) où la bougie de touche traverse déjà le SL immédiatement
  if (bougiesSurvie === 0 && obBase.statut === 'CASSE' && obBase.indexResolution === indexTouche) {
    return {
      qualifie: true,
      ob: {
        ...obBase,
        prixEntree,
        prixSLInitial: slInitial,
        prixBreakeven65Pct,
        prixSlMoitie,
        rrInitial,
        resultatR: calculerResultatRNetApresFrais(-1, coutFraisEnR),
        coutFraisEnR,
        tailleStopLossPips,
        raisonSortie: 'SL_INITIAL',
        dureeMaturationBougies: dureeMaturation,
      },
    };
  }

  // 5️⃣ PENDANT LA GUERRE : Simulation bougie par bougie après l'entrée
  let slCourant = slInitial;
  let raisonSlCourant: RaisonSortieGuerre = 'SL_INITIAL';
  const maxCloturesPendantGuerre = Math.max(
    0,
    Math.round(Number(options.maxCloturesDansOBPendantGuerre ?? 0))
  );

  // Compte déjà les clôtures dans la zone OB (+ coussin) observées entre le contact et l'entrée
  let cloturesDansOBCumulees = 0;
  for (let k = indexTouche; k <= indexEntree; k++) {
    const bObs = bougies[k];
    if (bObs && bObs.close >= borneBasZone && bObs.close <= borneHautZone) {
      cloturesDansOBCumulees++;
    }
  }

  for (let k = indexEntree + 1; k < bougies.length; k++) {
    const b = bougies[k];
    if (!b) continue;

    // Priorité conservatrice au SL courant sur une même bougie
    const slTouche = estModeSLReel
      ? estAchat
        ? b.low <= slCourant
        : b.high >= slCourant
      : estAchat
        ? b.close < slCourant
        : b.close > slCourant;

    if (slTouche) {
      let resultatRBrut = -1;
      let statutFinal: StatutProtectionOB = 'CASSE';
      if (raisonSlCourant === 'BREAKEVEN_65PCT') {
        resultatRBrut = 0;
        statutFinal = 'BREAKEVEN';
      } else if (raisonSlCourant === 'SL_REDUIT_MOITIE') {
        resultatRBrut = -0.5;
        statutFinal = 'CASSE';
      }
      const resultatR = calculerResultatRNetApresFrais(resultatRBrut, coutFraisEnR);
      return {
        qualifie: true,
        ob: {
          ...obBase,
          statut: statutFinal,
          estTouche: true,
          indexResolution: k,
          tempsResolution: b.time,
          prixEntree,
          prixSLInitial: slInitial,
          prixBreakeven65Pct,
          prixSlMoitie,
          rrInitial,
          resultatR,
          coutFraisEnR,
          tailleStopLossPips,
          raisonSortie: raisonSlCourant,
          dureeMaturationBougies: dureeMaturation,
        },
      };
    }

    // Objectif TP BOS atteint
    const tpAtteint = estModeSLReel
      ? estAchat
        ? b.high >= tp
        : b.low <= tp
      : estAchat
        ? b.close > tp
        : b.close < tp;

    if (tpAtteint) {
      return {
        qualifie: true,
        ob: {
          ...obBase,
          statut: 'PROTEGE',
          estTouche: true,
          indexResolution: k,
          tempsResolution: b.time,
          prixEntree,
          prixSLInitial: slInitial,
          prixBreakeven65Pct,
          prixSlMoitie,
          rrInitial,
          resultatR: rrInitial,
          coutFraisEnR,
          tailleStopLossPips,
          raisonSortie: 'TP_ATTEINT',
          dureeMaturationBougies: dureeMaturation,
        },
      };
    }

    // Règle 1 : Breakeven tardif à 65 % du chemin vers le TP (évite les BE trop précoces)
    if (options.activerBreakeven65Pct && raisonSlCourant !== 'BREAKEVEN_65PCT') {
      const seuilAtteint = estAchat ? b.high >= prixBreakeven65Pct : b.low <= prixBreakeven65Pct;
      if (seuilAtteint) {
        slCourant = prixEntree;
        raisonSlCourant = 'BREAKEVEN_65PCT';
      }
    }

    // Règle 1b : Sortie d'urgence si le prix s'enlise dans l'OB (ex: 6 bougies H4 clôturées dedans avant Breakeven)
    if (b.close >= borneBasZone && b.close <= borneHautZone) {
      cloturesDansOBCumulees++;
    }
    if (
      maxCloturesPendantGuerre > 0 &&
      raisonSlCourant !== 'BREAKEVEN_65PCT' &&
      cloturesDansOBCumulees >= maxCloturesPendantGuerre
    ) {
      const pnlBrut = estAchat ? b.close - prixEntree : prixEntree - b.close;
      const resultatR = calculerResultatRNetApresFrais(
        Number((pnlBrut / risque).toFixed(2)),
        coutFraisEnR
      );
      const statutFinal: StatutProtectionOB =
        resultatR > 0 ? 'PROTEGE' : resultatR < 0 ? 'CASSE' : 'BREAKEVEN';
      return {
        qualifie: true,
        ob: {
          ...obBase,
          statut: statutFinal,
          estTouche: true,
          indexResolution: k,
          tempsResolution: b.time,
          prixEntree,
          prixSLInitial: slInitial,
          prixBreakeven65Pct,
          prixSlMoitie,
          rrInitial,
          resultatR,
          coutFraisEnR,
          tailleStopLossPips,
          raisonSortie: 'SORTIE_ENLISEMENT_OB',
          dureeMaturationBougies: dureeMaturation,
        },
      };
    }

    // Règle 2 : Évacuation défensive sur confirmation d'un CHoCH opposé (améliore le Winrate & réduit le DD)
    if (options.sortirSurChochInverse && chochParIndex.get(k) === -vague.direction) {
      const pnlBrut = estAchat ? b.close - prixEntree : prixEntree - b.close;
      const resultatR = calculerResultatRNetApresFrais(
        Number((pnlBrut / risque).toFixed(2)),
        coutFraisEnR
      );
      const statutFinal: StatutProtectionOB =
        resultatR > 0 ? 'PROTEGE' : resultatR < 0 ? 'CASSE' : 'BREAKEVEN';
      return {
        qualifie: true,
        ob: {
          ...obBase,
          statut: statutFinal,
          estTouche: true,
          indexResolution: k,
          tempsResolution: b.time,
          prixEntree,
          prixSLInitial: slInitial,
          prixBreakeven65Pct,
          prixSlMoitie,
          rrInitial,
          resultatR,
          coutFraisEnR,
          tailleStopLossPips,
          raisonSortie: 'RETRAITE_CHOCH_INVERSE',
          dureeMaturationBougies: dureeMaturation,
        },
      };
    }

    // Règle 3 : Réduction offensive du SL à -0.5R si la bataille dure depuis >= N bougies sans BE
    if (bougiesReductionSL > 0 && k - indexEntree >= bougiesReductionSL && raisonSlCourant === 'SL_INITIAL') {
      const auDessusMoitie = estAchat ? b.close > prixSlMoitie : b.close < prixSlMoitie;
      if (auDessusMoitie) {
        slCourant = prixSlMoitie;
        raisonSlCourant = 'SL_REDUIT_MOITIE';
      }
    }
  }

  return {
    qualifie: true,
    ob: {
      ...obBase,
      statut: 'EN_COURS',
      estTouche: true,
      indexResolution: undefined,
      tempsResolution: undefined,
      prixEntree,
      prixSLInitial: slInitial,
      prixBreakeven65Pct,
      prixSlMoitie,
      rrInitial,
      dureeMaturationBougies: dureeMaturation,
    },
  };
}

// ─── 🔍 4. Filtres de Contexte Institutionnel (Sweep, Inducement, EMA) ───────

/**
 * Calcule une moyenne mobile exponentielle simple sur les clôtures (ex: EMA 200).
 *
 * Exemple : const ema200 = calculerEMA(bougies, 200);
 */
export function calculerEMA(bougies: Bougie[], periode = 200): number[] {
  const out = new Array<number>(bougies.length).fill(0);
  if (!bougies || bougies.length === 0) return out;
  const k = 2 / (Math.max(1, periode) + 1);
  let ema = bougies[0].close;
  out[0] = ema;
  for (let i = 1; i < bougies.length; i++) {
    ema = bougies[i].close * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

/**
 * Vérifie si l'origine de la vague (ou l'OB) a balayé un pivot de liquidité intact
 * formé dans les `lookback` bougies précédentes (sans aucune fuite future).
 *
 * Exemple :
 * const sweep = detecterSweepLiquiditeAvantOrigine(bougies, vague, ob.index, 100);
 * if (sweep.estBalaye) { console.log('Liquidité prise à', sweep.prixLiquidite); }
 */
export function detecterSweepLiquiditeAvantOrigine(
  bougies: Bougie[],
  vague: CassureVagueStructure,
  indexOB: number,
  lookback = 100
): { estBalaye: boolean; prixLiquidite?: number; tempsLiquidite?: number | string } {
  const estAchat = vague.direction === 1;
  const sensSweep = 2;
  const debZoneSweep = Math.max(0, Math.min(vague.indexOrigine, indexOB) - 2);
  const finZoneSweep = Math.min(
    vague.indexCassure - 1,
    Math.max(vague.indexOrigine, indexOB) + 1
  );
  const debPivots = Math.max(sensSweep, debZoneSweep - lookback);
  const finPivots = debZoneSweep - sensSweep - 1;

  for (let p = finPivots; p >= debPivots; p--) {
    let estPivot = true;
    const refPrix = estAchat ? bougies[p].low : bougies[p].high;

    for (let k = p - sensSweep; k <= p + sensSweep; k++) {
      if (k === p) continue;
      if (estAchat ? bougies[k].low <= refPrix : bougies[k].high >= refPrix) {
        estPivot = false;
        break;
      }
    }
    if (!estPivot) continue;

    // On s'assure que ce pivot était encore vierge avant la fenêtre de liquidation
    let intactAvantSweep = true;
    for (let k = p + 1; k < debZoneSweep; k++) {
      if (estAchat ? bougies[k].low < refPrix : bougies[k].high > refPrix) {
        intactAvantSweep = false;
        break;
      }
    }
    if (!intactAvantSweep) continue;

    // On vérifie que l'origine de la vague ou l'OB a percé ce niveau de liquidité
    for (let k = debZoneSweep; k <= finZoneSweep; k++) {
      if (estAchat ? bougies[k].low < refPrix : bougies[k].high > refPrix) {
        return {
          estBalaye: true,
          prixLiquidite: refPrix,
          tempsLiquidite: bougies[p].time,
        };
      }
    }
  }

  return { estBalaye: false };
}

/**
 * Vérifie si un petit pivot interne (Inducement / IDM) s'est formé juste DEVANT
 * l'Order Block et s'est fait balayer avant ou pendant le retour sur l'OB.
 *
 * Exemple : const idm = detecterInducementDevantOB(bougies, ob, ob.indexTouche ?? bougies.length - 1);
 */
export function detecterInducementDevantOB(
  bougies: Bougie[],
  ob: Pick<OrderBlockVague, 'index' | 'direction' | 'haut' | 'bas'>,
  indexLimiteScan: number
): { aInducement: boolean; prixInducement?: number } {
  if (indexLimiteScan <= ob.index + 3) {
    return { aInducement: false };
  }
  const estAchat = ob.direction === 1;
  const debut = ob.index + 2;
  const fin = Math.min(bougies.length - 2, indexLimiteScan - 1);

  for (let p = debut + 1; p <= fin; p++) {
    if (estAchat) {
      const estCreuxInterne =
        bougies[p].low < bougies[p - 1].low &&
        bougies[p].low < bougies[p + 1].low &&
        bougies[p].low > ob.haut;
      if (!estCreuxInterne) continue;

      for (let k = p + 2; k <= Math.min(bougies.length - 1, indexLimiteScan); k++) {
        if (bougies[k].low < bougies[p].low) {
          return { aInducement: true, prixInducement: bougies[p].low };
        }
      }
    } else {
      const estSommetInterne =
        bougies[p].high > bougies[p - 1].high &&
        bougies[p].high > bougies[p + 1].high &&
        bougies[p].high < ob.bas;
      if (!estSommetInterne) continue;

      for (let k = p + 2; k <= Math.min(bougies.length - 1, indexLimiteScan); k++) {
        if (bougies[k].high > bougies[p].high) {
          return { aInducement: true, prixInducement: bougies[p].high };
        }
      }
    }
  }

  return { aInducement: false };
}

// ─── 📈 Utilitaire Statistiques par Vague ──────────────────────────────────────

function calculerStatsListeOB(obs: OrderBlockVague[]): StatsVagueOB {
  let nonTouches = 0;
  let enCours = 0;
  let proteges = 0;
  let casses = 0;
  let breakevens = 0;
  let sommeGainsPositifs = 0;
  let sommePertesAbs = 0;

  for (const ob of obs) {
    if (ob.statut === 'PROTEGE') {
      proteges++;
      const rGain = ob.resultatR !== undefined ? ob.resultatR : ob.rrInitial ?? 0;
      if (rGain > 0) sommeGainsPositifs += rGain;
    } else if (ob.statut === 'CASSE') {
      casses++;
      const rPerte = ob.resultatR !== undefined ? ob.resultatR : -1;
      sommePertesAbs += Math.abs(rPerte);
    } else if (ob.statut === 'BREAKEVEN') {
      breakevens++;
    } else if (ob.statut === 'EN_COURS') {
      enCours++;
    } else {
      nonTouches++;
    }
  }

  const resolus = proteges + casses + breakevens;
  const tauxProtectionPourcent =
    resolus > 0 ? Number(((proteges / resolus) * 100).toFixed(1)) : 0;
  const rrMoyen = proteges > 0 ? Number((sommeGainsPositifs / proteges).toFixed(2)) : 0;
  const totalR = Number((sommeGainsPositifs - sommePertesAbs).toFixed(2));
  const profitFactor =
    sommePertesAbs > 0
      ? Number((sommeGainsPositifs / sommePertesAbs).toFixed(2))
      : sommeGainsPositifs > 0
        ? 99
        : 0;

  return {
    totalOB: obs.length,
    nonTouches,
    enCours,
    touches: proteges + casses + breakevens + enCours,
    proteges,
    casses,
    breakevens,
    tauxProtectionPourcent,
    rrMoyen,
    profitFactor,
    totalR,
  };
}

function correspondAuFiltreVague(numeroVague: number, filtre: FiltreVagueOB): boolean {
  if (filtre === 'VAGUE_1') return numeroVague === 1;
  if (filtre === 'VAGUE_2') return numeroVague === 2;
  if (filtre === 'VAGUES_1_ET_2') return numeroVague === 1 || numeroVague === 2;
  if (filtre === 'VAGUE_3_PLUS') return numeroVague >= 3;
  return true;
}

// ─── 🎬 Moteur Principal Order Blocks Protégés par Vague ──────────────────────

/**
 * Calcule les vagues structurelles (`V1 = CHoCH`, `V2 = 1er BOS`, `V3+`), détecte les
 * Order Blocks de chaque vague, vérifie lesquels ont tenu ou cassé (Option A), puis
 * retourne les statistiques V1 vs V2 et les primitives visuelles pour TradeLog.
 *
 * Exemple :
 * const res = calculerOrderBlocksProtegesVagues(bougies, {
 *   filtreVague: 'VAGUE_1',
 *   modeSelectionOB: 'TOUS',
 *   swingLength: 5,
 * });
 * console.log('Taux protection V1:', res.statistiquesParVague.vague1.tauxProtectionPourcent);
 */
export function calculerOrderBlocksProtegesVagues(
  bougies: Bougie[],
  parametres: ParametresOrderBlocksVagues = {}
): ResultatOrderBlocksVagues {
  const boites: VisualBox[] = [];
  const lignes: VisualLine[] = [];
  const labels: VisualLabel[] = [];

  const statsVides: StatsVagueOB = {
    totalOB: 0,
    nonTouches: 0,
    enCours: 0,
    touches: 0,
    proteges: 0,
    casses: 0,
    breakevens: 0,
    tauxProtectionPourcent: 0,
    rrMoyen: 0,
    profitFactor: 0,
    totalR: 0,
  };

  if (!bougies || bougies.length < 20) {
    return {
      vagues: [],
      orderBlocks: [],
      orderBlocksAffiches: [],
      statistiquesParVague: {
        vague1: { ...statsVides },
        vague2: { ...statsVides },
        vague3Plus: { ...statsVides },
        global: { ...statsVides },
      },
      primitives: { boites, lignes, labels },
    };
  }

  // 1️⃣ Lecture propre des paramètres externes
  const filtreVague: FiltreVagueOB = parametres.filtreVague || 'TOUTES';
  const modeSelectionOB: ModeSelectionOBVague = parametres.modeSelectionOB || 'EXTREME_SEUL';
  const modeInvalidationOB: ModeInvalidationOB = parametres.modeInvalidationOB || 'MECHE_SL_REEL';
  const swingLength = Math.max(2, Math.min(20, Math.round(Number(parametres.swingLength ?? 5))));
  const exigerFVG = Boolean(parametres.exigerFVG ?? false);
  const exigerSweepLiquiditeAvant = parametres.exigerSweepLiquiditeAvant !== false;
  const exigerInducementDevantOB = Boolean(parametres.exigerInducementDevantOB ?? false);
  const exigerAlignementTendanceFond = Boolean(parametres.exigerAlignementTendanceFond ?? false);
  const rejeterOBZonePremium = Boolean(parametres.rejeterOBZonePremium ?? false);
  const activerPlanDeGuerre = Boolean(parametres.activerPlanDeGuerre ?? false);
  const rrMinimumEntree = Math.max(0, Math.min(20, Number(parametres.rrMinimumEntree ?? 2.0)));
  const activerBreakeven65Pct = parametres.activerBreakeven65Pct !== false;
  const sortirSurChochInverse = Boolean(parametres.sortirSurChochInverse ?? false);
  const rejeterEnlisementAvantEntree = parametres.rejeterEnlisementAvantEntree !== false;
  const maxCloturesDansOBAvantEntree = Math.max(
    0,
    Math.round(Number(parametres.maxCloturesDansOBAvantEntree ?? 2))
  );
  const maxCloturesPendantBrut = Math.max(
    0,
    Math.round(Number(parametres.maxCloturesDansOBPendantGuerre ?? 6))
  );
  // Coussin de 10 % par défaut (SL à 110 % de l'OB) : validé sur 78 années-paires comme meilleur compromis régularité/perte max
  const margeStopLossPct = Math.max(0, Math.min(50, Number(parametres.margeStopLossPct ?? 10)));
  // Frais courtier réalistes en pips (0 par défaut en appel pur, 1.0 pip par défaut dans le catalogue de l'application)
  const spreadFraisPips = Math.max(0, Math.min(50, Number(parametres.spreadFraisPips ?? 0)));
  const paireSymbole = parametres.paireSymbole;
  const afficherReperesGuerre = parametres.afficherReperesGuerre !== false;
  const periodeEMATendance = Math.max(20, Math.min(500, Math.round(Number(parametres.periodeEMATendance ?? 200))));
  const lookbackSweepBougies = Math.max(15, Math.min(300, Math.round(Number(parametres.lookbackSweepBougies ?? 100))));
  const afficherNiveauSweep = parametres.afficherNiveauSweep !== false;
  const afficherStructure = parametres.afficherStructure !== false;
  const afficherBandeauStats = parametres.afficherBandeauStats !== false;
  const masquerOBCasses = Boolean(parametres.masquerOBCasses ?? false);
  const masquerOBProteges = Boolean(parametres.masquerOBProteges ?? false);
  const maxLookbackBougies = Math.max(60, Math.round(Number(parametres.maxLookbackBougies ?? 600)));
  const modeVisuel = parametres.modeVisuel || 'COMPLET';

  // Découpe bornée pour garder le calcul rapide même sur de très gros historiques
  const offset = Math.max(0, bougies.length - maxLookbackBougies);
  const bougiesAnalyse = offset > 0 ? bougies.slice(offset) : bougies;
  const emaTendance = calculerEMA(bougiesAnalyse, periodeEMATendance);
  const pasSecondes = detecterPasTemporelSecondes(bougiesAnalyse, parametres.chartTimeframe);
  const delaisGuerre = resoudreDelaisPlanDeGuerre(pasSecondes, parametres);
  // En intraday <= M15 en mode AUTO_UT, les délais de survie et d'enlisement multi-bougies sont désactivés
  const modeDelai: ModeDelaiMaturation = parametres.modeDelaiMaturation || 'AUTO_UT';
  const maxCloturesDansOBPendantGuerre =
    modeDelai === 'AUTO_UT' && pasSecondes <= 900 ? 0 : maxCloturesPendantBrut;

  // 2️⃣ Détection des vagues CHoCH / BOS et numérotation V1, V2, V3+
  const vagues = detecterVaguesStructure(bougiesAnalyse, swingLength);
  const chochParIndex = new Map<number, 1 | -1>();
  for (const vg of vagues) {
    if (vg.type === 'CHoCH') {
      chochParIndex.set(vg.indexCassure, vg.direction);
    }
  }

  // 3️⃣ Détection, évaluation Option A, Plan de Guerre et filtrage par contexte de tous les OB
  const orderBlocks: OrderBlockVague[] = [];
  for (const vague of vagues) {
    const candidats = detecterOrderBlocksDansVague(bougiesAnalyse, vague, {
      modeSelectionOB,
      exigerFVG,
    });
    const aligneTendanceFond =
      vague.direction === 1
        ? bougiesAnalyse[vague.indexCassure].close > emaTendance[vague.indexCassure]
        : bougiesAnalyse[vague.indexCassure].close < emaTendance[vague.indexCassure];

    for (const c of candidats) {
      const obBase = evaluerProtectionOBStructure(
        bougiesAnalyse,
        c,
        vague,
        modeInvalidationOB,
        margeStopLossPct
      );
      if (rejeterOBZonePremium && obBase.zoneFibonacci === 'PREMIUM_SUP_50') {
        continue;
      }

      const sweep = detecterSweepLiquiditeAvantOrigine(
        bougiesAnalyse,
        vague,
        c.index,
        lookbackSweepBougies
      );
      const idm = detecterInducementDevantOB(
        bougiesAnalyse,
        obBase,
        obBase.indexTouche ?? bougiesAnalyse.length - 1
      );

      let obFinal: OrderBlockVague = {
        ...obBase,
        aSweepLiquiditeAvant: sweep.estBalaye,
        prixLiquiditeBalayee: sweep.prixLiquidite,
        tempsLiquiditeBalayee: sweep.tempsLiquidite,
        aInducementDevant: idm.aInducement,
        prixInducement: idm.prixInducement,
        aligneTendanceFond,
      };

      // Filtrage contextuel AVANT le Plan de Guerre et le calcul des stats
      if (exigerSweepLiquiditeAvant && !obFinal.aSweepLiquiditeAvant) continue;
      if (exigerInducementDevantOB && !obFinal.aInducementDevant) continue;
      if (exigerAlignementTendanceFond && !obFinal.aligneTendanceFond) continue;

      if (activerPlanDeGuerre) {
        const verdictGuerre = evaluerPlanDeGuerreOB(
          bougiesAnalyse,
          obFinal,
          vague,
          {
            delais: delaisGuerre,
            modeInvalidation: modeInvalidationOB,
            rrMinimumEntree,
            activerBreakeven65Pct,
            sortirSurChochInverse,
            rejeterEnlisementAvantEntree,
            maxCloturesDansOBAvantEntree,
            maxCloturesDansOBPendantGuerre,
            margeStopLossPct,
            spreadFraisPips,
            paireSymbole,
          },
          chochParIndex
        );
        if (!verdictGuerre.qualifie || !verdictGuerre.ob) continue;
        obFinal = verdictGuerre.ob;
      }

      orderBlocks.push(obFinal);
    }
  }

  // 4️⃣ Calcul comparatif des taux de protection par vague (sur tout l'historique analysé)
  const vague1 = calculerStatsListeOB(orderBlocks.filter((o) => o.numeroVague === 1));
  const vague2 = calculerStatsListeOB(orderBlocks.filter((o) => o.numeroVague === 2));
  const vague3Plus = calculerStatsListeOB(orderBlocks.filter((o) => o.numeroVague >= 3));
  const global = calculerStatsListeOB(orderBlocks);

  // 5️⃣ Filtrage visuel pour le graphique (V1 seule / V2 seule / etc.)
  const orderBlocksAffiches = orderBlocks.filter((ob) => {
    if (!correspondAuFiltreVague(ob.numeroVague, filtreVague)) return false;
    if (masquerOBCasses && ob.statut === 'CASSE') return false;
    if (masquerOBProteges && ob.statut === 'PROTEGE') return false;
    return true;
  });

  const derniereBougie = bougiesAnalyse[bougiesAnalyse.length - 1];

  // Lignes de cassures CHoCH / BOS (uniquement des vagues qui passent le filtre, ou toutes en mode TOUTES)
  if (afficherStructure) {
    for (const vague of vagues) {
      if (!correspondAuFiltreVague(vague.numeroVague, filtreVague)) continue;

      const couleurStruct = vague.direction === 1 ? '#10B981' : '#EF4444';
      const tempsDebutNiveau = bougiesAnalyse[vague.indexNiveauCasse]?.time ?? vague.tempsCassure;
      lignes.push({
        id: `${vague.id}-line`,
        prix: vague.prixCassure,
        dateDebut: tempsDebutNiveau,
        dateFin: vague.tempsCassure,
        couleur: couleurStruct,
        epaisseur: vague.numeroVague === 1 ? 2 : 1,
        style: vague.type === 'CHoCH' ? 'solid' : 'dashed',
        label: modeVisuel === 'COMPLET' ? `${vague.type} (V${vague.numeroVague})` : `V${vague.numeroVague}`,
      });
    }
  }

  // Boîtes OB colorées par numéro de vague et statut
  for (const ob of orderBlocksAffiches) {
    const iconeStatut =
      ob.statut === 'PROTEGE'
        ? '✅'
        : ob.statut === 'CASSE'
          ? '❌'
          : ob.statut === 'BREAKEVEN'
            ? '🛡️'
            : ob.statut === 'EN_COURS'
              ? '⏳'
              : '•';

    // Couleur distincte : V1 en Cyan/Emeraude vif, V2 en Ambre/Or, V3+ en Violet
    let couleurBordure = '#8B5CF6';
    let couleurFond = 'rgba(139, 92, 246, 0.14)';
    if (ob.numeroVague === 1) {
      couleurBordure = '#06B6D4';
      couleurFond = 'rgba(6, 182, 212, 0.22)';
    } else if (ob.numeroVague === 2) {
      couleurBordure = '#F59E0B';
      couleurFond = 'rgba(245, 158, 11, 0.18)';
    }

    if (ob.statut === 'CASSE') {
      couleurBordure = '#EF4444';
      couleurFond = 'rgba(239, 68, 68, 0.10)';
    } else if (ob.statut === 'BREAKEVEN') {
      couleurBordure = '#64748B';
      couleurFond = 'rgba(100, 116, 139, 0.16)';
    }

    const dateFinBoite = ob.tempsResolution ?? derniereBougie.time;
    const badgeContexte = `${ob.aSweepLiquiditeAvant ? '💧' : ''}${ob.aInducementDevant ? '🎯' : ''}`;
    const badgeInfoOB = `${ob.nbOBDansVague}OB·${ob.estRetesteAvantBOS ? 'Retest' : 'Vierge'}·${Math.round(ob.profondeurFiboPct)}%`;
    const badgeResultat =
      ob.resultatR !== undefined
        ? ob.resultatR > 0
          ? `+${ob.resultatR}R`
          : `${ob.resultatR}R`
        : ob.rrInitial !== undefined && ob.rrInitial > 0
          ? `~${ob.rrInitial}R`
          : '';

    boites.push({
      id: ob.id,
      prixHaut: ob.haut,
      prixBas: ob.bas,
      dateDebut: ob.temps,
      dateFin: dateFinBoite,
      couleurFond,
      couleurBordure,
      label:
        modeVisuel === 'COMPLET'
          ? `OB V${ob.numeroVague}${ob.estOBExtreme ? '*' : ''} (${badgeInfoOB}) ${badgeContexte} ${badgeResultat} ${iconeStatut}`
              .replace(/\s+/g, ' ')
              .trim()
          : `V${ob.numeroVague}${badgeContexte} ${badgeResultat} ${iconeStatut}`.replace(/\s+/g, ' ').trim(),
    });

    if (
      afficherNiveauSweep &&
      ob.aSweepLiquiditeAvant &&
      ob.prixLiquiditeBalayee !== undefined &&
      ob.tempsLiquiditeBalayee !== undefined
    ) {
      lignes.push({
        id: `${ob.id}-sweep`,
        prix: ob.prixLiquiditeBalayee,
        dateDebut: ob.tempsLiquiditeBalayee,
        dateFin: ob.temps,
        couleur: '#38BDF8',
        epaisseur: 1,
        style: 'dotted',
        label: modeVisuel === 'COMPLET' ? '💧 Sweep' : undefined,
      });
    }

    // Repères tactiques Pendant la Guerre sur les OB actifs ou en attente
    if (
      afficherReperesGuerre &&
      activerPlanDeGuerre &&
      (ob.statut === 'EN_COURS' || ob.statut === 'NON_TOUCHE')
    ) {
      const debutRepere = ob.tempsTouche ?? ob.temps;
      lignes.push({
        id: `${ob.id}-tp`,
        prix: ob.prixObjectifBOS,
        dateDebut: debutRepere,
        dateFin: derniereBougie.time,
        couleur: '#10B981',
        epaisseur: 1,
        style: 'dashed',
        label: modeVisuel === 'COMPLET' ? '🎯 TP BOS' : undefined,
      });

      if (activerBreakeven65Pct && ob.prixBreakeven65Pct !== undefined) {
        lignes.push({
          id: `${ob.id}-be65`,
          prix: ob.prixBreakeven65Pct,
          dateDebut: debutRepere,
          dateFin: derniereBougie.time,
          couleur: '#3B82F6',
          epaisseur: 1,
          style: 'dotted',
          label: modeVisuel === 'COMPLET' ? '🛡️ BE 65%' : undefined,
        });
      }

      if (delaisGuerre.bougiesReductionSL > 0 && ob.prixSlMoitie !== undefined) {
        lignes.push({
          id: `${ob.id}-sl50`,
          prix: ob.prixSlMoitie,
          dateDebut: debutRepere,
          dateFin: derniereBougie.time,
          couleur: '#F97316',
          epaisseur: 1,
          style: 'dotted',
          label: modeVisuel === 'COMPLET' ? '⚔️ SL -0.5R' : undefined,
        });
      }

      if (margeStopLossPct > 0 && ob.prixSLInitial !== undefined) {
        lignes.push({
          id: `${ob.id}-sl-coussin`,
          prix: ob.prixSLInitial,
          dateDebut: debutRepere,
          dateFin: derniereBougie.time,
          couleur: '#EF4444',
          epaisseur: 1,
          style: 'dashed',
          label: modeVisuel === 'COMPLET' ? `🛑 SL (+${margeStopLossPct}%)` : undefined,
        });
      }
    }
  }

  // Badge récapitulatif directement lisible sur la dernière bougie (Winrate + R:R + PF + impact frais courtier)
  if (afficherBandeauStats && derniereBougie) {
    const fmtStats = (s: StatsVagueOB) =>
      `${s.tauxProtectionPourcent}% (${s.proteges}/${s.proteges + s.casses + s.breakevens}) · RRm ${s.rrMoyen} · PF ${s.profitFactor}`;

    let texteFrais = '';
    if (spreadFraisPips > 0) {
      const obsResolus = orderBlocks.filter(
        (o) =>
          o.coutFraisEnR !== undefined &&
          (o.statut === 'PROTEGE' || o.statut === 'CASSE' || o.statut === 'BREAKEVEN')
      );
      if (obsResolus.length > 0) {
        const coutMoyenFraisEnR =
          obsResolus.reduce((acc, o) => acc + (o.coutFraisEnR ?? 0), 0) / obsResolus.length;
        const slMedianPips = calculerMediane(
          obsResolus.map((o) => o.tailleStopLossPips ?? 0).filter((v) => v > 0)
        );
        const esperanceNetteR = global.totalR / obsResolus.length;
        const diagFrais = evaluerAlerteFraisStrategie({
          esperanceBruteR: esperanceNetteR + coutMoyenFraisEnR,
          coutMoyenFraisEnR,
          stopLossMedianPips: slMedianPips,
          fraisTotalPips: spreadFraisPips,
          totalTrades: obsResolus.length,
        });
        const pictoFrais =
          diagFrais.niveau === 'DANGER' ? '🚨' : diagFrais.niveau === 'ATTENTION' ? '⚠️' : '💸';
        texteFrais = ` | ${pictoFrais} Frais ${spreadFraisPips}p (-${coutMoyenFraisEnR.toFixed(2)}R/tr)`;
      }
    }

    labels.push({
      id: 'ob-vagues-resume-stats',
      prix: derniereBougie.high,
      date: derniereBougie.time,
      texte: `📊 V1: ${fmtStats(vague1)} | V2: ${fmtStats(vague2)} | Tot: ${global.totalR >= 0 ? '+' : ''}${global.totalR}R${texteFrais}`,
      couleur: '#FFFFFF',
      couleurFond: '#1E293B',
      position: 'above',
    });
  }

  return {
    vagues,
    orderBlocks,
    orderBlocksAffiches,
    statistiquesParVague: {
      vague1,
      vague2,
      vague3Plus,
      global,
    },
    primitives: { boites, lignes, labels },
  };
}
