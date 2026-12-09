import { agregerBougies, type Bougie } from '@/lib/chartDataHelper';
import type {
  RapportPerformance,
  TradeBotSimule,
  ModeEntreeFractal,
  PlageRechercheHTF,
  NiveauEntreeOB,
  PorteeDetectionOB,
  StatLigneCategorieOB,
  StatistiquesOrderBlocksFractal,
  ResultatVarianteTournoi,
} from '@/types/bot';
import {
  calculerOrchestrateurSMC,
  calculerPlageRechercheHTF,
  detecterOrderBlocksClassiquesDansPlage,
  type ParametresOrchestrateurSMC,
  type SetupOrchestreSMC,
  type OrderBlockClassiqueSMC,
} from '@/lib/indicators/favoris/orchestrateurSMC';
import {
  detecterDojisAvecPlage,
  convertirTempsEnMs,
} from '@/lib/indicators/favoris/sandboxDojiShvedPlage';
import {
  calculerImpactFraisCourtier,
  calculerMediane,
  evaluerAlerteFraisStrategie,
} from '@/lib/brokerFees';

/**
 * Options du Mode Fractal Multi-Timeframe (Setup LTF ou Order Blocks à l'intérieur de la plage d'un Setup Maître HTF)
 */
export interface OptionsModeFractalHTFVersLTF {
  actif: boolean;
  timeframeHTF?: string;           // Ex: '4h' (Setup Maître qui valide le chevauchement UOP et fixe le Grand TP)
  timeframeLTF?: string;           // Rétrocompatibilité : sert de valeur par défaut si timeframeOB ou timeframeConfirmation est omis
  timeframeOB?: string;            // Ex: '15m', '30m', '1h' (Timeframe sur laquelle on détecte les Order Blocks SMC)
  timeframeConfirmation?: string;  // Ex: '15m', '30m', '5m' (Timeframe de confirmation Doji+Range en mode CONFIRMATION_DOJI_LTF)
  modeEntreeFractal?: ModeEntreeFractal; // Direct OB Cascade / Dernier OB / Rang Min / Confirmation Doji LTF
  plageRechercheHTF?: PlageRechercheHTF; // 'SL_VERS_CLOTURE_B2' | 'PLAGE_RANGE_DOJI' | 'SL_VERS_TP_HTF'
  niveauEntreeOB?: NiveauEntreeOB;       // 'BORD_EXTERNE' (défaut) ou 'MILIEU_50'
  porteeDetectionOB?: PorteeDetectionOB; // 'AVANT_CONFIRMATION_HTF' ou 'AVANT_ET_APRES_CONFIRMATION_HTF'
  rangMinOB?: number;                    // Rang minimal pour DIRECT_OB_RANG_MIN (ex: 2 pour ignorer l'OB #1)
  maxTentativesParSetupHTF?: number;     // Nombre max d'entrées autorisées sur un même setup HTF (défaut: 4 en Direct OB, 2 en Conf Doji)
  filtreZoneOB?: 'TOUTE_LA_PLAGE' | 'TOUT_OB_PROTEGE' | 'DERNIER_OB_UNIQUEMENT';
  bougiesHTF?: Bougie[];                 // Optionnel : bougies HTF déjà agrégées
  bougiesLTF?: Bougie[];                 // Optionnel : bougies LTF déjà agrégées (confirmation / défaut)
  bougiesOB?: Bougie[];                  // Optionnel : bougies dédiées à la détection des Order Blocks
  setupsHTFPrecalcules?: SetupOrchestreSMC[]; // Interne/Tournoi : évite de recalculer les setups HTF pour chaque variante
}

/**
 * ──────────────────────────────────────────────────────────────────────────────
 * 🤖 MOTEUR DE SIMULATION BATCH POUR LE CHEF D'ORCHESTRE SMC
 * ──────────────────────────────────────────────────────────────────────────────
 * Exécute l'algorithme du Chef d'Orchestre SMC sur tout l'historique de bougies,
 * extrait chaque position prise automatiquement, calcule les gains/pertes monétaires
 * et génère le rapport statistique complet (Win Rate, Profit Factor, Courbe d'équité).
 * 
 * Exemple :
 * const rapport = executerSimulationOrchestrateurSMC(bougies, {
 *   palierTPVise: 'TP1',
 *   capitalInitial: 10000,
 *   risquePourcent: 1.0,
 * });
 * console.log(`Win Rate : ${rapport.winratePourcentage}%`);
 */
export function executerSimulationOrchestrateurSMC(
  bougies: Bougie[],
  options: {
    parametresSMC?: ParametresOrchestrateurSMC;
    capitalInitial?: number;
    risquePourcent?: number;
    paire?: string;
    timeframe?: string;
    donneesM1?: Bougie[];
    modeFractal?: OptionsModeFractalHTFVersLTF;
    spreadPips?: number;
    commissionPips?: number;
  } = {}
): RapportPerformance {
  if (options.modeFractal?.actif) {
    return executerSimulationFractaleHTFVersLTF(bougies, options);
  }
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const parametresSMC = options.parametresSMC ?? {};
  const spreadPips = Math.max(0, Number(options.spreadPips) || 0);
  const commissionPips = Math.max(0, Number(options.commissionPips) || 0);
  const fraisTotalPipsConfig = Number((spreadPips + commissionPips).toFixed(2));

  if (!bougies || bougies.length < 20) {
    return {
      botId: 'bot-orchestrateur-smc',
      botNom: "Chef d'Orchestre SMC (Doji + Shved + UOP)",
      periode: {
        debut: new Date().toISOString(),
        fin: new Date().toISOString(),
        totalBougies: 0,
      },
      capitalInitial,
      capitalFinal: capitalInitial,
      pnlNetMontant: 0,
      pnlNetPourcentage: 0,
      totalTrades: 0,
      tradesGagnants: 0,
      tradesPerdants: 0,
      tradesBreakeven: 0,
      winratePourcentage: 0,
      profitFactor: 0,
      maxDrawdownPourcentage: 0,
      ratioRRMoyen: 0,
      courbeEquity: [{ date: new Date().toISOString(), capital: capitalInitial }],
      trades: [],
    };
  }

  // 1️⃣ Exécution de l'algorithme Chef d'Orchestre SMC
  // On désactive le calque HTF et on passe donneesM1: undefined pour éviter que Shved ne reparcoure 370 000 M1 en O(N²)
  const resultatSMC = calculerOrchestrateurSMC(bougies, {
    ...parametresSMC,
    masquerSetupsTermines: false, // On conserve tous les setups pour le journal
    activerCalqueFractalHTF: false,
    donneesM1: undefined,
    timeframeSource: 'ACTUEL',
    chartTimeframe: options.timeframe || '15m',
  });

  // 2️⃣ Filtrage des setups réels confirmés (ou en cours avec SL/TP calculés)
  const setupsConfirmes = (resultatSMC.setups || []).filter(
    (s) => s.prixTP !== undefined && s.prixSL !== undefined && s.statut !== 'ANNULE'
  );

  const trades: TradeBotSimule[] = [];
  let capitalActuel = capitalInitial;
  let capitalPicMax = capitalInitial;
  let maxDrawdownMontant = 0;

  let totalGainsMontant = 0;
  let totalPertesMontant = 0;
  let sommeRRGagnants = 0;
  let totalTradesGagnants = 0;
  let totalTradesPerdants = 0;
  let totalTradesBreakeven = 0;
  let totalFraisMontant = 0;
  let sommeCoutFraisEnR = 0;
  let sommeRBrut = 0;
  const listeStopLossPips: number[] = [];

  const courbeEquity: Array<{ date: string; capital: number }> = [
    {
      date: String(bougies[0]?.time || new Date().toISOString()),
      capital: capitalInitial,
    },
  ];

  // 3️⃣ Parcours et simulation monétaire réaliste de chaque trade (sans biais du futur ni empilement de positions)
  let dernierIndexSortie = -1;

  for (let i = 0; i < setupsConfirmes.length; i++) {
    const s = setupsConfirmes[i];
    if (s.statut !== 'CONFIRME' || s.prixTP === undefined) continue;

    const estAchat = s.type === 'ACHAT';
    const direction = estAchat ? 'long' : 'short';
    const idxConf = s.indexConfirmation ?? Math.min(bougies.length - 1, s.indexDoji + 3);

    // 🛑 1. Pas d'empilement de positions simultanées (identique à MT5 : 1 position ouverte à la fois)
    if (idxConf <= dernierIndexSortie) {
      continue;
    }

    // 🛑 2. Vérifier que le TP n'a pas déjà été touché PENDANT les 3 bougies de confirmation avant l'entrée réelle
    let tpDejaConsommePendantConfirmation = false;
    for (let k = s.indexDoji + 1; k <= idxConf && k < bougies.length; k++) {
      if (estAchat && bougies[k].high >= s.prixTP) {
        tpDejaConsommePendantConfirmation = true;
        break;
      }
      if (!estAchat && bougies[k].low <= s.prixTP) {
        tpDejaConsommePendantConfirmation = true;
        break;
      }
    }
    if (tpDejaConsommePendantConfirmation) {
      continue;
    }

    // 🎯 3. Prix d'entrée réel à la clôture de la 3ème bougie de confirmation (identique à l'exécution MT5)
    const bougieEntreeReelle = bougies[idxConf];
    const prixEntreeReel = bougieEntreeReelle ? bougieEntreeReelle.close : s.prixEntree;
    const dateEntreeReelle = bougieEntreeReelle ? bougieEntreeReelle.time : s.tempsDoji;

    // Vérifier que le prix d'entrée réel à la 3ème bougie est toujours valide entre SL et TP
    if (estAchat && (prixEntreeReel <= s.prixSL || prixEntreeReel >= s.prixTP)) continue;
    if (!estAchat && (prixEntreeReel >= s.prixSL || prixEntreeReel <= s.prixTP)) continue;

    // Montant risqué sur ce trade ($) et vrai ratio R:R depuis l'entrée réelle
    const risqueMontant = (capitalActuel * risquePourcent) / 100;
    const distanceSL = Math.max(0.0001, Math.abs(prixEntreeReel - s.prixSL));
    const distanceTP = Math.max(0.0001, Math.abs(s.prixTP - prixEntreeReel));
    const ratioRRBrut = Number((distanceTP / distanceSL).toFixed(2));
    const impactFrais = calculerImpactFraisCourtier({
      prixEntree: prixEntreeReel,
      stopLoss: s.prixSL,
      takeProfit: s.prixTP,
      direction,
      paire: options.paire,
      spreadPips,
      commissionPips,
    });
    const fraisMontant = Number((risqueMontant * impactFrais.coutFraisEnR).toFixed(2));
    const ratioRR = Number(Math.max(0, ratioRRBrut - impactFrais.coutFraisEnR).toFixed(2));

    // 4. Suivi bougie par bougie après la 3ème bougie de confirmation (priorité conservatrice au SL si même bougie)
    let resultat: 'win' | 'loss' | 'breakeven' = 'breakeven';
    let prixSortie = prixEntreeReel;
    let indexSortie = idxConf;
    let dateSortie = dateEntreeReelle;
    let pnlMontant = 0;
    let rBrutTrade = 0;

    for (let m = idxConf + 1; m < bougies.length; m++) {
      const bm = bougies[m];
      const slTouche = estAchat ? bm.low <= s.prixSL : bm.high >= s.prixSL;
      const tpTouche = estAchat ? bm.high >= s.prixTP : bm.low <= s.prixTP;

      if (slTouche) {
        resultat = 'loss';
        prixSortie = s.prixSL;
        indexSortie = m;
        dateSortie = bm.time;
        rBrutTrade = -1;
        pnlMontant = Number((-risqueMontant - fraisMontant).toFixed(2));
        totalTradesPerdants++;
        totalPertesMontant += Math.abs(pnlMontant);
        break;
      }
      if (tpTouche) {
        resultat = 'win';
        prixSortie = s.prixTP;
        indexSortie = m;
        dateSortie = bm.time;
        rBrutTrade = ratioRRBrut;
        pnlMontant = Number((risqueMontant * ratioRRBrut - fraisMontant).toFixed(2));
        totalTradesGagnants++;
        if (pnlMontant >= 0) totalGainsMontant += pnlMontant;
        else totalPertesMontant += Math.abs(pnlMontant);
        sommeRRGagnants += ratioRR;
        break;
      }
    }

    if (resultat === 'breakeven') {
      totalTradesBreakeven++;
      if (fraisMontant > 0) {
        pnlMontant = -fraisMontant;
        totalPertesMontant += fraisMontant;
      }
    } else {
      dernierIndexSortie = indexSortie;
    }

    totalFraisMontant += fraisMontant;
    sommeCoutFraisEnR += impactFrais.coutFraisEnR;
    sommeRBrut += rBrutTrade;
    listeStopLossPips.push(impactFrais.tailleStopLossPips);

    capitalActuel = Number((capitalActuel + pnlMontant).toFixed(2));

    // Calcul du drawdown
    if (capitalActuel > capitalPicMax) {
      capitalPicMax = capitalActuel;
    } else {
      const drawdownActuel = capitalPicMax - capitalActuel;
      if (drawdownActuel > maxDrawdownMontant) {
        maxDrawdownMontant = drawdownActuel;
      }
    }

    const tradeSimule: TradeBotSimule = {
      id: `bot-trade-${s.id}`,
      direction,
      indexEntree: idxConf,
      dateEntree: String(dateEntreeReelle),
      prixEntree: prixEntreeReel,
      indexSortie,
      dateSortie: String(dateSortie),
      prixSortie,
      stopLoss: s.prixSL,
      takeProfit: s.prixTP,
      resultat,
      pnlMontant,
      pnlPourcentage: Number(((pnlMontant / capitalInitial) * 100).toFixed(2)),
      ratioRR,
      dureeBougies: Math.max(1, indexSortie - idxConf),
      fraisMontant,
      coutFraisEnR: impactFrais.coutFraisEnR,
      tailleStopLossPips: impactFrais.tailleStopLossPips,
      commentaire: `Palier: ${s.palierTPVise || 'AUTO'} (TP${s.ordreTP || 1}) · Score Shved: ${s.scoreShved}/100`,
    };

    trades.push(tradeSimule);

    courbeEquity.push({
      date: String(dateSortie),
      capital: capitalActuel,
    });
  }

  const totalTrades = trades.length;
  const tradesTermines = totalTradesGagnants + totalTradesPerdants;
  const winratePourcentage = tradesTermines > 0
    ? Number(((totalTradesGagnants / tradesTermines) * 100).toFixed(1))
    : 0;

  const profitFactor = totalPertesMontant > 0
    ? Number((totalGainsMontant / totalPertesMontant).toFixed(2))
    : (totalGainsMontant > 0 ? 99.99 : 0);

  const maxDrawdownPourcentage = capitalInitial > 0
    ? Number(((maxDrawdownMontant / capitalInitial) * 100).toFixed(2))
    : 0;

  const ratioRRMoyen = totalTradesGagnants > 0
    ? Number((sommeRRGagnants / totalTradesGagnants).toFixed(2))
    : 0;

  const pnlNetMontant = Number((capitalActuel - capitalInitial).toFixed(2));
  const pnlNetPourcentage = Number(((pnlNetMontant / capitalInitial) * 100).toFixed(2));

  const coutMoyenFraisEnR =
    totalTrades > 0 ? Number((sommeCoutFraisEnR / totalTrades).toFixed(3)) : 0;
  const esperanceBruteR =
    tradesTermines > 0 ? Number((sommeRBrut / tradesTermines).toFixed(3)) : 0;
  const stopLossMedianPips = calculerMediane(listeStopLossPips);
  const diagnosticFrais = evaluerAlerteFraisStrategie({
    esperanceBruteR,
    coutMoyenFraisEnR,
    stopLossMedianPips,
    fraisTotalPips: fraisTotalPipsConfig,
    totalTrades,
  });

  return {
    botId: 'bot-orchestrateur-smc',
    botNom: "Chef d'Orchestre SMC (Doji + Shved + UOP)",
    periode: {
      debut: String(bougies[0]?.time || ''),
      fin: String(bougies[bougies.length - 1]?.time || ''),
      totalBougies: bougies.length,
    },
    capitalInitial,
    capitalFinal: capitalActuel,
    pnlNetMontant,
    pnlNetPourcentage,
    totalTrades,
    tradesGagnants: totalTradesGagnants,
    tradesPerdants: totalTradesPerdants,
    tradesBreakeven: totalTradesBreakeven,
    winratePourcentage,
    profitFactor,
    maxDrawdownPourcentage,
    ratioRRMoyen,
    fraisTotalPips: fraisTotalPipsConfig,
    totalFraisMontant: Number(totalFraisMontant.toFixed(2)),
    coutMoyenFraisEnR: diagnosticFrais.coutMoyenFraisEnR,
    stopLossMedianPips: diagnosticFrais.stopLossMedianPips,
    esperanceBruteR: diagnosticFrais.esperanceBruteR,
    esperanceNetteR: diagnosticFrais.esperanceNetteR,
    niveauAlerteFrais: diagnosticFrais.niveau,
    messageAlerteFrais: diagnosticFrais.message,
    courbeEquity,
    trades,
  };
}

/**
 * Recherche par dichotomie O(log N) du premier index dont le timestamp >= tempsCibleMs.
 */
function trouverIndexTempsSuperieurOuEgal(bougies: Bougie[], tempsCibleMs: number): number {
  let gauche = 0;
  let droite = bougies.length - 1;
  let resultat = bougies.length;
  while (gauche <= droite) {
    const milieu = (gauche + droite) >>> 1;
    const tMs = convertirTempsEnMs(bougies[milieu].time);
    if (tMs >= tempsCibleMs) {
      resultat = milieu;
      droite = milieu - 1;
    } else {
      gauche = milieu + 1;
    }
  }
  return resultat;
}

/**
 * Recherche par dichotomie O(log N) du dernier index dont le timestamp <= tempsCibleMs.
 */
function trouverIndexTempsInferieurOuEgal(bougies: Bougie[], tempsCibleMs: number): number {
  let gauche = 0;
  let droite = bougies.length - 1;
  let resultat = -1;
  while (gauche <= droite) {
    const milieu = (gauche + droite) >>> 1;
    const tMs = convertirTempsEnMs(bougies[milieu].time);
    if (tMs <= tempsCibleMs) {
      resultat = milieu;
      gauche = milieu + 1;
    } else {
      droite = milieu - 1;
    }
  }
  return resultat;
}

interface OrderBlockContextualise extends OrderBlockClassiqueSMC {
  tempsActivationMs: number;
  indexConfirmationOBReel: number;
  profondeurPlagePct: number;
}

/**
 * Détecte les Order Blocks Classiques SMC sur les bougies de `timeframeOB` à l'intérieur
 * de la plage de prix choisie pour un Setup Maître HTF, sans biais du futur.
 *
 * Exemple :
 * const obs = detecterOrderBlocksLTFDeSetupHTF({ ... });
 */
function detecterOrderBlocksLTFDeSetupHTF(params: {
  setupHTF: SetupOrchestreSMC;
  bougiesOB: Bougie[];
  plageRechercheHTF: PlageRechercheHTF;
  porteeDetectionOB: PorteeDetectionOB;
  tempsDebutHTFMs: number;
  tempsFinVieHTFMs: number;
}): {
  obs: OrderBlockContextualise[];
  minPlage: number;
  maxPlage: number;
  borneOpposee: number;
} {
  const {
    setupHTF,
    bougiesOB,
    plageRechercheHTF,
    porteeDetectionOB,
    tempsDebutHTFMs,
    tempsFinVieHTFMs,
  } = params;

  const plage = calculerPlageRechercheHTF(setupHTF, plageRechercheHTF);
  const { minPlage, maxPlage, borneOpposee } = plage;
  if (!bougiesOB || bougiesOB.length < 3) {
    return { obs: [], minPlage, maxPlage, borneOpposee };
  }

  // Point de départ du scan sur les bougies OB : début de la plage du Doji HTF (ou un peu avant tempsDoji)
  const tempsDebutPlageHTFMs = setupHTF.tempsDebutPlage
    ? convertirTempsEnMs(setupHTF.tempsDebutPlage)
    : convertirTempsEnMs(setupHTF.tempsDoji) - 2 * 14400 * 1000;

  const idxDebutScan = Math.max(
    0,
    Math.min(
      bougiesOB.length - 3,
      trouverIndexTempsSuperieurOuEgal(bougiesOB, tempsDebutPlageHTFMs)
    )
  );

  // Dernière bougie OB strictement connue à la confirmation du setup HTF
  const idxFinConfHTF = Math.max(
    idxDebutScan,
    Math.min(bougiesOB.length - 2, trouverIndexTempsInferieurOuEgal(bougiesOB, tempsDebutHTFMs))
  );

  // Dernière bougie OB avant la fin de vie du setup HTF
  const idxFinVieHTF =
    tempsFinVieHTFMs === Infinity
      ? bougiesOB.length - 2
      : Math.max(
          idxFinConfHTF,
          Math.min(
            bougiesOB.length - 2,
            trouverIndexTempsInferieurOuEgal(bougiesOB, tempsFinVieHTFMs) - 1
          )
        );

  const indexFinScan =
    porteeDetectionOB === 'AVANT_ET_APRES_CONFIRMATION_HTF' ? idxFinVieHTF : idxFinConfHTF;

  // En mode AVANT_ET_APRES, on ne filtre par cassure qu'au moment de la confirmation HTF (zéro look-ahead)
  const obsBruts = detecterOrderBlocksClassiquesDansPlage({
    bougies: bougiesOB,
    indexDebutScan: idxDebutScan,
    indexFinScan,
    typeSetup: setupHTF.type,
    prixSL: plage.prixSL_HTF,
    prixBorneOpposed: plage.borneOpposee,
    maxOrderBlocks: 12,
    autoriserFallbackBougieB1: false,
    verifierCassureJusquaIndex: idxFinConfHTF,
  });

  // Filtrer les micro-OB d'amplitude nulle et calculer activation + profondeur dans la plage
  const largeurPlage = Math.max(0.0001, maxPlage - minPlage);
  const obsFiltres = obsBruts.filter((ob) => ob.prixHaut - ob.prixBas > 1e-6);
  const totalOB = obsFiltres.length;

  const obsContextualises: OrderBlockContextualise[] = obsFiltres.map((ob, idx) => {
    const idxConfOB = Math.min(
      bougiesOB.length - 1,
      ob.indexConfirmationOB ?? ob.indexBougieOB + 1
    );
    const tConfOBMs = convertirTempsEnMs(bougiesOB[idxConfOB].time);

    // Si l'OB a été validé avant la confirmation HTF, il est utilisable dès la confirmation HTF.
    // S'il est né après la confirmation HTF, il n'est connu qu'APRÈS sa propre bougie d'impulsion !
    const tempsActivationMs =
      tConfOBMs <= tempsDebutHTFMs ? tempsDebutHTFMs : tConfOBMs + 1;

    const distanceDepuisBorne = Math.abs(borneOpposee - ob.prixMedian);
    const profondeurPlagePct = Number(
      Math.max(0, Math.min(100, (distanceDepuisBorne / largeurPlage) * 100)).toFixed(1)
    );

    return {
      ...ob,
      ordreHierarchie: idx + 1,
      rangDepuisSL: totalOB - idx,
      estDernierOB: idx === totalOB - 1,
      tempsActivationMs,
      indexConfirmationOBReel: idxConfOB,
      profondeurPlagePct,
    };
  });

  return {
    obs: obsContextualises,
    minPlage,
    maxPlage,
    borneOpposee,
  };
}

/**
 * Agrège une liste de trades sur une catégorie (Rang d'OB, Profondeur, FVG...) en statistiques claires.
 */
function construireLigneStatOB(
  cle: string,
  label: string,
  tradesCategorie: TradeBotSimule[]
): StatLigneCategorieOB {
  let gagnants = 0;
  let perdants = 0;
  let sommeRRGagnants = 0;
  let pnlNetR = 0;
  let pnlNetMontant = 0;

  for (const t of tradesCategorie) {
    pnlNetMontant += t.pnlMontant;
    if (t.resultat === 'win') {
      gagnants++;
      sommeRRGagnants += t.ratioRR;
      pnlNetR += t.ratioRR;
    } else if (t.resultat === 'loss') {
      perdants++;
      pnlNetR -= 1;
    }
  }

  const termines = gagnants + perdants;
  const winratePct = termines > 0 ? Number(((gagnants / termines) * 100).toFixed(1)) : 0;
  const rrMoyen = gagnants > 0 ? Number((sommeRRGagnants / gagnants).toFixed(2)) : 0;
  const esperanceR = termines > 0 ? Number((pnlNetR / termines).toFixed(2)) : 0;

  return {
    cle,
    label,
    trades: tradesCategorie.length,
    gagnants,
    perdants,
    winratePct,
    rrMoyen,
    esperanceR,
    pnlNetR: Number(pnlNetR.toFixed(2)),
    pnlNetMontant: Number(pnlNetMontant.toFixed(2)),
  };
}

/**
 * Calcule le tableau complet d'Analytics Order Blocks pour aider le trader à identifier
 * quels rangs d'OB (#1, #2, #3, #4+ ou Dernier OB) et quelles profondeurs sont les plus rentables.
 *
 * Exemple :
 * const stats = calculerAnalyticsOrderBlocks(trades, setupsHTFValides.length);
 */
export function calculerAnalyticsOrderBlocks(
  trades: TradeBotSimule[],
  totalSetupsHTF: number
): StatistiquesOrderBlocksFractal {
  const parRangDepuisPrix: StatLigneCategorieOB[] = [
    construireLigneStatOB(
      'OB_1',
      'OB #1 (1er touché)',
      trades.filter((t) => t.metaFractal?.rangOBDepuisPrix === 1)
    ),
    construireLigneStatOB(
      'OB_2',
      'OB #2 (2ème)',
      trades.filter((t) => t.metaFractal?.rangOBDepuisPrix === 2)
    ),
    construireLigneStatOB(
      'OB_3',
      'OB #3 (3ème)',
      trades.filter((t) => t.metaFractal?.rangOBDepuisPrix === 3)
    ),
    construireLigneStatOB(
      'OB_4_PLUS',
      'OB #4 et plus',
      trades.filter((t) => (t.metaFractal?.rangOBDepuisPrix ?? 0) >= 4)
    ),
  ];

  const horsOB = trades.filter((t) => !t.metaFractal?.rangOBDepuisPrix);
  if (horsOB.length > 0) {
    parRangDepuisPrix.push(construireLigneStatOB('HORS_OB', 'Plage HTF (Hors OB)', horsOB));
  }

  const parRangDepuisSL: StatLigneCategorieOB[] = [
    construireLigneStatOB(
      'DERNIER_OB',
      '🛡️ Dernier OB (Rempart SL HTF)',
      trades.filter((t) => t.metaFractal?.estDernierOB === true)
    ),
    construireLigneStatOB(
      'AVANT_DERNIER_OB',
      '🧱 Avant-dernier OB',
      trades.filter(
        (t) => t.metaFractal?.estDernierOB === false && t.metaFractal?.rangOBDepuisSL === 2
      )
    ),
    construireLigneStatOB(
      'AUTRES_OB',
      '📦 Autres OB supérieurs',
      trades.filter(
        (t) =>
          t.metaFractal?.rangOBDepuisPrix !== undefined &&
          t.metaFractal?.estDernierOB === false &&
          (t.metaFractal?.rangOBDepuisSL ?? 0) > 2
      )
    ),
  ];

  const parProfondeurPlage: StatLigneCategorieOB[] = [
    construireLigneStatOB(
      'P_0_25',
      '0 – 25% (Haut / Proche Clôture B2)',
      trades.filter(
        (t) =>
          t.metaFractal?.profondeurPlagePct !== undefined &&
          t.metaFractal.profondeurPlagePct < 25
      )
    ),
    construireLigneStatOB(
      'P_25_50',
      '25 – 50%',
      trades.filter(
        (t) =>
          t.metaFractal?.profondeurPlagePct !== undefined &&
          t.metaFractal.profondeurPlagePct >= 25 &&
          t.metaFractal.profondeurPlagePct < 50
      )
    ),
    construireLigneStatOB(
      'P_50_75',
      '50 – 75% (Discount profond)',
      trades.filter(
        (t) =>
          t.metaFractal?.profondeurPlagePct !== undefined &&
          t.metaFractal.profondeurPlagePct >= 50 &&
          t.metaFractal.profondeurPlagePct < 75
      )
    ),
    construireLigneStatOB(
      'P_75_100',
      '75 – 100% (Zone Rempart SL HTF)',
      trades.filter(
        (t) =>
          t.metaFractal?.profondeurPlagePct !== undefined &&
          t.metaFractal.profondeurPlagePct >= 75
      )
    ),
  ];

  const parPresenceFVG: StatLigneCategorieOB[] = [
    construireLigneStatOB(
      'AVEC_FVG',
      '⚡ OB avec FVG',
      trades.filter((t) => t.metaFractal?.obAvecFVG === true)
    ),
    construireLigneStatOB(
      'SANS_FVG',
      '📦 OB sans FVG',
      trades.filter((t) => t.metaFractal?.obAvecFVG === false)
    ),
  ];

  // Anatomie de la cascade par Setup HTF
  const setupsParId = new Map<string, TradeBotSimule[]>();
  for (const t of trades) {
    const idHTF = t.metaFractal?.setupHTFId || 'inconnu';
    const liste = setupsParId.get(idHTF) || [];
    liste.push(t);
    setupsParId.set(idHTF, liste);
  }

  let setupsHTFGagnants = 0;
  let gagnantsDesLe1er = 0;
  let gagnantsApresEchec = 0;
  let sommeTentativesGagnants = 0;
  let sommePertesAvantGainEnR = 0;

  for (const [, tradesDuSetup] of setupsParId) {
    const aGagne = tradesDuSetup.some((t) => t.resultat === 'win');
    if (aGagne) {
      setupsHTFGagnants++;
      const idxGain = tradesDuSetup.findIndex((t) => t.resultat === 'win');
      sommeTentativesGagnants += idxGain + 1;
      if (idxGain === 0) {
        gagnantsDesLe1er++;
      } else {
        gagnantsApresEchec++;
        sommePertesAvantGainEnR += idxGain;
      }
    }
  }

  const setupsHTFAvecTrade = setupsParId.size;
  const tentativesMoyennesAvantGain =
    setupsHTFGagnants > 0
      ? Number((sommeTentativesGagnants / setupsHTFGagnants).toFixed(2))
      : 0;
  const tauxReussiteDesLe1erOB =
    setupsHTFGagnants > 0
      ? Number(((gagnantsDesLe1er / setupsHTFGagnants) * 100).toFixed(1))
      : 0;
  const tauxReussiteApresEchecs =
    setupsHTFGagnants > 0
      ? Number(((gagnantsApresEchec / setupsHTFGagnants) * 100).toFixed(1))
      : 0;
  const coutMoyenEchecsEnR =
    setupsHTFGagnants > 0
      ? Number((sommePertesAvantGainEnR / setupsHTFGagnants).toFixed(2))
      : 0;

  // Phrase de conclusion automatique en français
  const lignesAvecTrades = parRangDepuisPrix.filter((l) => l.trades > 0 && l.cle !== 'HORS_OB');
  let conclusionAutomatique =
    'Lancez une simulation avec des Order Blocks LTF pour obtenir une conclusion statistique automatique.';

  if (lignesAvecTrades.length > 0) {
    const meilleurRang = [...lignesAvecTrades].sort((a, b) => b.pnlNetR - a.pnlNetR)[0];
    const statDernier = parRangDepuisSL.find((s) => s.cle === 'DERNIER_OB');
    const statOB1 = lignesAvecTrades.find((s) => s.cle === 'OB_1');

    if (meilleurRang) {
      conclusionAutomatique = `📊 Meilleur rendement net sur ${meilleurRang.label} : ${meilleurRang.pnlNetR >= 0 ? '+' : ''}${meilleurRang.pnlNetR}R (${meilleurRang.winratePct}% WR sur ${meilleurRang.trades} trades, espérance ${meilleurRang.esperanceR >= 0 ? '+' : ''}${meilleurRang.esperanceR}R/trade).`;
      if (statDernier && statDernier.trades > 0 && statOB1 && statOB1.trades > 0) {
        if (statDernier.esperanceR > statOB1.esperanceR) {
          conclusionAutomatique += ` Le Dernier OB surpasse l'OB #1 (${statDernier.esperanceR}R vs ${statOB1.esperanceR}R) : filtrer ou ignorer le 1er OB peut améliorer la rentabilité.`;
        } else {
          conclusionAutomatique += ` L'OB #1 reste compétitif (${statOB1.esperanceR}R vs ${statDernier.esperanceR}R sur le Dernier OB) : le mode Cascade ou Entrée dès #1 garde de l'intérêt.`;
        }
      }
    }
  }

  return {
    totalSetupsHTF,
    setupsHTFAvecTrade,
    setupsHTFGagnants,
    parRangDepuisPrix,
    parRangDepuisSL,
    parProfondeurPlage,
    parPresenceFVG,
    cascade: {
      tentativesMoyennesAvantGain,
      tauxReussiteDesLe1erOB,
      tauxReussiteApresEchecs,
      coutMoyenEchecsEnR,
    },
    conclusionAutomatique,
  };
}

/**
 * 🔬 SIMULATION FRACTALE MULTI-TIMEFRAME (SETUP LTF OU ORDER BLOCKS À L'INTÉRIEUR DU SETUP HTF)
 *
 * Prend en charge 4 modes d'entrée modulables :
 * - 'CONFIRMATION_DOJI_LTF' : 2ème Setup (Doji + Range 3 bougies sans UOP) sur `timeframeConfirmation`
 * - 'DIRECT_OB_CASCADE'     : Entrée directe (sans Doji LTF) en cascade sur les OB #1, #2, #3... de `timeframeOB`
 * - 'DIRECT_DERNIER_OB'     : Entrée directe uniquement sur le Dernier OB (le plus proche du SL HTF)
 * - 'DIRECT_OB_RANG_MIN'    : Entrée directe à partir de l'OB de rang >= `rangMinOB` (ex: ignorer OB #1)
 */
export function executerSimulationFractaleHTFVersLTF(
  bougiesDefaut: Bougie[],
  options: {
    parametresSMC?: ParametresOrchestrateurSMC;
    capitalInitial?: number;
    risquePourcent?: number;
    paire?: string;
    timeframe?: string;
    donneesM1?: Bougie[];
    modeFractal?: OptionsModeFractalHTFVersLTF;
    spreadPips?: number;
    commissionPips?: number;
  } = {},
  outSetupsHTFValides?: SetupOrchestreSMC[]
): RapportPerformance {
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const parametresSMC = options.parametresSMC ?? {};
  const spreadPips = Math.max(0, Number(options.spreadPips) || 0);
  const commissionPips = Math.max(0, Number(options.commissionPips) || 0);
  const fraisTotalPipsConfig = Number((spreadPips + commissionPips).toFixed(2));

  const mf = options.modeFractal;
  const tfHTF = mf?.timeframeHTF || '4h';
  const tfConfirmation = mf?.timeframeConfirmation || mf?.timeframeLTF || '15m';
  const tfOB = mf?.timeframeOB || mf?.timeframeLTF || '15m';
  const modeEntree: ModeEntreeFractal = mf?.modeEntreeFractal || 'CONFIRMATION_DOJI_LTF';
  const plageRechercheHTF: PlageRechercheHTF = mf?.plageRechercheHTF || 'PLAGE_RANGE_DOJI';
  const niveauEntreeOB: NiveauEntreeOB = mf?.niveauEntreeOB || 'BORD_EXTERNE';
  const porteeDetectionOB: PorteeDetectionOB = mf?.porteeDetectionOB || 'AVANT_CONFIRMATION_HTF';
  const filtreZoneOB = mf?.filtreZoneOB || 'TOUTE_LA_PLAGE';
  const rangMinOB = Math.max(1, mf?.rangMinOB ?? 2);
  const maxTentatives = Math.max(
    1,
    mf?.maxTentativesParSetupHTF ?? (modeEntree === 'CONFIRMATION_DOJI_LTF' ? 2 : 4)
  );

  const sourceM1 =
    options.donneesM1 && options.donneesM1.length > 30 ? options.donneesM1 : bougiesDefaut;

  const bougiesHTF =
    mf?.bougiesHTF && mf.bougiesHTF.length > 15
      ? mf.bougiesHTF
      : options.timeframe === tfHTF
        ? bougiesDefaut
        : agregerBougies(sourceM1, tfHTF);

  const bougiesConfirmation =
    mf?.bougiesLTF && mf.bougiesLTF.length >= 3
      ? mf.bougiesLTF
      : options.timeframe === tfConfirmation
        ? bougiesDefaut
        : agregerBougies(sourceM1, tfConfirmation);

  const bougiesOB =
    mf?.bougiesOB && mf.bougiesOB.length >= 3
      ? mf.bougiesOB
      : tfOB === tfConfirmation
        ? bougiesConfirmation
        : mf?.bougiesLTF && mf.bougiesLTF.length >= 3 && !mf.timeframeOB
          ? mf.bougiesLTF
          : agregerBougies(sourceM1, tfOB);

  const estModeDirectOB = modeEntree !== 'CONFIRMATION_DOJI_LTF';
  const tfExecutionAffichage = estModeDirectOB ? tfOB : tfConfirmation;
  const bougiesExecution = estModeDirectOB ? bougiesOB : bougiesConfirmation;

  if (!bougiesHTF || bougiesHTF.length < 15 || !bougiesExecution || bougiesExecution.length < 3) {
    return {
      botId: 'bot-orchestrateur-smc-fractal',
      botNom: `Chef d'Orchestre SMC Fractal (${tfHTF.toUpperCase()} ➔ ${tfExecutionAffichage.toUpperCase()})`,
      periode: {
        debut: new Date().toISOString(),
        fin: new Date().toISOString(),
        totalBougies: 0,
      },
      capitalInitial,
      capitalFinal: capitalInitial,
      pnlNetMontant: 0,
      pnlNetPourcentage: 0,
      totalTrades: 0,
      tradesGagnants: 0,
      tradesPerdants: 0,
      tradesBreakeven: 0,
      winratePourcentage: 0,
      profitFactor: 0,
      maxDrawdownPourcentage: 0,
      ratioRRMoyen: 0,
      courbeEquity: [{ date: new Date().toISOString(), capital: capitalInitial }],
      trades: [],
      analyticsOrderBlocks: calculerAnalyticsOrderBlocks([], 0),
    };
  }

  // 1️⃣ Détection des Setups Maîtres en HTF (ou réutilisation depuis le Tournoi)
  let setupsHTFValides: SetupOrchestreSMC[];
  if (mf?.setupsHTFPrecalcules) {
    setupsHTFValides = mf.setupsHTFPrecalcules;
  } else {
    const resultatHTF = calculerOrchestrateurSMC(bougiesHTF, {
      ...parametresSMC,
      masquerSetupsTermines: false,
      activerCalqueFractalHTF: false,
      donneesM1: undefined,
      timeframeSource: 'ACTUEL',
      chartTimeframe: tfHTF,
    });
    setupsHTFValides = (resultatHTF.setups || []).filter(
      (s) => s.statut === 'CONFIRME' && s.prixTP !== undefined && s.prixSL !== undefined
    );
  }

  if (outSetupsHTFValides) {
    outSetupsHTFValides.push(...setupsHTFValides);
  }

  // 2️⃣ Pré-détection des Dojis de confirmation en LTF uniquement si on est en mode CONFIRMATION_DOJI_LTF
  interface SecondSetupLTFValide {
    type: 'ACHAT' | 'VENTE';
    indexDojiLTF: number;
    indexConfirmationLTF: number;
    tempsDojiMs: number;
    tempsConfirmationMs: number;
    tempsConfirmationRaw: number | string;
    prixEntreeLTF: number;
    prixSLLTF: number;
    distanceSLLTF: number;
  }

  const secondsSetupsLTF: SecondSetupLTFValide[] = [];
  if (!estModeDirectOB) {
    const nbBougiesConfLTF = Math.max(1, Number(parametresSMC.nbBougiesConfirmation ?? 3));
    const bornerRangeLTF = parametresSMC.bornerRangeConfirmationParAmplitudeDoji !== false;
    const multBorneLTF = Math.max(
      0.1,
      Number(parametresSMC.multiplicateurAmplitudeBorneRange ?? 1.0)
    );
    const dojisLTF = detecterDojisAvecPlage(bougiesConfirmation, parametresSMC);

    for (const dLTF of dojisLTF) {
      const estAchatLTF = dLTF.type === 'ACHAT';
      const idxDoji = dLTF.indexBougie;
      const idxConf = idxDoji + nbBougiesConfLTF;
      if (idxConf >= bougiesConfirmation.length) continue;

      const b1 = bougiesConfirmation[Math.max(0, idxDoji - 1)];
      const b2 = bougiesConfirmation[idxDoji];
      if (!b1 || !b2) continue;

      const ampDojiLTF = Math.max(b1.high - b1.low, b2.high - b2.low);
      const prixEntree = dLTF.close2;
      const prixSL = dLTF.prixExtreme;
      const borneRange = estAchatLTF
        ? prixEntree + ampDojiLTF * multBorneLTF
        : prixEntree - ampDojiLTF * multBorneLTF;

      let rangeValide = true;
      for (let k = idxDoji + 1; k <= idxConf; k++) {
        const bk = bougiesConfirmation[k];
        if (estAchatLTF) {
          if (bk.low <= prixSL || (bornerRangeLTF && bk.close > borneRange)) {
            rangeValide = false;
            break;
          }
        } else {
          if (bk.high >= prixSL || (bornerRangeLTF && bk.close < borneRange)) {
            rangeValide = false;
            break;
          }
        }
      }
      if (!rangeValide) continue;

      const prixEntreeConfirmationLTF = bougiesConfirmation[idxConf]?.close ?? prixEntree;
      if (estAchatLTF && prixEntreeConfirmationLTF <= prixSL) continue;
      if (!estAchatLTF && prixEntreeConfirmationLTF >= prixSL) continue;

      secondsSetupsLTF.push({
        type: dLTF.type,
        indexDojiLTF: idxDoji,
        indexConfirmationLTF: idxConf,
        tempsDojiMs: convertirTempsEnMs(dLTF.temps),
        tempsConfirmationMs: convertirTempsEnMs(bougiesConfirmation[idxConf].time),
        tempsConfirmationRaw: bougiesConfirmation[idxConf].time,
        prixEntreeLTF: prixEntreeConfirmationLTF,
        prixSLLTF: prixSL,
        distanceSLLTF: Math.max(0.0001, Math.abs(prixEntreeConfirmationLTF - prixSL)),
      });
    }
  }

  // 3️⃣ Simulation monétaire des trades sur chaque Setup Maître HTF
  const trades: TradeBotSimule[] = [];
  let capitalActuel = capitalInitial;
  let capitalPicMax = capitalInitial;
  let maxDrawdownMontant = 0;

  let totalGainsMontant = 0;
  let totalPertesMontant = 0;
  let sommeRRGagnants = 0;
  let totalTradesGagnants = 0;
  let totalTradesPerdants = 0;
  let totalTradesBreakeven = 0;
  let totalFraisMontant = 0;
  let sommeCoutFraisEnR = 0;
  let sommeRBrut = 0;
  const listeStopLossPips: number[] = [];

  const courbeEquity: Array<{ date: string; capital: number }> = [
    {
      date: String(bougiesExecution[0]?.time || new Date().toISOString()),
      capital: capitalInitial,
    },
  ];

  const indicesLTFDejaUtilises = new Set<number>();
  let dernierTempsSortieGlobalMs = -Infinity;

  // Helper interne simple pour comptabiliser chaque trade clôturé sans dupliquer la logique
  const enregistrerTradeCloture = (params: {
    id: string;
    estAchat: boolean;
    indexEntree: number;
    dateEntree: string | number;
    prixEntree: number;
    indexSortie: number;
    dateSortie: string | number;
    prixSortie: number;
    stopLoss: number;
    takeProfit: number;
    resultat: 'win' | 'loss' | 'breakeven';
    dureeBougies: number;
    commentaire: string;
    metaFractal: TradeBotSimule['metaFractal'];
  }) => {
    const distanceSL = Math.max(0.0001, Math.abs(params.prixEntree - params.stopLoss));
    const distanceTP = Math.max(0.0001, Math.abs(params.takeProfit - params.prixEntree));
    const ratioRRBrut = Number((distanceTP / distanceSL).toFixed(2));
    const risqueMontant = (capitalActuel * risquePourcent) / 100;

    // Déduction réaliste des frais courtier sur la taille réelle du Stop Loss LTF
    const impactFrais = calculerImpactFraisCourtier({
      prixEntree: params.prixEntree,
      stopLoss: params.stopLoss,
      takeProfit: params.takeProfit,
      direction: params.estAchat ? 'long' : 'short',
      paire: options.paire,
      spreadPips,
      commissionPips,
    });
    const fraisMontant = Number((risqueMontant * impactFrais.coutFraisEnR).toFixed(2));
    const ratioRR = Number(Math.max(0, ratioRRBrut - impactFrais.coutFraisEnR).toFixed(2));

    let pnlMontant = 0;
    let rBrutTrade = 0;
    if (params.resultat === 'win') {
      rBrutTrade = ratioRRBrut;
      pnlMontant = Number((risqueMontant * ratioRRBrut - fraisMontant).toFixed(2));
      totalTradesGagnants++;
      if (pnlMontant >= 0) totalGainsMontant += pnlMontant;
      else totalPertesMontant += Math.abs(pnlMontant);
      sommeRRGagnants += ratioRR;
      dernierTempsSortieGlobalMs = Math.max(
        dernierTempsSortieGlobalMs,
        convertirTempsEnMs(params.dateSortie)
      );
    } else if (params.resultat === 'loss') {
      rBrutTrade = -1;
      pnlMontant = Number((-risqueMontant - fraisMontant).toFixed(2));
      totalTradesPerdants++;
      totalPertesMontant += Math.abs(pnlMontant);
      dernierTempsSortieGlobalMs = Math.max(
        dernierTempsSortieGlobalMs,
        convertirTempsEnMs(params.dateSortie)
      );
    } else {
      totalTradesBreakeven++;
      if (fraisMontant > 0) {
        pnlMontant = -fraisMontant;
        totalPertesMontant += fraisMontant;
      }
    }

    totalFraisMontant += fraisMontant;
    sommeCoutFraisEnR += impactFrais.coutFraisEnR;
    sommeRBrut += rBrutTrade;
    listeStopLossPips.push(impactFrais.tailleStopLossPips);

    capitalActuel = Number((capitalActuel + pnlMontant).toFixed(2));
    if (capitalActuel > capitalPicMax) {
      capitalPicMax = capitalActuel;
    } else {
      const dd = capitalPicMax - capitalActuel;
      if (dd > maxDrawdownMontant) maxDrawdownMontant = dd;
    }

    trades.push({
      id: params.id,
      direction: params.estAchat ? 'long' : 'short',
      indexEntree: params.indexEntree,
      dateEntree: String(params.dateEntree),
      prixEntree: params.prixEntree,
      indexSortie: params.indexSortie,
      dateSortie: String(params.dateSortie),
      prixSortie: params.prixSortie,
      stopLoss: params.stopLoss,
      takeProfit: params.takeProfit,
      resultat: params.resultat,
      pnlMontant,
      pnlPourcentage: Number(((pnlMontant / capitalInitial) * 100).toFixed(2)),
      ratioRR,
      dureeBougies: Math.max(1, params.dureeBougies),
      fraisMontant,
      coutFraisEnR: impactFrais.coutFraisEnR,
      tailleStopLossPips: impactFrais.tailleStopLossPips,
      commentaire: params.commentaire,
      metaFractal: params.metaFractal,
    });

    courbeEquity.push({
      date: String(params.dateSortie),
      capital: capitalActuel,
    });
  };

  for (const setupHTF of setupsHTFValides) {
    if (setupHTF.prixTP === undefined) continue;
    const estAchat = setupHTF.type === 'ACHAT';
    const prixSL_HTF = setupHTF.prixSL;
    const prixTP_HTF = setupHTF.prixTP;

    // 🔒 ZÉRO BIAIS DU FUTUR : Le Setup Maître HTF n'est confirmé qu'à partir de sa 3ème bougie HTF
    const tempsDebutHTFMs = convertirTempsEnMs(setupHTF.tempsConfirmation ?? setupHTF.tempsDoji);
    const tempsDojiHTFMs = convertirTempsEnMs(setupHTF.tempsDoji);

    // Fin de vie réelle du setup HTF (TP_HTF ou SL_HTF touché sur les bougies d'exécution)
    let tempsFinVieHTFMs = Infinity;
    const idxDepartVie = trouverIndexTempsSuperieurOuEgal(bougiesExecution, tempsDojiHTFMs + 1);
    for (let k = idxDepartVie; k < bougiesExecution.length; k++) {
      const bL = bougiesExecution[k];
      const tMs = convertirTempsEnMs(bL.time);
      const tpHTFTouche = estAchat ? bL.high >= prixTP_HTF : bL.low <= prixTP_HTF;
      const slHTFCasse = estAchat ? bL.low < prixSL_HTF : bL.high > prixSL_HTF;
      if (tpHTFTouche || slHTFCasse) {
        tempsFinVieHTFMs = tMs;
        break;
      }
    }

    if (tempsFinVieHTFMs <= tempsDebutHTFMs) {
      continue;
    }

    // Détection des vrais Order Blocks SMC sur `bougiesOB` dans la plage choisie (`plageRechercheHTF`)
    const {
      obs: obsLTF,
      minPlage,
      maxPlage,
      borneOpposee,
    } = detecterOrderBlocksLTFDeSetupHTF({
      setupHTF,
      bougiesOB,
      plageRechercheHTF,
      porteeDetectionOB,
      tempsDebutHTFMs,
      tempsFinVieHTFMs,
    });

    let nbTradesPrisSurCeSetupHTF = 0;

    // ──────────────────────────────────────────────────────────────────────────
    // CAS A : MODES DIRECT ORDER BLOCKS (Sans Doji LTF)
    // ──────────────────────────────────────────────────────────────────────────
    if (estModeDirectOB) {
      if (obsLTF.length === 0) continue;

      // Filtrage des OB selon la variante choisie
      let obsEligibles = obsLTF;
      if (modeEntree === 'DIRECT_DERNIER_OB') {
        obsEligibles = obsLTF.filter((ob) => ob.estDernierOB);
      } else if (modeEntree === 'DIRECT_OB_RANG_MIN') {
        obsEligibles = obsLTF.filter((ob) => ob.ordreHierarchie >= rangMinOB);
      }

      for (const ob of obsEligibles) {
        if (nbTradesPrisSurCeSetupHTF >= maxTentatives) break;

        const prixEntree =
          niveauEntreeOB === 'MILIEU_50'
            ? ob.prixMedian
            : estAchat
              ? ob.prixHaut
              : ob.prixBas;
        const petitSL = estAchat ? ob.prixBas : ob.prixHaut;

        if (estAchat && (prixEntree <= petitSL || prixEntree >= prixTP_HTF)) continue;
        if (!estAchat && (prixEntree >= petitSL || prixEntree <= prixTP_HTF)) continue;

        // Point de départ temporel : OB déjà validé ET pas de position déjà ouverte globalement
        const tempsDepartRechercheMs = Math.max(ob.tempsActivationMs, dernierTempsSortieGlobalMs + 1);
        if (tempsDepartRechercheMs >= tempsFinVieHTFMs) continue;

        const idxDebutRecherche = trouverIndexTempsSuperieurOuEgal(
          bougiesOB,
          tempsDepartRechercheMs
        );
        if (idxDebutRecherche >= bougiesOB.length) continue;

        // Vérifier que cet OB n'a pas déjà été cassé entre sa confirmation et le moment où on devient libre
        let dejaCasseAvantRecherche = false;
        for (let k = ob.indexConfirmationOBReel + 1; k < idxDebutRecherche; k++) {
          const bk = bougiesOB[k];
          if (estAchat ? bk.close < petitSL : bk.close > petitSL) {
            dejaCasseAvantRecherche = true;
            break;
          }
        }
        if (dejaCasseAvantRecherche) continue;

        // Chercher la bougie qui déclenche l'ordre limite sur cet OB avant la fin de vie du setup HTF
        let indexEntreeOB = -1;
        let obInvalideAvantEntree = false;
        for (let m = idxDebutRecherche; m < bougiesOB.length; m++) {
          const bm = bougiesOB[m];
          const tMs = convertirTempsEnMs(bm.time);
          if (tMs >= tempsFinVieHTFMs) break;

          // Si un gap ouvre déjà au-delà du petit SL sans toucher l'entrée, l'OB est sauté
          if (estAchat && bm.open < petitSL) {
            obInvalideAvantEntree = true;
            break;
          }
          if (!estAchat && bm.open > petitSL) {
            obInvalideAvantEntree = true;
            break;
          }

          const entreeTouchee = estAchat ? bm.low <= prixEntree : bm.high >= prixEntree;
          if (entreeTouchee) {
            indexEntreeOB = m;
            break;
          }

          // Si le Grand TP HTF est déjà parti sans toucher cet OB, inutile d'attendre
          if (estAchat ? bm.high >= prixTP_HTF : bm.low <= prixTP_HTF) {
            break;
          }
        }

        if (obInvalideAvantEntree || indexEntreeOB < 0) continue;

        const bougieEntree = bougiesOB[indexEntreeOB];

        // Règle conservatrice stricte : si la bougie d'entrée touche aussi le SL (ou traverse l'OB de bout en bout),
        // le trade est immédiatement compté comme PERDANT (-1R) !
        let resultat: 'win' | 'loss' | 'breakeven' = 'breakeven';
        let prixSortie = prixEntree;
        let indexSortie = indexEntreeOB;
        let dateSortie = bougieEntree.time;

        const slMemeBougie = estAchat ? bougieEntree.low <= petitSL : bougieEntree.high >= petitSL;
        const tpMemeBougie = estAchat
          ? bougieEntree.high >= prixTP_HTF
          : bougieEntree.low <= prixTP_HTF;

        if (slMemeBougie) {
          resultat = 'loss';
          prixSortie = petitSL;
          indexSortie = indexEntreeOB;
          dateSortie = bougieEntree.time;
        } else if (tpMemeBougie) {
          resultat = 'win';
          prixSortie = prixTP_HTF;
          indexSortie = indexEntreeOB;
          dateSortie = bougieEntree.time;
        } else {
          for (let m = indexEntreeOB + 1; m < bougiesOB.length; m++) {
            const bm = bougiesOB[m];
            const slTouche = estAchat ? bm.low <= petitSL : bm.high >= petitSL;
            const tpTouche = estAchat ? bm.high >= prixTP_HTF : bm.low <= prixTP_HTF;

            if (slTouche) {
              resultat = 'loss';
              prixSortie = petitSL;
              indexSortie = m;
              dateSortie = bm.time;
              break;
            }
            if (tpTouche) {
              resultat = 'win';
              prixSortie = prixTP_HTF;
              indexSortie = m;
              dateSortie = bm.time;
              break;
            }
          }
        }

        nbTradesPrisSurCeSetupHTF++;
        const distSL = Math.max(0.0001, Math.abs(prixEntree - petitSL));
        const distTP = Math.max(0.0001, Math.abs(prixTP_HTF - prixEntree));
        const rr = Number((distTP / distSL).toFixed(2));
        const badgeOB = ob.estDernierOB
          ? `🛡️ Dernier OB #${ob.ordreHierarchie}`
          : `📦 OB #${ob.ordreHierarchie}`;

        enregistrerTradeCloture({
          id: `bot-fractal-ob-${setupHTF.indexDoji}-${ob.indexBougieOB}-${nbTradesPrisSurCeSetupHTF}`,
          estAchat,
          indexEntree: indexEntreeOB,
          dateEntree: bougieEntree.time,
          prixEntree,
          indexSortie,
          dateSortie,
          prixSortie,
          stopLoss: petitSL,
          takeProfit: prixTP_HTF,
          resultat,
          dureeBougies: Math.max(1, indexSortie - indexEntreeOB),
          commentaire: `🔬 Direct ${tfHTF.toUpperCase()}➔OB(${tfOB.toUpperCase()}) · ${badgeOB}${ob.aFVG ? ' +FVG' : ''} · Entrée ${niveauEntreeOB === 'BORD_EXTERNE' ? 'Bord Ext.' : '50%'} (${rr}R)`,
          metaFractal: {
            setupHTFId: setupHTF.id,
            modeEntree,
            plageRechercheHTF,
            timeframeOB: tfOB,
            rangOBDepuisPrix: ob.ordreHierarchie,
            rangOBDepuisSL: ob.rangDepuisSL,
            estDernierOB: ob.estDernierOB,
            profondeurPlagePct: ob.profondeurPlagePct,
            obAvecFVG: Boolean(ob.aFVG),
            numeroTentative: nbTradesPrisSurCeSetupHTF,
          },
        });

        // Si le Grand TP HTF est atteint (ou position restée ouverte jusqu'à la fin), on arrête sur ce setup HTF
        if (resultat === 'win' || resultat === 'breakeven') {
          break;
        }
      }
      continue;
    }

    // ──────────────────────────────────────────────────────────────────────────
    // CAS B : MODE CONFIRMATION DOJI + RANGE LTF (Sur `timeframeConfirmation`)
    // ──────────────────────────────────────────────────────────────────────────
    for (const sLTF of secondsSetupsLTF) {
      if (sLTF.type !== setupHTF.type) continue;
      if (indicesLTFDejaUtilises.has(sLTF.indexDojiLTF)) continue;
      if (sLTF.tempsConfirmationMs <= dernierTempsSortieGlobalMs) continue;
      if (nbTradesPrisSurCeSetupHTF >= maxTentatives) break;
      if (sLTF.tempsConfirmationMs < tempsDebutHTFMs || sLTF.tempsConfirmationMs >= tempsFinVieHTFMs) {
        continue;
      }

      // A. Vérifier que le Second Setup LTF se situe bien à l'intérieur de la plage HTF choisie
      const entreeDansPlage = sLTF.prixEntreeLTF >= minPlage && sLTF.prixEntreeLTF <= maxPlage;
      const slDansPlage = sLTF.prixSLLTF >= minPlage && sLTF.prixSLLTF <= maxPlage;
      const dansPlagePrixHTF =
        plageRechercheHTF === 'SL_VERS_CLOTURE_B2'
          ? entreeDansPlage && slDansPlage
          : entreeDansPlage || slDansPlage;
      if (!dansPlagePrixHTF) continue;

      // B. Vérifier que l'entrée LTF laisse encore un potentiel positif vers le Grand TP_HTF
      if (estAchat && sLTF.prixEntreeLTF >= prixTP_HTF) continue;
      if (!estAchat && sLTF.prixEntreeLTF <= prixTP_HTF) continue;

      // C. Identifier quel OB réel de `timeframeOB` (actif au moment de la confirmation LTF) est touché
      const obsDisponibles = obsLTF.filter((ob) => ob.tempsActivationMs <= sLTF.tempsConfirmationMs);
      const obTouche = obsDisponibles.find(
        (ob) =>
          (sLTF.prixSLLTF >= ob.prixBas && sLTF.prixSLLTF <= ob.prixHaut) ||
          (sLTF.prixEntreeLTF >= ob.prixBas && sLTF.prixEntreeLTF <= ob.prixHaut) ||
          (estAchat
            ? sLTF.prixSLLTF <= ob.prixHaut && sLTF.prixEntreeLTF >= ob.prixBas
            : sLTF.prixSLLTF >= ob.prixBas && sLTF.prixEntreeLTF <= ob.prixHaut)
      );

      if (filtreZoneOB === 'TOUT_OB_PROTEGE' && !obTouche) {
        continue;
      }
      if (filtreZoneOB === 'DERNIER_OB_UNIQUEMENT' && (!obTouche || !obTouche.estDernierOB)) {
        continue;
      }

      indicesLTFDejaUtilises.add(sLTF.indexDojiLTF);

      const prixEntree = sLTF.prixEntreeLTF;
      const petitSL = sLTF.prixSLLTF;
      const grandTP = prixTP_HTF;
      const distSL = Math.max(0.0001, Math.abs(prixEntree - petitSL));
      const distTP = Math.max(0.0001, Math.abs(grandTP - prixEntree));
      const ratioRR = Number((distTP / distSL).toFixed(2));

      let resultat: 'win' | 'loss' | 'breakeven' = 'breakeven';
      let prixSortie = prixEntree;
      let indexSortie = sLTF.indexConfirmationLTF;
      let dateSortie = sLTF.tempsConfirmationRaw;

      for (let m = sLTF.indexConfirmationLTF + 1; m < bougiesConfirmation.length; m++) {
        const bm = bougiesConfirmation[m];
        const slTouche = estAchat ? bm.low <= petitSL : bm.high >= petitSL;
        const tpTouche = estAchat ? bm.high >= grandTP : bm.low <= grandTP;
        if (slTouche || tpTouche) {
          // Priorité conservatrice au SL si même bougie touche SL et TP
          resultat = tpTouche && !slTouche ? 'win' : 'loss';
          prixSortie = resultat === 'win' ? grandTP : petitSL;
          indexSortie = m;
          dateSortie = bm.time;
          break;
        }
      }

      if (resultat !== 'breakeven') {
        nbTradesPrisSurCeSetupHTF++;
      }

      const largeurPlage = Math.max(0.0001, maxPlage - minPlage);
      const profondeurSetup = obTouche
        ? obTouche.profondeurPlagePct
        : Number(
            Math.max(
              0,
              Math.min(100, (Math.abs(borneOpposee - prixEntree) / largeurPlage) * 100)
            ).toFixed(1)
          );

      const infoOBTxt = obTouche
        ? obTouche.estDernierOB
          ? `🛡️ Dernier OB #${obTouche.ordreHierarchie}`
          : `📦 OB #${obTouche.ordreHierarchie}`
        : '📦 Plage HTF';

      enregistrerTradeCloture({
        id: `bot-fractal-${setupHTF.indexDoji}-${sLTF.indexDojiLTF}`,
        estAchat,
        indexEntree: sLTF.indexDojiLTF,
        dateEntree: sLTF.tempsConfirmationRaw,
        prixEntree,
        indexSortie,
        dateSortie,
        prixSortie,
        stopLoss: petitSL,
        takeProfit: grandTP,
        resultat,
        dureeBougies: Math.max(1, indexSortie - sLTF.indexConfirmationLTF),
        commentaire: `🔬 Fractal ${tfHTF.toUpperCase()}➔${tfConfirmation.toUpperCase()} · ${infoOBTxt} · Petit SL ${tfConfirmation.toUpperCase()} ➔ Grand TP ${tfHTF.toUpperCase()} (${ratioRR}R)`,
        metaFractal: {
          setupHTFId: setupHTF.id,
          modeEntree,
          plageRechercheHTF,
          timeframeOB: tfOB,
          timeframeConfirmation: tfConfirmation,
          rangOBDepuisPrix: obTouche?.ordreHierarchie,
          rangOBDepuisSL: obTouche?.rangDepuisSL,
          estDernierOB: obTouche?.estDernierOB,
          profondeurPlagePct: profondeurSetup,
          obAvecFVG: obTouche ? Boolean(obTouche.aFVG) : undefined,
          numeroTentative: Math.max(1, nbTradesPrisSurCeSetupHTF),
        },
      });
    }
  }

  const totalTrades = trades.length;
  const tradesTermines = totalTradesGagnants + totalTradesPerdants;
  const winratePourcentage =
    tradesTermines > 0 ? Number(((totalTradesGagnants / tradesTermines) * 100).toFixed(1)) : 0;
  const profitFactor =
    totalPertesMontant > 0
      ? Number((totalGainsMontant / totalPertesMontant).toFixed(2))
      : totalGainsMontant > 0
        ? 99.99
        : 0;
  const maxDrawdownPourcentage =
    capitalInitial > 0 ? Number(((maxDrawdownMontant / capitalInitial) * 100).toFixed(2)) : 0;
  const ratioRRMoyen =
    totalTradesGagnants > 0 ? Number((sommeRRGagnants / totalTradesGagnants).toFixed(2)) : 0;
  const pnlNetMontant = Number((capitalActuel - capitalInitial).toFixed(2));
  const pnlNetPourcentage = Number(((pnlNetMontant / capitalInitial) * 100).toFixed(2));

  const analyticsOrderBlocks = calculerAnalyticsOrderBlocks(trades, setupsHTFValides.length);
  const coutMoyenFraisEnR =
    totalTrades > 0 ? Number((sommeCoutFraisEnR / totalTrades).toFixed(3)) : 0;
  const esperanceBruteR =
    tradesTermines > 0 ? Number((sommeRBrut / tradesTermines).toFixed(3)) : 0;
  const stopLossMedianPips = calculerMediane(listeStopLossPips);
  const diagnosticFrais = evaluerAlerteFraisStrategie({
    esperanceBruteR,
    coutMoyenFraisEnR,
    stopLossMedianPips,
    fraisTotalPips: fraisTotalPipsConfig,
    totalTrades,
  });

  return {
    botId: 'bot-orchestrateur-smc-fractal',
    botNom: `Chef d'Orchestre SMC Fractal (${tfHTF.toUpperCase()} ➔ ${tfExecutionAffichage.toUpperCase()})`,
    periode: {
      debut: String(bougiesExecution[0]?.time || ''),
      fin: String(bougiesExecution[bougiesExecution.length - 1]?.time || ''),
      totalBougies: bougiesExecution.length,
    },
    capitalInitial,
    capitalFinal: capitalActuel,
    pnlNetMontant,
    pnlNetPourcentage,
    totalTrades,
    tradesGagnants: totalTradesGagnants,
    tradesPerdants: totalTradesPerdants,
    tradesBreakeven: totalTradesBreakeven,
    winratePourcentage,
    profitFactor,
    maxDrawdownPourcentage,
    ratioRRMoyen,
    fraisTotalPips: fraisTotalPipsConfig,
    totalFraisMontant: Number(totalFraisMontant.toFixed(2)),
    coutMoyenFraisEnR: diagnosticFrais.coutMoyenFraisEnR,
    stopLossMedianPips: diagnosticFrais.stopLossMedianPips,
    esperanceBruteR: diagnosticFrais.esperanceBruteR,
    esperanceNetteR: diagnosticFrais.esperanceNetteR,
    niveauAlerteFrais: diagnosticFrais.niveau,
    messageAlerteFrais: diagnosticFrais.message,
    courbeEquity,
    trades,
    analyticsOrderBlocks,
  };
}

/**
 * 🏆 TOURNOI COMPARATIF DES VARIANTES FRACTALES (EN 1 CLIC)
 * Exécute 6 variantes stratégiques sur les EXACTEMENTS MÊMES Setups Maîtres HTF,
 * même plage HTF, mêmes OB et mêmes bougies, afin de comparer objectivement :
 * - HTF Pur vs Direct OB Cascade vs Ignorer OB #1 vs Direct Dernier OB vs Confirmation Doji LTF
 *
 * Exemple :
 * const classement = executerTournoiVariantesFractales(bougies, options);
 */
export function executerTournoiVariantesFractales(
  bougiesDefaut: Bougie[],
  options: {
    parametresSMC?: ParametresOrchestrateurSMC;
    capitalInitial?: number;
    risquePourcent?: number;
    paire?: string;
    timeframe?: string;
    donneesM1?: Bougie[];
    modeFractal?: OptionsModeFractalHTFVersLTF;
    spreadPips?: number;
    commissionPips?: number;
  } = {}
): ResultatVarianteTournoi[] {
  const mf = options.modeFractal || { actif: true };
  const tfHTF = mf.timeframeHTF || '4h';
  const tfOB = mf.timeframeOB || mf.timeframeLTF || '15m';
  const tfConf = mf.timeframeConfirmation || mf.timeframeLTF || '15m';
  const plageRechercheHTF: PlageRechercheHTF = mf.plageRechercheHTF || 'PLAGE_RANGE_DOJI';
  const niveauEntreeOB: NiveauEntreeOB = mf.niveauEntreeOB || 'BORD_EXTERNE';
  const porteeDetectionOB: PorteeDetectionOB = mf.porteeDetectionOB || 'AVANT_CONFIRMATION_HTF';
  const capitalInitial = options.capitalInitial ?? 10000;
  const risquePourcent = options.risquePourcent ?? 1.0;
  const parametresSMC = options.parametresSMC ?? {};

  const sourceM1 =
    options.donneesM1 && options.donneesM1.length > 30 ? options.donneesM1 : bougiesDefaut;
  const bougiesHTF =
    mf.bougiesHTF && mf.bougiesHTF.length > 15
      ? mf.bougiesHTF
      : options.timeframe === tfHTF
        ? bougiesDefaut
        : agregerBougies(sourceM1, tfHTF);

  const bougiesConf =
    mf.bougiesLTF && mf.bougiesLTF.length >= 3
      ? mf.bougiesLTF
      : options.timeframe === tfConf
        ? bougiesDefaut
        : agregerBougies(sourceM1, tfConf);

  const bougiesOB =
    mf.bougiesOB && mf.bougiesOB.length >= 3
      ? mf.bougiesOB
      : tfOB === tfConf
        ? bougiesConf
        : mf.bougiesLTF && mf.bougiesLTF.length >= 3 && !mf.timeframeOB
          ? mf.bougiesLTF
          : agregerBougies(sourceM1, tfOB);

  if (!bougiesHTF || bougiesHTF.length < 15) return [];

  // Calcul UNIQUE des Setups Maîtres HTF pour toutes les variantes du tournoi
  const resultatHTF = calculerOrchestrateurSMC(bougiesHTF, {
    ...parametresSMC,
    masquerSetupsTermines: false,
    activerCalqueFractalHTF: false,
    donneesM1: undefined,
    timeframeSource: 'ACTUEL',
    chartTimeframe: tfHTF,
  });
  const setupsHTFValides = (resultatHTF.setups || []).filter(
    (s) => s.statut === 'CONFIRME' && s.prixTP !== undefined && s.prixSL !== undefined
  );

  // Calcul espérance moyenne nette en R (après frais courtier si configurés)
  const calculerEsperanceR = (rapport: RapportPerformance): number => {
    if (typeof rapport.esperanceNetteR === 'number') {
      return Number(rapport.esperanceNetteR.toFixed(2));
    }
    const termines = rapport.tradesGagnants + rapport.tradesPerdants;
    if (termines === 0) return 0;
    let totalR = 0;
    for (const t of rapport.trades) {
      if (t.resultat === 'win') totalR += t.ratioRR;
      else if (t.resultat === 'loss') totalR -= 1;
    }
    return Number((totalR / termines).toFixed(2));
  };

  // Variante 1 : HTF Pur (Baseline sans descente LTF)
  const rapportHTFPur = executerSimulationOrchestrateurSMC(bougiesHTF, {
    capitalInitial,
    risquePourcent,
    paire: options.paire,
    timeframe: tfHTF,
    parametresSMC,
    spreadPips: options.spreadPips,
    commissionPips: options.commissionPips,
  });

  const resultats: ResultatVarianteTournoi[] = [
    {
      id: 'htf-pur',
      nom: `🏛️ ${tfHTF.toUpperCase()} Pur (Baseline)`,
      description: `Entrée directe sur le setup ${tfHTF.toUpperCase()} avec son SL large d'origine.`,
      modeEntree: 'HTF_PUR',
      totalTrades: rapportHTFPur.totalTrades,
      winratePourcentage: rapportHTFPur.winratePourcentage,
      ratioRRMoyen: rapportHTFPur.ratioRRMoyen,
      esperanceR: calculerEsperanceR(rapportHTFPur),
      profitFactor: rapportHTFPur.profitFactor,
      maxDrawdownPourcentage: rapportHTFPur.maxDrawdownPourcentage,
      pnlNetPourcentage: rapportHTFPur.pnlNetPourcentage,
      pnlNetMontant: rapportHTFPur.pnlNetMontant,
      coutMoyenFraisEnR: rapportHTFPur.coutMoyenFraisEnR,
    },
  ];

  // Définition des 5 variantes fractales comparées sur exactement les mêmes setups HTF
  const definitionsVariantes: Array<{
    id: string;
    nom: string;
    description: string;
    modeEntree: ModeEntreeFractal;
    filtreZoneOB?: 'TOUTE_LA_PLAGE' | 'TOUT_OB_PROTEGE' | 'DERNIER_OB_UNIQUEMENT';
    rangMinOB?: number;
  }> = [
    {
      id: 'direct-ob-cascade',
      nom: `📦 Direct OB Cascade (${tfOB.toUpperCase()})`,
      description: `Entre sans confirmation Doji sur OB #1, puis #2, #3... jusqu'au Grand TP ${tfHTF.toUpperCase()}.`,
      modeEntree: 'DIRECT_OB_CASCADE',
    },
    {
      id: 'direct-ob-sans-1',
      nom: `⏭️ Direct OB dès #2 (${tfOB.toUpperCase()})`,
      description: `Ignore l'OB #1 (souvent pris pour de la liquidité) et démarre à partir de l'OB #2.`,
      modeEntree: 'DIRECT_OB_RANG_MIN',
      rangMinOB: 2,
    },
    {
      id: 'direct-dernier-ob',
      nom: `🛡️ Direct Dernier OB (${tfOB.toUpperCase()})`,
      description: `Entre uniquement sur le tout dernier OB près du SL ${tfHTF.toUpperCase()}.`,
      modeEntree: 'DIRECT_DERNIER_OB',
    },
    {
      id: 'conf-doji-plage',
      nom: `🔬 Conf. Doji ${tfConf.toUpperCase()} (Plage)`,
      description: `Stratégie classique : Doji + Range 3 bougies ${tfConf.toUpperCase()} dans toute la plage choisie.`,
      modeEntree: 'CONFIRMATION_DOJI_LTF',
      filtreZoneOB: 'TOUTE_LA_PLAGE',
    },
    {
      id: 'conf-doji-ob',
      nom: `🎯 Conf. Doji ${tfConf.toUpperCase()} sur OB ${tfOB.toUpperCase()}`,
      description: `Exige un Doji + Range ${tfConf.toUpperCase()} formé sur un OB protégé ${tfOB.toUpperCase()}.`,
      modeEntree: 'CONFIRMATION_DOJI_LTF',
      filtreZoneOB: 'TOUT_OB_PROTEGE',
    },
  ];

  for (const v of definitionsVariantes) {
    const rapport = executerSimulationFractaleHTFVersLTF(bougiesDefaut, {
      ...options,
      modeFractal: {
        ...mf,
        actif: true,
        timeframeHTF: tfHTF,
        timeframeOB: tfOB,
        timeframeConfirmation: tfConf,
        modeEntreeFractal: v.modeEntree,
        plageRechercheHTF,
        niveauEntreeOB,
        porteeDetectionOB,
        filtreZoneOB: v.filtreZoneOB ?? 'TOUTE_LA_PLAGE',
        rangMinOB: v.rangMinOB ?? 1,
        bougiesHTF,
        bougiesLTF: bougiesConf,
        bougiesOB,
        setupsHTFPrecalcules: setupsHTFValides,
      },
    });

    resultats.push({
      id: v.id,
      nom: v.nom,
      description: v.description,
      modeEntree: v.modeEntree,
      filtreZoneOB: v.filtreZoneOB,
      rangMinOB: v.rangMinOB,
      totalTrades: rapport.totalTrades,
      winratePourcentage: rapport.winratePourcentage,
      ratioRRMoyen: rapport.ratioRRMoyen,
      esperanceR: calculerEsperanceR(rapport),
      profitFactor: rapport.profitFactor,
      maxDrawdownPourcentage: rapport.maxDrawdownPourcentage,
      pnlNetPourcentage: rapport.pnlNetPourcentage,
      pnlNetMontant: rapport.pnlNetMontant,
      coutMoyenFraisEnR: rapport.coutMoyenFraisEnR,
    });
  }

  return resultats;
}

/**
 * 🎬 Événement d'un Setup Maître HTF pour le Testeur de Stratégie Visuel (Style MT5)
 */
export interface EvenementSetupMaitreHTFVisuel {
  id: string;
  type: 'ACHAT' | 'VENTE';
  indexDojiHTF: number;
  tempsDojiMs: number;
  tempsConfirmationMs: number;
  tempsFinVieMs: number;
  prixEntreeHTF: number;
  prixSL_HTF: number;
  prixTP_HTF: number;
  bornePlageHTF: number;
  profondeurZigZag: number;
  nbOrderBlocksProteges: number;
}

/**
 * 🎬 Génère la chronologie complète (Setups Maîtres HTF + Trades LTF horodatés en ms)
 * pour piloter le Mode Testeur Visuel du Bot Fractal (Style Strategy Tester MT5).
 * Permet au trader de faire défiler les bougies à n'importe quelle vitesse, de basculer
 * à la volée entre H4, H1, M30, M15 et M5, et de sauter en 1 clic au prochain Setup H4 ou au prochain Trade LTF.
 *
 * Exemple :
 * const timeline = calculerTimelineVisuelleBotSMC(bougies, options);
 */
export function calculerTimelineVisuelleBotSMC(
  bougiesDefaut: Bougie[],
  options: {
    parametresSMC?: ParametresOrchestrateurSMC;
    capitalInitial?: number;
    risquePourcent?: number;
    paire?: string;
    timeframe?: string;
    donneesM1?: Bougie[];
    modeFractal?: OptionsModeFractalHTFVersLTF;
    spreadPips?: number;
    commissionPips?: number;
  } = {}
): {
  rapport: RapportPerformance;
  setupsMaitresHTF: EvenementSetupMaitreHTFVisuel[];
} {
  const tfHTF = options.modeFractal?.timeframeHTF || '4h';
  const sourceM1 =
    options.donneesM1 && options.donneesM1.length > 30 ? options.donneesM1 : bougiesDefaut;
  const bougiesHTF =
    options.modeFractal?.bougiesHTF && options.modeFractal.bougiesHTF.length > 15
      ? options.modeFractal.bougiesHTF
      : options.timeframe === tfHTF
        ? bougiesDefaut
        : agregerBougies(sourceM1, tfHTF);

  const setupsHTFCaptures: SetupOrchestreSMC[] = [];
  const optionsAvecHTF = {
    ...options,
    modeFractal: options.modeFractal
      ? {
          ...options.modeFractal,
          bougiesHTF,
        }
      : undefined,
  };

  // En mode Fractal, on réutilise directement les setups HTF calculés pendant la simulation (0 double calcul !)
  const rapport = optionsAvecHTF.modeFractal?.actif
    ? executerSimulationFractaleHTFVersLTF(bougiesDefaut, optionsAvecHTF, setupsHTFCaptures)
    : executerSimulationOrchestrateurSMC(bougiesDefaut, optionsAvecHTF);

  if (!optionsAvecHTF.modeFractal?.actif && bougiesHTF && bougiesHTF.length >= 15) {
    const resHTF = calculerOrchestrateurSMC(bougiesHTF, {
      ...(options.parametresSMC || {}),
      masquerSetupsTermines: false,
      activerCalqueFractalHTF: false,
      donneesM1: undefined,
      timeframeSource: 'ACTUEL',
      chartTimeframe: tfHTF,
    });
    for (const s of resHTF.setups || []) {
      if (s.statut === 'CONFIRME' && s.prixTP !== undefined) {
        setupsHTFCaptures.push(s);
      }
    }
  }

  const setupsMaitresHTF: EvenementSetupMaitreHTFVisuel[] = [];
  for (const s of setupsHTFCaptures) {
    if (s.statut !== 'CONFIRME' || s.prixTP === undefined) continue;
    const plage = calculerPlageRechercheHTF(
      s,
      options.modeFractal?.plageRechercheHTF ?? 'PLAGE_RANGE_DOJI'
    );
    const borne = plage.borneOpposee;
    const tDojiMs = convertirTempsEnMs(s.tempsDoji);
    const tConfMs = convertirTempsEnMs(s.tempsConfirmation ?? s.tempsDoji);
    const tFinMs = s.tempsSortieTrade ? convertirTempsEnMs(s.tempsSortieTrade) : Infinity;

    setupsMaitresHTF.push({
      id: s.id,
      type: s.type,
      indexDojiHTF: s.indexDoji,
      tempsDojiMs: tDojiMs,
      tempsConfirmationMs: tConfMs,
      tempsFinVieMs: tFinMs,
      prixEntreeHTF: s.prixEntree,
      prixSL_HTF: s.prixSL,
      prixTP_HTF: s.prixTP,
      bornePlageHTF: borne,
      profondeurZigZag:
        s.profondeurZigZagOriginale ??
        s.detailsScoreLiquidationZigZag?.zigzagDepthRetenu ??
        4,
      nbOrderBlocksProteges: (s.orderBlocksProteges || []).length,
    });
  }

  return { rapport, setupsMaitresHTF };
}
