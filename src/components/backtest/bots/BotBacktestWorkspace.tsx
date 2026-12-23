import React, { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBacktestStore } from '@/store/backtestStore';
import { useBotJournalStore, type SessionBacktestBot } from '@/store/botJournalStore';
import {
  executerSimulationOrchestrateurSMC,
  executerTournoiVariantesFractales,
} from '@/lib/bot/simulateurOrchestrateurSMC';
import {
  executerSimulationBot1MacroFractal,
  type FiltreAutorouteFvg,
  type FiltreMaturiteLtf,
  type FiltreStructureBosD1,
  type ModeCarpetBot1,
  type ModeEntreeGroupe1,
  type ModeEntreeGroupe2,
  type ModeMoneyManagementBot1,
  type ModePropulseurTome4,
} from '@/lib/indicators/favoris/bot1MacroFractal';
import { executerSimulationBot2PortefeuillePrix } from '@/lib/indicators/favoris/bot2PortefeuillePrix';
import {
  executerSimulationBot3LigneDepartUop,
  type ModeExecutionBot3,
  type ModeMoneyManagementBot3,
  type ModePlacementTPBot3,
  type ProfilStrategieBot3,
  type TimeframeLigneDepartBot3,
  type VersionMoteurBot3,
} from '@/lib/indicators/favoris/bot3LigneDepartUop';
import { type VersionHistoriqueBot1 } from '@/lib/indicators/favoris/bot1_versions';
import {
  PRESETS_VERSIONS_BOT3,
  type VersionHistoriqueBot3,
} from '@/lib/indicators/favoris/bot3_versions';
import {
  executerSimulationBot4Autoroute,
  type ModeZoneDepartBot4,
} from '@/lib/indicators/favoris/bot4AutorouteOvermitigee';
import {
  recupererIndicateursStockes,
  sauvegarderIndicateurStocke,
} from '@/lib/indicators/indicatorEngine';
import { useUIStore } from '@/store';
import { useLocalDatabase } from '@/store/useLocalDatabase';
import { cn } from '@/lib/utils';
import type {
  TradeBotSimule,
  ModeEntreeFractal,
  PlageRechercheHTF,
  NiveauEntreeOB,
  PorteeDetectionOB,
  ResultatVarianteTournoi,
  StatLigneCategorieOB,
} from '@/types/bot';
import type { TypeChevauchementUOP } from '@/lib/bot/modules/03_tp_uop/unmitigatedOverlapProfile';
import {
  chargerBougiesM1,
  PAIRES_CLOUD_DISPONIBLES,
  ANNEES_CLOUD_DISPONIBLES,
  PRESETS_MULTI_ANNEES,
} from '@/lib/cloudDataLoader';
import { agregerBougies } from '@/lib/chartDataHelper';

const TIMEFRAMES_DISPONIBLES = [
  { label: 'M1', value: '1m' },
  { label: 'M5', value: '5m' },
  { label: 'M15', value: '15m' },
  { label: 'M30', value: '30m' },
  { label: 'H1', value: '1h' },
  { label: 'H4', value: '4h' },
  { label: 'D1', value: '1d' },
];

/**
 * ──────────────────────────────────────────────────────────────────────────────
 * 🤖 WORKSPACE DU STUDIO ET JOURNAL DE TRADING DES BOTS (OPTION B AVANCÉE)
 * ──────────────────────────────────────────────────────────────────────────────
 * Fonctionnalités complètes :
 * 1. Sélecteur de données Cloud intégré (Paire, Année, Timeframe) avec cache IndexedDB.
 * 2. Moteur de simulation batch instantané pour le Chef d'Orchestre SMC.
 * 3. Journal de trading dédié avec calcul du Win Rate, Profit Factor, R:R et Max Drawdown.
 * 4. Replay Link interactif : visualisez n'importe quel trade du bot directement sur le graphique.
 * 5. Export de trades prometteurs vers le Journal Manuel personnel.
 * 6. Courbe d'équité (Equity Curve) vectorielle fluide.
 * 7. Historique des sessions et export CSV des résultats.
 * 
 * Exemple :
 * <BotBacktestWorkspace />
 */
export function BotBacktestWorkspace() {
  const [, setSearchParams] = useSearchParams();
  const addToast = useUIStore((s) => s.addToast);
  const addTradeManuel = useLocalDatabase((s) => s.addTrade);

  // ─── Données de marché du Backtest Store ──────────────────────────────────
  const donneesCompletes = useBacktestStore((s) => s.donneesCompletes);
  const donneesM1 = useBacktestStore((s) => s.donneesM1);
  const paireCloud = useBacktestStore((s) => s.paireCloud);
  const anneeCloud = useBacktestStore((s) => s.anneeCloud);
  const actif = useBacktestStore((s) => s.actif);
  const timeframeSauvegarde = useBacktestStore((s) => s.timeframeSauvegarde);
  const chargerDonneesDansStore = useBacktestStore((s) => s.chargerDonnees);
  const setDonneesM1 = useBacktestStore((s) => s.setDonneesM1);
  const setPaireCloud = useBacktestStore((s) => s.setPaireCloud);
  const setAnneeCloud = useBacktestStore((s) => s.setAnneeCloud);
  const setTimeframeSauvegarde = useBacktestStore((s) => s.setTimeframeSauvegarde);
  const lancerRestaurationContexte = useBacktestStore((s) => s.lancerRestaurationContexte);
  const demarrerTesteurVisuelBot = useBacktestStore((s) => s.demarrerTesteurVisuelBot);
  const chargerScriptsIndicateurs = useBacktestStore((s) => s.chargerScriptsIndicateurs);
  const couperReplayAIndex = useBacktestStore((s) => s.couperReplayAIndex);
  const setEstEnLecture = useBacktestStore((s) => s.setEstEnLecture);

  // Paire et UT affichées
  const paireActuelle = actif && actif !== 'Aucun actif' ? actif : paireCloud || 'XAUUSD';
  const anneeActuelle = anneeCloud || '2025';
  const timeframeActuel = timeframeSauvegarde || '5m';

  // ─── États pour le chargeur de données intégré (Option B) ────────────────
  const [paireChoisie, setPaireChoisie] = useState<string>(paireActuelle);
  const [anneeChoisie, setAnneeChoisie] = useState<string>(anneeActuelle);
  const [timeframeChoisi, setTimeframeChoisi] = useState<string>(timeframeActuel);
  const [enTelechargement, setEnTelechargement] = useState<boolean>(false);

  // ─── Store du Journal des Bots ───────────────────────────────────────────
  const {
    sessions,
    sessionActiveId,
    enregistrerRapportSimulation,
    supprimerSession,
    effacerToutesLesSessions,
    selectionnerSession,
  } = useBotJournalStore();

  // Session actuellement affichée (ou la plus récente par défaut)
  const sessionActive: SessionBacktestBot | null = useMemo(() => {
    if (sessionActiveId) {
      const trouvee = sessions.find((s) => s.id === sessionActiveId);
      if (trouvee) return trouvee;
    }
    return sessions.length > 0 ? sessions[0] : null;
  }, [sessions, sessionActiveId]);

  // ─── Sélecteur du Moteur de Bot (Bot 1 Macro vs Bot 3 Ligne Départ vs Bot 2 Prix vs Orchestrateur SMC) ───
  const [moteurBotActif, setMoteurBotActif] = useState<
    'ORCHESTRATEUR_SMC' | 'BOT1_MACRO' | 'BOT2_PRIX' | 'BOT3_LIGNE_DEPART' | 'BOT4_AUTOROUTE'
  >('BOT3_LIGNE_DEPART');

  // Réglages simples de Bot 1 — Macro-Fractal
  // Paramètres Bot 1 — Architecture en 3 Sections (Biais + BOS D1 -> Entrée & R:R -> Pendant la Guerre)
  const [bot1ActiverUS2Y, setBot1ActiverUS2Y] = useState<boolean>(true);
  const [bot1ActiverVIX, setBot1ActiverVIX] = useState<boolean>(true);
  const [bot1ActiverEurUs, setBot1ActiverEurUs] = useState<boolean>(true);
  const [bot1FiltreBosD1, setBot1FiltreBosD1] = useState<FiltreStructureBosD1>('EXCLURE_ALIGNE_BOS2_PLUS');
  const [bot1FiltreAutorouteFvg, setBot1FiltreAutorouteFvg] = useState<FiltreAutorouteFvg>('MAX_1_FVG');
  const [bot1FiltreMaturiteLtf, setBot1FiltreMaturiteLtf] = useState<FiltreMaturiteLtf>('MICROW_OU_LIGNE_DEPART_3B');
  const [bot1ModeGroupe1, setBot1ModeGroupe1] = useState<ModeEntreeGroupe1>('MICRO_RETEST_25_TP25R');
  const [bot1ModeGroupe2, setBot1ModeGroupe2] = useState<ModeEntreeGroupe2>('FRACTIONNE_50_OB');
  const [bot1FenetreG1, setBot1FenetreG1] = useState<number>(5);
  const [bot1FenetreG2, setBot1FenetreG2] = useState<number>(1);
  const [bot1RRCibleD1, setBot1RRCibleD1] = useState<number>(2.0);
  const [bot1DureeMaxG1, setBot1DureeMaxG1] = useState<number>(20);
  const [bot1DureeMaxG2, setBot1DureeMaxG2] = useState<number>(10);
  const [bot1ModeMM, setBot1ModeMM] = useState<ModeMoneyManagementBot1>('DRAWDOWN_SCALING');
  const [bot1ModeCarpet, setBot1ModeCarpet] = useState<ModeCarpetBot1>('TRAIL_FVG_D1_REPLI_H4_48H');
  const [bot1PartCarpetPct, setBot1PartCarpetPct] = useState<number>(15);
  const [bot1ModePropulseur, setBot1ModePropulseur] = useState<ModePropulseurTome4>('SOUPAPE_G_3R_BOOST50');
  const [bot1ExclureRollover, setBot1ExclureRollover] = useState<boolean>(true);
  const [bot1VersionPreset, setBot1VersionPreset] = useState<VersionHistoriqueBot1>('v2.6-carpet');

  // Applique en 1 clic les réglages exacts d'une version historique validée de Bot 1
  const appliquerPresetVersionBot1 = (version: VersionHistoriqueBot1) => {
    setBot1VersionPreset(version);
    setBot1FiltreBosD1('EXCLURE_ALIGNE_BOS2_PLUS');
    setBot1ModeGroupe2('FRACTIONNE_50_OB');
    if (version === 'v2.2') {
      setBot1ModeGroupe1('MICRO_RETEST_25_TP25R');
      setBot1FiltreAutorouteFvg('DESACTIVE');
      setBot1FiltreMaturiteLtf('DESACTIVE');
      setBot1ModeMM('FIXE');
      setBot1ModeCarpet('DESACTIVE');
      setBot1ModePropulseur('DESACTIVE');
      setBot1ExclureRollover(false);
      addToast('⏪ Bot 1 v2.2 Baseline chargé (BOS D1 seul, Risque fixe).', 'info');
    } else if (version === 'v2.3') {
      setBot1ModeGroupe1('MICRO_RETEST_25_TP25R');
      setBot1FiltreAutorouteFvg('MAX_1_FVG');
      setBot1FiltreMaturiteLtf('DESACTIVE');
      setBot1ModeMM('FIXE');
      setBot1ModeCarpet('DESACTIVE');
      setBot1ModePropulseur('DESACTIVE');
      setBot1ExclureRollover(false);
      addToast('🛣️ Bot 1 v2.3 chargé (+ Autoroute <= 1 FVG, Risque fixe).', 'info');
    } else if (version === 'v2.4') {
      setBot1ModeGroupe1('MICRO_RETEST_25_TP25R');
      setBot1FiltreAutorouteFvg('MAX_1_FVG');
      setBot1FiltreMaturiteLtf('WYCKOFF_MICRO_W_H1');
      setBot1ModeMM('DRAWDOWN_SCALING');
      setBot1ModeCarpet('DESACTIVE');
      setBot1ModePropulseur('DESACTIVE');
      setBot1ExclureRollover(false);
      addToast('🏆 Bot 1 v2.4 chargé (+ Wyckoff Micro-W H1 + Drawdown Scaling).', 'info');
    } else if (version === 'v2.5-cadence') {
      setBot1ModeGroupe1('LIGNE_DEPART_3B_RETEST_LIMITE');
      setBot1FiltreAutorouteFvg('MAX_1_FVG');
      setBot1FiltreMaturiteLtf('DESACTIVE');
      setBot1ModeMM('DRAWDOWN_SCALING');
      setBot1ModeCarpet('DESACTIVE');
      setBot1ModePropulseur('DESACTIVE');
      setBot1ExclureRollover(false);
      addToast('⚡ Bot 1 v2.5 Cadence chargé (Ligne de Départ 3B H4 + Retest Limite · Haut Volume).', 'success');
    } else if (version === 'v2.6-carpet') {
      setBot1ModeGroupe1('MICRO_RETEST_25_TP25R');
      setBot1FiltreAutorouteFvg('MAX_1_FVG');
      setBot1FiltreMaturiteLtf('MICROW_OU_LIGNE_DEPART_3B');
      setBot1ModeMM('DRAWDOWN_SCALING');
      setBot1ModeCarpet('TRAIL_FVG_D1_REPLI_H4_48H');
      setBot1PartCarpetPct(15);
      setBot1ModePropulseur('SOUPAPE_G_3R_BOOST50');
      setBot1ExclureRollover(true);
      addToast('🧶 Bot 1 v2.6 Carpet + Propulseur Tome 4 + Hors Rollover chargé.', 'success');
    } else {
      setBot1ModeGroupe1('MICRO_RETEST_25_TP25R');
      setBot1FiltreAutorouteFvg('MAX_1_FVG');
      setBot1FiltreMaturiteLtf('MICROW_OU_LIGNE_DEPART_3B');
      setBot1ModeMM('DRAWDOWN_SCALING');
      setBot1ModeCarpet('DESACTIVE');
      setBot1ModePropulseur('DESACTIVE');
      setBot1ExclureRollover(false);
      addToast('🚀 Bot 1 v2.5 chargé (+ Micro-W H1 OU Ligne de Départ 3B · PF 1.42 CAL=OOS · +151.7R).', 'success');
    }
  };

  // Réglages de Bot 3 v1.1 — Bassin Overmitigation Cumulée & Ligne de Départ (3 Bougies H4/H1)
  const [bot3VersionPreset, setBot3VersionPreset] = useState<VersionHistoriqueBot3>('v1.1-cadence-om');
  const [bot3VersionMoteur, setBot3VersionMoteur] = useState<VersionMoteurBot3>('v1.1');
  const [bot3TimeframeLD, setBot3TimeframeLD] = useState<TimeframeLigneDepartBot3>('H4');
  const [bot3ModeTP, setBot3ModeTP] = useState<ModePlacementTPBot3>('PIVOT_EQUILIBRE_BASSIN_OM');
  const [bot3FenetreBassinH4, setBot3FenetreBassinH4] = useState<number>(75);
  const [bot3Profil, setBot3Profil] = useState<ProfilStrategieBot3>('CADENCE_RETEST_LIMITE');
  const [bot3ModeExec, setBot3ModeExec] = useState<ModeExecutionBot3>('RETEST_LIMITE_BORD');
  const [bot3OverlapPct, setBot3OverlapPct] = useState<number>(30);
  const [bot3MaxTaille, setBot3MaxTaille] = useState<number>(2.0);
  const [bot3MinUopDevant, setBot3MinUopDevant] = useState<number>(1.0);
  const [bot3MaxUopOppose, setBot3MaxUopOppose] = useState<number>(0.75);
  const [bot3ExigerPurgeBos, setBot3ExigerPurgeBos] = useState<boolean>(false);
  const [bot3TurboMacro, setBot3TurboMacro] = useState<boolean>(false);
  const [bot3RRCible, setBot3RRCible] = useState<number>(2.45);
  const [bot3Carpet15, setBot3Carpet15] = useState<boolean>(false);
  const [bot3ModeMM, setBot3ModeMM] = useState<ModeMoneyManagementBot3>('DRAWDOWN_SCALING');

  // ─── États dédiés à BOT 4 v1.1 — Autoroute Overmitigée (V0 / V6 / V9) ─────
  const [bot4ModeZoneDepart, setBot4ModeZoneDepart] = useState<ModeZoneDepartBot4>('V9_FILTRE_5B');
  const [bot4Timeframe, setBot4Timeframe] = useState<'H1' | 'H4'>('H4');
  const [bot4SeuilTouches, setBot4SeuilTouches] = useState<number>(10);
  const [bot4RatioDD, setBot4RatioDD] = useState<number>(1.2);
  const [bot4RRMin, setBot4RRMin] = useState<number>(2.0);
  const [bot4BreakEvenR, setBot4BreakEvenR] = useState<number>(0);
  const [bot4TimeStopB, setBot4TimeStopB] = useState<number>(0);
  const [bot4FiltreHeures, setBot4FiltreHeures] = useState<boolean>(false);

  // Applique en 1 clic n'importe quelle version archivée de Bot 3 (v1.0 ou v1.1)
  const appliquerPresetVersionBot3 = (ver: VersionHistoriqueBot3) => {
    setBot3VersionPreset(ver);
    const preset = PRESETS_VERSIONS_BOT3[ver];
    const p = preset.parametres;
    setBot3VersionMoteur(p.versionMoteur ?? 'v1.1');
    setBot3TimeframeLD(p.timeframeLigneDepart ?? 'H4');
    setBot3ModeTP(p.modePlacementTP ?? 'PIVOT_EQUILIBRE_BASSIN_OM');
    setBot3Profil(p.profilStrategie ?? 'CADENCE_RETEST_LIMITE');
    setBot3ModeExec(p.modeExecution ?? 'RETEST_LIMITE_BORD');
    setBot3OverlapPct(p.seuilOverlapPourcent ?? 30);
    setBot3ExigerPurgeBos(Boolean(p.exigerPurgeEtLegerBos ?? false));
    setBot3RRCible(p.ratioRRCible ?? 2.45);
    setBot3ModeMM(p.modeMoneyManagement ?? 'DRAWDOWN_SCALING');
    addToast(`${preset.nomCourt} : ${preset.description}`, 'success');
  };

  const appliquerProfilBot3 = (nouveauProfil: ProfilStrategieBot3) => {
    setBot3Profil(nouveauProfil);
    if (nouveauProfil === 'CADENCE_RETEST_LIMITE') {
      setBot3TimeframeLD('H4');
      setBot3ModeExec('RETEST_LIMITE_BORD');
      setBot3OverlapPct(30);
      setBot3MaxTaille(2.0);
      setBot3MinUopDevant(1.0);
      setBot3MaxUopOppose(0.75);
      setBot3ExigerPurgeBos(false);
      setBot3RRCible(2.45);
      addToast('⚡ Bot 3 : Mode Cadence Élargie / Retest Limite activé (SL court sur bord 3B).', 'success');
    } else if (nouveauProfil === 'CADENCE_PURGE_ELARGIE') {
      setBot3TimeframeLD('H4');
      setBot3ModeExec('CASSURE_FRACTALE_H1');
      setBot3OverlapPct(30);
      setBot3MaxTaille(2.0);
      setBot3MinUopDevant(0.9);
      setBot3MaxUopOppose(0.8);
      setBot3ExigerPurgeBos(true);
      setBot3RRCible(2.2);
      addToast('⚖️ Bot 3 : Mode Cadence Purge + BOS Élargie activé.', 'info');
    } else if (nouveauProfil === 'SNIPER_CHIRURGICAL') {
      setBot3TimeframeLD('H4');
      setBot3ModeExec('CASSURE_FRACTALE_H1');
      setBot3OverlapPct(42);
      setBot3MaxTaille(1.95);
      setBot3MinUopDevant(1.1);
      setBot3MaxUopOppose(0.65);
      setBot3ExigerPurgeBos(true);
      setBot3RRCible(2.2);
      addToast('🎯 Bot 3 : Mode Sniper Chirurgical activé (Purge+BOS + Overlap >= 42% · WR OOS 40.6% · PF OOS 1.31).', 'success');
    } else if (nouveauProfil === 'FRACTAL_H1_BASSIN_OM') {
      setBot3VersionMoteur('v1.1');
      setBot3TimeframeLD('HYBRIDE_H4_OU_H1');
      setBot3ModeTP('PIVOT_EQUILIBRE_BASSIN_OM');
      setBot3ModeExec('CASSURE_FRACTALE_H1');
      setBot3OverlapPct(42);
      setBot3MaxTaille(1.95);
      setBot3MinUopDevant(0.85);
      setBot3MaxUopOppose(0.65);
      setBot3ExigerPurgeBos(true);
      setBot3RRCible(2.4);
      addToast('🔬 Bot 3 v1.1 : Ligne de Départ Fractale H1/H4 + Bassin Overmitigé activée !', 'success');
    }
  };

  // Réglages simples de Bot 2 — Portefeuille Prix Décorrélé
  const [bot2ActiverConnors, setBot2ActiverConnors] = useState<boolean>(true);
  const [bot2ActiverSMC, setBot2ActiverSMC] = useState<boolean>(true);
  const [bot2SeuilRSI, setBot2SeuilRSI] = useState<number>(10);
  const [bot2SwingSMC, setBot2SwingSMC] = useState<number>(8);
  const [bot2CoussinSL, setBot2CoussinSL] = useState<number>(10);

  // ─── Paramètres de configuration du Bot ─────────────────────────────────
  const [palierTPVise, setPalierTPVise] = useState<'AUTO' | 'TP1' | 'TP2' | 'TP3'>('TP1');
  const [typeChevauchement, setTypeChevauchement] = useState<TypeChevauchementUOP>('CORPS_ET_MECHES');
  const [capitalInitial, setCapitalInitial] = useState<number>(10000);
  const [risquePourcent, setRisquePourcent] = useState<number>(1.0);
  const [spreadPips, setSpreadPips] = useState<number>(1.0);
  const [commissionPips, setCommissionPips] = useState<number>(0.0);

  // ─── 🔬 Mode Fractal Multi-Timeframe (Architecture Modulaire 3 Couches) ───
  const [activerModeFractal, setActiverModeFractal] = useState<boolean>(false);
  const [timeframeHTFFractal, setTimeframeHTFFractal] = useState<string>('4h');
  const [modeEntreeFractal, setModeEntreeFractal] =
    useState<ModeEntreeFractal>('DIRECT_OB_CASCADE');
  const [plageRechercheHTF, setPlageRechercheHTF] =
    useState<PlageRechercheHTF>('SL_VERS_CLOTURE_B2');
  const [timeframeOBFractal, setTimeframeOBFractal] = useState<string>('15m');
  const [timeframeConfirmationFractal, setTimeframeConfirmationFractal] = useState<string>('15m');
  const [niveauEntreeOBFractal, setNiveauEntreeOBFractal] =
    useState<NiveauEntreeOB>('BORD_EXTERNE');
  const [porteeDetectionOBFractal, setPorteeDetectionOBFractal] =
    useState<PorteeDetectionOB>('AVANT_CONFIRMATION_HTF');
  const [rangMinOBFractal, setRangMinOBFractal] = useState<number>(2);
  const [maxTentativesFractal, setMaxTentativesFractal] = useState<number>(4);
  const [filtreZoneOBFractal, setFiltreZoneOBFractal] = useState<
    'TOUTE_LA_PLAGE' | 'TOUT_OB_PROTEGE' | 'DERNIER_OB_UNIQUEMENT'
  >('TOUTE_LA_PLAGE');
  const [resultatsTournoi, setResultatsTournoi] = useState<ResultatVarianteTournoi[] | null>(null);
  const [enTournoi, setEnTournoi] = useState<boolean>(false);
  
  // ─── Réglages de Fréquence des Setups SMC (Répond à la rareté des positions) ───
  const [modeFrequence, setModeFrequence] = useState<'DYNAMIQUE' | 'EQUILIBRE' | 'STRICT' | 'PERSONNALISE'>('DYNAMIQUE');
  const [scoreShvedMin, setScoreShvedMin] = useState<number>(10);
  const [exigerAutoroute, setExigerAutoroute] = useState<boolean>(false);
  const [seuilAutoroute, setSeuilAutoroute] = useState<number>(1.5);
  const [activerFiltrePlageTP, setActiverFiltrePlageTP] = useState<boolean>(false);
  const [enSimulation, setEnSimulation] = useState<boolean>(false);

  // Sélecteur de mode de fréquence en 1 clic
  const changerModeFrequence = (nouveauMode: 'DYNAMIQUE' | 'EQUILIBRE' | 'STRICT') => {
    setModeFrequence(nouveauMode);
    if (nouveauMode === 'DYNAMIQUE') {
      setScoreShvedMin(10);
      setExigerAutoroute(false);
      setActiverFiltrePlageTP(false);
      addToast('⚡ Mode Dynamique : Filtres assouplis pour capturer un grand nombre de positions.', 'info');
    } else if (nouveauMode === 'EQUILIBRE') {
      setScoreShvedMin(15);
      setExigerAutoroute(true);
      setSeuilAutoroute(1.5);
      setActiverFiltrePlageTP(false);
      addToast('🎯 Mode Équilibré : Filtres calibrés (Autoroute fluide seuil 1.5).', 'info');
    } else if (nouveauMode === 'STRICT') {
      setScoreShvedMin(25);
      setExigerAutoroute(true);
      setSeuilAutoroute(2.5);
      setActiverFiltrePlageTP(true);
      addToast('🏛️ Mode Strict : Filtres institutionnels stricts (très peu de positions, ultra-sélectif).', 'info');
    }
  };

  // ─── Filtre et recherche dans le tableau des trades ─────────────────────
  const [filtreResultat, setFiltreResultat] = useState<'tous' | 'win' | 'loss' | 'breakeven'>('tous');
  const [rechercheTrade, setRechercheTrade] = useState<string>('');
  const [ongletVue, setOngletVue] = useState<'journal' | 'equity' | 'historique' | 'analytics'>('journal');
  const [tradeSelectionne, setTradeSelectionne] = useState<TradeBotSimule | null>(null);

  // ─── Action : Chargement des données de marché autonome (Multi-Années supporté) ───
  const telechargerDonnees = async () => {
    setEnTelechargement(true);
    try {
      addToast(`Chargement de ${paireChoisie} (${anneeChoisie})...`, 'info');
      
      // 1. Récupération des bougies M1 (avec notification si multi-années cumulées)
      const bougiesM1 = await chargerBougiesM1(
        paireChoisie,
        anneeChoisie,
        (anneeEnCours, index, total) => {
          if (total > 1) {
            addToast(`Téléchargement de l'année ${anneeEnCours} (${index}/${total})...`, 'info');
          }
        }
      );

      // 2. Enregistrement M1 et agrégation vers le timeframe choisi
      setDonneesM1(bougiesM1);
      setPaireCloud(paireChoisie);
      setAnneeCloud(anneeChoisie);
      setTimeframeSauvegarde(timeframeChoisi);

      const bougiesAgregees = agregerBougies(bougiesM1, timeframeChoisi);
      chargerDonneesDansStore(bougiesAgregees, paireChoisie);

      addToast(
        `✅ Données prêtes : ${bougiesAgregees.length} bougies chargées (${paireChoisie} · ${anneeChoisie} · ${timeframeChoisi})`,
        'success'
      );
    } catch (err: any) {
      console.error('❌ [BotWorkspace] Erreur chargement données :', err);
      addToast(`Erreur chargement : ${err?.message || 'Vérifiez la connexion.'}`, 'error');
    } finally {
      setEnTelechargement(false);
    }
  };

  // ─── Chargement automatique au montage si aucune bougie n'est chargée ────
  React.useEffect(() => {
    if (!donneesCompletes || donneesCompletes.length === 0) {
      telechargerDonnees();
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // UT LTF effective selon le mode d'entrée choisi
  const tfExecutionFractal =
    modeEntreeFractal === 'CONFIRMATION_DOJI_LTF'
      ? timeframeConfirmationFractal
      : timeframeOBFractal;

  // Paramètres SMC communs réutilisés entre simulation, tournoi et testeur visuel
  const construireParametresSMC = () => ({
    palierTPVise,
    typeChevauchementUOP: typeChevauchement,
    scoreMinimumShved: scoreShvedMin,
    exigerAutorouteUOP: exigerAutoroute,
    minTauxChevauchementAutoroute: seuilAutoroute,
    activerFiltrePlageTP,
    exigerDebutEtFinDansPlage: false,
    maxLookbackBars: donneesCompletes.length,
    plageRechercheHTF,
  });

  // Options complètes du Mode Fractal
  const construireOptionsModeFractal = () => ({
    actif: activerModeFractal,
    timeframeHTF: timeframeHTFFractal,
    timeframeLTF: tfExecutionFractal,
    timeframeOB: timeframeOBFractal,
    timeframeConfirmation: timeframeConfirmationFractal,
    modeEntreeFractal,
    plageRechercheHTF,
    niveauEntreeOB: niveauEntreeOBFractal,
    porteeDetectionOB: porteeDetectionOBFractal,
    rangMinOB: rangMinOBFractal,
    maxTentativesParSetupHTF: maxTentativesFractal,
    filtreZoneOB: filtreZoneOBFractal,
  });

  // ─── Action : Lancement de la simulation du Bot ──────────────────────────
  const lancerSimulation = () => {
    if (!donneesCompletes || donneesCompletes.length < 30) {
      addToast(
        '⚠️ Aucune donnée disponible. Cliquez sur "Charger les données" ci-dessous d\'abord.',
        'info'
      );
      return;
    }

    setEnSimulation(true);

    try {
      let rapport;
      let tfSession = timeframeActuel;

      if (moteurBotActif === 'BOT1_MACRO') {
        const utiliseH1 =
          bot1FiltreMaturiteLtf !== 'DESACTIVE' ||
          bot1ModeGroupe1 === 'DIRECT_H1_6B' ||
          bot1ModeGroupe1 === 'MICRO_RETEST_25_TP25R' ||
          bot1ModeGroupe1 === 'LIGNE_DEPART_3B_RETEST_LIMITE' ||
          bot1ModeGroupe2 === 'BOS_H1_APRES_H4' ||
          bot1ModeGroupe2 === 'FRACTIONNE_50_OB';
        tfSession = utiliseH1 ? 'D1➔H4➔H1' : 'D1➔H4';
        rapport = executerSimulationBot1MacroFractal(donneesCompletes, {
          donneesM1: donneesM1 && donneesM1.length > 200 ? donneesM1 : undefined,
          paire: paireActuelle,
          timeframe: timeframeActuel,
          capitalInitial,
          risquePourcent,
          spreadPips,
          commissionPips,
          parametresBot1: {
            activerUS2YFade: bot1ActiverUS2Y,
            activerVIXPanique: bot1ActiverVIX,
            activerEcartEurUs2Y: bot1ActiverEurUs,
            filtreStructureBosD1: bot1FiltreBosD1,
            filtreAutorouteFvg: bot1FiltreAutorouteFvg,
            filtreMaturiteLtf: bot1FiltreMaturiteLtf,
            modeEntreeGroupe1: bot1ModeGroupe1,
            modeEntreeGroupe2: bot1ModeGroupe2,
            fenetreRechercheJours: bot1FenetreG1,
            fenetreRechercheVixJours: bot1FenetreG2,
            rrCibleD1: bot1RRCibleD1,
            dureeMaxTradeJours: bot1DureeMaxG1,
            dureeMaxTradeVixJours: bot1DureeMaxG2,
            modeMoneyManagement: bot1ModeMM,
            modeCarpet: bot1ModeCarpet,
            partCarpetPourcent: bot1PartCarpetPct,
            modePropulseurTome4: bot1ModePropulseur,
            exclureRolloverUtc: bot1ExclureRollover,
          },
        });
      } else if (moteurBotActif === 'BOT3_LIGNE_DEPART') {
        tfSession = bot3TimeframeLD === 'H4' ? 'H4➔H1' : `H4➔LD_${bot3TimeframeLD}`;
        rapport = executerSimulationBot3LigneDepartUop(donneesCompletes, {
          donneesM1: donneesM1 && donneesM1.length > 200 ? donneesM1 : undefined,
          paire: paireActuelle,
          timeframe: timeframeActuel,
          capitalInitial,
          risquePourcent,
          spreadPips,
          commissionPips,
          parametresBot3: {
            versionMoteur: bot3VersionMoteur,
            timeframeLigneDepart: bot3TimeframeLD,
            modePlacementTP: bot3ModeTP,
            fenetreBassinOvermitigationH4: bot3FenetreBassinH4,
            profilStrategie: bot3Profil,
            modeExecution: bot3ModeExec,
            seuilOverlapPourcent: bot3OverlapPct,
            maxRatioTailleBougies: bot3MaxTaille,
            minAutorouteDevantAtr: bot3MinUopDevant,
            maxAutorouteOpposeeAtr: bot3MaxUopOppose,
            exigerPurgeEtLegerBos: bot3ExigerPurgeBos,
            activerTurboMacroOptionnel: bot3TurboMacro,
            ratioRRCible: bot3RRCible,
            activerCarpetRunner15: bot3Carpet15,
            modeMoneyManagement: bot3ModeMM,
          },
        });
      } else if (moteurBotActif === 'BOT4_AUTOROUTE') {
        tfSession = bot4Timeframe;
        rapport = executerSimulationBot4Autoroute(donneesCompletes, {
          donneesM1: donneesM1 && donneesM1.length > 200 ? donneesM1 : undefined,
          paire: paireActuelle,
          timeframe: timeframeActuel,
          capitalInitial,
          risquePourcent,
          spreadPips,
          commissionPips,
          parametresBot4: {
            modeZoneDepart: bot4ModeZoneDepart,
            timeframeTravail: bot4Timeframe,
            seuilTouchesMedDevant: bot4SeuilTouches,
            ratioMinDevantDerriere: bot4RatioDD,
            rrMinimum: bot4RRMin,
            seuilBreakEvenR: bot4BreakEvenR,
            bougiesTimeStop: bot4TimeStopB,
            filtrerClotures00_16_20: bot4FiltreHeures,
          },
        });
      } else if (moteurBotActif === 'BOT2_PRIX') {
        tfSession = 'D1+H4';
        rapport = executerSimulationBot2PortefeuillePrix(donneesCompletes, {
          donneesM1: donneesM1 && donneesM1.length > 200 ? donneesM1 : undefined,
          paire: paireActuelle,
          timeframe: timeframeActuel,
          capitalInitial,
          risquePourcent,
          spreadPips,
          commissionPips,
          parametresBot2: {
            activerConnorsD1: bot2ActiverConnors,
            activerSMCSimpleH4: bot2ActiverSMC,
            seuilRSIConnors: bot2SeuilRSI,
            swingLengthSMC: bot2SwingSMC,
            coussinSLSMCPourcent: bot2CoussinSL,
          },
        });
      } else {
        tfSession = activerModeFractal
          ? `${timeframeHTFFractal.toUpperCase()}➔${tfExecutionFractal.toUpperCase()}`
          : timeframeActuel;

        rapport = executerSimulationOrchestrateurSMC(donneesCompletes, {
          capitalInitial,
          risquePourcent,
          paire: paireActuelle,
          timeframe: timeframeActuel,
          donneesM1: donneesM1 && donneesM1.length > 0 ? donneesM1 : donneesCompletes,
          modeFractal: construireOptionsModeFractal(),
          parametresSMC: construireParametresSMC(),
          spreadPips,
          commissionPips,
        });
      }

      const nouvelleSession = enregistrerRapportSimulation(rapport, paireActuelle, tfSession);

      addToast(
        `✅ Simulation terminée : ${nouvelleSession.totalTrades} trades exécutés (Win Rate : ${nouvelleSession.winratePourcentage}% · PF : ${nouvelleSession.profitFactor})`,
        'success'
      );
      setOngletVue(moteurBotActif === 'ORCHESTRATEUR_SMC' && activerModeFractal ? 'analytics' : 'journal');
    } catch (erreur) {
      console.error('❌ [BotBacktest] Erreur exécution simulation :', erreur);
      addToast('Erreur lors de la simulation du bot.', 'error');
    } finally {
      setEnSimulation(false);
    }
  };

  // ─── Action : Ouvrir Bot 1, Bot 2 ou Bot 3 directement sur le graphique Replay ──
  const ouvrirBotVisuelSurReplay = (
    cible: 'BOT1_MACRO' | 'BOT2_PRIX' | 'BOT3_LIGNE_DEPART' | 'BOT4_AUTOROUTE'
  ) => {
    if (!donneesCompletes || donneesCompletes.length < 30) {
      addToast('⚠️ Chargez d\'abord les bougies ci-dessus avant d\'ouvrir le Replay visuel.', 'info');
      return;
    }

    const idScriptCible =
      cible === 'BOT1_MACRO'
        ? 'script-bot1-macro-fractal'
        : cible === 'BOT3_LIGNE_DEPART'
          ? 'script-bot3-ligne-depart-uop'
          : cible === 'BOT4_AUTOROUTE'
            ? 'script-bot4-autoroute-overmitigee'
            : 'script-bot2-portefeuille-prix';

    // Met à jour la visibilité et les réglages de l'indicateur du bot sélectionné
    const scripts = recupererIndicateursStockes();
    for (const s of scripts) {
      if (
        s.id === 'script-bot1-macro-fractal' ||
        s.id === 'script-bot2-portefeuille-prix' ||
        s.id === 'script-bot3-ligne-depart-uop' ||
        s.id === 'script-bot4-autoroute-overmitigee'
      ) {
        const estCible = s.id === idScriptCible;
        const nouveauxParams =
          cible === 'BOT1_MACRO' && estCible
            ? {
                ...s.parametres,
                activerUS2YFade: bot1ActiverUS2Y,
                activerVIXPanique: bot1ActiverVIX,
                activerEcartEurUs2Y: bot1ActiverEurUs,
                filtreStructureBosD1: bot1FiltreBosD1,
                filtreAutorouteFvg: bot1FiltreAutorouteFvg,
                filtreMaturiteLtf: bot1FiltreMaturiteLtf,
                modeEntreeGroupe1: bot1ModeGroupe1,
                modeEntreeGroupe2: bot1ModeGroupe2,
                fenetreRechercheJours: bot1FenetreG1,
                fenetreRechercheVixJours: bot1FenetreG2,
                rrCibleD1: bot1RRCibleD1,
                dureeMaxTradeJours: bot1DureeMaxG1,
                dureeMaxTradeVixJours: bot1DureeMaxG2,
                modeCarpet: bot1ModeCarpet,
                partCarpetPourcent: bot1PartCarpetPct,
                exclureRolloverUtc: bot1ExclureRollover,
                spreadFraisPips: spreadPips,
                commissionPips,
              }
            : cible === 'BOT3_LIGNE_DEPART' && estCible
              ? {
                  ...s.parametres,
                  versionMoteur: bot3VersionMoteur,
                  timeframeLigneDepart: bot3TimeframeLD,
                  modePlacementTP: bot3ModeTP,
                  fenetreBassinOvermitigationH4: bot3FenetreBassinH4,
                  profilStrategie: bot3Profil,
                  modeExecution: bot3ModeExec,
                  seuilOverlapPourcent: bot3OverlapPct,
                  maxRatioTailleBougies: bot3MaxTaille,
                  minAutorouteDevantAtr: bot3MinUopDevant,
                  maxAutorouteOpposeeAtr: bot3MaxUopOppose,
                  exigerPurgeEtLegerBos: bot3ExigerPurgeBos,
                  activerTurboMacroOptionnel: bot3TurboMacro,
                  ratioRRCible: bot3RRCible,
                  activerCarpetRunner15: bot3Carpet15,
                  spreadFraisPips: spreadPips,
                  commissionPips,
                  afficherBoiteLigneDepart: true,
                  afficherCouloirUop: true,
                  afficherMarqueurPurge: true,
                  afficherZonesPositions: true,
                  afficherBandeauStats: true,
                }
              : cible === 'BOT4_AUTOROUTE' && estCible
                ? {
                    ...s.parametres,
                    modeZoneDepart: bot4ModeZoneDepart,
                    timeframeTravail: bot4Timeframe,
                    seuilTouchesMedDevant: bot4SeuilTouches,
                    ratioMinDevantDerriere: bot4RatioDD,
                    rrMinimum: bot4RRMin,
                    seuilBreakEvenR: bot4BreakEvenR,
                    bougiesTimeStop: bot4TimeStopB,
                    filtrerClotures00_16_20: bot4FiltreHeures,
                    spreadFraisPips: spreadPips,
                    commissionPips,
                    afficherCouloirOM: true,
                    afficherLigneDepart: true,
                    afficherZonesPositions: true,
                    afficherBandeauStats: true,
                  }
              : cible === 'BOT2_PRIX' && estCible
                ? {
                    ...s.parametres,
                    activerConnorsD1: bot2ActiverConnors,
                    activerSMCSimpleH4: bot2ActiverSMC,
                    seuilRSIConnors: bot2SeuilRSI,
                    swingLengthSMC: bot2SwingSMC,
                    coussinSLSMCPourcent: bot2CoussinSL,
                    spreadFraisPips: spreadPips,
                    commissionPips,
                  }
                : s.parametres;

        sauvegarderIndicateurStocke({
          ...s,
          visibleSurGraphique: estCible,
          parametres: nouveauxParams,
          misAJourLe: new Date().toISOString(),
        });
      }
    }
    chargerScriptsIndicateurs();

    // Passe le graphique en H4 pour Bot 3 (ou H1 si la Ligne de Départ H1 est activée afin de voir les 3 bougies H1)
    // ou H1 pour les entrées LTF H1 de Bot 1 si on dispose de M1
    if (donneesM1 && donneesM1.length > 200) {
      const tfCibleReplay =
        (cible === 'BOT4_AUTOROUTE' && bot4Timeframe === 'H1') ||
        (cible === 'BOT3_LIGNE_DEPART' && bot3TimeframeLD !== 'H4') ||
        (cible === 'BOT1_MACRO' &&
          (bot1FiltreMaturiteLtf !== 'DESACTIVE' ||
            bot1ModeGroupe1 === 'DIRECT_H1_6B' ||
            bot1ModeGroupe1 === 'MICRO_RETEST_25_TP25R' ||
            bot1ModeGroupe1 === 'LIGNE_DEPART_3B_RETEST_LIMITE' ||
            bot1ModeGroupe2 === 'BOS_H1_APRES_H4' ||
            bot1ModeGroupe2 === 'FRACTIONNE_50_OB'))
          ? '1h'
          : '4h';
      const bougiesReplay = agregerBougies(donneesM1, tfCibleReplay);
      if (bougiesReplay.length > 30) {
        chargerDonneesDansStore(bougiesReplay, paireActuelle);
        setTimeframeSauvegarde(tfCibleReplay);
      }
    }

    addToast(
      `👁️ ${
        cible === 'BOT1_MACRO'
          ? `Bot 1 (${bot1VersionPreset}) — Macro-Fractal`
          : cible === 'BOT3_LIGNE_DEPART'
            ? 'Bot 3 — Ligne de Départ 3B & Autoroute UOP'
            : cible === 'BOT4_AUTOROUTE'
              ? `Bot 4 v1.0 — Autoroute Overmitigée (${bot4Timeframe})`
              : 'Bot 2 — Portefeuille Prix'
      } activé sur le graphique Replay !`,
      'success'
    );
    setSearchParams({ mode: 'manuel' });
  };

  // ─── Action : Lancer le Tournoi Comparatif des 6 Variantes Fractales ─────
  const lancerTournoiVariantes = () => {
    if (!donneesCompletes || donneesCompletes.length < 30) {
      addToast('⚠️ Chargez d\'abord les bougies pour comparer les variantes.', 'info');
      return;
    }

    setEnTournoi(true);
    try {
      const resultats = executerTournoiVariantesFractales(donneesCompletes, {
        capitalInitial,
        risquePourcent,
        paire: paireActuelle,
        timeframe: timeframeActuel,
        donneesM1: donneesM1 && donneesM1.length > 0 ? donneesM1 : donneesCompletes,
        modeFractal: construireOptionsModeFractal(),
        parametresSMC: construireParametresSMC(),
        spreadPips,
        commissionPips,
      });
      setResultatsTournoi(resultats);
      setOngletVue('analytics');
      addToast(
        `🏆 Tournoi terminé : ${resultats.length} variantes comparées sur ${timeframeHTFFractal.toUpperCase()} !`,
        'success'
      );
    } catch (erreur) {
      console.error('❌ [BotBacktest] Erreur tournoi variantes :', erreur);
      addToast('Erreur lors du calcul du tournoi comparatif.', 'error');
    } finally {
      setEnTournoi(false);
    }
  };

  // Applique en 1 clic une variante du Tournoi dans la configuration active
  const appliquerVarianteTournoi = (v: ResultatVarianteTournoi) => {
    if (v.modeEntree === 'HTF_PUR') {
      setActiverModeFractal(false);
      addToast(`✅ Configuration basculée sur ${v.nom}.`, 'info');
      return;
    }
    setActiverModeFractal(true);
    setModeEntreeFractal(v.modeEntree);
    if (v.filtreZoneOB) setFiltreZoneOBFractal(v.filtreZoneOB);
    if (v.rangMinOB) setRangMinOBFractal(v.rangMinOB);
    addToast(`✅ Variante "${v.nom}" appliquée !`, 'success');
  };

  // ─── Action : Lancer le Testeur de Stratégie Visuel (Style MT5) ──────────
  const lancerBacktestVisuelStyleMT5 = () => {
    if (!donneesCompletes || donneesCompletes.length < 30) {
      addToast(
        '⚠️ Aucune donnée disponible. Cliquez sur "Charger les Bougies" d\'abord.',
        'info'
      );
      return;
    }

    const tfInitialGraphique = activerModeFractal ? tfExecutionFractal : timeframeChoisi;
    setTimeframeSauvegarde(tfInitialGraphique);

    demarrerTesteurVisuelBot({
      actif: true,
      modeFractal: activerModeFractal,
      timeframeHTF: timeframeHTFFractal,
      timeframeLTF: tfExecutionFractal,
      timeframeOB: timeframeOBFractal,
      timeframeConfirmation: timeframeConfirmationFractal,
      modeEntreeFractal,
      plageRechercheHTF,
      niveauEntreeOB: niveauEntreeOBFractal,
      porteeDetectionOB: porteeDetectionOBFractal,
      rangMinOB: rangMinOBFractal,
      maxTentativesParSetupHTF: maxTentativesFractal,
      filtreZoneOB: filtreZoneOBFractal,
      capitalInitial,
      risquePourcent,
      spreadPips,
      commissionPips,
      pauseAutoSurSetupHTF: false,
      pauseAutoSurTradeLTF: false,
      parametresSMC: construireParametresSMC(),
    });

    // Positionner le Replay vers le début (bougie 80) pour voir défiler les bougies comme sur MT5
    const idxDepart = Math.min(80, Math.max(20, Math.floor(donneesCompletes.length * 0.1)));
    couperReplayAIndex(idxDepart);
    setEstEnLecture(true);

    addToast(
      `🎬 Testeur Visuel MT5 démarré (${activerModeFractal ? `Fractal ${timeframeHTFFractal.toUpperCase()} ➔ ${tfExecutionFractal.toUpperCase()}` : tfInitialGraphique.toUpperCase()}) ! Basculez librement d'UT pendant le défilement.`,
      'success'
    );
    setSearchParams({ mode: 'manuel' });
  };

  // ─── Action : Replay Link (Positionnement Précis sur le Graphique Replay) ─
  const voirTradeSurGraphique = (trade: TradeBotSimule) => {
    // Conversion robuste du timestamp (supporte string timestamp '1735750800', number, ou ISO)
    const rawDate = trade.dateEntree;
    const numVal = Number(rawDate);
    const timestampUnix = !isNaN(numVal) && numVal > 100000
      ? (numVal > 1e11 ? Math.floor(numVal / 1000) : Math.floor(numVal))
      : Math.floor(new Date(rawDate).getTime() / 1000);

    // Configuration de la restauration automatique dans le store
    lancerRestaurationContexte({
      pair: sessionActive?.paire || paireActuelle,
      annee: anneeCloud || anneeChoisie || '2025',
      timeframe: sessionActive?.timeframe || timeframeActuel,
      timestamp: timestampUnix,
      position: {
        direction: trade.direction,
        prixEntree: trade.prixEntree,
        stopLoss: trade.stopLoss,
        takeProfit: trade.takeProfit,
      },
      tradeInfo: {
        id: trade.id,
        titre: `[Bot SMC] ${trade.direction.toUpperCase()} @ ${trade.prixEntree}`,
        setupName: "Chef d'Orchestre SMC",
      },
    });

    addToast(`Graphique Replay positionné sur l'entrée du trade (${trade.prixEntree})`, 'info');

    // Bascule vers le mode manuel (déclenche la vue Replay)
    setSearchParams({ mode: 'manuel' });
  };

  // ─── Action : Copier vers le Journal Personnel ───────────────────────────
  const copierVersJournalManuel = (trade: TradeBotSimule) => {
    try {
      const nouveauTrade = {
        id: crypto.randomUUID(),
        user_id: 'local-user',
        pair: sessionActive?.paire || paireActuelle,
        direction: trade.direction,
        entry_price: trade.prixEntree,
        stop_loss: trade.stopLoss,
        take_profit: trade.takeProfit,
        exit_price: trade.prixSortie,
        pnl: trade.pnlMontant,
        rr_realized: trade.ratioRR,
        result: trade.resultat,
        timeframe: sessionActive?.timeframe || timeframeActuel,
        created_at: new Date(trade.dateEntree).toISOString(),
        notes: `[Bot SMC Copié] ${trade.commentaire || ''} · Résultat : ${trade.resultat.toUpperCase()}`,
        status: 'closed' as const,
      };

      addTradeManuel(nouveauTrade as any);
      addToast('✅ Trade copié avec succès dans votre Journal Manuel !', 'success');
    } catch (err) {
      console.error('❌ [BotWorkspace] Erreur copie trade :', err);
      addToast('Impossible de copier le trade dans le journal.', 'error');
    }
  };

  // ─── Action : Export CSV des trades de la session ────────────────────────
  const exporterCsvTrades = () => {
    if (!sessionActive || sessionActive.trades.length === 0) return;

    const entetes = ['ID,Date,Direction,Prix Entree,Stop Loss,Take Profit,Sortie,Resultat,RR,PnL $,Commentaire'];
    const lignes = sessionActive.trades.map((t) =>
      `"${t.id}","${t.dateEntree}","${t.direction}","${t.prixEntree}","${t.stopLoss}","${t.takeProfit}","${t.prixSortie}","${t.resultat}","${t.ratioRR}","${t.pnlMontant}","${t.commentaire || ''}"`
    );

    const contenuCsv = [entetes, ...lignes].join('\n');
    const blob = new Blob([contenuCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const lien = document.createElement('a');
    lien.setAttribute('href', url);
    lien.setAttribute('download', `trades_bot_${sessionActive.paire}_${Date.now()}.csv`);
    document.body.appendChild(lien);
    lien.click();
    document.body.removeChild(lien);
    addToast('✅ Fichier CSV exporté avec succès !', 'success');
  };

  // Filtrage des trades de la session active
  const tradesFiltres = useMemo(() => {
    if (!sessionActive || !sessionActive.trades) return [];
    return sessionActive.trades.filter((t) => {
      if (filtreResultat !== 'tous' && t.resultat !== filtreResultat) return false;
      if (rechercheTrade.trim() !== '') {
        const query = rechercheTrade.toLowerCase();
        const directionMatch = t.direction.toLowerCase().includes(query);
        const commentMatch = (t.commentaire || '').toLowerCase().includes(query);
        const dateMatch = t.dateEntree.toLowerCase().includes(query);
        if (!directionMatch && !commentMatch && !dateMatch) return false;
      }
      return true;
    });
  }, [sessionActive, filtreResultat, rechercheTrade]);

  return (
    <div className="flex flex-col gap-5 p-4 md:p-6 max-w-7xl mx-auto w-full text-txt pb-20">
      {/* ─── En-tête : Présentation du Studio Bots ─────────────────────────── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface border border-border rounded-xl p-4 md:p-5 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">🤖</span>
            <h1 className="text-lg md:text-xl font-bold tracking-tight text-txt">
              Studio & Journal des Bots de Trading
            </h1>
            <span className="bg-accent/15 text-accent text-xs font-semibold px-2.5 py-0.5 rounded-full border border-accent/20">
              Chef d'Orchestre SMC
            </span>
          </div>
          <p className="text-xs md:text-sm text-txt3">
            Simulez vos stratégies algorithmiques en temps réel, visualisez chaque setup sur le Replay graphique et enrichissez votre journal.
          </p>
        </div>

        {/* Badge Dataset Actif */}
        <div className="flex items-center gap-3 bg-surface2 border border-border/80 px-3.5 py-2 rounded-lg text-xs self-start md:self-auto">
          <div className="flex flex-col">
            <span className="text-txt3 text-[11px] uppercase font-semibold">Dataset Actif</span>
            <span className="font-semibold text-txt">
              {paireActuelle} · {timeframeActuel} ({donneesCompletes?.length || 0} bougies)
            </span>
          </div>
        </div>
      </div>

      {/* ─── Panneau 1 : Sélecteur de Données Cloud Intégré (Option B) ─────── */}
      <div className="bg-surface border border-border rounded-xl p-4 md:p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-base">📡</span>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-txt">
              Chargement des Données de Marché (Cloud / Cache Offline)
            </h2>
          </div>
          <span className="text-[11px] text-txt3">
            Télécharge ou lit depuis IndexedDB en 1 clic
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          {/* Paire */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-txt3 uppercase">Actif / Paire</label>
            <select
              value={paireChoisie}
              onChange={(e) => setPaireChoisie(e.target.value)}
              className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
            >
              {PAIRES_CLOUD_DISPONIBLES.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          {/* Année / Plage multi-années */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-txt3 uppercase">Année / Séance</label>
            <select
              value={anneeChoisie}
              onChange={(e) => setAnneeChoisie(e.target.value)}
              className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
            >
              <optgroup label="✨ Séances Multi-Années Cumulées">
                {PRESETS_MULTI_ANNEES.map((preset) => (
                  <option key={preset.valeur} value={preset.valeur}>
                    {preset.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="📅 Années Individuelles">
                {ANNEES_CLOUD_DISPONIBLES.map((a) => (
                  <option key={a} value={a}>{a}</option>
                ))}
              </optgroup>
            </select>
          </div>

          {/* Timeframe */}
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-txt3 uppercase">Timeframe (UT)</label>
            <select
              value={timeframeChoisi}
              onChange={(e) => setTimeframeChoisi(e.target.value)}
              className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
            >
              {TIMEFRAMES_DISPONIBLES.map((tf) => (
                <option key={tf.value} value={tf.value}>{tf.label} ({tf.value})</option>
              ))}
            </select>
          </div>

          {/* Bouton de chargement */}
          <div className="flex items-end">
            <button
              id="btn-charger-bougies"
              onClick={telechargerDonnees}
              disabled={enTelechargement}
              className={cn(
                'w-full py-1.5 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all shadow-xs',
                enTelechargement
                  ? 'bg-surface2 text-txt3 cursor-not-allowed border border-border'
                  : 'bg-surface2 hover:bg-surface2/80 text-txt border border-border hover:border-accent'
              )}
            >
              {enTelechargement ? (
                <>
                  <span className="animate-spin text-xs">⏳</span>
                  <span>Téléchargement...</span>
                </>
              ) : (
                <>
                  <span>📥</span>
                  <span>Charger les Bougies</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Panneau 2 : Configuration du Bot & Simulation ──────────────────── */}
      <div className="bg-surface border border-border rounded-xl p-4 md:p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-base">⚙️</span>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-txt">
              Choix & Paramètres du Bot Algorithmique
            </h2>
          </div>
          <span className="text-xs text-txt3">
            Moteur actif :{' '}
            <strong className="text-txt font-semibold">
              {moteurBotActif === 'BOT1_MACRO'
                ? `🤖 Bot 1 (${bot1VersionPreset}) — Macro-Fractal (US 2Y + VIX + Micro-W / LD 3B)`
                : moteurBotActif === 'BOT3_LIGNE_DEPART'
                  ? '🚌 Bot 3 — Sprint Overmitigation & Ligne de Départ (3 Bougies)'
                  : moteurBotActif === 'BOT4_AUTOROUTE'
                    ? `🛣️ Bot 4 v1.0 — Autoroute Overmitigée (${bot4Timeframe})`
                    : moteurBotActif === 'BOT2_PRIX'
                    ? '🤖 Bot 2 — Portefeuille Prix (Connors D1 + SMC V2 Simple)'
                    : "👑 Chef d'Orchestre SMC (Doji + Shved + UOP)"}
            </strong>
          </span>
        </div>

        {/* Sélecteur des 5 Bots */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <button
            type="button"
            onClick={() => setMoteurBotActif('BOT4_AUTOROUTE')}
            className={cn(
              'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
              moteurBotActif === 'BOT4_AUTOROUTE'
                ? 'bg-amber-500/15 border-amber-400 text-txt shadow-xs'
                : 'bg-bg/60 border-border text-txt2 hover:bg-surface2'
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-bold">🛣️ Bot 4 — Autoroute OM</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold">
                v1.0
              </span>
            </div>
            <p className="text-[11px] text-txt3 leading-snug">
              OM cumulée 70b (&ge;10t) + LD3 + Sprint + TP Pivot Intact + BE +2R + Time-Stop +6b.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMoteurBotActif('BOT3_LIGNE_DEPART')}
            className={cn(
              'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
              moteurBotActif === 'BOT3_LIGNE_DEPART'
                ? 'bg-cyan-500/15 border-cyan-500 text-txt shadow-xs'
                : 'bg-bg/60 border-border text-txt2 hover:bg-surface2'
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">🚌 Bot 3 — Ligne de Départ 3B</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 font-semibold">
                v1.1 Bassin OM
              </span>
            </div>
            <p className="text-[11px] text-txt3 leading-snug">
              Calibré sur tes 251 trades : Bassin Overmitigé Cumulé (~4.5 ATR) + TP Pivot Intact + Ligne Départ 3B H4/H1.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMoteurBotActif('BOT1_MACRO')}
            className={cn(
              'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
              moteurBotActif === 'BOT1_MACRO'
                ? 'bg-emerald-500/15 border-emerald-500 text-txt shadow-xs'
                : 'bg-bg/60 border-border text-txt2 hover:bg-surface2'
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">🤖 Bot 1 — Macro-Fractal</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-semibold">
                v2.5
              </span>
            </div>
            <p className="text-[11px] text-txt3 leading-snug">
              Biais Macro (US 2Y + VIX + Écart 2Y) + BOS D1 ➔ v2.5 Micro-W H1 + Ligne de Départ 3B (+151.7R).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMoteurBotActif('BOT2_PRIX')}
            className={cn(
              'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
              moteurBotActif === 'BOT2_PRIX'
                ? 'bg-blue-500/15 border-blue-500 text-txt shadow-xs'
                : 'bg-bg/60 border-border text-txt2 hover:bg-surface2'
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">🤖 Bot 2 — Portefeuille Prix</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-400 font-semibold">
                Option B
              </span>
            </div>
            <p className="text-[11px] text-txt3 leading-snug">
              100 % autonome sur le prix : Connors RSI(2) D1 (haut Winrate) + SMC Vague 2 Simple H4 (gros R:R).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMoteurBotActif('ORCHESTRATEUR_SMC')}
            className={cn(
              'p-3 rounded-xl border text-left transition-all cursor-pointer space-y-1',
              moteurBotActif === 'ORCHESTRATEUR_SMC'
                ? 'bg-accent/15 border-accent text-txt shadow-xs'
                : 'bg-bg/60 border-border text-txt2 hover:bg-surface2'
            )}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold">👑 Chef d'Orchestre SMC</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-surface2 text-txt3 font-semibold">
                Classique
              </span>
            </div>
            <p className="text-[11px] text-txt3 leading-snug">
              Doji Étoile + Shved S/R + UOP + Mode Fractal HTF➔LTF et Tournoi 6 variantes.
            </p>
          </button>
        </div>

        {/* ─── Panneau dédié BOT 1 v2.0 — Architecture en 3 Sections Claires ─── */}
        {moteurBotActif === 'BOT1_MACRO' && (
          <div className="bg-emerald-950/15 border border-emerald-500/30 rounded-xl p-3.5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-emerald-500/20">
              <div>
                <span className="text-xs font-bold text-emerald-300">
                  🤖 Bot 1 ({bot1VersionPreset}) — Architecture Modulaire en Sections (Groupe 1 Majeures USD · Groupe 2 VIX JPY)
                </span>
                <p className="text-[11px] text-txt3 mt-0.5">
                  Chaque étape a un rôle clair : 1) Biais directionnel haut WR ➔ 2) Entrée LTF & R:R optimisé ➔ 3) Gestion Pendant la Guerre.
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-txt3 mr-1">
                    Versions :
                  </span>
                  {(['v2.2', 'v2.3', 'v2.4', 'v2.5', 'v2.5-cadence', 'v2.6-carpet'] as const).map((ver) => (
                    <button
                      key={ver}
                      type="button"
                      onClick={() => appliquerPresetVersionBot1(ver)}
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer',
                        bot1VersionPreset === ver
                          ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                          : 'bg-surface border-border text-txt3 hover:text-txt'
                      )}
                    >
                      {ver === 'v2.2' && 'v2.2 Baseline'}
                      {ver === 'v2.3' && 'v2.3 + Autoroute FVG'}
                      {ver === 'v2.4' && 'v2.4 + Micro-W'}
                      {ver === 'v2.5' && '🚀 v2.5 + Ligne Départ 3B'}
                      {ver === 'v2.5-cadence' && '⚡ v2.5 Cadence LD3 Limite'}
                      {ver === 'v2.6-carpet' && '🧶 v2.6 + Carpet FVG D1'}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => ouvrirBotVisuelSurReplay('BOT1_MACRO')}
                disabled={!donneesCompletes || donneesCompletes.length < 30}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0"
              >
                <span>👁️</span>
                <span>Backtester Bot 1 Visuellement (Replay)</span>
              </button>
            </div>

            {/* 🧭 SECTION 1 — Détermination du Biais */}
            <div className="bg-surface/70 border border-border/70 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  🧭 Section 1 — Détermination du Biais (Étage 1 Macro · Direction à haut Win-Rate)
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot1ActiverUS2Y}
                    onChange={(e) => setBot1ActiverUS2Y(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>⚡ Groupe 1 : US 2Y Fade (6 Majeures USD)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot1ActiverEurUs}
                    onChange={(e) => setBot1ActiverEurUs(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>📈 Groupe 1 : Écart 2Y EUR-US (EURUSD)</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot1ActiverVIX}
                    onChange={(e) => setBot1ActiverVIX(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>🚨 Groupe 2 : Panique VIX (AUDJPY · GBPJPY · CADJPY)</span>
                </label>
              </div>
              <div className="pt-1.5 border-t border-border/50 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    📐 Filtre Structure BOS D1 (HTF · validé 6/6 paires OOS)
                  </label>
                  <select
                    value={bot1FiltreBosD1}
                    onChange={(e) => setBot1FiltreBosD1(e.target.value as FiltreStructureBosD1)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="EXCLURE_ALIGNE_BOS2_PLUS">
                      🏆 Exclure Aligné BOS 2+ D1 (Recommandé · G/DD 7.09 G1 / 7.80 G2)
                    </option>
                    <option value="SNIPER_CONTRE_BOS2_PLUS">
                      🎯 Mode Sniper : Uniquement Contre BOS 2+ D1 (WR & PF max)
                    </option>
                    <option value="DESACTIVE">Désactivé (Prendre tous les rangs BOS D1)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* 🎯 SECTION 2 — Raffinage d'Entrée & Réduction du SL */}
            <div className="bg-surface/70 border border-border/70 rounded-lg p-3 space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300 block">
                🎯 Section 2 — Raffinage d'Entrée & Réduction du SL (Étage 2 · Améliorer le R:R en conservant le Win-Rate)
              </span>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Entrée Groupe 1 (Majeures USD)</label>
                  <select
                    value={bot1ModeGroupe1}
                    onChange={(e) => setBot1ModeGroupe1(e.target.value as ModeEntreeGroupe1)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="MICRO_RETEST_25_TP25R">🏆 Micro-Retest 25% + TP 2.5R (WR 33.6% · G/DD 5.55)</option>
                    <option value="LIGNE_DEPART_3B_RETEST_LIMITE">🚌 Ligne de Départ 3B H4 + Retest Limite (898 tr · +77.2R)</option>
                    <option value="DIRECT_H1_6B">🔥 Direct H1 BOS 6b (SL -41% · R:R 7.82)</option>
                    <option value="MINI_BOS_H4">Mini-BOS H4 Classique (Grand TP D1)</option>
                    <option value="D1_DIRECT">Entrée D1 Directe (Open J+1)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Entrée Groupe 2 (VIX JPY pures)</label>
                  <select
                    value={bot1ModeGroupe2}
                    onChange={(e) => setBot1ModeGroupe2(e.target.value as ModeEntreeGroupe2)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="FRACTIONNE_50_OB">🏆 Fractionné 50% Marché + 50% OB (WR 47.5% · PF 1.81)</option>
                    <option value="BOS_H1_APRES_H4">🔥 Setup/Setup : BOS H1 après H4 (SL -42% · PF 1.99)</option>
                    <option value="MINI_BOS_H4">Mini-BOS H4 Classique (24h)</option>
                    <option value="D1_DIRECT">Entrée D1 Directe (Open J+1)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Fenêtre Entrée G1 (jours)</label>
                  <input
                    type="number"
                    min={1}
                    max={7}
                    step={1}
                    value={bot1FenetreG1}
                    onChange={(e) => setBot1FenetreG1(Math.max(1, Number(e.target.value) || 5))}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Fenêtre Entrée G2 VIX (jours)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    step={1}
                    value={bot1FenetreG2}
                    onChange={(e) => setBot1FenetreG2(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="pt-1.5 border-t border-border/50 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    🛣️ Filtre Autoroute FVG (OverMitigation · 6/6 paires OOS)
                  </label>
                  <select
                    value={bot1FiltreAutorouteFvg}
                    onChange={(e) => setBot1FiltreAutorouteFvg(e.target.value as FiltreAutorouteFvg)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="MAX_1_FVG">
                      🏆 Autoroute &lt;= 1 obstacle FVG (Recommandé · WR &amp; PF OOS optimisés)
                    </option>
                    <option value="STRICT_0_FVG">
                      🎯 Autoroute 0 FVG Strict (Qualité &amp; Win-Rate max)
                    </option>
                    <option value="DESACTIVE">Désactivé (Tous les couloirs)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    🧬 Maturité LTF sous BOS H4 (Wyckoff · 26 ans CAL+OOS)
                  </label>
                  <select
                    value={bot1FiltreMaturiteLtf}
                    onChange={(e) => setBot1FiltreMaturiteLtf(e.target.value as FiltreMaturiteLtf)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="MICROW_OU_LIGNE_DEPART_3B">
                      🚀 v2.5 Micro-W H1 OU Ligne Départ 3B (WR 37.4% · PF 1.42 · +151.7R)
                    </option>
                    <option value="WYCKOFF_MICRO_W_H1">
                      🏆 v2.4 Wyckoff Micro-W H1 Seul (WR 38.4% · PF 1.50 · +136.7R)
                    </option>
                    <option value="LIGNE_DEPART_3B_H1">
                      🚌 Ligne de Départ 3 Bougies H1 Seule (Overlap &gt;= 35%)
                    </option>
                    <option value="HYBRIDE_OVERMITIGATION_50">
                      🔀 Hybride Overmitigation &gt;= 50% (WR 36.4% · 825 trades)
                    </option>
                    <option value="DESACTIVE">Désactivé (1er BOS H4 standard)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* ⚔️ SECTION 3 — Gestion Pendant la Guerre */}
            <div className="bg-surface/70 border border-border/70 rounded-lg p-3 space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300 block">
                ⚔️ Section 3 — Gestion Pendant la Guerre (Objectifs TP & Durées Max par Groupe)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Grand TP D1 (multiple SL D1)</label>
                  <input
                    type="number"
                    min={1}
                    max={4}
                    step={0.5}
                    value={bot1RRCibleD1}
                    onChange={(e) => setBot1RRCibleD1(Number(e.target.value) || 2.0)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Durée Max G1 — Majeures (jours)</label>
                  <input
                    type="number"
                    min={5}
                    max={35}
                    step={1}
                    value={bot1DureeMaxG1}
                    onChange={(e) => setBot1DureeMaxG1(Math.max(5, Number(e.target.value) || 20))}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Durée Max G2 — VIX JPY (jours)</label>
                  <input
                    type="number"
                    min={3}
                    max={25}
                    step={1}
                    value={bot1DureeMaxG2}
                    onChange={(e) => setBot1DureeMaxG2(Math.max(3, Number(e.target.value) || 10))}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="pt-1.5 border-t border-border/50 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    💰 Money Management Adaptatif (26 ans CAL+OOS)
                  </label>
                  <select
                    value={bot1ModeMM}
                    onChange={(e) => setBot1ModeMM(e.target.value as ModeMoneyManagementBot1)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="DRAWDOWN_SCALING">
                      🏆 Drawdown Scaling (DD&gt;5% ➔ ×0.6, DD&gt;10% ➔ ×0.4 · DD -33%)
                    </option>
                    <option value="REDUCTION_APRES_PERTES">
                      🥈 Réduction après Pertes (1L ➔ ×0.8, 2L ➔ ×0.6, 3L+ ➔ ×0.5)
                    </option>
                    <option value="FIXE">Risque Fixe 100% (Standard)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    🧶 Trailing Carpet (Reliquat Post-TP1)
                  </label>
                  <select
                    value={bot1ModeCarpet}
                    onChange={(e) => setBot1ModeCarpet(e.target.value as ModeCarpetBot1)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="TRAIL_FVG_D1_REPLI_H4_48H">
                      🥇 Hybride FVG D1 + Repli Swing H4 &gt; 48h (+163.1R · BE 14.4%)
                    </option>
                    <option value="TRAIL_FVG_D1">
                      🥈 FVG D1 Pur (Meilleur G/DD 5.55–6.37)
                    </option>
                    <option value="TRAIL_SWING_H4">
                      🥉 Swing H4 Pur (Rapide 2.1j · +159.4R)
                    </option>
                    <option value="DESACTIVE">
                      Désactivé (100% encaissé au TP1)
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">
                    Part en Carpet (%) · 15% à 30%
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      min={0}
                      max={50}
                      step={5}
                      disabled={bot1ModeCarpet === 'DESACTIVE'}
                      value={bot1PartCarpetPct}
                      onChange={(e) =>
                        setBot1PartCarpetPct(Math.max(0, Math.min(50, Number(e.target.value) || 0)))
                      }
                      className="w-20 bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent disabled:opacity-45"
                    />
                    {([15, 20, 30] as const).map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        disabled={bot1ModeCarpet === 'DESACTIVE'}
                        onClick={() => setBot1PartCarpetPct(pct)}
                        className={cn(
                          'px-2 py-1.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer disabled:opacity-45',
                          bot1PartCarpetPct === pct && bot1ModeCarpet !== 'DESACTIVE'
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-bg border-border text-txt3 hover:text-txt'
                        )}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1 md:col-span-2 lg:col-span-3 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 space-y-1">
                    <label className="text-[11px] font-medium text-txt2">
                      🚀 Propulseur Tome 4 (Réinvestissement des Profits Carpet)
                    </label>
                    <select
                      value={bot1ModePropulseur}
                      disabled={bot1ModeCarpet === 'DESACTIVE'}
                      onChange={(e) => setBot1ModePropulseur(e.target.value as ModePropulseurTome4)}
                      className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent disabled:opacity-45"
                    >
                      <option value="SOUPAPE_G_3R_BOOST50">
                        🛡️ Variante G — Soupape 3R + Boost max +0.5% (CAGR +0.38% · OOS 7.36% · DD inchangé)
                      </option>
                      <option value="PROPULSEUR_C_BOOST50">
                        🚀 Variante C — Propulseur Pur +0.5% (CAGR 6.94% · OOS 8.24% · optimal à 15% Carpet)
                      </option>
                      <option value="DESACTIVE">
                        Désactivé (Aucune modulation par les gains Carpet)
                      </option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-bg border border-border cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={bot1ExclureRollover}
                      onChange={(e) => setBot1ExclureRollover(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    <span className="text-[11px] font-medium text-txt2">
                      🛡️ Exclure Rollover 21h–23h UTC (DD -2.2 pts)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── Panneau dédié BOT 4 v1.0 — Autoroute Overmitigée & Gestion Rapide ─── */}
        {moteurBotActif === 'BOT4_AUTOROUTE' && (
          <div className="bg-amber-950/15 border border-amber-500/35 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-amber-500/20">
              <div>
                <span className="text-xs font-bold text-amber-300">
                  🛣️ Bot 4 v1.2 — Autoroute Overmitigée (
                  {bot4ModeZoneDepart === 'V0_BASELINE'
                    ? 'V0'
                    : bot4ModeZoneDepart === 'V6_BOITE_5B'
                      ? 'V6'
                      : bot4ModeZoneDepart === 'V10_PROPULSION_FREIN'
                        ? 'V10'
                        : bot4ModeZoneDepart === 'V11_ENTONNOIR'
                          ? 'V11'
                          : bot4ModeZoneDepart === 'V12_SURCOUCHE_PROPULSION'
                            ? 'V12'
                            : 'V9'}{' '}
                  · {bot4Timeframe})
                </span>
                <p className="text-[11px] text-txt3 mt-0.5">
                  Compare visuellement V0, V9 (H4), V6 (H1), V10 (Propulsion 🚀 → Frein 🧊), V11 (Entonnoir 🔻 → 🧊) et V12 (Sur-couche OM ≥8t + 🚀 → 🧊). BE +{bot4BreakEvenR}R · TS +{bot4TimeStopB}b.
                </p>
              </div>
              <button
                type="button"
                onClick={() => ouvrirBotVisuelSurReplay('BOT4_AUTOROUTE')}
                disabled={!donneesCompletes || donneesCompletes.length < 30}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:opacity-50 transition-all cursor-pointer self-start sm:self-auto shrink-0"
              >
                👁️ Voir sur Replay
              </button>
            </div>

            {/* Sélection rapide de la variante à tester visuellement (V0 / V6 / V9 / V10 / V11 / V12) */}
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'V0_BASELINE', label: 'V0 · Baseline' },
                  { id: 'V9_FILTRE_5B', label: 'V9 · H4 (+68R, 8/9)' },
                  { id: 'V6_BOITE_5B', label: 'V6 · H1 (+78R OOS)' },
                  { id: 'V10_PROPULSION_FREIN', label: 'V10 · 🚀 Prop. → 🧊 Frein' },
                  { id: 'V11_ENTONNOIR', label: 'V11 · 🔻 Entonnoir' },
                  { id: 'V12_SURCOUCHE_PROPULSION', label: 'V12 · 🧱 Sur-couche + 🚀' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setBot4ModeZoneDepart(preset.id)}
                  className={cn(
                    'px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer',
                    bot4ModeZoneDepart === preset.id
                      ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
                      : 'bg-surface border-border text-txt2 hover:border-amber-500/50'
                  )}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">Unité</span>
                <select
                  value={bot4Timeframe}
                  onChange={(e) => setBot4Timeframe(e.target.value as 'H1' | 'H4')}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs"
                >
                  <option value="H4">H4 (Swing)</option>
                  <option value="H1">H1 (Rapide)</option>
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">Densité OM min</span>
                <input
                  type="number"
                  min={3}
                  max={25}
                  value={bot4SeuilTouches}
                  onChange={(e) => setBot4SeuilTouches(Number(e.target.value) || 3)}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">Ratio Dev./Der.</span>
                <input
                  type="number"
                  min={0.5}
                  max={4}
                  step={0.1}
                  value={bot4RatioDD}
                  onChange={(e) => setBot4RatioDD(Number(e.target.value) || 1)}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">R:R min</span>
                <input
                  type="number"
                  min={1}
                  max={6}
                  step={0.1}
                  value={bot4RRMin}
                  onChange={(e) => setBot4RRMin(Number(e.target.value) || 1)}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">Break-Even (R)</span>
                <input
                  type="number"
                  min={0}
                  max={4}
                  step={0.25}
                  value={bot4BreakEvenR}
                  onChange={(e) => setBot4BreakEvenR(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs font-mono"
                />
              </label>

              <label className="space-y-1">
                <span className="text-[10.5px] font-semibold text-txt3 block">Time-Stop (b)</span>
                <input
                  type="number"
                  min={0}
                  max={24}
                  value={bot4TimeStopB}
                  onChange={(e) => setBot4TimeStopB(Number(e.target.value))}
                  className="w-full px-2 py-1.5 rounded-lg bg-surface border border-border text-txt text-xs font-mono"
                />
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-[11.5px] text-txt2 cursor-pointer">
              <input
                type="checkbox"
                checked={bot4FiltreHeures}
                onChange={(e) => setBot4FiltreHeures(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Filtrer uniquement les bougies de clôture 00h / 16h / 20h UTC</span>
            </label>
          </div>
        )}

        {/* ─── Panneau dédié BOT 3 v1.1 — Bassin Overmitigation Cumulée & Ligne de Départ (3B H4/H1) ─── */}
        {moteurBotActif === 'BOT3_LIGNE_DEPART' && (
          <div className="bg-cyan-950/15 border border-cyan-500/30 rounded-xl p-3.5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-cyan-500/20">
              <div>
                <span className="text-xs font-bold text-cyan-300">
                  🚌 Bot 3 ({bot3VersionMoteur} · LD {bot3TimeframeLD}) — Bassin Overmitigation Cumulée &amp; TP Pivot Intact
                </span>
                <p className="text-[11px] text-txt3 mt-0.5">
                  Calibré sur tes 251 trades Supabase : trace toute la vraie jambe overmitigée (~4.5 ATR sans effacer les sous-vagues), ancre le TP sur le Pivot Intact (avant gros FVG) et supporte la Ligne de Départ 3B en H4 ou H1.
                </p>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-txt3 mr-1">
                    Versions :
                  </span>
                  {(
                    [
                      'v1.0-cadence',
                      'v1.0-sniper',
                      'v1.1-cadence-om',
                      'v1.1-carpet-om',
                      'v1.1-sniper-om',
                      'v1.1-fractal-h1',
                      'v1.1-plein-bassin',
                    ] as const
                  ).map((ver) => (
                    <button
                      key={ver}
                      type="button"
                      onClick={() => appliquerPresetVersionBot3(ver)}
                      className={cn(
                        'px-2 py-0.5 rounded-md text-[11px] font-semibold border transition-all cursor-pointer',
                        bot3VersionPreset === ver
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-surface border-border text-txt3 hover:text-txt'
                      )}
                    >
                      {PRESETS_VERSIONS_BOT3[ver].nomCourt}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={() => ouvrirBotVisuelSurReplay('BOT3_LIGNE_DEPART')}
                disabled={!donneesCompletes || donneesCompletes.length < 30}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-auto shrink-0"
              >
                <span>👁️</span>
                <span>Backtester Bot 3 Visuellement (Replay)</span>
              </button>
            </div>

            {/* 🎚️ Sélecteur de Profil en 1 clic */}
            <div className="bg-surface/70 border border-border/70 rounded-lg p-3 space-y-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 block">
                🎚️ Sélecteur de Profil (Cadence / Sniper H4 / Ligne de Départ Fractale H1)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => appliquerProfilBot3('CADENCE_RETEST_LIMITE')}
                  className={cn(
                    'p-2.5 rounded-lg border text-left transition-all cursor-pointer space-y-0.5',
                    bot3Profil === 'CADENCE_RETEST_LIMITE'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-bg border-border text-txt2 hover:bg-surface2'
                  )}
                >
                  <div className="text-xs font-bold">⚡ Cadence / Retest Limite</div>
                  <div className="text-[10px] opacity-85">
                    Haut volume (~2 285 tr · PF OOS 1.12) · Retest du bord des 3B H4
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => appliquerProfilBot3('CADENCE_PURGE_ELARGIE')}
                  className={cn(
                    'p-2.5 rounded-lg border text-left transition-all cursor-pointer space-y-0.5',
                    bot3Profil === 'CADENCE_PURGE_ELARGIE'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-bg border-border text-txt2 hover:bg-surface2'
                  )}
                >
                  <div className="text-xs font-bold">⚖️ Cadence Purge + BOS</div>
                  <div className="text-[10px] opacity-85">
                    Équilibré · Purge opposée + léger BOS + Overlap &gt;= 30%
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => appliquerProfilBot3('SNIPER_CHIRURGICAL')}
                  className={cn(
                    'p-2.5 rounded-lg border text-left transition-all cursor-pointer space-y-0.5',
                    bot3Profil === 'SNIPER_CHIRURGICAL'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-bg border-border text-txt2 hover:bg-surface2'
                  )}
                >
                  <div className="text-xs font-bold">🎯 Sniper Chirurgical</div>
                  <div className="text-[10px] opacity-85">
                    Qualité Max (WR OOS 40.6% · PF OOS 1.31 · Couloir ~4.8 ATR)
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => appliquerProfilBot3('FRACTAL_H1_BASSIN_OM')}
                  className={cn(
                    'p-2.5 rounded-lg border text-left transition-all cursor-pointer space-y-0.5',
                    bot3Profil === 'FRACTAL_H1_BASSIN_OM'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                      : 'bg-bg border-border text-txt2 hover:bg-surface2'
                  )}
                >
                  <div className="text-xs font-bold">🔬 Ligne Départ Fractale H1/H4</div>
                  <div className="text-[10px] opacity-85">
                    Boîte 3 bougies H1 après Purge+BOS H4 (60% de tes setups manuels)
                  </div>
                </button>
              </div>
            </div>

            {/* ⚙️ Réglages v1.1 : Bassin d'Overmitigation Cumulée, Placement du TP & Unité de Temps Ligne de Départ */}
            <div className="bg-surface/70 border border-border/70 rounded-lg p-3 space-y-3 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pb-2.5 border-b border-border/50">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-cyan-300">
                    🚌 Unité de Temps Ligne de Départ (3 Bougies)
                  </label>
                  <select
                    value={bot3TimeframeLD}
                    onChange={(e) => setBot3TimeframeLD(e.target.value as TimeframeLigneDepartBot3)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="H4">📐 H4 (3 Bougies H4 = 12h · Standard robuste)</option>
                    <option value="HYBRIDE_H4_OU_H1">🔀 Hybride H4 ou H1 (LD3 H4 sinon LD3 H1)</option>
                    <option value="H1">🔬 H1 uniquement (3 Bougies H1 après Purge+BOS H4)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-cyan-300">
                    🎯 Placement du TP (Bassin Overmitigé v1.1)
                  </label>
                  <select
                    value={bot3ModeTP}
                    onChange={(e) => {
                      const val = e.target.value as ModePlacementTPBot3;
                      setBot3ModeTP(val);
                      if (val !== 'RR_FIXE_V10') setBot3VersionMoteur('v1.1');
                    }}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="PIVOT_EQUILIBRE_BASSIN_OM">
                      🎯 Pivot Intact Équilibré OM + Sécurité FVG (WR 41.9% sur tes trades)
                    </option>
                    <option value="CARPET_75_TP1_25_SOMMET_OM">
                      🪄 Carpet 75% TP1 + 25% Sommet Bassin OM (~4.9 ATR · WR OOS 38.4%)
                    </option>
                    <option value="DERNIER_PIVOT_PLEIN_BASSIN_OM">
                      🧭 Dernier Pivot Plein Bassin OM (~4.4 ATR · Ratio 1.006 vs ton œil)
                    </option>
                    <option value="RR_FIXE_V10">⏪ R:R Mécanique Fixe (Mode v1.0)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-cyan-300">
                    🧭 Horizon Bassin Overmitigation (bougies H4)
                  </label>
                  <input
                    type="number"
                    min={40}
                    max={150}
                    step={5}
                    value={bot3FenetreBassinH4}
                    onChange={(e) => setBot3FenetreBassinH4(Math.max(40, Number(e.target.value) || 75))}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Mode d'Entrée Ligne de Départ</label>
                  <select
                    value={bot3ModeExec}
                    onChange={(e) => {
                      setBot3ModeExec(e.target.value as ModeExecutionBot3);
                      setBot3Profil('PERSONNALISE');
                    }}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="RETEST_LIMITE_BORD">🎯 Retest Limite du Bord 3B (SL court)</option>
                    <option value="CASSURE_FRACTALE_H1">⚡ Cassure Fractale Clôture H1 directe</option>
                    <option value="FRACTIONNE_50_CASSURE_50_LIMITE">🔀 Fractionné 50% Cassure + 50% Limite</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Overlap Mutuel 3 Bougies (%)</label>
                  <input
                    type="number"
                    min={20}
                    max={65}
                    step={5}
                    value={bot3OverlapPct}
                    onChange={(e) => {
                      setBot3OverlapPct(Number(e.target.value) || 30);
                      setBot3Profil('PERSONNALISE');
                    }}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">🛣️ Autoroute UOP devant (× ATR H4)</label>
                  <input
                    type="number"
                    min={0.5}
                    max={2.5}
                    step={0.1}
                    value={bot3MinUopDevant}
                    onChange={(e) => {
                      setBot3MinUopDevant(Number(e.target.value) || 1.0);
                      setBot3Profil('PERSONNALISE');
                    }}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-txt2">Objectif R:R Cible</label>
                  <input
                    type="number"
                    min={1.2}
                    max={4.0}
                    step={0.1}
                    value={bot3RRCible}
                    onChange={(e) => setBot3RRCible(Number(e.target.value) || 2.2)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-border/50 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-center">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot3ExigerPurgeBos}
                    onChange={(e) => {
                      setBot3ExigerPurgeBos(e.target.checked);
                      setBot3Profil('PERSONNALISE');
                    }}
                    className="accent-cyan-500"
                  />
                  <span>🧹 Exiger Purge Opposée + Léger BOS</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot3Carpet15}
                    onChange={(e) => setBot3Carpet15(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <span>🪄 Carpet 15% (Runner 4R à BE)</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot3TurboMacro}
                    onChange={(e) => setBot3TurboMacro(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <span>🌐 Option Turbo Macro (US2Y/VIX)</span>
                </label>

                <div className="space-y-1">
                  <select
                    value={bot3ModeMM}
                    onChange={(e) => setBot3ModeMM(e.target.value as ModeMoneyManagementBot3)}
                    className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                  >
                    <option value="DRAWDOWN_SCALING">💰 MM : Drawdown Scaling (-33% DD)</option>
                    <option value="REDUCTION_APRES_PERTES">💰 MM : Réduction après Pertes</option>
                    <option value="FIXE">💰 MM : Risque Fixe 100%</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ─── Panneau dédié BOT 2 — Portefeuille Prix ─── */}
        {moteurBotActif === 'BOT2_PRIX' && (
          <div className="bg-blue-950/15 border border-blue-500/30 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="text-xs font-bold text-blue-300">
                ⚙️ Réglages Bot 2 — Portefeuille Prix (Chargez 3 à 5 ans pour activer l'EMA 200 D1)
              </span>
              <button
                type="button"
                onClick={() => ouvrirBotVisuelSurReplay('BOT2_PRIX')}
                disabled={!donneesCompletes || donneesCompletes.length < 30}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50 transition-all cursor-pointer flex items-center gap-1.5 self-start sm:self-auto"
              >
                <span>👁️</span>
                <span>Backtester Bot 2 Visuellement (Replay)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="flex flex-col justify-center gap-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot2ActiverConnors}
                    onChange={(e) => setBot2ActiverConnors(e.target.checked)}
                    className="accent-blue-500"
                  />
                  <span>📈 Connors RSI(2) D1</span>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bot2ActiverSMC}
                    onChange={(e) => setBot2ActiverSMC(e.target.checked)}
                    className="accent-blue-500"
                  />
                  <span>🛡️ SMC V2 Simple H4</span>
                </label>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-txt2">Seuil RSI(2) Connors</label>
                <input
                  type="number"
                  min={2}
                  max={25}
                  step={1}
                  value={bot2SeuilRSI}
                  onChange={(e) => setBot2SeuilRSI(Number(e.target.value) || 10)}
                  className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-txt2">Swing Pivots SMC</label>
                <input
                  type="number"
                  min={3}
                  max={16}
                  step={1}
                  value={bot2SwingSMC}
                  onChange={(e) => setBot2SwingSMC(Number(e.target.value) || 8)}
                  className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-txt2">Coussin SL SMC (% OB)</label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step={5}
                  value={bot2CoussinSL}
                  onChange={(e) => setBot2CoussinSL(Number(e.target.value) || 10)}
                  className="w-full bg-bg border border-border rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-accent"
                />
              </div>
            </div>
          </div>
        )}

        {/* ─── Sélecteur de Fréquence des Setups SMC (visible uniquement pour Chef d'Orchestre SMC) ─── */}
        {moteurBotActif === 'ORCHESTRATEUR_SMC' && (
        <>
        <div className="bg-bg/60 border border-border/80 rounded-xl p-3.5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-sm">🎯</span>
              <span className="text-xs font-semibold text-txt uppercase tracking-wide">
                Fréquence & Sensibilité des Setups SMC
              </span>
            </div>
            <span className="text-[11px] text-txt3">
              Ajustez la fréquence pour capturer plus d'opportunités sur l'année
            </span>
          </div>

          {/* Profils rapides en 1 clic */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => changerModeFrequence('DYNAMIQUE')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-semibold flex flex-col items-center gap-0.5 border transition-all text-center cursor-pointer',
                modeFrequence === 'DYNAMIQUE'
                  ? 'bg-accent/15 border-accent text-accent shadow-xs'
                  : 'bg-surface border-border text-txt2 hover:bg-surface2'
              )}
            >
              <span>⚡ Mode Dynamique</span>
              <span className="text-[10px] font-normal opacity-80">Max d'opportunités (Filtres fluides)</span>
            </button>

            <button
              type="button"
              onClick={() => changerModeFrequence('EQUILIBRE')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-semibold flex flex-col items-center gap-0.5 border transition-all text-center cursor-pointer',
                modeFrequence === 'EQUILIBRE'
                  ? 'bg-accent/15 border-accent text-accent shadow-xs'
                  : 'bg-surface border-border text-txt2 hover:bg-surface2'
              )}
            >
              <span>🎯 Mode Équilibré</span>
              <span className="text-[10px] font-normal opacity-80">Autoroute UOP seuil 1.5</span>
            </button>

            <button
              type="button"
              onClick={() => changerModeFrequence('STRICT')}
              className={cn(
                'py-2 px-3 rounded-lg text-xs font-semibold flex flex-col items-center gap-0.5 border transition-all text-center cursor-pointer',
                modeFrequence === 'STRICT'
                  ? 'bg-accent/15 border-accent text-accent shadow-xs'
                  : 'bg-surface border-border text-txt2 hover:bg-surface2'
              )}
            >
              <span>🏛️ Mode Strict</span>
              <span className="text-[10px] font-normal opacity-80">Ultra sélectif institutionnel</span>
            </button>
          </div>

          {/* Contrôles fins */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/50 text-xs">
            {/* Score Shved Minimal */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-txt3">
                <span>Score Shved Minimal</span>
                <span className="font-semibold text-txt">{scoreShvedMin} pts</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={5}
                value={scoreShvedMin}
                onChange={(e) => {
                  setScoreShvedMin(Number(e.target.value));
                  setModeFrequence('PERSONNALISE');
                }}
                className="w-full accent-accent h-1.5 bg-surface2 rounded-lg cursor-pointer"
              />
            </div>

            {/* Exiger Autoroute UOP */}
            <div className="flex items-center justify-between py-1 bg-surface/50 px-2.5 rounded-lg border border-border/40">
              <label className="text-[11px] text-txt2 flex flex-col cursor-pointer">
                <span className="font-medium">Autoroute UOP Obligatoire</span>
                <span className="text-[10px] text-txt3">
                  {exigerAutoroute ? `Active (Seuil: ${seuilAutoroute})` : 'Désactivée (Plus de positions)'}
                </span>
              </label>
              <input
                type="checkbox"
                checked={exigerAutoroute}
                onChange={(e) => {
                  setExigerAutoroute(e.target.checked);
                  setModeFrequence('PERSONNALISE');
                }}
                className="w-4 h-4 accent-accent rounded cursor-pointer"
              />
            </div>

            {/* Filtre Plage TP */}
            <div className="flex items-center justify-between py-1 bg-surface/50 px-2.5 rounded-lg border border-border/40">
              <label className="text-[11px] text-txt2 flex flex-col cursor-pointer">
                <span className="font-medium">Filtre Plage TP Absolu</span>
                <span className="text-[10px] text-txt3">
                  {activerFiltrePlageTP ? 'Actif (Extrême strict)' : 'Désactivé (Fluide)'}
                </span>
              </label>
              <input
                type="checkbox"
                checked={activerFiltrePlageTP}
                onChange={(e) => {
                  setActiverFiltrePlageTP(e.target.checked);
                  setModeFrequence('PERSONNALISE');
                }}
                className="w-4 h-4 accent-accent rounded cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* ─── 🔬 Mode Fractal Multi-Timeframe (Setup LTF dans la Plage du Setup HTF + Order Blocks Classiques SMC) ─── */}
        <div
          className={cn(
            'rounded-xl p-4 space-y-3 border transition-all',
            activerModeFractal
              ? 'bg-purple-950/20 border-purple-500/50 shadow-sm'
              : 'bg-bg/60 border-border/80'
          )}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="text-base">🔬</span>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-txt uppercase tracking-wide">
                  Mode Fractal Multi-Timeframe (Setup LTF dans Plage HTF)
                </span>
                <span className="text-[11px] text-txt3">
                  1er Setup en HTF (avec chevauchement 10 vagues + Grand TP) ➔ 2ème Setup en LTF dans la plage (SANS filtre chevauchement + Petit SL)
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiverModeFractal(!activerModeFractal)}
              className={cn(
                'px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer shrink-0',
                activerModeFractal
                  ? 'bg-purple-600 text-white border-purple-400 shadow-sm'
                  : 'bg-surface hover:bg-surface2 text-txt2 border-border'
              )}
            >
              {activerModeFractal ? '✅ Mode Fractal ACTIF (HTF ➔ LTF)' : 'Activer le Mode Fractal HTF ➔ LTF'}
            </button>
          </div>

          {activerModeFractal && (
            <div className="space-y-3 pt-2 border-t border-purple-500/30 text-xs">
              {/* Rangée 1 : Architecture 3 couches */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* 1. Timeframe Maître HTF */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-purple-300 uppercase">
                    1️⃣ Timeframe Maître (HTF — Grand TP)
                  </label>
                  <select
                    value={timeframeHTFFractal}
                    onChange={(e) => setTimeframeHTFFractal(e.target.value)}
                    className="w-full bg-bg border border-purple-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-purple-400"
                  >
                    <option value="4h">H4 (4h - Recommandé)</option>
                    <option value="1h">H1 (1h)</option>
                    <option value="1d">D1 (1d)</option>
                    <option value="30m">M30 (30m)</option>
                  </select>
                  <p className="text-[10px] text-txt3">
                    Valide le Setup Maître (UOP 10 vagues + Doji) et fixe le Grand TP &amp; le SL Maître.
                  </p>
                </div>

                {/* 2. Plage de Recherche HTF */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-amber-300 uppercase">
                    2️⃣ Plage de Recherche HTF
                  </label>
                  <select
                    value={plageRechercheHTF}
                    onChange={(e) => setPlageRechercheHTF(e.target.value as PlageRechercheHTF)}
                    className="w-full bg-bg border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-amber-400"
                  >
                    <option value="SL_VERS_CLOTURE_B2">
                      SL HTF ➔ Clôture Bougie 2 (Doji index 0)
                    </option>
                    <option value="PLAGE_RANGE_DOJI">
                      Plage Range Doji (SL ➔ Clôture B2 ± Amplitude)
                    </option>
                    <option value="SL_VERS_TP_HTF">
                      Toute la Plage (SL HTF ➔ Grand TP HTF)
                    </option>
                  </select>
                  <p className="text-[10px] text-txt3">
                    Délimite exactement où le bot cherche les OB et confirmations LTF.
                  </p>
                </div>

                {/* 3. Mode d'Entrée LTF */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-emerald-300 uppercase">
                    3️⃣ Mode d'Entrée LTF
                  </label>
                  <select
                    value={modeEntreeFractal}
                    onChange={(e) => setModeEntreeFractal(e.target.value as ModeEntreeFractal)}
                    className="w-full bg-bg border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-emerald-400"
                  >
                    <option value="DIRECT_OB_CASCADE">
                      📦 Direct OB en Cascade (#1, #2, #3...)
                    </option>
                    <option value="DIRECT_OB_RANG_MIN">
                      ⏭️ Direct OB à partir du rang #N (Ignorer #1)
                    </option>
                    <option value="DIRECT_DERNIER_OB">
                      🛡️ Direct Dernier OB uniquement (Rempart SL)
                    </option>
                    <option value="CONFIRMATION_DOJI_LTF">
                      🔬 Confirmation Doji + Range LTF
                    </option>
                  </select>
                  <p className="text-[10px] text-txt3">
                    {modeEntreeFractal === 'CONFIRMATION_DOJI_LTF'
                      ? 'Attend un Doji + Range 3 bougies sur l\'UT de confirmation choisie.'
                      : 'Entre directement sur les Order Blocks LTF sans attendre de Doji LTF.'}
                  </p>
                </div>
              </div>

              {/* Rangée 2 : Paramètres fins modulables */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-purple-500/20">
                {/* UT des Order Blocks */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-sky-300 uppercase">
                    📦 UT des Order Blocks
                  </label>
                  <select
                    value={timeframeOBFractal}
                    onChange={(e) => setTimeframeOBFractal(e.target.value)}
                    className="w-full bg-bg border border-sky-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-sky-400"
                  >
                    <option value="5m">M5 (5m)</option>
                    <option value="15m">M15 (15m - Recommandé)</option>
                    <option value="30m">M30 (30m)</option>
                    <option value="1h">H1 (1h)</option>
                  </select>
                </div>

                {/* UT Confirmation OU Rang Min OB */}
                {modeEntreeFractal === 'CONFIRMATION_DOJI_LTF' ? (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-cyan-300 uppercase">
                      🔬 UT Confirmation Doji
                    </label>
                    <select
                      value={timeframeConfirmationFractal}
                      onChange={(e) => setTimeframeConfirmationFractal(e.target.value)}
                      className="w-full bg-bg border border-cyan-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-cyan-400"
                    >
                      <option value="1m">M1 (1m)</option>
                      <option value="5m">M5 (5m)</option>
                      <option value="15m">M15 (15m - Recommandé)</option>
                      <option value="30m">M30 (30m)</option>
                      <option value="1h">H1 (1h)</option>
                    </select>
                  </div>
                ) : modeEntreeFractal === 'DIRECT_OB_RANG_MIN' ? (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-cyan-300 uppercase">
                      ⏭️ Démarrer à partir OB #
                    </label>
                    <select
                      value={rangMinOBFractal}
                      onChange={(e) => setRangMinOBFractal(Number(e.target.value))}
                      className="w-full bg-bg border border-cyan-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-cyan-400"
                    >
                      <option value={2}>OB #2 (Ignorer OB #1)</option>
                      <option value={3}>OB #3 (Ignorer #1 &amp; #2)</option>
                      <option value={4}>OB #4 (Extrême profond)</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-cyan-300 uppercase">
                      🔁 Max Tentatives / Setup HTF
                    </label>
                    <select
                      value={maxTentativesFractal}
                      onChange={(e) => setMaxTentativesFractal(Number(e.target.value))}
                      className="w-full bg-bg border border-cyan-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-cyan-400"
                    >
                      <option value={1}>1 tentative max</option>
                      <option value={2}>2 tentatives max</option>
                      <option value={3}>3 tentatives max</option>
                      <option value={4}>4 tentatives max (Défaut)</option>
                      <option value={6}>6 tentatives max</option>
                    </select>
                  </div>
                )}

                {/* Portée de détection des OB */}
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-violet-300 uppercase">
                    🕵️ Portée Détection OB
                  </label>
                  <select
                    value={porteeDetectionOBFractal}
                    onChange={(e) => setPorteeDetectionOBFractal(e.target.value as PorteeDetectionOB)}
                    className="w-full bg-bg border border-violet-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-violet-400"
                  >
                    <option value="AVANT_CONFIRMATION_HTF">
                      OB déjà formés avant conf. HTF
                    </option>
                    <option value="AVANT_ET_APRES_CONFIRMATION_HTF">
                      Avant + Nouveaux OB après conf. HTF
                    </option>
                  </select>
                </div>

                {/* Niveau d'entrée OB OU Filtre Zone OB */}
                {modeEntreeFractal === 'CONFIRMATION_DOJI_LTF' ? (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-emerald-300 uppercase">
                      🎯 Filtre Zone OB
                    </label>
                    <select
                      value={filtreZoneOBFractal}
                      onChange={(e) => setFiltreZoneOBFractal(e.target.value as any)}
                      className="w-full bg-bg border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-emerald-400"
                    >
                      <option value="TOUTE_LA_PLAGE">Toute la plage choisie</option>
                      <option value="TOUT_OB_PROTEGE">Uniquement sur un OB protégé</option>
                      <option value="DERNIER_OB_UNIQUEMENT">Dernier OB uniquement</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <label className="text-[11px] font-semibold text-emerald-300 uppercase">
                      📍 Niveau Entrée sur OB
                    </label>
                    <select
                      value={niveauEntreeOBFractal}
                      onChange={(e) => setNiveauEntreeOBFractal(e.target.value as NiveauEntreeOB)}
                      className="w-full bg-bg border border-emerald-500/40 rounded-lg px-2.5 py-1.5 text-xs text-txt outline-none focus:border-emerald-400"
                    >
                      <option value="BORD_EXTERNE">Bord externe (Défaut)</option>
                      <option value="MILIEU_50">Milieu 50% de l'OB</option>
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        </>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Palier TP Visé (spécifique Chef d'Orchestre SMC) */}
          {moteurBotActif === 'ORCHESTRATEUR_SMC' && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2 flex items-center justify-between">
              <span>Palier TP Cible</span>
              <span className="text-[10px] text-accent font-semibold">Critère Clé</span>
            </label>
            <select
              value={palierTPVise}
              onChange={(e) => setPalierTPVise(e.target.value as any)}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            >
              <option value="AUTO">AUTO (Progressif dynamique)</option>
              <option value="TP1">TP1 (Premier palier / Autoroute)</option>
              <option value="TP2">TP2 (Deuxième palier)</option>
              <option value="TP3">TP3 (Troisième palier lointain)</option>
            </select>
            <p className="text-[10px] text-txt3">
              {palierTPVise === 'TP1'
                ? 'Sécurise le premier palier non mitigé pour maximiser le Win Rate.'
                : palierTPVise === 'AUTO'
                ? 'Choisit intelligemment le palier offrant un R:R suffisant.'
                : `Vise le palier ${palierTPVise} pour de plus grands ratios R:R.`}
            </p>
          </div>
          )}

          {/* 2. Poids du chevauchement UOP (spécifique Chef d'Orchestre SMC) */}
          {moteurBotActif === 'ORCHESTRATEUR_SMC' && (
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2">
              Pondération UOP (Corps vs Mèches)
            </label>
            <select
              value={typeChevauchement}
              onChange={(e) => setTypeChevauchement(e.target.value as any)}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            >
              <option value="CORPS_ET_MECHES">Corps et Mèches (Mèche = Corps = 1.0)</option>
              <option value="PONDERE">Pondéré (Corps 1.0 / Mèche 0.25)</option>
              <option value="CORPS_SEUL">Corps Seul (Ignore les mèches)</option>
            </select>
            <p className="text-[10px] text-txt3">
              Le mode pondéré filtre les faux chevauchements causés par de simples mèches isolées.
            </p>
          </div>
          )}

          {/* 3. Capital Initial ($) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2">
              Capital Initial ($)
            </label>
            <input
              type="number"
              min={100}
              step={500}
              value={capitalInitial}
              onChange={(e) => setCapitalInitial(Number(e.target.value) || 10000)}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            />
            <p className="text-[10px] text-txt3">Montant de départ de la simulation monétaire.</p>
          </div>

          {/* 4. Risque par trade (%) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2">
              Risque par Trade (%)
            </label>
            <input
              type="number"
              min={0.1}
              max={10}
              step={0.5}
              value={risquePourcent}
              onChange={(e) => setRisquePourcent(Number(e.target.value) || 1.0)}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            />
            <p className="text-[10px] text-txt3">Pourcentage du capital risqué sur chaque position (1R).</p>
          </div>

          {/* 5. Spread Courtier réaliste (pips) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2">
              Spread Courtier (pips)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.1}
              value={spreadPips}
              onChange={(e) => setSpreadPips(Math.max(0, Number(e.target.value) || 0))}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            />
            <p className="text-[10px] text-txt3">
              Déduit en fraction de R sur chaque trade (ex: 1 pip sur SL 7p = -0.14R, sur SL 47p = -0.02R).
            </p>
          </div>

          {/* 6. Commission Courtier (pips équivalents) */}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-txt2">
              Commission Aller-Retour (pips)
            </label>
            <input
              type="number"
              min={0}
              max={50}
              step={0.1}
              value={commissionPips}
              onChange={(e) => setCommissionPips(Math.max(0, Number(e.target.value) || 0))}
              className="w-full bg-bg border border-border rounded-lg px-3 py-2 text-xs font-medium text-txt outline-none focus:border-accent transition-colors"
            />
            <p className="text-[10px] text-txt3">
              Optionnel : ex. 0.7 pip équivalent pour un compte ECN/Raw à 7 $/lot.
            </p>
          </div>
        </div>

        {/* Bouton de déclenchement principal */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="flex items-center gap-2 text-xs text-txt3">
            <span>ℹ️</span>
            <span>
              Simulation instantanée en mémoire · Ne modifie pas vos comptes ni vos trades manuels.
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
            {moteurBotActif === 'ORCHESTRATEUR_SMC' && activerModeFractal && (
              <button
                id="btn-tournoi-variantes-fractal"
                type="button"
                onClick={lancerTournoiVariantes}
                disabled={enTournoi || enSimulation || !donneesCompletes || donneesCompletes.length < 30}
                className={cn(
                  'w-full sm:w-auto px-4 py-2.5 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-sm border cursor-pointer',
                  enTournoi || !donneesCompletes || donneesCompletes.length < 30
                    ? 'bg-surface2 text-txt3 cursor-not-allowed border-border'
                    : 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400 shadow-amber-500/20 hover:shadow-md'
                )}
                title="Compare automatiquement en 1 clic les 6 variantes (H4 Pur, Direct OB Cascade, Ignorer #1, Dernier OB, Doji LTF) sur les mêmes setups HTF"
              >
                <span className="text-base">{enTournoi ? '⏳' : '🏆'}</span>
                <span>{enTournoi ? 'Tournoi en cours...' : 'Tournoi 6 Variantes'}</span>
              </button>
            )}

            {moteurBotActif === 'ORCHESTRATEUR_SMC' ? (
              <button
                id="btn-lancer-backtest-visuel-mt5"
                type="button"
                onClick={lancerBacktestVisuelStyleMT5}
                disabled={enSimulation || !donneesCompletes || donneesCompletes.length < 30}
                className={cn(
                  'w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-sm border cursor-pointer',
                  enSimulation || !donneesCompletes || donneesCompletes.length < 30
                    ? 'bg-surface2 text-txt3 cursor-not-allowed border border-border'
                    : 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400 shadow-purple-500/20 hover:shadow-md'
                )}
                title="Ouvre le graphique Replay style Strategy Tester MT5 : voyez les bougies défiler, les plages H4, les Order Blocks M15, les positions TradingView et changez de Timeframe en direct !"
              >
                <span className="text-base">🎬</span>
                <span>Backtest Visuel (Style MT5)</span>
              </button>
            ) : (
              <button
                id="btn-lancer-backtest-visuel-bot12"
                type="button"
                onClick={() => ouvrirBotVisuelSurReplay(moteurBotActif)}
                disabled={enSimulation || !donneesCompletes || donneesCompletes.length < 30}
                className={cn(
                  'w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs md:text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-sm border cursor-pointer',
                  enSimulation || !donneesCompletes || donneesCompletes.length < 30
                    ? 'bg-surface2 text-txt3 cursor-not-allowed border border-border'
                    : moteurBotActif === 'BOT1_MACRO'
                      ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400 shadow-emerald-500/20 hover:shadow-md'
                      : moteurBotActif === 'BOT3_LIGNE_DEPART'
                        ? 'bg-cyan-600 hover:bg-cyan-500 text-white border-cyan-400 shadow-cyan-500/20 hover:shadow-md'
                        : moteurBotActif === 'BOT4_AUTOROUTE'
                          ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300 shadow-amber-500/20 hover:shadow-md'
                          : 'bg-blue-600 hover:bg-blue-500 text-white border-blue-400 shadow-blue-500/20 hover:shadow-md'
                )}
              >
                <span className="text-base">👁️</span>
                <span>Backtest Visuel sur Graphique Replay</span>
              </button>
            )}

            <button
              id="btn-lancer-backtest-bot"
              onClick={lancerSimulation}
              disabled={enSimulation || !donneesCompletes || donneesCompletes.length < 30}
              className={cn(
                'w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs md:text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-sm',
                enSimulation || !donneesCompletes || donneesCompletes.length < 30
                  ? 'bg-surface2 text-txt3 cursor-not-allowed border border-border'
                  : 'bg-accent hover:bg-accent/90 text-white shadow-accent/20 hover:shadow-md'
              )}
            >
              {enSimulation ? (
                <>
                  <span className="animate-spin text-base">⏳</span>
                  <span>Calcul de l'Orchestrateur en cours...</span>
                </>
              ) : (
                <>
                  <span className="text-base">⚡</span>
                  <span>Backtest Instantané (Stats)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ─── Cartes KPIs de la Session Active ─────────────────────────────────── */}
      {sessionActive ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {/* Win Rate */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">Win Rate</span>
            <div className="my-1.5 flex items-baseline gap-1">
              <span
                className={cn(
                  'text-2xl font-bold tracking-tight',
                  sessionActive.winratePourcentage >= 50
                    ? 'text-emerald-500'
                    : sessionActive.winratePourcentage >= 40
                    ? 'text-amber-500'
                    : 'text-rose-500'
                )}
              >
                {sessionActive.winratePourcentage}%
              </span>
            </div>
            <div className="w-full bg-surface2 h-1.5 rounded-full overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all duration-500',
                  sessionActive.winratePourcentage >= 50 ? 'bg-emerald-500' : 'bg-rose-500'
                )}
                style={{ width: `${Math.min(100, sessionActive.winratePourcentage)}%` }}
              />
            </div>
          </div>

          {/* Profit Factor */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">Profit Factor</span>
            <div className="my-1.5">
              <span
                className={cn(
                  'text-2xl font-bold tracking-tight',
                  sessionActive.profitFactor >= 1.5
                    ? 'text-emerald-500'
                    : sessionActive.profitFactor >= 1.0
                    ? 'text-amber-500'
                    : 'text-rose-500'
                )}
              >
                {sessionActive.profitFactor}
              </span>
            </div>
            <span className="text-[10px] text-txt3">
              {sessionActive.profitFactor >= 1.5 ? 'Rentable & Robuste' : sessionActive.profitFactor >= 1.0 ? 'Équilibré' : 'À optimiser'}
            </span>
          </div>

          {/* PnL Net */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">Gain Net</span>
            <div className="my-1.5">
              <span
                className={cn(
                  'text-2xl font-bold tracking-tight',
                  sessionActive.pnlNetMontant >= 0 ? 'text-emerald-500' : 'text-rose-500'
                )}
              >
                {sessionActive.pnlNetMontant >= 0 ? '+' : ''}
                {sessionActive.pnlNetMontant} $
              </span>
            </div>
            <span className="text-[10px] text-txt3">
              {sessionActive.pnlNetPourcentage >= 0 ? '+' : ''}
              {sessionActive.pnlNetPourcentage}% de ROI
            </span>
          </div>

          {/* Ratio R:R Moyen */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">R:R Moyen Réalisé</span>
            <div className="my-1.5">
              <span className="text-2xl font-bold tracking-tight text-accent">
                1:{sessionActive.ratioRRMoyen}
              </span>
            </div>
            <span className="text-[10px] text-txt3">Sur positions gagnantes</span>
          </div>

          {/* Max Drawdown */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">Max Drawdown</span>
            <div className="my-1.5">
              <span className="text-2xl font-bold tracking-tight text-rose-500">
                -{sessionActive.maxDrawdownPourcentage}%
              </span>
            </div>
            <span className="text-[10px] text-txt3">Pertes maximales subies</span>
          </div>

          {/* Total Trades */}
          <div className="bg-surface border border-border rounded-xl p-3.5 flex flex-col justify-between shadow-sm">
            <span className="text-[11px] font-semibold uppercase text-txt3">Total Trades</span>
            <div className="my-1.5">
              <span className="text-2xl font-bold tracking-tight text-txt">
                {sessionActive.totalTrades}
              </span>
            </div>
            <span className="text-[10px] text-txt3 flex items-center gap-1.5">
              <span className="text-emerald-500 font-semibold">{sessionActive.tradesGagnants}W</span>
              <span>/</span>
              <span className="text-rose-500 font-semibold">{sessionActive.tradesPerdants}L</span>
              {sessionActive.tradesBreakeven > 0 && (
                <>
                  <span>/</span>
                  <span className="text-txt3">{sessionActive.tradesBreakeven}BE</span>
                </>
              )}
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-surface border border-dashed border-border rounded-xl p-8 text-center space-y-2">
          <span className="text-3xl">📊</span>
          <h3 className="text-sm font-semibold text-txt">Aucune session de simulation enregistrée</h3>
          <p className="text-xs text-txt3 max-w-md mx-auto">
            Sélectionnez vos paramètres ci-dessus et cliquez sur <strong>"Lancer le Backtest du Bot"</strong> pour générer votre premier journal de trading automatisé.
          </p>
        </div>
      )}

      {/* ─── Bandeau Diagnostic Frais Courtier (Impact Spread/Commission en R) ─ */}
      {sessionActive &&
        sessionActive.fraisTotalPips !== undefined &&
        sessionActive.fraisTotalPips > 0 &&
        sessionActive.messageAlerteFrais && (
          <div
            className={cn(
              'rounded-xl border p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs',
              sessionActive.niveauAlerteFrais === 'DANGER'
                ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                : sessionActive.niveauAlerteFrais === 'ATTENTION'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            )}
          >
            <div className="space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <span>
                  {sessionActive.niveauAlerteFrais === 'DANGER'
                    ? '🚨'
                    : sessionActive.niveauAlerteFrais === 'ATTENTION'
                      ? '⚠️'
                      : '✅'}
                </span>
                <span>
                  Impact réaliste des frais courtier ({sessionActive.fraisTotalPips} pip
                  {sessionActive.fraisTotalPips > 1 ? 's' : ''})
                </span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed">
                {sessionActive.messageAlerteFrais}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0 font-mono text-[11px]">
              {sessionActive.stopLossMedianPips !== undefined && (
                <span className="px-2 py-1 rounded-md bg-black/25 border border-white/10">
                  SL médian : <strong>{sessionActive.stopLossMedianPips}p</strong>
                </span>
              )}
              {sessionActive.coutMoyenFraisEnR !== undefined && (
                <span className="px-2 py-1 rounded-md bg-black/25 border border-white/10">
                  Coût/trade : <strong>-{sessionActive.coutMoyenFraisEnR.toFixed(2)}R</strong>
                </span>
              )}
              {sessionActive.esperanceBruteR !== undefined &&
                sessionActive.esperanceNetteR !== undefined && (
                  <span className="px-2 py-1 rounded-md bg-black/25 border border-white/10">
                    Espérance :{' '}
                    <strong>
                      {sessionActive.esperanceBruteR >= 0 ? '+' : ''}
                      {sessionActive.esperanceBruteR.toFixed(2)}R
                    </strong>{' '}
                    ➔{' '}
                    <strong>
                      {sessionActive.esperanceNetteR >= 0 ? '+' : ''}
                      {sessionActive.esperanceNetteR.toFixed(2)}R
                    </strong>
                  </span>
                )}
              {sessionActive.totalFraisMontant !== undefined && (
                <span className="px-2 py-1 rounded-md bg-black/25 border border-white/10">
                  Total frais : <strong>-{sessionActive.totalFraisMontant} $</strong>
                </span>
              )}
            </div>
          </div>
        )}

      {/* ─── Navigation par Onglets (Journal / Analyse OB / Equity / Historique) ─ */}
      {(sessionActive || resultatsTournoi) && (
        <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-sm">
          <div className="flex items-center justify-between border-b border-border px-4 py-2.5 bg-surface2/50 flex-wrap gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              {sessionActive && (
                <button
                  id="tab-journal-trades"
                  onClick={() => setOngletVue('journal')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5',
                    ongletVue === 'journal'
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-txt3 hover:text-txt hover:bg-surface2'
                  )}
                >
                  <span>📋</span>
                  <span>Journal des Trades ({sessionActive.totalTrades})</span>
                </button>
              )}

              {(sessionActive?.analyticsOrderBlocks || resultatsTournoi) && (
                <button
                  id="tab-analytics-ob"
                  onClick={() => setOngletVue('analytics')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5',
                    ongletVue === 'analytics'
                      ? 'bg-purple-600 text-white shadow-sm'
                      : 'text-txt3 hover:text-txt hover:bg-surface2'
                  )}
                >
                  <span>📊</span>
                  <span>Analyse OB &amp; Tournoi</span>
                </button>
              )}

              {sessionActive && (
                <button
                  id="tab-courbe-equity"
                  onClick={() => setOngletVue('equity')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5',
                    ongletVue === 'equity'
                      ? 'bg-accent text-white shadow-sm'
                      : 'text-txt3 hover:text-txt hover:bg-surface2'
                  )}
                >
                  <span>📈</span>
                  <span>Courbe d'Équité</span>
                </button>
              )}

              <button
                id="tab-historique-sessions"
                onClick={() => setOngletVue('historique')}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5',
                  ongletVue === 'historique'
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-txt3 hover:text-txt hover:bg-surface2'
                )}
              >
                <span>📜</span>
                <span>Sessions Précédentes ({sessions.length})</span>
              </button>
            </div>

            {/* Actions rapides à droite */}
            {sessionActive && (
              <div className="flex items-center gap-2">
                <button
                  onClick={exporterCsvTrades}
                  className="px-2.5 py-1 bg-surface border border-border rounded-md text-[11px] font-medium text-txt2 hover:text-txt hover:border-accent transition-colors flex items-center gap-1"
                  title="Exporter tous les trades de cette session en CSV"
                >
                  <span>📄</span>
                  <span>Export CSV</span>
                </button>
                <span className="text-[11px] text-txt3">
                  {new Date(sessionActive.dateExecution).toLocaleString('fr-FR')}
                </span>
              </div>
            )}
          </div>

          {/* ─── VUE 1 : JOURNAL DES TRADES DU BOT ─────────────────────────── */}
          {ongletVue === 'journal' && sessionActive && (
            <div className="p-4 space-y-3">
              {/* Filtres de recherche du tableau */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-1 bg-surface2 p-1 rounded-lg border border-border w-full sm:w-auto">
                  <button
                    onClick={() => setFiltreResultat('tous')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-all',
                      filtreResultat === 'tous' ? 'bg-surface text-txt shadow-xs' : 'text-txt3 hover:text-txt'
                    )}
                  >
                    Tous ({sessionActive.trades.length})
                  </button>
                  <button
                    onClick={() => setFiltreResultat('win')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-all text-emerald-500',
                      filtreResultat === 'win' ? 'bg-surface shadow-xs font-semibold' : 'opacity-70 hover:opacity-100'
                    )}
                  >
                    Gagnants ({sessionActive.tradesGagnants})
                  </button>
                  <button
                    onClick={() => setFiltreResultat('loss')}
                    className={cn(
                      'px-2.5 py-1 rounded-md text-xs font-medium transition-all text-rose-500',
                      filtreResultat === 'loss' ? 'bg-surface shadow-xs font-semibold' : 'opacity-70 hover:opacity-100'
                    )}
                  >
                    Perdants ({sessionActive.tradesPerdants})
                  </button>
                </div>

                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    placeholder="Filtrer par direction, palier..."
                    value={rechercheTrade}
                    onChange={(e) => setRechercheTrade(e.target.value)}
                    className="w-full bg-bg border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-txt outline-none focus:border-accent transition-colors"
                  />
                  <span className="absolute left-2.5 top-2 text-txt3 text-xs">🔍</span>
                </div>
              </div>

              {/* Tableau interactif des trades avec Replay Link */}
              <div className="overflow-x-auto border border-border rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface2 text-txt3 font-semibold uppercase text-[10px] border-b border-border">
                    <tr>
                      <th className="py-2.5 px-3">Date / Entrée</th>
                      <th className="py-2.5 px-3">Direction</th>
                      <th className="py-2.5 px-3">Prix Entrée</th>
                      <th className="py-2.5 px-3">Stop Loss</th>
                      <th className="py-2.5 px-3">Take Profit</th>
                      <th className="py-2.5 px-3">R:R</th>
                      <th className="py-2.5 px-3">Résultat</th>
                      <th className="py-2.5 px-3">Gain / Perte</th>
                      <th className="py-2.5 px-3">Détails Bot</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {tradesFiltres.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-6 text-center text-txt3 text-xs">
                          Aucun trade ne correspond aux critères de filtre.
                        </td>
                      </tr>
                    ) : (
                      tradesFiltres.map((t) => {
                        const estGagnant = t.resultat === 'win';
                        const estPerdant = t.resultat === 'loss';

                        return (
                          <tr
                            key={t.id}
                            onClick={() => setTradeSelectionne(t)}
                            className="hover:bg-surface2/60 cursor-pointer transition-colors"
                          >
                            <td className="py-2 px-3 font-mono text-[11px] text-txt2 whitespace-nowrap">
                              {t.dateEntree}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded text-[10px] font-bold tracking-wider uppercase',
                                  t.direction === 'long'
                                    ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-500 border border-rose-500/20'
                                )}
                              >
                                {t.direction === 'long' ? '▲ LONG' : '▼ SHORT'}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-mono font-medium text-txt">
                              {t.prixEntree}
                            </td>
                            <td className="py-2 px-3 font-mono text-rose-400">
                              {t.stopLoss}
                            </td>
                            <td className="py-2 px-3 font-mono text-emerald-400">
                              {t.takeProfit}
                            </td>
                            <td className="py-2 px-3 font-mono font-semibold text-accent">
                              1:{t.ratioRR}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                                  estGagnant
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : estPerdant
                                    ? 'bg-rose-500/15 text-rose-500'
                                    : 'bg-surface2 text-txt3'
                                )}
                              >
                                {estGagnant ? '✅ TP Touché' : estPerdant ? '❌ SL Touché' : '⚪ Breakeven'}
                              </span>
                            </td>
                            <td
                              className={cn(
                                'py-2 px-3 font-mono font-bold whitespace-nowrap',
                                t.pnlMontant > 0
                                  ? 'text-emerald-500'
                                  : t.pnlMontant < 0
                                  ? 'text-rose-500'
                                  : 'text-txt3'
                              )}
                            >
                              {t.pnlMontant > 0 ? '+' : ''}
                              {t.pnlMontant} $ ({t.pnlPourcentage > 0 ? '+' : ''}
                              {t.pnlPourcentage}%)
                            </td>
                            <td className="py-2 px-3 text-txt3 text-[11px] truncate max-w-xs">
                              {t.commentaire || '-'}
                            </td>
                            <td className="py-2 px-3 text-right">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  voirTradeSurGraphique(t);
                                }}
                                className="px-2 py-1 bg-surface2 hover:bg-accent hover:text-white rounded text-[11px] font-semibold text-txt2 transition-all flex items-center gap-1 ml-auto shadow-2xs"
                                title="Visualiser l'entrée et l'autoroute UOP directement sur le graphique Replay"
                              >
                                <span>🎯</span>
                                <span className="hidden sm:inline">Replay</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ─── VUE 2 : COURBE D'ÉQUITÉ (EQUITY CURVE) ───────────────────── */}
          {ongletVue === 'equity' && sessionActive && (
            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-txt">Évolution du Capital dans le Temps</h3>
                  <p className="text-xs text-txt3">
                    Capital de départ : {sessionActive.capitalInitial} $ · Capital final : {sessionActive.capitalFinal} $
                  </p>
                </div>
                <span
                  className={cn(
                    'text-sm font-bold font-mono',
                    sessionActive.pnlNetMontant >= 0 ? 'text-emerald-500' : 'text-rose-500'
                  )}
                >
                  {sessionActive.pnlNetMontant >= 0 ? '+' : ''}
                  {sessionActive.pnlNetMontant} $ ({sessionActive.pnlNetPourcentage}%)
                </span>
              </div>

              {/* Graphique SVG responsive de la Courbe d'Équité */}
              <div className="h-64 w-full bg-bg border border-border rounded-xl p-4 flex items-center justify-center relative overflow-hidden">
                <CourbeEquitySvg courbe={sessionActive.courbeEquity} capitalInitial={sessionActive.capitalInitial} />
              </div>
            </div>
          )}

          {/* ─── VUE 4 : ANALYSE STATISTIQUE DES ORDER BLOCKS & TOURNOI ────── */}
          {ongletVue === 'analytics' && (
            <div className="p-4 md:p-5 space-y-5">
              {sessionActive?.analyticsOrderBlocks && (
                <div className="space-y-4">
                  {/* Conclusion automatique + Cascade */}
                  <div className="bg-purple-950/20 border border-purple-500/40 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <h3 className="text-sm font-bold text-txt flex items-center gap-2">
                        <span>🔬</span>
                        <span>Analyse Statistique par Order Block (Mode Fractal)</span>
                      </h3>
                      <span className="text-[11px] text-txt3">
                        {sessionActive.analyticsOrderBlocks.totalSetupsHTF} setups HTF analysés ·{' '}
                        {sessionActive.analyticsOrderBlocks.setupsHTFAvecTrade} avec entrée LTF ·{' '}
                        {sessionActive.analyticsOrderBlocks.setupsHTFGagnants} convertis au Grand TP
                      </span>
                    </div>

                    <p className="text-xs text-purple-200 bg-bg/60 border border-purple-500/30 rounded-lg p-3">
                      {sessionActive.analyticsOrderBlocks.conclusionAutomatique}
                    </p>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="bg-bg/70 border border-border rounded-lg p-2.5">
                        <span className="text-[10px] text-txt3 uppercase">Gagnés dès OB #1</span>
                        <p className="text-base font-bold text-emerald-400">
                          {sessionActive.analyticsOrderBlocks.cascade.tauxReussiteDesLe1erOB}%
                        </p>
                      </div>
                      <div className="bg-bg/70 border border-border rounded-lg p-2.5">
                        <span className="text-[10px] text-txt3 uppercase">Gagnés après échecs</span>
                        <p className="text-base font-bold text-amber-400">
                          {sessionActive.analyticsOrderBlocks.cascade.tauxReussiteApresEchecs}%
                        </p>
                      </div>
                      <div className="bg-bg/70 border border-border rounded-lg p-2.5">
                        <span className="text-[10px] text-txt3 uppercase">Tentatives moy./gain</span>
                        <p className="text-base font-bold text-txt">
                          {sessionActive.analyticsOrderBlocks.cascade.tentativesMoyennesAvantGain}
                        </p>
                      </div>
                      <div className="bg-bg/70 border border-border rounded-lg p-2.5">
                        <span className="text-[10px] text-txt3 uppercase">Coût moy. petits SL</span>
                        <p className="text-base font-bold text-rose-400">
                          -{sessionActive.analyticsOrderBlocks.cascade.coutMoyenEchecsEnR}R
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Tableaux analytiques */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <TableauStatsOB
                      titre="📦 Performance par Rang d'Order Block (OB #1, #2, #3...)"
                      lignes={sessionActive.analyticsOrderBlocks.parRangDepuisPrix}
                    />
                    <TableauStatsOB
                      titre="🛡️ Performance par Position vs SL HTF (Dernier OB vs Autres)"
                      lignes={sessionActive.analyticsOrderBlocks.parRangDepuisSL}
                    />
                    <TableauStatsOB
                      titre="📏 Profondeur dans la Plage HTF (% vers le SL HTF)"
                      lignes={sessionActive.analyticsOrderBlocks.parProfondeurPlage}
                    />
                    <TableauStatsOB
                      titre="⚡ Qualité de l'Order Block (Avec FVG vs Sans FVG)"
                      lignes={sessionActive.analyticsOrderBlocks.parPresenceFVG}
                    />
                  </div>
                </div>
              )}

              {/* Tournoi Comparatif des 6 Variantes */}
              {resultatsTournoi && resultatsTournoi.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-border">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-txt flex items-center gap-2">
                        <span>🏆</span>
                        <span>Tournoi Comparatif des 6 Variantes (Mêmes Setups HTF)</span>
                      </h3>
                      <p className="text-[11px] text-txt3">
                        Plage : {plageRechercheHTF} · UT OB : {timeframeOBFractal.toUpperCase()} · UT Conf. : {timeframeConfirmationFractal.toUpperCase()}
                      </p>
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-border rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-surface2 text-txt3 uppercase text-[10px] border-b border-border">
                        <tr>
                          <th className="py-2 px-3">Variante</th>
                          <th className="py-2 px-3">Trades</th>
                          <th className="py-2 px-3">Win Rate</th>
                          <th className="py-2 px-3">R:R Moy.</th>
                          <th className="py-2 px-3">Espérance</th>
                          <th className="py-2 px-3">PF</th>
                          <th className="py-2 px-3">Max DD</th>
                          <th className="py-2 px-3">Gain Net</th>
                          <th className="py-2 px-3 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {(() => {
                          const meilleurPnl = Math.max(
                            ...resultatsTournoi.map((r) => r.pnlNetMontant)
                          );
                          return resultatsTournoi.map((v) => {
                            const estMeilleure =
                              v.pnlNetMontant === meilleurPnl && v.totalTrades > 0;
                            return (
                              <tr
                                key={v.id}
                                className={cn(
                                  'hover:bg-surface2/50 transition-colors',
                                  estMeilleure ? 'bg-emerald-500/5' : ''
                                )}
                              >
                                <td className="py-2 px-3">
                                  <div className="flex items-center gap-1.5 font-semibold text-txt">
                                    <span>{v.nom}</span>
                                    {estMeilleure && (
                                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-400">
                                        🥇 Top
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[10px] text-txt3">{v.description}</p>
                                </td>
                                <td className="py-2 px-3 font-mono">{v.totalTrades}</td>
                                <td className="py-2 px-3 font-mono">{v.winratePourcentage}%</td>
                                <td className="py-2 px-3 font-mono text-accent">1:{v.ratioRRMoyen}</td>
                                <td
                                  className={cn(
                                    'py-2 px-3 font-mono font-semibold',
                                    v.esperanceR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                  )}
                                >
                                  {v.esperanceR >= 0 ? '+' : ''}
                                  {v.esperanceR}R
                                </td>
                                <td className="py-2 px-3 font-mono">{v.profitFactor}</td>
                                <td className="py-2 px-3 font-mono text-rose-400">
                                  -{v.maxDrawdownPourcentage}%
                                </td>
                                <td
                                  className={cn(
                                    'py-2 px-3 font-mono font-bold whitespace-nowrap',
                                    v.pnlNetMontant >= 0 ? 'text-emerald-400' : 'text-rose-400'
                                  )}
                                >
                                  {v.pnlNetMontant >= 0 ? '+' : ''}
                                  {v.pnlNetMontant} $ ({v.pnlNetPourcentage}%)
                                </td>
                                <td className="py-2 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => appliquerVarianteTournoi(v)}
                                    className="px-2.5 py-1 rounded bg-surface2 hover:bg-accent hover:text-white text-[11px] font-semibold text-txt2 transition-colors"
                                  >
                                    Appliquer
                                  </button>
                                </td>
                              </tr>
                            );
                          });
                        })()}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ─── VUE 3 : HISTORIQUE DES SESSIONS DE BOTS ──────────────────── */}
          {ongletVue === 'historique' && (
            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2.5">
                <span className="text-xs text-txt3">
                  Toutes les sessions de backtest sont persistées localement (Offline-First).
                </span>
                {sessions.length > 0 && (
                  <button
                    onClick={() => {
                      if (window.confirm('Voulez-vous supprimer tout l\'historique des sessions de bots ?')) {
                        effacerToutesLesSessions();
                      }
                    }}
                    className="text-xs text-rose-500 hover:underline"
                  >
                    Effacer tout l'historique
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {sessions.map((s) => {
                  const estActive = sessionActive ? s.id === sessionActive.id : false;

                  return (
                    <div
                      key={s.id}
                      onClick={() => selectionnerSession(s.id)}
                      className={cn(
                        'flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg border transition-all cursor-pointer gap-2',
                        estActive
                          ? 'bg-accent/10 border-accent/40 shadow-xs'
                          : 'bg-surface2/60 border-border hover:bg-surface2'
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-xs text-txt">{s.botNom}</span>
                          <span className="text-[10px] bg-surface px-2 py-0.5 rounded border border-border text-txt2">
                            {s.paire} · {s.timeframe}
                          </span>
                          {estActive && (
                            <span className="text-[10px] bg-accent text-white px-2 py-0.5 rounded-full font-semibold">
                              Active
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-txt3">
                          {new Date(s.dateExecution).toLocaleString('fr-FR')} · {s.totalTrades} trades pris
                        </p>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="text-xs font-bold text-txt">
                            Win Rate : <span className="text-emerald-500">{s.winratePourcentage}%</span>
                          </div>
                          <div
                            className={cn(
                              'text-[11px] font-mono font-semibold',
                              s.pnlNetMontant >= 0 ? 'text-emerald-500' : 'text-rose-500'
                            )}
                          >
                            {s.pnlNetMontant >= 0 ? '+' : ''}
                            {s.pnlNetMontant} $ ({s.pnlNetPourcentage}%)
                          </div>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            supprimerSession(s.id);
                          }}
                          className="w-7 h-7 flex items-center justify-center text-txt3 hover:text-rose-500 hover:bg-rose-500/10 rounded-md transition-colors"
                          title="Supprimer cette session"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Modale d'inspection d'un trade du Bot (Option B) ────────────────── */}
      {tradeSelectionne && (
        <div
          className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setTradeSelectionne(null)}
        >
          <div
            className="bg-surface border border-border rounded-xl p-5 max-w-lg w-full space-y-4 shadow-xl text-txt"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <span className="text-lg">🤖</span>
                <h3 className="font-bold text-sm">Détail du Trade Simulé par le Bot</h3>
              </div>
              <button
                onClick={() => setTradeSelectionne(null)}
                className="w-7 h-7 rounded-md hover:bg-surface2 text-txt3 hover:text-txt flex items-center justify-center"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-surface2 p-3 rounded-lg border border-border">
                <div>
                  <span className="text-txt3 text-[10px] uppercase font-semibold">Direction</span>
                  <p className="font-bold text-xs uppercase mt-0.5">
                    {tradeSelectionne.direction === 'long' ? '▲ ACHAT / LONG' : '▼ VENTE / SHORT'}
                  </p>
                </div>
                <div>
                  <span className="text-txt3 text-[10px] uppercase font-semibold">Résultat</span>
                  <p
                    className={cn(
                      'font-bold text-xs mt-0.5',
                      tradeSelectionne.resultat === 'win' ? 'text-emerald-500' : 'text-rose-500'
                    )}
                  >
                    {tradeSelectionne.resultat === 'win' ? '✅ Gain (TP Touché)' : '❌ Perte (SL Touché)'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="bg-surface2/60 p-2.5 rounded-lg border border-border">
                  <span className="text-txt3 text-[10px]">Prix Entrée</span>
                  <p className="font-mono font-semibold text-txt mt-0.5">{tradeSelectionne.prixEntree}</p>
                </div>
                <div className="bg-surface2/60 p-2.5 rounded-lg border border-border">
                  <span className="text-txt3 text-[10px]">Stop Loss</span>
                  <p className="font-mono font-semibold text-rose-400 mt-0.5">{tradeSelectionne.stopLoss}</p>
                </div>
                <div className="bg-surface2/60 p-2.5 rounded-lg border border-border">
                  <span className="text-txt3 text-[10px]">Take Profit</span>
                  <p className="font-mono font-semibold text-emerald-400 mt-0.5">{tradeSelectionne.takeProfit}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="bg-surface2/60 p-2.5 rounded-lg border border-border">
                  <span className="text-txt3 text-[10px]">Ratio R:R Réalisé</span>
                  <p className="font-mono font-bold text-accent mt-0.5">1:{tradeSelectionne.ratioRR}</p>
                </div>
                <div className="bg-surface2/60 p-2.5 rounded-lg border border-border">
                  <span className="text-txt3 text-[10px]">PnL Net</span>
                  <p
                    className={cn(
                      'font-mono font-bold mt-0.5',
                      tradeSelectionne.pnlMontant >= 0 ? 'text-emerald-500' : 'text-rose-500'
                    )}
                  >
                    {tradeSelectionne.pnlMontant >= 0 ? '+' : ''}
                    {tradeSelectionne.pnlMontant} $ ({tradeSelectionne.pnlPourcentage}%)
                  </p>
                </div>
              </div>

              <div className="bg-surface2/60 p-3 rounded-lg border border-border space-y-1">
                <span className="text-txt3 text-[10px] uppercase font-semibold">Analyse de l'Orchestrateur</span>
                <p className="text-txt text-xs">{tradeSelectionne.commentaire || 'Aucun commentaire.'}</p>
              </div>
            </div>

            {/* Actions de l'Option B : Replay & Copie Journal */}
            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-border/80">
              <button
                onClick={() => copierVersJournalManuel(tradeSelectionne)}
                className="w-full sm:w-auto px-3 py-2 bg-surface2 hover:bg-surface2/80 rounded-lg text-xs font-semibold text-txt transition-colors flex items-center justify-center gap-1.5"
                title="Ajouter ce trade dans votre Journal de trading principal"
              >
                <span>📋</span>
                <span>Copier dans mon Journal</span>
              </button>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  onClick={() => voirTradeSurGraphique(tradeSelectionne)}
                  className="w-full sm:w-auto px-3.5 py-2 bg-accent hover:bg-accent/90 text-white rounded-lg text-xs font-semibold transition-all flex items-center justify-center gap-1.5 shadow-sm"
                  title="Caler le graphique Replay sur ce setup"
                >
                  <span>🎯</span>
                  <span>Voir sur le Graphique Replay</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * ──────────────────────────────────────────────────────────────────────────────
 * 📈 GRAPHIQUE SVG DE LA COURBE D'ÉQUITÉ
 * ──────────────────────────────────────────────────────────────────────────────
 * Trace la ligne d'évolution du capital trade après trade avec un gradient élégant.
 */
function CourbeEquitySvg({
  courbe,
  capitalInitial,
}: {
  courbe: Array<{ date: string; capital: number }>;
  capitalInitial: number;
}) {
  if (!courbe || courbe.length < 2) {
    return (
      <div className="text-txt3 text-xs">
        Pas assez de points d'équité pour tracer le graphique.
      </div>
    );
  }

  const valeurs = courbe.map((c) => c.capital);
  const minVal = Math.min(...valeurs, capitalInitial * 0.95);
  const maxVal = Math.max(...valeurs, capitalInitial * 1.05);
  const range = Math.max(1, maxVal - minVal);

  const largeurSvg = 800;
  const hauteurSvg = 200;
  const paddingH = 30;
  const paddingV = 20;

  const points = courbe.map((c, i) => {
    const x = paddingH + (i / (courbe.length - 1)) * (largeurSvg - 2 * paddingH);
    const y = hauteurSvg - paddingV - ((c.capital - minVal) / range) * (hauteurSvg - 2 * paddingV);
    return { x, y, capital: c.capital };
  });

  const pathD = points.reduce((acc, p, i) => {
    return i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`;
  }, '');

  const yBase =
    hauteurSvg - paddingV - ((capitalInitial - minVal) / range) * (hauteurSvg - 2 * paddingV);

  const premierPoint = points[0];
  const dernierPoint = points[points.length - 1];
  const areaD = `${pathD} L ${dernierPoint.x} ${hauteurSvg - paddingV} L ${premierPoint.x} ${hauteurSvg - paddingV} Z`;

  const capitalFinal = courbe[courbe.length - 1].capital;
  const estPositif = capitalFinal >= capitalInitial;
  const couleurLigne = estPositif ? '#10b981' : '#f43f5e';

  return (
    <svg
      viewBox={`0 0 ${largeurSvg} ${hauteurSvg}`}
      className="w-full h-full overflow-visible"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id="equityGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={couleurLigne} stopOpacity="0.25" />
          <stop offset="100%" stopColor={couleurLigne} stopOpacity="0.0" />
        </linearGradient>
      </defs>

      <line
        x1={paddingH}
        y1={yBase}
        x2={largeurSvg - paddingH}
        y2={yBase}
        stroke="#787b86"
        strokeDasharray="4 4"
        strokeOpacity="0.5"
        strokeWidth="1"
      />
      <text
        x={largeurSvg - paddingH + 5}
        y={yBase + 3}
        fill="#787b86"
        fontSize="10"
        fontFamily="monospace"
      >
        {capitalInitial} $
      </text>

      <path d={areaD} fill="url(#equityGradient)" />

      <path
        d={pathD}
        fill="none"
        stroke={couleurLigne}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      <circle
        cx={dernierPoint.x}
        cy={dernierPoint.y}
        r="4"
        fill={couleurLigne}
      />
    </svg>
  );
}

/**
 * Tableau synthétique simple pour afficher la rentabilité par catégorie d'Order Block.
 */
function TableauStatsOB({
  titre,
  lignes,
}: {
  titre: string;
  lignes: StatLigneCategorieOB[];
}) {
  return (
    <div className="bg-bg/60 border border-border rounded-xl overflow-hidden">
      <div className="px-3.5 py-2 bg-surface2/60 border-b border-border text-xs font-bold text-txt">
        {titre}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="text-txt3 uppercase text-[10px] border-b border-border/60">
            <tr>
              <th className="py-2 px-3">Catégorie</th>
              <th className="py-2 px-2">Trades</th>
              <th className="py-2 px-2">WR</th>
              <th className="py-2 px-2">R:R Moy.</th>
              <th className="py-2 px-2">Espér.</th>
              <th className="py-2 px-3 text-right">Net (R)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40">
            {lignes.map((l) => (
              <tr key={l.cle} className="hover:bg-surface2/40">
                <td className="py-1.5 px-3 font-medium text-txt">{l.label}</td>
                <td className="py-1.5 px-2 font-mono text-txt2">
                  {l.trades} ({l.gagnants}W/{l.perdants}L)
                </td>
                <td className="py-1.5 px-2 font-mono">{l.winratePct}%</td>
                <td className="py-1.5 px-2 font-mono text-accent">1:{l.rrMoyen}</td>
                <td
                  className={cn(
                    'py-1.5 px-2 font-mono font-semibold',
                    l.esperanceR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  )}
                >
                  {l.esperanceR >= 0 ? '+' : ''}
                  {l.esperanceR}R
                </td>
                <td
                  className={cn(
                    'py-1.5 px-3 font-mono font-bold text-right',
                    l.pnlNetR >= 0 ? 'text-emerald-400' : 'text-rose-400'
                  )}
                >
                  {l.pnlNetR >= 0 ? '+' : ''}
                  {l.pnlNetR}R
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
