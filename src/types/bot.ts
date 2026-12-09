import type { Bougie } from '@/lib/chartDataHelper';
import type { ResultatLuxAlgoSMC } from '@/lib/indicators/luxAlgoSMC';
import type { ProtectedSwingsResultat } from '@/lib/indicators/protectedSwings';
import type { ResultatZigZag } from '@/lib/indicators/zigzag';
import type { ResultatUVP } from '@/lib/indicators/unmitigatedVolumeProfile';

import type { VariableExterneDef } from '@/types/indicatorScript';

/**
 * Représente un bot de trading scriptable stocké dans l'application.
 * 
 * Exemple :
 * const monBot: TradingBot = {
 *   id: 'smc-retest-v1',
 *   nom: 'SMC Retest Bot',
 *   code: 'return { onBar: ({ bougie }) => null };',
 *   parametres: { risque: 1.0 }
 * };
 */
export interface TradingBot {
  id: string;
  nom: string;
  description: string;
  auteur?: string;
  version?: string;
  code: string; // Code source JavaScript exécutable
  parametres: Record<string, number | string | boolean>;
  // Définitions des variables externes éditables visuellement par l'utilisateur
  definitionsVariables?: VariableExterneDef[];
  actif: boolean;
  creeLe: string;
  misAJourLe: string;
}

/**
 * Données télémétriques et techniques transmises au bot à chaque nouvelle bougie.
 */
export interface BotContext {
  // Bougie en cours d'évaluation
  bougie: Bougie;
  // Position dans l'historique
  index: number;
  // Fenêtre des dernières bougies (par défaut les 100 dernières)
  historique: Bougie[];
  // Indicateurs techniques calculés et synchronisés
  indicateurs: {
    smc: ResultatLuxAlgoSMC | null;
    swings: ProtectedSwingsResultat | null;
    zigzag: ResultatZigZag | null;
    uvp: ResultatUVP | null;
    // Données de setup complet issues des 7 modules institutionnels
    completeSetup?: any;
    // Données générées par les indicateurs scriptables personnalisés
    scripts?: Record<string, any>;
    [cle: string]: any;
  };
  // Position active en cours (ou null si aucune position ouverte)
  positionActive: {
    direction: 'long' | 'short';
    prixEntree: number;
    stopLoss: number;
    takeProfit: number;
    dureeBougies: number;
    pnlFlottant: number;
  } | null;
  // État du capital du compte
  compte: {
    capitalInitial: number;
    capitalActuel: number;
    tradesEffectues: number;
  };
  // Paramètres personnalisés définis par l'utilisateur
  parametres: Record<string, number | string | boolean>;
}

/**
 * Ordre de décision retourné par le bot lors de l'appel à onBar().
 */
export interface BotDecision {
  action: 'BUY' | 'SELL' | 'CLOSE';
  prixEntree?: number;
  stopLoss?: number;
  takeProfit?: number;
  commentaire?: string;
}

/**
 * Modes d'entrée disponibles pour la prise de position Fractale (HTF ➔ LTF).
 */
export type ModeEntreeFractal =
  | 'CONFIRMATION_DOJI_LTF'
  | 'DIRECT_OB_CASCADE'
  | 'DIRECT_DERNIER_OB'
  | 'DIRECT_OB_RANG_MIN';

/**
 * Définit la plage de prix du Setup Maître HTF dans laquelle on recherche les Order Blocks
 * ou la confirmation LTF.
 */
export type PlageRechercheHTF =
  | 'SL_VERS_CLOTURE_B2'
  | 'PLAGE_RANGE_DOJI'
  | 'SL_VERS_TP_HTF';

/**
 * Niveau d'entrée sur le rectangle d'un Order Block (en mode Direct OB).
 */
export type NiveauEntreeOB = 'BORD_EXTERNE' | 'MILIEU_50';

/**
 * Portée temporelle de détection des Order Blocks LTF pour un Setup HTF donné.
 */
export type PorteeDetectionOB =
  | 'AVANT_CONFIRMATION_HTF'
  | 'AVANT_ET_APRES_CONFIRMATION_HTF';

/**
 * Métadonnées fractales attachées à un trade simulé pour alimenter l'analyse statistique OB.
 */
export interface MetaTradeFractal {
  setupHTFId: string;
  modeEntree: ModeEntreeFractal;
  plageRechercheHTF: PlageRechercheHTF;
  timeframeOB: string;
  timeframeConfirmation?: string;
  rangOBDepuisPrix?: number;
  rangOBDepuisSL?: number;
  estDernierOB?: boolean;
  profondeurPlagePct?: number;
  obAvecFVG?: boolean;
  numeroTentative: number;
}

/**
 * Ligne statistique agrégée pour une catégorie d'Order Block (rang, profondeur, FVG...).
 */
export interface StatLigneCategorieOB {
  cle: string;
  label: string;
  trades: number;
  gagnants: number;
  perdants: number;
  winratePct: number;
  rrMoyen: number;
  esperanceR: number;
  pnlNetR: number;
  pnlNetMontant: number;
}

/**
 * Analyse statistique détaillée des performances par Order Block en Mode Fractal.
 */
export interface StatistiquesOrderBlocksFractal {
  totalSetupsHTF: number;
  setupsHTFAvecTrade: number;
  setupsHTFGagnants: number;
  parRangDepuisPrix: StatLigneCategorieOB[];
  parRangDepuisSL: StatLigneCategorieOB[];
  parProfondeurPlage: StatLigneCategorieOB[];
  parPresenceFVG: StatLigneCategorieOB[];
  cascade: {
    tentativesMoyennesAvantGain: number;
    tauxReussiteDesLe1erOB: number;
    tauxReussiteApresEchecs: number;
    coutMoyenEchecsEnR: number;
  };
  conclusionAutomatique: string;
}

/**
 * Résultat synthétique d'une variante lors du Tournoi comparatif multi-variantes.
 */
export interface ResultatVarianteTournoi {
  id: string;
  nom: string;
  description: string;
  modeEntree: ModeEntreeFractal | 'HTF_PUR';
  filtreZoneOB?: 'TOUTE_LA_PLAGE' | 'TOUT_OB_PROTEGE' | 'DERNIER_OB_UNIQUEMENT';
  rangMinOB?: number;
  totalTrades: number;
  winratePourcentage: number;
  ratioRRMoyen: number;
  esperanceR: number;
  profitFactor: number;
  maxDrawdownPourcentage: number;
  pnlNetPourcentage: number;
  pnlNetMontant: number;
  coutMoyenFraisEnR?: number;
}

/**
 * Détail d'un trade simulé exécuté par le bot.
 */
export interface TradeBotSimule {
  id: string;
  direction: 'long' | 'short';
  indexEntree: number;
  dateEntree: string;
  prixEntree: number;
  indexSortie: number;
  dateSortie: string;
  prixSortie: number;
  stopLoss: number;
  takeProfit: number;
  resultat: 'win' | 'loss' | 'breakeven';
  pnlMontant: number;
  pnlPourcentage: number;
  ratioRR: number;
  dureeBougies: number;
  fraisMontant?: number;          // Coût des frais courtier (spread + commission) déduit en $
  coutFraisEnR?: number;          // Coût réel des frais exprimé en fraction de R (ex: 0.14)
  tailleStopLossPips?: number;    // Taille du Stop Loss de ce trade en pips
  commentaire?: string;
  metaFractal?: MetaTradeFractal;
}

/**
 * Rapport statistique complet généré après un backtest batch.
 */
export interface RapportPerformance {
  botId: string;
  botNom: string;
  periode: {
    debut: string;
    fin: string;
    totalBougies: number;
  };
  capitalInitial: number;
  capitalFinal: number;
  pnlNetMontant: number;
  pnlNetPourcentage: number;
  totalTrades: number;
  tradesGagnants: number;
  tradesPerdants: number;
  tradesBreakeven: number;
  winratePourcentage: number;
  profitFactor: number;
  maxDrawdownPourcentage: number;
  ratioRRMoyen: number;
  fraisTotalPips?: number;        // Spread + commission appliqués à la simulation (en pips)
  totalFraisMontant?: number;     // Somme totale des frais courtier déduits ($)
  coutMoyenFraisEnR?: number;     // Coût moyen des frais par trade en R (ex: 0.14 en M15 vs 0.02 en H4)
  stopLossMedianPips?: number;    // Stop Loss médian des trades en pips
  esperanceBruteR?: number;       // Espérance moyenne en R avant frais
  esperanceNetteR?: number;       // Espérance moyenne en R après frais
  niveauAlerteFrais?: 'OK' | 'ATTENTION' | 'DANGER';
  messageAlerteFrais?: string;
  courbeEquity: Array<{
    date: string;
    capital: number;
  }>;
  trades: TradeBotSimule[];
  analyticsOrderBlocks?: StatistiquesOrderBlocksFractal;
}
