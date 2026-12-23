import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useBacktestStore, type PositionSimulee, type ContexteRestaurationReplay } from '@/store/backtestStore';
import { calculerTimelineVisuelleBotSMC } from '@/lib/bot/simulateurOrchestrateurSMC';
import { convertirTempsEnMs } from '@/lib/indicators/favoris/sandboxDojiShvedPlage';
import { parserCsvPrix, agregerBougies } from '@/lib/chartDataHelper';
import type { Bougie } from '@/lib/chartDataHelper';
import { BacktestChart, type BacktestChartHandle } from './BacktestChart';
import { FundamentalHeaderBadge } from './FundamentalHeaderBadge';
import { MacroAccordionTable } from './MacroAccordionTable';
import { MacroCSVUploader } from './MacroCSVUploader';
import { AIDatasetModal } from './AIDatasetModal';
import { BacktestTradeModal } from './BacktestTradeModal';
import { BacktestIndicatorsModal } from './BacktestIndicatorsModal';
import { BacktestBotModal } from './BacktestBotModal';
import type { TradingBot } from '@/types/bot';
import { evaluerBotScript } from '@/lib/bot/botEngine';
import { calculerLuxAlgoSMC } from '@/lib/indicators/luxAlgoSMC';
import { calculerProtectedSwings } from '@/lib/indicators/protectedSwings';
import { calculerZigZag } from '@/lib/indicators/zigzag';
import { calculerUnmitigatedVolumeProfile } from '@/lib/indicators/unmitigatedVolumeProfile';
import { recupererIndicateursStockes, evaluerIndicateurScript } from '@/lib/indicators/indicatorEngine';
import {
  extrairePointsNavigationIndicateur,
  trouverProchainPointNavigation,
} from '@/lib/indicators/navigationTradesIndicateur';
import { sauvegarderEchantillon, recupererTousLesEchantillons } from '@/lib/datasetStorage';
import type { EchantillonIA, BougieOHLCCompacte, ClasseSetupIA } from '@/types/dataset';
import { useUIStore } from '@/store';
import { TradeDrawer } from '@/components/trade/TradeDrawer';
import { supabase } from '@/lib/supabase';
import { uploadImage, compresserEtConvertirEnBase64 } from '@/lib/storage';
import { sauvegarderBougiesM1Cache, recupererBougiesM1Cache } from '@/lib/backtestCache';
import {
  chargerBougiesM1,
  PAIRES_CLOUD_DISPONIBLES,
  PRESETS_MULTI_ANNEES,
  ANNEES_CLOUD_DISPONIBLES,
} from '@/lib/cloudDataLoader';
import { ModalInspecteurSetup } from '@/components/laboratoire/ModalInspecteurSetup';
import { ModalBanqueSetups } from '@/components/laboratoire/ModalBanqueSetups';
import { useLaboratoireStore } from '@/store/laboratoireStore';
import { useLocalDatabase } from '@/store/useLocalDatabase';
import {
  CONFIG_ANNOTATIONS_MANUELLES,
  LABELS_STATUT_TRI,
  extraireAnnotationsDuTrade,
  extraireClassificationDuTrade,
  normaliserTempsAnnotationEnSecondes,
  type ClassificationTradeBot,
  type OutilAnnotationId,
  type QualiteSetupTri,
  type StatutTriBot,
} from '@/types/annotationTrade';
import {
  exporterAnnotationsJson,
  sauvegarderAnnotationsSurTrade,
  synchroniserTradesBacktestPourAnnotation,
} from '@/lib/annotationsTradeHelper';
import { extraireContexteReplay } from '@/lib/replayHelper';
import type { TradeWithSteps } from '@/types';

// ─── Définition de tous les outils de la barre latérale ───────────────────────
// Chaque outil correspond exactement au type string attendu par getToolRegistry().createDrawing()
// id: null = mode curseur (sélection/déplacement des dessins existants)
const OUTILS_TRACAGE = [
  { group: 'Curseur', items: [
    // L'outil souris (id=null) active le mode "Sélection" géré par le DrawingManager
    { id: null, label: 'CURSOR', title: 'Curseur — Sélectionner et déplacer les dessins (aucun tracé)' },
  ]},
  { group: 'Lignes', items: [
    { id: 'trend-line',       label: 'LINE',  title: 'Ligne de Tendance — 2 clics : point A puis point B' },
    { id: 'horizontal-line', label: 'H',     title: 'Ligne Horizontale — 1 clic : un seul point suffit' },
    { id: 'ray',             label: 'RAY',   title: 'Rayon — 2 clics : origine puis direction' },
    { id: 'extended-line',   label: 'EXT',   title: 'Ligne Étendue — 2 clics : s\'étend à l\'infini' },
    { id: 'vertical-line',   label: 'V',     title: 'Ligne Verticale — 1 clic : un seul point suffit' },
  ]},
  { group: 'Formes', items: [
    { id: 'rectangle',       label: 'RECT',  title: 'Rectangle / Zone POI — 2 clics : coin supérieur puis inférieur' },
  ]},
  { group: 'Annotations', items: [
    { id: 'text-annotation', label: 'TEXT',  title: 'Annotation Texte 📝 — 1 clic pour ajouter du texte sur le graphique' },
  ]},
  { group: 'Fibonacci', items: [
    { id: 'fib-retracement', label: 'FIB',   title: 'Fibonacci Retracement — 2 clics : sommet puis creux (ou inverse)' },
  ]},
  { group: 'Trading', items: [
    { id: 'pos-long',  label: 'LONG',  title: 'Position Long ▲ — 3 clics : ① Entrée  ② Stop Loss  ③ Take Profit' },
    { id: 'pos-short', label: 'SHORT', title: 'Position Short ▼ — 3 clics : ① Entrée  ② Stop Loss  ③ Take Profit' },
  ]},
  { group: 'Laboratoire', items: [
    { id: 'setup-probe', label: '🎯 SONDE', title: 'Sonder Setup Wyckoff / Liquidation — 1 clic sur la bougie du Sweep' },
    { id: 'inspect-setup', label: '🔍 DIAG', title: 'Diagnostic Setup (SMC & Sandbox) — Affiche et inspecte les S/R analysés, les scores et la sélection' },
  ]},
];

// Timeframes disponibles pour l'API Binance
const TIMEFRAMES = [
  { label: '1m', value: '1m' },
  { label: '5m', value: '5m' },
  { label: '15m', value: '15m' },
  { label: '30m', value: '30m' },
  { label: '1h', value: '1h' },
  { label: '4h', value: '4h' },
  { label: '1d', value: '1d' },
  { label: '1w', value: '1w' },
  { label: '1M', value: '1M' },
];



// ─── Palettes de couleurs du Workspace selon le thème ─────────────────────────
// Miroir des couleurs TradingView (sombre / clair)
function getThemeClasses(theme: 'dark' | 'light') {
  const dark = theme === 'dark';
  return {
    bgWorkspace: dark ? 'bg-[#131722] text-[#b2b5be]' : 'bg-white text-[#131722]',
    bgHeader:    dark ? 'bg-[#1e222d] border-[#2a2e39]' : 'bg-[#f0f3fa] border-[#e0e3eb]',
    bgSidebar:   dark ? 'bg-[#1e222d] border-[#2a2e39]' : 'bg-[#f8f9fd] border-[#e0e3eb]',
    bgPanel:     dark ? 'bg-[#1e222d] border-[#2a2e39]' : 'bg-[#f8f9fd] border-[#e0e3eb]',
    textMuted:   dark ? 'text-[#787b86]' : 'text-[#434651]',
    textNormal:  dark ? 'text-[#d1d4dc]' : 'text-[#131722]',
    btnBase:     dark
      ? 'text-[#787b86] hover:bg-[#2a2e39] hover:text-[#d1d4dc]'
      : 'text-[#434651] hover:bg-[#e0e3eb] hover:text-[#131722]',
    btnActive:   'bg-[#2962ff] text-white shadow-md',
    separator:   dark ? 'bg-[#2a2e39]' : 'bg-[#e0e3eb]',
    select:      dark
      ? 'bg-[#2a2e39] text-[#d1d4dc]'
      : 'bg-white border border-[#e0e3eb] text-[#131722]',
    inputBg:     dark ? 'bg-[#131722]' : 'bg-white',
    divider:     dark ? 'divide-[#2a2e39]' : 'divide-[#e0e3eb]',
    border:      dark ? 'border-[#2a2e39]' : 'border-[#e0e3eb]',
    hoverRow:    dark ? 'hover:bg-[#131722]' : 'hover:bg-[#f0f3fa]',
    helpText:    dark ? 'text-[#4a4e5a]' : 'text-[#9598a1]',
    kbdBg:       dark ? 'bg-[#2a2e39]' : 'bg-[#e0e3eb]',
    errBg:       'bg-red-900/30 border-red-700/40 text-red-400',
  };
}

/**
 * Workspace de Backtesting complet — reproduit l'environnement de TradingView Replay.
 * 
 * Fonctionnalités :
 *  - Graphique interactif avec outils de dessin (trend-line, rectangle, fib, positions...)
 *  - Replay bougie par bougie avec contrôles Play/Pause
 *  - Thème clair / sombre (style TradingView)
 *  - Mode plein écran (Esc pour quitter)
 *  - Importation CSV et chargement Binance
 *  - Export des trades simulés vers le Journal
 *  - Raccourcis clavier (Espace, →, Esc)
 */
export function BacktestWorkspace() {

  // ─── États locaux ────────────────────────────────────────────────────────────
  const [largeurFenetre, setLargeurFenetre] = useState(typeof window !== 'undefined' ? window.innerWidth : 1024);
  const [hauteurFenetre, setHauteurFenetre] = useState(typeof window !== 'undefined' ? window.innerHeight : 800);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [outilActif, setOutilActif] = useState<string | null>(null);
  const [estPleinEcran, setEstPleinEcran] = useState(false);
  // En plein écran, les outils et le replay sont toujours visibles (plus de toggle)
  const [theme, setTheme] = useState<'dark' | 'light'>('light');


  // Cache des données brutes M1 pour la ré-agrégation MTF à la volée et le scroll infini
  const [donneesM1Chargees, setDonneesM1Chargees] = useState<Bougie[]>([]);
  const [anneeMinimumChargee, setAnneeMinimumChargee] = useState<number>(2025);
  const isFetchingPrevYear = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Positionnement dynamique des widgets par rapport au parent
  const [hasDraggedUt, setHasDraggedUt] = useState(false);
  const [utPos, setUtPos] = useState({ x: 80, y: 20 });
  const [isDraggingUt, setIsDraggingUt] = useState(false);
  const dragOffsetRef = useRef({ x: 0, y: 0 });

  const [hasDraggedReplay, setHasDraggedReplay] = useState(false);
  const [replayPos, setReplayPos] = useState({ x: 0, y: 0 });
  const [isDraggingReplay, setIsDraggingReplay] = useState(false);
  const dragOffsetReplayRef = useRef({ x: 0, y: 0 });

  // Gère le début du déplacement (curseur & tactile)
  const handleDragStart = (e: React.MouseEvent | React.TouchEvent) => {
    // Utilisation de nativeEvent ou cast en any pour éviter les erreurs d'incompatibilité TS2352
    const eventAny = e as any;
    const clientX = 'touches' in eventAny ? eventAny.touches[0].clientX : eventAny.clientX;
    const clientY = 'touches' in eventAny ? eventAny.touches[0].clientY : eventAny.clientY;

    const handle = e.currentTarget as HTMLElement;
    const widget = handle.parentElement;
    if (!widget) return;

    const rect = widget.getBoundingClientRect();
    const parent = widget.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();

    // Position relative de départ
    const initialX = rect.left - parentRect.left;
    const initialY = rect.top - parentRect.top;

    setIsDraggingUt(true);
    setHasDraggedUt(true);
    setUtPos({ x: initialX, y: initialY });
    dragOffsetRef.current = {
      x: clientX - initialX,
      y: clientY - initialY,
    };
  };

  // Gère le début du déplacement du Dock de Replay
  const handleDragReplayStart = (e: React.MouseEvent | React.TouchEvent) => {
    const eventAny = e as any;
    const clientX = 'touches' in eventAny ? eventAny.touches[0].clientX : eventAny.clientX;
    const clientY = 'touches' in eventAny ? eventAny.touches[0].clientY : eventAny.clientY;

    const handle = e.currentTarget as HTMLElement;
    const widget = handle.parentElement;
    if (!widget) return;

    const rect = widget.getBoundingClientRect();
    const parent = widget.parentElement;
    if (!parent) return;
    const parentRect = parent.getBoundingClientRect();

    const initialX = rect.left - parentRect.left;
    const initialY = rect.top - parentRect.top;

    setIsDraggingReplay(true);
    setHasDraggedReplay(true);
    setReplayPos({ x: initialX, y: initialY });
    dragOffsetReplayRef.current = {
      x: clientX - initialX,
      y: clientY - initialY,
    };
  };


  // Met à jour la position de l'UT pendant le drag
  useEffect(() => {
    if (!isDraggingUt) return;

    const handleMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      
      const nextX = Math.max(10, Math.min(clientX - dragOffsetRef.current.x, window.innerWidth - 350));
      const nextY = Math.max(10, Math.min(clientY - dragOffsetRef.current.y, window.innerHeight - 150));
      
      setUtPos({ x: nextX, y: nextY });
    };

    const handleEnd = () => {
      setIsDraggingUt(false);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove, { passive: true });
    window.addEventListener('touchend', handleEnd);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [isDraggingUt]);

  // Met à jour la position du Dock de Replay pendant le drag
  useEffect(() => {
    if (!isDraggingReplay) return;

    const handleMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as MouseEvent).clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : (e as MouseEvent).clientY;
      
      const nextX = Math.max(10, Math.min(clientX - dragOffsetReplayRef.current.x, window.innerWidth - 300));
      const nextY = Math.max(10, Math.min(clientY - dragOffsetReplayRef.current.y, window.innerHeight - 100));
      
      setReplayPos({ x: nextX, y: nextY });
    };

    const handleEnd = () => {
      setIsDraggingReplay(false);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove, { passive: true });
    window.addEventListener('touchend', handleEnd);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [isDraggingReplay]);

  // Convertit le timeframe de Binance vers le format attendu par le journal
  const mapperTimeframe = (tf: string) => {
    switch (tf) {
      case '1m': return 'M1';
      case '5m': return 'M5';
      case '15m': return 'M15';
      case '30m': return 'M30';
      case '1h': return 'H1';
      case '4h': return 'H4';
      case '1d': return 'D1';
      case '1w': return 'W1';
      case '1M': return 'Monthly';
      default: return 'H1';
    }
  };

  // Référence pour appeler les méthodes de capture et de cadrage du graphique
  const chartRef = useRef<BacktestChartHandle | null>(null);
  // ID unique du trade en cours d'exportation pour afficher un spinner
  const [exportantTradeId, setExportantTradeId] = useState<string | null>(null);

  // ─── États pour le Mode Studio Collecte IA ────────────────────────────────
  const [modeStudioIA, setModeStudioIA] = useState(false);
  const [nbBougiesIA, setNbBougiesIA] = useState(80);
  const [modalAIDatasetOuverte, setModalAIDatasetOuverte] = useState(false);
  const [nbEchantillonsIA, setNbEchantillonsIA] = useState(0);
  const [capturantIA, setCapturantIA] = useState(false);
  const [saisieLibreBougies, setSaisieLibreBougies] = useState('');

  // ─── États pour l'Atelier de Tri & Annotation Vérité Terrain ──────────────
  const [modeAnnotation, setModeAnnotation] = useState(false);
  const [filtreFileAnnotation, setFiltreFileAnnotation] = useState<
    'a_trier' | 'retenu_autoroute' | 'cas_limite_piege' | 'exclu_hors_setup' | 'wins_a_trier' | 'tous'
  >('a_trier');
  const [sauvegardeAnnotationEnCours, setSauvegardeAnnotationEnCours] = useState(false);
  const [synchroTradesEnCours, setSynchroTradesEnCours] = useState(false);
  const [statutTriCourant, setStatutTriCourant] = useState<StatutTriBot>('a_trier');
  const [qualiteSetupCourante, setQualiteSetupCourante] = useState<QualiteSetupTri | ''>('');
  const [noteTriCourante, setNoteTriCourante] = useState('');
  // États ergonomiques dédiés à l'interface mobile & plein écran (tiroirs + réduction dock)
  const [tiroirMobileFileOuvert, setTiroirMobileFileOuvert] = useState(false);
  const [tiroirMobileNoteTriOuvert, setTiroirMobileNoteTriOuvert] = useState(false);
  const [dockAnnotationMobileReduit, setDockAnnotationMobileReduit] = useState(false);
  // Source sélectionnée pour les boutons ◀ / ▶ du dock Replay ('DB_MANUEL' ou ID d'un indicateur attaché)
  const [sourceNavigationTrade, setSourceNavigationTrade] = useState<string>('DB_MANUEL');

  // Charge le nombre d'échantillons déjà présents dans le dataset local
  useEffect(() => {
    recupererTousLesEchantillons().then((items) => {
      setNbEchantillonsIA(items.length);
    }).catch((err) => {
      console.warn('⚠️ [Workspace] Erreur lecture dataset IA:', err);
    });
  }, []);

  /**
   * Extrait la fenêtre chronologique exacte des N dernières bougies jusqu'à indexFin inclus
   * (0 bougie future) pour alimenter l'IA OHLC au format universel partagé avec MT5.
   */
  const extraireFenetreBougiesOHLC = (
    donnees: Bougie[],
    indexFin: number,
    nbBougies: number
  ): BougieOHLCCompacte[] => {
    const debut = Math.max(0, indexFin - nbBougies + 1);
    const tranche = donnees.slice(debut, indexFin + 1);

    return tranche.map((b) => {
      let tsSecondes = 0;
      if (typeof b.time === 'number') {
        tsSecondes = b.time > 10000000000 ? Math.floor(b.time / 1000) : Math.floor(b.time);
      } else {
        const ms = Date.parse(String(b.time));
        tsSecondes = !isNaN(ms) ? Math.floor(ms / 1000) : 0;
      }

      return {
        t: tsSecondes,
        o: b.open,
        h: b.high,
        l: b.low,
        c: b.close,
        v: b.volume ?? 1,
      };
    });
  };

  // Capture un échantillon standardisé (80 bougies OHLC + image si disponible) pour le dataset IA
  const capturerSetupIA = async (classe: ClasseSetupIA) => {
    if (donneesCompletes.length === 0) {
      addToast('Chargez d\'abord des bougies avant de capturer pour l\'IA.', 'info');
      return;
    }

    setCapturantIA(true);
    try {
      console.log(`🚀 [Workspace] Début de la capture IA (${classe})...`);

      // 1️⃣ Extraction prioritaire des N bougies OHLC brutes (strictement jusqu'à indexCourant)
      const bougiesOHLC = extraireFenetreBougiesOHLC(donneesCompletes, indexCourant, nbBougiesIA);

      // 2️⃣ Capture visuelle optionnelle (si le canvas échoue, on sauvegarde quand même les bougies OHLC)
      let cleanBase64 = '';
      let annotatedBase64 = '';
      let boundingBoxes: EchantillonIA['boundingBoxes'] = [];

      if (chartRef.current) {
        try {
          const resultat = await chartRef.current.capturerImageIA({ nbBougies: nbBougiesIA });
          if (resultat.blobClean && resultat.blobAnnotated) {
            [cleanBase64, annotatedBase64] = await Promise.all([
              compresserEtConvertirEnBase64(resultat.blobClean),
              compresserEtConvertirEnBase64(resultat.blobAnnotated),
            ]);
          }
          if (classe !== 'no_setup') {
            boundingBoxes = resultat.boundingBoxes || [];
          }
        } catch (errImg) {
          console.warn('⚠️ [Workspace] Capture image ignorée, sauvegarde OHLC maintenue :', errImg);
        }
      }

      const bougieCourante = donneesCompletes[indexCourant];
      const dateDeclencheur = bougieCourante ? bougieCourante.time : Date.now();
      const session = typeof dateDeclencheur === 'number' ? detecterSession(dateDeclencheur) : 'London';

      const gain = positionActive ? Math.abs(positionActive.takeProfit - positionActive.prixEntree) : 0;
      const risque = positionActive ? Math.abs(positionActive.prixEntree - positionActive.stopLoss) : 0;
      const rr = risque > 0 ? Number((gain / risque).toFixed(2)) : undefined;

      const typeEchantillon: 'positif' | 'negatif' = classe === 'no_setup' ? 'negatif' : 'positif';
      const direction: 'long' | 'short' | 'neutre' =
        classe === 'buy_setup' ? 'long' : classe === 'sell_setup' ? 'short' : 'neutre';

      const nouvelEchantillon: EchantillonIA = {
        id: crypto.randomUUID(),
        dateCreation: new Date().toISOString(),
        paire: actif !== 'Aucun actif' && actif ? actif : paireCloud,
        timeframe: timeframeSauvegarde || 'H1',
        typeEchantillon,
        direction,
        classeIA: classe,
        nbBougies: bougiesOHLC.length,
        dateBougieDeclencheur: dateDeclencheur,
        bougiesOHLC,
        prixEntree: positionActive?.prixEntree,
        stopLoss: positionActive?.stopLoss,
        takeProfit: positionActive?.takeProfit,
        ratioRR: rr,
        resultatTrade: positionActive?.resultat || 'inconnu',
        sessionTrading: session as any,
        imageCleanBase64: cleanBase64,
        imageAnnotatedBase64: annotatedBase64,
        boundingBoxes,
      };

      await sauvegarderEchantillon(nouvelEchantillon);
      const tous = await recupererTousLesEchantillons();
      setNbEchantillonsIA(tous.length);

      const libelleClasse =
        classe === 'buy_setup' ? 'BUY' : classe === 'sell_setup' ? 'SELL' : 'FAUX SETUP';
      addToast(`✅ ${libelleClasse} enregistré (${bougiesOHLC.length} bougies OHLC)`, 'success');
    } catch (err) {
      console.error('❌ [Workspace] Erreur capture IA :', err);
      addToast("Erreur lors de la capture de l'échantillon IA", 'error');
    } finally {
      setCapturantIA(false);
    }
  };

  // Référence toujours à jour pour les raccourcis clavier sans re-souscription
  const capturerSetupIARef = useRef(capturerSetupIA);
  capturerSetupIARef.current = capturerSetupIA;

  // Gère l'affichage du menu déroulant de capture d'écran
  const [menuCaptureOuvert, setMenuCaptureOuvert] = useState(false);
  // Indique si une capture d'écran manuelle est en cours d'upload
  const [capturantManuel, setCapturantManuel] = useState(false);
  // Référence pour le conteneur du menu (permet de détecter les clics extérieurs)
  const menuRef = useRef<HTMLDivElement>(null);
  // Référence pour le bouton de l'appareil photo
  const boutonRef = useRef<HTMLButtonElement>(null);
  // Position calculée à l'écran pour le menu déroulant fixe (évite l'overflow du header)
  const [positionMenu, setPositionMenu] = useState<{ top: number; right: number } | null>(null);


  useEffect(() => {
    // Met à jour la largeur et hauteur de la fenêtre lors du redimensionnement ou rotation d'écran
    const gererResize = () => {
      setLargeurFenetre(window.innerWidth);
      setHauteurFenetre(window.innerHeight);
    };
    window.addEventListener('resize', gererResize);
    return () => window.removeEventListener('resize', gererResize);
  }, []);

  // Ferme le menu déroulant de capture d'écran lorsqu'on clique à l'extérieur de celui-ci
  useEffect(() => {
    console.log('🔌 [Workspace] Effect ClicExtérieur : menuCaptureOuvert =', menuCaptureOuvert);
    const gererClicExterieur = (evenement: MouseEvent) => {
      console.log('🖱️ [Workspace] Clic détecté sur le document, cible :', evenement.target);
      if (menuRef.current) {
        const estInterieur = menuRef.current.contains(evenement.target as Node);
        console.log('🖱️ [Workspace] Clic à l\'intérieur du menu ?', estInterieur);
        if (!estInterieur) {
          console.log('❌ [Workspace] Clic extérieur détecté → Fermeture du menu');
          setMenuCaptureOuvert(false);
        }
      }
    };
    if (menuCaptureOuvert) {
      document.addEventListener('mousedown', gererClicExterieur);
    }
    return () => {
      console.log('🔌 [Workspace] Nettoyage Effect ClicExtérieur');
      document.removeEventListener('mousedown', gererClicExterieur);
    };
  }, [menuCaptureOuvert]);

  // Bascule entre le mode standard et le mode Plein Écran Total immersif
  const basculerPleinEcran = useCallback(() => {
    if (!estPleinEcran) {
      setEstPleinEcran(true);
      try {
        if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } catch (e) {
        // Ignorer si non supporté sur la plateforme
      }
    } else {
      setEstPleinEcran(false);
      try {
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      } catch (e) {
        // Ignorer
      }
    }
  }, [estPleinEcran]);

  // Synchronisation avec les événements de plein écran natif du navigateur / Android
  useEffect(() => {
    const gererChangementFullscreen = () => {
      if (!document.fullscreenElement && estPleinEcran) {
        setEstPleinEcran(false);
      }
    };
    document.addEventListener('fullscreenchange', gererChangementFullscreen);
    return () => document.removeEventListener('fullscreenchange', gererChangementFullscreen);
  }, [estPleinEcran]);

  const estMobile = largeurFenetre < 768;

  // Hauteur du graphique optimisée :
  // - En plein écran TOTAL : prend 100% de la hauteur de l'écran (aucune barre parasite)
  // - Hors plein écran : s'adapte exactement à la hauteur restante sous les barres d'en-tête
  //   (en mode Annotation mobile, on libère le maximum d'espace pour le graphique)
  const hauteurGraphique = estPleinEcran
    ? hauteurFenetre
    : estMobile
      ? modeAnnotation
        ? Math.max(300, hauteurFenetre - (dockAnnotationMobileReduit ? 185 : 220))
        : Math.max(320, hauteurFenetre - 185)
      : Math.max(380, hauteurFenetre - 145);

  // Classes CSS calculées selon le thème courant
  const C = getThemeClasses(theme);

  // Modale d'upload CSV Macro
  const [showMacroUploaderModal, setShowMacroUploaderModal] = useState(false);

  // ─── Store de Backtesting (Zustand) ─────────────────────────────────────────
  const {
    actif,
    donneesCompletes,
    indexCourant,
    estEnLecture,
    vitesseLecture,
    positionActive,
    historiqueSimule,
    chargerDonnees,
    avancerBougie,
    reculerBougie,
    setEstEnLecture,
    setVitesseLecture,
    ouvrirPosition,
    archiverPositionActive,
    fermerPositionManuellement,
    supprimerTradeHistorique,
    mettreAJourDonneesMtf,
    setDonneesM1,
    paireCloud,
    anneeCloud,
    timeframeSauvegarde,
    journalDest,
    setPaireCloud,
    setAnneeCloud,
    setTimeframeSauvegarde,
    setJournalDest,
    activerFraisCourtier,
    spreadPips,
    commissionPips,
    setActiverFraisCourtier,
    setSpreadPips,
    setCommissionPips,
    contexteRestauration,
    nettoyerRestaurationContexte,
    fundamentalModeEnabled,
    toggleFundamentalMode,
    activeSnapshot,
    macroEvents,
    afficherProtectedSwings,
    toggleProtectedSwings,
    afficherUnmitigatedProfile,
    toggleUnmitigatedProfile,
    afficherZigZag,
    toggleZigZag,
    afficherLuxAlgoSMC,
    toggleLuxAlgoSMC,
    testeurVisuelBot,
    demarrerTesteurVisuelBot,
    mettreAJourTesteurVisuelBot,
    arreterTesteurVisuelBot,
    couperReplayAIndex,
    annotationsManuelles,
    annotationSelectionneeId,
    tradeEnCoursAnnotationId,
    setAnnotationsManuelles,
    modifierNoteAnnotationManuelle,
    supprimerAnnotationManuelle,
    viderAnnotationsManuelles,
    setAnnotationSelectionneeId,
    setTradeEnCoursAnnotationId,
  } = useBacktestStore();

  const tradesBase = useLocalDatabase((s) => s.trades);

  // Liste complète des trades exploitables (Backtest + Journal manuel via extraireContexteReplay)
  const tradesBacktestables = useMemo(() => {
    return tradesBase
      .filter((t) => {
        const ctx = extraireContexteReplay(t);
        const ts = normaliserTempsAnnotationEnSecondes(ctx?.timestamp);
        return ts > 0;
      })
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [tradesBase]);

  // Compteurs temps réel pour le suivi du tri de la database
  const statsTri = useMemo(() => {
    let aTrier = 0;
    let retenus = 0;
    let casLimites = 0;
    let exclus = 0;
    let winsATrier = 0;
    let traitesOuAnnotes = 0;

    for (const t of tradesBacktestables) {
      const cls = extraireClassificationDuTrade(t);
      const nbAnnots = extraireAnnotationsDuTrade(t).length;
      if (cls.statutTri === 'a_trier') {
        aTrier++;
        if (t.result === 'win') winsATrier++;
      }
      if (cls.statutTri === 'retenu_autoroute') retenus++;
      if (cls.statutTri === 'cas_limite_piege') casLimites++;
      if (cls.statutTri === 'exclu_hors_setup') exclus++;
      if (cls.statutTri !== 'a_trier' || nbAnnots > 0) traitesOuAnnotes++;
    }

    return { aTrier, retenus, casLimites, exclus, winsATrier, traitesOuAnnotes };
  }, [tradesBacktestables]);

  const fileTradesAnnotation = useMemo(() => {
    if (filtreFileAnnotation === 'a_trier') {
      return tradesBacktestables.filter((t) => extraireClassificationDuTrade(t).statutTri === 'a_trier');
    }
    if (filtreFileAnnotation === 'retenu_autoroute') {
      return tradesBacktestables.filter((t) => extraireClassificationDuTrade(t).statutTri === 'retenu_autoroute');
    }
    if (filtreFileAnnotation === 'cas_limite_piege') {
      return tradesBacktestables.filter((t) => extraireClassificationDuTrade(t).statutTri === 'cas_limite_piege');
    }
    if (filtreFileAnnotation === 'exclu_hors_setup') {
      return tradesBacktestables.filter((t) => extraireClassificationDuTrade(t).statutTri === 'exclu_hors_setup');
    }
    if (filtreFileAnnotation === 'wins_a_trier') {
      return tradesBacktestables.filter(
        (t) => t.result === 'win' && extraireClassificationDuTrade(t).statutTri === 'a_trier'
      );
    }
    return tradesBacktestables;
  }, [tradesBacktestables, filtreFileAnnotation]);

  const tradeActifPourAnnotation = useMemo(
    () => tradesBacktestables.find((t) => t.id === tradeEnCoursAnnotationId) || null,
    [tradesBacktestables, tradeEnCoursAnnotationId]
  );

  const annotationSelectionnee = useMemo(
    () => annotationsManuelles.find((a) => a.id === annotationSelectionneeId) || null,
    [annotationsManuelles, annotationSelectionneeId]
  );

  const indexTradeFileActuel = useMemo(() => {
    if (!tradeEnCoursAnnotationId) return -1;
    return fileTradesAnnotation.findIndex((t) => t.id === tradeEnCoursAnnotationId);
  }, [fileTradesAnnotation, tradeEnCoursAnnotationId]);

  // Synchronise les champs locaux de tri depuis un trade donné
  const chargerChampsTriLocaux = (trade: TradeWithSteps | null | undefined) => {
    const cls = extraireClassificationDuTrade(trade);
    setStatutTriCourant(cls.statutTri);
    setQualiteSetupCourante(cls.qualiteSetup || '');
    setNoteTriCourante(cls.noteTri || '');
  };

  // Charge un trade précis (Journal ou Backtest) sur le graphique avec sa position, son tri et ses zones
  const chargerTradePourAnnotation = async (trade: TradeWithSteps) => {
    const ctxReplay = extraireContexteReplay(trade);
    const pair = String(ctxReplay?.pair || trade.pair || 'EURUSD').toUpperCase();
    const ts = normaliserTempsAnnotationEnSecondes(ctxReplay?.timestamp);
    const tf = String(ctxReplay?.timeframe || 'H1');
    // Résout une année 4 chiffres fiable (ex: "2020-2024" -> année exacte du timestamp)
    const anneeExacte = /^\d{4}$/.test(String(ctxReplay?.annee || ''))
      ? String(ctxReplay?.annee)
      : String(new Date(ts * 1000).getUTCFullYear());

    setTradeEnCoursAnnotationId(trade.id);
    setAnnotationsManuelles(extraireAnnotationsDuTrade(trade));
    chargerChampsTriLocaux(trade);
    setTimeframeLocal(tf);
    setTimeframeSauvegarde(tf);

    await chargerDonneesCloud(pair, anneeExacte, ts, tf, ctxReplay?.position);
  };

  // Synchronise TOUS les trades depuis Supabase (Journal + Backtest)
  const handleSynchroniserTradesAnnotation = async (silencieux = false) => {
    setSynchroTradesEnCours(true);
    try {
      const liste = await synchroniserTradesBacktestPourAnnotation();
      if (!silencieux) {
        addToast(`🔄 ${liste.length} trade(s) synchronisé(s) depuis Supabase`, 'info');
      }
      return liste;
    } finally {
      setSynchroTradesEnCours(false);
    }
  };

  // Enregistre les marqueurs + la classification de tri sur le trade actif (avec passage auto au suivant)
  const handleEnregistrerAnnotationsTrade = async (
    passerAuSuivant: boolean,
    statutForce?: StatutTriBot
  ) => {
    if (!tradeActifPourAnnotation) {
      addToast('Aucun trade existant sélectionné (tes marqueurs seront sauvés avec le prochain trade).', 'info');
      return;
    }
    setSauvegardeAnnotationEnCours(true);
    try {
      const statutFinal: StatutTriBot = statutForce ?? statutTriCourant;
      const classification: ClassificationTradeBot = {
        statutTri: statutFinal,
        qualiteSetup: qualiteSetupCourante || undefined,
        noteTri: noteTriCourante.trim() || undefined,
        modifieLe: new Date().toISOString(),
      };
      setStatutTriCourant(statutFinal);

      const res = await sauvegarderAnnotationsSurTrade(
        tradeActifPourAnnotation,
        annotationsManuelles,
        classification
      );
      addToast(
        res.horsLigne ? `💾 ${res.message}` : `✅ ${res.message}`,
        res.horsLigne ? 'info' : 'success'
      );

      if (passerAuSuivant) {
        // Quand un filtre cible un statut qui vient de changer, le trade actuel quitte la file
        const listeAvant = fileTradesAnnotation;
        const posActuelle = listeAvant.findIndex((t) => t.id === tradeActifPourAnnotation.id);
        const filtreChange =
          (filtreFileAnnotation === 'a_trier' || filtreFileAnnotation === 'wins_a_trier') &&
          statutFinal !== 'a_trier';

        let prochain: TradeWithSteps | undefined;
        if (filtreChange) {
          if (posActuelle >= 0 && posActuelle + 1 < listeAvant.length) {
            prochain = listeAvant[posActuelle + 1];
          } else {
            prochain = listeAvant.find((t) => t.id !== tradeActifPourAnnotation.id);
          }
        } else {
          prochain =
            posActuelle >= 0 && posActuelle + 1 < listeAvant.length
              ? listeAvant[posActuelle + 1]
              : listeAvant.find((t) => t.id !== tradeActifPourAnnotation.id);
        }

        if (prochain) {
          await chargerTradePourAnnotation(prochain);
        } else {
          addToast('🎉 Tous les trades de ce filtre ont été traités !', 'success');
        }
      }
    } finally {
      setSauvegardeAnnotationEnCours(false);
    }
  };

  const handleExporterAnnotationsJson = () => {
    const json = exporterAnnotationsJson(tradesBacktestables);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tradelog_tri_annotations_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    addToast(
      `📥 Export JSON généré (${statsTri.traitesOuAnnotes} trade(s) trié(s)/annoté(s))`,
      'success'
    );
  };

  // Le timeframe local est initialisé depuis le store persisté (timeframeSauvegarde)
  // On utilise un useState local pour la réactivité UI, mais on le synchronise au store
  const [timeframe, setTimeframeLocal] = useState(timeframeSauvegarde || 'H1');
  const [journalTesteurVisuelOuvert, setJournalTesteurVisuelOuvert] = useState(false);
  const dernierEvenementNotifieRef = useRef<string>('');

  // Synchronise le timeframe local lorsque timeframeSauvegarde change (ex: lancement depuis le Studio Bot)
  useEffect(() => {
    if (timeframeSauvegarde && timeframeSauvegarde !== timeframe) {
      setTimeframeLocal(timeframeSauvegarde);
    }
  }, [timeframeSauvegarde]); // eslint-disable-line react-hooks/exhaustive-deps
  const [modalIndicateursOuvert, setModalIndicateursOuvert] = useState(false);
  const [scriptIdPourEdition, setScriptIdPourEdition] = useState<string | null>(null);
  const [ongletInitialIndicateurs, setOngletInitialIndicateurs] = useState<'indicateurs' | 'configuration' | 'editeur' | 'telemetrie'>('indicateurs');
  const [modalBotOuverte, setModalBotOuverte] = useState(false);
  const [botReplayActif, setBotReplayActif] = useState<TradingBot | null>(null);

  const scriptsIndicateurs = useBacktestStore((s) => s.scriptsIndicateurs);

  // Nombre d'indicateurs actuellement visibles sur le graphique
  const nbIndicateursActifs = scriptsIndicateurs.filter((s) => s.visibleSurGraphique).length;

  // Fonction pour changer l'UT et mémoriser dans le store en même temps
  // Exemple : setTimeframe('H4') → met à jour l'UI et persist dans le sessionStorage
  const setTimeframe = (tf: string) => {
    setTimeframeLocal(tf);
    setTimeframeSauvegarde(tf);
  };

  const openNewTradeWithPrefill = useUIStore((s) => s.openNewTradeWithPrefill);
  const isNewTradeOpen = useUIStore((s) => s.isNewTradeOpen);
  const addToast = useUIStore((s) => s.addToast);

  // Chargement automatique au premier montage OU si les données M1 ont été perdues après navigation
  // Si donneesCompletes ou donneesM1Chargees est vide, on recharge depuis IndexedDB ou le Cloud
  useEffect(() => {
    // Si on a une restauration en cours, on laisse le useEffect dédié gérer
    if (contexteRestauration) return;

    if (donneesCompletes.length === 0 || donneesM1Chargees.length === 0) {
      // Recharge la paire/année mémorisée dans le store depuis le cache IndexedDB ou le Cloud
      chargerDonneesCloud(paireCloud, anneeCloud);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Détecte la demande de restauration de contexte depuis le journal (Replay Link)
  useEffect(() => {
    if (!contexteRestauration) return;

    const restaurer = async () => {
      const { pair, annee, timeframe: tfRestaurer, timestamp, position, tradeInfo, ouvrirModeAnnotation } = contexteRestauration;
      console.log(`🔄 [Replay Link] Demande de restauration vers ${pair} ${annee} ${tfRestaurer} à timestamp ${timestamp}`, position);
      
      // 1. Met à jour l'UT locale
      setTimeframeLocal(tfRestaurer);
      setTimeframeSauvegarde(tfRestaurer);

      // 2. Transmet le trade actif au Laboratoire et recharge ses annotations + son tri existants
      if (tradeInfo) {
        useLaboratoireStore.getState().definirTradeActif({
          id: tradeInfo.id,
          titre: tradeInfo.titre,
          noteQualite: tradeInfo.noteQualite,
          setupName: tradeInfo.setupName,
          pair,
        });
        const tradeLocal = useLocalDatabase.getState().trades.find((t) => t.id === tradeInfo.id);
        setTradeEnCoursAnnotationId(tradeInfo.id);
        setAnnotationsManuelles(extraireAnnotationsDuTrade(tradeLocal));
        chargerChampsTriLocaux(tradeLocal);
      } else {
        setTradeEnCoursAnnotationId(null);
        chargerChampsTriLocaux(null);
      }

      // 2.bis Active automatiquement l'Atelier de Tri & Annotation si demandé depuis le Journal
      if (ouvrirModeAnnotation) {
        setModeAnnotation(true);
      }

      // 3. Charge les données avec ciblage précis de la bougie et restauration de la position active
      await chargerDonneesCloud(pair, annee, timestamp, tfRestaurer, position);

      // 4. Consomme le contexte pour ne pas reboucler
      nettoyerRestaurationContexte();
      const noteLabel = tradeInfo?.noteQualite ? ` [${tradeInfo.noteQualite}]` : '';
      addToast(
        ouvrirModeAnnotation
          ? `🏷️ Atelier ouvert sur ${pair} (${tfRestaurer})${noteLabel}`
          : `Replay positionné sur l'entrée du trade (${pair} en ${tfRestaurer})${noteLabel}`,
        'info'
      );
    };

    restaurer();
  }, [contexteRestauration]); // eslint-disable-line react-hooks/exhaustive-deps


  // Ré-agrégation automatique au changement d'unité de temps (UT) pour les données locales/cloud M1
  useEffect(() => {
    if (donneesM1Chargees.length === 0) return;
    console.log(`⏱️ [Re-Aggregation] Changement d'UT vers ${timeframe}. Ré-agrégation des données M1...`);
    const bougiesAgregees = agregerBougies(donneesM1Chargees, timeframe);
    mettreAJourDonneesMtf(bougiesAgregees);
    console.log(`⏱️ [Re-Aggregation] Données ré-agrégées en ${timeframe} — ${bougiesAgregees.length} bougies générées`);
  }, [timeframe, donneesM1Chargees, mettreAJourDonneesMtf]);

  // ─── 🎬 MOTEUR DU TESTEUR DE STRATÉGIE VISUEL DU BOT FRACTAL (STYLE MT5) ──────
  // Clé stable : en Mode Fractal, la chronologie du bot ne dépend PAS de l'UT affichée (timeframe),
  // ce qui rend le basculement H4 ⇄ M15 ⇄ M30 ⇄ M5 instantané (0 recalcul annuel du bot) !
  const cleConfigBotVisuel = testeurVisuelBot?.actif
    ? JSON.stringify({
        modeFractal: testeurVisuelBot.modeFractal,
        tfHTF: testeurVisuelBot.timeframeHTF,
        tfLTF: testeurVisuelBot.timeframeLTF,
        filtreOB: testeurVisuelBot.filtreZoneOB,
        modeEntree: testeurVisuelBot.modeEntreeFractal || 'CONFIRMATION_DOJI_LTF',
        plageHTF: testeurVisuelBot.plageRechercheHTF || 'PLAGE_RANGE_DOJI',
        tfOB: testeurVisuelBot.timeframeOB || testeurVisuelBot.timeframeLTF,
        tfConf: testeurVisuelBot.timeframeConfirmation || testeurVisuelBot.timeframeLTF,
        nivOB: testeurVisuelBot.niveauEntreeOB || 'BORD_EXTERNE',
        porteeOB: testeurVisuelBot.porteeDetectionOB || 'AVANT_CONFIRMATION_HTF',
        rangMinOB: testeurVisuelBot.rangMinOB ?? 2,
        maxTent: testeurVisuelBot.maxTentativesParSetupHTF ?? 4,
        cap: testeurVisuelBot.capitalInitial,
        risque: testeurVisuelBot.risquePourcent,
        params: testeurVisuelBot.parametresSMC,
        tfMono: testeurVisuelBot.modeFractal ? '' : timeframe,
      })
    : '';

  const timelineBotVisuel = useMemo(() => {
    if (!testeurVisuelBot?.actif) return null;
    const sourceM1 = donneesM1Chargees.length > 30 ? donneesM1Chargees : donneesCompletes;
    if (sourceM1.length < 20) return null;

    const resultatTimeline = calculerTimelineVisuelleBotSMC(sourceM1, {
      capitalInitial: testeurVisuelBot.capitalInitial,
      risquePourcent: testeurVisuelBot.risquePourcent,
      paire: paireCloud,
      spreadPips: testeurVisuelBot.spreadPips ?? (activerFraisCourtier ? spreadPips : 0),
      commissionPips: testeurVisuelBot.commissionPips ?? (activerFraisCourtier ? commissionPips : 0),
      timeframe: testeurVisuelBot.modeFractal ? testeurVisuelBot.timeframeLTF : timeframe,
      donneesM1: donneesM1Chargees.length > 30 ? donneesM1Chargees : undefined,
      modeFractal: {
        actif: testeurVisuelBot.modeFractal,
        timeframeHTF: testeurVisuelBot.timeframeHTF,
        timeframeLTF: testeurVisuelBot.timeframeLTF,
        timeframeOB: testeurVisuelBot.timeframeOB,
        timeframeConfirmation: testeurVisuelBot.timeframeConfirmation,
        modeEntreeFractal: testeurVisuelBot.modeEntreeFractal,
        plageRechercheHTF: testeurVisuelBot.plageRechercheHTF,
        niveauEntreeOB: testeurVisuelBot.niveauEntreeOB,
        porteeDetectionOB: testeurVisuelBot.porteeDetectionOB,
        rangMinOB: testeurVisuelBot.rangMinOB,
        maxTentativesParSetupHTF: testeurVisuelBot.maxTentativesParSetupHTF,
        filtreZoneOB: testeurVisuelBot.filtreZoneOB,
      },
      parametresSMC: testeurVisuelBot.parametresSMC,
    });

    // Pré-calcul unique des timestamps en ms (évite .map() à chaque tic pendant le défilement)
    const tradesAvecMs = resultatTimeline.rapport.trades.map((tr) => ({
      ...tr,
      tEntreeMs: convertirTempsEnMs(tr.dateEntree),
      tSortieMs: convertirTempsEnMs(tr.dateSortie),
    }));

    return {
      ...resultatTimeline,
      tradesAvecMs,
    };
  }, [cleConfigBotVisuel, donneesM1Chargees, paireCloud]); // eslint-disable-line react-hooks/exhaustive-deps

  // État en temps réel du Testeur Visuel à la bougie courante (1 seule boucle linéaire < 0.05 ms)
  const etatLiveTesteurVisuel = useMemo(() => {
    if (!testeurVisuelBot?.actif || !timelineBotVisuel || donneesCompletes.length === 0) return null;
    const bougieCourante = donneesCompletes[indexCourant];
    if (!bougieCourante) return null;
    const tCourantMs = convertirTempsEnMs(bougieCourante.time);

    const tradesAvecMs = timelineBotVisuel.tradesAvecMs;
    const tradesTermines = [];
    const tradesOuvertsJusquIci = [];
    let tradeEnCours: (typeof tradesAvecMs)[number] | null = null;
    let prochainTradeLTF: (typeof tradesAvecMs)[number] | null = null;
    let gagnants = 0;
    let perdants = 0;
    let pnlRealise = 0;

    for (let i = 0; i < tradesAvecMs.length; i++) {
      const tr = tradesAvecMs[i];
      if (tr.tEntreeMs <= tCourantMs) {
        tradesOuvertsJusquIci.push(tr);
        if (tr.tSortieMs <= tCourantMs && tr.tSortieMs > tr.tEntreeMs) {
          tradesTermines.push(tr);
          pnlRealise += tr.pnlMontant;
          if (tr.resultat === 'win') gagnants++;
          else if (tr.resultat === 'loss') perdants++;
        } else if (tr.tSortieMs > tCourantMs) {
          tradeEnCours = tr;
        }
      } else if (!prochainTradeLTF) {
        prochainTradeLTF = tr;
      }
    }

    const totalClotures = gagnants + perdants;
    const winrateLive = totalClotures > 0 ? Number(((gagnants / totalClotures) * 100).toFixed(1)) : 0;
    const capitalLive = Number((testeurVisuelBot.capitalInitial + pnlRealise).toFixed(2));
    const pnlPctLive = Number(((pnlRealise / testeurVisuelBot.capitalInitial) * 100).toFixed(2));

    let setupHTFActif = null;
    let prochainSetupHTF = null;
    const setupsHTF = timelineBotVisuel.setupsMaitresHTF;
    for (let i = 0; i < setupsHTF.length; i++) {
      const s = setupsHTF[i];
      if (s.tempsConfirmationMs <= tCourantMs && s.tempsFinVieMs > tCourantMs) {
        setupHTFActif = s;
      } else if (s.tempsConfirmationMs > tCourantMs && !prochainSetupHTF) {
        prochainSetupHTF = s;
      }
    }

    return {
      tCourantMs,
      tradesTermines,
      tradesOuvertsJusquIci,
      tradeEnCours,
      gagnants,
      perdants,
      winrateLive,
      pnlRealise: Number(pnlRealise.toFixed(2)),
      capitalLive,
      pnlPctLive,
      setupHTFActif,
      prochainSetupHTF,
      prochainTradeLTF,
      tousTrades: tradesAvecMs,
    };
  }, [testeurVisuelBot, timelineBotVisuel, donneesCompletes, indexCourant]);

  // Synchronisation automatique de la position active sur le graphique et pauses automatiques lors du défilement
  useEffect(() => {
    if (!testeurVisuelBot?.actif || !etatLiveTesteurVisuel || donneesCompletes.length === 0) return;

    const { tCourantMs, tradeEnCours, setupHTFActif } = etatLiveTesteurVisuel;

    // 1. Synchroniser l'ouverture de position du bot sur le graphique Replay
    if (tradeEnCours) {
      const dejaOuverteMemeTrade =
        positionActive &&
        !positionActive.estCloturee &&
        Math.abs(positionActive.prixEntree - tradeEnCours.prixEntree) < 0.00001 &&
        Math.abs(positionActive.stopLoss - tradeEnCours.stopLoss) < 0.00001;

      if (!dejaOuverteMemeTrade) {
        ouvrirPosition(
          tradeEnCours.direction,
          tradeEnCours.prixEntree,
          tradeEnCours.stopLoss,
          tradeEnCours.takeProfit
        );

        const cleTrade = `trade_${tradeEnCours.id}`;
        if (dernierEvenementNotifieRef.current !== cleTrade) {
          dernierEvenementNotifieRef.current = cleTrade;
          addToast(
            `🤖 [Bot Fractal] Position ${tradeEnCours.direction.toUpperCase()} ouverte @ ${tradeEnCours.prixEntree.toFixed(4)} | Petit SL: ${tradeEnCours.stopLoss.toFixed(4)} ➔ Grand TP: ${tradeEnCours.takeProfit.toFixed(4)} (${tradeEnCours.ratioRR}R)`,
            'success'
          );
          if (testeurVisuelBot.pauseAutoSurTradeLTF && estEnLecture) {
            setEstEnLecture(false);
          }
        }
      }
    }

    // 2. Pause automatique optionnelle lorsqu'un nouveau Setup Maître H4 vient d'être confirmé
    if (setupHTFActif) {
      const dureeBougieCouranteMs =
        donneesCompletes.length >= 2
          ? Math.abs(
              convertirTempsEnMs(donneesCompletes[1].time) -
                convertirTempsEnMs(donneesCompletes[0].time)
            )
          : 900000;

      if (Math.abs(tCourantMs - setupHTFActif.tempsConfirmationMs) <= dureeBougieCouranteMs * 1.5) {
        const cleSetup = `htf_${setupHTFActif.id}`;
        if (dernierEvenementNotifieRef.current !== cleSetup) {
          dernierEvenementNotifieRef.current = cleSetup;
          addToast(
            `🏛️ Nouveau Setup Maître ${testeurVisuelBot.timeframeHTF.toUpperCase()} (${setupHTFActif.type}) confirmé ! Plage [${setupHTFActif.prixSL_HTF.toFixed(4)} ➔ ${setupHTFActif.bornePlageHTF.toFixed(4)}] | Grand TP: ${setupHTFActif.prixTP_HTF.toFixed(4)}`,
            'info'
          );
          if (testeurVisuelBot.pauseAutoSurSetupHTF && estEnLecture) {
            setEstEnLecture(false);
          }
        }
      }
    }
  }, [
    testeurVisuelBot,
    etatLiveTesteurVisuel,
    donneesCompletes,
    positionActive,
    estEnLecture,
    ouvrirPosition,
    setEstEnLecture,
    addToast,
  ]);

  // Téléportation en 1 clic par dichotomie O(log N) vers un timestamp cible (Prochain Setup H4 ou Prochain Trade LTF)
  const sauterVersTimestampReplay = useCallback(
    (tempsCibleMs: number, reculBougiesAvant = 1, messageToast?: string) => {
      if (donneesCompletes.length === 0) return;
      let gauche = 0;
      let droite = donneesCompletes.length - 1;
      let idxTrouve = donneesCompletes.length - 1;
      while (gauche <= droite) {
        const milieu = (gauche + droite) >>> 1;
        if (convertirTempsEnMs(donneesCompletes[milieu].time) >= tempsCibleMs) {
          idxTrouve = milieu;
          droite = milieu - 1;
        } else {
          gauche = milieu + 1;
        }
      }
      const idxPositionne = Math.max(15, idxTrouve - reculBougiesAvant);
      setEstEnLecture(false);
      couperReplayAIndex(idxPositionne);
      // Double filet de sécurité (raf + léger délai) pour les sauts courts (<= 2 bougies)
      // ou après un recalcul d'indicateurs lourd : BacktestChart recadre aussi en synchrone.
      if (chartRef.current) {
        requestAnimationFrame(() => chartRef.current?.cadrerSurIndex(idxPositionne));
        setTimeout(() => chartRef.current?.cadrerSurIndex(idxPositionne), 120);
      }
      if (messageToast) {
        addToast(messageToast, 'info');
      }
    },
    [donneesCompletes, couperReplayAIndex, setEstEnLecture, addToast]
  );

  // Indicateurs actuellement attachés (visibles) sur le graphique
  const indicateursAttaches = useMemo(
    () => scriptsIndicateurs.filter((s) => s.visibleSurGraphique),
    [scriptsIndicateurs]
  );

  // Si l'indicateur sélectionné est masqué, on retombe automatiquement sur les trades DB
  const sourceNavigationEffective = useMemo(() => {
    if (sourceNavigationTrade === 'DB_MANUEL') return 'DB_MANUEL';
    const existeEncore = indicateursAttaches.some((s) => s.id === sourceNavigationTrade);
    return existeEncore ? sourceNavigationTrade : 'DB_MANUEL';
  }, [sourceNavigationTrade, indicateursAttaches]);

  const scriptNavigationActif = useMemo(
    () => indicateursAttaches.find((s) => s.id === sourceNavigationEffective) || null,
    [indicateursAttaches, sourceNavigationEffective]
  );

  // Évalue l'indicateur sélectionné sur l'historique complet chargé afin de repérer
  // les trades/signaux passés ET futurs. Zéro coût CPU quand 'DB_MANUEL' est sélectionné.
  const pointsNavigationIndicateur = useMemo(() => {
    if (!scriptNavigationActif || donneesCompletes.length === 0) return [];

    const paireActive = actif !== 'Aucun actif' && actif ? actif : paireCloud;
    const resultatsPrecedents: Array<{
      script: typeof scriptNavigationActif;
      resultat: NonNullable<ReturnType<typeof evaluerIndicateurScript>>;
    }> = [];
    let resultatCible: ReturnType<typeof evaluerIndicateurScript> = null;

    for (const script of indicateursAttaches) {
      const res = evaluerIndicateurScript(script.code, {
        bougies: donneesCompletes,
        timeframe,
        paire: paireActive,
        donneesM1: donneesM1Chargees.length > 0 ? donneesM1Chargees : undefined,
        scriptsActifs: indicateursAttaches,
        resultatsPrecedents,
        parametres: script.parametres || {},
      });

      if (script.id === scriptNavigationActif.id) {
        resultatCible = res;
        break;
      }

      if (res) {
        resultatsPrecedents.push({ script, resultat: res });
      }
    }

    return extrairePointsNavigationIndicateur(resultatCible, donneesCompletes);
  }, [
    scriptNavigationActif,
    indicateursAttaches,
    donneesCompletes,
    donneesM1Chargees,
    timeframe,
    actif,
    paireCloud,
  ]);

  // Permet de sauter au trade/signal précédent ou suivant depuis le dock flottant Replay
  // selon la source choisie : trades manuels DB ou indicateur attaché au graphique.
  const naviguerVersTradeFile = async (direction: 'precedent' | 'suivant') => {
    // 1️⃣ Mode DB manuelle : utilise la file filtrée si l'Atelier Tri & Zones est actif
    if (sourceNavigationEffective === 'DB_MANUEL' || !scriptNavigationActif) {
      let liste = modeAnnotation && fileTradesAnnotation.length > 0
        ? fileTradesAnnotation
        : tradesBacktestables;

      if (liste.length === 0 && !synchroTradesEnCours) {
        const synchronises = await handleSynchroniserTradesAnnotation(true);
        liste = synchronises
          .filter((t) => normaliserTempsAnnotationEnSecondes(extraireContexteReplay(t)?.timestamp) > 0)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      }

      if (liste.length === 0) {
        addToast('Aucun trade enregistré à parcourir.', 'info');
        return;
      }

      const indexActuel = tradeEnCoursAnnotationId
        ? liste.findIndex((t) => t.id === tradeEnCoursAnnotationId)
        : -1;

      let nouvelIndex = 0;
      if (direction === 'precedent') {
        nouvelIndex = indexActuel > 0 ? indexActuel - 1 : liste.length - 1;
      } else {
        nouvelIndex = indexActuel >= 0 && indexActuel + 1 < liste.length ? indexActuel + 1 : 0;
      }

      setEstEnLecture(false);
      await chargerTradePourAnnotation(liste[nouvelIndex]);
      return;
    }

    // 2️⃣ Mode indicateur attaché : saute vers le prochain ou précédent trade/signal détecté
    if (donneesCompletes.length === 0) {
      addToast('Charge d’abord des bougies pour parcourir cet indicateur.', 'info');
      return;
    }

    if (pointsNavigationIndicateur.length === 0) {
      addToast(
        `Aucun trade ou signal détecté par "${scriptNavigationActif.nom}" sur cet historique.`,
        'info'
      );
      return;
    }

    const tempsCourantSec = normaliserTempsAnnotationEnSecondes(
      donneesCompletes[indexCourant]?.time
    );
    const trouve = trouverProchainPointNavigation(
      pointsNavigationIndicateur,
      tempsCourantSec,
      direction
    );
    if (!trouve) return;

    // Recul à 0 bougie pour afficher immédiatement la bougie d'entrée / signal en mode Replay
    sauterVersTimestampReplay(
      trouve.point.tempsSec * 1000,
      0,
      `📈 ${scriptNavigationActif.nom} (${trouve.index + 1}/${pointsNavigationIndicateur.length}) — ${trouve.point.label}`
    );
  };

  // ─── Boucle de lecture du Replay Anti-Freeze (setTimeout auto-cadencé) ──────
  // Contrairement à setInterval qui empile les exécutions quand une frame dépasse le délai,
  // setTimeout n'ordonnance la bougie suivante qu'une fois la frame courante terminée.
  useEffect(() => {
    if (!estEnLecture) return;

    let annule = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const executerUnPas = () => {
      if (annule) return;

      // 1. Si un bot tourne (script ou Testeur Visuel MT5) et que la position est clôturée, on l'archive pour enchaîner
      const stateStore = useBacktestStore.getState();
      if (
        (botReplayActif || stateStore.testeurVisuelBot?.actif) &&
        stateStore.positionActive &&
        stateStore.positionActive.estCloturee
      ) {
        archiverPositionActive();
      }

      // 2. Faire avancer le graphique (2 bougies d'un coup en mode Turbo ×50 pour limiter les re-rendus)
      const nbPas = vitesseLecture <= 25 ? 2 : 1;
      let continuer = true;
      for (let p = 0; p < nbPas; p++) {
        continuer = avancerBougie();
        if (!continuer) break;
      }
      if (!continuer) {
        addToast('Replay terminé — fin des données disponibles.', 'info');
        return;
      }

      // 3. Si un bot automatique scriptable est activé en Replay Visuel
      if (botReplayActif) {
        const stateApres = useBacktestStore.getState();
        const indexActuel = stateApres.indexCourant;
        const posActuelle = stateApres.positionActive;

        if (!posActuelle && indexActuel >= 30) {
          const bougies = stateApres.donneesCompletes;
          const bougie = bougies[indexActuel];
          const debutFenetre = Math.max(0, indexActuel - 120);
          const fenetre = bougies.slice(debutFenetre, indexActuel + 1);

          const smc = calculerLuxAlgoSMC(fenetre);
          const swings = calculerProtectedSwings(fenetre);
          const zigzag = calculerZigZag(fenetre);
          const uvp = calculerUnmitigatedVolumeProfile(fenetre);

          // Évaluation dynamique des indicateurs en scripts avec télémétrie active
          const scriptsStockes = stateApres.scriptsIndicateurs.length > 0
            ? stateApres.scriptsIndicateurs
            : recupererIndicateursStockes();
          const scriptsDonnees: Record<string, any> = {};

          for (const s of scriptsStockes) {
            if (s.collecteActive) {
              try {
                const resScript = evaluerIndicateurScript(s.code, {
                  bougies: fenetre,
                  parametres: s.parametres || {},
                });
                if (resScript) {
                  scriptsDonnees[s.id] = resScript.donnees;
                }
              } catch (e) {
                // Silencieux
              }
            }
          }

          const decision = evaluerBotScript(botReplayActif.code, {
            bougie: bougie,
            index: indexActuel,
            historique: fenetre,
            indicateurs: {
              smc,
              swings,
              zigzag,
              uvp,
              scripts: scriptsDonnees,
              ...scriptsDonnees,
            },
            positionActive: null,
            compte: { capitalInitial: 10000, capitalActuel: 10000, tradesEffectues: stateApres.historiqueSimule.length },
            parametres: botReplayActif.parametres,
          });

          if (decision && (decision.action === 'BUY' || decision.action === 'SELL')) {
            const direction = decision.action === 'BUY' ? 'long' : 'short';
            const prixEntree = decision.prixEntree || bougie.close;
            const sl = decision.stopLoss || (direction === 'long' ? prixEntree * 0.995 : prixEntree * 1.005);
            const dist = Math.abs(prixEntree - sl);
            const ratio = Number(botReplayActif.parametres.ratioRR || 2.0);
            const tp = decision.takeProfit || (direction === 'long' ? prixEntree + dist * ratio : prixEntree - dist * ratio);

            ouvrirPosition(direction, prixEntree, sl, tp);
            addToast(`🤖 [${botReplayActif.nom}] Ordre ${decision.action} exécuté à ${prixEntree}`, 'info');
          }
        }
      }

      // Laisse au minimum 32ms (~30 FPS stables) au thread UI pour éviter toute saturation du navigateur
      if (!annule) {
        timerId = setTimeout(executerUnPas, Math.max(32, vitesseLecture));
      }
    };

    timerId = setTimeout(executerUnPas, Math.max(32, vitesseLecture));

    return () => {
      annule = true;
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [estEnLecture, vitesseLecture, avancerBougie, botReplayActif, archiverPositionActive, ouvrirPosition, addToast]);

  // ─── Automatisation du Journaling en 2 Étapes ───────────────────────────────
  const [initialisantPlanification, setInitialisantPlanification] = useState(false);
  const [initialisantResolution, setInitialisantResolution] = useState(false);

  // Modale mobile ultra-rapide (< 16ms) pour planifier/enregistrer un trade sans freeze
  const [modalMobileOuverte, setModalMobileOuverte] = useState(false);
  const [promiseCaptureMobile, setPromiseCaptureMobile] = useState<Promise<{ id: string; url: string; source: 'upload'; phase: 'avant' | 'apres'; storage_path?: string } | null> | null>(null);

  // Capture le graphique et upload vers Supabase — utilisée automatiquement ET manuellement
  // Retourne l'objet image prêt à insérer dans le formulaire, ou null si erreur
  const capturerGraphique = useCallback(async (phase: 'avant' | 'apres'): Promise<{ id: string; url: string; source: 'upload'; phase: 'avant' | 'apres'; storage_path?: string } | null> => {
    try {
      if (!chartRef.current) return null;
      const blob = await chartRef.current.takeScreenshot();
      if (!blob) return null;
      
      // On convertit le screenshot en base64 pour que ce soit instantané/offline-first
      const base64Url = await compresserEtConvertirEnBase64(blob);
      return { 
        id: crypto.randomUUID(), 
        url: base64Url, 
        source: 'upload' as const, 
        phase,
        storage_path: 'local_pending'
      };
    } catch (err) {
      console.error('❌ [Backtest] Échec de la capture :', err);
      return null;
    }
  }, []);

  // Calcule automatiquement la session de trading en fonction de l'heure UTC de la bougie d'entrée
  const detecterSession = (timestampUnix: number): string => {
    const date = new Date(timestampUnix * 1000);
    const heure = date.getUTCHours();
    // Session London : 07h00 - 12h00 UTC
    // Session New York : 12h00 - 20h00 UTC
    // Session Asian : 20h00 - 07h00 UTC
    if (heure >= 7 && heure < 12) return 'London';
    if (heure >= 12 && heure < 20) return 'New York';
    return 'Asian';
  };

  // Convertit un timestamp Unix en format d'heure HH:MM pour le formulaire
  const formaterHeure = (timestampUnix: number | undefined): string => {
    if (!timestampUnix) return '';
    const date = new Date(timestampUnix * 1000);
    const h = String(date.getUTCHours()).padStart(2, '0');
    const m = String(date.getUTCMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  };

  // Propose une unité de temps (timeframe) logique et supérieure pour le POI
  const calculerPoiTimeframe = (tfBacktest: string): string => {
    switch (tfBacktest) {
      case '1m': return 'M15';
      case '3m': return 'M15';
      case '5m': return 'H1';
      case '15m': return 'H1';
      case '30m': return 'H4';
      case '1h': return 'H4';
      case '4h': return 'D1';
      case '1d': return 'W1';
      default: return 'H1';
    }
  };

  const initialiserPlanificationTrade = useCallback(async (position: PositionSimulee, forcerDesktop: boolean = false) => {
    // 🚀 Sur mobile (smartphone) : ouverture instantanée de la modal tactile dédiée (< 16ms)
    // La capture d'écran s'effectue en arrière-plan sans bloquer l'interface
    if (estMobile && !forcerDesktop) {
      console.log('⚡ [Backtest] Ouverture instantanée de la modale mobile de planification');
      const capturePromise = capturerGraphique('avant');
      setPromiseCaptureMobile(capturePromise);
      setModalMobileOuverte(true);
      return;
    }

    // 1️⃣ Capture automatique du graphique EN PREMIER (mode bureau)
    const imageAvant = await capturerGraphique('avant');

    // 2️⃣ Activation de l'état d'initialisation pour faire sortir le drawer
    setInitialisantPlanification(true);

    const dateTexte = typeof position.dateEntree === 'number'
      ? new Date(position.dateEntree * 1000).toISOString().split('T')[0]
      : String(position.dateEntree).split('T')[0];

    const plannedDiff = Math.abs(position.takeProfit - position.prixEntree);
    const plannedRisk = Math.abs(position.prixEntree - position.stopLoss);
    const rrP = plannedRisk > 0 ? (plannedDiff / plannedRisk).toFixed(2) : '1.00';

    const imageAvant_obj = imageAvant ?? null;

    const timestampUnix = typeof position.dateEntree === 'number'
      ? position.dateEntree
      : Math.floor(new Date(position.dateEntree).getTime() / 1000);

    const contextReplay = {
      pair: actif !== 'Aucun actif' && actif ? actif : paireCloud,
      annee: anneeCloud,
      timeframe: timeframe,
      timestamp: timestampUnix,
      prixEntree: position.prixEntree,
      stopLoss: position.stopLoss,
      takeProfit: position.takeProfit,
      direction: position.direction,
      dureeEstimeeHeures: position.dureeEstimeeHeures,
      dureeEstimeeBougies: position.dureeEstimeeBougies,
      dureeEstimeeLargeur: position.dureeEstimeeLargeur,
    };

    const prefillObj = {
      pair: actif !== 'Aucun actif' && actif ? actif : paireCloud,
      direction: position.direction,
      date_backtested: dateTexte,
      result: 'win' as const,
      journal_type: journalDest,
      entry_price: position.prixEntree.toFixed(5),
      entry_sl: position.stopLoss.toFixed(5),
      entry_tp: position.takeProfit.toFixed(5),
      rr_planned: rrP,
      
      // -- Enrichissements intelligents --
      session: detecterSession(timestampUnix),
      entry_time: formaterHeure(timestampUnix),
      duree_estimee_heures: position.dureeEstimeeHeures !== undefined ? String(position.dureeEstimeeHeures) : '',
      duree_estimee_bougies: position.dureeEstimeeBougies !== undefined ? String(position.dureeEstimeeBougies) : '',
      
      biais_timeframe: mapperTimeframe(timeframe),
      biais_direction: position.direction === 'long' ? 'Haussier' : 'Baissier',
      poi_timeframe: calculerPoiTimeframe(timeframe),
      poi_type: 'Order Block',
      entry_timeframe: mapperTimeframe(timeframe),

      // Configuration des 3 sections d'avant-position
      biais_images: imageAvant_obj ? [imageAvant_obj] : [],
      poi_images: imageAvant_obj ? [imageAvant_obj] : [],
      entry_images: imageAvant_obj ? [imageAvant_obj] : [],
      backtest_context: contextReplay,
    };

    console.log("📡 [Backtest] Pré-remplissage Planification :", prefillObj);
    openNewTradeWithPrefill(prefillObj);

    setInitialisantPlanification(false);
  }, [actif, paireCloud, journalDest, timeframe, openNewTradeWithPrefill, capturerGraphique, estMobile]);

  const initialiserResolutionTrade = useCallback(async (position: PositionSimulee, forcerDesktop: boolean = false) => {
    // 🚀 Sur mobile (smartphone) : ouverture instantanée de la modal tactile dédiée (< 16ms)
    // La capture d'écran s'effectue en arrière-plan sans bloquer l'interface
    if (estMobile && !forcerDesktop) {
      console.log('⚡ [Backtest] Ouverture instantanée de la modale mobile de résolution');
      const capturePromise = capturerGraphique('apres');
      setPromiseCaptureMobile(capturePromise);
      setModalMobileOuverte(true);
      return;
    }

    // 1️⃣ Capture automatique du graphique EN PREMIER (mode bureau)
    const imageApres = await capturerGraphique('apres');

    // 2️⃣ Activation de l'état d'initialisation pour faire sortir le drawer
    setInitialisantResolution(true);

    const imageApres_obj = imageApres ?? null;

    const resultMapping = position.resultat === 'win' ? 'win' as const
      : position.resultat === 'loss' ? 'loss' as const
      : position.resultat === 'breakeven' ? 'breakeven' as const
      : 'missed' as const;

    const plannedDiff = Math.abs(position.takeProfit - position.prixEntree);
    const plannedRisk = Math.abs(position.prixEntree - position.stopLoss);
    const rrP = plannedRisk > 0 ? (plannedDiff / plannedRisk).toFixed(2) : '1.00';

    const realizedDiff = Math.abs((position.prixSortie || 0) - position.prixEntree);
    const rrR = position.resultat === 'missed'
      ? '0.00'
      : plannedRisk > 0 ? (realizedDiff / plannedRisk).toFixed(2) : '0';

    const timestampUnix = typeof position.dateEntree === 'number'
      ? position.dateEntree
      : Math.floor(new Date(position.dateEntree).getTime() / 1000);

    const timestampSortie = typeof position.dateSortie === 'number'
      ? position.dateSortie
      : position.dateSortie ? Math.floor(new Date(position.dateSortie).getTime() / 1000) : undefined;

    // Déterminer le type de sortie exact (TP, SL, ou Manuel)
    let exitType: 'tp' | 'sl' | 'manual' | 'breakeven' = 'manual';
    if (position.resultat === 'win') {
      exitType = 'tp';
    } else if (position.resultat === 'loss') {
      exitType = 'sl';
    } else if (position.resultat === 'breakeven') {
      exitType = 'breakeven';
    }

    const contextReplay = {
      pair: actif !== 'Aucun actif' && actif ? actif : paireCloud,
      annee: anneeCloud,
      timeframe: timeframe,
      timestamp: timestampUnix,
      prixEntree: position.prixEntree,
      stopLoss: position.stopLoss,
      takeProfit: position.takeProfit,
      direction: position.direction,
      dureeEstimeeHeures: position.dureeEstimeeHeures,
      dureeEstimeeBougies: position.dureeEstimeeBougies,
      dureeEstimeeLargeur: position.dureeEstimeeLargeur,
    };

    const prefillObj = {
      pair: actif !== 'Aucun actif' && actif ? actif : paireCloud,
      direction: position.direction,
      result: resultMapping,
      journal_type: journalDest,
      entry_price: position.prixEntree.toFixed(5),
      entry_sl: position.stopLoss.toFixed(5),
      entry_tp: position.takeProfit.toFixed(5),
      rr_planned: rrP,
      rr_realized: rrR,
      pnl: position.resultat === 'missed' ? 0 : (position.pnl !== undefined ? Number(position.pnl.toFixed(2)) : 0),
      duree_reelle_bougies: position.dureeReelleBougies !== undefined ? String(position.dureeReelleBougies) : '',
      
      // -- Enrichissements intelligents --
      session: detecterSession(timestampUnix),
      entry_time: formaterHeure(timestampUnix),
      exit_time: timestampSortie ? formaterHeure(timestampSortie) : '',
      exit_type: exitType,
      duree_estimee_heures: position.dureeEstimeeHeures !== undefined ? String(position.dureeEstimeeHeures) : '',
      duree_estimee_bougies: position.dureeEstimeeBougies !== undefined ? String(position.dureeEstimeeBougies) : '',
      
      biais_timeframe: mapperTimeframe(timeframe),
      poi_timeframe: calculerPoiTimeframe(timeframe),
      entry_timeframe: mapperTimeframe(timeframe),

      entry_images: imageApres_obj ? [imageApres_obj] : [],
      backtest_context: contextReplay,
    };

    console.log("📡 [Backtest] Pré-remplissage Résolution :", prefillObj);
    openNewTradeWithPrefill(prefillObj);

    setInitialisantResolution(false);
  }, [actif, paireCloud, journalDest, timeframe, openNewTradeWithPrefill, capturerGraphique, estMobile]);

  // Permet à l'utilisateur sur mobile d'ouvrir le grand formulaire complet avec confluences
  const handleOuvrirFormulaireComplet = useCallback(() => {
    setModalMobileOuverte(false);
    if (!positionActive) return;
    if (!positionActive.estCloturee) {
      initialiserPlanificationTrade(positionActive, true);
    } else {
      initialiserResolutionTrade(positionActive, true);
    }
  }, [positionActive, initialiserPlanificationTrade, initialiserResolutionTrade]);

  // Hook pour observer l'ouverture d'une nouvelle position active (Étape 1) - Déclenchement auto désactivé
  const lastPositionRef = useRef<PositionSimulee | null>(null);
  useEffect(() => {
    if (!positionActive) {
      lastPositionRef.current = null;
    }
  }, [positionActive]);

  // Hook pour observer la clôture d'une position active (Étape 2) - Toast informatif
  const lastClotureRef = useRef<boolean>(false);
  useEffect(() => {
    if (!positionActive || !positionActive.estCloturee) {
      lastClotureRef.current = false;
      return;
    }

    if (positionActive.estCloturee && !lastClotureRef.current) {
      lastClotureRef.current = true;
      if (positionActive.resultat === 'missed') {
        addToast("🟡 Position Manquée : Le cours a atteint l'objectif sans déclencher l'ordre d'entrée !", "info");
      } else if (positionActive.resultat === 'win') {
        addToast("🎯 Take Profit atteint !", "success");
      } else if (positionActive.resultat === 'loss') {
        addToast("❌ Stop Loss touché !", "error");
      }
    }
  }, [positionActive, addToast]);


  // ─── Raccourcis clavier ─────────────────────────────────────────────────────
  useEffect(() => {
    const gererTouche = (e: KeyboardEvent) => {
      const baliseActive = document.activeElement?.tagName;
      const dansChampSaisie = baliseActive === 'INPUT' || baliseActive === 'TEXTAREA' || baliseActive === 'SELECT';

      // Espace : basculer Play/Pause (ne pas intercepter dans les champs de saisie)
      if (e.code === 'Space' && !dansChampSaisie) {
        e.preventDefault();
        setEstEnLecture(!estEnLecture);
      }
      // Flèche droite : avancer d'une bougie
      if (e.code === 'ArrowRight' && !dansChampSaisie) {
        e.preventDefault();
        avancerBougie();
      }
      // Flèche gauche : reculer d'une bougie
      if (e.code === 'ArrowLeft' && !dansChampSaisie) {
        e.preventDefault();
        reculerBougie();
      }
      // Raccourcis Mode Studio IA (identiques à MT5 : Haut=BUY, Bas=SELL, N=FAUX)
      if (modeStudioIA && !capturantIA && !dansChampSaisie) {
        if (e.code === 'ArrowUp') {
          e.preventDefault();
          capturerSetupIARef.current('buy_setup');
        } else if (e.code === 'ArrowDown') {
          e.preventDefault();
          capturerSetupIARef.current('sell_setup');
        } else if (e.code === 'KeyN') {
          e.preventDefault();
          capturerSetupIARef.current('no_setup');
        }
      }
      // Échap : quitter plein écran et revenir au curseur
      if (e.code === 'Escape') {
        if (estPleinEcran) {
          basculerPleinEcran();
        }
        setOutilActif(null);
      }
    };
    window.addEventListener('keydown', gererTouche);
    return () => window.removeEventListener('keydown', gererTouche);
  }, [estEnLecture, avancerBougie, reculerBougie, setEstEnLecture, estPleinEcran, basculerPleinEcran, modeStudioIA, capturantIA]);

  // ─── Importation CSV (Supporte la sélection multiple .csv et .csv.gz) ──────
  const gererCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fichiers = e.target.files;
    if (!fichiers || fichiers.length === 0) return;
    setChargement(true);
    try {
      let toutesBougiesM1: Bougie[] = [];
      let anneeStart = 2025;
      let nomActif = '';

      // Lecture et combinaison de tous les fichiers sélectionnés
      for (let i = 0; i < fichiers.length; i++) {
        const fichier = fichiers[i];
        let texteCsv = '';
        if (fichier.name.endsWith('.gz')) {
          const stream = fichier.stream().pipeThrough(new DecompressionStream('gzip'));
          const reponse = new Response(stream);
          texteCsv = await reponse.text();
        } else {
          texteCsv = await fichier.text();
        }
        
        const bougiesM1 = parserCsvPrix(texteCsv);
        toutesBougiesM1 = toutesBougiesM1.concat(bougiesM1);

        if (!nomActif) nomActif = fichier.name.replace(/\.csv(\.gz)?$/, '').split('_')[0];
        
        const anneeTrouvee = fichier.name.match(/\d{4}/);
        if (anneeTrouvee) {
          const annee = parseInt(anneeTrouvee[0]);
          if (annee < anneeStart || i === 0) anneeStart = annee;
        }
      }

      // Trier toutes les bougies par ordre chronologique
      toutesBougiesM1.sort((a, b) => {
        const tA = typeof a.time === 'number' ? a.time : new Date(a.time).getTime() / 1000;
        const tB = typeof b.time === 'number' ? b.time : new Date(b.time).getTime() / 1000;
        return tA - tB;
      });

      const paireActuelle = nomActif.toUpperCase() || 'INCONNU';

      setDonneesM1Chargees(toutesBougiesM1);
      setDonneesM1(toutesBougiesM1);
      setAnneeMinimumChargee(anneeStart);
      setPaireCloud(paireActuelle);
      setAnneeCloud(String(anneeStart));

      // Sauvegarde dans IndexedDB pour permettre l'utilisation et le replay 100% offline
      await sauvegarderBougiesM1Cache(paireActuelle, String(anneeStart), toutesBougiesM1);

      // Agréger pour le timeframe actif
      const bougiesAgregees = agregerBougies(toutesBougiesM1, timeframe);
      chargerDonnees(bougiesAgregees, paireActuelle);
      addToast(`${fichiers.length} fichier(s) lus — ${toutesBougiesM1.length} bougies agrégées en ${timeframe}`, 'success');
    } catch (err: any) {
      addToast(err.message || 'Erreur lors de la lecture des fichiers', 'error');
    } finally {
      setChargement(false);
      e.target.value = '';
    }
  };

  // ─── Téléchargement Cloud Multi-Miroirs (avec système de fallback automatique) ─
  /**
   * Télécharge un fichier Forex compressé (.csv.gz) depuis le Cloud avec basculement automatique sur plusieurs miroirs.
   * Résout les blocages et les timeouts réseau en tentant GitHub Raw en priorité.
   * 
   * Exemple :
   * const reponse = await telechargerFichierCloud('EURUSD_M1_2025.csv.gz');
   */
  const telechargerFichierCloud = async (nomFichier: string): Promise<Response> => {
    // Miroirs en ordre de priorité — GitHub Raw est le plus fiable pour les fichiers publics
    const miroirs = [
      `https://raw.githubusercontent.com/fre-max/Forex_Data/main/forex_data/${nomFichier}`,
      `https://github.com/fre-max/Forex_Data/raw/main/forex_data/${nomFichier}`,
      `https://cdn.jsdelivr.net/gh/fre-max/Forex_Data@main/forex_data/${nomFichier}`,
      `https://cdn.statically.io/gh/fre-max/Forex_Data/main/forex_data/${nomFichier}`,
    ];

    // Résumé des tentatives pour afficher un message d'erreur utile à l'utilisateur
    const tentatives: string[] = [];
    let derniereErreur: Error | null = null;

    for (const url of miroirs) {
      try {
        console.log(`📡 [Cloud Loader] Tentative sur : ${url}`);
        // Timeout de 25s — assez long pour les connexions mobiles lentes
        const controleur = new AbortController();
        const idTimeout = setTimeout(() => controleur.abort(), 25000);

        // mode: 'cors' est explicite pour éviter les requêtes opaque sur les CDN
        const reponse = await fetch(url, {
          signal: controleur.signal,
          mode: 'cors',
          cache: 'default',
        });
        clearTimeout(idTimeout);

        if (reponse.ok) {
          console.log(`✅ [Cloud Loader] Succès sur : ${url}`);
          return reponse;
        } else {
          const msg = `HTTP ${reponse.status} sur ${url}`;
          console.warn(`⚠️ [Cloud Loader] ${msg}`);
          tentatives.push(msg);
          derniereErreur = new Error(msg);
        }
      } catch (erreur: any) {
        const message = erreur?.name === 'AbortError'
          ? `Timeout (25s) sur ${url}`
          : `${erreur?.message || String(erreur)} — sur ${url}`;
        console.warn(`⚠️ [Cloud Loader] Échec miroir : ${message}`);
        tentatives.push(message);
        derniereErreur = erreur;
      }
    }

    // Message d'erreur détaillé avec toutes les tentatives pour faciliter le debug
    const detail = tentatives.map((t, i) => `${i + 1}. ${t}`).join('\n');
    throw new Error(
      `Impossible de télécharger ${nomFichier}.\n\nTentatives échouées :\n${detail}\n\nVérifie ta connexion ou charge un fichier CSV localement.`
    );
  };

  /**
   * Décompresse un fichier gzip en texte de manière universelle.
   * Tente d'abord le DecompressionStream natif du navigateur, et bascule sur pako
   * si la WebView Android ne fournit pas de flux de décompression complet.
   */
  const decompresserGzipEnTexte = async (reponse: Response): Promise<string> => {
    const buffer = await reponse.arrayBuffer();

    // 1. Essai avec DecompressionStream natif
    if (typeof DecompressionStream !== 'undefined') {
      try {
        const blob = new Blob([buffer]);
        const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
        const texte = await new Response(stream).text();
        if (texte && texte.length > 0) return texte;
      } catch (e) {
        console.warn('⚠️ [Decompress] Fallback vers le décompresseur pako:', e);
      }
    }

    // 2. Fallback universel pako (supporté sur 100% des smartphones Android et iOS)
    const pako = await import('pako');
    return pako.ungzip(new Uint8Array(buffer), { to: 'string' });
  };

  // ─── Chargement Cloud / Cache Local depuis IndexedDB ───────────────────────
  const chargerDonneesCloud = async (
    paireSel: string,
    anneeSel: string,
    targetTimestamp?: number,
    targetTimeframe?: string,
    targetPosition?: ContexteRestaurationReplay['position']
  ) => {
    setChargement(true);
    setErreur(null);
    try {
      const activeTf = targetTimeframe || timeframe;
      
      // 1️⃣ Chargement depuis le cache local IndexedDB ou le Cloud (supporte aussi les plages multi-années '2023-2025')
      const bougiesM1 = await chargerBougiesM1(paireSel, anneeSel);

      setDonneesM1Chargees(bougiesM1);
      setDonneesM1(bougiesM1);
      const anneeInt = parseInt(anneeSel.split('-')[0], 10);
      setAnneeMinimumChargee(anneeInt);

      // Mémoriser la paire et l'année dans le store (persisté en sessionStorage)
      setPaireCloud(paireSel.toUpperCase());
      setAnneeCloud(anneeSel);

      // Agréger pour le timeframe actif
      const bougiesAgregees = agregerBougies(bougiesM1, activeTf);
      chargerDonnees(bougiesAgregees, paireSel.toUpperCase());

      // Si un timestamp de ciblage est spécifié (restauration de trade / Replay Link)
      if (targetTimestamp !== undefined) {
        const targetTimeVal = targetTimestamp;
        let indexTrouve = -1;

        // 1. Recherche exacte
        indexTrouve = bougiesAgregees.findIndex((b) => {
          const tempsSec: number = typeof b.time === 'number' ? b.time : Math.floor(new Date(b.time).getTime() / 1000);
          return tempsSec === targetTimeVal;
        });

        // 2. Si non trouvé exactement (ex: trade pris en cours de bougie H1 ou M15),
        // on cherche la dernière bougie dont le timestamp est <= targetTimeVal
        if (indexTrouve === -1) {
          for (let i = bougiesAgregees.length - 1; i >= 0; i--) {
            const rawTime = bougiesAgregees[i].time;
            const tempsSec: number = typeof rawTime === 'number'
              ? rawTime
              : Math.floor(new Date(rawTime).getTime() / 1000);
            if (tempsSec <= targetTimeVal) {
              indexTrouve = i;
              break;
            }
          }
        }

        if (indexTrouve >= 0 && indexTrouve < bougiesAgregees.length) {
          // 👉 POSITION EXACTE : la bougie courante est PRÉCISÉMENT la bougie d'entrée du trade
          const indexCible = indexTrouve;
          console.log(`🎯 [Replay Link] Replay positionné au moment EXACT de la prise de position (index ${indexCible}, bougie ${bougiesAgregees[indexCible].time})`);

          // 3. Si une position est fournie, on initialise directement l'objet position active pour l'afficher sur le graphique
          let positionActiveRestauree: PositionSimulee | null = null;
          if (targetPosition && targetPosition.prixEntree) {
            const bougieEntree = bougiesAgregees[indexCible];
            positionActiveRestauree = {
              direction: targetPosition.direction,
              prixEntree: targetPosition.prixEntree,
              stopLoss: targetPosition.stopLoss,
              takeProfit: targetPosition.takeProfit,
              dateEntree: bougieEntree.time,
              indexEntree: indexCible,
              dureeEstimeeLargeur: targetPosition.dureeEstimeeLargeur ?? 30,
              dureeEstimeeBougies: targetPosition.dureeEstimeeBougies ?? 12,
              dureeEstimeeHeures: targetPosition.dureeEstimeeHeures,
              tradeIdSupabase: targetPosition.tradeIdSupabase,
              estCloturee: false,
            };
            console.log(`📦 [Replay Link] Objet position restauré et affiché sur le graphique :`, positionActiveRestauree);
          }

          useBacktestStore.setState({
            indexCourant: indexCible,
            positionActive: positionActiveRestauree,
            historiqueSimule: [],
            estEnLecture: false,
          });

          // 4. Cadrage du graphique sur la bougie d'entrée avec du recul à gauche pour voir le setup
          // Double temporisation pour garantir le cadrage même lors du premier montage du canvas
          setTimeout(() => {
            if (chartRef.current) {
              chartRef.current.cadrerSurIndex(indexCible, 50);
            }
          }, 150);
          setTimeout(() => {
            if (chartRef.current) {
              chartRef.current.cadrerSurIndex(indexCible, 50);
            }
          }, 500);
        } else {
          console.warn(`[Replay Link] Impossible de trouver la bougie pour le timestamp ${targetTimestamp}`);
        }
      }

      addToast(`${paireSel.toUpperCase()} (${anneeSel}) — Données chargées et agrégées en ${activeTf}`, 'success');
    } catch (err: any) {
      console.error(err);
      const estHorsLigne = typeof navigator !== 'undefined' && !navigator.onLine;
      const messageErreur = estHorsLigne
        ? `Mode Hors-ligne : L'historique pour ${paireSel.toUpperCase()} (${anneeSel}) n'a pas encore été téléchargé sur cet appareil.`
        : (err.message || "Erreur lors du chargement des données.");
      
      setErreur(messageErreur);
      addToast(messageErreur, "error");
    } finally {
      setChargement(false);
    }
  };


  // ─── Défilement Infini : Chargement automatique de l'année précédente ──────
  const chargerAnneePrecedenteCloud = useCallback(async () => {
    if (isFetchingPrevYear.current || anneeMinimumChargee <= 2000 || donneesM1Chargees.length === 0) return;
    
    isFetchingPrevYear.current = true;
    const anneePrecedente = anneeMinimumChargee - 1;
    const paireActive = paireCloud.toUpperCase();
    const nomFichier = `${paireActive}_M1_${anneePrecedente}.csv.gz`;

    console.log(`☁️ [Cloud Loader] Chargement de l'année ${anneePrecedente} depuis le Cloud...`);
    
    try {
      const reponse = await telechargerFichierCloud(nomFichier);
      const texteCsv = await decompresserGzipEnTexte(reponse);
      const anciennesBougiesM1 = parserCsvPrix(texteCsv);

      const nouvellesBougiesM1 = [...anciennesBougiesM1, ...donneesM1Chargees];
      setDonneesM1Chargees(nouvellesBougiesM1);
      setDonneesM1(nouvellesBougiesM1);
      setAnneeMinimumChargee(anneePrecedente);

      const anciennesBougiesAgregees = agregerBougies(anciennesBougiesM1, timeframe);
      
      const injecterDonneesPrecedentes = useBacktestStore.getState().injecterDonneesPrecedentes;
      injecterDonneesPrecedentes(anciennesBougiesAgregees);

      console.log(`✅ [Cloud Loader] Année ${anneePrecedente} fusionnée avec succès (${anciennesBougiesAgregees.length} nouvelles bougies en ${timeframe})`);
    } catch (err: any) {
      console.error(`[Cloud Loader] Erreur lors du chargement de l'année ${anneePrecedente}:`, err);
    } finally {
      isFetchingPrevYear.current = false;
    }
  }, [anneeMinimumChargee, paireCloud, donneesM1Chargees, timeframe, addToast]);

  // ─── Export d'un trade simulé vers le formulaire du Journal ─────────────────
  const exporterVersJournal = async (trade: PositionSimulee) => {
    const tradeUid = `${trade.dateEntree}-${trade.prixEntree}`;
    console.log('🚀 [Backtest] Début de l\'exportation du trade vers le journal :', journalDest);
    setExportantTradeId(tradeUid);

    let imageUrlPublic = '';
    try {
      if (chartRef.current) {
        const blob = await chartRef.current.takeScreenshot();
        if (blob) {
          console.log('📡 [Backtest] Conversion de la capture en Base64 locale...');
          imageUrlPublic = await compresserEtConvertirEnBase64(blob);
          console.log('✅ [Backtest] Capture d\'écran convertie !');
        }
      }
    } catch (err) {
      console.error('❌ [Backtest] Échec de la génération de la capture Base64 :', err);
      addToast('Impossible de générer la capture du graphique. Le trade sera pré-rempli sans image.', 'info');
    } finally {
      setExportantTradeId(null);
    }

    const dateTexte = typeof trade.dateEntree === 'number'
      ? new Date(trade.dateEntree * 1000).toISOString().split('T')[0]
      : String(trade.dateEntree).split('T')[0];

    const gain = Math.abs(trade.takeProfit - trade.prixEntree);
    const risque = Math.abs(trade.prixEntree - trade.stopLoss);
    const rr = risque > 0 ? (gain / risque).toFixed(2) : '1.00';
    const rrRealise = trade.resultat === 'win' ? rr : trade.resultat === 'loss' ? '-1.00' : '0';

    // Prépare l'image avec un ID unique pour le pré-remplissage
    const imageElement = imageUrlPublic ? {
      id: crypto.randomUUID(),
      url: imageUrlPublic,
      source: 'upload' as const,
      phase: 'avant' as const,
      storage_path: 'local_pending'
    } : null;

    // Prépare l'objet de pré-remplissage selon le type de journal
    const localPrefill: any = {
      pair: actif !== 'Aucun actif' && actif ? actif : paireCloud,
      direction: trade.direction,
      date_backtested: dateTexte,
      result: trade.resultat,
      journal_type: journalDest,
      duree_estimee_heures: trade.dureeEstimeeHeures !== undefined && trade.dureeEstimeeHeures !== null ? String(trade.dureeEstimeeHeures) : '',
      duree_estimee_bougies: trade.dureeEstimeeBougies !== undefined && trade.dureeEstimeeBougies !== null ? String(trade.dureeEstimeeBougies) : '',
      duree_reelle_bougies: trade.dureeReelleBougies !== undefined && trade.dureeReelleBougies !== null ? String(trade.dureeReelleBougies) : '',
    };

    // Adapte la configuration de l'export en fonction du journal sélectionné
    if (journalDest === 'global') {
      localPrefill.entry_price = trade.prixEntree.toFixed(5);
      localPrefill.entry_sl = trade.stopLoss.toFixed(5);
      localPrefill.entry_tp = trade.takeProfit.toFixed(5);
      localPrefill.rr_planned = rr;
      localPrefill.rr_realized = rrRealise;
      localPrefill.exit_type = trade.resultat === 'win' ? 'tp' : trade.resultat === 'loss' ? 'sl' : 'breakeven';
      localPrefill.entry_images = imageElement ? [imageElement] : [];
    } else if (journalDest === 'bias') {
      localPrefill.biais_timeframe = mapperTimeframe(timeframe);
      localPrefill.biais_direction = trade.direction === 'long' ? 'Haussier' : 'Baissier';
      localPrefill.biais_images = imageElement ? [imageElement] : [];
    } else if (journalDest === 'poi') {
      localPrefill.poi_timeframe = mapperTimeframe(timeframe);
      localPrefill.poi_images = imageElement ? [imageElement] : [];
      // On pré-remplit également les prix pour faciliter la saisie
      localPrefill.entry_price = trade.prixEntree.toFixed(5);
      localPrefill.entry_sl = trade.stopLoss.toFixed(5);
      localPrefill.entry_tp = trade.takeProfit.toFixed(5);
    } else if (journalDest === 'confirmation') {
      localPrefill.entry_timeframe = mapperTimeframe(timeframe);
      localPrefill.entry_price = trade.prixEntree.toFixed(5);
      localPrefill.entry_sl = trade.stopLoss.toFixed(5);
      localPrefill.entry_tp = trade.takeProfit.toFixed(5);
      localPrefill.rr_planned = rr;
      localPrefill.rr_realized = rrRealise;
      localPrefill.exit_type = trade.resultat === 'win' ? 'tp' : trade.resultat === 'loss' ? 'sl' : 'breakeven';
      localPrefill.entry_images = imageElement ? [imageElement] : [];
    }

    console.log('📡 [Backtest] Pré-remplissage du formulaire avec :', localPrefill);
    openNewTradeWithPrefill(localPrefill);
    addToast(`Formulaire du journal (${journalDest}) pré-rempli avec succès !`, 'success');
  };

  // ─── Capture manuelle à la volée ─────────────────────────────────────────────
  // Permet à l'utilisateur de prendre une capture d'écran du graphique à tout moment
  // et de l'associer directement à la bonne section (Biais, POI ou Entrée).
  // Cela permet par exemple d'enregistrer des analyses de Biais HTF au tout début du trade.
  const effectuerCaptureManuelle = async (cible: 'biais' | 'poi' | 'entry_avant' | 'entry_apres') => {
    console.log('🚀 [Workspace] ① effectuerCaptureManuelle démarrée, cible =', cible);
    setMenuCaptureOuvert(false);
    setCapturantManuel(true);

    let imageUrlPublic = '';
    try {
      console.log('🚀 [Workspace] ② chartRef.current =', chartRef.current ? 'OK' : 'NULL ❌');
      if (chartRef.current) {
        console.log('🚀 [Workspace] ③ Appel takeScreenshot()...');
        const blob = await chartRef.current.takeScreenshot();
        console.log('🚀 [Workspace] ④ blob =', blob ? `OK (${blob.size} octets)` : 'NULL ❌');
        if (blob) {
          console.log('🚀 [Workspace] ⑤ Conversion en Base64 local...');
          imageUrlPublic = await compresserEtConvertirEnBase64(blob);
          console.log('🚀 [Workspace] ⑥ Capture d\'écran convertie !');
        } else {
          console.warn('⚠️ [Workspace] blob null → on continue SANS image');
        }
      } else {
        console.warn('⚠️ [Workspace] chartRef.current NULL → pas de capture');
      }
    } catch (err) {
      console.error('❌ [Backtest] Échec de la capture manuelle Base64 :', err);
      addToast('Impossible de générer la capture.', 'error');
      setCapturantManuel(false);
      return;
    }

    setCapturantManuel(false);
    console.log('🚀 [Workspace] ⑨ Construction du prefillData...');

    // Initialisation du formulaire pré-rempli avec les champs de base requis
    const localPrefill: any = {
      pair: actif !== 'Aucun actif' ? actif : paireCloud,
      date_backtested: new Date().toISOString().split('T')[0],
      journal_type: 'global',
    };

    // Si une position est actuellement ouverte ou tracée, on l'utilise pour pré-remplir la direction et les prix
    if (positionActive) {
      localPrefill.direction = positionActive.direction;
      localPrefill.entry_price = positionActive.prixEntree.toFixed(5);
      localPrefill.entry_sl = positionActive.stopLoss.toFixed(5);
      localPrefill.entry_tp = positionActive.takeProfit.toFixed(5);
      
      const gain = Math.abs(positionActive.takeProfit - positionActive.prixEntree);
      const risque = Math.abs(positionActive.prixEntree - positionActive.stopLoss);
      localPrefill.rr_planned = risque > 0 ? (gain / risque).toFixed(2) : '1.00';
    }

    // Objet image conforme aux schémas d'images d'étapes
    const imageElement = {
      id: crypto.randomUUID(),
      url: imageUrlPublic,
      source: 'upload' as const,
      phase: (cible === 'entry_apres' ? 'apres' as const : 'avant' as const),
      storage_path: 'local_pending'
    };

    // Selon la cible choisie, on injecte l'image dans le bon tableau et configure le type de journal
    if (cible === 'biais') {
      localPrefill.journal_type = 'bias';
      localPrefill.biais_images = [imageElement];
    } else if (cible === 'poi') {
      localPrefill.journal_type = 'poi';
      localPrefill.poi_images = [imageElement];
    } else if (cible === 'entry_avant') {
      localPrefill.journal_type = 'confirmation';
      localPrefill.entry_images = [imageElement];
    } else if (cible === 'entry_apres') {
      localPrefill.journal_type = 'global';
      localPrefill.entry_images = [imageElement];
      if (positionActive?.prixSortie) {
        localPrefill.result = positionActive.resultat;
      }
    }

    console.log('🚀 [Workspace] ⑩ prefillData :', localPrefill);
    console.log('🚀 [Workspace] ⑪ Appel openNewTradeWithPrefill...');
    openNewTradeWithPrefill(localPrefill);
    console.log('🚀 [Workspace] ⑫ TERMINÉ ✅');
    addToast('Capture d\'écran chargée ! Complète les détails du trade.', 'success');
  };

  // ─── Calcul du PnL flottant de la position active ────────────────────────────
  const prixActuel = donneesCompletes[indexCourant]?.close ?? 0;
  const pnlFlottant = positionActive
    ? positionActive.direction === 'long'
      ? ((prixActuel - positionActive.prixEntree) / positionActive.prixEntree) * 100
      : ((positionActive.prixEntree - prixActuel) / positionActive.prixEntree) * 100
    : null;

  // ─── Winrate de la session ────────────────────────────────────────────────────
  const wins = historiqueSimule.filter((t) => t.resultat === 'win').length;
  const winrate = historiqueSimule.length > 0 ? Math.round((wins / historiqueSimule.length) * 100) : 0;

  // ─── Rendu ─────────────────────────────────────────────────────────────────
  return (
    <div className={`flex flex-col overflow-hidden transition-colors duration-200 ${C.bgWorkspace}
      ${estPleinEcran ? 'fixed inset-0 z-[200] w-screen h-screen' : 'flex-1 h-full min-h-0'}`}
    >

      {/* ══════════════════════════════════════════════════════════ */}
      {/* BARRE SUPÉRIEURE — Masquée en Mode Plein Écran Total      */}
      {/* ══════════════════════════════════════════════════════════ */}
      {!estPleinEcran && (
        <div className={`flex items-center gap-2 px-4 h-12 border-b flex-shrink-0 overflow-x-auto whitespace-nowrap scrollbar-none ${C.bgHeader}`}>



        {/* Sélection du journal de destination */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className={`text-[11px] ${C.textMuted}`}>Journal :</span>
          <select
            value={journalDest}
            onChange={(e) => setJournalDest(e.target.value as any)}
            className={`border-0 rounded px-2 py-1 text-[12px] font-semibold outline-none focus:ring-1 focus:ring-[#2962ff] cursor-pointer ${C.select}`}
            title="Journal de trading de destination"
          >
            <option value="global">📋 Global</option>
            <option value="bias">🎯 Biais</option>
            <option value="poi">🗺️ POI</option>
            <option value="confirmation">⚡ Confirmation</option>
          </select>
        </div>

        {/* Import CSV multi-fichiers */}
        <input type="file" accept=".csv,.gz" multiple ref={fileInputRef} onChange={gererCsv} className="hidden" />
        <button
          onClick={() => fileInputRef.current?.click()}
          className={`flex-shrink-0 px-3 py-1 text-[12px] font-medium rounded transition-colors flex items-center gap-1.5 ${C.btnBase}`}
        >
          📁 CSV
        </button>
 
        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />
 
        {/* Import Cloud (GitHub CDN) */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <select
            value={paireCloud}
            onChange={(e) => setPaireCloud(e.target.value)}
            className={`border-0 rounded px-1.5 py-1 text-[12px] font-semibold outline-none focus:ring-1 focus:ring-[#2962ff] cursor-pointer ${C.select}`}
            title="Sélectionner l'actif Forex à charger depuis le Cloud"
          >
            {PAIRES_CLOUD_DISPONIBLES.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
 
          <select
            value={anneeCloud}
            onChange={(e) => setAnneeCloud(e.target.value)}
            className={`border-0 rounded px-1.5 py-1 text-[12px] font-semibold outline-none focus:ring-1 focus:ring-[#2962ff] cursor-pointer ${C.select}`}
            title="Sélectionner l'année ou la période cumulée multi-années"
          >
            <optgroup label="✨ Séances Multi-Années Cumulées">
              {PRESETS_MULTI_ANNEES.map((preset) => (
                <option key={preset.valeur} value={preset.valeur}>
                  {preset.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="📅 Années Individuelles">
              {ANNEES_CLOUD_DISPONIBLES.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </optgroup>
          </select>
 
          <button
            onClick={() => chargerDonneesCloud(paireCloud, anneeCloud)}
            disabled={chargement}
            className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded disabled:opacity-50 transition-colors flex items-center gap-1.5 ${C.btnBase}`}
            title="Charger l'historique M1 depuis ton dépôt GitHub public"
          >
            {chargement ? '⌛' : '☁️ Cloud'}
          </button>
        </div>

        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />

        {/* Contrôle réaliste des frais de courtier (Spread + Commission en pips) */}
        <div
          className="flex items-center gap-1.5 flex-shrink-0"
          title="Déduit automatiquement le spread et la commission courtier de chaque trade simulé (et avertit si le Stop Loss est trop serré)"
        >
          <button
            type="button"
            onClick={() => setActiverFraisCourtier(!activerFraisCourtier)}
            className={`px-2 py-1 text-[11px] font-semibold rounded transition-colors flex items-center gap-1 border ${
              activerFraisCourtier
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                : `${C.btnBase} border-transparent opacity-70`
            }`}
          >
            <span>💸</span>
            <span>Frais {activerFraisCourtier ? 'ON' : 'OFF'}</span>
          </button>

          {activerFraisCourtier && (
            <>
              <label className="flex items-center gap-1 text-[11px]">
                <span className={C.textMuted}>Spread</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.1}
                  value={spreadPips}
                  onChange={(e) => setSpreadPips(Number(e.target.value))}
                  aria-label="Spread courtier en pips"
                  className={`w-12 rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold text-center outline-none focus:ring-1 focus:ring-[#2962ff] ${C.select}`}
                />
                <span className={C.textMuted}>p</span>
              </label>

              <label className="hidden lg:flex items-center gap-1 text-[11px]">
                <span className={C.textMuted}>Comm.</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.1}
                  value={commissionPips}
                  onChange={(e) => setCommissionPips(Number(e.target.value))}
                  aria-label="Commission courtier en pips"
                  className={`w-12 rounded px-1.5 py-0.5 text-[11px] font-mono font-semibold text-center outline-none focus:ring-1 focus:ring-[#2962ff] ${C.select}`}
                />
                <span className={C.textMuted}>p</span>
              </label>
            </>
          )}
        </div>
 
        <div className="hidden md:block flex-1" />

        {/* Infos bougie courante */}
        {donneesCompletes.length > 0 && (
          <div className={`text-[12px] font-mono flex-shrink-0 whitespace-nowrap ${C.textMuted}`}>
            <span className={`font-semibold hidden sm:inline ${C.textNormal}`}>{actif}</span>
            <span className="sm:ml-2">Bougie {indexCourant + 1}/{donneesCompletes.length}</span>
          </div>
        )}

        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />

        {/* Sélecteur de vitesse de replay remis dans le header */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <span className={`text-[11px] ${C.textMuted}`}>Vitesse :</span>
          <select
            value={vitesseLecture}
            onChange={(e) => setVitesseLecture(Number(e.target.value))}
            className={`border-0 rounded px-2 py-1 text-[12px] outline-none cursor-pointer w-24 ${C.select}`}
          >
            <option value="2000">×0.5</option>
            <option value="1000">×1</option>
            <option value="500">×2</option>
            <option value="200">×5</option>
            <option value="100">×10</option>
            <option value="40">×25 (Rapide)</option>
            <option value="18">×50 (Turbo MT5)</option>
          </select>
        </div>

        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />

        {/* ── Bouton Capture d'Écran Manuel ── */}
        <div ref={menuRef} className="relative flex-shrink-0">
          <button
            ref={boutonRef}
            onClick={(evenement) => {
              evenement.stopPropagation();
              const rect = boutonRef.current?.getBoundingClientRect();
              if (rect) {
                setPositionMenu({
                  top: rect.bottom + window.scrollY + 6,
                  right: window.innerWidth - rect.right - window.scrollX,
                });
              }
              setMenuCaptureOuvert(!menuCaptureOuvert);
            }}
            disabled={capturantManuel}
            title="Prendre une capture d'écran du graphique"
            className={`w-8 h-8 flex items-center justify-center rounded transition-colors text-base relative ${C.btnBase} ${menuCaptureOuvert ? 'bg-[#2a2e39] text-[#2962ff]' : ''}`}
          >
            {capturantManuel ? (
              <span className="w-4 h-4 border-2 border-[#2962ff]/20 border-t-[#2962ff] rounded-full animate-spin"></span>
            ) : (
              '📸'
            )}
          </button>

          {menuCaptureOuvert && (
            <div 
              style={{
                position: 'fixed',
                top: positionMenu?.top ?? 0,
                right: positionMenu?.right ?? 0,
              }}
              className={`w-52 rounded-lg border shadow-xl z-[999] py-1.5 text-xs font-medium flex flex-col transition-all animate-fadeIn
                ${theme === 'dark' ? 'bg-[#1e222d] border-[#2a2e39] text-[#d1d4dc]' : 'bg-white border-[#e0e3eb] text-[#131722]'}`}
            >
              <div className={`px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider border-b ${theme === 'dark' ? 'text-[#787b86] border-[#2a2e39]' : 'text-[#9598a1] border-[#e0e3eb]'}`}>
                Où envoyer la capture ?
              </div>
              <button
                onClick={() => effectuerCaptureManuelle('biais')}
                className={`px-3 py-2 text-left transition-colors flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-[#2a2e39]' : 'hover:bg-[#f0f3fa]'}`}
              >
                <span className="text-[14px]">🧭</span> Biais de Marché (Avant)
              </button>
              <button
                onClick={() => effectuerCaptureManuelle('poi')}
                className={`px-3 py-2 text-left transition-colors flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-[#2a2e39]' : 'hover:bg-[#f0f3fa]'}`}
              >
                <span className="text-[14px]">🎯</span> Zone d'Intérêt POI (Avant)
              </button>
              <button
                onClick={() => effectuerCaptureManuelle('entry_avant')}
                className={`px-3 py-2 text-left transition-colors flex items-center gap-2 ${theme === 'dark' ? 'hover:bg-[#2a2e39]' : 'hover:bg-[#f0f3fa]'}`}
              >
                <span className="text-[14px]">⚡</span> Prise de Position (Avant)
              </button>
              <button
                onClick={() => effectuerCaptureManuelle('entry_apres')}
                className={`px-3 py-2 text-left transition-colors flex items-center gap-2 border-t ${theme === 'dark' ? 'hover:bg-[#2a2e39] border-[#2a2e39]' : 'hover:bg-[#f0f3fa] border-[#e0e3eb]'}`}
              >
                <span className="text-[14px]">🔴</span> Résultat / Sortie (Après)
              </button>
            </div>
          )}
        </div>

        {/* Bouton de clôture manuelle contextuel de la position active */}
        {positionActive && (
          <>
            <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />
            <button
              onClick={fermerPositionManuellement}
              className="flex-shrink-0 px-3 h-8 bg-[#ef5350] hover:bg-[#e53935] text-white text-[11px] font-bold rounded shadow-sm transition-colors flex items-center gap-1.5"
              title="Clôturer manuellement la position active"
            >
              🔒 Clôturer ({pnlFlottant !== null ? `${pnlFlottant >= 0 ? '+' : ''}${pnlFlottant.toFixed(2)}%` : 'Active'})
            </button>

            {/* Bouton manuel d'écriture du trade (au choix de l'utilisateur) */}
            {!positionActive.estCloturee ? (
              <button
                onClick={() => initialiserPlanificationTrade(positionActive)}
                disabled={initialisantPlanification}
                className="flex-shrink-0 px-3 h-8 bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-[11px] font-bold rounded shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
                title="Pré-remplir et ouvrir le journal pour planifier ce trade"
              >
                {initialisantPlanification ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
                ) : (
                  '📝 Planifier'
                )}
              </button>
            ) : (
              <button
                onClick={() => initialiserResolutionTrade(positionActive)}
                disabled={initialisantResolution}
                className="flex-shrink-0 px-3 h-8 bg-[#10b981] hover:bg-[#059669] text-white text-[11px] font-bold rounded shadow-sm transition-colors flex items-center gap-1.5 disabled:opacity-50"
                title="Pré-remplir et ouvrir le journal pour enregistrer le résultat"
              >
                {initialisantResolution ? (
                  <span className="w-3.5 h-3.5 border-2 border-white/20 border-t-white rounded-full animate-spin"></span>
                ) : (
                  '📝 Enregistrer'
                )}
              </button>
            )}
          </>
        )}


        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />

        {/* ── Toggle Mode Fondamental ── */}
        <button
          onClick={toggleFundamentalMode}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            fundamentalModeEnabled
              ? 'bg-purple-950/80 border-purple-600 text-purple-200 shadow-sm'
              : C.btnBase
          }`}
          title="Activer/Désactiver l'Analyse Fondamentale"
        >
          <span className={fundamentalModeEnabled ? 'text-purple-400 font-bold' : 'text-slate-400'}>🌐 Macro</span>
          <span className={`text-[10px] px-1 rounded font-bold ${fundamentalModeEnabled ? 'bg-purple-600 text-white' : 'bg-slate-700 text-slate-300'}`}>
            {fundamentalModeEnabled ? 'ON' : 'OFF'}
          </span>
        </button>

        {fundamentalModeEnabled && (
          <button
            onClick={() => setShowMacroUploaderModal(true)}
            className="flex-shrink-0 px-2.5 py-1 text-[11px] font-medium rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors flex items-center gap-1"
            title="Gérer ou importer les fichiers CSV d'événements économiques"
          >
            📊 CSV ({macroEvents.length})
          </button>
        )}

        {/* ── Toggle Mode Annotation Vérité Terrain ── */}
        <button
          onClick={async () => {
            const nouveauMode = !modeAnnotation;
            setModeAnnotation(nouveauMode);
            if (nouveauMode && tradesBase.length === 0) {
              await handleSynchroniserTradesAnnotation(true);
            }
          }}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            modeAnnotation
              ? 'bg-amber-950/80 border-amber-500 text-amber-200 shadow-sm'
              : C.btnBase
          }`}
          title="Ouvrir l'Atelier de Tri & d'Annotation (Avant-Départ, Autoroute Overmit., Ligne Départ, Sprint, Purge/BOS, Aimant TP)"
        >
          <span className={modeAnnotation ? 'text-amber-400 font-bold' : 'text-slate-400'}>
            🏷️ Tri & Zones
          </span>
          {tradesBacktestables.length > 0 && (
            <span
              className={`text-[10px] px-1.5 rounded font-bold font-mono ${
                modeAnnotation ? 'bg-amber-600 text-white' : 'bg-slate-700 text-slate-300'
              }`}
            >
              {statsTri.traitesOuAnnotes}/{tradesBacktestables.length}
            </span>
          )}
        </button>

        {/* ── Toggle Mode Studio IA ── */}
        <button
          onClick={() => {
            const nouveauMode = !modeStudioIA;
            setModeStudioIA(nouveauMode);
            if (nouveauMode && chartRef.current) {
              chartRef.current.cadrerFenetreBougies(nbBougiesIA);
            }
          }}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            modeStudioIA
              ? 'bg-indigo-950/80 border-indigo-500 text-indigo-200 shadow-sm'
              : C.btnBase
          }`}
          title="Activer la barre d'outils de collecte de données et captures pour l'IA"
        >
          <span className={modeStudioIA ? 'text-indigo-400 font-bold' : 'text-slate-400'}>🤖 Mode IA</span>
          {nbEchantillonsIA > 0 && (
            <span className={`text-[10px] px-1 rounded font-bold font-mono ${modeStudioIA ? 'bg-indigo-600 text-white' : 'bg-slate-700 text-slate-300'}`}>
              {nbEchantillonsIA}
            </span>
          )}
        </button>

        {/* ── Bouton Modal Gestionnaire d'Indicateurs & Télémétrie (Style TradingView) ── */}
        <button
          onClick={() => setModalIndicateursOuvert(true)}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            nbIndicateursActifs > 0
              ? 'bg-sky-950/80 border-sky-500 text-sky-200 shadow-sm'
              : C.btnBase
          }`}
          title="Ouvrir le gestionnaire d'indicateurs graphiques et la configuration de télémétrie"
        >
          <span className="flex items-center justify-center w-4 h-4 text-[10px] font-bold text-sky-400 bg-sky-900/60 rounded border border-sky-500/40">
            fx
          </span>
          <span className={nbIndicateursActifs > 0 ? 'text-sky-300 font-bold' : 'text-slate-400'}>
            Indicateurs
          </span>
          {nbIndicateursActifs > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold font-mono bg-sky-600 text-white">
              {nbIndicateursActifs}
            </span>
          )}
        </button>

        {/* ── 🎬 Bouton Testeur Visuel Bot Fractal (Style Strategy Tester MT5) ── */}
        <button
          onClick={() => {
            if (testeurVisuelBot?.actif) {
              arreterTesteurVisuelBot();
              addToast('Testeur Visuel du Bot arrêté.', 'info');
            } else {
              demarrerTesteurVisuelBot({
                actif: true,
                modeFractal: true,
                timeframeHTF: '4h',
                timeframeLTF: timeframe === '4h' || timeframe === '1h' || timeframe === '1d' ? '15m' : timeframe,
                filtreZoneOB: 'TOUTE_LA_PLAGE',
                capitalInitial: 10000,
                risquePourcent: 1.0,
                pauseAutoSurSetupHTF: false,
                pauseAutoSurTradeLTF: false,
                parametresSMC: {
                  palierTPVise: 'TP1',
                  typeChevauchementUOP: 'CORPS_ET_MECHES',
                  scoreMinimumShved: 10,
                  exigerAutorouteUOP: false,
                  activerFiltrePlageTP: false,
                },
              });
              if (indexCourant >= donneesCompletes.length - 5 && donneesCompletes.length > 100) {
                couperReplayAIndex(80);
              }
              addToast('🎬 Testeur Visuel Bot Fractal (H4 ➔ M15) activé ! Appuyez sur ▶ Play ou ⏭️ Prochain Setup.', 'success');
            }
          }}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            testeurVisuelBot?.actif
              ? 'bg-purple-950/90 border-purple-400 text-purple-200 shadow-sm'
              : C.btnBase
          }`}
          title="Activer/Désactiver le Testeur de Stratégie Visuel du Bot Fractal (Style MT5)"
        >
          <span>🎬</span>
          <span className={testeurVisuelBot?.actif ? 'text-purple-200 font-bold' : 'text-slate-400'}>
            {testeurVisuelBot?.actif ? 'Bot Visuel MT5 (ON)' : 'Bot Visuel MT5'}
          </span>
        </button>

        {/* ── Bouton Modal Gestionnaire de Bots Automatisés ── */}
        <button
          onClick={() => setModalBotOuverte(true)}
          className={`flex-shrink-0 px-2.5 py-1 text-[12px] font-semibold rounded transition-all flex items-center gap-1.5 border ${
            botReplayActif
              ? 'bg-emerald-950/80 border-emerald-500 text-emerald-200 shadow-sm animate-pulse'
              : C.btnBase
          }`}
          title="Ouvrir le studio de bots de trading automatisés (extensions sans recompilation)"
        >
          <span>🤖</span>
          <span className={botReplayActif ? 'text-emerald-300 font-bold' : 'text-slate-400'}>
            Bots {botReplayActif ? `(${botReplayActif.nom.slice(0, 10)}...)` : ''}
          </span>
          {botReplayActif && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setBotReplayActif(null);
                addToast('Replay visuel du bot arrêté.', 'info');
              }}
              className="ml-1 text-[10px] text-rose-400 hover:text-rose-200 px-1 rounded hover:bg-rose-950/50"
              title="Arrêter le bot"
            >
              ✕
            </span>
          )}
        </button>

        <div className={`flex-shrink-0 h-5 w-px ${C.separator}`} />

        {/* ── Bouton Thème (Clair / Sombre) ── */}
        <button
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
          className={`flex-shrink-0 w-8 h-8 flex items-center justify-center rounded transition-colors text-base ${C.btnBase}`}
        >
          {theme === 'dark' ? '☀️' : '🌙'}
        </button>

        {/* ── Bouton Plein Écran ── */}
        <button
          onClick={basculerPleinEcran}
          title={estPleinEcran ? 'Quitter le plein écran (Esc)' : 'Plein écran'}
          className={`flex-shrink-0 w-8 h-8 flex items-center justify-center rounded transition-colors text-base ${C.btnBase}`}
        >
          {estPleinEcran ? '⊡' : '⊞'}
        </button>
      </div>
      )}

      {/* ══════════════════════════════════════════════════════════ */}
      {/* BANDEAU ET ACCORDÉONS ANALYSE FONDAMENTALE (MODE SPLIT)     */}
      {/* ══════════════════════════════════════════════════════════ */}
      {!estPleinEcran && fundamentalModeEnabled && (
        <div className="flex flex-col gap-2 p-2 bg-[#131722]/95 border-b border-[#2a2e39] flex-shrink-0">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <FundamentalHeaderBadge snapshot={activeSnapshot} />

            <button
              onClick={() => setShowMacroUploaderModal(true)}
              className="px-2.5 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 transition-colors flex items-center gap-1"
            >
              📥 Importer Données CSV
            </button>
          </div>

          {activeSnapshot && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto scrollbar-thin">
              <MacroAccordionTable state={activeSnapshot.baseState} title={`Devise Base : ${activeSnapshot.baseAsset}`} defaultExpanded={true} />
              <MacroAccordionTable state={activeSnapshot.quoteState} title={`Devise Contrepartie : ${activeSnapshot.quoteAsset}`} defaultExpanded={true} />
            </div>
          )}
        </div>
      )}

      {/* Modale d'importation CSV Macro */}
      {showMacroUploaderModal && (
        <div className="fixed inset-0 z-[300] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <MacroCSVUploader onClose={() => setShowMacroUploaderModal(false)} />
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════ */}
      {/* BANDEAU STUDIO COLLECTE IA (QUAND LE MODE IA EST ACTIF)  */}
      {/* ══════════════════════════════════════════════════════════ */}
      {!estPleinEcran && modeStudioIA && (
        <div className="flex items-center justify-between gap-3 px-4 py-2 bg-indigo-950/40 border-b border-indigo-500/30 flex-shrink-0 overflow-x-auto text-xs">
          <div className="flex items-center gap-3">
            <span className="font-bold text-indigo-400 flex items-center gap-1.5 whitespace-nowrap">
              <span className="text-base">🤖</span>
              <span>Studio IA :</span>
            </span>

            {/* Sélecteur de cadrage standardisé enrichi avec grandes options */}
            <div className="flex items-center gap-1.5 bg-[#131722]/90 p-1 rounded-lg border border-indigo-500/30">
              <span className="text-[11px] text-indigo-300 font-medium px-1 flex items-center gap-1">
                <span>📐</span> Cadrage :
              </span>

              {/* Boutons rapides pour les échelles les plus courantes */}
              <div className="flex items-center gap-1">
                {[60, 80, 100, 150, 200, 300].map((nb) => (
                  <button
                    key={nb}
                    onClick={() => {
                      setNbBougiesIA(nb);
                      setSaisieLibreBougies('');
                      chartRef.current?.cadrerFenetreBougies(nb);
                    }}
                    className={`px-1.5 py-0.5 rounded text-xs font-mono font-bold transition-all ${
                      nbBougiesIA === nb
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-[#787b86] hover:text-[#d1d4dc] hover:bg-[#2a2e39]'
                    }`}
                    title={`Cadrer exactement ${nb} bougies`}
                  >
                    {nb}b
                  </button>
                ))}
              </div>

              {/* Menu déroulant pour toutes les échelles (notamment les plus grandes) */}
              <select
                value={nbBougiesIA}
                onChange={(e) => {
                  const nb = Number(e.target.value);
                  setNbBougiesIA(nb);
                  setSaisieLibreBougies('');
                  chartRef.current?.cadrerFenetreBougies(nb);
                }}
                className="bg-[#1e222d] text-indigo-300 border border-indigo-500/40 rounded px-1.5 py-0.5 text-xs font-mono font-semibold outline-none cursor-pointer hover:border-indigo-400"
                title="Toutes les options de cadrage (précision ou grand contexte)"
              >
                <optgroup label="Zoom précision">
                  <option value={40}>40 bougies (Micro)</option>
                  <option value={60}>60 bougies (Court terme)</option>
                  <option value={80}>80 bougies (Standard)</option>
                </optgroup>
                <optgroup label="Contexte intermédiaire">
                  <option value={100}>100 bougies</option>
                  <option value={120}>120 bougies</option>
                  <option value={150}>150 bougies</option>
                  <option value={180}>180 bougies</option>
                  <option value={200}>200 bougies</option>
                </optgroup>
                <optgroup label="Grand Contexte (Macro / Structure)">
                  <option value={250}>250 bougies (Structure swing)</option>
                  <option value={300}>300 bougies (Session étendue)</option>
                  <option value={350}>350 bougies</option>
                  <option value={400}>400 bougies (Grand swing)</option>
                  <option value={500}>500 bougies (Multi-jours)</option>
                  <option value={600}>600 bougies</option>
                  <option value={800}>800 bougies (Vue globale)</option>
                  <option value={1000}>1000 bougies (Historique macro)</option>
                </optgroup>
              </select>

              {/* Champ de saisie manuelle libre */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const nb = Number(saisieLibreBougies);
                  if (nb >= 10 && nb <= 5000) {
                    setNbBougiesIA(nb);
                    chartRef.current?.cadrerFenetreBougies(nb);
                  }
                }}
                className="flex items-center gap-1 pl-1 border-l border-[#2a2e39]"
              >
                <input
                  type="number"
                  min="10"
                  max="5000"
                  placeholder="Autre..."
                  value={saisieLibreBougies}
                  onChange={(e) => setSaisieLibreBougies(e.target.value)}
                  onBlur={() => {
                    const nb = Number(saisieLibreBougies);
                    if (nb >= 10 && nb <= 5000) {
                      setNbBougiesIA(nb);
                      chartRef.current?.cadrerFenetreBougies(nb);
                    }
                  }}
                  className="w-16 bg-[#131722] text-white border border-[#2a2e39] focus:border-indigo-500 rounded px-1.5 py-0.5 text-xs font-mono outline-none"
                  title="Saisir un nombre exact de bougies (ex: 350, 750)"
                />
                <button
                  type="submit"
                  className="px-1.5 py-0.5 bg-indigo-700/60 hover:bg-indigo-600 text-white rounded text-[10px] font-bold transition-colors"
                  title="Appliquer ce nombre de bougies"
                >
                  OK
                </button>
              </form>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Bouton de capture BUY (↑) */}
            <button
              onClick={() => capturerSetupIA('buy_setup')}
              disabled={capturantIA}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg shadow-md flex items-center gap-1.5 transition-all disabled:opacity-50 whitespace-nowrap"
              title="Enregistre les 80 dernières bougies OHLC + capture en tant que SETUP ACHAT (Raccourci : Flèche Haut ↑)"
            >
              {capturantIA ? (
                <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                '🟢'
              )}
              <span>BUY (↑)</span>
            </button>

            {/* Bouton de capture SELL (↓) */}
            <button
              onClick={() => capturerSetupIA('sell_setup')}
              disabled={capturantIA}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-lg shadow-md flex items-center gap-1.5 transition-all disabled:opacity-50 whitespace-nowrap"
              title="Enregistre les 80 dernières bougies OHLC + capture en tant que SETUP VENTE (Raccourci : Flèche Bas ↓)"
            >
              <span>🔴</span>
              <span>SELL (↓)</span>
            </button>

            {/* Bouton de capture négative (faux signal / piège) */}
            <button
              onClick={() => capturerSetupIA('no_setup')}
              disabled={capturantIA}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-600 font-semibold rounded-lg shadow-sm flex items-center gap-1.5 transition-all disabled:opacity-50 whitespace-nowrap"
              title="Enregistre cette fenêtre comme faux signal / piège à éviter (Raccourci : touche N)"
            >
              <span>⚪</span>
              <span>FAUX (N)</span>
            </button>

            {/* Bouton pour ouvrir la modale de gestion du Dataset */}
            <button
              onClick={() => setModalAIDatasetOuverte(true)}
              className="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 font-semibold rounded-lg flex items-center gap-1.5 transition-all whitespace-nowrap"
              title="Voir les échantillons collectés et exporter en .JSONL (OHLC) ou .ZIP"
            >
              <span>📂</span>
              <span>Dataset ({nbEchantillonsIA})</span>
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* BANDEAU ATELIER DE TRI & ANNOTATION — VERSION DESKTOP (3 lignes)         */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {!estPleinEcran && !estMobile && modeAnnotation && (
        <div className="px-3 sm:px-4 py-2 bg-amber-950/30 border-b border-amber-500/30 flex-shrink-0 space-y-2 text-xs">
          {/* Ligne 1 : Les 6 outils anatomiques + puces des tracés posés + note inline + Export JSON */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-bold text-amber-300 whitespace-nowrap mr-0.5">
                🏷️ Zones :
              </span>
              {Object.values(CONFIG_ANNOTATIONS_MANUELLES).map((cfg) => {
                const actif = outilActif === cfg.outilId;
                return (
                  <button
                    key={cfg.outilId}
                    type="button"
                    onClick={() => setOutilActif(actif ? null : (cfg.outilId as OutilAnnotationId))}
                    title={cfg.description}
                    className={`px-2 py-1 rounded-md font-semibold border transition-all flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                      actif
                        ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-sm'
                        : 'bg-[#1e222d] text-[#d1d4dc] border-[#2a2e39] hover:border-amber-500/60'
                    }`}
                  >
                    <span>{cfg.icone}</span>
                    <span>{cfg.labelCourt}</span>
                  </button>
                );
              })}
            </div>

            {/* Puces des zones posées + note rapide + Export JSON */}
            <div className="flex items-center gap-1.5 shrink-0">
              {annotationsManuelles.map((a) => {
                const cfg = CONFIG_ANNOTATIONS_MANUELLES[a.type];
                const estSel = annotationSelectionneeId === a.id;
                return (
                  <span
                    key={a.id}
                    onClick={() => setAnnotationSelectionneeId(estSel ? null : a.id)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                      estSel
                        ? 'bg-white/15 border-white text-white'
                        : 'bg-[#131722] border-[#2a2e39] text-[#d1d4dc]'
                    }`}
                    title={`Tracé en ${a.timeframe}${a.note ? ` — ${a.note}` : ''} (cliquer pour éditer la note)`}
                  >
                    <span>{cfg.icone}</span>
                    <span>{cfg.labelCourt}</span>
                    <span className="text-[10px] text-slate-400 font-mono">[{a.timeframe}]</span>
                    {a.note && <span className="text-[10px] text-amber-300 max-w-[90px] truncate">“{a.note}”</span>}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        supprimerAnnotationManuelle(a.id);
                      }}
                      className="ml-0.5 text-rose-400 hover:text-rose-200 font-bold"
                      title="Supprimer ce marqueur"
                    >
                      ×
                    </button>
                  </span>
                );
              })}

              {/* Champ d'édition inline de la note sur le marqueur sélectionné */}
              {annotationSelectionnee && (
                <input
                  type="text"
                  value={annotationSelectionnee.note || ''}
                  onChange={(e) => modifierNoteAnnotationManuelle(annotationSelectionnee.id, e.target.value)}
                  placeholder="Note sur cette zone..."
                  className="w-40 bg-[#131722] text-amber-100 placeholder-slate-500 border border-amber-400/60 rounded px-2 py-0.5 text-[11px] outline-none focus:border-amber-300"
                  title="Note descriptive pour cette zone (ex: FVG H4 nettoyée, doji départ)"
                />
              )}

              {annotationsManuelles.length > 0 && (
                <button
                  type="button"
                  onClick={() => viderAnnotationsManuelles()}
                  className="px-2 py-1 rounded bg-rose-950/50 hover:bg-rose-900/60 text-rose-300 border border-rose-700/50 text-[11px] whitespace-nowrap cursor-pointer"
                  title="Effacer tous les marqueurs du graphique courant"
                >
                  Effacer
                </button>
              )}

              <button
                type="button"
                onClick={handleExporterAnnotationsJson}
                disabled={statsTri.traitesOuAnnotes === 0}
                className="px-2.5 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-emerald-300 border border-emerald-500/40 text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap cursor-pointer"
                title="Télécharger tous les trades classifiés et/ou annotés au format JSON"
              >
                📥 Export JSON ({statsTri.traitesOuAnnotes})
              </button>
            </div>
          </div>

          {/* Ligne 2 : Navigation & sélection directe dans 100 % de la Database */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-500/20">
            <div className="flex items-center gap-1.5 flex-wrap">
              <select
                value={filtreFileAnnotation}
                onChange={(e) =>
                  setFiltreFileAnnotation(
                    e.target.value as
                      | 'a_trier'
                      | 'retenu_autoroute'
                      | 'cas_limite_piege'
                      | 'exclu_hors_setup'
                      | 'wins_a_trier'
                      | 'tous'
                  )
                }
                className="bg-[#1e222d] text-[#d1d4dc] border border-[#2a2e39] rounded px-2 py-1 text-[11px] outline-none"
                title="Filtrer la file de tri"
              >
                <option value="a_trier">⏳ À trier ({statsTri.aTrier})</option>
                <option value="retenu_autoroute">✅ Retenus Autoroute ({statsTri.retenus})</option>
                <option value="cas_limite_piege">⚠️ Cas limites / Pièges ({statsTri.casLimites})</option>
                <option value="exclu_hors_setup">🚫 Exclus ({statsTri.exclus})</option>
                <option value="wins_a_trier">🏆 WIN à trier ({statsTri.winsATrier})</option>
                <option value="tous">Tous les trades ({tradesBacktestables.length})</option>
              </select>

              <button
                type="button"
                onClick={() => handleSynchroniserTradesAnnotation(false)}
                disabled={synchroTradesEnCours}
                className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-slate-300 border border-[#2a2e39] text-[11px] cursor-pointer disabled:opacity-50"
                title="Charger / actualiser 100% des trades (Journal + Backtest) depuis Supabase"
              >
                {synchroTradesEnCours ? '⏳' : '🔄'} Sync DB
              </button>

              <button
                type="button"
                disabled={fileTradesAnnotation.length === 0}
                onClick={() => {
                  const idx = indexTradeFileActuel > 0 ? indexTradeFileActuel - 1 : fileTradesAnnotation.length - 1;
                  if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
                }}
                className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-[#d1d4dc] border border-[#2a2e39] text-[11px] disabled:opacity-40 cursor-pointer"
              >
                ◀ Préc.
              </button>

              {/* Sélecteur direct permettant de sauter vers n'importe quel trade de la base */}
              <select
                value={tradeActifPourAnnotation?.id || ''}
                onChange={(e) => {
                  const idCible = e.target.value;
                  const trouve = fileTradesAnnotation.find((t) => t.id === idCible);
                  if (trouve) chargerTradePourAnnotation(trouve);
                }}
                disabled={fileTradesAnnotation.length === 0}
                className="bg-[#131722] text-[#d1d4dc] border border-[#2a2e39] rounded px-2 py-1 text-[11px] outline-none max-w-[300px]"
                title="Sauter directement vers un trade précis de la base"
              >
                <option value="">
                  {fileTradesAnnotation.length === 0
                    ? 'Aucun trade dans ce filtre'
                    : `— Choisir un trade (${fileTradesAnnotation.length}) —`}
                </option>
                {fileTradesAnnotation.map((t) => {
                  const cls = extraireClassificationDuTrade(t);
                  const lbl = LABELS_STATUT_TRI[cls.statutTri];
                  const ctx = extraireContexteReplay(t);
                  const dateTxt = ctx?.timestamp
                    ? new Date(ctx.timestamp * 1000).toISOString().slice(0, 10)
                    : '—';
                  const nbZones = extraireAnnotationsDuTrade(t).length;
                  return (
                    <option key={t.id} value={t.id}>
                      {lbl.icone} {ctx?.pair || t.pair} {t.direction.toUpperCase()} {(t.result || 'N/A').toUpperCase()} — {dateTxt} ({nbZones}z)
                    </option>
                  );
                })}
              </select>

              <button
                type="button"
                disabled={fileTradesAnnotation.length === 0}
                onClick={() => {
                  if (!tradeActifPourAnnotation && fileTradesAnnotation[0]) {
                    chargerTradePourAnnotation(fileTradesAnnotation[0]);
                  } else {
                    const idx =
                      indexTradeFileActuel >= 0 && indexTradeFileActuel + 1 < fileTradesAnnotation.length
                        ? indexTradeFileActuel + 1
                        : 0;
                    if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
                  }
                }}
                className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-[#d1d4dc] border border-[#2a2e39] text-[11px] disabled:opacity-40 cursor-pointer"
              >
                {tradeActifPourAnnotation ? 'Suivant ▶' : '🚀 Charger le 1er'}
              </button>
            </div>

            {tradeActifPourAnnotation ? (
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => chargerTradePourAnnotation(tradeActifPourAnnotation)}
                  className="px-2 py-1 rounded bg-sky-900/50 hover:bg-sky-800/70 text-sky-200 border border-sky-500/40 text-[11px] cursor-pointer"
                  title="Recentrer / revenir exactement sur la bougie d'entrée de ce trade"
                >
                  🎯 Aller à l'entrée
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTradeEnCoursAnnotationId(null);
                    chargerChampsTriLocaux(null);
                  }}
                  className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-slate-300 border border-[#2a2e39] text-[11px] cursor-pointer"
                  title="Quitter ce trade et repasser en mode nouveau trade libre"
                >
                  Détacher
                </button>
              </div>
            ) : (
              <span className="text-[11px] text-amber-200/80">
                Choisis un trade dans la liste (ou en Replay libre, tes zones seront jointes à la sauvegarde).
              </span>
            )}
          </div>

          {/* Ligne 3 : Classification rapide en 1 clic du trade actif */}
          {tradeActifPourAnnotation && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-500/20">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold whitespace-nowrap ${LABELS_STATUT_TRI[statutTriCourant].classeBadge}`}
                >
                  {LABELS_STATUT_TRI[statutTriCourant].icone} {LABELS_STATUT_TRI[statutTriCourant].court}
                </span>

                <select
                  value={qualiteSetupCourante}
                  onChange={(e) => setQualiteSetupCourante(e.target.value as QualiteSetupTri | '')}
                  className="bg-[#1e222d] text-[#d1d4dc] border border-[#2a2e39] rounded px-2 py-1 text-[11px] outline-none"
                  title="Qualité du setup pour l'entraînement / calibrage du robot"
                >
                  <option value="">Qualité : —</option>
                  <option value="A+">⭐ A+ Référence</option>
                  <option value="standard">Standard</option>
                  <option value="piege_perdant">🪤 Piège perdant</option>
                </select>

                <input
                  type="text"
                  value={noteTriCourante}
                  onChange={(e) => setNoteTriCourante(e.target.value)}
                  placeholder="Note de tri (ex: sprint mou, beau cas d'école...)"
                  className="w-56 sm:w-64 bg-[#131722] text-[#e2e8f0] placeholder-slate-500 border border-[#2a2e39] rounded px-2 py-1 text-[11px] outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => handleEnregistrerAnnotationsTrade(false)}
                  disabled={sauvegardeAnnotationEnCours}
                  className="px-2 py-1 rounded bg-[#1e222d] hover:bg-[#2a2e39] text-slate-200 border border-[#2a2e39] font-semibold text-[11px] disabled:opacity-50 cursor-pointer"
                  title="Sauvegarder les zones et la note sans changer de trade"
                >
                  💾 Sauver
                </button>
                <button
                  type="button"
                  onClick={() => handleEnregistrerAnnotationsTrade(true, 'retenu_autoroute')}
                  disabled={sauvegardeAnnotationEnCours}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                  title="Classer ce trade comme vrai setup Autoroute, sauver les zones et passer au suivant"
                >
                  ✅ Retenir (Autoroute) ▶
                </button>
                <button
                  type="button"
                  onClick={() => handleEnregistrerAnnotationsTrade(true, 'cas_limite_piege')}
                  disabled={sauvegardeAnnotationEnCours}
                  className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                  title="Classer comme cas limite ou piège instructif et passer au suivant"
                >
                  ⚠️ Cas limite ▶
                </button>
                <button
                  type="button"
                  onClick={() => handleEnregistrerAnnotationsTrade(true, 'exclu_hors_setup')}
                  disabled={sauvegardeAnnotationEnCours}
                  className="px-2.5 py-1 rounded bg-rose-700 hover:bg-rose-600 text-white font-bold text-[11px] disabled:opacity-50 cursor-pointer"
                  title="Exclure ce trade (hors setup) pour ne plus le voir dans À trier et passer au suivant"
                >
                  🚫 Exclure ▶
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* BARRE HAUTE COMPACTE MOBILE (1 seule ligne ~40px, zéro écrasement)      */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {!estPleinEcran && estMobile && modeAnnotation && (
        <div className="px-2 py-1.5 bg-amber-950/40 border-b border-amber-500/35 flex items-center gap-1.5 flex-shrink-0 text-xs">
          <button
            type="button"
            disabled={fileTradesAnnotation.length === 0}
            onClick={() => {
              const idx = indexTradeFileActuel > 0 ? indexTradeFileActuel - 1 : fileTradesAnnotation.length - 1;
              if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
            }}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#1e222d] border border-[#2a2e39] text-[#d1d4dc] disabled:opacity-40 shrink-0"
            title="Trade précédent"
          >
            ◀
          </button>

          {/* Sélecteur central ouvrant la feuille mobile de la file complète */}
          <button
            type="button"
            onClick={() => setTiroirMobileFileOuvert(true)}
            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#131722] border border-amber-500/40 text-slate-100 flex items-center justify-between gap-1.5 text-[11px] font-bold"
            title="Ouvrir la liste et les filtres de trades"
          >
            {tradeActifPourAnnotation ? (
              <>
                <span className="truncate flex items-center gap-1">
                  <span>{LABELS_STATUT_TRI[statutTriCourant].icone}</span>
                  <span>{extraireContexteReplay(tradeActifPourAnnotation)?.pair || tradeActifPourAnnotation.pair}</span>
                  <span className={tradeActifPourAnnotation.direction === 'long' ? 'text-emerald-400' : 'text-rose-400'}>
                    {tradeActifPourAnnotation.direction === 'long' ? '↑' : '↓'}
                  </span>
                  <span className="text-[10px] font-normal text-slate-400">
                    {(tradeActifPourAnnotation.result || '').toUpperCase()}
                  </span>
                </span>
                <span className="text-[10px] text-amber-300 font-mono shrink-0">
                  {indexTradeFileActuel >= 0 ? `${indexTradeFileActuel + 1}/${fileTradesAnnotation.length}` : ''} ▾
                </span>
              </>
            ) : (
              <>
                <span className="truncate text-amber-200">
                  📋 Choisir un trade ({fileTradesAnnotation.length})
                </span>
                <span className="text-amber-300 shrink-0">▾</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={fileTradesAnnotation.length === 0}
            onClick={() => {
              if (!tradeActifPourAnnotation && fileTradesAnnotation[0]) {
                chargerTradePourAnnotation(fileTradesAnnotation[0]);
              } else {
                const idx =
                  indexTradeFileActuel >= 0 && indexTradeFileActuel + 1 < fileTradesAnnotation.length
                    ? indexTradeFileActuel + 1
                    : 0;
                if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
              }
            }}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#1e222d] border border-[#2a2e39] text-[#d1d4dc] disabled:opacity-40 shrink-0"
            title="Trade suivant"
          >
            ▶
          </button>

          {tradeActifPourAnnotation && (
            <button
              type="button"
              onClick={() => chargerTradePourAnnotation(tradeActifPourAnnotation)}
              className="w-8 h-8 flex items-center justify-center rounded-lg bg-sky-900/60 border border-sky-500/40 text-sky-200 shrink-0"
              title="Aller à l'entrée du trade"
            >
              🎯
            </button>
          )}

          <button
            type="button"
            onClick={() => setTiroirMobileNoteTriOuvert(true)}
            className={`relative w-8 h-8 flex items-center justify-center rounded-lg border shrink-0 ${
              noteTriCourante.trim() || qualiteSetupCourante || annotationsManuelles.length > 0
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-[#1e222d] border-[#2a2e39] text-slate-300'
            }`}
            title="Qualité, note de tri et liste des zones"
          >
            📝
            {annotationsManuelles.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center">
                {annotationsManuelles.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={basculerPleinEcran}
            className="w-8 h-8 flex items-center justify-center rounded-lg bg-accent/20 border border-accent/40 text-accent shrink-0 font-bold"
            title="Passer en Plein Écran tactile"
          >
            ⛶
          </button>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════ */}
      {/* CORPS PRINCIPAL : Toolbar Gauche + Graphique + Panel Droit */}
      {/* ══════════════════════════════════════════════════════════ */}
      <div className="flex flex-col md:flex-row flex-1 min-h-0 overflow-hidden relative">

        {/* ─── BARRE D'OUTILS DE TRACAGE — Masquée en Plein Écran Total et sur Mobile en mode Tri & Zones déployé ─── */}
        {!estPleinEcran && !(estMobile && modeAnnotation && !dockAnnotationMobileReduit) && (
          <div className={`w-full md:w-14 h-10 md:h-auto flex flex-row md:flex-col items-center p-1 md:pt-2 gap-1 md:gap-0.5 border-b md:border-b-0 md:border-r flex-shrink-0 overflow-x-auto md:overflow-y-auto scrollbar-none ${C.bgSidebar}`}>
            {OUTILS_TRACAGE.map((groupe) => (
              <React.Fragment key={groupe.group}>
                {groupe.items.map((outil) => {
                  const estActif = outilActif === outil.id;
                  return (
                    <button
                      key={String(outil.id)}
                      onClick={() => setOutilActif(estActif ? null : outil.id)}
                      title={outil.title}
                      className={`w-9 md:w-12 h-7 md:h-9 flex flex-col items-center justify-center rounded text-[8.5px] md:text-[9px] font-bold tracking-tight transition-all leading-tight px-0.5 flex-shrink-0
                        ${estActif ? C.btnActive : C.btnBase}`}
                    >
                      {/* Icône SVG pour le curseur, texte pour les autres */}
                      {outil.label === 'CURSOR' ? (
                        <svg viewBox="0 0 16 16" className="w-3.5 h-3.5 md:w-4 md:h-4" fill="currentColor">
                          <path d="M2 1l12 6.5L9.5 9l-1 5.5L2 1z" />
                        </svg>
                      ) : (
                        <span className="text-[9px] md:text-[10px] font-bold">{outil.label}</span>
                      )}
                    </button>
                  );
                })}
                <div className={`w-px md:w-8 h-5 md:h-px mx-1 md:mx-0 my-0 md:my-1 flex-shrink-0 ${C.separator}`} />
              </React.Fragment>
            ))}
          </div>
        )}

        {/* ─── GRAPHIQUE PRINCIPAL (Prend 100% de l'espace restant sans déborder) ─── */}
        <div className="flex-1 min-w-0 min-h-0 relative w-full flex flex-col">

          {/* En mode normal : WIDGET UT (Timeframe) flottant et déplaçable */}
          {!estPleinEcran && (
            <div
              style={
                hasDraggedUt
                  ? { position: 'absolute', left: `${utPos.x}px`, top: `${utPos.y}px`, zIndex: 35 }
                  : estMobile
                    ? { position: 'absolute', left: '10px', top: '10px', zIndex: 35 }
                    : { position: 'absolute', left: '80px', top: '20px', zIndex: 35 }
              }
              className={`flex items-center gap-1 p-1 md:p-1.5 rounded-lg border shadow-lg backdrop-blur-md select-none max-w-[calc(100vw-20px)] ${
                theme === 'dark' ? 'bg-[#1e222d]/85 border-[#2a2e39]/90' : 'bg-white/85 border-[#e0e3eb]/90'
              }`}
            >
              {/* Poignée de drag */}
              <div
                onMouseDown={handleDragStart}
                onTouchStart={handleDragStart}
                className={`cursor-grab active:cursor-grabbing px-1 text-xs select-none font-bold tracking-tight ${
                  theme === 'dark' ? 'text-[#787b86]' : 'text-[#9598a1]'
                }`}
                title="Maintenir pour déplacer le sélecteur d'UT"
              >
                ⋮⋮
              </div>
              
              {/* Boutons d'UT avec défilement horizontal fluide sur mobile */}
              <div className="flex items-center gap-0.5 overflow-x-auto scrollbar-none py-0.5">
                {TIMEFRAMES.map((tf) => (
                  <button
                    key={tf.value}
                    onClick={() => setTimeframe(tf.value)}
                    className={`px-2 py-0.5 md:px-2.5 md:py-1 text-[10px] md:text-[11px] font-semibold rounded transition-colors whitespace-nowrap ${
                      timeframe === tf.value ? C.btnActive : C.btnBase
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>

              {/* Bouton raccourci Plein Écran toujours à portée de main */}
              <div className="w-px h-4 bg-border2 mx-0.5" />
              <button
                onClick={basculerPleinEcran}
                className="px-2 py-0.5 md:px-2.5 md:py-1 text-[10px] md:text-[11px] font-bold rounded bg-accent/15 hover:bg-accent/25 text-accent flex items-center gap-1 transition-all whitespace-nowrap"
                title="Passer en mode Plein Écran immersif"
              >
                <span>⛶</span>
                <span className="hidden sm:inline">Plein Écran</span>
              </button>
            </div>
          )}

          {/* En mode normal : DOCK FLOATING DE REPLAY EN BAS À DROITE (masqué sur mobile si le Dock Tri & Zones est déployé) */}
          {!estPleinEcran && !(estMobile && modeAnnotation && !dockAnnotationMobileReduit) && (
            <div
              style={
                hasDraggedReplay
                  ? { position: 'absolute', left: `${replayPos.x}px`, top: `${replayPos.y}px`, zIndex: 90 }
                  : estMobile
                    ? { position: 'absolute', right: '12px', bottom: '12px', zIndex: 90 }
                    : { position: 'absolute', right: '24px', bottom: '24px', zIndex: 90 }
              }
              className={`flex items-center gap-1 md:gap-1.5 p-1.5 md:p-2 rounded-xl border shadow-2xl backdrop-blur-md select-none max-w-[calc(100vw-24px)] overflow-x-auto scrollbar-none ${
                theme === 'dark' ? 'bg-[#1e222d]/95 border-[#2a2e39]' : 'bg-white/95 border-[#e0e3eb]'
              }`}
            >
              {/* Poignée de drag */}
              <div
                onMouseDown={handleDragReplayStart}
                onTouchStart={handleDragReplayStart}
                className={`cursor-grab active:cursor-grabbing px-1.5 py-1 text-xs select-none font-bold tracking-tight ${
                  theme === 'dark' ? 'text-[#787b86]' : 'text-[#9598a1]'
                }`}
                title="Maintenir pour déplacer les contrôles de Replay"
              >
                ⋮⋮
              </div>

              {/* Mode Replay / Découpe ✂️ (Repartir dans le passé sur une bougie choisie) */}
              <button
                onClick={() => setOutilActif(outilActif === 'replay-cut' ? null : 'replay-cut')}
                title="Mode Replay (✂️) — Cliquer sur une bougie passée pour débuter le backtesting"
                className={`px-2.5 h-8 flex items-center justify-center gap-1 rounded-lg text-xs font-bold transition-colors flex-shrink-0 cursor-pointer ${
                  outilActif === 'replay-cut'
                    ? 'bg-amber-500 text-white shadow-md'
                    : 'bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 border border-amber-500/30'
                }`}
              >
                <span>✂️</span>
                <span className="text-[11px]">Replay</span>
              </button>

              <div className={`w-px h-5 flex-shrink-0 ${C.separator}`} />

              {/* ⏪ Derrière / Bougie précédente */}
              <button
                onClick={() => reculerBougie()}
                title="Bougie précédente (←)"
                className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm transition-colors flex-shrink-0 cursor-pointer ${C.btnBase}`}
              >
                ⏪
              </button>

              {/* ▶ / ⏸ Play / Pause */}
              <button
                onClick={() => setEstEnLecture(!estEnLecture)}
                title={estEnLecture ? 'Pause (Espace)' : 'Lecture (Espace)'}
                className={`w-9 h-8 flex items-center justify-center rounded-lg text-sm font-bold transition-all flex-shrink-0 cursor-pointer ${
                  estEnLecture ? 'bg-[#ff9800] text-white hover:bg-[#f57c00]' : 'bg-[#26a69a] text-white hover:bg-[#00897b]'
                }`}
              >
                {estEnLecture ? '⏸' : '▶'}
              </button>

              {/* ⏩ Suivant / Bougie suivante */}
              <button
                onClick={() => {
                  setEstEnLecture(false);
                  avancerBougie();
                }}
                title="Bougie suivante (→)"
                className={`w-8 h-8 flex items-center justify-center rounded-lg text-sm transition-colors flex-shrink-0 cursor-pointer ${C.btnBase}`}
              >
                ⏩
              </button>

              <div className={`w-px h-5 flex-shrink-0 ${C.separator}`} />

              {/* ◀ Trade / signal précédent */}
              <button
                type="button"
                onClick={() => naviguerVersTradeFile('precedent')}
                disabled={sourceNavigationEffective === 'DB_MANUEL' && synchroTradesEnCours}
                title={
                  scriptNavigationActif
                    ? `Précédent : ${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length})`
                    : 'Aller au trade DB précédent'
                }
                className={`w-8 h-8 flex items-center justify-center rounded-lg text-[11px] font-semibold transition-colors flex-shrink-0 disabled:opacity-50 cursor-pointer ${C.btnBase}`}
              >
                ◀
              </button>

              {/* Sélecteur de source : trades manuels DB ou indicateur attaché */}
              <select
                value={sourceNavigationEffective}
                onChange={(e) => setSourceNavigationTrade(e.target.value)}
                onMouseDown={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                aria-label="Source de navigation des trades"
                title={
                  scriptNavigationActif
                    ? `${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length} point(s))`
                    : 'Choisir la source à parcourir (trades DB ou indicateur attaché)'
                }
                className={`h-8 px-1.5 rounded-lg text-[11px] font-semibold max-w-[130px] sm:max-w-[170px] truncate flex-shrink-0 cursor-pointer outline-none ${C.select}`}
              >
                <option value="DB_MANUEL">📚 Mes trades (DB)</option>
                {indicateursAttaches.map((script) => (
                  <option key={script.id} value={script.id}>
                    📈 {script.nom}
                  </option>
                ))}
              </select>

              {/* Trade / signal suivant ▶ */}
              <button
                type="button"
                onClick={() => naviguerVersTradeFile('suivant')}
                disabled={sourceNavigationEffective === 'DB_MANUEL' && synchroTradesEnCours}
                title={
                  scriptNavigationActif
                    ? `Suivant : ${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length})`
                    : 'Aller au trade DB suivant'
                }
                className={`w-8 h-8 flex items-center justify-center rounded-lg text-[11px] font-semibold transition-colors flex-shrink-0 disabled:opacity-50 cursor-pointer ${C.btnBase}`}
              >
                ▶
              </button>
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════ */}
          {/* CONTRÔLES EN MODE PLEIN ÉCRAN TOTAL                        */}
          {/* Layout : Haut-Gauche (paire+TF) | Haut-Droite (thème+quit) */}
          {/*          Bas-Gauche (outils)    | Bas-Droite (replay)       */}
          {/* ══════════════════════════════════════════════════════════ */}
          {estPleinEcran && (
            <>
              {/* 1️⃣ HAUT-GAUCHE : Badge paire + Timeframes */}
              <div className="absolute top-2.5 left-2.5 z-[110] flex items-center gap-1.5 p-1 rounded-xl bg-[#1e222d]/85 border border-[#2a2e39] backdrop-blur-md shadow-xl text-white select-none">
                {/* Badge Actif avec indicateur live */}
                <div className="flex items-center gap-1.5 px-2 py-0.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="font-bold text-xs tracking-wide">
                    {actif !== 'Aucun actif' && actif ? actif : paireCloud}
                  </span>
                </div>

                <div className="w-px h-3.5 bg-white/15" />

                {/* Timeframes : clic direct, pas de menu déroulant */}
                <div className="flex items-center gap-0.5">
                  {['1m', '5m', '15m', '1h', '4h', '1d'].map((tf) => (
                    <button
                      key={tf}
                      onClick={() => setTimeframe(tf)}
                      className={`px-1.5 py-0.5 rounded-md text-[10.5px] font-bold transition-all ${
                        timeframe === tf
                          ? 'bg-[#2962ff] text-white shadow'
                          : 'text-white/60 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
              </div>

              {/* 2️⃣ HAUT-DROITE : Bouton trade + Thème + Quitter */}
              <div className="absolute top-2.5 right-2.5 z-[110] flex items-center gap-1.5 select-none">

                {/* Bouton Atelier Tri & Zones directement accessible en Plein Écran */}
                <button
                  onClick={async () => {
                    const nouveauMode = !modeAnnotation;
                    setModeAnnotation(nouveauMode);
                    setDockAnnotationMobileReduit(false);
                    if (nouveauMode && tradesBase.length === 0) {
                      await handleSynchroniserTradesAnnotation(true);
                    }
                  }}
                  className={`flex items-center gap-1 px-2 h-7 rounded-xl backdrop-blur-md border text-xs font-bold shadow-xl transition-all active:scale-95 ${
                    modeAnnotation
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-[#1e222d]/85 hover:bg-[#2a2e39] text-amber-300 border-[#2a2e39]'
                  }`}
                  title="Activer / masquer l'Atelier de Tri & Zones"
                >
                  <span>🏷️</span>
                  <span className="hidden sm:inline">Tri</span>
                </button>

                {/* Bouton Bots en mode plein écran */}
                <button
                  onClick={() => setModalBotOuverte(true)}
                  className={`flex items-center gap-1 px-2 h-7 rounded-xl backdrop-blur-md border text-xs font-bold shadow-xl transition-all active:scale-95 ${
                    botReplayActif
                      ? 'bg-emerald-600/90 text-white border-emerald-400/40 animate-pulse'
                      : 'bg-[#1e222d]/85 hover:bg-[#2a2e39] text-white border-[#2a2e39]'
                  }`}
                  title="Ouvrir le Studio de Bots"
                >
                  <span>🤖</span>
                  <span className="hidden sm:inline">{botReplayActif ? 'Bot Actif' : 'Bots'}</span>
                </button>

                {/* Bouton Planifier / Enregistrer — visible uniquement si une position est active */}
                {positionActive && (
                  !positionActive.estCloturee ? (
                    // Position ouverte → bouton Planifier
                    <button
                      onClick={() => initialiserPlanificationTrade(positionActive)}
                      disabled={initialisantPlanification}
                      className="flex items-center gap-1 px-2.5 h-7 rounded-xl bg-[#7c3aed]/90 hover:bg-[#6d28d9] backdrop-blur-md border border-[#7c3aed]/40 text-white text-[10px] font-bold shadow-xl transition-all active:scale-95 disabled:opacity-50"
                      title="Planifier ce trade dans le journal"
                    >
                      {initialisantPlanification ? (
                        <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : '📝'}
                      Planifier
                    </button>
                  ) : (
                    // Position clôturée → bouton Enregistrer
                    <button
                      onClick={() => initialiserResolutionTrade(positionActive)}
                      disabled={initialisantResolution}
                      className="flex items-center gap-1 px-2.5 h-7 rounded-xl bg-[#10b981]/90 hover:bg-[#059669] backdrop-blur-md border border-[#10b981]/40 text-white text-[10px] font-bold shadow-xl transition-all active:scale-95 disabled:opacity-50"
                      title="Enregistrer le résultat dans le journal"
                    >
                      {initialisantResolution ? (
                        <span className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : '📝'}
                      Enregistrer
                    </button>
                  )
                )}

                {/* Toggle thème clair/sombre */}
                <button
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  title={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
                  className="w-7 h-7 flex items-center justify-center rounded-xl bg-[#1e222d]/85 hover:bg-[#2a2e39] backdrop-blur-md border border-[#2a2e39] text-white text-xs shadow-xl transition-all active:scale-95"
                >
                  {theme === 'dark' ? '☀️' : '🌙'}
                </button>

                {/* Quitter le plein écran */}
                <button
                  onClick={basculerPleinEcran}
                  className="flex items-center justify-center w-7 h-7 rounded-xl bg-[#1e222d]/85 hover:bg-red-500/90 hover:border-red-500/40 backdrop-blur-md border border-[#2a2e39] text-white text-xs font-bold shadow-xl transition-all active:scale-95"
                  title="Quitter le mode plein écran (Esc)"
                >
                  ✕
                </button>
              </div>

              {/* 5️⃣ TRADE DRAWER EN PLEIN ÉCRAN */}
              {/* En mode fullscreen (z-[200]), le TradeDrawer doit être à z-[300] pour passer par-dessus */}
              {/* Sans ça, le drawer (z-[100]) resterait masqué par le conteneur plein écran */}
              {(isNewTradeOpen || initialisantPlanification || initialisantResolution) && (
                <div className="absolute inset-0 z-[300] flex">
                  {/* Overlay semi-transparent derrière le drawer */}
                  <div className="absolute inset-0 bg-black/60" />

                  {/* Le panneau du drawer à droite */}
                  <div className="absolute top-0 right-0 h-full w-full max-w-[420px] flex flex-col bg-surface border-l border-border shadow-2xl">
                    {initialisantPlanification || initialisantResolution ? (
                      // Spinner pendant la capture automatique du graphique
                      <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-3 text-center">
                        <span className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
                        <p className="text-xs font-semibold text-txt">
                          {initialisantPlanification
                            ? 'Planification : capture automatique du graphique...'
                            : 'Résolution : capture automatique de clôture...'}
                        </p>
                        <p className="text-[10px] text-txt3">Veuillez patienter pendant l'upload...</p>
                      </div>
                    ) : (
                      <TradeDrawer isInline={true} backtestMode={true} onCaptureGraphique={capturerGraphique} />
                    )}
                  </div>
                </div>
              )}

              {/* Pilule flottante de navigation rapide en Plein Écran quand l'Atelier Tri & Zones est actif */}
              {modeAnnotation && (
                <div className="absolute top-11 left-2.5 right-2.5 z-[110] flex items-center gap-1.5 px-2 py-1 rounded-xl bg-[#131722]/90 border border-amber-500/40 backdrop-blur-md shadow-xl text-xs">
                  <button
                    type="button"
                    disabled={fileTradesAnnotation.length === 0}
                    onClick={() => {
                      const idx = indexTradeFileActuel > 0 ? indexTradeFileActuel - 1 : fileTradesAnnotation.length - 1;
                      if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
                    }}
                    className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#1e222d] border border-[#2a2e39] text-slate-100 disabled:opacity-40 shrink-0"
                    title="Trade précédent"
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    onClick={() => setTiroirMobileFileOuvert(true)}
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#1e222d] border border-amber-500/40 text-slate-100 flex items-center justify-between gap-1 text-[11px] font-bold"
                  >
                    {tradeActifPourAnnotation ? (
                      <>
                        <span className="truncate flex items-center gap-1">
                          <span>{LABELS_STATUT_TRI[statutTriCourant].icone}</span>
                          <span>{extraireContexteReplay(tradeActifPourAnnotation)?.pair || tradeActifPourAnnotation.pair}</span>
                          <span className={tradeActifPourAnnotation.direction === 'long' ? 'text-emerald-400' : 'text-rose-400'}>
                            {tradeActifPourAnnotation.direction === 'long' ? '↑' : '↓'}
                          </span>
                          <span className="text-[10px] font-normal text-slate-400">
                            {(tradeActifPourAnnotation.result || '').toUpperCase()}
                          </span>
                        </span>
                        <span className="text-[10px] text-amber-300 font-mono shrink-0">
                          {indexTradeFileActuel >= 0 ? `${indexTradeFileActuel + 1}/${fileTradesAnnotation.length}` : ''} ▾
                        </span>
                      </>
                    ) : (
                      <span className="truncate text-amber-200">
                        📋 Choisir un trade ({fileTradesAnnotation.length}) ▾
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={fileTradesAnnotation.length === 0}
                    onClick={() => {
                      if (!tradeActifPourAnnotation && fileTradesAnnotation[0]) {
                        chargerTradePourAnnotation(fileTradesAnnotation[0]);
                      } else {
                        const idx =
                          indexTradeFileActuel >= 0 && indexTradeFileActuel + 1 < fileTradesAnnotation.length
                            ? indexTradeFileActuel + 1
                            : 0;
                        if (fileTradesAnnotation[idx]) chargerTradePourAnnotation(fileTradesAnnotation[idx]);
                      }
                    }}
                    className="w-8 h-8 flex items-center justify-center rounded-lg bg-[#1e222d] border border-[#2a2e39] text-slate-100 disabled:opacity-40 shrink-0"
                    title="Trade suivant"
                  >
                    ▶
                  </button>
                  {tradeActifPourAnnotation && (
                    <button
                      type="button"
                      onClick={() => chargerTradePourAnnotation(tradeActifPourAnnotation)}
                      className="w-8 h-8 flex items-center justify-center rounded-lg bg-sky-900/70 border border-sky-500/40 text-sky-200 shrink-0"
                      title="Aller à l'entrée"
                    >
                      🎯
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setTiroirMobileNoteTriOuvert(true)}
                    className="relative w-8 h-8 flex items-center justify-center rounded-lg bg-[#1e222d] border border-amber-500/40 text-amber-200 shrink-0"
                    title="Note, qualité et zones posées"
                  >
                    📝
                    {annotationsManuelles.length > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black flex items-center justify-center">
                        {annotationsManuelles.length}
                      </span>
                    )}
                  </button>
                </div>
              )}

              {/* 3️⃣ BAS-GAUCHE : Barre horizontale d'outils de dessin (masquée si Dock Tri & Zones déployé) */}
              {!(modeAnnotation && !dockAnnotationMobileReduit) && (
              <div className="absolute bottom-2.5 left-2.5 z-[110] flex items-center gap-0.5 p-1 rounded-2xl bg-[#1e222d]/90 border border-[#2a2e39] backdrop-blur-md shadow-2xl select-none">
                {/* Curseur */}
                <button
                  onClick={() => setOutilActif(null)}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === null ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Curseur / Sélection"
                >
                  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor">
                    <path d="M2 1l12 6.5L9.5 9l-1 5.5L2 1z" />
                  </svg>
                </button>

                <div className="w-px h-4 bg-white/10 mx-0.5" />

                {/* Ligne de tendance */}
                <button
                  onClick={() => setOutilActif(outilActif === 'trend-line' ? null : 'trend-line')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'trend-line' ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Ligne de tendance ╱"
                >
                  ╱
                </button>

                {/* Ligne horizontale */}
                <button
                  onClick={() => setOutilActif(outilActif === 'horizontal-line' ? null : 'horizontal-line')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'horizontal-line' ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Ligne horizontale ―"
                >
                  ―
                </button>

                {/* Rectangle / Zone POI */}
                <button
                  onClick={() => setOutilActif(outilActif === 'rectangle' ? null : 'rectangle')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'rectangle' ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Zone POI / Rectangle ▭"
                >
                  ▭
                </button>

                {/* Retracement Fibonacci */}
                <button
                  onClick={() => setOutilActif(outilActif === 'fib-retracement' ? null : 'fib-retracement')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'fib-retracement' ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Retracement Fibonacci ≡"
                >
                  ≡
                </button>

                {/* Annotation Texte */}
                <button
                  onClick={() => setOutilActif(outilActif === 'text-annotation' ? null : 'text-annotation')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'text-annotation' ? 'bg-[#2962ff] text-white' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Annotation Texte T"
                >
                  T
                </button>

                <div className="w-px h-4 bg-white/10 mx-0.5" />

                {/* Position Long */}
                <button
                  onClick={() => setOutilActif(outilActif === 'pos-long' ? null : 'pos-long')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'pos-long' ? 'bg-emerald-500 text-white' : 'text-emerald-400 hover:bg-white/10'
                  }`}
                  title="Position Long ▲"
                >
                  ▲
                </button>

                {/* Position Short */}
                <button
                  onClick={() => setOutilActif(outilActif === 'pos-short' ? null : 'pos-short')}
                  className={`w-8 h-8 flex items-center justify-center rounded-xl text-xs font-bold transition-colors ${
                    outilActif === 'pos-short' ? 'bg-rose-500 text-white' : 'text-rose-400 hover:bg-white/10'
                  }`}
                  title="Position Short ▼"
                >
                  ▼
                </button>
              </div>
              )}

              {/* 4️⃣ BAS-DROITE : Mini barre de Replay (masquée si Dock Tri & Zones déployé) */}
              {!(modeAnnotation && !dockAnnotationMobileReduit) && (
              <div className="absolute bottom-2.5 right-2.5 z-[110] flex items-center gap-1 p-1 rounded-2xl bg-[#1e222d]/90 border border-[#2a2e39] backdrop-blur-md shadow-2xl select-none">
                {/* Découpe Replay — positionner le début du replay sur une bougie */}
                <button
                  onClick={() => setOutilActif(outilActif === 'replay-cut' ? null : 'replay-cut')}
                  className={`w-7 h-7 flex items-center justify-center rounded-xl text-xs transition-colors ${
                    outilActif === 'replay-cut' ? 'bg-amber-500 text-white shadow' : 'text-white/70 hover:bg-white/10 hover:text-white'
                  }`}
                  title="Découpe Replay ✂️"
                >
                  ✂️
                </button>

                <div className="w-px h-3.5 bg-white/15" />

                {/* Bougie précédente */}
                <button
                  onClick={() => reculerBougie()}
                  className="w-7 h-7 flex items-center justify-center rounded-xl text-xs text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                  title="Bougie précédente"
                >
                  ⏪
                </button>

                {/* Play / Pause */}
                <button
                  onClick={() => setEstEnLecture(!estEnLecture)}
                  className={`px-2.5 h-7 flex items-center justify-center rounded-xl text-xs font-bold transition-all shadow ${
                    estEnLecture ? 'bg-[#ff9800] text-white' : 'bg-[#26a69a] text-white'
                  }`}
                  title="Lecture / Pause (Espace)"
                >
                  {estEnLecture ? '⏸' : '▶'}
                </button>

                {/* Bougie suivante */}
                <button
                  onClick={() => {
                    setEstEnLecture(false);
                    avancerBougie();
                  }}
                  className="w-7 h-7 flex items-center justify-center rounded-xl text-xs text-white/70 hover:bg-white/10 hover:text-white transition-colors"
                  title="Bougie suivante (→)"
                >
                  ⏩
                </button>

                <div className="w-px h-3.5 bg-white/15" />

                {/* Trade / signal précédent */}
                <button
                  type="button"
                  onClick={() => naviguerVersTradeFile('precedent')}
                  disabled={sourceNavigationEffective === 'DB_MANUEL' && synchroTradesEnCours}
                  className="w-7 h-7 flex items-center justify-center rounded-xl text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-40"
                  title={
                    scriptNavigationActif
                      ? `Précédent : ${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length})`
                      : 'Trade DB précédent'
                  }
                >
                  ◀
                </button>

                {/* Sélecteur de source compact (DB ou indicateur attaché) */}
                <select
                  value={sourceNavigationEffective}
                  onChange={(e) => setSourceNavigationTrade(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                  aria-label="Source de navigation des trades"
                  title={
                    scriptNavigationActif
                      ? `${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length} point(s))`
                      : 'Choisir la source à parcourir (trades DB ou indicateur attaché)'
                  }
                  className="h-7 px-1.5 rounded-xl bg-white/10 border border-white/15 text-white text-[10px] font-semibold max-w-[110px] sm:max-w-[145px] truncate cursor-pointer outline-none"
                >
                  <option value="DB_MANUEL" className="bg-[#1e222d] text-white">
                    📚 Mes trades (DB)
                  </option>
                  {indicateursAttaches.map((script) => (
                    <option key={script.id} value={script.id} className="bg-[#1e222d] text-white">
                      📈 {script.nom}
                    </option>
                  ))}
                </select>

                {/* Trade / signal suivant */}
                <button
                  type="button"
                  onClick={() => naviguerVersTradeFile('suivant')}
                  disabled={sourceNavigationEffective === 'DB_MANUEL' && synchroTradesEnCours}
                  className="w-7 h-7 flex items-center justify-center rounded-xl text-xs text-white/80 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-40"
                  title={
                    scriptNavigationActif
                      ? `Suivant : ${scriptNavigationActif.nom} (${pointsNavigationIndicateur.length})`
                      : 'Trade DB suivant'
                  }
                >
                  ▶
                </button>

                {/* Compteur bougie discret */}
                {donneesCompletes.length > 0 && (
                  <span className="text-white/40 text-[10px] font-mono px-1 hidden sm:inline">
                    {indexCourant + 1}/{donneesCompletes.length}
                  </span>
                )}
              </div>
              )}
            </>
          )}
          {erreur && (
            <div className={`border-b text-xs px-4 py-2 ${C.errBg}`}>
              ⚠️ {erreur}
            </div>
          )}

          {/* ── 🎬 BANDEAU COCKPIT TESTEUR DE STRATÉGIE VISUEL (STYLE STRATEGY TESTER MT5) ── */}
          {testeurVisuelBot?.actif && etatLiveTesteurVisuel && (
            <div className="border-b border-purple-500/40 bg-[#131722] text-slate-100 px-3 py-2 flex flex-col gap-2 z-30 shadow-lg select-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* 1. Titre Mode + Sélecteur Fractal HTF ➔ LTF */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded-md bg-purple-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs">
                    <span>🎬</span>
                    <span>
                      Testeur Visuel MT5{' '}
                      {testeurVisuelBot.modeFractal
                        ? `(${testeurVisuelBot.timeframeHTF.toUpperCase()} ➔ ${testeurVisuelBot.timeframeLTF.toUpperCase()})`
                        : `(Mono-TF ${timeframe.toUpperCase()})`}
                    </span>
                  </span>

                  {/* Boutons de Bascule de Timeframe Instantanée pendant le Backtest */}
                  <div className="flex items-center gap-1 bg-slate-900/90 px-1.5 py-0.5 rounded-lg border border-slate-700">
                    <span className="text-[10px] text-slate-400 font-semibold mr-0.5">Vue UT :</span>
                    {[
                      { tf: '4h', label: '🏛️ H4 (Maître)' },
                      { tf: '1h', label: 'H1' },
                      { tf: '30m', label: '🔬 M30' },
                      { tf: '15m', label: '🔬 M15' },
                      { tf: '5m', label: '🔬 M5' },
                    ].map((item) => (
                      <button
                        key={item.tf}
                        onClick={() => setTimeframe(item.tf)}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                          timeframe === item.tf
                            ? item.tf === '4h'
                              ? 'bg-amber-500 text-slate-950 shadow-xs'
                              : 'bg-purple-600 text-white shadow-xs'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                        title={`Basculer le graphique en ${item.label} au même instant du Replay`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>

                  {/* Filtre Order Block en direct */}
                  {testeurVisuelBot.modeFractal && (
                    <select
                      value={testeurVisuelBot.filtreZoneOB}
                      onChange={(e) =>
                        mettreAJourTesteurVisuelBot({ filtreZoneOB: e.target.value as any })
                      }
                      className="bg-slate-900 border border-slate-700 rounded-md px-2 py-0.5 text-[10px] text-emerald-300 font-semibold outline-none cursor-pointer"
                      title="Filtrer les entrées LTF selon les Order Blocks Classiques SMC protégés"
                    >
                      <option value="TOUTE_LA_PLAGE">📦 Toute la Plage H4</option>
                      <option value="TOUT_OB_PROTEGE">🟦 Contact Order Block Protégé</option>
                      <option value="DERNIER_OB_UNIQUEMENT">🛡️ Dernier OB Uniquement</option>
                    </select>
                  )}
                </div>

                {/* 2. Contrôles de Lecture & Sauts Intelligents (Prochain Setup H4 / Prochain Trade LTF) */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    onClick={() => setEstEnLecture(!estEnLecture)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all cursor-pointer flex items-center gap-1 shadow-xs ${
                      estEnLecture
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                    }`}
                  >
                    <span>{estEnLecture ? '⏸' : '▶'}</span>
                    <span>{estEnLecture ? 'Pause' : 'Play'}</span>
                  </button>

                  <button
                    onClick={() => {
                      setEstEnLecture(false);
                      avancerBougie();
                    }}
                    className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[10px] font-bold text-slate-200 cursor-pointer"
                    title="Avancer d'une bougie (→)"
                  >
                    ⏩ +1
                  </button>

                  {etatLiveTesteurVisuel.prochainSetupHTF && (
                    <button
                      onClick={() =>
                        sauterVersTimestampReplay(
                          etatLiveTesteurVisuel.prochainSetupHTF!.tempsConfirmationMs,
                          0,
                          `🏛️ Positionné sur la confirmation du Setup Maître ${testeurVisuelBot.timeframeHTF.toUpperCase()} (${etatLiveTesteurVisuel.prochainSetupHTF!.type}) !`
                        )
                      }
                      className="px-2.5 py-1 rounded-md bg-amber-950/90 hover:bg-amber-800 border border-amber-500/50 text-[10px] font-bold text-amber-200 transition-colors cursor-pointer"
                      title="Sauter directement à la confirmation du prochain Setup Maître H4"
                    >
                      🏛️ ⏭️ Prochain Setup H4
                    </button>
                  )}

                  {etatLiveTesteurVisuel.prochainTradeLTF && (
                    <button
                      onClick={() =>
                        sauterVersTimestampReplay(
                          etatLiveTesteurVisuel.prochainTradeLTF!.tEntreeMs,
                          2,
                          `🎯 Positionné 2 bougies avant la prochaine entrée LTF (${etatLiveTesteurVisuel.prochainTradeLTF!.direction.toUpperCase()} @ ${etatLiveTesteurVisuel.prochainTradeLTF!.prixEntree.toFixed(4)}) !`
                        )
                      }
                      className="px-2.5 py-1 rounded-md bg-cyan-950/90 hover:bg-cyan-800 border border-cyan-500/50 text-[10px] font-bold text-cyan-200 transition-colors cursor-pointer"
                      title="Sauter 2 bougies avant la prochaine prise de position LTF du bot pour la voir se déclencher en direct"
                    >
                      🎯 ⏭️ Prochain Trade LTF
                    </button>
                  )}

                  {/* Options de Pause Automatique */}
                  <label className="flex items-center gap-1 text-[10px] text-slate-300 bg-slate-900 px-2 py-1 rounded-md border border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={testeurVisuelBot.pauseAutoSurSetupHTF}
                      onChange={(e) =>
                        mettreAJourTesteurVisuelBot({ pauseAutoSurSetupHTF: e.target.checked })
                      }
                      className="w-3 h-3 accent-amber-500 rounded"
                    />
                    <span>Pause/Setup H4</span>
                  </label>

                  <label className="flex items-center gap-1 text-[10px] text-slate-300 bg-slate-900 px-2 py-1 rounded-md border border-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={testeurVisuelBot.pauseAutoSurTradeLTF}
                      onChange={(e) =>
                        mettreAJourTesteurVisuelBot({ pauseAutoSurTradeLTF: e.target.checked })
                      }
                      className="w-3 h-3 accent-cyan-500 rounded"
                    />
                    <span>Pause/Trade LTF</span>
                  </label>

                  <button
                    onClick={() => setJournalTesteurVisuelOuvert(!journalTesteurVisuelOuvert)}
                    className={`px-2 py-1 rounded-md border text-[10px] font-bold transition-colors cursor-pointer ${
                      journalTesteurVisuelOuvert
                        ? 'bg-purple-800 border-purple-400 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-300'
                    }`}
                  >
                    📜 Trades ({etatLiveTesteurVisuel.tradesOuvertsJusquIci.length}/
                    {etatLiveTesteurVisuel.tousTrades.length})
                  </button>

                  <button
                    onClick={() => arreterTesteurVisuelBot()}
                    className="px-2 py-1 rounded-md bg-rose-950/80 hover:bg-rose-800 border border-rose-500/40 text-[10px] font-bold text-rose-200 cursor-pointer"
                    title="Fermer le bandeau du Testeur Visuel"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* 3. Barre de Télémétrie Live : Capital, P&L, Win Rate & État du Setup Maître H4 */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800 text-[11px]">
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="font-mono">
                    💰 Capital Live :{' '}
                    <strong className="text-white">${etatLiveTesteurVisuel.capitalLive.toFixed(2)}</strong>{' '}
                    <span
                      className={
                        etatLiveTesteurVisuel.pnlRealise >= 0 ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'
                      }
                    >
                      ({etatLiveTesteurVisuel.pnlRealise >= 0 ? '+' : ''}
                      {etatLiveTesteurVisuel.pnlPctLive}%)
                    </span>
                  </span>

                  <span className="text-slate-600">|</span>

                  <span>
                    🏆 Win Rate Live :{' '}
                    <strong className="text-cyan-300">{etatLiveTesteurVisuel.winrateLive}%</strong>{' '}
                    <span className="text-[10px] text-slate-400">
                      ({etatLiveTesteurVisuel.gagnants}W / {etatLiveTesteurVisuel.perdants}L)
                    </span>
                  </span>

                  <span className="text-slate-600">|</span>

                  {etatLiveTesteurVisuel.tradeEnCours ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold">
                      ⚡ Position LTF Active : {etatLiveTesteurVisuel.tradeEnCours.direction.toUpperCase()} @{' '}
                      {etatLiveTesteurVisuel.tradeEnCours.prixEntree.toFixed(4)} | SL:{' '}
                      {etatLiveTesteurVisuel.tradeEnCours.stopLoss.toFixed(4)} ➔ TP H4:{' '}
                      {etatLiveTesteurVisuel.tradeEnCours.takeProfit.toFixed(4)} (
                      {etatLiveTesteurVisuel.tradeEnCours.ratioRR}R)
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400">Aucune position LTF ouverte à cette bougie</span>
                  )}
                </div>

                {/* État en direct du Setup Maître H4 */}
                <div>
                  {etatLiveTesteurVisuel.setupHTFActif ? (
                    <span className="px-2 py-0.5 rounded bg-purple-950/90 border border-purple-500/50 text-purple-200 text-[10px] font-semibold">
                      🏛️ Setup {testeurVisuelBot.timeframeHTF.toUpperCase()}{' '}
                      <strong>{etatLiveTesteurVisuel.setupHTFActif.type}</strong> Actif | Plage Protégée : [
                      {Math.min(
                        etatLiveTesteurVisuel.setupHTFActif.prixSL_HTF,
                        etatLiveTesteurVisuel.setupHTFActif.bornePlageHTF
                      ).toFixed(4)}{' '}
                      ➔{' '}
                      {Math.max(
                        etatLiveTesteurVisuel.setupHTFActif.prixSL_HTF,
                        etatLiveTesteurVisuel.setupHTFActif.bornePlageHTF
                      ).toFixed(4)}
                      ] | 🎯 Grand TP : {etatLiveTesteurVisuel.setupHTFActif.prixTP_HTF.toFixed(4)} (Prof:
                      {etatLiveTesteurVisuel.setupHTFActif.profondeurZigZag})
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-400 italic">
                      ⏳ En attente d'un Setup Maître {testeurVisuelBot.timeframeHTF.toUpperCase()} confirmé...
                    </span>
                  )}
                </div>
              </div>

              {/* 4. Tiroir dépliable : Journal Live des Trades du Testeur Visuel (cliquable pour se téléporter) */}
              {journalTesteurVisuelOuvert && (
                <div className="max-h-36 overflow-y-auto border-t border-slate-800 pt-1.5 mt-0.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                  {etatLiveTesteurVisuel.tousTrades.length === 0 ? (
                    <div className="text-[11px] text-slate-400 py-2 col-span-full text-center">
                      Aucun trade détecté sur cette période avec les filtres actuels.
                    </div>
                  ) : (
                    etatLiveTesteurVisuel.tousTrades.map((tr, idx) => {
                      const estFutur = tr.tEntreeMs > etatLiveTesteurVisuel.tCourantMs;
                      const estEnCours =
                        tr.tEntreeMs <= etatLiveTesteurVisuel.tCourantMs &&
                        tr.tSortieMs > etatLiveTesteurVisuel.tCourantMs;
                      return (
                        <button
                          key={tr.id}
                          onClick={() =>
                            sauterVersTimestampReplay(
                              tr.tEntreeMs,
                              2,
                              `🎯 Téléporté sur le Trade #${idx + 1} (${tr.direction.toUpperCase()} @ ${tr.prixEntree.toFixed(4)})`
                            )
                          }
                          className={`flex items-center justify-between px-2.5 py-1 rounded border text-left text-[10px] transition-all cursor-pointer ${
                            estEnCours
                              ? 'bg-cyan-950/90 border-cyan-400 text-cyan-100'
                              : estFutur
                                ? 'bg-slate-900/50 border-slate-800 text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                                : tr.resultat === 'win'
                                  ? 'bg-emerald-950/40 border-emerald-600/40 text-emerald-200 hover:bg-emerald-900/50'
                                  : 'bg-rose-950/40 border-rose-600/40 text-rose-200 hover:bg-rose-900/50'
                          }`}
                          title="Cliquer pour positionner le graphique 2 bougies avant ce trade"
                        >
                          <span className="font-bold">
                            #{idx + 1} {tr.direction === 'long' ? '▲ BUY' : '▼ SELL'} @{' '}
                            {tr.prixEntree.toFixed(4)} ({tr.ratioRR}R)
                          </span>
                          <span className="font-mono font-semibold">
                            {estEnCours
                              ? '⚡ EN COURS'
                              : estFutur
                                ? '⏭️ Futur'
                                : tr.resultat === 'win'
                                  ? `✅ +$${tr.pnlMontant}`
                                  : `❌ -$${Math.abs(tr.pnlMontant)}`}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          <BacktestChart
            ref={chartRef}
            activeTool={outilActif}
            onDrawingComplete={() => setOutilActif(null)}
            onScrollToLeft={chargerAnneePrecedenteCloud}
            height={hauteurGraphique}
            theme={theme}
            timeframe={timeframe}
            onChangeTimeframe={(nouveauTf) => setTimeframe(nouveauTf)}
            onOpenIndicatorModal={(scriptId, onglet) => {
              setScriptIdPourEdition(scriptId || null);
              setOngletInitialIndicateurs(onglet || (scriptId ? 'configuration' : 'indicateurs'));
              setModalIndicateursOuvert(true);
            }}
          />

          {/* ── 📱 DOCK BAS TACTILE AU POUCE : Tri & Zones (Mobile & Plein Écran) ── */}
          {modeAnnotation && (estMobile || estPleinEcran) && (
            dockAnnotationMobileReduit ? (
              <button
                type="button"
                onClick={() => setDockAnnotationMobileReduit(false)}
                className="fixed sm:absolute left-2.5 bottom-16 z-[120] px-3 h-9 rounded-full bg-amber-500 text-slate-950 font-extrabold text-xs shadow-2xl border border-amber-200 flex items-center gap-1.5"
                title="Réouvrir la palette Zones & Tri"
              >
                <span>🏷️</span>
                <span>Tri & Zones ({annotationsManuelles.length}z)</span>
                <span>▴</span>
              </button>
            ) : (
              <div
                className={`${
                  estPleinEcran ? 'fixed' : 'relative'
                } bottom-0 left-0 right-0 z-[120] bg-[#131722]/96 backdrop-blur-md border-t border-amber-500/40 px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] space-y-1.5 shadow-2xl flex-shrink-0`}
              >
                {/* Ligne 1 : Palette défilante au pouce des 6 outils anatomiques + bouton Réduire */}
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
                    {Object.values(CONFIG_ANNOTATIONS_MANUELLES).map((cfg) => {
                      const actif = outilActif === cfg.outilId;
                      return (
                        <button
                          key={cfg.outilId}
                          type="button"
                          onClick={() => setOutilActif(actif ? null : (cfg.outilId as OutilAnnotationId))}
                          className={`min-h-[36px] px-2.5 rounded-xl font-bold text-[11px] border transition-all flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 ${
                            actif
                              ? 'bg-amber-500 text-slate-950 border-amber-200 shadow-md'
                              : 'bg-[#1e222d] text-[#e2e8f0] border-[#2a2e39]'
                          }`}
                        >
                          <span className="text-sm leading-none">{cfg.icone}</span>
                          <span>{cfg.labelCourt}</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() => setDockAnnotationMobileReduit(true)}
                    className="w-9 min-h-[36px] flex items-center justify-center rounded-xl bg-[#1e222d] border border-[#2a2e39] text-slate-300 font-bold shrink-0"
                    title="Réduire pour accéder aux contrôles Replay"
                  >
                    ▾
                  </button>
                </div>

                {/* Ligne 2 : Boutons de classification rapide 1-tap au pouce */}
                {tradeActifPourAnnotation ? (
                  <div className="grid grid-cols-4 gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEnregistrerAnnotationsTrade(true, 'retenu_autoroute')}
                      disabled={sauvegardeAnnotationEnCours}
                      className="min-h-[38px] px-1 rounded-xl bg-emerald-600 active:bg-emerald-500 text-white font-bold text-[11px] disabled:opacity-50 flex items-center justify-center gap-1 shadow-sm"
                    >
                      <span>✅</span>
                      <span className="truncate">Autoroute</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEnregistrerAnnotationsTrade(true, 'cas_limite_piege')}
                      disabled={sauvegardeAnnotationEnCours}
                      className="min-h-[38px] px-1 rounded-xl bg-amber-500 active:bg-amber-400 text-slate-950 font-bold text-[11px] disabled:opacity-50 flex items-center justify-center gap-1 shadow-sm"
                    >
                      <span>⚠️</span>
                      <span className="truncate">Limite</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEnregistrerAnnotationsTrade(true, 'exclu_hors_setup')}
                      disabled={sauvegardeAnnotationEnCours}
                      className="min-h-[38px] px-1 rounded-xl bg-rose-700 active:bg-rose-600 text-white font-bold text-[11px] disabled:opacity-50 flex items-center justify-center gap-1 shadow-sm"
                    >
                      <span>🚫</span>
                      <span className="truncate">Exclure</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEnregistrerAnnotationsTrade(false)}
                      disabled={sauvegardeAnnotationEnCours}
                      className="min-h-[38px] px-1 rounded-xl bg-[#1e222d] border border-[#334155] text-slate-100 font-bold text-[11px] disabled:opacity-50 flex items-center justify-center gap-1"
                    >
                      <span>{sauvegardeAnnotationEnCours ? '⏳' : '💾'}</span>
                      <span className="truncate">Sauver</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-amber-200/85 truncate">
                      Mode libre — marque tes zones ou ouvre la liste
                    </span>
                    <button
                      type="button"
                      onClick={() => setTiroirMobileFileOuvert(true)}
                      className="px-3 min-h-[34px] rounded-xl bg-amber-500 text-slate-950 font-bold text-[11px] shrink-0"
                    >
                      📋 File ({fileTradesAnnotation.length})
                    </button>
                  </div>
                )}
              </div>
            )
          )}
        </div>

        {/* ─── PANEL DROIT / MODAL MOBILE : Affiché uniquement hors mode plein écran ─── */}
        {/* En mode plein écran, le TradeDrawer est rendu à l'intérieur du conteneur fixed (voir section 5️⃣) */}
        {!estPleinEcran && (isNewTradeOpen || initialisantPlanification || initialisantResolution) && (
          estMobile ? (
            // Sur smartphone Android, le TradeDrawer s'affiche comme une modal en plein écran avec bouton retour
            <TradeDrawer isInline={false} backtestMode={true} onCaptureGraphique={capturerGraphique} />
          ) : (
            // Sur tablette et desktop, on garde le panneau latéral élégant fixé à droite du graphique
            <div className="w-[420px] flex flex-col border-l flex-shrink-0 transition-all duration-300 bg-surface">
              {initialisantPlanification || initialisantResolution ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 space-y-3 text-center bg-surface">
                  <span className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin"></span>
                  <p className="text-xs font-semibold text-txt">
                    {initialisantPlanification
                      ? 'Planification : capture automatique du graphique...'
                      : 'Résolution : capture automatique de clôture...'}
                  </p>
                  <p className="text-[10px] text-txt3">Veuillez patienter pendant l'upload...</p>
                </div>
              ) : (
                <TradeDrawer isInline={true} backtestMode={true} onCaptureGraphique={capturerGraphique} />
              )}
            </div>
          )
        )}
      </div>

      <AIDatasetModal
        ouvert={modalAIDatasetOuverte}
        onFermer={() => setModalAIDatasetOuverte(false)}
        onNombreChange={(nb) => setNbEchantillonsIA(nb)}
      />

      {/* Fiche modale tactile ultra-rapide (< 16ms) pour smartphone sans bloquer l'UI */}
      <BacktestTradeModal
        ouvert={modalMobileOuverte}
        onFermer={() => setModalMobileOuverte(false)}
        position={positionActive}
        paire={actif !== 'Aucun actif' && actif ? actif : paireCloud}
        timeframe={timeframe}
        annee={String(anneeCloud)}
        journal_type={journalDest}
        onOuvrirFormulaireComplet={handleOuvrirFormulaireComplet}
        promiseCapture={promiseCaptureMobile}
        onRecapturer={capturerGraphique}
      />

      {/* Modal Style TradingView pour ajouter/supprimer indicateurs et régler la télémétrie */}
      <BacktestIndicatorsModal
        isOpen={modalIndicateursOuvert}
        onClose={() => {
          setModalIndicateursOuvert(false);
          setScriptIdPourEdition(null);
        }}
        idInitialScriptSelectionne={scriptIdPourEdition}
        ongletInitial={ongletInitialIndicateurs}
      />

      {/* Modal Studio de Bots Automatisés (Extensions sans recompilation) */}
      <BacktestBotModal
        isOpen={modalBotOuverte}
        onClose={() => setModalBotOuverte(false)}
        bougies={donneesCompletes}
        onLancerReplayVisuel={(bot) => {
          setBotReplayActif(bot);
          setEstEnLecture(true);
          addToast(`🤖 Bot "${bot.nom}" démarré en Replay Visuel !`, 'success');
        }}
      />

      {/* 🧪 Modal Inspecteur de Setup (Sondeur de Rétro-Ingénierie) */}
      <ModalInspecteurSetup />

      {/* 📊 Modal Banque de Setups & Synthèse Statistique */}
      <ModalBanqueSetups />

      {/* ── 📱 Bottom-Sheet 1 : File des trades, filtres, Sync DB & Export JSON ── */}
      {tiroirMobileFileOuvert && (
        <div
          className="fixed inset-0 z-[260] bg-black/70 flex flex-col justify-end"
          onClick={() => setTiroirMobileFileOuvert(false)}
        >
          <div
            className="bg-[#131722] border-t border-amber-500/40 rounded-t-2xl max-h-[80vh] flex flex-col text-slate-100 shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Poignée visuelle + en-tête */}
            <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-[#2a2e39]">
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-amber-300">📋 File de Tri & Zones</span>
                <span className="text-[11px] font-mono text-slate-400">
                  {statsTri.traitesOuAnnotes}/{tradesBacktestables.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTiroirMobileFileOuvert(false)}
                className="w-8 h-8 rounded-full bg-[#1e222d] text-slate-300 font-bold"
              >
                ✕
              </button>
            </div>

            {/* Puces de filtre tactiles */}
            <div className="flex items-center gap-1.5 px-3 py-2 overflow-x-auto scrollbar-none border-b border-[#2a2e39]">
              {[
                { id: 'a_trier', label: `⏳ À trier (${statsTri.aTrier})` },
                { id: 'wins_a_trier', label: `🏆 WIN (${statsTri.winsATrier})` },
                { id: 'retenu_autoroute', label: `✅ Retenus (${statsTri.retenus})` },
                { id: 'cas_limite_piege', label: `⚠️ Limites (${statsTri.casLimites})` },
                { id: 'exclu_hors_setup', label: `🚫 Exclus (${statsTri.exclus})` },
                { id: 'tous', label: `Tous (${tradesBacktestables.length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltreFileAnnotation(f.id as any)}
                  className={`min-h-[34px] px-3 rounded-full text-[11px] font-bold whitespace-nowrap shrink-0 border ${
                    filtreFileAnnotation === f.id
                      ? 'bg-amber-500 text-slate-950 border-amber-300'
                      : 'bg-[#1e222d] text-slate-200 border-[#2a2e39]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Actions rapides Sync / Export */}
            <div className="grid grid-cols-2 gap-2 px-3 py-2 border-b border-[#2a2e39]">
              <button
                type="button"
                onClick={() => handleSynchroniserTradesAnnotation(false)}
                disabled={synchroTradesEnCours}
                className="min-h-[38px] rounded-xl bg-[#1e222d] border border-[#2a2e39] text-slate-200 text-xs font-bold disabled:opacity-50"
              >
                {synchroTradesEnCours ? '⏳ Sync...' : '🔄 Sync Supabase'}
              </button>
              <button
                type="button"
                onClick={handleExporterAnnotationsJson}
                disabled={statsTri.traitesOuAnnotes === 0}
                className="min-h-[38px] rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold disabled:opacity-40"
              >
                📥 Export JSON ({statsTri.traitesOuAnnotes})
              </button>
            </div>

            {/* Liste tactile scrollable des trades */}
            <div className="overflow-y-auto px-3 py-2 space-y-1.5 max-h-[52vh]">
              {fileTradesAnnotation.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  Aucun trade dans ce filtre.
                </div>
              ) : (
                fileTradesAnnotation.map((t) => {
                  const cls = extraireClassificationDuTrade(t);
                  const lbl = LABELS_STATUT_TRI[cls.statutTri];
                  const ctx = extraireContexteReplay(t);
                  const dateTxt = ctx?.timestamp
                    ? new Date(ctx.timestamp * 1000).toISOString().slice(0, 10)
                    : '—';
                  const nbZones = extraireAnnotationsDuTrade(t).length;
                  const estActif = tradeActifPourAnnotation?.id === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={async () => {
                        setTiroirMobileFileOuvert(false);
                        await chargerTradePourAnnotation(t);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left flex items-center justify-between gap-2 ${
                        estActif
                          ? 'bg-amber-500/15 border-amber-400'
                          : 'bg-[#1e222d] border-[#2a2e39] active:bg-[#2a2e39]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          <span>{lbl.icone}</span>
                          <span className="text-white">{ctx?.pair || t.pair}</span>
                          <span className={t.direction === 'long' ? 'text-emerald-400' : 'text-rose-400'}>
                            {t.direction.toUpperCase()}
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            {ctx?.timeframe || 'H1'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {dateTxt} {cls.qualiteSetup ? `· ${cls.qualiteSetup}` : ''} {cls.noteTri ? `· ${cls.noteTri}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            t.result === 'win'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : t.result === 'loss'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-slate-700 text-slate-200'
                          }`}
                        >
                          {t.result || 'N/A'}
                        </span>
                        <span className="text-[10px] font-mono text-amber-300">
                          {nbZones}z
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── 📱 Bottom-Sheet 2 : Qualité, Note de tri & Liste détaillée des zones ── */}
      {tiroirMobileNoteTriOuvert && (
        <div
          className="fixed inset-0 z-[260] bg-black/70 flex flex-col justify-end"
          onClick={() => setTiroirMobileNoteTriOuvert(false)}
        >
          <div
            className="bg-[#131722] border-t border-amber-500/40 rounded-t-2xl max-h-[82vh] flex flex-col text-slate-100 shadow-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-[#2a2e39]">
              <span className="font-bold text-sm text-amber-300">
                📝 Détails & Zones ({annotationsManuelles.length})
              </span>
              <button
                type="button"
                onClick={() => setTiroirMobileNoteTriOuvert(false)}
                className="w-8 h-8 rounded-full bg-[#1e222d] text-slate-300 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto px-4 py-3 space-y-3">
              {/* Qualité du setup */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-300">Qualité du setup</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'A+', label: '⭐ A+ Réf.' },
                    { id: 'standard', label: 'Standard' },
                    { id: 'piege_perdant', label: '🪤 Piège' },
                  ].map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => setQualiteSetupCourante(qualiteSetupCourante === q.id ? '' : (q.id as QualiteSetupTri))}
                      className={`min-h-[38px] rounded-xl border text-xs font-bold ${
                        qualiteSetupCourante === q.id
                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                          : 'bg-[#1e222d] text-slate-200 border-[#2a2e39]'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Note de tri globale */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-300">Note de tri</span>
                <input
                  type="text"
                  value={noteTriCourante}
                  onChange={(e) => setNoteTriCourante(e.target.value)}
                  placeholder="Ex: sprint mou, beau cas d'école H4->H1..."
                  className="w-full min-h-[40px] bg-[#1e222d] text-slate-100 placeholder-slate-500 border border-[#334155] rounded-xl px-3 text-xs outline-none focus:border-amber-400"
                />
              </div>

              {/* Liste des zones posées sur le graphique */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-300">
                    Zones posées ({annotationsManuelles.length})
                  </span>
                  {annotationsManuelles.length > 0 && (
                    <button
                      type="button"
                      onClick={() => viderAnnotationsManuelles()}
                      className="text-[11px] text-rose-400 font-semibold"
                    >
                      Tout effacer
                    </button>
                  )}
                </div>

                {annotationsManuelles.length === 0 ? (
                  <p className="text-[11px] text-slate-500 italic py-2">
                    Aucune zone posée pour l'instant. Choisis un outil dans la barre du bas puis touche le graphique (2 taps ou glisser-relâcher).
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {annotationsManuelles.map((a) => {
                      const cfg = CONFIG_ANNOTATIONS_MANUELLES[a.type];
                      return (
                        <div
                          key={a.id}
                          className="p-2 rounded-xl bg-[#1e222d] border border-[#2a2e39] space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold flex items-center gap-1">
                              <span>{cfg.icone}</span>
                              <span>{cfg.labelCourt}</span>
                              <span className="text-[10px] text-amber-300 font-mono">[{a.timeframe}]</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => supprimerAnnotationManuelle(a.id)}
                              className="px-2 py-1 rounded bg-rose-900/60 text-rose-200 text-[10px] font-bold"
                            >
                              🗑️
                            </button>
                          </div>
                          <input
                            type="text"
                            value={a.note || ''}
                            onChange={(e) => modifierNoteAnnotationManuelle(a.id, e.target.value)}
                            placeholder="Note sur cette zone..."
                            className="w-full min-h-[34px] bg-[#131722] text-amber-100 placeholder-slate-500 border border-[#334155] rounded-lg px-2.5 text-[11px] outline-none focus:border-amber-400"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions du trade actif */}
              {tradeActifPourAnnotation && (
                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#2a2e39]">
                  <button
                    type="button"
                    onClick={() => {
                      setTradeEnCoursAnnotationId(null);
                      chargerChampsTriLocaux(null);
                      setTiroirMobileNoteTriOuvert(false);
                    }}
                    className="min-h-[40px] rounded-xl bg-[#1e222d] border border-[#334155] text-slate-300 text-xs font-bold"
                  >
                    Détacher le trade
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await handleEnregistrerAnnotationsTrade(false);
                      setTiroirMobileNoteTriOuvert(false);
                    }}
                    disabled={sauvegardeAnnotationEnCours}
                    className="min-h-[40px] rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
                  >
                    💾 Sauver & Fermer
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}