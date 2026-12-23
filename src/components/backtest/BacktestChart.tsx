import React, { useEffect, useRef, useState, useCallback, useMemo, useImperativeHandle } from 'react';
import {
  createChart,
  ColorType,
  CandlestickSeries,
  IChartApi,
  ISeriesApi,
  Time,
} from 'lightweight-charts';
// @ts-ignore
import {
  DrawingManager,
  getToolRegistry,
  TrendLine,
  Rectangle,
  FibRetracement,
  HorizontalLine,
  VerticalLine,
  Ray,
  ExtendedLine,
} from '@/lib/lightweight-charts-drawing-custom';
import { useBacktestStore, type PositionSimulee } from '@/store/backtestStore';
import {
  CONFIG_ANNOTATIONS_MANUELLES,
  normaliserTempsAnnotationEnSecondes,
  outilIdVersTypeAnnotation,
  type AnnotationManuelleTrade,
} from '@/types/annotationTrade';
import { nettoyerEtTrierBougies } from '@/lib/chartDataHelper';
import { useUIStore } from '@/store';
import type { BoundingBoxYOLO } from '@/types/dataset';
import {
  calculerProtectedSwings,
  capturerSnapshotProtectedSwings,
} from '@/lib/indicators/protectedSwings';
import { dessinerProtectedSwings } from '@/lib/indicators/protectedSwingsRenderer';
import {
  calculerUnmitigatedVolumeProfile,
  capturerSnapshotUVP,
} from '@/lib/indicators/unmitigatedVolumeProfile';
import { dessinerUnmitigatedVolumeProfile } from '@/lib/indicators/unmitigatedVolumeProfileRenderer';
import {
  calculerZigZag,
  capturerSnapshotZigZag,
} from '@/lib/indicators/zigzag';
import { dessinerZigZag } from '@/lib/indicators/zigzagRenderer';
import {
  calculerLuxAlgoSMC,
  capturerSnapshotSMC,
} from '@/lib/indicators/luxAlgoSMC';
import { recupererIndicateursStockes, evaluerIndicateurScript } from '@/lib/indicators/indicatorEngine';
import {
  dessinerResultatIndicateur,
  dessinerPrimitivesIndicateur,
  dessinerSurbrillanceDiagnosticSMC,
  dessinerSurbrillanceDiagnosticSandbox,
} from '@/lib/indicators/scriptRenderer';
import type { IndicatorScript, IndicatorExecutionResult } from '@/types/indicatorScript';
import { sonderSetupComplet } from '@/lib/bot/laboratoire/sondeurSetup';
import { useLaboratoireStore } from '@/store/laboratoireStore';
import {
  diagnostiquerBougieDoji,
  type RapportDiagnosticDoji,
} from '@/lib/indicators/liquidationReintegration';
import { DiagnosticSetupSMCModal } from './DiagnosticSetupSMCModal';
import { DiagnosticVoletLateralSMC } from './DiagnosticVoletLateralSMC';
import { DiagnosticVoletLateralSandbox } from './DiagnosticVoletLateralSandbox';
import {
  recalculerSetupAvecProfondeurZigZag,
  type SetupOrchestreSMC,
} from '@/lib/indicators/favoris/orchestrateurSMC';
import type { SignalSandboxPlage, ZoneShvedAvecScore } from '@/lib/indicators/favoris/sandboxDojiShvedPlage';
import { construireAnnoncesPourBougies } from '@/data/calendrierEcoHistorique';
import { BandeAnnoncesEcoChart, type PastilleEcoPositionnee } from './BandeAnnoncesEcoChart';
import {
  ZonesSessionsChart,
  extraireSegmentsSessions,
  type BandeSessionPositionnee,
} from './ZonesSessionsChart';

// ─── 🛠️ Seuils de détection tactile élargis ──────────────────────────────────
// 30px de tolérance au lieu de 5px par défaut pour faciliter la sélection au doigt.
try {
  (TrendLine as any).HIT_THRESHOLD = 30;
  (Rectangle as any).HIT_THRESHOLD = 30;
  (FibRetracement as any).HIT_THRESHOLD = 30;
  (HorizontalLine as any).HIT_THRESHOLD = 30;
  (VerticalLine as any).HIT_THRESHOLD = 30;
  (Ray as any).HIT_THRESHOLD = 30;
  (ExtendedLine as any).HIT_THRESHOLD = 30;
} catch (e) {
  console.warn('[BacktestChart] HIT_THRESHOLD non modifiable :', e);
}

// ─── Types ───────────────────────────────────────────────────────────────────

/** Représente une position Long ou Short dessinée sur le canvas overlay */
interface PositionCanvas {
  id: string;
  direction: 'long' | 'short';
  prixEntree: number;
  prixSL: number;
  prixTP: number;
  indexEntree: number;           // Index de la bougie d'entrée (pour tracer la ligne verticale)
  dureeEstimeeHeures?: number;   // Durée estimée en heures
  dureeEstimeeBougies?: number;  // Ligne verticale jaune à indexEntree + dureeEstimeeBougies
  dureeEstimeeLargeur?: number;  // Largeur visuelle du bloc de trade en bougies
  selected: boolean;
}

// ─── Configuration des outils de dessin de la bibliothèque ────────────────────
// Les outils pos-long et pos-short sont gérés par notre propre système canvas.
const CONFIG_OUTILS: Record<string, {
  ancres: 1 | 2 | 3;
  instructions: string[];
  couleurPreview: string;
}> = {
  'horizontal-line': {
    ancres: 1,
    instructions: ['Cliquez pour poser la ligne horizontale'],
    couleurPreview: '#2962ff',
  },
  'vertical-line': {
    ancres: 1,
    instructions: ['Cliquez pour poser la ligne verticale'],
    couleurPreview: '#2962ff',
  },
  'trend-line': {
    ancres: 2,
    instructions: ['Point A : cliquez pour commencer', 'Point B : cliquez pour terminer'],
    couleurPreview: '#2962ff',
  },
  'ray': {
    ancres: 2,
    instructions: ['Origine du rayon : cliquez ici', 'Direction : cliquez pour fixer l\'angle'],
    couleurPreview: '#2962ff',
  },
  'extended-line': {
    ancres: 2,
    instructions: ['Point A : cliquez pour commencer', 'Point B : (la ligne s\'étend à l\'infini)'],
    couleurPreview: '#2962ff',
  },
  'rectangle': {
    ancres: 2,
    instructions: ['Premier coin : cliquez ici', 'Coin opposé : cliquez pour fermer'],
    couleurPreview: '#2962ff',
  },
  'fib-retracement': {
    ancres: 2,
    instructions: ['Sommet/creux : cliquez ici', 'Bas/haut opposé : tracez les niveaux Fibonacci'],
    couleurPreview: '#ff9800',
  },
  'text-annotation': {
    ancres: 1,
    instructions: ['Cliquez sur le graphique pour placer une annotation texte'],
    couleurPreview: '#2962ff',
  },
  // Nos outils custom de position
  'pos-long': {
    ancres: 3,
    instructions: [
      '① Entrée : cliquez sur le prix d\'entrée Long',
      '② Stop Loss : cliquez sur votre Stop Loss (en-dessous)',
      '③ Take Profit : cliquez sur votre Take Profit (au-dessus)',
    ],
    couleurPreview: '#26a69a',
  },
  'pos-short': {
    ancres: 3,
    instructions: [
      '① Entrée : cliquez sur le prix d\'entrée Short',
      '② Stop Loss : cliquez sur votre Stop Loss (au-dessus)',
      '③ Take Profit : cliquez sur votre Take Profit (en-dessous)',
    ],
    couleurPreview: '#ef5350',
  },
  'replay-cut': {
    ancres: 1,
    instructions: ['✂️ Cliquez sur une bougie pour démarrer le replay à partir de ce point'],
    couleurPreview: '#f59e0b',
  },
  'setup-probe': {
    ancres: 1,
    instructions: ['🎯 Cliquez sur la bougie du Sweep pour sonder le setup'],
    couleurPreview: '#ec4899',
  },
  'inspect-setup': {
    ancres: 1,
    instructions: ['🔍 Cliquez sur un setup ou utilisez les boutons ◀ / ▶ pour inspecter les S/R, UOP et TP'],
    couleurPreview: '#06b6d4',
  },
  // Outils d'annotation vérité terrain (Avant-Départ, Autoroute Overmitigée, Ligne de Départ, Sprint, Purge/BOS, Aimant TP)
  'annot-avant-depart': {
    ancres: 2,
    instructions: [
      '🟣 Avant-Départ : cliquez sur le début de la préparation / manipulation avant départ',
      '🟣 Avant-Départ : cliquez sur le coin opposé pour fermer la zone',
    ],
    couleurPreview: '#8b5cf6',
  },
  'annot-overmitigation': {
    ancres: 2,
    instructions: [
      "🟠 Autoroute Overmit. : cliquez sur le début de l'autoroute overmitigée",
      '🟠 Autoroute Overmit. : cliquez sur le coin opposé pour fermer la zone',
    ],
    couleurPreview: '#f59e0b',
  },
  'annot-ligne-depart': {
    ancres: 2,
    instructions: [
      '🔵 Ligne de Départ : cliquez au début du bloc de bougies avant le sprint',
      '🔵 Ligne de Départ : cliquez à la fin du bloc pour fermer la boîte',
    ],
    couleurPreview: '#06b6d4',
  },
  'annot-sprint-depart': {
    ancres: 2,
    instructions: [
      "⚡ Sprint : cliquez au début de l'impulsion / cassure sur l'autoroute",
      '⚡ Sprint : cliquez sur le coin opposé pour fermer la zone du sprint',
    ],
    couleurPreview: '#eab308',
  },
  'annot-point-cle': {
    ancres: 1,
    instructions: ['📍 Purge / BOS : cliquez sur le sommet/creux exact de Purge ou BOS'],
    couleurPreview: '#d946ef',
  },
  'annot-aimant-tp': {
    ancres: 1,
    instructions: ["🎯 Aimant TP : cliquez sur la fin d'autoroute visée pour ton Take Profit"],
    couleurPreview: '#10b981',
  },
};

/**
 * Convertit un timestamp d'annotation (en secondes Unix) en coordonnée pixel X.
 * Si le timestamp provient d'une autre unité de temps (ex: tracé en H1 affiché en H4),
 * projette automatiquement sur la bougie la plus proche via `logicalToCoordinate`.
 */
function convertirTempsAnnotationEnPixelX(
  tsSec: number,
  chart: IChartApi,
  bougies: Array<{ time: number | string }>,
  indexCourant: number
): number | null {
  const timeScale = chart.timeScale();
  const xDirect = timeScale.timeToCoordinate(tsSec as Time);
  if (xDirect !== null && Number.isFinite(xDirect)) return xDirect;

  if (!bougies || bougies.length === 0) return null;
  const maxIdx = Math.min(bougies.length - 1, Math.max(0, indexCourant));

  // Recherche binaire de la bougie dont le timestamp est <= tsSec
  let g = 0;
  let d = maxIdx;
  let idxProche = 0;
  while (g <= d) {
    const m = (g + d) >> 1;
    const tm = normaliserTempsAnnotationEnSecondes(bougies[m].time);
    if (tm <= tsSec) {
      idxProche = m;
      g = m + 1;
    } else {
      d = m - 1;
    }
  }

  const xLog = timeScale.logicalToCoordinate(idxProche as any);
  if (xLog !== null && Number.isFinite(xLog)) return xLog;
  return null;
}

interface BacktestChartProps {
  activeTool: string | null;
  onDrawingComplete?: () => void; // Rappelé une fois le tracé terminé pour repasser au curseur
  onScrollToLeft?: () => void;     // Notifie lorsque l'utilisateur a défilé vers le passé proche du début
  height: number;
  theme: 'dark' | 'light';
  timeframe: string;
  onChangeTimeframe?: (nouveauTf: string) => void;
  onOpenIndicatorModal?: (scriptId?: string, onglet?: 'indicateurs' | 'configuration' | 'editeur' | 'telemetrie') => void;
}

const THEMES = {
  dark: { background: '#131722', text: '#b2b5be', grid: '#1e222d' },
  light: { background: '#ffffff', text: '#131722', grid: '#f0f3fa' },
};

export interface BacktestChartHandle {
  takeScreenshot: () => Promise<Blob | null>;
  cadrerFenetreBougies: (nbBougies: number) => void;
  cadrerSurIndex: (indexCible: number, nbBougiesContexte?: number) => void;
  capturerImageIA: (options: {
    nbBougies: number;
    cibleLargeur?: number;
    cibleHauteur?: number;
  }) => Promise<{
    blobClean: Blob | null;
    blobAnnotated: Blob | null;
    boundingBoxes: BoundingBoxYOLO[];
  }>;
}

export const BacktestChart = React.forwardRef<
  BacktestChartHandle,
  BacktestChartProps
>(({ activeTool, onDrawingComplete, onScrollToLeft, height, theme, timeframe, onChangeTimeframe, onOpenIndicatorModal }, ref) => {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const donneesCompletes = useBacktestStore((s) => s.donneesCompletes);
  const indexCourant = useBacktestStore((s) => s.indexCourant);
  const ouvrirPosition = useBacktestStore((s) => s.ouvrirPosition);
  const positionActive = useBacktestStore((s) => s.positionActive);
  const estEnLecture = useBacktestStore((s) => s.estEnLecture);
  const fundamentalModeEnabled = useBacktestStore((s) => s.fundamentalModeEnabled);
  const macroEvents = useBacktestStore((s) => s.macroEvents);
  const scriptsIndicateurs = useBacktestStore((s) => s.scriptsIndicateurs);
  const donneesM1 = useBacktestStore((s) => s.donneesM1);
  const actif = useBacktestStore((s) => s.actif);
  const paireCloud = useBacktestStore((s) => s.paireCloud);
  const chargerScriptsIndicateurs = useBacktestStore((s) => s.chargerScriptsIndicateurs);
  const toggleVisibiliteScript = useBacktestStore((s) => s.toggleVisibiliteScript);
  const retirerScriptDuGraphique = useBacktestStore((s) => s.retirerScriptDuGraphique);
  const annotationsManuelles = useBacktestStore((s) => s.annotationsManuelles);
  const annotationSelectionneeId = useBacktestStore((s) => s.annotationSelectionneeId);
  const ajouterAnnotationManuelle = useBacktestStore((s) => s.ajouterAnnotationManuelle);
  const modifierAnnotationManuelle = useBacktestStore((s) => s.modifierAnnotationManuelle);
  const supprimerAnnotationManuelle = useBacktestStore((s) => s.supprimerAnnotationManuelle);
  const setAnnotationSelectionneeId = useBacktestStore((s) => s.setAnnotationSelectionneeId);
  const annotationSelectionnee = useMemo(
    () => annotationsManuelles.find((a) => a.id === annotationSelectionneeId) || null,
    [annotationsManuelles, annotationSelectionneeId]
  );
  // État interne du drag tactile sur une poignée d'annotation sélectionnée
  const dragAnnotRef = useRef<{
    id: string;
    poignee: 'hg' | 'bd' | 'niveau';
    tempsFixe: number;
    prixFixe: number;
    pointerId: number;
  } | null>(null);

  // 📅 Annonces économiques collées à la barre de temps (style TradingView, 100 % hors-ligne 2000–2026)
  const [afficherAnnoncesEco, setAfficherAnnoncesEco] = useState<boolean>(true);
  const [pastillesEcoVisibles, setPastillesEcoVisibles] = useState<PastilleEcoPositionnee[]>([]);
  const [largeurZoneEco, setLargeurZoneEco] = useState<number>(800);

  // 🕒 Zones d'ouverture Londres (02h–05h EST) & New York (07h–11h EST)
  const [afficherSessionsLondresNY, setAfficherSessionsLondresNY] = useState<boolean>(true);
  const [bandesSessionsVisibles, setBandesSessionsVisibles] = useState<BandeSessionPositionnee[]>([]);
  const estUniteCompatibleSessions = ['1m', '5m', '15m', '30m', '1h', 'M1', 'M5', 'M15', 'M30', 'H1'].includes(
    timeframe
  );

  const annoncesEcoDataset = useMemo(
    () => construireAnnoncesPourBougies(donneesCompletes, actif || paireCloud || 'EURUSD'),
    [donneesCompletes, actif, paireCloud]
  );

  // Référence toujours à jour pour recalculer les pastilles Éco et les zones Londres / NY depuis gererScale / ResizeObserver
  const rafEcoRef = useRef<number | null>(null);
  const recalculerPastillesEcoRef = useRef<() => void>(() => {});
  recalculerPastillesEcoRef.current = () => {
    const chart = chartRef.current;
    const conteneur = chartContainerRef.current;
    if (!chart || !conteneur) {
      setPastillesEcoVisibles((prev) => (prev.length === 0 ? prev : []));
      setBandesSessionsVisibles((prev) => (prev.length === 0 ? prev : []));
      return;
    }

    const largeurUtile = Math.max(100, conteneur.clientWidth - 64);
    setLargeurZoneEco((prev) => (Math.abs(prev - largeurUtile) > 1 ? largeurUtile : prev));

    const range = chart.timeScale().getVisibleLogicalRange();
    if (!range) return;

    const minIdx = Math.max(0, Math.floor(range.from) - 2);
    const maxIdx = Math.min(indexCourant, Math.ceil(range.to) + 2);

    // 1️⃣ Pastilles d'annonces économiques collées à la barre de temps
    if (afficherAnnoncesEco && annoncesEcoDataset.length > 0) {
      const nouvelles: PastilleEcoPositionnee[] = [];
      for (const item of annoncesEcoDataset) {
        // Respect strict du mode Replay : ne jamais afficher une annonce future au-delà d'indexCourant
        if (item.indexBougie < minIdx) continue;
        if (item.indexBougie > maxIdx) break;
        const x = chart.timeScale().logicalToCoordinate(item.indexBougie as any);
        if (x === null || !Number.isFinite(x)) continue;
        nouvelles.push({
          id: `eco-${item.indexBougie}-${item.dateYmd}`,
          x: Math.round(x),
          dateYmd: item.dateYmd,
          annonces: item.annonces,
          impactMax: item.impactMax,
        });
      }
      setPastillesEcoVisibles(nouvelles);
    } else {
      setPastillesEcoVisibles((prev) => (prev.length === 0 ? prev : []));
    }

    // 2️⃣ Zones verticales d'ouverture Londres (02h–05h EST) et New York (07h–11h EST)
    if (afficherSessionsLondresNY && estUniteCompatibleSessions && donneesCompletes.length > 0) {
      const segments = extraireSegmentsSessions(donneesCompletes, minIdx, maxIdx);

      // Estime la demi-largeur d'une bougie en pixels pour englober proprement du bord gauche au bord droit
      const idxRef = Math.max(0, Math.min(indexCourant - 1, Math.floor(range.from)));
      const xRef0 = chart.timeScale().logicalToCoordinate(idxRef as any);
      const xRef1 = chart.timeScale().logicalToCoordinate((idxRef + 1) as any);
      const espacementPx =
        xRef0 !== null && xRef1 !== null && Number.isFinite(xRef1 - xRef0) && xRef1 - xRef0 > 0
          ? xRef1 - xRef0
          : 6;
      const demiBougiePx = espacementPx / 2;

      const nouvellesBandes: BandeSessionPositionnee[] = [];
      for (const seg of segments) {
        const xDebutCentre = chart.timeScale().logicalToCoordinate(seg.idxDebut as any);
        const xFinCentre = chart.timeScale().logicalToCoordinate(seg.idxFin as any);
        if (xDebutCentre === null || xFinCentre === null) continue;
        if (!Number.isFinite(xDebutCentre) || !Number.isFinite(xFinCentre)) continue;

        const xDebut = Math.round(xDebutCentre - demiBougiePx);
        const xFin = Math.round(xFinCentre + demiBougiePx);
        if (xFin < 0 || xDebut > largeurUtile || xFin - xDebut < 2) continue;

        nouvellesBandes.push({
          id: `sess-${seg.session}-${seg.dateYmd}-${seg.idxDebut}`,
          session: seg.session,
          xDebut,
          xFin,
          dateYmd: seg.dateYmd,
        });
        if (nouvellesBandes.length >= 120) break;
      }
      setBandesSessionsVisibles(nouvellesBandes);
    } else {
      setBandesSessionsVisibles((prev) => (prev.length === 0 ? prev : []));
    }
  };

  const planifierMajPastillesEco = useCallback(() => {
    if (rafEcoRef.current !== null) return;
    rafEcoRef.current = requestAnimationFrame(() => {
      rafEcoRef.current = null;
      recalculerPastillesEcoRef.current();
    });
  }, []);

  // Synchronise les pastilles Éco et les zones Londres / NY quand le Replay avance, qu'on change de paire/UT ou de bouton
  useEffect(() => {
    planifierMajPastillesEco();
  }, [
    annoncesEcoDataset,
    donneesCompletes,
    indexCourant,
    afficherAnnoncesEco,
    afficherSessionsLondresNY,
    estUniteCompatibleSessions,
    planifierMajPastillesEco,
  ]);

  // Charge les scripts d'indicateurs à l'initialisation
  useEffect(() => {
    chargerScriptsIndicateurs();
  }, [chargerScriptsIndicateurs]);

  // ─── Calcul Unifié et Dynamique de tous les Indicateurs Scripts Actifs ───
  const resultatsScriptsActifs = useMemo(() => {
    if (donneesCompletes.length === 0) return [];

    // 🚀 Optimisation Performance : fenêtre glissante adaptative (max 350 bougies récentes)
    // Évite de recalculer des milliers de bougies passées à chaque tic ($O(1)$ au lieu de $O(N^2)$)
    const FENETRE_MAX_CALCUL = 350;
    const debutFenetre = Math.max(0, indexCourant - FENETRE_MAX_CALCUL + 1);
    const bougiesVisibles = donneesCompletes.slice(debutFenetre, indexCourant + 1);
    const scripts = scriptsIndicateurs.length > 0 ? scriptsIndicateurs : recupererIndicateursStockes();

    // Trie les indicateurs pour respecter le flux modulaire de la stratégie :
    // 0 = Détection de liquidité (Shved, EQH, S/R)
    // 1 = Détection de liquidation (Sweep / Spring)
    // 2 = Entrées fractales LTF (Order Blocks dans la zone protégée)
    // 3 = Profil de chevauchement non-mitigué (TP Optimaux)
    // 4 = Money Management Dynamique (R:R, dimensionnement de lot, BE)
    // 5 = Chef d'Orchestre MTF (Le Drone : extension ou réduction du TP)
    // 6 = Aperçu du Bot (Setup complet & Confluences consolidées)
    const getPrioriteScript = (id: string): number => {
      if (id === 'script-sweep-spring-validation') return 1;
      if (id === 'script-fractal-ltf-entry') return 2;
      if (id === 'script-unmitigated-overlap-profile') return 3;
      if (id === 'script-money-management') return 4;
      if (id === 'script-mtf-conductor') return 5;
      if (id === 'script-complete-setup-visualizer') return 6;
      return 0;
    };

    const scriptsTries = [...scripts].sort((a, b) => getPrioriteScript(a.id) - getPrioriteScript(b.id));

    const resultats: Array<{ script: IndicatorScript; resultat: IndicatorExecutionResult }> = [];

    const paireActive = actif && actif !== 'Aucun actif' ? actif : paireCloud || 'EURUSD';

    for (const script of scriptsTries) {
      if (script.visibleSurGraphique) {
        try {
          // Bot 1 (Macro H4/H1) et Bot 2 (Connors D1 + SMC H4) sont très rapides (<3ms) et ont besoin d'~1.5 an d'historique
          const estBotPortefeuille =
            script.id === 'script-bot1-macro-fractal' ||
            script.id === 'script-bot2-portefeuille-prix';
          const fenetreMaxBot = script.id === 'script-bot1-macro-fractal' ? 8000 : 2500;
          const bougiesPourScript = estBotPortefeuille
            ? donneesCompletes.slice(Math.max(0, indexCourant - fenetreMaxBot + 1), indexCourant + 1)
            : bougiesVisibles;

          const res = evaluerIndicateurScript(script.code, {
            bougies: bougiesPourScript,
            timeframe: timeframe,
            paire: paireActive,
            donneesM1: donneesM1,
            resultatsPrecedents: resultats,
            scriptsActifs: scripts.filter((s) => s.visibleSurGraphique),
            parametres: script.parametres || {},
          });
          if (res) {
            resultats.push({ script, resultat: res });
          }
        } catch (err) {
          console.warn(`⚠️ [BacktestChart] Erreur d'évaluation pour l'indicateur ${script.nom}:`, err);
        }
      }
    }

    return resultats;
  }, [donneesCompletes, indexCourant, scriptsIndicateurs, timeframe, donneesM1, actif, paireCloud]);

  // Référence mutable pour éviter le stale closure du scroll handler
  const scrollRef = useRef(onScrollToLeft);
  useEffect(() => {
    scrollRef.current = onScrollToLeft;
  }, [onScrollToLeft]);

  // ─── Effet : Affichage dynamique des marqueurs de news sur le graphique ─────
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    if (!fundamentalModeEnabled || macroEvents.length === 0 || donneesCompletes.length === 0) {
      try {
        (series as any).setMarkers([]);
      } catch (err) {
        // Ignorer si la série est en cours de destruction
      }
      return;
    }

    // Association des événements macro avec les bougies du graphique
    const eventsByTime = new Map<Time, typeof macroEvents[0]>();

    for (const ev of macroEvents) {
      const bougieIndex = donneesCompletes.findIndex((b) => {
        const t = typeof b.time === 'number'
          ? b.time * (b.time < 10000000000 ? 1000 : 1)
          : Date.parse((b.time as string).replace(' ', 'T'));
        return t >= ev.timestamp;
      });

      if (bougieIndex !== -1 && bougieIndex < donneesCompletes.length) {
        const bougieTime = donneesCompletes[bougieIndex].time as Time;
        if (!eventsByTime.has(bougieTime)) {
          eventsByTime.set(bougieTime, ev);
        }
      }
    }

    const markersArray: any[] = [];
    eventsByTime.forEach((topEvent, time) => {
      const isPositive = topEvent.score > 0;
      const isNegative = topEvent.score < 0;

      markersArray.push({
        time,
        position: isPositive ? 'belowBar' : 'aboveBar',
        color: isPositive ? '#10b981' : isNegative ? '#f43f5e' : '#64748b',
        shape: isPositive ? 'arrowUp' : isNegative ? 'arrowDown' : 'circle',
        text: `⚡ ${topEvent.asset} ${topEvent.event}`,
        id: topEvent.id,
      });
    });

    try {
      (series as any).setMarkers(markersArray);
    } catch (err) {
      console.warn('⚠️ [BacktestChart] Impossible de mettre à jour les markers macro:', err);
    }
  }, [fundamentalModeEnabled, macroEvents, donneesCompletes]);

  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const managerRef = useRef<DrawingManager | null>(null);
  // Référence vers redessinerOverlay (déclaré plus bas) pour éviter une dépendance avant initialisation
  const redessinerOverlayRef = useRef<() => void>(() => {});

  // Recadre proprement le graphique (horizontal + auto-scale vertical) sur un index cible
  // Exemple : appliquerCadrageSurIndex(indexCourant) centre la dernière bougie visible
  const appliquerCadrageSurIndex = useCallback((indexCible: number, nbBougiesContexte?: number) => {
    const chart = chartRef.current;
    if (!chart) return;

    const largeur = chartContainerRef.current?.clientWidth || 1024;
    const estEcranEtroit = largeur < 640;
    const contexte = nbBougiesContexte ?? (estEcranEtroit ? 45 : 75);
    const margeDroite = estEcranEtroit ? 8 : 14;

    // Borne la cible sur l'index réellement chargé pour ne jamais cadrer sur une zone vide
    const maxIndex = Math.max(0, stateRef.current.indexCourant);
    const cible = Math.max(0, Math.min(indexCible, maxIndex));

    // Réactive l'auto-scale vertical afin d'éviter un écran vide si le prix a changé de plage
    chart.priceScale('right').applyOptions({ autoScale: true });
    chart.timeScale().setVisibleLogicalRange({
      from: Math.max(0, cible - contexte),
      to: cible + margeDroite,
    });

    requestAnimationFrame(() => {
      redessinerOverlayRef.current();
    });
  }, []);

  // Expose les méthodes de capture et de cadrage au composant parent (BacktestWorkspace)
  useImperativeHandle(ref, () => ({
    // Cadre instantanément le graphique sur un nombre précis de bougies jusqu'à la bougie courante
    cadrerFenetreBougies: (nbBougies: number) => {
      const chart = chartRef.current;
      if (!chart) return;
      const currentIndex = stateRef.current.indexCourant;
      const from = Math.max(0, currentIndex - nbBougies + 1);
      const to = currentIndex;
      chart.timeScale().setVisibleLogicalRange({ from, to });
    },

    // Cadre spécifiquement la vue sur un index cible (ex: bougie d'entrée du trade)
    // avec un recul passé adapté à la largeur d'écran et auto-scale vertical réactivé
    cadrerSurIndex: (indexCible: number, nbBougiesContexte?: number) => {
      appliquerCadrageSurIndex(indexCible, nbBougiesContexte);
    },

    // Capture standardisée pour le dataset d'apprentissage IA
    // Génère l'image Clean (pour l'IA), l'image Annotée (pour l'humain) et calcule les coordonnées YOLO
    capturerImageIA: (options: { nbBougies: number; cibleLargeur?: number; cibleHauteur?: number }): Promise<{
      blobClean: Blob | null;
      blobAnnotated: Blob | null;
      boundingBoxes: BoundingBoxYOLO[];
    }> => {
      return new Promise((resolve) => {
        const chart = chartRef.current;
        const series = seriesRef.current;
        if (!chart || !series) {
          resolve({ blobClean: null, blobAnnotated: null, boundingBoxes: [] });
          return;
        }

        const currentIndex = stateRef.current.indexCourant;
        const nbBougies = options.nbBougies || 80;
        const from = Math.max(0, currentIndex - nbBougies + 1);
        const to = currentIndex;

        // 1. Cadrer exactement la fenêtre temporelle demandée (aucune bougie future visible)
        chart.timeScale().setVisibleLogicalRange({ from, to });

        const couleurs = THEMES[theme] ?? THEMES.dark;

        // 2. Masquer temporairement la grille et les réticules pour obtenir une image 100% propre (sans artefact)
        chart.applyOptions({
          grid: {
            vertLines: { visible: false },
            horzLines: { visible: false },
          },
          crosshair: {
            vertLine: { visible: false },
            horzLine: { visible: false },
          },
        });

        // Laisser 150ms au moteur de rendu canvas pour appliquer le cadrage et le masquage de grille
        setTimeout(() => {
          try {
            // 3. Capture du canvas natif de Lightweight Charts (image brute "clean" pour l'entraînement IA)
            const chartCanvas = chart.takeScreenshot();
            if (!chartCanvas) {
              chart.applyOptions({
                grid: {
                  vertLines: { color: couleurs.grid, visible: true },
                  horzLines: { color: couleurs.grid, visible: true },
                },
                crosshair: {
                  vertLine: { visible: true, labelBackgroundColor: couleurs.background },
                  horzLine: { visible: true, labelBackgroundColor: couleurs.background },
                },
              });
              resolve({ blobClean: null, blobAnnotated: null, boundingBoxes: [] });
              return;
            }

            const canvasLargeur = chartCanvas.width;
            const canvasHauteur = chartCanvas.height;

            // 4. Calcul automatique des coordonnées normalisées YOLO pour la position active
            const boxes: BoundingBoxYOLO[] = [];
            const posActive = stateRef.current.positionActive;
            const posCanvas = stateRef.current.positionsCanvas[0];
            const posCible = posCanvas || (posActive ? {
              direction: posActive.direction,
              prixEntree: posActive.prixEntree,
              prixSL: posActive.stopLoss,
              prixTP: posActive.takeProfit,
              indexEntree: posActive.indexEntree,
              dureeEstimeeLargeur: posActive.dureeEstimeeLargeur || 25,
            } : null);

            if (posCible && typeof posCible.indexEntree === 'number') {
              const xStart = chart.timeScale().logicalToCoordinate(posCible.indexEntree as any);
              const yEntry = series.priceToCoordinate(posCible.prixEntree);
              const ySL = series.priceToCoordinate(posCible.prixSL);
              const yTP = series.priceToCoordinate(posCible.prixTP);

              if (xStart !== null && yEntry !== null && ySL !== null && yTP !== null) {
                // Déterminer la largeur en pixels d'une bougie à l'écran
                let largeurBougie = 6;
                if (currentIndex > 0) {
                  const xCur = chart.timeScale().logicalToCoordinate(currentIndex as any);
                  const xPrev = chart.timeScale().logicalToCoordinate((currentIndex - 1) as any);
                  if (xCur !== null && xPrev !== null) {
                    largeurBougie = Math.abs(xCur - xPrev);
                  }
                }

                const largeurBlocPx = (posCible.dureeEstimeeLargeur || 25) * largeurBougie;
                const xMinPx = Math.max(0, xStart);
                const xMaxPx = Math.min(canvasLargeur, xStart + largeurBlocPx);
                const yMinPx = Math.max(0, Math.min(yEntry, ySL, yTP));
                const yMaxPx = Math.min(canvasHauteur, Math.max(yEntry, ySL, yTP));

                const boxLargeurPx = xMaxPx - xMinPx;
                const boxHauteurPx = yMaxPx - yMinPx;

                // On ne retient la boîte que si elle a une taille minimale significative
                if (boxLargeurPx > 4 && boxHauteurPx > 4) {
                  const xCentre = (xMinPx + boxLargeurPx / 2) / canvasLargeur;
                  const yCentre = (yMinPx + boxHauteurPx / 2) / canvasHauteur;
                  const largeurNorm = boxLargeurPx / canvasLargeur;
                  const hauteurNorm = boxHauteurPx / canvasHauteur;

                  boxes.push({
                    classeId: posCible.direction === 'long' ? 0 : 1,
                    classeNom: posCible.direction,
                    xCentre,
                    yCentre,
                    largeur: largeurNorm,
                    hauteur: hauteurNorm,
                  });
                }
              }
            }

            // 5. Création de l'image annotée (fusion de l'image clean avec l'overlay des positions)
            const canvasAnnotated = document.createElement('canvas');
            canvasAnnotated.width = canvasLargeur;
            canvasAnnotated.height = canvasHauteur;
            const ctxAnnotated = canvasAnnotated.getContext('2d');

            if (ctxAnnotated) {
              ctxAnnotated.drawImage(chartCanvas, 0, 0);
              const overlayCanvas = overlayCanvasRef.current;
              if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
                ctxAnnotated.drawImage(overlayCanvas, 0, 0, canvasLargeur, canvasHauteur);
              }
            }

            // 6. Restauration immédiate des options du graphique
            chart.applyOptions({
              grid: {
                vertLines: { color: couleurs.grid, visible: true },
                horzLines: { color: couleurs.grid, visible: true },
              },
              crosshair: {
                vertLine: { visible: true, labelBackgroundColor: couleurs.background },
                horzLine: { visible: true, labelBackgroundColor: couleurs.background },
              },
            });

            // 7. Conversion des deux canvas en Blobs JPEG
            chartCanvas.toBlob((blobClean) => {
              canvasAnnotated.toBlob((blobAnnotated) => {
                resolve({
                  blobClean,
                  blobAnnotated,
                  boundingBoxes: boxes,
                });
              }, 'image/jpeg', 0.9);
            }, 'image/jpeg', 0.9);
          } catch (err) {
            console.error('❌ [BacktestChart] Erreur lors de la capture IA :', err);
            // Restauration de sécurité en cas d'erreur
            chart.applyOptions({
              grid: {
                vertLines: { color: couleurs.grid, visible: true },
                horzLines: { color: couleurs.grid, visible: true },
              },
              crosshair: {
                vertLine: { visible: true, labelBackgroundColor: couleurs.background },
                horzLine: { visible: true, labelBackgroundColor: couleurs.background },
              },
            });
            resolve({ blobClean: null, blobAnnotated: null, boundingBoxes: [] });
          }
        }, 150);
      });
    },

    // Capture standard classique pour le journal de trading
    takeScreenshot: (): Promise<Blob | null> => {
      return new Promise((resolve) => {
        const chart = chartRef.current;
        if (!chart) {
          resolve(null);
          return;
        }

        setTimeout(() => {
          try {
            const chartCanvas = chart.takeScreenshot();
            if (!chartCanvas) {
              resolve(null);
              return;
            }

            const overlayCanvas = overlayCanvasRef.current;
            const canvasFusion = document.createElement('canvas');

            // Optimisation mobile : limite la largeur à 1200px max pour éviter les canvas 4K en mémoire
            const maxLargeur = 1200;
            const ratio = chartCanvas.width > maxLargeur ? maxLargeur / chartCanvas.width : 1;
            canvasFusion.width = Math.round(chartCanvas.width * ratio);
            canvasFusion.height = Math.round(chartCanvas.height * ratio);
            const ctx = canvasFusion.getContext('2d');

            if (!ctx) {
              chartCanvas.toBlob((blob) => resolve(blob), 'image/jpeg', 0.75);
              return;
            }

            ctx.drawImage(chartCanvas, 0, 0, canvasFusion.width, canvasFusion.height);
            if (overlayCanvas && overlayCanvas.width > 0 && overlayCanvas.height > 0) {
              ctx.drawImage(overlayCanvas, 0, 0, canvasFusion.width, canvasFusion.height);
            }

            canvasFusion.toBlob(
              (blob) => resolve(blob),
              'image/jpeg',
              0.75
            );
          } catch (err) {
            console.error('Erreur lors de la capture fusionnée :', err);
            resolve(null);
          }
        }, 50);
      });
    }
  }));

  // État outil de dessin bibliothèque
  const [etapeActuelle, setEtapeActuelle] = useState(0);
  const ancresEnCoursRef = useRef<Array<{ time: any; price: number; px: number; py: number }>>([]);
  const sourisPixelRef = useRef<{ x: number; y: number } | null>(null);
  const [idDessinSelectionne, setIdDessinSelectionne] = useState<string | null>(null);

  // ─── État des positions canvas (notre système custom) ────────────────────────
  const [positionsCanvas, setPositionsCanvas] = useState<PositionCanvas[]>([]);
  const [positionSelectionneeId, setPositionSelectionneeId] = useState<string | null>(null);

  // Synchronisation de la position active du store Zustand vers les positions du canvas
  useEffect(() => {
    if (positionActive) {
      const positionId = 'active-position';
      const mappingActive: PositionCanvas = {
        id: positionId,
        direction: positionActive.direction,
        prixEntree: positionActive.prixEntree,
        prixSL: positionActive.stopLoss,
        prixTP: positionActive.takeProfit,
        indexEntree: positionActive.indexEntree,
        dureeEstimeeLargeur: positionActive.dureeEstimeeLargeur ?? 30,
        dureeEstimeeBougies: positionActive.dureeEstimeeBougies ?? 12,
        dureeEstimeeHeures: positionActive.dureeEstimeeHeures,
        selected: false,
      };

      setPositionsCanvas((prev) => {
        const sansActive = prev.filter((p) => p.id !== positionId);
        return [...sansActive, mappingActive];
      });
    } else {
      setPositionsCanvas((prev) => prev.filter((p) => p.id !== 'active-position'));
    }
  }, [positionActive]);

  // ─── État pour le Drag-and-Drop des poignées ─────────────────────────────────
  const [dragAction, setDragAction] = useState<{
    positionId: string;
    ancreIndex: number;
    initX: number;
    initY: number;
    initPrixEntree: number;
    initPrixSL: number;
    initPrixTP: number;
    initIndexEntree: number;
    initDureeEstimeeLargeur: number;
    initDureeEstimeeBougies: number;
  } | null>(null);

  // 🔍 Diagnostic interactif de Setup Liquidation & Réintégration
  const [diagnosticDoji, setDiagnosticDoji] = useState<RapportDiagnosticDoji | null>(null);

  // 🔍 Diagnostic interactif de Setup Chef d'Orchestre SMC
  const [setupSMCDiagnostic, setSetupSMCDiagnostic] = useState<SetupOrchestreSMC | null>(null);
  const [setupSMCSimule, setSetupSMCSimule] = useState<SetupOrchestreSMC | null>(null);
  const [surbrillanceSMCActive, setSurbrillanceSMCActive] = useState<boolean>(true);
  const [voletSMCVisible, setVoletSMCVisible] = useState<boolean>(false); // Reste fermé par défaut : 100% visuel sur le graphique
  const [modalSMCVisible, setModalSMCVisible] = useState<boolean>(false);
  // 🧪 Surcharges de la variable « Profondeur » (zigzagDepth) par ID de setup en temps réel
  const [profondeurParSetupId, setProfondeurParSetupId] = useState<Record<string, number>>({});

  // 🔍 Diagnostic interactif de Setup Sandbox Doji Shved
  const [setupSandboxDiagnostic, setSetupSandboxDiagnostic] = useState<SignalSandboxPlage | null>(null);
  const [zoneSandboxSelectionneeId, setZoneSandboxSelectionneeId] = useState<string | null>(null);

  // 🔍 Liste de tous les setups détectés par le Chef d'Orchestre SMC (avec application en temps réel des profondeurs personnalisées)
  const setupsSMCListe = useMemo<SetupOrchestreSMC[]>(() => {
    const resSMC = resultatsScriptsActifs.find(
      (r) => r.script.id === 'script-orchestrateur-smc' || r.resultat?.typeSpecial === 'orchestrateur-smc'
    );
    const setupsBruts: SetupOrchestreSMC[] = ((resSMC?.resultat?.donnees as any)?.setups as SetupOrchestreSMC[]) || [];
    if (Object.keys(profondeurParSetupId).length === 0) {
      return setupsBruts;
    }
    const debutFenetre = Math.max(0, indexCourant - 350 + 1);
    const bougiesVisibles = donneesCompletes.slice(debutFenetre, indexCourant + 1);
    return setupsBruts.map((s) => {
      const profPerso = profondeurParSetupId[s.id];
      if (profPerso !== undefined) {
        return recalculerSetupAvecProfondeurZigZag(s, bougiesVisibles, profPerso);
      }
      return s;
    });
  }, [resultatsScriptsActifs, profondeurParSetupId, donneesCompletes, indexCourant]);

  // Synchronise automatiquement le setup en cours de diagnostic lorsqu'on change sa profondeur en direct
  useEffect(() => {
    if (!setupSMCDiagnostic) return;
    const setupMaj = setupsSMCListe.find((s) => s.id === setupSMCDiagnostic.id);
    if (
      setupMaj &&
      (setupMaj.prixTP !== setupSMCDiagnostic.prixTP ||
        setupMaj.profondeurZigZagPersonnalisee !== setupSMCDiagnostic.profondeurZigZagPersonnalisee ||
        setupMaj.detailsScoreLiquidationZigZag?.zigzagDepthRetenu !==
          setupSMCDiagnostic.detailsScoreLiquidationZigZag?.zigzagDepthRetenu)
    ) {
      setSetupSMCDiagnostic(setupMaj);
    }
  }, [setupsSMCListe, setupSMCDiagnostic]);

  // Modifie en temps réel la variable « Profondeur » (zigzagDepth) d'un setup spécifique
  const modifierProfondeurSetupTempsReel = useCallback(
    (setupCible: SetupOrchestreSMC, nouvelleProfondeur: number | null) => {
      const profOrig =
        setupCible.profondeurZigZagOriginale ??
        setupCible.detailsScoreLiquidationZigZag?.zigzagDepthRetenu ??
        4;
      const profCible =
        nouvelleProfondeur === null
          ? profOrig
          : Math.max(1, Math.min(20, Math.round(nouvelleProfondeur)));

      setProfondeurParSetupId((prev) => {
        const suivant = { ...prev };
        if (nouvelleProfondeur === null || profCible === profOrig) {
          delete suivant[setupCible.id];
        } else {
          suivant[setupCible.id] = profCible;
        }
        return suivant;
      });

      // Recalcul immédiat du setup pour que le ZigZag, le Volume Profile UOP et le TP bougent instantanément sur le canvas
      const currentIdx = stateRef.current.indexCourant;
      const debutFenetre = Math.max(0, currentIdx - 350 + 1);
      const bougiesVisibles = stateRef.current.donneesCompletes.slice(
        debutFenetre,
        currentIdx + 1
      );
      const setupRecalcule = recalculerSetupAvecProfondeurZigZag(
        setupCible,
        bougiesVisibles,
        profCible
      );
      if (nouvelleProfondeur === null || profCible === profOrig) {
        setupRecalcule.profondeurZigZagPersonnalisee = undefined;
      }
      setSetupSMCDiagnostic(setupRecalcule);
      setSetupSMCSimule(null);
      setSurbrillanceSMCActive(true);
    },
    []
  );

  // 🔍 Liste de tous les signaux détectés par la Sandbox Doji Shved Plage
  const signauxSandboxListe = useMemo<SignalSandboxPlage[]>(() => {
    const resSandbox = resultatsScriptsActifs.find(
      (r) => r.script.id === 'script-sandbox-doji-shved-plage' || r.resultat?.typeSpecial === 'sandbox-doji-shved-plage'
    );
    return ((resSandbox?.resultat?.donnees as any)?.signaux as SignalSandboxPlage[]) || [];
  }, [resultatsScriptsActifs]);

  // 🔍 Auto-sélection du setup SMC le plus proche lors de l'activation de l'outil diagnostic
  useEffect(() => {
    if (activeTool === 'inspect-setup' && setupsSMCListe.length > 0 && !setupSMCDiagnostic) {
      // Trouver le setup SMC dont le Doji est le plus proche de la bougie courante
      const setupLePlusProche = [...setupsSMCListe].sort(
        (a, b) => Math.abs(a.indexDoji - indexCourant) - Math.abs(b.indexDoji - indexCourant)
      )[0];

      if (setupLePlusProche) {
        console.log(`🔍 [BacktestChart] Auto-activation diagnostic Setup SMC #${setupLePlusProche.indexDoji}`);
        setSetupSMCDiagnostic(setupLePlusProche);
        setSurbrillanceSMCActive(true);
        setVoletSMCVisible(false); // Reste 100% visuel sur le canvas
        useUIStore.getState().addToast(
          `Diagnostic TP Setup SMC #${setupLePlusProche.indexDoji} affiché sur le graphique`,
          'info'
        );
      }
    }
  }, [activeTool, setupsSMCListe, indexCourant, setupSMCDiagnostic]);

  // Réf stable pour les callbacks
  const stateRef = useRef({
    activeTool,
    indexCourant,
    positionActive,
    donneesCompletes,
    theme,
    positionsCanvas,
    positionSelectionneeId,
    dragAction,
    resultatsScriptsActifs,
    setupsSMCListe,
    profondeurParSetupId,
    setupSMCDiagnostic,
    setupSMCSimule,
    surbrillanceSMCActive,
    setupSandboxDiagnostic,
    zoneSandboxSelectionneeId,
    annotationsManuelles,
    annotationSelectionneeId,
  });

  const rafOverlayRef = useRef<number | null>(null);

  useEffect(() => {
    stateRef.current = {
      activeTool,
      indexCourant,
      positionActive,
      donneesCompletes,
      theme,
      positionsCanvas,
      positionSelectionneeId,
      dragAction,
      resultatsScriptsActifs,
      setupsSMCListe,
      profondeurParSetupId,
      setupSMCDiagnostic,
      setupSMCSimule,
      surbrillanceSMCActive,
      setupSandboxDiagnostic,
      zoneSandboxSelectionneeId,
      annotationsManuelles,
      annotationSelectionneeId,
    };
    // Coalesce le redessin dans 1 seul requestAnimationFrame par frame (évite 3 tracés par tic)
    planifierRedessinOverlay();
  }, [
    activeTool,
    indexCourant,
    positionActive,
    donneesCompletes,
    theme,
    positionsCanvas,
    positionSelectionneeId,
    dragAction,
    resultatsScriptsActifs,
    setupsSMCListe,
    profondeurParSetupId,
    setupSMCDiagnostic,
    setupSMCSimule,
    surbrillanceSMCActive,
    setupSandboxDiagnostic,
    zoneSandboxSelectionneeId,
    annotationsManuelles,
    annotationSelectionneeId,
  ]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Rendu overlay : P&L actif + positions canvas + prévisualisation ─────────
  const redessinerOverlay = useCallback(() => {
    const canvas = overlayCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const {
      activeTool: currentTool,
      indexCourant: currentIndex,
      positionActive: currentPos,
      donneesCompletes: currentData,
      positionsCanvas: currentPositions,
      positionSelectionneeId: selectedId,
      resultatsScriptsActifs: currentScriptsResults,
      setupsSMCListe: currentSetupsSMC,
      profondeurParSetupId: currentProfondeursPerso,
      setupSMCDiagnostic: currentSMCSetup,
      setupSMCSimule: currentSimulatedSetup,
      surbrillanceSMCActive: currentSurbrillance,
      annotationsManuelles: currentAnnotations,
      annotationSelectionneeId: currentAnnotSelectedId,
    } = stateRef.current;

    const chart = chartRef.current;
    const series = seriesRef.current;
    if (!chart || !series) return;

    // 0️⃣ Dessin dynamique et unifié de TOUS les indicateurs modulaires en scripts
    // 🚀 Fenêtre locale de 400 bougies pour éviter de cloner 30 000 bougies M15 à chaque rafraîchissement du canvas
    const debutFenetreRendu = Math.max(0, currentIndex - 400 + 1);
    const bougiesVisibles = currentData.slice(debutFenetreRendu, currentIndex + 1);
    if (currentScriptsResults && currentScriptsResults.length > 0) {
      for (const item of currentScriptsResults) {
        try {
          let resultatADessiner = item.resultat;
          // Si c'est l'orchestrateur SMC et que des profondeurs ZigZag ont été modifiées par setup en temps réel
          if (
            resultatADessiner?.typeSpecial === 'orchestrateur-smc' &&
            currentProfondeursPerso &&
            Object.keys(currentProfondeursPerso).length > 0
          ) {
            const primitivesOrig = resultatADessiner.primitives || {};
            const lignesMaj = (primitivesOrig.lignes || []).map((l) => {
              const setupMod = currentSetupsSMC.find(
                (s) =>
                  currentProfondeursPerso[s.id] !== undefined &&
                  l.id === `orchestre-tp-${s.indexDoji}` &&
                  s.prixTP !== undefined
              );
              if (setupMod && setupMod.prixTP !== undefined) {
                return {
                  ...l,
                  prix: setupMod.prixTP,
                  couleur: '#F59E0B',
                  label: `🧪 TP (${setupMod.ratioRR}R | Prof:${setupMod.profondeurZigZagPersonnalisee})`,
                };
              }
              return l;
            });

            resultatADessiner = {
              ...resultatADessiner,
              donnees: {
                ...(resultatADessiner.donnees as any),
                setups: currentSetupsSMC,
              },
              primitives: {
                ...primitivesOrig,
                lignes: lignesMaj,
              },
            };
          }

          dessinerResultatIndicateur(
            ctx,
            resultatADessiner,
            item.script,
            chart,
            series,
            bougiesVisibles
          );
        } catch (err) {
          console.warn(`⚠️ [BacktestChart] Erreur de tracé pour ${item.script.nom}:`, err);
        }
      }
    }

    // 0️⃣.bis Surbrillance temporaire haute fidélité du Setup SMC inspecté en diagnostic
    // Utilise le setup simulé en priorité s'il y a une expérimentation active par le trader
    const setupADessiner = currentSimulatedSetup || currentSMCSetup;
    if (setupADessiner && currentSurbrillance) {
      try {
        dessinerSurbrillanceDiagnosticSMC(
          ctx,
          setupADessiner,
          chart,
          series,
          bougiesVisibles
        );
      } catch (err) {
        console.warn('⚠️ [BacktestChart] Erreur de tracé surbrillance SMC:', err);
      }
    }

    // 0️⃣.ter Surbrillance temporaire du Setup Sandbox Doji Shved inspecté en diagnostic
    const currentSandboxSetup = stateRef.current.setupSandboxDiagnostic;
    const currentSelectedZoneId = stateRef.current.zoneSandboxSelectionneeId;
    if (currentSandboxSetup && currentSurbrillance) {
      try {
        dessinerSurbrillanceDiagnosticSandbox(
          ctx,
          currentSandboxSetup,
          chart,
          series,
          bougiesVisibles,
          currentSelectedZoneId
        );
      } catch (err) {
        console.warn('⚠️ [BacktestChart] Erreur de tracé surbrillance Sandbox:', err);
      }
    }

    // 1️⃣ Dessin des positions canvas (Long/Short custom)
    for (const pos of currentPositions) {
      dessinerPositionCanvas(ctx, chart, series, pos, selectedId === pos.id, currentData);
    }

    // 1️⃣.bis Dessin des Annotations Vérité Terrain (Overmitigation, Ligne Départ, Purge/BOS, Aimant TP)
    if (currentAnnotations && currentAnnotations.length > 0) {
      for (const annot of currentAnnotations) {
        const cfgAnnot = CONFIG_ANNOTATIONS_MANUELLES[annot.type];
        if (!cfgAnnot) continue;
        const estSelectionnee = annot.id === currentAnnotSelectedId;

        const x1 = convertirTempsAnnotationEnPixelX(annot.tempsDebut, chart, currentData, currentIndex);
        const x2 = convertirTempsAnnotationEnPixelX(annot.tempsFin, chart, currentData, currentIndex);
        const yHaut = series.priceToCoordinate(annot.prixHaut);
        const yBas = series.priceToCoordinate(annot.prixBas);
        if (x1 === null || yHaut === null || yBas === null) continue;

        ctx.save();
        if (annot.forme === 'rectangle') {
          const xGauche = Math.min(x1, x2 ?? x1);
          const xDroite = Math.max(x1, x2 ?? x1);
          // Garde une largeur minimale visible quand une boîte H1 est affichée sur H4
          const largeur = Math.max(10, xDroite - xGauche);
          const yTop = Math.min(yHaut, yBas);
          const hauteur = Math.max(8, Math.abs(yBas - yHaut));

          ctx.fillStyle = cfgAnnot.couleurFond;
          ctx.fillRect(xGauche, yTop, largeur, hauteur);

          ctx.strokeStyle = estSelectionnee ? '#ffffff' : cfgAnnot.couleurBordure;
          ctx.lineWidth = estSelectionnee ? 3 : 2;
          ctx.strokeRect(xGauche, yTop, largeur, hauteur);

          if (estSelectionnee) {
            ctx.strokeStyle = cfgAnnot.couleurBordure;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(xGauche - 3, yTop - 3, largeur + 6, hauteur + 6);
            ctx.setLineDash([]);

            // Poignées tactiles rondes aux deux coins opposés pour réajuster au doigt
            const coins = [
              { x: xGauche, y: yTop },
              { x: xGauche + largeur, y: yTop + hauteur },
            ];
            for (const coin of coins) {
              ctx.beginPath();
              ctx.arc(coin.x, coin.y, 7.5, 0, Math.PI * 2);
              ctx.fillStyle = '#ffffff';
              ctx.fill();
              ctx.lineWidth = 2.5;
              ctx.strokeStyle = cfgAnnot.couleurBordure;
              ctx.stroke();
            }
          }

          // Étiquette compacte au-dessus du coin supérieur gauche (+ note courte si renseignée)
          const extraitNote = annot.note?.trim() ? ` — ${annot.note.trim().slice(0, 24)}` : '';
          const texteBadge = `${cfgAnnot.icone} ${cfgAnnot.labelCourt} [${annot.timeframe}]${extraitNote}`;
          ctx.font = 'bold 10px Inter, system-ui, sans-serif';
          const textW = ctx.measureText(texteBadge).width;
          const badgeY = Math.max(16, yTop - 4);
          ctx.fillStyle = cfgAnnot.couleurBordure;
          ctx.fillRect(xGauche, badgeY - 13, textW + 10, 14);
          ctx.fillStyle = '#0f172a';
          ctx.fillText(texteBadge, xGauche + 5, badgeY - 3);
        } else {
          // Point Clé Structure ou Aimant TP : point + ligne horizontale de repère
          const yNiveau = (yHaut + yBas) * 0.5;
          const xFinLigne = Math.min(canvas.width - 12, x1 + 170);

          ctx.strokeStyle = cfgAnnot.couleurBordure;
          ctx.lineWidth = estSelectionnee ? 2.5 : 1.75;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(x1, yNiveau);
          ctx.lineTo(xFinLigne, yNiveau);
          ctx.stroke();
          ctx.setLineDash([]);

          if (estSelectionnee) {
            ctx.beginPath();
            ctx.arc(x1, yNiveau, 13, 0, Math.PI * 2);
            ctx.strokeStyle = cfgAnnot.couleurBordure;
            ctx.lineWidth = 1.5;
            ctx.setLineDash([3, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
          }

          ctx.beginPath();
          ctx.arc(x1, yNiveau, estSelectionnee ? 8.5 : 5.5, 0, Math.PI * 2);
          ctx.fillStyle = estSelectionnee ? '#ffffff' : cfgAnnot.couleurBordure;
          ctx.fill();
          ctx.strokeStyle = estSelectionnee ? cfgAnnot.couleurBordure : '#ffffff';
          ctx.lineWidth = estSelectionnee ? 2.5 : 1.5;
          ctx.stroke();

          const extraitNote = annot.note?.trim() ? ` — ${annot.note.trim().slice(0, 24)}` : '';
          const texteBadge = `${cfgAnnot.icone} ${cfgAnnot.labelCourt} [${annot.timeframe}]${extraitNote}`;
          ctx.font = 'bold 10px Inter, system-ui, sans-serif';
          const textW = ctx.measureText(texteBadge).width;
          const badgeX = Math.min(canvas.width - textW - 14, x1 + 10);
          const badgeY = Math.max(16, yNiveau - 7);
          ctx.fillStyle = cfgAnnot.couleurBordure;
          ctx.fillRect(badgeX, badgeY - 12, textW + 10, 14);
          ctx.fillStyle = '#0f172a';
          ctx.fillText(texteBadge, badgeX + 5, badgeY - 2);
        }
        ctx.restore();
      }
    }

    // 2️⃣ Ombrage dynamique P&L de la position active du store (uniquement si déclenchée !)
    if (currentPos && currentPos.estDeclenchee && currentIndex < currentData.length) {
      const bougieActuelle = currentData[currentIndex];
      if (bougieActuelle) {
        const xEntry = chart.timeScale().timeToCoordinate(currentPos.dateEntree as Time);
        const xCurrent = chart.timeScale().timeToCoordinate(bougieActuelle.time as Time);
        const yEntry = series.priceToCoordinate(currentPos.prixEntree);
        const yCurrent = series.priceToCoordinate(bougieActuelle.close);

        if (xEntry !== null && xCurrent !== null && yEntry !== null && yCurrent !== null) {
          const x = Math.min(xEntry, xCurrent);
          const width = Math.abs(xCurrent - xEntry);
          const y = Math.min(yEntry, yCurrent);
          const hBox = Math.abs(yCurrent - yEntry);
          const estProfit = currentPos.direction === 'long' ? yCurrent < yEntry : yCurrent > yEntry;

          ctx.save();
          ctx.fillStyle = estProfit ? 'rgba(38, 166, 154, 0.18)' : 'rgba(239, 83, 80, 0.18)';
          ctx.fillRect(x, y, width, hBox);
          ctx.strokeStyle = estProfit ? '#26a69a' : '#ef5350';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(xCurrent, yEntry);
          ctx.lineTo(xCurrent, yCurrent);
          ctx.stroke();

          const pnlPct = currentPos.direction === 'long'
            ? ((bougieActuelle.close - currentPos.prixEntree) / currentPos.prixEntree) * 100
            : ((currentPos.prixEntree - bougieActuelle.close) / currentPos.prixEntree) * 100;

          ctx.fillStyle = estProfit ? '#26a69a' : '#ef5350';
          ctx.font = 'bold 10px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(
            `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(2)}%`,
            xCurrent,
            Math.min(yEntry, yCurrent) - 6
          );
          ctx.restore();
        }
      }
    }

    // 3️⃣ Prévisualisation outil en cours de tracé + Loupe de prix tactile au-dessus du doigt
    const config = currentTool ? CONFIG_OUTILS[currentTool] : null;
    const ancres = ancresEnCoursRef.current;
    const souris = sourisPixelRef.current;
    const typeAnnotEnCours = outilIdVersTypeAnnotation(currentTool);

    if (config && souris && typeAnnotEnCours) {
      const cfgAnnotPreview = CONFIG_ANNOTATIONS_MANUELLES[typeAnnotEnCours];
      const prixCur = series.coordinateToPrice(souris.y);
      ctx.save();
      // Croix fine de visée pour bien voir la bougie même quand le doigt est posé
      ctx.strokeStyle = cfgAnnotPreview.couleurBordure;
      ctx.lineWidth = 1;
      ctx.globalAlpha = 0.45;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(souris.x, 0);
      ctx.lineTo(souris.x, canvas.height);
      ctx.moveTo(0, souris.y);
      ctx.lineTo(canvas.width, souris.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Bulle de prix décalée de 48px au-dessus du doigt (lisible sur smartphone)
      if (prixCur !== null && Number.isFinite(prixCur)) {
        const labelLoupe = `${cfgAnnotPreview.icone} ${prixCur.toFixed(5)}`;
        ctx.font = 'bold 11px Inter, system-ui, sans-serif';
        const wLoupe = ctx.measureText(labelLoupe).width + 14;
        const xLoupe = Math.max(6, Math.min(canvas.width - wLoupe - 6, souris.x - wLoupe / 2));
        const yLoupe = Math.max(8, souris.y - 48);
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = cfgAnnotPreview.couleurBordure;
        ctx.lineWidth = 1.5;
        ctx.fillRect(xLoupe, yLoupe, wLoupe, 22);
        ctx.strokeRect(xLoupe, yLoupe, wLoupe, 22);
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(labelLoupe, xLoupe + 7, yLoupe + 11);
      }
      ctx.restore();
    }

    if (config && ancres.length > 0 && souris) {
      const couleur = config.couleurPreview;
      ctx.save();
      ctx.strokeStyle = couleur;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.globalAlpha = 0.8;

      ancres.forEach((ancre) => {
        ctx.beginPath();
        ctx.arc(ancre.px, ancre.py, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = couleur;
        ctx.fill();
      });

      if (ancres.length >= 1) {
        const derniere = ancres[ancres.length - 1];
        const typeAnnotPreview = outilIdVersTypeAnnotation(currentTool);
        const estRectAnnotation = typeAnnotPreview
          ? CONFIG_ANNOTATIONS_MANUELLES[typeAnnotPreview].forme === 'rectangle'
          : false;
        if (estRectAnnotation) {
          // Prévisualisation directe du rectangle d'annotation en cours de tracé
          const x = Math.min(derniere.px, souris.x);
          const y = Math.min(derniere.py, souris.y);
          const w = Math.abs(souris.x - derniere.px);
          const h = Math.abs(souris.y - derniere.py);
          ctx.fillStyle = couleur;
          ctx.globalAlpha = 0.16;
          ctx.fillRect(x, y, w, h);
          ctx.globalAlpha = 0.9;
          ctx.strokeRect(x, y, w, h);
        } else {
          ctx.beginPath();
          ctx.moveTo(derniere.px, derniere.py);
          ctx.lineTo(souris.x, souris.y);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }, []);

  // Coalesce les demandes de redessin du canvas overlay dans une seule frame (max 60 FPS)
  // Exemple : planifierRedessinOverlay();
  const planifierRedessinOverlay = useCallback(() => {
    redessinerOverlayRef.current = redessinerOverlay;
    if (rafOverlayRef.current !== null) return;
    rafOverlayRef.current = requestAnimationFrame(() => {
      rafOverlayRef.current = null;
      redessinerOverlay();
    });
  }, [redessinerOverlay]);

  // 🔍 Index du setup actuellement inspecté dans la liste globale
  const indexSetupActuel = useMemo(() => {
    if (!setupSMCDiagnostic) return -1;
    return setupsSMCListe.findIndex((s) => s.id === setupSMCDiagnostic.id);
  }, [setupSMCDiagnostic, setupsSMCListe]);

  // ◀ Passer au setup SMC précédent
  const passerAuSetupPrecedent = useCallback(() => {
    if (setupsSMCListe.length === 0) return;
    const nouvelIndex = indexSetupActuel > 0 ? indexSetupActuel - 1 : setupsSMCListe.length - 1;
    const s = setupsSMCListe[nouvelIndex];
    setSetupSMCDiagnostic(s);
    setSurbrillanceSMCActive(true);
    requestAnimationFrame(() => redessinerOverlay());
  }, [indexSetupActuel, setupsSMCListe, redessinerOverlay]);

  // ▶ Passer au setup SMC suivant
  const passerAuSetupSuivant = useCallback(() => {
    if (setupsSMCListe.length === 0) return;
    const nouvelIndex = indexSetupActuel >= 0 && indexSetupActuel < setupsSMCListe.length - 1 ? indexSetupActuel + 1 : 0;
    const s = setupsSMCListe[nouvelIndex];
    setSetupSMCDiagnostic(s);
    setSurbrillanceSMCActive(true);
    requestAnimationFrame(() => redessinerOverlay());
  }, [indexSetupActuel, setupsSMCListe, redessinerOverlay]);

  // 🔍 Synchronisation automatique quand l'outil 'inspect-setup' est activé via la barre d'outils
  useEffect(() => {
    if (activeTool === 'inspect-setup') {
      if (setupsSMCListe.length > 0) {
        // Sélectionne le setup le plus proche de la position actuelle du replay, ou le dernier
        const setupCible = [...setupsSMCListe].sort((a, b) => {
          return Math.abs(a.indexDoji - indexCourant) - Math.abs(b.indexDoji - indexCourant);
        })[0] || setupsSMCListe[setupsSMCListe.length - 1];

        setSetupSMCDiagnostic(setupCible);
        setSurbrillanceSMCActive(true);
        requestAnimationFrame(() => redessinerOverlay());
        useUIStore.getState().addToast(
          `🔍 Setup SMC #${setupCible.indexDoji} (${setupCible.type}) inspecté sur le graphique`,
          'info'
        );
      } else {
        useUIStore.getState().addToast(
          '🔍 Aucun setup SMC détecté pour l\'instant',
          'info'
        );
      }
    } else if (activeTool === null && setupSMCDiagnostic && !surbrillanceSMCActive) {
      setSetupSMCDiagnostic(null);
    }
  }, [activeTool, setupsSMCListe, indexCourant, redessinerOverlay]);

  /**
   * Dessine une position custom (Long/Short) sur le canvas overlay.
   * - Zone de perte rouge (Entrée → SL)
   * - Zone de gain verte (Entrée → TP)
   * - Ligne horizontale d'entrée bleue
   * - Ligne horizontale SL rouge pointillée
   * - Ligne horizontale TP verte pointillée
   * - Ligne verticale jaune (durée estimée)
   * - Labels avec les prix
   */
  const dessinerPositionCanvas = (
    ctx: CanvasRenderingContext2D,
    chart: IChartApi,
    series: ISeriesApi<any>,
    pos: PositionCanvas,
    estSelectionnee: boolean,
    data: typeof donneesCompletes
  ) => {
    const bougieEntree = data[pos.indexEntree];
    if (!bougieEntree) return;

    const xStart = chart.timeScale().logicalToCoordinate(pos.indexEntree as any);
    const yEntry = series.priceToCoordinate(pos.prixEntree);
    const ySL = series.priceToCoordinate(pos.prixSL);
    const yTP = series.priceToCoordinate(pos.prixTP);

    if (xStart === null || yEntry === null || ySL === null || yTP === null) return;

    // Déterminer la largeur en pixels d'une bougie à l'écran
    let largeurBougie = 6;
    const currentIndex = stateRef.current.indexCourant;
    if (currentIndex > 0) {
      const xCur = chart.timeScale().logicalToCoordinate(currentIndex as any);
      const xPrev = chart.timeScale().logicalToCoordinate((currentIndex - 1) as any);
      if (xCur !== null && xPrev !== null) {
        largeurBougie = Math.abs(xCur - xPrev);
      }
    }

    // Calculer la coordonnée de fin de la boîte de trade (violette)
    const xEnd = xStart + (pos.dureeEstimeeLargeur || 30) * largeurBougie;

    // Calculer la coordonnée de la ligne de durée/délai estimée (jaune)
    const xDuration = xStart + (pos.dureeEstimeeBougies || 12) * largeurBougie;

    const largeur = Math.max(0, xEnd - xStart);

    ctx.save();

    // Zone SL (rouge)
    ctx.fillStyle = 'rgba(239, 83, 80, 0.12)';
    const yZoneSL = Math.min(yEntry, ySL);
    const hZoneSL = Math.abs(ySL - yEntry);
    ctx.fillRect(xStart, yZoneSL, largeur, hZoneSL);

    // Zone TP (verte)
    ctx.fillStyle = 'rgba(38, 166, 154, 0.12)';
    const yZoneTP = Math.min(yEntry, yTP);
    const hZoneTP = Math.abs(yTP - yEntry);
    ctx.fillRect(xStart, yZoneTP, largeur, hZoneTP);

    // Ligne d'entrée (bleue, pleine)
    ctx.strokeStyle = '#2196F3';
    ctx.lineWidth = estSelectionnee ? 2.5 : 1.8;
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(xStart, yEntry);
    ctx.lineTo(xEnd, yEntry);
    ctx.stroke();

    // Ligne SL (rouge, pointillée)
    ctx.strokeStyle = '#ef5350';
    ctx.lineWidth = estSelectionnee ? 2 : 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(xStart, ySL);
    ctx.lineTo(xEnd, ySL);
    ctx.stroke();

    // Ligne TP (verte, pointillée)
    ctx.strokeStyle = '#26a69a';
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(xStart, yTP);
    ctx.lineTo(xEnd, yTP);
    ctx.stroke();

    ctx.setLineDash([]);

    // Ligne verticale de durée estimée (jaune pointillée)
    if (pos.dureeEstimeeBougies !== undefined) {
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(xDuration, yZoneTP);
      ctx.lineTo(xDuration, Math.max(yZoneSL + hZoneSL, ySL));
      ctx.stroke();
      ctx.setLineDash([]);

      // Label durée estimée jaune
      ctx.fillStyle = '#f59e0b';
      ctx.font = 'bold 9px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      const labelDuree = pos.dureeEstimeeHeures !== undefined
        ? `⏱ ${pos.dureeEstimeeHeures}h (${pos.dureeEstimeeBougies}b)`
        : `⏱ ${pos.dureeEstimeeBougies}b`;
      ctx.fillText(labelDuree, xDuration, yZoneTP - 8);
    }

    // Labels de prix
    const xLabel = xEnd + 6;
    ctx.font = '10px Inter, system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = '#2196F3';
    ctx.fillText(`Entrée: ${pos.prixEntree.toFixed(4)}`, xLabel, yEntry);

    ctx.fillStyle = '#ef5350';
    const riskPct = Math.abs((pos.prixSL - pos.prixEntree) / pos.prixEntree * 100).toFixed(2);
    ctx.fillText(`SL: ${pos.prixSL.toFixed(4)} (${riskPct}%)`, xLabel, ySL);

    ctx.fillStyle = '#26a69a';
    const rewardPct = Math.abs((pos.prixTP - pos.prixEntree) / pos.prixEntree * 100).toFixed(2);
    const risk = Math.abs(pos.prixSL - pos.prixEntree);
    const reward = Math.abs(pos.prixTP - pos.prixEntree);
    const rr = risk > 0 ? (reward / risk).toFixed(1) : '—';
    ctx.fillText(`TP: ${pos.prixTP.toFixed(4)} (+${rewardPct}%) | R:R 1:${rr}`, xLabel, yTP);

    // Tag LONG/SHORT et état de déclenchement
    const posActive = stateRef.current.positionActive;
    const estMissed = posActive?.resultat === 'missed';
    const estEnAttente = posActive && !posActive.estDeclenchee && !posActive.estCloturee;

    let texteTag = pos.direction === 'long' ? '▲ LONG' : '▼ SHORT';
    let couleurTag = pos.direction === 'long' ? '#26a69a' : '#ef5350';

    if (estMissed) {
      texteTag += ' ∅ POSITION MANQUÉE (MISSED)';
      couleurTag = '#f59e0b';
    } else if (estEnAttente) {
      texteTag += ' (⏳ EN ATTENTE)';
      couleurTag = '#f59e0b';
    }

    ctx.fillStyle = couleurTag;
    ctx.font = 'bold 11px Inter, system-ui, sans-serif';
    ctx.fillText(texteTag, xStart + 6, yEntry - 14);

    // Poignées de sélection (les 6 ancres interactives)
    if (estSelectionnee) {
      // Déterminer la largeur en pixels d'une bougie à l'écran
      let largeurBougie = 6;
      const currentIndex = stateRef.current.indexCourant;
      if (currentIndex > 0) {
        const xCur = chart.timeScale().timeToCoordinate(data[currentIndex].time as Time);
        const xPrev = chart.timeScale().timeToCoordinate(data[currentIndex - 1].time as Time);
        if (xCur !== null && xPrev !== null) {
          largeurBougie = Math.abs(xCur - xPrev);
        }
      }

      const widthPx = (pos.dureeEstimeeLargeur || 30) * largeurBougie;
      const durationPx = (pos.dureeEstimeeBougies || 12) * largeurBougie;

      ctx.save();
      ctx.lineWidth = 1.5;

      // 0, 1, 2 : Entrée, SL, TP (Blanc avec bordure bleue)
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2196F3';
      [[xStart, yEntry], [xStart, ySL], [xStart, yTP]].forEach(([x, y]) => {
        ctx.beginPath();
        ctx.arc(x, y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      // 3 : Largeur (Violet / Magenta)
      ctx.fillStyle = '#9C27B0';
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(xStart + widthPx, yEntry, 8.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 4 : Ligne de durée / Délai estimé (Jaune / Or)
      ctx.fillStyle = '#FFEB3B';
      ctx.strokeStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(xStart + durationPx, yEntry, 8.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // 5 : Poignée de déplacement (Carré Orange de translation au milieu de l'entrée)
      ctx.fillStyle = '#FF9800';
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath();
      ctx.rect(xStart + widthPx / 2 - 6.75, yEntry - 6.75, 13.5, 13.5);
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  };

  // Helper pour récupérer le nombre de minutes dans une bougie selon l'UT
  const getMinutesParBougie = (tf: string): number => {
    switch (tf) {
      case '1m':
      case 'M1':  return 1;
      case '5m':
      case 'M5':  return 5;
      case '15m':
      case 'M15': return 15;
      case '30m':
      case 'M30': return 30;
      case '1h':
      case 'H1':  return 60;
      case '4h':
      case 'H4':  return 240;
      case '1d':
      case 'D1':  return 1440;
      case '1w':
      case 'W1':  return 10080;
      case '1M':
      case 'Monthly':
      case 'MN':  return 43200;
    }
    return 60;
  };

  // Détecter si on clique sur l'une des 6 poignées (handles) de la position sélectionnée
  const detecterClicPoignee = useCallback((
    px: number,
    py: number,
    pos: PositionCanvas,
    chart: IChartApi,
    series: ISeriesApi<any>,
    data: typeof donneesCompletes
  ): number | null => {
    const bougieEntree = data[pos.indexEntree];
    if (!bougieEntree) return null;

    const xStart = chart.timeScale().logicalToCoordinate(pos.indexEntree as any);
    const yEntry = series.priceToCoordinate(pos.prixEntree);
    const ySL = series.priceToCoordinate(pos.prixSL);
    const yTP = series.priceToCoordinate(pos.prixTP);
    if (xStart === null || yEntry === null || ySL === null || yTP === null) return null;

    // Déterminer la largeur en pixels d'une bougie à l'écran
    let largeurBougie = 6;
    const currentIndex = stateRef.current.indexCourant;
    if (currentIndex > 0) {
      const xCur = chart.timeScale().logicalToCoordinate(currentIndex as any);
      const xPrev = chart.timeScale().logicalToCoordinate((currentIndex - 1) as any);
      if (xCur !== null && xPrev !== null) {
        largeurBougie = Math.abs(xCur - xPrev);
      }
    }

    const widthPx = (pos.dureeEstimeeLargeur || 30) * largeurBougie;
    const durationPx = (pos.dureeEstimeeBougies || 12) * largeurBougie;

    const poignees = [
      { x: xStart, y: yEntry },              // 0 : Entrée
      { x: xStart, y: ySL },                 // 1 : SL
      { x: xStart, y: yTP },                 // 2 : TP
      { x: xStart + widthPx, y: yEntry },    // 3 : Largeur (Violet)
      { x: xStart + durationPx, y: yEntry }, // 4 : Délai (Jaune)
      { x: xStart + widthPx / 2, y: yEntry } // 5 : Déplacement (Orange)
    ];

    const seuilClic = 18; // Rayon de 18px pour une détection tactile et souris très confortable
    for (let i = 0; i < poignees.length; i++) {
      const dist = Math.hypot(px - poignees[i].x, py - poignees[i].y);
      if (dist <= seuilClic) {
        return i;
      }
    }
    return null;
  }, []);

  // ─── Sélection de position canvas par clic ────────────────────────────────────
  const detecterClicPositionCanvas = useCallback((px: number, py: number): string | null => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const data = stateRef.current.donneesCompletes;
    if (!chart || !series) return null;

    for (const pos of stateRef.current.positionsCanvas) {
      const bougieEntree = data[pos.indexEntree];
      if (!bougieEntree) continue;
      const yEntry = series.priceToCoordinate(pos.prixEntree);
      const ySL = series.priceToCoordinate(pos.prixSL);
      const yTP = series.priceToCoordinate(pos.prixTP);
      if (yEntry === null || ySL === null || yTP === null) continue;

      const yMin = Math.min(ySL, yTP) - 5;
      const yMax = Math.max(ySL, yTP) + 5;

      // Vérifier si on clique proche d'une des lignes horizontales
      if (py >= yMin && py <= yMax) {
        const xStart = chart.timeScale().logicalToCoordinate(pos.indexEntree as any);
        if (xStart !== null && px >= xStart - 5) {
          return pos.id;
        }
      }
    }
    return null;
  }, []);

  // ─── Initialisation du graphique (une seule fois) ─────────────────────────────
  useEffect(() => {
    if (!chartContainerRef.current) return;
    console.log('🚀 [BacktestChart] Initialisation du graphique...');

    const couleurs = THEMES[theme] ?? THEMES.dark;

    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: couleurs.background },
        textColor: couleurs.text,
        fontFamily: 'Inter, Trebuchet MS, sans-serif',
        fontSize: 12,
      },
      width: chartContainerRef.current.clientWidth,
      height,
      grid: {
        vertLines: { color: couleurs.grid },
        horzLines: { color: couleurs.grid },
      },
      crosshair: {
        mode: 0, // 0 = CrosshairMode.Normal (le réticule suit le curseur de manière fluide)
        vertLine: { labelBackgroundColor: couleurs.background },
        horzLine: { labelBackgroundColor: couleurs.background },
      },
      rightPriceScale: { borderVisible: false, scaleMargins: { top: 0.1, bottom: 0.1 } },
      timeScale: { borderVisible: false, timeVisible: true, secondsVisible: false },
    });
    chartRef.current = chart;

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#26a69a',
      downColor: '#ef5350',
      borderVisible: false,
      wickUpColor: '#26a69a',
      wickDownColor: '#ef5350',
    });
    seriesRef.current = series;

    const manager = new DrawingManager();
    manager.attach(chart, series as ISeriesApi<any>, chartContainerRef.current);
    managerRef.current = manager;

    const desabonnerSelection = manager.on('drawing:selected', (event: any) => {
      setIdDessinSelectionne(event.drawingId ?? null);
      setPositionSelectionneeId(null); // Désélectionner les positions custom
    });
    const desabonnerDeselection = manager.on('drawing:deselected', () => setIdDessinSelectionne(null));
    const desabonnerSuppression = manager.on('drawing:removed', () => setIdDessinSelectionne(null));

    const gererScale = () => {
      planifierRedessinOverlay();
      planifierMajPastillesEco();
      
      // Détecter si on se rapproche des premières bougies chargées (Logical Index < 30)
      const range = chart.timeScale().getVisibleLogicalRange();
      if (range && range.from < 30 && stateRef.current.donneesCompletes.length > 100) {
        if (scrollRef.current) {
          scrollRef.current();
        }
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(gererScale);

    // Routage tactile (glissement des dessins bibliothèque avec le doigt)
    const conteneur = chartContainerRef.current;
    const gererPointerDownTactile = (e: PointerEvent) => {
      if (stateRef.current.activeTool === null && e.pointerType === 'touch') {
        (manager as any).handleMouseDown(e);
      }
    };
    const gererPointerMoveTactile = (e: PointerEvent) => {
      if (stateRef.current.activeTool === null && e.pointerType === 'touch') {
        (manager as any).handleMouseMove(e);
      }
    };
    const gererPointerUpTactile = (e: PointerEvent) => {
      if (stateRef.current.activeTool === null && e.pointerType === 'touch') {
        (manager as any).handleMouseUp(e);
      }
    };
    conteneur.addEventListener('pointerdown', gererPointerDownTactile, true);
    conteneur.addEventListener('pointermove', gererPointerMoveTactile, true);
    conteneur.addEventListener('pointerup', gererPointerUpTactile, true);

    // Gestionnaire de clic / drag pour nos poignées de position custom (curseur)
    const gererPointerDownCurseur = (e: PointerEvent) => {
      if (stateRef.current.activeTool !== null) return;

      const rect = conteneur.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const currentPositions = stateRef.current.positionsCanvas;
      const selectedId = stateRef.current.positionSelectionneeId;

      if (selectedId) {
        const posSelectionnee = currentPositions.find((p) => p.id === selectedId);
        if (posSelectionnee) {
          const indexPoignee = detecterClicPoignee(px, py, posSelectionnee, chart, series, stateRef.current.donneesCompletes);
          if (indexPoignee !== null) {
            // Démarrer le drag d'ancre !
            setDragAction({
              positionId: posSelectionnee.id,
              ancreIndex: indexPoignee,
              initX: e.clientX,
              initY: e.clientY,
              initPrixEntree: posSelectionnee.prixEntree,
              initPrixSL: posSelectionnee.prixSL,
              initPrixTP: posSelectionnee.prixTP,
              initIndexEntree: posSelectionnee.indexEntree,
              initDureeEstimeeLargeur: posSelectionnee.dureeEstimeeLargeur || 30,
              initDureeEstimeeBougies: posSelectionnee.dureeEstimeeBougies || 12,
            });
            e.preventDefault();
            e.stopPropagation();
            return;
          }
        }
      }

      // Sinon, essayer de sélectionner une position en cliquant sur son corps/lignes
      const idClique = detecterClicPositionCanvas(px, py);
      setPositionSelectionneeId(idClique);
      if (idClique) {
        setIdDessinSelectionne(null);
      }
    };

    const gererPointerMoveCurseur = (e: PointerEvent) => {
      const activeDrag = stateRef.current.dragAction;
      if (!activeDrag) return;

      const rect = conteneur.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const targetPrice = series.coordinateToPrice(py);
      const logical = chart.timeScale().coordinateToLogical(px);
      if (targetPrice === null || logical === null) return;

      const targetIndex = Math.round(logical);
      const data = stateRef.current.donneesCompletes;
      const currentPositions = stateRef.current.positionsCanvas;
      const pos = currentPositions.find(p => p.id === activeDrag.positionId);
      if (!pos) return;

      let updates: Partial<PositionCanvas> = {};

      switch (activeDrag.ancreIndex) {
        case 0: // Entrée
          updates.prixEntree = targetPrice;
          break;
        case 1: // SL
          updates.prixSL = targetPrice;
          break;
        case 2: // TP
          updates.prixTP = targetPrice;
          break;
        case 3: // Largeur
          updates.dureeEstimeeLargeur = Math.max(1, targetIndex - pos.indexEntree);
          break;
        case 4: // Délai
          const deltaIndexDelai = targetIndex - pos.indexEntree;
          const bougiesDelai = Math.max(1, deltaIndexDelai);
          updates.dureeEstimeeBougies = bougiesDelai;
          updates.dureeEstimeeHeures = Number((bougiesDelai * (getMinutesParBougie(timeframe) / 60)).toFixed(2));
          break;
        case 5: // Déplacer tout (Translation)
          const initPrice = series.coordinateToPrice(activeDrag.initY - rect.top);
          if (initPrice !== null) {
            const dyPrice = targetPrice - initPrice;
            updates.prixEntree = activeDrag.initPrixEntree + dyPrice;
            updates.prixSL = activeDrag.initPrixSL + dyPrice;
            updates.prixTP = activeDrag.initPrixTP + dyPrice;
          }
          const initLogical = chart.timeScale().coordinateToLogical(activeDrag.initX - rect.left);
          if (initLogical !== null) {
            const dxIndex = Math.round(logical - initLogical);
            updates.indexEntree = Math.max(0, Math.min(data.length - 1, activeDrag.initIndexEntree + dxIndex));
          }
          break;
      }

      setPositionsCanvas((prev) =>
        prev.map((p) => (p.id === activeDrag.positionId ? { ...p, ...updates } : p))
      );

      // Si c'est la position active, mettre à jour le store Zustand
      if (activeDrag.positionId === 'active-position') {
        const storeUpdates: Partial<PositionSimulee> = {};
        if (updates.prixEntree !== undefined) storeUpdates.prixEntree = updates.prixEntree;
        if (updates.prixSL !== undefined) storeUpdates.stopLoss = updates.prixSL;
        if (updates.prixTP !== undefined) storeUpdates.takeProfit = updates.prixTP;
        if (updates.indexEntree !== undefined) {
          storeUpdates.indexEntree = updates.indexEntree;
          const bougie = data[updates.indexEntree];
          if (bougie) storeUpdates.dateEntree = bougie.time;
        }
        if (updates.dureeEstimeeHeures !== undefined) storeUpdates.dureeEstimeeHeures = updates.dureeEstimeeHeures;
        if (updates.dureeEstimeeBougies !== undefined) storeUpdates.dureeEstimeeBougies = updates.dureeEstimeeBougies;
        if (updates.dureeEstimeeLargeur !== undefined) storeUpdates.dureeEstimeeLargeur = updates.dureeEstimeeLargeur;

        useBacktestStore.getState().modifierPositionActive(storeUpdates);
      }
    };

    const gererPointerUpCurseur = () => {
      setDragAction(null);
    };

    conteneur.addEventListener('pointerdown', gererPointerDownCurseur, true);
    window.addEventListener('pointermove', gererPointerMoveCurseur);
    window.addEventListener('pointerup', gererPointerUpCurseur);

    const observateur = new ResizeObserver(() => {
      if (chartContainerRef.current && chartRef.current) {
        const largeur = chartContainerRef.current.clientWidth;
        const hauteurConteneur = chartContainerRef.current.clientHeight;
        if (largeur > 0 && hauteurConteneur > 80) {
          chartRef.current.applyOptions({ width: largeur, height: hauteurConteneur });
          if (overlayCanvasRef.current) {
            overlayCanvasRef.current.width = largeur;
            overlayCanvasRef.current.height = hauteurConteneur;
          }
        } else if (largeur > 0) {
          chartRef.current.applyOptions({ width: largeur });
          if (overlayCanvasRef.current) overlayCanvasRef.current.width = largeur;
        }
        redessinerOverlay();
        planifierMajPastillesEco();
      }
    });
    observateur.observe(chartContainerRef.current);

    return () => {
      if (rafOverlayRef.current !== null) {
        cancelAnimationFrame(rafOverlayRef.current);
        rafOverlayRef.current = null;
      }
      if (rafEcoRef.current !== null) {
        cancelAnimationFrame(rafEcoRef.current);
        rafEcoRef.current = null;
      }
      desabonnerSelection();
      desabonnerDeselection();
      desabonnerSuppression();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(gererScale);
      conteneur.removeEventListener('pointerdown', gererPointerDownTactile, true);
      conteneur.removeEventListener('pointermove', gererPointerMoveTactile, true);
      conteneur.removeEventListener('pointerup', gererPointerUpTactile, true);
      conteneur.removeEventListener('pointerdown', gererPointerDownCurseur, true);
      window.removeEventListener('pointermove', gererPointerMoveCurseur);
      window.removeEventListener('pointerup', gererPointerUpCurseur);
      manager.detach();
      chart.remove();
      observateur.disconnect();
      chartRef.current = null;
      seriesRef.current = null;
      managerRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Thème
  useEffect(() => {
    if (!chartRef.current) return;
    const couleurs = THEMES[theme];
    chartRef.current.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: couleurs.background },
        textColor: couleurs.text,
      },
      grid: { vertLines: { color: couleurs.grid }, horzLines: { color: couleurs.grid } },
    });
    redessinerOverlay();
  }, [theme, redessinerOverlay]);

  // Hauteur
  useEffect(() => {
    const hauteurEffective =
      chartContainerRef.current && chartContainerRef.current.clientHeight > 80
        ? chartContainerRef.current.clientHeight
        : height;
    if (chartRef.current) chartRef.current.applyOptions({ height: hauteurEffective });
    if (overlayCanvasRef.current) overlayCanvasRef.current.height = hauteurEffective;
    redessinerOverlay();
  }, [height, redessinerOverlay]);

  const dernierActifRef = useRef<string>('');
  const prevDonneesLengthRef = useRef<number>(0);
  const prevDonneesRef = useRef<typeof donneesCompletes | null>(null);
  const prevIndexCourantRef = useRef<number>(-1);

  // Replay sync (optimisé O(1) avec series.update lors de l'avancement bougie par bougie en M15/M1)
  useEffect(() => {
    if (!seriesRef.current || donneesCompletes.length === 0) return;

    const timeScale = chartRef.current?.timeScale();
    const rangeVisuellePrecedente = timeScale ? timeScale.getVisibleLogicalRange() : null;

    const memeReferenceDonnees = prevDonneesRef.current === donneesCompletes;
    const estAvancementSimpleUneBougie =
      memeReferenceDonnees &&
      indexCourant === prevIndexCourantRef.current + 1 &&
      indexCourant >= 0 &&
      indexCourant < donneesCompletes.length;

    if (estAvancementSimpleUneBougie) {
      // 🚀 Mise à jour incrémentale O(1) (~0.05 ms) au lieu de retrier et réinjecter 30 000 bougies M15 à chaque tic !
      const nouvelleBougie = donneesCompletes[indexCourant];
      if (nouvelleBougie) {
        seriesRef.current.update(nouvelleBougie as any);
      }
    } else {
      // Changement de timeframe, chargement initial ou saut/découpe dans le replay :
      // donneesCompletes est déjà trié et dédupliqué par le store (évite copie + tri redondant sur 75 000 bougies)
      const donneesVisibles = donneesCompletes.slice(0, indexCourant + 1) as any;
      seriesRef.current.setData(donneesVisibles);
    }

    // Mémorise l'index précédent AVANT mise à jour pour détecter un vrai saut Replay (◀ / ▶)
    const prevIdxAvant = prevIndexCourantRef.current;
    prevDonneesRef.current = donneesCompletes;
    prevIndexCourantRef.current = indexCourant;

    if (chartRef.current && timeScale) {
      const actifActuel = useBacktestStore.getState().actif;
      const estPremierChargementActif = dernierActifRef.current !== actifActuel;
      const decalage = donneesCompletes.length - prevDonneesLengthRef.current;
      const estSautIndex =
        (prevIdxAvant >= 0 && Math.abs(indexCourant - prevIdxAvant) > 2) ||
        (!memeReferenceDonnees && decalage <= 0);

      if (estPremierChargementActif) {
        dernierActifRef.current = actifActuel;
        chartRef.current.priceScale('right').applyOptions({ autoScale: true });
        timeScale.scrollToPosition(15, false);
      } else if (estEnLecture) {
        timeScale.scrollToPosition(15, false);
      } else if (rangeVisuellePrecedente && decalage > 0) {
        // En cas d'injection de données plus anciennes (défilement infini vers le passé)
        // La longueur du tableau augmente. Nous décalons le scroll logique pour conserver
        // les mêmes bougies affichées à l'écran sans aucun sursaut visuel.
        timeScale.setVisibleLogicalRange({
          from: rangeVisuellePrecedente.from + decalage,
          to: rangeVisuellePrecedente.to + decalage,
        });
      } else if (estSautIndex) {
        // Saut direct vers un autre trade / découpe Replay : recadrage immédiat et synchrone
        // après setData pour éviter de tomber sur une zone vide ou une ancienne échelle de prix.
        appliquerCadrageSurIndex(indexCourant);
      }
    }

    prevDonneesLengthRef.current = donneesCompletes.length;

    // Rafraîchir l'overlay dans la même frame coalescée après le rendu de la série
    planifierRedessinOverlay();
  }, [donneesCompletes, indexCourant, estEnLecture, appliquerCadrageSurIndex, planifierRedessinOverlay]);

  // Désactive temporairement le défilement et le zoom du graphique de Lightweight Charts
  // pendant qu'une poignée de position custom est en train d'être déplacée (dragAction actif).
  // Cela évite que le graphique ne bouge en arrière-plan en même temps que le doigt de l'utilisateur sur tablette.
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (dragAction !== null) {
      console.log('🔒 [BacktestChart] Désactivation du scroll graphique pour modification de position');
      chart.applyOptions({
        handleScroll: false,
        handleScale: false,
      });
    } else {
      console.log('🔓 [BacktestChart] Réactivation du scroll graphique');
      chart.applyOptions({
        handleScroll: true,
        handleScale: true,
      });
    }
  }, [dragAction]);



  // ─── Duplication et édition de texte sur le graphique ────────────────────────
  const dupliquerDessinSelectionne = useCallback(() => {
    if (!managerRef.current && !positionSelectionneeId) return;

    // 1. Duplication d'une position canvas (Short / Long custom)
    if (positionSelectionneeId) {
      const posOriginale = positionsCanvas.find((p) => p.id === positionSelectionneeId);
      if (posOriginale) {
        const nouvellePos: PositionCanvas = {
          ...posOriginale,
          id: `pos-${Date.now()}`,
          indexEntree: posOriginale.indexEntree + 2, // Légèrement décalée de 2 bougies
          prixEntree: posOriginale.prixEntree * 1.0005,
          prixSL: posOriginale.prixSL * 1.0005,
          prixTP: posOriginale.prixTP * 1.0005,
        };
        setPositionsCanvas((prev) => [...prev, nouvellePos]);
        setPositionSelectionneeId(nouvellePos.id);
        useUIStore.getState().addToast('Position dupliquée !', 'success');
        redessinerOverlay();
        return;
      }
    }

    // 2. Duplication d'un dessin de bibliothèque (TextAnnotation, TrendLine, Rectangle...)
    if (idDessinSelectionne && managerRef.current) {
      const manager = managerRef.current as any;
      const listDrawings: any[] = manager._drawings ? Array.from(manager._drawings.values()) : [];
      const dessinOrigine = listDrawings.find((d) => d.id === idDessinSelectionne || d._id === idDessinSelectionne);

      if (dessinOrigine) {
        const typeOutil = dessinOrigine.type;
        const ancresOriginelles = dessinOrigine.anchors || dessinOrigine._anchors || [];

        // Décaler légèrement la hauteur/prix de l'ancre pour rendre la duplication directement saisissable
        const nouvellesAncres = ancresOriginelles.map((a: any) => ({
          time: a.time,
          price: typeof a.price === 'number' ? a.price * 1.0008 : a.price,
        }));

        const newId = `${typeOutil}-${Date.now()}`;
        const optionsExtra: any = {};

        if (typeOutil === 'text-annotation' && typeof dessinOrigine.getText === 'function') {
          optionsExtra.text = dessinOrigine.getText();
        }

        const cloneDessin = getToolRegistry().createDrawing(
          typeOutil,
          newId,
          nouvellesAncres,
          dessinOrigine.style || {},
          optionsExtra
        );

        if (cloneDessin) {
          manager.addDrawing(cloneDessin);
          setIdDessinSelectionne(newId);
          useUIStore.getState().addToast('Élément dupliqué avec succès !', 'success');
          redessinerOverlay();
        }
      }
    }
  }, [idDessinSelectionne, positionSelectionneeId, positionsCanvas, redessinerOverlay]);

  const editerTexteSelectionne = useCallback(() => {
    if (!idDessinSelectionne || !managerRef.current) return;
    const manager = managerRef.current as any;
    const listDrawings: any[] = manager._drawings ? Array.from(manager._drawings.values()) : [];
    const dessinOrigine = listDrawings.find((d) => d.id === idDessinSelectionne || d._id === idDessinSelectionne);

    if (dessinOrigine && typeof dessinOrigine.setText === 'function') {
      const texteActuel = dessinOrigine.getText ? dessinOrigine.getText() : '';
      const nouveauTexte = window.prompt('Modifier le texte :', texteActuel);
      if (nouveauTexte !== null && nouveauTexte.trim()) {
        dessinOrigine.setText(nouveauTexte.trim());
        redessinerOverlay();
        useUIStore.getState().addToast('Texte mis à jour !', 'success');
      }
    }
  }, [idDessinSelectionne, redessinerOverlay]);

  const estTexteSelectionne = useMemo(() => {
    if (!idDessinSelectionne || !managerRef.current) return false;
    const manager = managerRef.current as any;
    const listDrawings: any[] = manager._drawings ? Array.from(manager._drawings.values()) : [];
    const dessinOrigine = listDrawings.find((d) => d.id === idDessinSelectionne || d._id === idDessinSelectionne);
    return dessinOrigine?.type === 'text-annotation' || typeof dessinOrigine?.setText === 'function';
  }, [idDessinSelectionne]);

  // Clavier : Raccourcis pour Duplication (Ctrl+D / D) et Suppression (Delete)
  useEffect(() => {
    const gererTouche = (e: KeyboardEvent) => {
      // Annulation / Fermeture avec Échap
      if (e.key === 'Escape') {
        if (diagnosticDoji) {
          setDiagnosticDoji(null);
        }
        if (setupSMCDiagnostic) {
          setSetupSMCDiagnostic(null);
        }
      }

      if (activeTool !== null) return;
      if (document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA') return;

      // Duplication : Ctrl+D ou touche 'd' quand un élément est sélectionné
      if ((idDessinSelectionne || positionSelectionneeId) && ((e.ctrlKey && e.key.toLowerCase() === 'd') || e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        dupliquerDessinSelectionne();
        return;
      }

      // Suppression : Delete ou Backspace
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (annotationSelectionneeId) {
          supprimerAnnotationManuelle(annotationSelectionneeId);
        } else if (positionSelectionneeId) {
          setPositionsCanvas((prev) => prev.filter((p) => p.id !== positionSelectionneeId));
          setPositionSelectionneeId(null);
        } else if (idDessinSelectionne) {
          managerRef.current?.removeDrawing(idDessinSelectionne);
          setIdDessinSelectionne(null);
        }
      }
    };
    window.addEventListener('keydown', gererTouche);
    return () => window.removeEventListener('keydown', gererTouche);
  }, [
    activeTool,
    idDessinSelectionne,
    positionSelectionneeId,
    annotationSelectionneeId,
    supprimerAnnotationManuelle,
    dupliquerDessinSelectionne,
  ]);

  // ─── Gestion outil de dessin actif ───────────────────────────────────────────
  useEffect(() => {
    const chart = chartRef.current;
    const series = seriesRef.current;
    const manager = managerRef.current;
    const conteneur = chartContainerRef.current;
    const canvas = overlayCanvasRef.current;

    setEtapeActuelle(0);
    ancresEnCoursRef.current = [];
    sourisPixelRef.current = null;

    if (!activeTool || !chart || !series || !manager || !conteneur || !canvas) {
      if (conteneur) {
        conteneur.style.cursor = '';
        conteneur.style.touchAction = '';
      }
      return;
    }

    const config = CONFIG_OUTILS[activeTool];
    if (!config) return;

    conteneur.style.cursor = 'crosshair';
    conteneur.style.touchAction = 'none';

    const eventToAncre = (event: PointerEvent) => {
      const rect = conteneur.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      
      // Essayer d'abord d'obtenir le temps standard (zone passée/présente)
      let time = chart.timeScale().coordinateToTime(px);
      
      // Si on clique dans la zone future (où les bougies ne sont pas encore affichées),
      // coordinateToTime renvoie null. On utilise coordinateToLogical pour retrouver l'index.
      if (time === null) {
        const logical = chart.timeScale().coordinateToLogical(px);
        if (logical !== null) {
          const targetIndex = Math.round(logical);
          const completes = stateRef.current.donneesCompletes;
          if (targetIndex >= 0 && targetIndex < completes.length) {
            time = completes[targetIndex].time as Time;
          }
        }
      }

      const price = series.coordinateToPrice(py);
      if (time === null || price === null) return null;
      return { time, price, px, py };
    };

    // Finalise l'annotation si toutes les ancres sont prêtes (partagé entre 2-Taps et Glisser-Relâcher mobile)
    const finaliserTracéOutil = (ancresFinales: typeof ancresEnCoursRef.current) => {
      if (estOutilPositionLocal(activeTool)) {
        const direction = activeTool === 'pos-long' ? 'long' as const : 'short' as const;
        const minPB = getMinutesParBougie(timeframe);
        const defBougies = 12;
        const heuresEstim = Number(((defBougies * minPB) / 60).toFixed(2));
        const nouvellePosition: PositionCanvas = {
          id: 'active-position',
          direction,
          prixEntree: ancresFinales[0].price,
          prixSL: ancresFinales[1].price,
          prixTP: ancresFinales[2].price,
          indexEntree: stateRef.current.indexCourant,
          dureeEstimeeLargeur: 30,
          dureeEstimeeBougies: defBougies,
          dureeEstimeeHeures: heuresEstim,
          selected: false,
        };
        setPositionsCanvas((prev) => [...prev.filter((p) => p.id !== 'active-position'), nouvellePosition]);

        const scriptsRes: any[] = stateRef.current.resultatsScriptsActifs || [];
        const smcItem = scriptsRes.find((r: any) => r.script.id === 'script-luxalgo-smc' || r.resultat.typeSpecial === 'luxalgo-smc');
        const swingsItem = scriptsRes.find((r: any) => r.script.id === 'script-protected-swings' || r.resultat.typeSpecial === 'protected-swings');
        const uvpItem = scriptsRes.find((r: any) => r.script.id === 'script-unmitigated-profile' || r.resultat.typeSpecial === 'unmitigated-profile');
        const zzItem = scriptsRes.find((r: any) => r.script.id === 'script-zigzag-smc' || r.resultat.typeSpecial === 'zigzag');

        const snapshotPS = swingsItem?.resultat.donnees
          ? capturerSnapshotProtectedSwings(swingsItem.resultat.donnees as any, stateRef.current.indexCourant)
          : undefined;
        const snapshotUVP = uvpItem?.resultat.donnees
          ? capturerSnapshotUVP(uvpItem.resultat.donnees as any, nouvellePosition.prixEntree)
          : undefined;
        const snapshotZZ = zzItem?.resultat.donnees
          ? capturerSnapshotZigZag(zzItem.resultat.donnees as any, nouvellePosition.prixEntree, stateRef.current.indexCourant)
          : undefined;
        const snapshotSMC = smcItem?.resultat.donnees
          ? capturerSnapshotSMC(smcItem.resultat.donnees as any, nouvellePosition.prixEntree)
          : undefined;

        ouvrirPosition(
          direction,
          nouvellePosition.prixEntree,
          nouvellePosition.prixSL,
          nouvellePosition.prixTP,
          heuresEstim,
          defBougies,
          30,
          snapshotPS,
          snapshotUVP,
          snapshotZZ,
          snapshotSMC
        );
        setPositionSelectionneeId('active-position');
      } else if (outilIdVersTypeAnnotation(activeTool) !== null) {
        const typeAnnot = outilIdVersTypeAnnotation(activeTool)!;
        const cfgAnnot = CONFIG_ANNOTATIONS_MANUELLES[typeAnnot];
        const t0 = normaliserTempsAnnotationEnSecondes(ancresFinales[0].time);
        const t1 = normaliserTempsAnnotationEnSecondes(ancresFinales[ancresFinales.length - 1].time);
        const p0 = ancresFinales[0].price;
        const p1 = ancresFinales[ancresFinales.length - 1].price;

        const nouvelleAnnotation: AnnotationManuelleTrade = {
          id: `annot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: typeAnnot,
          forme: cfgAnnot.forme,
          timeframe,
          tempsDebut: Math.min(t0, t1),
          tempsFin: Math.max(t0, t1),
          prixBas: Math.min(p0, p1),
          prixHaut: Math.max(p0, p1),
          creeLe: new Date().toISOString(),
        };
        ajouterAnnotationManuelle(nouvelleAnnotation);
        useUIStore.getState().addToast(
          `${cfgAnnot.icone} ${cfgAnnot.labelCourt} marqué (${timeframe})`,
          'success'
        );
      } else {
        const ancresLibrairie = ancresFinales.map((a) => ({ time: a.time, price: a.price }));
        const idUnique = `${activeTool}-${Date.now()}`;
        let optionsExtra: any = {};
        if (activeTool === 'text-annotation') {
          const texteSaisi = window.prompt("Entrez le texte à afficher sur le graphique :", "Mon Annotation");
          if (!texteSaisi || !texteSaisi.trim()) {
            ancresEnCoursRef.current = [];
            setEtapeActuelle(0);
            return;
          }
          optionsExtra.text = texteSaisi.trim();
        }
        const dessin = getToolRegistry().createDrawing(activeTool, idUnique, ancresLibrairie, {}, optionsExtra);
        if (dessin) manager.addDrawing(dessin);
      }

      ancresEnCoursRef.current = [];
      setEtapeActuelle(0);
      sourisPixelRef.current = null;
      redessinerOverlay();

      if (onDrawingComplete) {
        onDrawingComplete();
      }
    };

    const estOutilPositionLocal = (outil: string | null) => outil === 'pos-long' || outil === 'pos-short';

    // Double mode tactile pour les zones rectangulaires :
    // si le doigt a glissé >= 20px depuis le 1er coin, on ferme directement la boîte au relâchement !
    const gererRelachement = (event: PointerEvent) => {
      const typeAnnot = outilIdVersTypeAnnotation(activeTool);
      if (!typeAnnot) return;
      const cfgAnnot = CONFIG_ANNOTATIONS_MANUELLES[typeAnnot];
      if (cfgAnnot.forme !== 'rectangle') return;
      if (ancresEnCoursRef.current.length !== 1) return;

      const ancre0 = ancresEnCoursRef.current[0];
      const rect = conteneur.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const distanceGlissement = Math.hypot(px - ancre0.px, py - ancre0.py);

      // En dessous de 20px, on considère un simple tap et on attend le 2e tap tranquillement
      if (distanceGlissement < 20) return;

      const ancreFin = eventToAncre(event);
      if (!ancreFin) return;
      finaliserTracéOutil([ancre0, ancreFin]);
    };

    const gererMouvement = (event: PointerEvent) => {
      const rect = conteneur.getBoundingClientRect();
      sourisPixelRef.current = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      redessinerOverlay();
    };

    const gererClic = (event: PointerEvent) => {
      // ✂️ Si l'outil actif est le découpage du replay
      if (activeTool === 'replay-cut') {
        const rect = conteneur.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const logical = chart.timeScale().coordinateToLogical(px);
        if (logical !== null) {
          const targetIndex = Math.round(logical);
          if (targetIndex >= 0 && targetIndex < stateRef.current.donneesCompletes.length) {
            console.log(`✂️ [BacktestChart] Clic pour couper le replay à l'index ${targetIndex}`);
            useBacktestStore.getState().couperReplayAIndex(targetIndex);
            useUIStore.getState().addToast('Point de départ du backtest repositionné avec succès !', 'success');
          }
        }
        if (onDrawingComplete) {
          onDrawingComplete();
        }
        return;
      }

      // 🎯 Si l'outil actif est la sonde de setup du laboratoire
      if (activeTool === 'setup-probe') {
        const rect = conteneur.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const logical = chart.timeScale().coordinateToLogical(px);
        if (logical !== null) {
          const targetIndex = Math.round(logical);
          const completes = stateRef.current.donneesCompletes;
          if (targetIndex >= 0 && targetIndex < completes.length) {
            console.log(`🎯 [BacktestChart] Sonde posée sur la bougie #${targetIndex}`);
            const paire = useBacktestStore.getState().paireCloud || 'EURUSD';
            const tradeActif = useLaboratoireStore.getState().contexteTradeActif;
            const titre = tradeActif?.titre || `Setup ${paire} (${timeframe})`;
            const noteQualite = tradeActif?.noteQualite || 'A+';

            const fiche = sonderSetupComplet(completes, targetIndex, {
              paire,
              timeframe,
              titre,
              noteQualite,
            });
            useLaboratoireStore.getState().ouvrirInspecteur(fiche);
            useUIStore.getState().addToast(`Setup "${titre}" sondé (${noteQualite}) !`, 'success');
          }
        }
        if (onDrawingComplete) {
          onDrawingComplete();
        }
        return;
      }

      // 🔍 Si l'outil actif est l'inspecteur / diagnostic de setup
      if (activeTool === 'inspect-setup') {
        const rect = conteneur.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        const logical = chart.timeScale().coordinateToLogical(px);
        const clickPrice = series.coordinateToPrice(py);

        // 1️⃣ Si un diagnostic Sandbox est déjà ouvert, le clic peut viser un support/résistance précis dans la plage
        if (stateRef.current.setupSandboxDiagnostic && clickPrice !== null && logical !== null) {
          const currentDiag = stateRef.current.setupSandboxDiagnostic;
          const candidates = currentDiag.toutesZonesCandidates || currentDiag.niveauxShved || [];
          const targetIndex = Math.round(logical);

          if (targetIndex >= currentDiag.indexDebutPlage - 2 && targetIndex <= currentDiag.indexBougie + 2) {
            let zoneTrouvee: ZoneShvedAvecScore | null = null;
            let distMin = Infinity;

            for (const cand of candidates) {
              const yMed = cand.zone.prixMedian;
              const epaisseur = Math.max(0.0005, Math.abs(cand.zone.prixHaut - cand.zone.prixBas) * 1.5);
              const dist = Math.abs(clickPrice - yMed);
              if (dist <= epaisseur && dist < distMin) {
                distMin = dist;
                zoneTrouvee = cand;
              }
            }

            if (zoneTrouvee) {
              console.log(`🔍 [BacktestChart] Clic inspect-setup sur niveau Shved #${zoneTrouvee.zone.id} (${zoneTrouvee.score} pts)`);
              setZoneSandboxSelectionneeId((prev) => prev === zoneTrouvee!.zone.id ? null : zoneTrouvee!.zone.id);
              requestAnimationFrame(() => redessinerOverlay());
              return;
            }
          }
        }

        // 2️⃣ Sélection d'un setup Sandbox ou SMC
        if (logical !== null) {
          const targetIndex = Math.round(logical);

          // A. Vérifier d'abord si la Sandbox est présente et si le clic vise un Doji Sandbox
          if (signauxSandboxListe.length > 0) {
            const sandboxProche = signauxSandboxListe.find((s) => {
              return targetIndex >= s.indexDebutPlage - 1 && targetIndex <= s.indexBougie + 2;
            }) || [...signauxSandboxListe].sort((a, b) => {
              return Math.abs(a.indexBougie - targetIndex) - Math.abs(b.indexBougie - targetIndex);
            }).find((s) => Math.abs(s.indexBougie - targetIndex) <= 4);

            if (sandboxProche) {
              console.log(`🔍 [BacktestChart] Clic inspect-setup sur Doji Sandbox #${sandboxProche.indexBougie}`);
              setSetupSandboxDiagnostic(sandboxProche);
              setZoneSandboxSelectionneeId(null);
              setSetupSMCDiagnostic(null);
              setSetupSMCSimule(null);
              setSurbrillanceSMCActive(true);
              useUIStore.getState().addToast(
                `Diagnostic Sandbox Doji #${sandboxProche.indexBougie} (${sandboxProche.type}) affiché`,
                'info'
              );
              requestAnimationFrame(() => redessinerOverlay());
              return;
            }
          }

          // B. Sinon, vérifier les setups du Chef d'Orchestre SMC
          if (setupsSMCListe.length > 0) {
            const setupLePlusProche = setupsSMCListe.find((s) => {
              const debutSeq = s.indexDoji - 1;
              const finSeq = s.indexSortieTrade
                ? Math.max(s.indexDoji + 3, s.indexSortieTrade)
                : s.indexDoji + 3;
              return targetIndex >= debutSeq - 0.5 && targetIndex <= finSeq + 0.5;
            }) || [...setupsSMCListe].sort((a, b) => {
              return Math.abs(a.indexDoji - targetIndex) - Math.abs(b.indexDoji - targetIndex);
            })[0];

            if (setupLePlusProche) {
              console.log(`🔍 [BacktestChart] Clic inspect-setup sur Setup SMC #${setupLePlusProche.indexDoji}`);
              setSetupSMCDiagnostic(setupLePlusProche);
              setSetupSandboxDiagnostic(null);
              setZoneSandboxSelectionneeId(null);
              setSetupSMCSimule(null);
              setSurbrillanceSMCActive(true);
              useUIStore.getState().addToast(
                `Détails Setup SMC #${setupLePlusProche.indexDoji} (${setupLePlusProche.type}) affichés sur le graphique`,
                'info'
              );
              requestAnimationFrame(() => redessinerOverlay());
              return;
            }
          }
        }
        return;
      }

      const ancre = eventToAncre(event);
      if (!ancre) return;

      const estOutil = activeTool === 'pos-long' || activeTool === 'pos-short';

      // Pour la navigation normale (aucun outil de dessin actif)
      if (!estOutil && activeTool === null) {
        // Clic sur une position canvas existante ?
        const idClique = detecterClicPositionCanvas(ancre.px, ancre.py);
        if (idClique) {
          setPositionSelectionneeId(idClique);
          return;
        }

        const rect = conteneur.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        const logical = chart.timeScale().coordinateToLogical(px);
        const clickPrice = series.coordinateToPrice(py);

        // 1️⃣ Si le diagnostic Sandbox est actif, clic pour inspecter un niveau Shved candidat
        if (stateRef.current.setupSandboxDiagnostic && clickPrice !== null && logical !== null) {
          const currentDiag = stateRef.current.setupSandboxDiagnostic;
          const candidates = currentDiag.toutesZonesCandidates || currentDiag.niveauxShved || [];
          const targetIndex = Math.round(logical);

          if (targetIndex >= currentDiag.indexDebutPlage - 2 && targetIndex <= currentDiag.indexBougie + 2) {
            let zoneTrouvee: ZoneShvedAvecScore | null = null;
            let distMin = Infinity;

            for (const cand of candidates) {
              const yMed = cand.zone.prixMedian;
              const epaisseur = Math.max(0.0005, Math.abs(cand.zone.prixHaut - cand.zone.prixBas) * 1.5);
              const dist = Math.abs(clickPrice - yMed);
              if (dist <= epaisseur && dist < distMin) {
                distMin = dist;
                zoneTrouvee = cand;
              }
            }

            if (zoneTrouvee) {
              console.log(`🔍 [BacktestChart] Clic direct sur niveau Shved #${zoneTrouvee.zone.id}`);
              setZoneSandboxSelectionneeId((prev) => prev === zoneTrouvee!.zone.id ? null : zoneTrouvee!.zone.id);
              requestAnimationFrame(() => redessinerOverlay());
              return;
            }
          }
        }

        // 2️⃣ Clic direct sur un Doji Sandbox
        if (logical !== null) {
          const targetIndex = Math.round(logical);
          const resSandbox = stateRef.current.resultatsScriptsActifs?.find(
            (r: any) => r.script.id === 'script-sandbox-doji-shved-plage' || r.resultat?.typeSpecial === 'sandbox-doji-shved-plage'
          );
          const signauxSandboxDisponibles: SignalSandboxPlage[] = (resSandbox?.resultat?.donnees as any)?.signaux || [];

          const sandboxTrouve = signauxSandboxDisponibles.find((s) => {
            return targetIndex >= s.indexDebutPlage - 1 && targetIndex <= s.indexBougie + 2;
          }) || [...signauxSandboxDisponibles].sort((a, b) => {
            return Math.abs(a.indexBougie - targetIndex) - Math.abs(b.indexBougie - targetIndex);
          }).find((s) => Math.abs(s.indexBougie - targetIndex) <= 3);

          if (sandboxTrouve) {
            console.log(`🔍 [BacktestChart] Clic direct sur Doji Sandbox #${sandboxTrouve.indexBougie}`);
            if (setupSandboxDiagnostic?.indexBougie === sandboxTrouve.indexBougie) {
              setSetupSandboxDiagnostic(null);
              setZoneSandboxSelectionneeId(null);
              setSurbrillanceSMCActive(false);
              useUIStore.getState().addToast('Vue diagnostic masquée', 'info');
            } else {
              setSetupSandboxDiagnostic(sandboxTrouve);
              setZoneSandboxSelectionneeId(null);
              setSetupSMCDiagnostic(null);
              setSetupSMCSimule(null);
              setSurbrillanceSMCActive(true);
              useUIStore.getState().addToast(`Diagnostic Sandbox Doji #${sandboxTrouve.indexBougie} affiché`, 'info');
            }
            requestAnimationFrame(() => redessinerOverlay());
            return;
          }

          // 3️⃣ Clic direct sur n'importe quelle bougie d'un setup SMC
          const resSMC = stateRef.current.resultatsScriptsActifs?.find(
            (r: any) => r.script.id === 'script-orchestrateur-smc' || r.resultat?.typeSpecial === 'orchestrateur-smc'
          );
          const setupsSMCDisponibles: SetupOrchestreSMC[] = (resSMC?.resultat?.donnees as any)?.setups || [];
          
          const setupSMCTrouve = setupsSMCDisponibles.find((s) => {
            const debutSeq = s.indexDoji - 1;
            const finSeq = s.indexSortieTrade
              ? Math.max(s.indexDoji + 3, s.indexSortieTrade)
              : s.indexDoji + 3;
            return targetIndex >= debutSeq - 0.5 && targetIndex <= finSeq + 0.5;
          }) || [...setupsSMCDisponibles].sort((a, b) => {
            return Math.abs(a.indexDoji - targetIndex) - Math.abs(b.indexDoji - targetIndex);
          }).find((s) => Math.abs(s.indexDoji - targetIndex) <= 3);

          if (setupSMCTrouve) {
            console.log(`🔍 [BacktestChart] Clic direct sur Setup SMC #${setupSMCTrouve.indexDoji}`);
            if (setupSMCDiagnostic?.id === setupSMCTrouve.id) {
              setSetupSMCDiagnostic(null);
              setSetupSMCSimule(null);
              setSurbrillanceSMCActive(false);
              useUIStore.getState().addToast('Vue détaillée masquée', 'info');
            } else {
              setSetupSMCDiagnostic(setupSMCTrouve);
              setSetupSandboxDiagnostic(null);
              setZoneSandboxSelectionneeId(null);
              setSetupSMCSimule(null);
              setSurbrillanceSMCActive(true);
              useUIStore.getState().addToast(
                `Détails Setup SMC #${setupSMCTrouve.indexDoji} affichés sur le graphique`,
                'info'
              );
            }
            requestAnimationFrame(() => redessinerOverlay());
            return;
          }
        }
      }

      ancresEnCoursRef.current.push(ancre);
      const nouvelleEtape = ancresEnCoursRef.current.length;
      setEtapeActuelle(nouvelleEtape);

      if (nouvelleEtape >= config.ancres) {
        finaliserTracéOutil(ancresEnCoursRef.current);
      }
    };

    conteneur.addEventListener('pointerdown', gererClic, true);
    conteneur.addEventListener('pointermove', gererMouvement, true);
    conteneur.addEventListener('pointerup', gererRelachement, true);

    return () => {
      conteneur.removeEventListener('pointerdown', gererClic, true);
      conteneur.removeEventListener('pointermove', gererMouvement, true);
      conteneur.removeEventListener('pointerup', gererRelachement, true);
      conteneur.style.cursor = '';
      conteneur.style.touchAction = '';
      ancresEnCoursRef.current = [];
      sourisPixelRef.current = null;
      redessinerOverlay();
    };
  }, [activeTool, detecterClicPositionCanvas, redessinerOverlay, onDrawingComplete]);

  // Gestion du clic & du glissement tactile des poignées d'annotations en mode curseur (null)
  useEffect(() => {
    if (activeTool !== null) return;
    const conteneur = chartContainerRef.current;
    if (!conteneur) return;

    const coordonnéeVersTempsEtPrix = (px: number, py: number) => {
      const chart = chartRef.current;
      const series = seriesRef.current;
      if (!chart || !series) return null;

      let time = chart.timeScale().coordinateToTime(px);
      if (time === null) {
        const logical = chart.timeScale().coordinateToLogical(px);
        if (logical !== null) {
          const targetIndex = Math.round(logical);
          const completes = stateRef.current.donneesCompletes;
          if (targetIndex >= 0 && targetIndex < completes.length) {
            time = completes[targetIndex].time as Time;
          }
        }
      }
      const price = series.coordinateToPrice(py);
      if (time === null || price === null) return null;
      return {
        temps: normaliserTempsAnnotationEnSecondes(time),
        prix: price,
      };
    };

    const gererClicCurseur = (event: PointerEvent) => {
      const rect = conteneur.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const chart = chartRef.current;
      const series = seriesRef.current;

      // 1️⃣ Si une annotation est déjà sélectionnée, vérifie si le doigt attrape une poignée de réajustement (rayon 24px)
      const idDejaSel = stateRef.current.annotationSelectionneeId;
      if (chart && series && idDejaSel) {
        const annotSel = (stateRef.current.annotationsManuelles || []).find((a) => a.id === idDejaSel);
        if (annotSel) {
          const data = stateRef.current.donneesCompletes || [];
          const idxCur = stateRef.current.indexCourant;
          const x1 = convertirTempsAnnotationEnPixelX(annotSel.tempsDebut, chart, data, idxCur);
          const x2 = convertirTempsAnnotationEnPixelX(annotSel.tempsFin, chart, data, idxCur);
          const yH = series.priceToCoordinate(annotSel.prixHaut);
          const yB = series.priceToCoordinate(annotSel.prixBas);

          if (x1 !== null && yH !== null && yB !== null) {
            const rayonPoignee = 24;
            if (annotSel.forme === 'point_niveau') {
              const yNiv = (yH + yB) * 0.5;
              if (Math.hypot(px - x1, py - yNiv) <= rayonPoignee) {
                dragAnnotRef.current = {
                  id: annotSel.id,
                  poignee: 'niveau',
                  tempsFixe: annotSel.tempsDebut,
                  prixFixe: annotSel.prixHaut,
                  pointerId: event.pointerId,
                };
                conteneur.style.touchAction = 'none';
                event.stopPropagation();
                return;
              }
            } else {
              const xG = Math.min(x1, x2 ?? x1);
              const xD = Math.max(xG + 10, Math.max(x1, x2 ?? x1));
              const yT = Math.min(yH, yB);
              const yBot = Math.max(yT + 8, Math.max(yH, yB));

              if (Math.hypot(px - xG, py - yT) <= rayonPoignee) {
                dragAnnotRef.current = {
                  id: annotSel.id,
                  poignee: 'hg',
                  tempsFixe: annotSel.tempsFin,
                  prixFixe: annotSel.prixBas,
                  pointerId: event.pointerId,
                };
                conteneur.style.touchAction = 'none';
                event.stopPropagation();
                return;
              }
              if (Math.hypot(px - xD, py - yBot) <= rayonPoignee) {
                dragAnnotRef.current = {
                  id: annotSel.id,
                  poignee: 'bd',
                  tempsFixe: annotSel.tempsDebut,
                  prixFixe: annotSel.prixHaut,
                  pointerId: event.pointerId,
                };
                conteneur.style.touchAction = 'none';
                event.stopPropagation();
                return;
              }
            }
          }
        }
      }

      const idClique = detecterClicPositionCanvas(px, py);
      setPositionSelectionneeId(idClique);
      if (idClique) {
        setIdDessinSelectionne(null);
        setAnnotationSelectionneeId(null);
        return;
      }

      // 2️⃣ Hit-test élargi (20px) pour sélectionner confortablement une annotation au doigt
      if (chart && series) {
        const annots = stateRef.current.annotationsManuelles || [];
        const data = stateRef.current.donneesCompletes || [];
        const idxCur = stateRef.current.indexCourant;
        let annotTrouvee: string | null = null;

        for (let idxA = annots.length - 1; idxA >= 0; idxA--) {
          const a = annots[idxA];
          const x1 = convertirTempsAnnotationEnPixelX(a.tempsDebut, chart, data, idxCur);
          const x2 = convertirTempsAnnotationEnPixelX(a.tempsFin, chart, data, idxCur);
          const yH = series.priceToCoordinate(a.prixHaut);
          const yB = series.priceToCoordinate(a.prixBas);
          if (x1 === null || yH === null || yB === null) continue;

          if (a.forme === 'point_niveau') {
            const yNiv = (yH + yB) * 0.5;
            const distPoint = Math.hypot(px - x1, py - yNiv);
            const surLigne = px >= x1 - 16 && px <= x1 + 185 && Math.abs(py - yNiv) <= 20;
            if (distPoint <= 24 || surLigne) {
              annotTrouvee = a.id;
              break;
            }
          } else {
            const xG = Math.min(x1, x2 ?? x1) - 12;
            const xD = Math.max(Math.max(x1, x2 ?? x1), xG + 20) + 12;
            const yT = Math.min(yH, yB) - 12;
            const yBot = Math.max(yH, yB) + 12;
            if (px >= xG && px <= xD && py >= yT && py <= yBot) {
              annotTrouvee = a.id;
              break;
            }
          }
        }

        setAnnotationSelectionneeId(annotTrouvee);
        if (annotTrouvee) {
          setIdDessinSelectionne(null);
          return;
        }
      }

      // 3️⃣ Clic direct sur un setup SMC sur le graphique en mode curseur normal
      if (!chart) return;
      const logical = chart.timeScale().coordinateToLogical(px);
      if (logical === null) return;
      const targetIndex = Math.round(logical);
      const setupsDisponibles = stateRef.current.setupsSMCListe || [];
      if (setupsDisponibles.length === 0) return;

      const setupTrouve = setupsDisponibles.find((s) => {
        const debutSeq = s.indexDoji - 1;
        const finSeq = s.indexConfirmation ?? s.indexDoji + 3;
        return targetIndex >= debutSeq - 0.5 && targetIndex <= finSeq + 1.5;
      });

      if (setupTrouve) {
        setSetupSMCDiagnostic(setupTrouve);
        setSetupSandboxDiagnostic(null);
        setZoneSandboxSelectionneeId(null);
        setSetupSMCSimule(null);
        setSurbrillanceSMCActive(true);
      }
    };

    const gererDeplacementPoignee = (event: PointerEvent) => {
      const drag = dragAnnotRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      event.stopPropagation();
      event.preventDefault();

      const rect = conteneur.getBoundingClientRect();
      const pos = coordonnéeVersTempsEtPrix(event.clientX - rect.left, event.clientY - rect.top);
      if (!pos) return;

      if (drag.poignee === 'niveau') {
        modifierAnnotationManuelle(drag.id, {
          tempsDebut: pos.temps,
          tempsFin: pos.temps,
          prixBas: pos.prix,
          prixHaut: pos.prix,
        });
      } else {
        modifierAnnotationManuelle(drag.id, {
          tempsDebut: drag.tempsFixe,
          tempsFin: pos.temps,
          prixBas: drag.prixFixe,
          prixHaut: pos.prix,
        });
      }
    };

    const terminerDeplacementPoignee = (event: PointerEvent) => {
      const drag = dragAnnotRef.current;
      if (!drag || event.pointerId !== drag.pointerId) return;
      dragAnnotRef.current = null;
      conteneur.style.touchAction = '';
    };

    conteneur.addEventListener('pointerdown', gererClicCurseur, true);
    conteneur.addEventListener('pointermove', gererDeplacementPoignee, true);
    conteneur.addEventListener('pointerup', terminerDeplacementPoignee, true);
    conteneur.addEventListener('pointercancel', terminerDeplacementPoignee, true);
    return () => {
      conteneur.removeEventListener('pointerdown', gererClicCurseur, true);
      conteneur.removeEventListener('pointermove', gererDeplacementPoignee, true);
      conteneur.removeEventListener('pointerup', terminerDeplacementPoignee, true);
      conteneur.removeEventListener('pointercancel', terminerDeplacementPoignee, true);
      conteneur.style.touchAction = '';
      dragAnnotRef.current = null;
    };
  }, [activeTool, detecterClicPositionCanvas, modifierAnnotationManuelle]);

  const config = activeTool ? CONFIG_OUTILS[activeTool] : null;
  const messageInstruction = config
    ? config.instructions[Math.min(etapeActuelle, config.instructions.length - 1)]
    : null;
  const progresseAncres = config ? `${etapeActuelle}/${config.ancres}` : null;

  const estOutil = activeTool === 'pos-long' || activeTool === 'pos-short';

  return (
    <div className="relative w-full h-full flex-1 min-h-0 flex flex-col">
      {/* Barre de statut compacte et tactile */}
      <div className={`flex items-center gap-2 px-2.5 sm:px-4 py-1.5 text-[11px] border-b flex-shrink-0 transition-colors
        ${theme === 'dark' ? 'bg-[#1e222d] border-[#2a2e39] text-[#787b86]' : 'bg-[#f0f3fa] border-[#e0e3eb] text-[#434651]'}`}
      >
        {messageInstruction ? (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-bold text-[#2962ff] font-mono shrink-0">{progresseAncres}</span>
            <span className={`font-medium truncate ${estOutil && activeTool === 'pos-long' ? 'text-[#26a69a]' : estOutil ? 'text-[#ef5350]' : theme === 'dark' ? 'text-[#d1d4dc]' : 'text-[#131722]'}`}>
              {messageInstruction}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="opacity-50 shrink-0">↖</span>
            <span className="truncate">
              {activeTool === null
                ? 'Mode Sélection — Touchez une zone pour ajuster / modifier'
                : 'Outil sélectionné — touchez le graphique'}
            </span>
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          {activeTool && (
            <button
              type="button"
              onClick={() => {
                ancresEnCoursRef.current = [];
                setEtapeActuelle(0);
                sourisPixelRef.current = null;
                redessinerOverlay();
                if (onDrawingComplete) onDrawingComplete();
              }}
              className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-600/20 hover:bg-rose-600/35 text-rose-400 border border-rose-500/40 cursor-pointer flex items-center gap-1"
              title="Annuler le tracé en cours"
            >
              <span>✕</span>
              <span className="hidden sm:inline">Annuler</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAfficherSessionsLondresNY((v) => !v)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
              afficherSessionsLondresNY
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-400 hover:bg-sky-500/25'
                : theme === 'dark'
                  ? 'bg-[#2a2e39]/60 border-[#363a45] text-[#787b86] hover:text-slate-200'
                  : 'bg-white border-slate-300 text-slate-500 hover:text-slate-800'
            }`}
            title="Afficher ou masquer les zones d'ouverture Londres (02h–05h EST) et New York (07h–11h EST)"
          >
            <span>🕒</span>
            <span className="hidden sm:inline">Londres / NY</span>
          </button>
          <button
            type="button"
            onClick={() => setAfficherAnnoncesEco((v) => !v)}
            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer flex items-center gap-1 ${
              afficherAnnoncesEco
                ? 'bg-rose-500/15 border-rose-500/50 text-rose-400 hover:bg-rose-500/25'
                : theme === 'dark'
                  ? 'bg-[#2a2e39]/60 border-[#363a45] text-[#787b86] hover:text-slate-200'
                  : 'bg-white border-slate-300 text-slate-500 hover:text-slate-800'
            }`}
            title="Afficher ou masquer les pastilles d'annonces économiques sur la barre de temps (style TradingView)"
          >
            <span>📅</span>
            <span className="hidden sm:inline">Annonces</span>
          </button>
        </div>
      </div>

      {/* Barre flottante contextuelle tactile dès qu'une annotation est sélectionnée */}
      {annotationSelectionnee && (
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 bg-[#0f172a]/95 border-b border-amber-500/40 text-xs text-slate-100 flex-shrink-0">
          <span className="font-bold whitespace-nowrap shrink-0 flex items-center gap-1">
            <span>{CONFIG_ANNOTATIONS_MANUELLES[annotationSelectionnee.type].icone}</span>
            <span className="hidden sm:inline">
              {CONFIG_ANNOTATIONS_MANUELLES[annotationSelectionnee.type].labelCourt}
            </span>
            <span className="text-[10px] text-amber-300 font-mono">
              [{annotationSelectionnee.timeframe}]
            </span>
          </span>
          <input
            type="text"
            value={annotationSelectionnee.note || ''}
            onChange={(e) => modifierAnnotationManuelle(annotationSelectionnee.id, { note: e.target.value })}
            placeholder="Note sur cette zone..."
            className="flex-1 min-w-0 bg-[#1e222d] text-amber-100 placeholder-slate-500 border border-[#334155] rounded px-2 py-1 text-[11px] outline-none focus:border-amber-400"
          />
          <button
            type="button"
            onClick={() => supprimerAnnotationManuelle(annotationSelectionnee.id)}
            className="px-2 py-1 rounded bg-rose-700/90 hover:bg-rose-600 text-white text-[11px] font-bold shrink-0 cursor-pointer"
            title="Supprimer cette zone (utile sur mobile sans touche Del)"
          >
            🗑️ <span className="hidden sm:inline">Supprimer</span>
          </button>
          <button
            type="button"
            onClick={() => setAnnotationSelectionneeId(null)}
            className="w-7 h-7 flex items-center justify-center rounded bg-[#1e222d] hover:bg-[#334155] text-slate-300 shrink-0 cursor-pointer"
            title="Désélectionner"
          >
            ✕
          </button>
        </div>
      )}

      <div className="relative flex-1 min-h-0 overflow-hidden">
        <div ref={chartContainerRef} className="w-full h-full" />

        {/* ── 🕒 Zones d'ouverture Londres (bleu) & New York (ambre) ── */}
        {afficherSessionsLondresNY && (
          <ZonesSessionsChart
            bandes={bandesSessionsVisibles}
            largeurZone={largeurZoneEco}
            uniteTropGrande={!estUniteCompatibleSessions}
            theme={theme}
          />
        )}

        <canvas
          ref={overlayCanvasRef}
          width={chartContainerRef.current?.clientWidth ?? 800}
          height={height}
          className="absolute inset-0 pointer-events-none"
          style={{ zIndex: 10 }}
        />

        {/* ── 📅 Bande d'Annonces Économiques collée à la barre de temps (Style TradingView) ── */}
        {afficherAnnoncesEco && (
          <BandeAnnoncesEcoChart
            pastilles={pastillesEcoVisibles}
            largeurZone={largeurZoneEco}
            theme={theme}
          />
        )}

        {/* ── Légende Flottante des Indicateurs Actifs (Style TradingView) ── */}
        <div className="absolute top-2 left-2 z-20 flex flex-col gap-1 pointer-events-auto select-none max-h-56 overflow-y-auto pr-1">
          {scriptsIndicateurs.filter((s) => s.visibleSurGraphique).map((script) => (
            <div
              key={script.id}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#131722]/90 border border-[#2a2e39] text-[11px] text-slate-200 shadow-md backdrop-blur-xs hover:border-slate-500 transition-colors"
            >
              <span className="font-semibold truncate max-w-[130px]" title={script.nom}>
                {script.nom}
              </span>
              <button
                onClick={() => toggleVisibiliteScript(script.id)}
                className="hover:text-sky-400 text-slate-400 transition-colors px-0.5 text-[10px]"
                title={script.visibleSurGraphique ? 'Masquer le tracé' : 'Réafficher le tracé'}
              >
                {script.visibleSurGraphique ? '👁️' : '👁️‍🗨️'}
              </button>
              {/* 🔍 Bouton Diag SMC dédié si c'est le Chef d'Orchestre SMC et qu'il y a des setups */}
              {(script.id === 'script-orchestrateur-smc' || script.id.includes('orchestrateur')) && setupsSMCListe.length > 0 && (
                <button
                  onClick={() => {
                    const dernier = setupsSMCListe[setupsSMCListe.length - 1];
                    setSetupSMCDiagnostic(dernier);
                    setSetupSandboxDiagnostic(null);
                    setZoneSandboxSelectionneeId(null);
                    setSurbrillanceSMCActive(true);
                  }}
                  className="px-1.5 py-0.5 rounded bg-cyan-950/90 hover:bg-cyan-900 border border-cyan-500/50 text-[10px] text-cyan-300 font-bold transition-all shadow-xs"
                  title={`Ouvrir le diagnostic détaillé des setups SMC (${setupsSMCListe.length} détecté${setupsSMCListe.length > 1 ? 's' : ''})`}
                >
                  🔍 Diag ({setupsSMCListe.length})
                </button>
              )}
              {/* 🔬 Boutons rapides Cockpit Fractal HTF ⇄ LTF directement sur la légende de l'Orchestrateur */}
              {(script.id === 'script-orchestrateur-smc' || script.id.includes('orchestrateur')) && onChangeTimeframe && (
                timeframe === '4h' || timeframe === '1h' || timeframe === '1d' ? (
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onChangeTimeframe('15m')}
                      className="px-1.5 py-0.5 rounded bg-purple-950/90 hover:bg-purple-800 border border-purple-500/50 text-[10px] text-purple-200 font-bold transition-all shadow-xs"
                      title="Plonger en M15 dans la Plage Protégée H4 pour voir les Order Blocks et le Second Setup LTF (sans filtre UOP)"
                    >
                      🔬 Plonger M15
                    </button>
                    <button
                      onClick={() => onChangeTimeframe('30m')}
                      className="px-1.5 py-0.5 rounded bg-indigo-950/90 hover:bg-indigo-800 border border-indigo-500/50 text-[10px] text-indigo-200 font-bold transition-all shadow-xs"
                      title="Plonger en M30 dans la Plage Protégée H4 pour voir les Order Blocks et le Second Setup LTF"
                    >
                      🔬 M30
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onChangeTimeframe('4h')}
                    className="px-1.5 py-0.5 rounded bg-amber-950/90 hover:bg-amber-800 border border-amber-500/50 text-[10px] text-amber-200 font-bold transition-all shadow-xs"
                    title="Revenir sur la vue Maître H4 (avec les 10 vagues ZigZag et l'histogramme Volume Profile UOP)"
                  >
                    🏛️ Revenir en H4
                  </button>
                )
              )}
              {/* 🔍 Bouton Diag Sandbox dédié si c'est la Sandbox et qu'il y a des signaux */}
              {(script.id === 'script-sandbox-doji-shved-plage' || script.id.includes('sandbox')) && signauxSandboxListe.length > 0 && (
                <button
                  onClick={() => {
                    const dernier = signauxSandboxListe[signauxSandboxListe.length - 1];
                    setSetupSandboxDiagnostic(dernier);
                    setSetupSMCDiagnostic(null);
                    setZoneSandboxSelectionneeId(null);
                    setSurbrillanceSMCActive(true);
                  }}
                  className="px-1.5 py-0.5 rounded bg-amber-950/90 hover:bg-amber-900 border border-amber-500/50 text-[10px] text-amber-300 font-bold transition-all shadow-xs"
                  title={`Ouvrir le diagnostic Sandbox Doji & S/R (${signauxSandboxListe.length} détecté${signauxSandboxListe.length > 1 ? 's' : ''})`}
                >
                  🔍 Diag ({signauxSandboxListe.length})
                </button>
              )}
              {onOpenIndicatorModal && (
                <button
                  onClick={() => onOpenIndicatorModal(script.id, 'configuration')}
                  className="hover:text-amber-400 text-slate-400 transition-colors px-0.5 text-[10px]"
                  title="Configurer les variables externes et paramètres"
                >
                  ⚙️
                </button>
              )}
              <button
                onClick={() => retirerScriptDuGraphique(script.id)}
                className="hover:text-red-400 text-slate-400 font-bold px-0.5 text-[11px] transition-colors"
                title="Retirer l'indicateur du graphique"
              >
                ✕
              </button>
            </div>
          ))}
          {scriptsIndicateurs.filter((s) => s.visibleSurGraphique).length === 0 && onOpenIndicatorModal && (
            <button
              onClick={() => onOpenIndicatorModal(undefined, 'indicateurs')}
              className="flex items-center gap-1 px-2 py-1 rounded bg-[#131722]/70 border border-dashed border-[#2a2e39] hover:border-sky-500 text-[10px] text-slate-400 hover:text-sky-300 transition-colors shadow-sm backdrop-blur-xs"
              title="Ajouter un indicateur sur le graphique"
            >
              <span className="text-sky-400 font-bold">fx</span> + Indicateurs
            </button>
          )}
        </div>

        {/* ── 🔍 Encart Flottant de Diagnostic Liq / Reint (Checklist en direct) ── */}
        {diagnosticDoji && (
          <div className="absolute top-2 right-2 sm:right-4 z-30 w-80 sm:w-96 max-h-[82vh] overflow-y-auto rounded-xl p-3 shadow-2xl backdrop-blur-md border border-cyan-500/40 bg-[#131722]/95 text-slate-100 flex flex-col gap-2.5">
            {/* En-tête */}
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-2">
                <span className="text-cyan-400 text-sm">🔍</span>
                <span className="font-bold text-xs text-white">Diagnostic Setup Liq / Reint</span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-cyan-950/80 text-cyan-300 border border-cyan-700/50">
                  #{diagnosticDoji.indexBougie}
                </span>
                {diagnosticDoji.roleBougieCliquee && (
                  <span className="px-1.5 py-0.5 rounded text-[9.5px] font-semibold bg-white/10 text-slate-300">
                    {diagnosticDoji.roleBougieCliquee === 'B1' ? 'Bougie 1' : 'Bougie 2'}
                  </span>
                )}
              </div>
              <button
                onClick={() => setDiagnosticDoji(null)}
                className="w-5 h-5 flex items-center justify-center rounded-md hover:bg-white/10 text-slate-400 hover:text-white transition-colors text-xs"
                title="Fermer le diagnostic (Échap)"
              >
                ✕
              </button>
            </div>

            {/* Verdict global */}
            <div
              className={`p-2 rounded-lg text-xs font-medium border ${
                diagnosticDoji.estValide
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              <div className="font-bold">{diagnosticDoji.verdict}</div>
              <div className="text-[10px] opacity-80 mt-0.5">
                Type candidat : <span className="font-semibold">{diagnosticDoji.typeCandidat}</span>
              </div>
            </div>

            {/* Checklist détaillée des 5 conditions */}
            <div className="flex flex-col gap-1.5">
              <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold px-0.5">
                Vérification des conditions :
              </div>
              {diagnosticDoji.conditions.map((cond, idx) => (
                <div
                  key={idx}
                  className={`p-2 rounded-lg text-[11px] border transition-colors ${
                    cond.valide
                      ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-950/20 border-rose-500/30 text-rose-200'
                  }`}
                >
                  <div className="flex items-center justify-between font-bold">
                    <span>
                      {cond.valide ? '✅' : '❌'} {cond.titre}
                    </span>
                    <span className="text-[9.5px] opacity-75 font-mono">
                      {cond.valide ? 'PASS' : 'ÉCHEC'}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-col gap-0.5 text-[10px] font-mono text-slate-300">
                    <div>
                      <span className="text-slate-400">Mesuré :</span> {cond.valeurMesuree}
                    </div>
                    <div>
                      <span className="text-slate-400">Requis :</span> {cond.valeurRequise}
                    </div>
                  </div>
                  <div className="mt-1 text-[9.5px] italic text-slate-300/90 border-t border-white/5 pt-1">
                    💡 {cond.explication}
                  </div>
                </div>
              ))}
            </div>

            {/* Données de prix détaillées */}
            <div className="p-2 rounded-lg bg-black/30 border border-white/5 text-[10px] font-mono text-slate-400 flex flex-col gap-0.5">
              <div className="flex justify-between">
                <span>B1 Open: {diagnosticDoji.detailsPrix.open1}</span>
                <span>B1 Close: {diagnosticDoji.detailsPrix.close1}</span>
                <span>Range1: {diagnosticDoji.detailsPrix.range1.toFixed(4)}</span>
              </div>
              <div className="flex justify-between">
                <span>B2 Open: {diagnosticDoji.detailsPrix.open2}</span>
                <span>B2 Close: {diagnosticDoji.detailsPrix.close2}</span>
                <span>Corps2: {diagnosticDoji.detailsPrix.corps2.toFixed(4)}</span>
              </div>
            </div>

            {/* Bouton pour ajuster les paramètres de l'indicateur */}
            {onOpenIndicatorModal && (
              <button
                onClick={() => onOpenIndicatorModal('script-liquidation-reintegration', 'configuration')}
                className="w-full py-1.5 px-3 bg-cyan-600/30 hover:bg-cyan-600/50 border border-cyan-500/50 text-cyan-200 text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                title="Ouvrir les réglages pour ajuster les tolérances et multiplicateurs"
              >
                <span>⚙️</span> Ajuster les Paramètres Liq / Reint
              </button>
            )}
          </div>
        )}

        {/* Barre d'outils d'actions flottante (dessin sélectionné OU position canvas) */}
        {(idDessinSelectionne || positionSelectionneeId) && activeTool === null && (
          <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2 flex-wrap bg-[#1e222d]/90 p-1.5 rounded-lg border border-[#2a2e39] shadow-xl backdrop-blur-sm">
            {/* Bouton Dupliquer */}
            <button
              onClick={dupliquerDessinSelectionne}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#2962ff] hover:bg-[#1e4bd8] text-white text-[11px] font-bold rounded shadow transition-colors"
              title="Dupliquer l'élément sélectionné (Raccourci : Ctrl+D)"
            >
              <span>📋</span> Dupliquer
            </button>

            {/* Bouton Éditer Texte (si c'est une annotation texte) */}
            {estTexteSelectionne && (
              <button
                onClick={editerTexteSelectionne}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-[#f59e0b] hover:bg-[#d97706] text-white text-[11px] font-bold rounded shadow transition-colors"
                title="Modifier le texte de cette annotation"
              >
                <span>✏️</span> Éditer texte
              </button>
            )}

            {/* Bouton Supprimer */}
            <button
              onClick={() => {
                if (positionSelectionneeId) {
                  setPositionsCanvas((prev) => prev.filter((p) => p.id !== positionSelectionneeId));
                  setPositionSelectionneeId(null);
                } else if (idDessinSelectionne) {
                  managerRef.current?.removeDrawing(idDessinSelectionne);
                  setIdDessinSelectionne(null);
                }
              }}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-[#ef5350] hover:bg-[#e53935] text-white text-[11px] font-bold rounded shadow transition-colors"
            >
              <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                <path d="M6 2a1 1 0 0 0-1 1v.5H3.5a.5.5 0 0 0 0 1H4v8a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-8h.5a.5.5 0 0 0 0-1H11V3a1 1 0 0 0-1-1H6zm1 1h2v.5H7V3zm-2 2h6v7.5H5V5z"/>
              </svg>
              Supprimer
            </button>

            <span className={`text-[9.5px] px-2 py-1 rounded font-mono ${theme === 'dark' ? 'bg-[#2a2e39] text-[#787b86]' : 'bg-[#e0e3eb] text-[#434651]'}`}>
              <kbd className="font-bold text-txt">Ctrl+D</kbd> dupliquer · <kbd className="font-bold text-txt">Del</kbd> supprimer
            </span>
          </div>
        )}

        {/* ── 🔍 Barre de Contrôle Flottante Diagnostic SMC + Réglage Temps Réel de la « Profondeur » ── */}
        {setupSMCDiagnostic && surbrillanceSMCActive && (() => {
          const profOriginale =
            setupSMCDiagnostic.profondeurZigZagOriginale ??
            setupSMCDiagnostic.detailsScoreLiquidationZigZag?.zigzagDepthRetenu ??
            4;
          const profActuelle =
            setupSMCDiagnostic.profondeurZigZagPersonnalisee ??
            setupSMCDiagnostic.detailsScoreLiquidationZigZag?.zigzagDepthRetenu ??
            profOriginale;
          const estProfModifiee = profActuelle !== profOriginale;

          return (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 flex-wrap justify-center px-3 py-1.5 rounded-2xl bg-slate-900/95 backdrop-blur-md border border-cyan-500/40 text-white text-xs shadow-2xl animate-in fade-in slide-in-from-top-2 pointer-events-auto select-none max-w-[95vw]">
              {/* Bouton Setup Précédent */}
              {setupsSMCListe.length > 1 && (
                <button
                  onClick={passerAuSetupPrecedent}
                  className="w-5 h-5 flex items-center justify-center rounded-full bg-slate-800 hover:bg-cyan-600 text-slate-300 hover:text-white transition-colors text-[10px]"
                  title="Setup SMC précédent"
                >
                  ◀
                </button>
              )}

              <span className="flex h-2 w-2 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-cyan-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-cyan-500"></span>
              </span>

              <span className="font-bold text-cyan-300">
                Setup #{setupSMCDiagnostic.indexDoji} ({setupSMCDiagnostic.type})
                {setupsSMCListe.length > 1 && indexSetupActuel >= 0 && (
                  <span className="ml-1 text-[10px] text-slate-400 font-normal">
                    [{indexSetupActuel + 1}/{setupsSMCListe.length}]
                  </span>
                )}
              </span>

              {/* Bouton Setup Suivant */}
              {setupsSMCListe.length > 1 && (
                <button
                  onClick={passerAuSetupSuivant}
                  className="w-5 h-5 flex items-center justify-center rounded-full bg-slate-800 hover:bg-cyan-600 text-slate-300 hover:text-white transition-colors text-[10px]"
                  title="Setup SMC suivant"
                >
                  ▶
                </button>
              )}

              <span className="text-slate-600">|</span>

              {/* 🌊 Contrôle en Temps Réel de la variable « Profondeur » (zigzagDepth) pour ce setup */}
              <div className="flex items-center gap-1 bg-slate-950/80 px-2 py-0.5 rounded-lg border border-purple-500/40">
                <span className="text-[11px] font-bold text-purple-300" title="Variable Profondeur (zigzagDepth) des vagues utilisées pour ce setup">
                  🌊 Profondeur :
                </span>
                <button
                  onClick={() => modifierProfondeurSetupTempsReel(setupSMCDiagnostic, Math.max(1, profActuelle - 1))}
                  disabled={profActuelle <= 1}
                  className="w-4 h-4 flex items-center justify-center rounded bg-slate-800 hover:bg-purple-600 disabled:opacity-30 text-white font-bold text-[11px] transition-colors"
                  title="Diminuer la Profondeur ZigZag"
                >
                  −
                </button>

                <div className="flex items-center gap-0.5 px-0.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((val) => {
                    const estSelectionnee = profActuelle === val;
                    const estAuto = profOriginale === val;
                    return (
                      <button
                        key={val}
                        onClick={() => modifierProfondeurSetupTempsReel(setupSMCDiagnostic, val)}
                        className={`relative w-5 h-5 rounded text-[10px] font-mono font-bold transition-all ${
                          estSelectionnee
                            ? estProfModifiee
                              ? 'bg-amber-500 text-slate-950 shadow-sm scale-105'
                              : 'bg-purple-600 text-white shadow-sm scale-105'
                            : estAuto
                              ? 'bg-purple-950/80 text-purple-300 border border-purple-500/50 hover:bg-purple-800'
                              : 'bg-slate-800/70 text-slate-400 hover:bg-slate-700 hover:text-white'
                        }`}
                        title={
                          estAuto
                            ? `Profondeur ${val} (Valeur Automatique calculée par l'indicateur)`
                            : `Tester la Profondeur ${val} en temps réel sur ce setup`
                        }
                      >
                        {val}
                      </button>
                    );
                  })}
                </div>

                <button
                  onClick={() => modifierProfondeurSetupTempsReel(setupSMCDiagnostic, Math.min(15, profActuelle + 1))}
                  className="w-4 h-4 flex items-center justify-center rounded bg-slate-800 hover:bg-purple-600 text-white font-bold text-[11px] transition-colors"
                  title="Augmenter la Profondeur ZigZag"
                >
                  +
                </button>

                { profActuelle > 8 && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono font-bold text-[10px]">
                    {profActuelle}
                  </span>
                )}

                {estProfModifiee && (
                  <button
                    onClick={() => modifierProfondeurSetupTempsReel(setupSMCDiagnostic, null)}
                    className="ml-1 px-1.5 py-0.5 rounded bg-purple-950 hover:bg-purple-800 border border-purple-400/50 text-[9.5px] text-purple-200 font-semibold transition-colors"
                    title={`Revenir à la Profondeur automatique calculée par l'indicateur (${profOriginale})`}
                  >
                    ↺ Auto ({profOriginale})
                  </button>
                )}
              </div>

              <span className="text-slate-600">|</span>

              {setupSMCDiagnostic.prixTP !== undefined && (
                <span className={`text-[11px] font-bold ${estProfModifiee ? 'text-amber-300' : 'text-emerald-300'}`}>
                  🎯 TP: {setupSMCDiagnostic.prixTP.toFixed(5)} ({setupSMCDiagnostic.ratioRR}R)
                </span>
              )}

              {/* Issue du trade en direct avec cette profondeur */}
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                  setupSMCDiagnostic.resultatTrade === 'TP_TOUCHE'
                    ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-300'
                    : setupSMCDiagnostic.resultatTrade === 'SL_TOUCHE'
                      ? 'bg-rose-950/90 border-rose-500/50 text-rose-300'
                      : 'bg-slate-800 border-slate-600 text-slate-300'
                }`}
                title="Issue du trade avec cette valeur de Profondeur"
              >
                {setupSMCDiagnostic.resultatTrade === 'TP_TOUCHE'
                  ? `✅ TP Touché (+${setupSMCDiagnostic.ratioRR}R)`
                  : setupSMCDiagnostic.resultatTrade === 'SL_TOUCHE'
                    ? '❌ SL Touché'
                    : '⏳ En cours'}
              </span>

              <button
                onClick={() => setVoletSMCVisible(!voletSMCVisible)}
                className={`ml-1 px-2 py-0.5 rounded border text-[10px] transition-colors ${
                  voletSMCVisible
                    ? 'bg-cyan-800 border-cyan-400 text-white'
                    : 'bg-cyan-950/80 hover:bg-cyan-800 border-cyan-600/40 text-cyan-200'
                }`}
                title="Ouvrir le comparateur complet des Profondeurs (1 à 8) et paramètres TP"
              >
                {voletSMCVisible ? '✕ Volet' : '📊 Comparer 1..8'}
              </button>

              {/* 🔬 Boutons de Bascule Rapide Cockpit Fractal HTF (H4) ⇄ LTF (M15 / M30) */}
              {onChangeTimeframe && (
                timeframe === '4h' || timeframe === '1h' || timeframe === '1d' ? (
                  <div className="flex items-center gap-1 ml-1">
                    <button
                      onClick={() => onChangeTimeframe('15m')}
                      className="px-2 py-0.5 rounded bg-purple-900/90 hover:bg-purple-700 border border-purple-400/60 text-[10px] text-purple-100 font-bold transition-colors shadow-sm"
                      title="Plonger en M15 à l'intérieur de la plage protégée H4 pour voir les Order Blocks et le second setup LTF"
                    >
                      🔬 Plonger en M15
                    </button>
                    <button
                      onClick={() => onChangeTimeframe('30m')}
                      className="px-1.5 py-0.5 rounded bg-indigo-950/90 hover:bg-indigo-800 border border-indigo-400/50 text-[10px] text-indigo-200 font-bold transition-colors"
                      title="Plonger en M30 à l'intérieur de la plage protégée H4"
                    >
                      🔬 M30
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => onChangeTimeframe('4h')}
                    className="ml-1 px-2 py-0.5 rounded bg-amber-900/90 hover:bg-amber-700 border border-amber-400/60 text-[10px] text-amber-100 font-bold transition-colors shadow-sm"
                    title="Revenir sur la vue Maître H4 (avec les 10 vagues ZigZag et l'histogramme UOP)"
                  >
                    🏛️ Revenir en H4
                  </button>
                )
              )}

              <button
                onClick={() => {
                  setSetupSMCDiagnostic(null);
                  setSetupSMCSimule(null);
                  setSurbrillanceSMCActive(false);
                  setVoletSMCVisible(false);
                  requestAnimationFrame(() => redessinerOverlay());
                }}
                className="ml-1 p-0.5 rounded-full text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                title="Fermer la vue diagnostic détaillée"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
                </svg>
              </button>
            </div>
          );
        })()}

        {/* ── 🔍 Volet Latéral Rétractable Diagnostic & Simulation TP (Optionnel, masqué par défaut) ── */}
        {setupSMCDiagnostic && surbrillanceSMCActive && voletSMCVisible && (
          <DiagnosticVoletLateralSMC
            setup={setupSMCDiagnostic}
            setupsTotaux={setupsSMCListe}
            bougies={donneesCompletes.slice(Math.max(0, indexCourant - 350 + 1), indexCourant + 1)}
            onChangeProfondeur={(nouvelleProf) =>
              modifierProfondeurSetupTempsReel(setupSMCDiagnostic, nouvelleProf)
            }
            onSelectSetup={(s) => {
              setSetupSMCDiagnostic(s);
              setSetupSMCSimule(null);
              requestAnimationFrame(() => redessinerOverlay());
            }}
            onClose={() => {
              setVoletSMCVisible(false);
              requestAnimationFrame(() => redessinerOverlay());
            }}
            onSimulationChange={(simule) => {
              setSetupSMCSimule(simule);
              requestAnimationFrame(() => redessinerOverlay());
            }}
          />
        )}

        {/* ── 🔍 Volet Latéral Rétractable Diagnostic Sandbox Doji & S/R ── */}
        {setupSandboxDiagnostic && surbrillanceSMCActive && (
          <DiagnosticVoletLateralSandbox
            signal={setupSandboxDiagnostic}
            signauxTotaux={signauxSandboxListe}
            zoneSelectionneeId={zoneSandboxSelectionneeId}
            onSelectZone={(zoneId) => {
              setZoneSandboxSelectionneeId(zoneId);
              requestAnimationFrame(() => redessinerOverlay());
            }}
            onSelectSignal={(s) => {
              setSetupSandboxDiagnostic(s);
              setZoneSandboxSelectionneeId(null);
              requestAnimationFrame(() => redessinerOverlay());
            }}
            onClose={() => {
              setSetupSandboxDiagnostic(null);
              setZoneSandboxSelectionneeId(null);
              setSurbrillanceSMCActive(false);
              requestAnimationFrame(() => redessinerOverlay());
            }}
          />
        )}

        {/* ── 🔍 Diagnostic Détaillé en Modale (Uniquement sur clic explicite "Tableau") ── */}
        {modalSMCVisible && setupSMCDiagnostic && (
          <DiagnosticSetupSMCModal
            setup={setupSMCDiagnostic}
            setupsTotaux={setupsSMCListe}
            onSelectSetup={(s) => {
              setSetupSMCDiagnostic(s);
              requestAnimationFrame(() => redessinerOverlay());
            }}
            onClose={() => setModalSMCVisible(false)}
            surbrillanceActive={surbrillanceSMCActive}
            onToggleSurbrillance={(actif) => {
              setSurbrillanceSMCActive(actif);
              requestAnimationFrame(() => redessinerOverlay());
            }}
          />
        )}
      </div>
    </div>
  );
});
