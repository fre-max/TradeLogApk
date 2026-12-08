/**
 * ==============================================================================
 * 🧲 ORCHESTRATEUR SMC V2 — AIMANT TP & AUTOROUTE ADAPTATIVE
 * ==============================================================================
 * Version alternative qui inverse l'ordre de priorité par rapport au Chef
 * d'Orchestre standard (`orchestrateurSMC.ts`), sans jamais le modifier :
 *
 *   1️⃣ PRIORITÉ 1 — L'AIMANT DE LIQUIDITÉ (S/R SHVED INTACT ➔ PLACEMENT DU TP)
 *      On cherche d'abord un Support ou une Résistance Shved encore INTACT
 *      (non cassé en clôture) devant le prix, puis on mesure sa quantité de
 *      liquidité (/100) via sa force Shved, ses vrais retests et sa longévité.
 *
 *   2️⃣ PRIORITÉ 2 — L'AUTOROUTE UOP AVEC TOLÉRANCE ADAPTATIVE AUX NIDS-DE-POULE
 *      On évalue le chevauchement UOP tout le long du trajet [Entrée ➔ TP].
 *      Plus la liquidité du S/R cible est élevée, plus on tolère des
 *      nids-de-poule (zones de faible chevauchement) n'importe où sur la route,
 *      mesurés en % relatif à la taille totale du trajet.
 *
 *   3️⃣ PRIORITÉ 3 — DÉCLENCHEUR DOJI & RANGE DE 3 BOUGIES
 *      Une fois l'aimant TP et sa route validés, on utilise la détection Doji
 *      existante (`detecterDojisAvecPlage`) et la tenue du SL sur les N bougies
 *      suivantes pour confirmer la prise de position.
 * ==============================================================================
 */

import type { Bougie } from '@/lib/chartDataHelper';
import type {
  VisualBox,
  VisualLabel,
  VisualLine,
  VisualPoint,
  VisualPrimitives,
} from '@/types/indicatorScript';
import {
  calculerShvedSupplyDemand,
  type ZoneShved,
} from '@/lib/bot/modules/01_liquidite/shvedSupplyDemand';
import {
  analyserRetestsAvecCollines,
  detecterDojisAvecPlage,
  type SignalDojiAvecPlage,
} from './sandboxDojiShvedPlage';
import {
  calculerUnmitigatedOverlapProfile,
  type PalierSuperpositionVagues,
  type ResultatUOP,
  type TypeChevauchementUOP,
} from './unmitigatedOverlapProfile';

// ─── 📊 Types & Interfaces ────────────────────────────────────────────────────

export type StatutSetupAimantTP = 'EN_COURS' | 'CONFIRME' | 'ANNULE';
export type ResultatTradeAimantTP = 'EN_COURS' | 'TP_TOUCHE' | 'SL_TOUCHE';
export type ModeScoreZoneAvantNidDePoule = 'INTENSITE' | 'MASSE_TOTALE';

/**
 * Paramètres configurables de l'Orchestrateur Aimant TP (V2)
 */
export interface ParametresOrchestrateurAimantTP {
  // ─── Priorité 1 : Aimant S/R Shved (TP) ───
  timeframeSource?: string;
  donneesM1?: Bougie[];
  chartTimeframe?: string;
  maxLookbackBars?: number;
  scoreMinLiquiditeAimant?: number; // Score min (0..100) pour retenir un S/R comme TP
  minRatioRR?: number;              // Ratio R:R minimal exigé entre SL et TP Aimant
  distanceMinTPATR?: number;        // Distance minimale du TP en multiples d'ATR

  // ─── Priorité 2 : Autoroute UOP & Tolérance Adaptative aux Nids-de-Poule ───
  zigzagDepth?: number;
  nbVaguesSuperposees?: number;
  typeChevauchementUOP?: TypeChevauchementUOP;
  poidsCorpsUOP?: number;
  poidsMecheUOP?: number;
  seuilTauxPalierAutoroute?: number;       // Taux de chevauchement sous lequel un palier est un nid-de-poule
  tauxMinMoyenBase?: number;               // Taux moyen minimal exigé quand liquidité = 0
  baseMaxTrouTotalPourcent?: number;       // % max de nids-de-poule toléré quand liquidité = 0
  bonusMaxTrouTotalPourcent?: number;      // % supplémentaire toléré quand liquidité = 100
  baseMaxTrouContiguPourcent?: number;     // % max d'un seul gros nid-de-poule quand liquidité = 0
  bonusMaxTrouContiguPourcent?: number;    // % supplémentaire toléré pour un gros trou quand liquidité = 100
  attenuationSeuilMoyenMax?: number;       // Réduction max du seuil de taux moyen à 100% liquidité (ex: 0.35 = -35%)
  modeScoreZoneAvantNidDePoule?: ModeScoreZoneAvantNidDePoule; // Mesure de la zone solide juste avant le trou (INTENSITE ou MASSE_TOTALE)

  // ─── Priorité 3 : Confirmation Doji + Range 3 Bougies ───
  nbBougiesConfirmation?: number;
  bornerRangeConfirmation?: boolean;       // Par défaut false (version plus souple orientée aimant + route)
  multiplicateurAmplitudeBorneRange?: number;
  afficherSetupsAnnules?: boolean;
  masquerSetupsTermines?: boolean;

  // ─── Réglages Doji transmis à detecterDojisAvecPlage ───
  toleranceDeficit?: number;
  toleranceDepassement?: number;
  activerFiltreTaille?: boolean;
  periodeHistorique?: number;
  multiplicateurBougie1?: number;
  multiplicateurCorps2?: number;
  activerAchat?: boolean;
  activerVente?: boolean;
  maxReculRecherche?: number;

  // ─── Visuels épurés ───
  modeVisuel?: 'EPURE' | 'COMPLET' | string;
  afficherAimantsActifs?: boolean;
  afficherNidsDePoule?: boolean;
  couleurNidDePouleMaxOverlap?: string;    // Couleur dédiée au nid-de-poule précédé par le plus fort chevauchement (défaut: '#06B6D4')
  afficherSegmentSR?: boolean;
  afficherSegmentSL?: boolean;
  afficherSegmentTP?: boolean;
  afficherPointDoji?: boolean;
  dureeSegmentsCibles?: number;
  bullColor?: string;
  bearColor?: string;
}

/**
 * Segment contigu de faible chevauchement ("nid-de-poule") sur le trajet [Entrée -> TP]
 */
export interface NidDePouleTrajet {
  prixBas: number;
  prixHaut: number;
  nbPaliers: number;
  tailleRelativePourcent: number; // % de la route totale occupé par ce trou
  tauxMoyenLocal: number;
  scoreZoneAvant: number;         // Score de la zone solide juste avant le trou selon le mode choisi
  picOverlapZoneAvant: number;    // Pic de taux de chevauchement sur le tronçon solide juste avant
  masseOverlapZoneAvant: number;  // Cumul total de chevauchement sur le tronçon solide juste avant
  nbPaliersZoneAvant: number;     // Nombre de paliers solides immédiatement avant le trou
  estLieAuPlusHautChevauchement: boolean; // Vrai si c'est le nid-de-poule #1 lié au plus haut overlap avant lui
}

/**
 * Résultat de l'analyse adaptative de l'autoroute UOP vers un aimant de liquidité
 */
export interface AnalyseAutorouteNidsDePoule {
  estValide: boolean;
  motifRejet?: string;
  totalPaliersRoute: number;
  nbPaliersEnTrou: number;
  tauxMoyenChevauchement: number;
  pourcentageTotalTrous: number;
  plusGrandTrouContiguPourcent: number;
  toleranceMaxTrouTotalPourcent: number;
  toleranceMaxTrouContiguPourcent: number;
  seuilTauxMoyenAdapte: number;
  modeScoreZoneAvant: ModeScoreZoneAvantNidDePoule;
  indexNidDePoulePrioritaire: number; // Index dans nidsDePoule du trou prioritaire (-1 si aucun)
  nidsDePoule: NidDePouleTrajet[];
}

/**
 * Aimant de liquidité actif détecté à l'instant présent (dernière bougie)
 */
export interface AimantLiquiditeActif {
  direction: 'ACHAT' | 'VENTE';
  prixCible: number;
  zone: ZoneShved;
  scoreLiquidite: number;
  nbRetestsValides: number;
  analyseAutoroute: AnalyseAutorouteNidsDePoule;
}

/**
 * Setup complet validé par l'Orchestrateur Aimant TP
 */
export interface SetupAimantTP {
  id: string;
  type: 'ACHAT' | 'VENTE';
  indexDoji: number;
  tempsDoji: number | string;
  prixEntree: number;
  prixSL: number;
  prixTP: number;
  distanceSL: number;
  distanceTP: number;
  ratioRR: number;
  scoreLiquiditeCible: number;
  nbRetestsCible: number;
  zoneCibleTP: ZoneShved;
  analyseAutoroute: AnalyseAutorouteNidsDePoule;
  statut: StatutSetupAimantTP;
  estTermine: boolean;
  resultatTrade: ResultatTradeAimantTP;
  indexSortieTrade?: number;
  tempsSortieTrade?: number | string;
}

export interface ResultatOrchestrateurAimantTP {
  setups: SetupAimantTP[];
  aimantsActifsCourants: AimantLiquiditeActif[];
  primitives: VisualPrimitives;
  statistiques: {
    totalDetectes: number;
    totalConfirmes: number;
    totalActifs: number;
    totalTPTouches: number;
    totalSLTouches: number;
    totalAnnules: number;
    totalEnCours: number;
    totalAchatsConfirmes: number;
    totalVentesConfirmees: number;
    ratioMoyenRR: number;
    tauxReussiteTP: number;
    scoreMoyenLiquiditeTP: number;
  };
}

// ─── 🧲 PRIORITÉ 1 : Validation d'Intégrité & Score de Liquidité de l'Aimant ───

/**
 * Vérifie si un niveau Shved (Support ou Résistance) est encore INTACT
 * (non cassé en clôture) jusqu'à l'index d'observation fourni.
 * Cela garantit zéro fuite vers le futur lors des tests historiques.
 *
 * Exemple :
 * const intact = estSRIntactJusquaIndex(zoneResistance, bougies, 150);
 */
export function estSRIntactJusquaIndex(
  zone: ZoneShved,
  bougies: Bougie[],
  indexHorizon: number
): boolean {
  if (!bougies || bougies.length === 0) return false;
  if (zone.indexOrigine === undefined || zone.indexOrigine > indexHorizon) {
    return false;
  }

  const finVerification = Math.min(indexHorizon, bougies.length - 1);

  // On balaye strictement de la bougie suivant la création de la zone jusqu'à l'horizon
  for (let i = zone.indexOrigine + 1; i <= finVerification; i++) {
    const b = bougies[i];
    if (!b) continue;

    // Une résistance est cassée si une bougie clôture au-dessus de son plafond
    if (zone.type === 'RESISTANCE' && b.close > zone.prixHaut) {
      return false;
    }

    // Un support est cassé si une bougie clôture sous son plancher
    if (zone.type === 'SUPPORT' && b.close < zone.prixBas) {
      return false;
    }
  }

  return true;
}

/**
 * Calcule un score objectif de liquidité (0..100) pour une zone S/R intacte :
 * - Force Shved intrinsèque (max 30 pts)
 * - Vrais retests avec collines intermédiaires (max 40 pts)
 * - Longévité / âge intact de la zone (max 20 pts)
 * - Bonus d'intégrité vierge avec au moins un vrai retest (max 10 pts)
 *
 * Exemple :
 * const { score, nbRetestsValides } = calculerScoreLiquiditeAimant(zone, bougies, 200, 0.0012);
 */
export function calculerScoreLiquiditeAimant(
  zone: ZoneShved,
  bougies: Bougie[],
  indexHorizon: number,
  tailleMoyenneBougie?: number
): { score: number; nbRetestsValides: number } {
  const indexDebut = Math.max(0, zone.indexOrigine ?? 0);
  const fin = Math.min(indexHorizon, bougies.length - 1);

  // 1️⃣ Score de force structurelle Shved (max 30 pts)
  const pointsForce =
    zone.force === 'PROVEN'
      ? 30
      : zone.force === 'VERIFIED'
        ? 22
        : zone.force === 'UNTESTED'
          ? 12
          : 5;

  // 2️⃣ Vrais retests avec formation de collines entre contacts (max 40 pts)
  const analyseRetests = analyserRetestsAvecCollines(
    zone,
    bougies,
    indexDebut,
    fin,
    tailleMoyenneBougie
  );
  const nbRetestsValides = analyseRetests.collinesRetests.length;
  const pointsRetests = Math.min(40, nbRetestsValides * 10);

  // 3️⃣ Longévité du niveau intact sans cassure (max 20 pts sur 200 bougies)
  const ageBougies = Math.max(0, fin - indexDebut);
  const pointsAge = Math.min(20, Math.round(ageBougies / 10));

  // 4️⃣ Bonus supplémentaire si la zone attire activement des rebonds et reste intacte
  const bonusLiquidite = nbRetestsValides >= 1 ? 10 : 0;

  const scoreBrut = pointsForce + pointsRetests + pointsAge + bonusLiquidite;
  const score = Math.max(0, Math.min(100, scoreBrut));

  return { score, nbRetestsValides };
}

// ─── 🛣️ PRIORITÉ 2 : Analyse d'Autoroute UOP & Tolérance aux Nids-de-Poule ────

/**
 * Évalue la qualité du chevauchement UOP le long de la route [prixDepart -> prixCible]
 * et tolère les nids-de-poule n'importe où sur le trajet en proportion :
 *  1) de la taille totale du trajet (mesurée en nombre de paliers UOP traversés),
 *  2) du score de liquidité (0..100) du support ou de la résistance cible.
 *
 * Exemple :
 * const analyse = analyserAutorouteAvecNidsDePoule(paliersUOP, 1.0800, 1.0850, 90);
 * if (analyse.estValide) { console.log('Autoroute validée !'); }
 */
export function analyserAutorouteAvecNidsDePoule(
  paliersSuperposition: PalierSuperpositionVagues[],
  prixDepart: number,
  prixCible: number,
  scoreLiquiditeSR: number,
  options: {
    seuilTauxPalierAutoroute?: number;
    tauxMinMoyenBase?: number;
    baseMaxTrouTotalPourcent?: number;
    bonusMaxTrouTotalPourcent?: number;
    baseMaxTrouContiguPourcent?: number;
    bonusMaxTrouContiguPourcent?: number;
    attenuationSeuilMoyenMax?: number;
    modeScoreZoneAvantNidDePoule?: ModeScoreZoneAvantNidDePoule;
  } = {}
): AnalyseAutorouteNidsDePoule {
  const seuilTauxPalierAutoroute = Math.max(0.1, options.seuilTauxPalierAutoroute ?? 1.5);
  const tauxMinMoyenBase = Math.max(0.2, options.tauxMinMoyenBase ?? 1.5);
  const baseMaxTrouTotalPourcent = Math.max(0, options.baseMaxTrouTotalPourcent ?? 15);
  const bonusMaxTrouTotalPourcent = Math.max(0, options.bonusMaxTrouTotalPourcent ?? 35);
  const baseMaxTrouContiguPourcent = Math.max(0, options.baseMaxTrouContiguPourcent ?? 10);
  const bonusMaxTrouContiguPourcent = Math.max(0, options.bonusMaxTrouContiguPourcent ?? 25);
  const attenuationSeuilMoyenMax = Math.max(0, Math.min(0.75, options.attenuationSeuilMoyenMax ?? 0.35));
  const modeScoreZoneAvant: ModeScoreZoneAvantNidDePoule =
    options.modeScoreZoneAvantNidDePoule === 'MASSE_TOTALE' ? 'MASSE_TOTALE' : 'INTENSITE';

  // Calcul des seuils adaptatifs proportionnels à la liquidité de l'aimant (0..1)
  const facteurLiquidite = Math.max(0, Math.min(1, scoreLiquiditeSR / 100));
  const toleranceMaxTrouTotalPourcent = Number(
    (baseMaxTrouTotalPourcent + bonusMaxTrouTotalPourcent * facteurLiquidite).toFixed(2)
  );
  const toleranceMaxTrouContiguPourcent = Number(
    (baseMaxTrouContiguPourcent + bonusMaxTrouContiguPourcent * facteurLiquidite).toFixed(2)
  );
  const seuilTauxMoyenAdapte = Number(
    Math.max(0.5, tauxMinMoyenBase * (1 - attenuationSeuilMoyenMax * facteurLiquidite)).toFixed(2)
  );

  const prixBasRoute = Math.min(prixDepart, prixCible);
  const prixHautRoute = Math.max(prixDepart, prixCible);
  const estTrajetHaussier = prixCible >= prixDepart;

  // Filtrage des paliers dans le couloir du trajet, triés dans le SENS RÉEL du mouvement (Entrée ➔ TP)
  // Ainsi, en Achat comme en Vente, la "zone avant" correspond toujours au tronçon précédant l'entrée du trou.
  const paliersRoute = (paliersSuperposition || [])
    .filter((p) => p.prix >= prixBasRoute && p.prix <= prixHautRoute)
    .sort((a, b) => (estTrajetHaussier ? a.prix - b.prix : b.prix - a.prix));

  if (paliersRoute.length === 0) {
    return {
      estValide: false,
      motifRejet: 'Aucun palier UOP présent sur le trajet vers la cible',
      totalPaliersRoute: 0,
      nbPaliersEnTrou: 0,
      tauxMoyenChevauchement: 0,
      pourcentageTotalTrous: 100,
      plusGrandTrouContiguPourcent: 100,
      toleranceMaxTrouTotalPourcent,
      toleranceMaxTrouContiguPourcent,
      seuilTauxMoyenAdapte,
      modeScoreZoneAvant,
      indexNidDePoulePrioritaire: -1,
      nidsDePoule: [],
    };
  }

  // Estimation de la demi-hauteur d'un palier pour dessiner proprement les boîtes de nids-de-poule
  let demiPasPalier = 0;
  if (paliersRoute.length >= 2) {
    demiPasPalier = Math.abs(paliersRoute[1].prix - paliersRoute[0].prix) / 2;
  }

  // Balayage linéaire dans le sens [Entrée ➔ TP] pour mesurer les trous et la force du tronçon solide juste avant
  let sommeTaux = 0;
  let nbPaliersEnTrou = 0;
  let maxTrouContiguPaliers = 0;
  const nidsDePoule: NidDePouleTrajet[] = [];

  let debutTrouIndex = -1;
  let sommeTauxTrou = 0;

  // Suivi du tronçon solide en cours (juste avant un éventuel nid-de-poule)
  let tronconAvantNbPaliers = 0;
  let tronconAvantSommeTaux = 0;
  let tronconAvantPicTaux = 0;

  // Instantané figé au moment où le prix entre dans le nid-de-poule
  let avantNbSnapshot = 0;
  let avantSommeSnapshot = 0;
  let avantPicSnapshot = 0;

  const totalPaliersRoute = paliersRoute.length;

  const enregistrerNidDePoule = (idxDebut: number, idxFin: number, nbPaliersTrou: number) => {
    const prixA = paliersRoute[idxDebut].prix;
    const prixB = paliersRoute[idxFin].prix;
    const picArrondi = Number(avantPicSnapshot.toFixed(2));
    const masseArrondie = Number(avantSommeSnapshot.toFixed(2));
    const scoreZoneAvant =
      modeScoreZoneAvant === 'MASSE_TOTALE' ? masseArrondie : picArrondi;

    nidsDePoule.push({
      prixBas: Math.min(prixA, prixB) - demiPasPalier,
      prixHaut: Math.max(prixA, prixB) + demiPasPalier,
      nbPaliers: nbPaliersTrou,
      tailleRelativePourcent: Number(((nbPaliersTrou / totalPaliersRoute) * 100).toFixed(1)),
      tauxMoyenLocal: Number((sommeTauxTrou / nbPaliersTrou).toFixed(2)),
      scoreZoneAvant,
      picOverlapZoneAvant: picArrondi,
      masseOverlapZoneAvant: masseArrondie,
      nbPaliersZoneAvant: avantNbSnapshot,
      estLieAuPlusHautChevauchement: false,
    });
  };

  for (let i = 0; i < totalPaliersRoute; i++) {
    const palier = paliersRoute[i];
    sommeTaux += palier.tauxMoyenBougies;

    const estNidDePoule = palier.tauxMoyenBougies < seuilTauxPalierAutoroute;

    if (estNidDePoule) {
      nbPaliersEnTrou++;
      if (debutTrouIndex === -1) {
        // Entrée dans un trou : on fige le profil du bloc de chevauchement juste avant
        debutTrouIndex = i;
        sommeTauxTrou = palier.tauxMoyenBougies;
        avantNbSnapshot = tronconAvantNbPaliers;
        avantSommeSnapshot = tronconAvantSommeTaux;
        avantPicSnapshot = tronconAvantPicTaux;
      } else {
        sommeTauxTrou += palier.tauxMoyenBougies;
      }
    } else {
      if (debutTrouIndex !== -1) {
        // Fermeture du nid-de-poule dès qu'on retrouve un palier solide
        const nbPaliersTrou = i - debutTrouIndex;
        maxTrouContiguPaliers = Math.max(maxTrouContiguPaliers, nbPaliersTrou);
        enregistrerNidDePoule(debutTrouIndex, i - 1, nbPaliersTrou);

        debutTrouIndex = -1;
        sommeTauxTrou = 0;
        // Ce palier solide démarre un nouveau tronçon avant le prochain nid-de-poule
        tronconAvantNbPaliers = 1;
        tronconAvantSommeTaux = palier.tauxMoyenBougies;
        tronconAvantPicTaux = palier.tauxMoyenBougies;
      } else {
        tronconAvantNbPaliers++;
        tronconAvantSommeTaux += palier.tauxMoyenBougies;
        tronconAvantPicTaux = Math.max(tronconAvantPicTaux, palier.tauxMoyenBougies);
      }
    }
  }

  // Clôture si la route se termine dans un nid-de-poule
  if (debutTrouIndex !== -1) {
    const nbPaliersTrou = totalPaliersRoute - debutTrouIndex;
    maxTrouContiguPaliers = Math.max(maxTrouContiguPaliers, nbPaliersTrou);
    enregistrerNidDePoule(debutTrouIndex, totalPaliersRoute - 1, nbPaliersTrou);
  }

  // Identification du nid-de-poule prioritaire : celui précédé par la plus forte zone de chevauchement
  let indexNidDePoulePrioritaire = -1;
  let meilleurScoreZoneAvant = 0;
  for (let i = 0; i < nidsDePoule.length; i++) {
    if (nidsDePoule[i].scoreZoneAvant > meilleurScoreZoneAvant) {
      meilleurScoreZoneAvant = nidsDePoule[i].scoreZoneAvant;
      indexNidDePoulePrioritaire = i;
    }
  }
  if (indexNidDePoulePrioritaire !== -1) {
    nidsDePoule[indexNidDePoulePrioritaire].estLieAuPlusHautChevauchement = true;
  }

  const tauxMoyenChevauchement = Number((sommeTaux / totalPaliersRoute).toFixed(2));
  const pourcentageTotalTrous = Number(((nbPaliersEnTrou / totalPaliersRoute) * 100).toFixed(1));
  const plusGrandTrouContiguPourcent = Number(
    ((maxTrouContiguPaliers / totalPaliersRoute) * 100).toFixed(1)
  );

  // Vérification des 3 critères adaptatifs (proportion total, plus grand trou contigu, moyenne)
  let motifRejet: string | undefined;

  if (pourcentageTotalTrous > toleranceMaxTrouTotalPourcent) {
    motifRejet = `Trop de nids-de-poule (${pourcentageTotalTrous}% > max toléré ${toleranceMaxTrouTotalPourcent}%)`;
  } else if (plusGrandTrouContiguPourcent > toleranceMaxTrouContiguPourcent) {
    motifRejet = `Un nid-de-poule est trop large (${plusGrandTrouContiguPourcent}% > max toléré ${toleranceMaxTrouContiguPourcent}%)`;
  } else if (tauxMoyenChevauchement < seuilTauxMoyenAdapte) {
    motifRejet = `Chevauchement moyen insuffisant (${tauxMoyenChevauchement} < seuil adapté ${seuilTauxMoyenAdapte})`;
  }

  return {
    estValide: motifRejet === undefined,
    motifRejet,
    totalPaliersRoute,
    nbPaliersEnTrou,
    tauxMoyenChevauchement,
    pourcentageTotalTrous,
    plusGrandTrouContiguPourcent,
    toleranceMaxTrouTotalPourcent,
    toleranceMaxTrouContiguPourcent,
    seuilTauxMoyenAdapte,
    modeScoreZoneAvant,
    indexNidDePoulePrioritaire,
    nidsDePoule,
  };
}

// ─── 🔍 Sélection du Meilleur Aimant TP & Autoroute à un Horizon Donné ───────

interface CandidatAimantValide {
  zone: ZoneShved;
  prixTP: number;
  scoreLiquidite: number;
  nbRetestsValides: number;
  analyseAutoroute: AnalyseAutorouteNidsDePoule;
  distancePrix: number;
}

/**
 * Cherche toutes les zones S/R intactes dans la direction du trade et retient
 * celle qui possède la plus forte liquidité tout en ayant une autoroute valide.
 */
function trouverMeilleurAimantTP(params: {
  estAchat: boolean;
  prixEntree: number;
  prixSL?: number;
  minRatioRR: number;
  distanceMinTP: number;
  scoreMinLiquiditeAimant: number;
  zonesShved: ZoneShved[];
  bougies: Bougie[];
  indexHorizon: number;
  tailleMoyenneBougie: number;
  paliersSuperposition: PalierSuperpositionVagues[];
  optionsAutoroute: Parameters<typeof analyserAutorouteAvecNidsDePoule>[4];
}): CandidatAimantValide | null {
  const {
    estAchat,
    prixEntree,
    prixSL,
    minRatioRR,
    distanceMinTP,
    scoreMinLiquiditeAimant,
    zonesShved,
    bougies,
    indexHorizon,
    tailleMoyenneBougie,
    paliersSuperposition,
    optionsAutoroute,
  } = params;

  const typeCible = estAchat ? 'RESISTANCE' : 'SUPPORT';
  const distanceSL = prixSL !== undefined ? Math.max(0.00001, Math.abs(prixEntree - prixSL)) : 0;

  // 1️⃣ Filtrage de Priorité 1 : zones intactes du bon côté du prix avec assez de distance
  const candidatsScores: Array<{
    zone: ZoneShved;
    prixTP: number;
    scoreLiquidite: number;
    nbRetestsValides: number;
    distancePrix: number;
  }> = [];

  for (const zone of zonesShved) {
    if (zone.type !== typeCible) continue;

    // On place le TP sur le bord d'entrée de la zone pour maximiser la probabilité de touche
    const prixTP = estAchat ? zone.prixBas : zone.prixHaut;
    const distancePrix = estAchat ? prixTP - prixEntree : prixEntree - prixTP;

    if (distancePrix < distanceMinTP) continue;
    if (distanceSL > 0 && distancePrix / distanceSL < minRatioRR) continue;

    // Vérification stricte de l'intégrité jusqu'à l'horizon du setup (zéro fuite future)
    if (!estSRIntactJusquaIndex(zone, bougies, indexHorizon)) continue;

    const { score, nbRetestsValides } = calculerScoreLiquiditeAimant(
      zone,
      bougies,
      indexHorizon,
      tailleMoyenneBougie
    );

    if (score < scoreMinLiquiditeAimant) continue;

    candidatsScores.push({
      zone,
      prixTP,
      scoreLiquidite: score,
      nbRetestsValides,
      distancePrix,
    });
  }

  if (candidatsScores.length === 0) return null;

  // On classe d'abord par plus forte liquidité, puis par proximité du prix
  candidatsScores.sort((a, b) => {
    if (b.scoreLiquidite !== a.scoreLiquidite) {
      return b.scoreLiquidite - a.scoreLiquidite;
    }
    return a.distancePrix - b.distancePrix;
  });

  // 2️⃣ Priorité 2 : test de l'autoroute UOP avec tolérance proportionnelle aux nids-de-poule
  for (const candidat of candidatsScores) {
    const analyse = analyserAutorouteAvecNidsDePoule(
      paliersSuperposition,
      prixEntree,
      candidat.prixTP,
      candidat.scoreLiquidite,
      optionsAutoroute
    );

    if (analyse.estValide) {
      return {
        ...candidat,
        analyseAutoroute: analyse,
      };
    }
  }

  return null;
}

/**
 * Convertit une couleur hexadécimale (#RRGGBB) en RGBA translucide pour remplir
 * proprement les rectangles sur le graphique.
 *
 * Exemple : hexVersRgba('#06B6D4', 0.28) // "rgba(6, 182, 212, 0.28)"
 */
function hexVersRgba(hex: string, alpha: number): string {
  const propre = hex.replace('#', '').trim();
  if (propre.length !== 6) {
    return `rgba(6, 182, 212, ${alpha})`;
  }
  const r = parseInt(propre.slice(0, 2), 16);
  const g = parseInt(propre.slice(2, 4), 16);
  const b = parseInt(propre.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(6, 182, 212, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// ─── 🎬 Moteur Principal de l'Orchestrateur Aimant TP (V2) ───────────────────

/**
 * Exécute l'Orchestrateur SMC V2 (Aimant TP Intact -> Autoroute Adaptative -> Doji + Range 3 bougies).
 *
 * Exemple :
 * const resultat = calculerOrchestrateurAimantTP(bougies, {
 *   timeframeSource: 'M15',
 *   nbBougiesConfirmation: 3,
 *   scoreMinLiquiditeAimant: 30,
 * });
 */
export function calculerOrchestrateurAimantTP(
  bougies: Bougie[],
  parametres: ParametresOrchestrateurAimantTP = {}
): ResultatOrchestrateurAimantTP {
  const labels: VisualLabel[] = [];
  const lignes: VisualLine[] = [];
  const boites: VisualBox[] = [];
  const points: VisualPoint[] = [];

  const statsVides = {
    totalDetectes: 0,
    totalConfirmes: 0,
    totalActifs: 0,
    totalTPTouches: 0,
    totalSLTouches: 0,
    totalAnnules: 0,
    totalEnCours: 0,
    totalAchatsConfirmes: 0,
    totalVentesConfirmees: 0,
    ratioMoyenRR: 0,
    tauxReussiteTP: 0,
    scoreMoyenLiquiditeTP: 0,
  };

  if (!bougies || bougies.length < 30) {
    return {
      setups: [],
      aimantsActifsCourants: [],
      primitives: { labels, lignes, boites, points },
      statistiques: statsVides,
    };
  }

  // 1️⃣ Lecture propre des variables externes
  const scoreMinLiquiditeAimant = Math.max(0, Math.min(100, Number(parametres.scoreMinLiquiditeAimant ?? 25)));
  const minRatioRR = Math.max(0.2, Number(parametres.minRatioRR ?? 1.0));
  const distanceMinTPATR = Math.max(0.1, Number(parametres.distanceMinTPATR ?? 0.5));
  const lookbackShved = Math.max(500, Number(parametres.maxLookbackBars ?? bougies.length));

  const zigzagDepth = Math.max(1, Math.min(12, Math.round(Number(parametres.zigzagDepth ?? 4))));
  const nbVaguesSuperposees = Math.max(2, Math.min(20, Math.round(Number(parametres.nbVaguesSuperposees ?? 10))));
  const typeChevauchementUOP: TypeChevauchementUOP = parametres.typeChevauchementUOP ?? 'CORPS_ET_MECHES';
  const poidsCorps = Number(parametres.poidsCorpsUOP ?? 1.0);
  const poidsMeche = Number(parametres.poidsMecheUOP ?? 1.0);

  const optionsAutoroute = {
    seuilTauxPalierAutoroute: Number(parametres.seuilTauxPalierAutoroute ?? 1.5),
    tauxMinMoyenBase: Number(parametres.tauxMinMoyenBase ?? 1.5),
    baseMaxTrouTotalPourcent: Number(parametres.baseMaxTrouTotalPourcent ?? 15),
    bonusMaxTrouTotalPourcent: Number(parametres.bonusMaxTrouTotalPourcent ?? 35),
    baseMaxTrouContiguPourcent: Number(parametres.baseMaxTrouContiguPourcent ?? 10),
    bonusMaxTrouContiguPourcent: Number(parametres.bonusMaxTrouContiguPourcent ?? 25),
    attenuationSeuilMoyenMax: Number(parametres.attenuationSeuilMoyenMax ?? 0.35),
    modeScoreZoneAvantNidDePoule:
      parametres.modeScoreZoneAvantNidDePoule === 'MASSE_TOTALE'
        ? ('MASSE_TOTALE' as const)
        : ('INTENSITE' as const),
  };

  const nbBougiesConfirmation = Math.max(1, Math.min(10, Math.round(Number(parametres.nbBougiesConfirmation ?? 3))));
  const bornerRangeConfirmation = Boolean(parametres.bornerRangeConfirmation ?? false);
  const multiplicateurAmplitudeBorneRange = Math.max(0.5, Number(parametres.multiplicateurAmplitudeBorneRange ?? 1.5));
  const afficherSetupsAnnules = Boolean(parametres.afficherSetupsAnnules ?? false);
  const masquerSetupsTermines = parametres.masquerSetupsTermines !== false;

  const modeVisuel = parametres.modeVisuel || 'EPURE';
  const afficherAimantsActifs = parametres.afficherAimantsActifs !== false;
  const afficherNidsDePoule = parametres.afficherNidsDePoule !== false;
  const couleurNidDePouleMaxOverlap = parametres.couleurNidDePouleMaxOverlap || '#06B6D4';
  const afficherSegmentSR = parametres.afficherSegmentSR !== false;
  const afficherSegmentSL = parametres.afficherSegmentSL !== false;
  const afficherSegmentTP = parametres.afficherSegmentTP !== false;
  const afficherPointDoji = parametres.afficherPointDoji !== false;
  const dureeSegmentsCibles = Math.max(1, Number(parametres.dureeSegmentsCibles ?? nbBougiesConfirmation));
  const bullColor = parametres.bullColor || '#00E676';
  const bearColor = parametres.bearColor || '#F23645';

  // 2️⃣ Extraction de toutes les zones Shved (sans supprimer les cassées pour tester l'historique sans biais)
  const resultatShved = calculerShvedSupplyDemand(bougies, {
    timeframeSource: parametres.timeframeSource || 'M15',
    donneesM1: parametres.donneesM1,
    chartTimeframe: parametres.chartTimeframe,
    supprimerZonesCassees: false,
    afficherNonRetestees: true,
    afficherFaibles: true,
    minRetests: 0,
    maxLookbackBars: lookbackShved,
    afficherZones: false,
    afficherLignes: false,
    afficherEtiquettes: false,
  });
  const toutesLesZonesShved: ZoneShved[] = [
    ...resultatShved.supports,
    ...resultatShved.resistances,
  ];

  // Cache UOP par horizon de bougies pour éviter des recalculs redondants
  const cacheUOPParHorizon = new Map<number, ResultatUOP>();
  const obtenirUOPJusquaHorizon = (horizon: number): ResultatUOP => {
    const horizonBorne = Math.max(10, Math.min(bougies.length - 1, horizon));
    const enCache = cacheUOPParHorizon.get(horizonBorne);
    if (enCache) return enCache;

    const bougiesHorizon =
      horizonBorne >= bougies.length - 1 ? bougies : bougies.slice(0, horizonBorne + 1);

    const uop = calculerUnmitigatedOverlapProfile(bougiesHorizon, {
      zigzagDepth,
      zigzagBackstep: zigzagDepth <= 3 ? 1 : 2,
      nbVaguesSuperposees,
      seuilBougiesBleuFonce: nbVaguesSuperposees <= 2 ? 2 : 3,
      typeChevauchementUOP,
      poidsCorps,
      poidsMeche,
      inclureVagueCourante: true,
      afficherTPOptimaux: false,
      afficherZigZag: false,
      afficherBarresProfil: false,
      afficherProlongation: false,
    });

    cacheUOPParHorizon.set(horizonBorne, uop);
    return uop;
  };

  // 3️⃣ Détection des signaux Doji existants (Priorité 3 laissée intacte comme demandé)
  const signauxDojis: SignalDojiAvecPlage[] = detecterDojisAvecPlage(bougies, parametres);

  const setups: SetupAimantTP[] = [];
  let totalDetectes = 0;
  let totalConfirmes = 0;
  let totalActifs = 0;
  let totalTPTouches = 0;
  let totalSLTouches = 0;
  let totalAnnules = 0;
  let totalEnCours = 0;
  let totalAchatsConfirmes = 0;
  let totalVentesConfirmees = 0;
  let sommeRRConfirmes = 0;
  let sommeScoreLiquidite = 0;

  // 4️⃣ Pour chaque Doji : cherche d'abord Aimant S/R Intact + Autoroute UOP, puis vérifie Range 3 bougies
  for (const doji of signauxDojis) {
    const estAchat = doji.type === 'ACHAT';
    const indexDoji = doji.indexBougie;
    const prixEntree = doji.close2;
    const prixSL = doji.prixExtreme;
    const distanceSL = Math.max(0.00001, Math.abs(prixEntree - prixSL));
    const distanceMinTP = Math.max(distanceSL * minRatioRR, doji.moyenneHauteur * distanceMinTPATR);

    // On verrouille l'analyse sur les bougies connues jusqu'à la fin de la fenêtre de confirmation
    const indexHorizonConfirmation = Math.min(indexDoji + nbBougiesConfirmation, bougies.length - 1);
    const uopHorizon = obtenirUOPJusquaHorizon(indexHorizonConfirmation);

    const meilleurAimant = trouverMeilleurAimantTP({
      estAchat,
      prixEntree,
      prixSL,
      minRatioRR,
      distanceMinTP,
      scoreMinLiquiditeAimant,
      zonesShved: toutesLesZonesShved,
      bougies,
      indexHorizon: indexHorizonConfirmation,
      tailleMoyenneBougie: doji.moyenneHauteur,
      paliersSuperposition: uopHorizon.paliersSuperposition || [],
      optionsAutoroute,
    });

    // Sans aimant S/R intact ni autoroute valide (même avec tolérance aux trous), pas de setup
    if (!meilleurAimant) {
      continue;
    }

    const prixTP = meilleurAimant.prixTP;
    const distanceTP = Math.abs(prixTP - prixEntree);
    const ratioRR = Number((distanceTP / distanceSL).toFixed(2));
    totalDetectes++;

    // Vérification du range des N bougies suivant le Doji (sans toucher le SL)
    const bougieDoji = bougies[indexDoji];
    const amplitudeDoji = bougieDoji ? Math.max(distanceSL, bougieDoji.high - bougieDoji.low) : distanceSL;
    const borneRange = estAchat
      ? prixEntree + amplitudeDoji * multiplicateurAmplitudeBorneRange
      : prixEntree - amplitudeDoji * multiplicateurAmplitudeBorneRange;

    let statut: StatutSetupAimantTP = 'CONFIRME';
    let bougiesObservees = 0;
    const indexFinConfirmation = Math.min(indexDoji + nbBougiesConfirmation, bougies.length - 1);

    for (let k = indexDoji + 1; k <= indexFinConfirmation; k++) {
      bougiesObservees++;
      const b = bougies[k];
      if (!b) continue;

      const casseSL = estAchat ? b.low <= prixSL : b.high >= prixSL;
      const depasseBorne =
        bornerRangeConfirmation &&
        (estAchat ? b.close > borneRange : b.close < borneRange);

      if (casseSL || depasseBorne) {
        statut = 'ANNULE';
        break;
      }
    }

    if (statut !== 'ANNULE' && bougiesObservees < nbBougiesConfirmation) {
      statut = 'EN_COURS';
    }

    if (statut === 'CONFIRME') {
      totalConfirmes++;
      sommeRRConfirmes += ratioRR;
      sommeScoreLiquidite += meilleurAimant.scoreLiquidite;
      if (estAchat) totalAchatsConfirmes++;
      else totalVentesConfirmees++;
    } else if (statut === 'ANNULE') {
      totalAnnules++;
    } else {
      totalEnCours++;
    }

    // Suivi post-confirmation (TP vs SL touché)
    let estTermine = false;
    let resultatTrade: ResultatTradeAimantTP = 'EN_COURS';
    let indexSortieTrade: number | undefined;
    let tempsSortieTrade: number | string | undefined;

    if (statut === 'CONFIRME') {
      for (let k = indexDoji + nbBougiesConfirmation + 1; k < bougies.length; k++) {
        const b = bougies[k];
        if (!b) continue;

        const tpTouche = estAchat ? b.high >= prixTP : b.low <= prixTP;
        const slTouche = estAchat ? b.low <= prixSL : b.high >= prixSL;

        if (tpTouche || slTouche) {
          estTermine = true;
          resultatTrade = tpTouche ? 'TP_TOUCHE' : 'SL_TOUCHE';
          indexSortieTrade = k;
          tempsSortieTrade = b.time;
          break;
        }
      }

      if (estTermine) {
        if (resultatTrade === 'TP_TOUCHE') totalTPTouches++;
        else totalSLTouches++;
      } else {
        totalActifs++;
      }
    }

    const setup: SetupAimantTP = {
      id: `aimant-tp-${doji.type}-${indexDoji}`,
      type: doji.type,
      indexDoji,
      tempsDoji: doji.temps,
      prixEntree,
      prixSL,
      prixTP,
      distanceSL,
      distanceTP,
      ratioRR,
      scoreLiquiditeCible: meilleurAimant.scoreLiquidite,
      nbRetestsCible: meilleurAimant.nbRetestsValides,
      zoneCibleTP: meilleurAimant.zone,
      analyseAutoroute: meilleurAimant.analyseAutoroute,
      statut,
      estTermine,
      resultatTrade,
      indexSortieTrade,
      tempsSortieTrade,
    };

    setups.push(setup);

    // Filtrage visuel : on n'encombre pas le graphique avec les annulés/terminés si masqués
    if (statut === 'ANNULE' && !afficherSetupsAnnules) continue;
    if (masquerSetupsTermines && estTermine) continue;

    const couleurSetup = estAchat ? bullColor : bearColor;
    const indexFinSegment = Math.min(bougies.length - 1, indexDoji + dureeSegmentsCibles);
    const tempsFinSegment = bougies[indexFinSegment]?.time ?? bougies[bougies.length - 1].time;

    if (afficherPointDoji) {
      points.push({
        id: `${setup.id}-pt`,
        prix: prixSL,
        date: doji.temps,
        couleur: couleurSetup,
        rayon: 4,
        style: 'plein',
      });
    }

    if (afficherSegmentSL) {
      lignes.push({
        id: `${setup.id}-sl`,
        prix: prixSL,
        dateDebut: doji.temps,
        dateFin: tempsFinSegment,
        couleur: '#EF4444',
        epaisseur: 1.5,
        style: 'solid',
        label: modeVisuel === 'COMPLET' ? 'SL' : undefined,
      });
    }

    if (afficherSegmentTP) {
      lignes.push({
        id: `${setup.id}-tp`,
        prix: prixTP,
        dateDebut: doji.temps,
        dateFin: tempsFinSegment,
        couleur: '#F59E0B',
        epaisseur: 2,
        style: 'dashed',
        label: `TP Aimant (${meilleurAimant.scoreLiquidite}/100 | R:R ${ratioRR})`,
      });
    }

    if (afficherSegmentSR) {
      lignes.push({
        id: `${setup.id}-sr`,
        prix: meilleurAimant.zone.prixMedian,
        dateDebut: meilleurAimant.zone.dateDebut,
        dateFin: bougies[bougies.length - 1].time,
        couleur: '#A855F7',
        epaisseur: 1.5,
        style: 'dotted',
        label: modeVisuel === 'COMPLET' ? `Cible ${meilleurAimant.zone.force} (${meilleurAimant.scoreLiquidite}pts)` : undefined,
      });
    }

    // Affichage optionnel des nids-de-poule tolérés grâce à la liquidité de l'aimant
    // Le nid-de-poule précédé par la plus grosse zone de chevauchement reçoit la couleur dédiée pour ressortir visuellement
    if (afficherNidsDePoule) {
      meilleurAimant.analyseAutoroute.nidsDePoule.forEach((trou, idxTrou) => {
        const estTrouPrioritaire = trou.estLieAuPlusHautChevauchement;
        boites.push({
          id: `${setup.id}-trou-${idxTrou}`,
          prixHaut: trou.prixHaut,
          prixBas: trou.prixBas,
          dateDebut: doji.temps,
          dateFin: tempsFinSegment,
          couleurFond: estTrouPrioritaire
            ? hexVersRgba(couleurNidDePouleMaxOverlap, 0.28)
            : 'rgba(249, 115, 22, 0.14)',
          couleurBordure: estTrouPrioritaire
            ? couleurNidDePouleMaxOverlap
            : 'rgba(249, 115, 22, 0.45)',
          label: modeVisuel === 'COMPLET'
            ? estTrouPrioritaire
              ? `🔥 Trou Max Overlap (${trou.tailleRelativePourcent}% | Avant ${trou.scoreZoneAvant})`
              : `Trou ${trou.tailleRelativePourcent}%`
            : undefined,
        });
      });
    }

    if (modeVisuel === 'COMPLET') {
      labels.push({
        id: `${setup.id}-lbl`,
        prix: estAchat ? prixSL : prixSL,
        date: doji.temps,
        texte: `${estAchat ? 'BUY' : 'SELL'} 🧲 ${meilleurAimant.scoreLiquidite}pts (Trous ${meilleurAimant.analyseAutoroute.pourcentageTotalTrous}%/${meilleurAimant.analyseAutoroute.toleranceMaxTrouTotalPourcent}%)`,
        couleur: '#FFFFFF',
        couleurFond: couleurSetup,
        position: estAchat ? 'below' : 'above',
      });
    }
  }

  // 5️⃣ Radar en direct sur la dernière bougie : affiche les aimants Achat / Vente actifs devant le prix
  const aimantsActifsCourants: AimantLiquiditeActif[] = [];
  const indexDerniere = bougies.length - 1;
  const bougieActuelle = bougies[indexDerniere];
  const uopCourant = obtenirUOPJusquaHorizon(indexDerniere);

  // Estimation simple de l'ATR local sur les 10 dernières bougies
  let sommeHauteurRecente = 0;
  const debutMoy = Math.max(0, bougies.length - 10);
  for (let i = debutMoy; i < bougies.length; i++) {
    sommeHauteurRecente += Math.max(0.00001, bougies[i].high - bougies[i].low);
  }
  const atrCourant = sommeHauteurRecente / Math.max(1, bougies.length - debutMoy);

  for (const direction of ['ACHAT', 'VENTE'] as const) {
    const estAchatDir = direction === 'ACHAT';
    const aimantDir = trouverMeilleurAimantTP({
      estAchat: estAchatDir,
      prixEntree: bougieActuelle.close,
      minRatioRR: 0,
      distanceMinTP: atrCourant * distanceMinTPATR,
      scoreMinLiquiditeAimant,
      zonesShved: toutesLesZonesShved,
      bougies,
      indexHorizon: indexDerniere,
      tailleMoyenneBougie: atrCourant,
      paliersSuperposition: uopCourant.paliersSuperposition || [],
      optionsAutoroute,
    });

    if (aimantDir) {
      aimantsActifsCourants.push({
        direction,
        prixCible: aimantDir.prixTP,
        zone: aimantDir.zone,
        scoreLiquidite: aimantDir.scoreLiquidite,
        nbRetestsValides: aimantDir.nbRetestsValides,
        analyseAutoroute: aimantDir.analyseAutoroute,
      });

      if (afficherAimantsActifs) {
        lignes.push({
          id: `radar-aimant-${direction}`,
          prix: aimantDir.prixTP,
          dateDebut: aimantDir.zone.dateDebut,
          dateFin: bougieActuelle.time,
          couleur: estAchatDir ? '#F59E0B' : '#A855F7',
          epaisseur: 2,
          style: 'dashed',
          label: `🧲 Aimant ${direction} (${aimantDir.scoreLiquidite}pts | Trous ${aimantDir.analyseAutoroute.pourcentageTotalTrous}%)`,
        });
      }
    }
  }

  const ratioMoyenRR = totalConfirmes > 0 ? Number((sommeRRConfirmes / totalConfirmes).toFixed(2)) : 0;
  const totalTermines = totalTPTouches + totalSLTouches;
  const tauxReussiteTP = totalTermines > 0 ? Number(((totalTPTouches / totalTermines) * 100).toFixed(1)) : 0;
  const scoreMoyenLiquiditeTP =
    totalConfirmes > 0 ? Number((sommeScoreLiquidite / totalConfirmes).toFixed(1)) : 0;

  return {
    setups,
    aimantsActifsCourants,
    primitives: { labels, lignes, boites, points },
    statistiques: {
      totalDetectes,
      totalConfirmes,
      totalActifs,
      totalTPTouches,
      totalSLTouches,
      totalAnnules,
      totalEnCours,
      totalAchatsConfirmes,
      totalVentesConfirmees,
      ratioMoyenRR,
      tauxReussiteTP,
      scoreMoyenLiquiditeTP,
    },
  };
}
