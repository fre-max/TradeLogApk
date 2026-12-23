import {
  calculerCompleteSetupVisualizer,
  calculerDetectionLiquidite,
  calculerDetectionLiquiditeEQ,
  calculerDetectionLiquiditeSRTL,
  calculerFractalLtfEntry,
  calculerMoneyManagementRules,
  calculerMtfConductor,
  calculerShvedSupplyDemand,
  calculerSweepSpringValidation,
  calculerUnmitigatedOverlapProfile,
} from '@/lib/bot/modules';
import type { IndicatorContext, IndicatorExecutionResult, IndicatorScript, VariableExterneDef, VisualPrimitives } from '@/types/indicatorScript';
import { calculerCandlestickPatterns } from './candlestickPatterns';
import { calculerFractalZigZag } from './fractalZigZag';
import { calculerLiquidationReintegration } from './liquidationReintegration';
import { calculerLiquidationSweepChevauchementExtremes } from './liquidationSweepChevauchementExtremes';
import { calculerLiquidationSweepChevauchementMultiVagues } from './liquidationSweepChevauchementMultiVagues';
import { calculerLiquidationSweepChevauchementVagueOpposee } from './liquidationSweepChevauchementVagueOpposee';
import { calculerLiquidationSweepCombo } from './liquidationSweepCombo';
import { calculerLiquidationSweepPointFigure } from './liquidationSweepPointFigure';
import { calculerLiquidationSweepShved } from './liquidationSweepShved';
import { calculerLuxAlgoSMC } from './luxAlgoSMC';
import { calculerMethodeACompression } from './methodeACompressionRatio';
import { calculerMethodeBOverlap } from './methodeBOverlapSurface';
import { calculerMethodeCSlice } from './methodeCSliceDensity';
import { calculerOverMitigationHighway } from './overMitigationHighway';
import { calculerProtectedSwings } from './protectedSwings';
import { calculerShvedBrokenSRMTF } from './shvedBrokenSRMTF';
import { calculerSweepNiveauShvedLePlusFort } from './sweepNiveauShvedLePlusFort';
import { calculerSandboxDojiShvedPlage } from './favoris/sandboxDojiShvedPlage';
import { calculerOrchestrateurSMC } from './favoris/orchestrateurSMC';
import { calculerOrchestrateurAimantTP } from './favoris/orchestrateurAimantTP';
import { calculerLiquidationReintegrationLTF } from './favoris/liquidationReintegrationLTF';
import { calculerOrderBlocksProtegesVagues } from './favoris/orderBlocksProtegesVagues';
import { calculerBot1MacroFractal } from './favoris/bot1MacroFractal';
import { calculerBot2PortefeuillePrix } from './favoris/bot2PortefeuillePrix';
import { calculerBot3LigneDepartUop } from './favoris/bot3LigneDepartUop';
import { calculerBot4AutorouteOvermitigee } from './favoris/bot4AutorouteOvermitigee';
import { calculerMiniBosSweepChoch } from './favoris/miniBosSweepChoch';
import { calculerCloturesHoraires } from './cloturesHoraires';
import { calculerUnmitigatedVolumeProfile } from './unmitigatedVolumeProfile';
import { calculerWyckoffPointAndFigure } from './wyckoffPointFigure';
import { calculerZigZag } from './zigzag';

// Clé de stockage local pour persister les indicateurs personnalisés sur le smartphone
const CLE_STORAGE_INDICATEURS = 'tradelog_indicator_scripts_v2';
const CLE_STORAGE_VERSION_INDICATEURS = 'tradelog_indicators_catalogue_version';
const CLE_STORAGE_INDICATEURS_SUPPRIMES = 'tradelog_indicators_deleted_ids';
const VERSION_CATALOGUE_INDICATEURS = '3.60.0';

/**
 * 5 indicateurs officiels et modulaires pré-installés par défaut.
 * Ces scripts peuvent être consultés, édités ou dupliqués directement dans l'application.
 */
export const INDICATEURS_PAR_DEFAUT: IndicatorScript[] = [
  {
    id: 'script-luxalgo-smc',
    nom: 'LuxAlgo Smart Money Concepts (SMC)',
    description: 'Cartographie complète SMC : Order Blocks mitigés/non-mitigés, cassures BOS / CHoCH, zones Premium/Discount et Equal Highs/Lows.',
    auteur: 'LuxAlgo / TradeLog',
    version: '2.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      swingLength: 20,
      internalLength: 5,
      maxOrderBlocks: 10,
      afficherCassures: true,
      afficherOrderBlocks: true,
      afficherZonesPD: true,
    },
    definitionsVariables: [
      {
        cle: 'swingLength',
        label: 'Longueur des Swings Majeurs',
        description: 'Nombre de bougies nécessaires pour valider un sommet ou un creux majeur',
        type: 'number',
        valeurParDefaut: 20,
        min: 5,
        max: 100,
        step: 1,
        groupe: 'Structure de Marché',
      },
      {
        cle: 'internalLength',
        label: 'Longueur Structure Interne',
        description: 'Sensibilité pour la sous-structure et les micro-cassures',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 50,
        step: 1,
        groupe: 'Structure de Marché',
      },
      {
        cle: 'maxOrderBlocks',
        label: "Nombre Max d'Order Blocks",
        description: 'Limite le nombre d\'Order Blocks affichés simultanément à l\'écran',
        type: 'number',
        valeurParDefaut: 10,
        min: 1,
        max: 30,
        step: 1,
        groupe: 'Zones Institutionnelles',
      },
      {
        cle: 'afficherCassures',
        label: 'Afficher les Cassures (BOS / CHoCH)',
        description: 'Trace les lignes horizontales des cassures de structure validées',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherOrderBlocks',
        label: 'Afficher les Boîtes Order Blocks',
        description: 'Colore les zones institutionnelles d\'achats et de ventes',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherZonesPD',
        label: 'Afficher Zones Premium & Discount',
        description: 'Délimite les 50% supérieurs (Premium) et inférieurs (Discount) du range',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : LuxAlgo Smart Money Concepts
 * Calcule la structure de marché (BOS/CHoCH), Order Blocks et zones Premium/Discount.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 10) {
      return { donnees: {}, primitives: {} };
    }

    // Appel au moteur SMC optimisé
    const smc = calculerLuxAlgoSMC(bougies, {
      swingLength: Number(parametres.swingLength || 20),
      internalLength: Number(parametres.internalLength || 5),
      maxOrderBlocks: Number(parametres.maxOrderBlocks || 10),
    });

    const boites = [];
    const lignes = [];
    const labels = [];

    // 1️⃣ Conversion des Order Blocks en primitives boîtes
    if (parametres.afficherOrderBlocks && smc.orderBlocks) {
      for (const ob of smc.orderBlocks) {
        const estBullish = ob.type === 'BULLISH';
        boites.push({
          id: 'ob-' + ob.indexDebut,
          prixHaut: ob.high,
          prixBas: ob.low,
          dateDebut: ob.tempsDebut,
          couleurFond: estBullish ? 'rgba(38, 166, 154, 0.22)' : 'rgba(239, 83, 80, 0.22)',
          couleurBordure: estBullish ? '#26a69a' : '#ef5350',
          label: (estBullish ? '+OB' : '-OB') + (ob.mitigated ? ' (Mitigé)' : ''),
        });
      }
    }

    // 2️⃣ Conversion des cassures de structure (BOS / CHoCH)
    if (parametres.afficherCassures && smc.cassures) {
      for (const c of smc.cassures) {
        const estBull = c.direction === 'BULLISH';
        lignes.push({
          id: 'cassure-' + c.indexCassure,
          prix: c.prixCassure,
          dateDebut: c.tempsPivot,
          dateFin: c.tempsCassure,
          couleur: estBull ? '#26a69a' : '#ef5350',
          style: c.type === 'CHoCH' ? 'dashed' : 'solid',
          label: c.type + (estBull ? ' ▲' : ' ▼'),
        });
      }
    }

    // Retour des données télémétriques pour les bots et des primitives pour le canvas
    return {
      donnees: smc,
      primitives: { boites, lignes, labels },
      typeSpecial: 'luxalgo-smc'
    };
  }
};`
  },
  {
    id: 'script-protected-swings',
    nom: 'Protected Swings (LuxAlgo)',
    description: 'Identifie les creux et sommets protégés, les balayages de liquidité (Sweeps) et les niveaux institutionnels clés.',
    auteur: 'LuxAlgo / TradeLog',
    version: '1.2.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      sweepSensitivity: 5,
      afficherLabels: true,
      afficherNiveaux: true,
    },
    definitionsVariables: [
      {
        cle: 'sweepSensitivity',
        label: 'Sensibilité des Balayages (Sweeps)',
        description: 'Marge de sensibilité en bougies pour détecter les mèches de liquidité',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 25,
        step: 1,
        groupe: 'Détection des Niveaux',
      },
      {
        cle: 'afficherLabels',
        label: 'Afficher les Badges Prot High/Low',
        description: 'Indique par du texte le prix des sommets et creux protégés',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherNiveaux',
        label: 'Afficher les Lignes Horizontales',
        description: 'Trace les niveaux de supports/résistances institutionnels protégés',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Protected Swings
 * Détecte les swings hauts/bas protégés et les sweeps de liquidité
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const resultat = calculerProtectedSwings(bougies, {
      sweepSensitivity: Number(parametres.sweepSensitivity || 5),
    });

    const lignes = [];
    const labels = [];

    // Niveaux Swing High protégés
    if (resultat.swingsHigh) {
      for (const sh of resultat.swingsHigh) {
        lignes.push({
          prix: sh.prix,
          dateDebut: sh.date,
          couleur: '#2962ff',
          style: 'solid',
          label: 'Prot High (' + sh.prix.toFixed(4) + ')'
        });
      }
    }

    // Niveaux Swing Low protégés
    if (resultat.swingsLow) {
      for (const sl of resultat.swingsLow) {
        lignes.push({
          prix: sl.prix,
          dateDebut: sl.date,
          couleur: '#ff9800',
          style: 'solid',
          label: 'Prot Low (' + sl.prix.toFixed(4) + ')'
        });
      }
    }

    return {
      donnees: resultat,
      primitives: { lignes, labels },
      typeSpecial: 'protected-swings'
    };
  }
};`
  },
  {
    id: 'script-zigzag-smc',
    nom: 'ZigZag Structure SMC',
    description: 'Décompose les vagues de marché avec étiquetage automatique des extrêmes structuraux (HH, HL, LH, LL).',
    auteur: 'TradeLog Quant',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      depth: 5,
      afficherLabels: true,
    },
    definitionsVariables: [
      {
        cle: 'depth',
        label: 'Profondeur des Vagues (Depth)',
        description: 'Nombre de bougies pour valider un pivot haut ou bas sans nouvel extrême',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 50,
        step: 1,
        groupe: 'Calcul de Structure',
      },
      {
        cle: 'afficherLabels',
        label: 'Afficher les Labels Structuraux (HH, HL, LH, LL)',
        description: 'Colore les sommets et creux pour identifier la tendance de marché',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : ZigZag Structure
 * Trace les segments de creux/sommets avec labels HH/HL/LH/LL
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const zigzag = calculerZigZag(bougies, {
      depth: Number(parametres.depth || 5),
      afficherLabelsSMC: true,
    });

    const lignes = [];
    const labels = [];

    if (zigzag.pivots && zigzag.pivots.length >= 2) {
      for (let i = 1; i < zigzag.pivots.length; i++) {
        const p1 = zigzag.pivots[i - 1];
        const p2 = zigzag.pivots[i];
        lignes.push({
          prix: p2.prix,
          dateDebut: p1.date,
          dateFin: p2.date,
          couleur: '#d1d4dc',
          style: 'solid',
        });

        if (p2.labelSMC) {
          labels.push({
            prix: p2.prix,
            date: p2.date,
            texte: p2.labelSMC,
            couleur: p2.type === 'high' ? '#ef5350' : '#26a69a',
            position: p2.type === 'high' ? 'above' : 'below',
          });
        }
      }
    }

    return {
      donnees: zigzag,
      primitives: { lignes, labels },
      typeSpecial: 'zigzag'
    };
  }
};`
  },
  {
    id: 'script-unmitigated-profile',
    nom: 'SMC Unmitigated Volume Profile',
    description: 'Profil de volume sur vagues ZigZag identifiant les POC et zones non encore retestées par le prix.',
    auteur: 'TradeLog SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      zigzagDepth: 8,
      maxVagues: 5,
    },
    definitionsVariables: [
      {
        cle: 'zigzagDepth',
        label: 'Profondeur de Vague ZigZag',
        description: 'Sensibilité du découpage des vagues de volume',
        type: 'number',
        valeurParDefaut: 8,
        min: 3,
        max: 40,
        step: 1,
        groupe: 'Paramètres du Profil',
      },
      {
        cle: 'maxVagues',
        label: 'Nombre de Vagues Analysées',
        description: 'Nombre de segments ZigZag récents pris en compte pour agréger les volumes',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 15,
        step: 1,
        groupe: 'Paramètres du Profil',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Unmitigated Volume Profile
 * Calcule les zones de liquidité non mitigées et les POC
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 10) return { donnees: {}, primitives: {} };

    const uvp = calculerUnmitigatedVolumeProfile(bougies, {
      zigzagDepth: Number(parametres.zigzagDepth || 8),
      maxVagues: Number(parametres.maxVagues || 5),
    });

    const lignes = [];
    const boites = [];

    // Lignes de POC (Point of Control) sur les vagues
    if (uvp.paliers) {
      for (const p of uvp.paliers) {
        lignes.push({
          prix: p.prix,
          dateDebut: bougies[Math.max(0, bougies.length - 80)].time,
          couleur: '#e91e63',
          style: 'solid',
          label: 'POC'
        });
      }
    }

    return {
      donnees: uvp,
      primitives: { boites, lignes },
      typeSpecial: 'unmitigated-profile'
    };
  }
};`
  },
  {
    id: 'script-fvg-imbalance',
    nom: 'Fair Value Gap (FVG) Simple',
    description: 'Détecteur d\'imbalance en 3 bougies. Modèle de script prêt à l\'emploi pour créer vos propres indicateurs personnalisés.',
    auteur: 'Exemple Modèle',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      couleurHaussiere: 'rgba(38, 166, 154, 0.25)',
      couleurBaissiere: 'rgba(239, 83, 80, 0.25)',
    },
    definitionsVariables: [
      {
        cle: 'couleurHaussiere',
        label: 'Couleur FVG Haussier',
        description: 'Couleur de remplissage pour les zones de déséquilibre acheteuses',
        type: 'string',
        valeurParDefaut: 'rgba(38, 166, 154, 0.25)',
        groupe: 'Style Visuel',
      },
      {
        cle: 'couleurBaissiere',
        label: 'Couleur FVG Baissier',
        description: 'Couleur de remplissage pour les zones de déséquilibre vendeuses',
        type: 'string',
        valeurParDefaut: 'rgba(239, 83, 80, 0.25)',
        groupe: 'Style Visuel',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Modèle de script : Détecteur FVG
 * Montre comment créer un indicateur personnalisé en 20 lignes de code !
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    const boites = [];

    if (!bougies || bougies.length < 3) return { donnees: {}, primitives: { boites } };

    // Parcours des bougies pour repérer les gaps entre bougie i-2 et i
    for (let i = 2; i < bougies.length; i++) {
      const b0 = bougies[i - 2];
      const b2 = bougies[i];

      // FVG Haussier (Achat)
      if (b2.low > b0.high) {
        boites.push({
          prixHaut: b2.low,
          prixBas: b0.high,
          dateDebut: b0.time,
          dateFin: b2.time,
          couleurFond: String(parametres.couleurHaussiere || 'rgba(38, 166, 154, 0.25)'),
          couleurBordure: '#26a69a',
          label: 'FVG +'
        });
      }
      // FVG Baissier (Vente)
      else if (b2.high < b0.low) {
        boites.push({
          prixHaut: b0.low,
          prixBas: b2.high,
          dateDebut: b0.time,
          dateFin: b2.time,
          couleurFond: String(parametres.couleurBaissiere || 'rgba(239, 83, 80, 0.25)'),
          couleurBordure: '#ef5350',
          label: 'FVG -'
        });
      }
    }

    return {
      donnees: { totalFVG: boites.length },
      primitives: { boites }
    };
  }
};`
  },
  {
    id: 'script-detection-liquidite',
    nom: 'Détection Liquidité (BSL / SSL)',
    description: 'Détecte les niveaux de liquidité BSL (sommets) et SSL (creux) via les pivots hauts/bas. Expose les zones où les stop-loss s\'accumulent.',
    auteur: 'Wyckoff Bot / TradeLog',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      sensibilitePivot: 5,
      maxLookbackBars: 1000,
      afficherLignes: true,
      afficherEtiquettes: true,
    },
    definitionsVariables: [
      {
        cle: 'sensibilitePivot',
        label: 'Sensibilité des Pivots',
        description: 'Nombre de bougies à gauche et à droite pour confirmer un pivot haut ou bas',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Paramètres de Détection',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Bougies Historiques Analysées',
        description: 'Nombre maximum de bougies en arrière à analyser',
        type: 'number',
        valeurParDefaut: 1000,
        min: 100,
        max: 5000,
        step: 100,
        groupe: 'Paramètres de Détection',
      },
      {
        cle: 'afficherLignes',
        label: 'Afficher les Lignes BSL / SSL',
        description: 'Trace les lignes horizontales prolongées des niveaux de liquidité',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherEtiquettes',
        label: 'Afficher les Étiquettes',
        description: 'Affiche les labels BSL (Acheteurs) et SSL (Vendeurs) sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Détection Liquidité (BSL / SSL)
 * Identifie les niveaux où la liquidité s'accumule (sommets BSL et creux SSL)
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const resultat = calculerDetectionLiquidite(bougies, {
      sensibilitePivot: Number(parametres.sensibilitePivot || 5),
      maxLookbackBars: Number(parametres.maxLookbackBars || 1000),
    });

    const lignes = [];
    const labels = [];

    // Tracé des lignes BSL (résistances / sommets de liquidité acheteuse)
    for (const n of resultat.niveaux) {
      if (n.type === 'BSL' && parametres.afficherLignes) {
        lignes.push({
          id: 'bsl-' + n.indexOrigine,
          prix: n.prix,
          dateDebut: n.tempsOrigine,
          dateFin: n.tempsFin,
          couleur: '#f23645',
          style: 'dashed',
          label: parametres.afficherEtiquettes ? 'BSL (Acheteurs)' : '',
        });
      }
      if (n.type === 'SSL' && parametres.afficherLignes) {
        lignes.push({
          id: 'ssl-' + n.indexOrigine,
          prix: n.prix,
          dateDebut: n.tempsOrigine,
          dateFin: n.tempsFin,
          couleur: '#089981',
          style: 'dashed',
          label: parametres.afficherEtiquettes ? 'SSL (Vendeurs)' : '',
        });
      }
    }

    return {
      donnees: resultat,
      primitives: { lignes, labels },
      typeSpecial: 'detection-liquidite'
    };
  }
};`
  },
  {
    id: 'script-sweep-spring-validation',
    nom: 'Détection de Liquidation (Sweep / Spring)',
    description: 'Valide les liquidations et balayages de liquidité (Springs/UTAD). Détecte automatiquement l\'indicateur de liquidité binôme actif sur le graphique (Shved, Zones S/R, EQH/EQL, etc.).',
    auteur: 'Wyckoff Bot / TradeLog',
    version: '2.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      sourceLiquidite: 'auto',
      timeframeLiquidite: 'M15',
      sensibilitePivot: 5,
      maxLookbackBars: 1000,
      ratioMaxTemps: 0.10,
      nbBougiesConsolidation: 3,
      activerSpringSSL: true,
      activerUTADBSL: true,
    },
    definitionsVariables: [
      {
        cle: 'sourceLiquidite',
        label: 'Module Source de Liquidité',
        description: 'Module de liquidité à analyser. En mode Automatique, détecte automatiquement l\'indicateur de liquidité actif sur le graphique.',
        type: 'select',
        valeurParDefaut: 'auto',
        options: [
          { label: 'Automatique (Détecte le binôme sur le graphique)', value: 'auto' },
          { label: 'Forcer Shved Supply & Demand', value: 'shved' },
          { label: 'Forcer Pivots Hauts/Bas Standards', value: 'pivots' },
        ],
        groupe: 'Connexion au Module Liquidité (Binôme)',
      },
      {
        cle: 'timeframeLiquidite',
        label: 'Unité de Temps de la Liquidité (Option B / MTF)',
        description: 'Unité de temps de la liquidité interne analysée (ex: M15 sur graphique H4)',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Graphique Actuel', value: 'ACTUEL' },
          { label: 'M1 (1 minute)', value: 'M1' },
          { label: 'M5 (5 minutes)', value: 'M5' },
          { label: 'M15 (15 minutes)', value: 'M15' },
          { label: 'M30 (30 minutes)', value: 'M30' },
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
          { label: 'D1 (Journalier)', value: 'D1' },
        ],
        groupe: 'Connexion au Module Liquidité (Binôme)',
      },
      {
        cle: 'sensibilitePivot',
        label: 'Sensibilité des Pivots (si mode Pivots)',
        description: 'Nombre de bougies pour valider un pivot du module de détection de liquidité',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Connexion au Module Liquidité (Binôme)',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Bougies Historiques Analysées',
        description: 'Nombre de bougies en arrière à analyser',
        type: 'number',
        valeurParDefaut: 1000,
        min: 100,
        max: 5000,
        step: 100,
        groupe: 'Connexion au Module Liquidité (Binôme)',
      },
      {
        cle: 'ratioMaxTemps',
        label: 'Ratio Max Temps Hors Structure',
        description: 'Proportion maximale du temps passé hors de la structure (1/10 = 0.10)',
        type: 'number',
        valeurParDefaut: 0.10,
        min: 0.01,
        max: 0.50,
        step: 0.01,
        groupe: 'Règles du Sweep (Spring)',
      },
      {
        cle: 'nbBougiesConsolidation',
        label: 'Bougies de Confirmation',
        description: 'Nombre de bougies consécutives confinées pour valider le signal',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Règles du Sweep (Spring)',
      },
      {
        cle: 'activerSpringSSL',
        label: 'Valider les Springs d\'Achat (SSL)',
        description: 'Active la détection des Springs haussiers sur les creux de liquidité',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'activerUTADBSL',
        label: 'Valider les UTAD de Vente (BSL)',
        description: 'Active la détection des Upthrusts baissiers sur les sommets de liquidité',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-24T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Sweep / Spring Wyckoff Validator
 * Valide les prises de liquidité avec ratio temporel et confirmation
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, resultatsPrecedents, scriptsActifs } = contexte;
    if (!bougies || bougies.length < 50) return { donnees: {}, primitives: {} };

    const resultat = calculerSweepSpringValidation(bougies, {
      sourceLiquidite: (parametres.sourceLiquidite || 'auto'),
      timeframeLiquidite: String(parametres.timeframeLiquidite || 'M15'),
      donneesM1: donneesM1,
      resultatsPrecedents: resultatsPrecedents,
      scriptsActifs: scriptsActifs,
      sensibilitePivot: Number(parametres.sensibilitePivot || 5),
      maxLookbackBars: Number(parametres.maxLookbackBars || 1000),
      ratioMaxTemps: Number(parametres.ratioMaxTemps || 0.10),
      nbBougiesConsolidation: Number(parametres.nbBougiesConsolidation || 3),
      activerSpringSSL: Boolean(parametres.activerSpringSSL),
      activerUTADBSL: Boolean(parametres.activerUTADBSL),
    });

    const boites = [];
    const labels = [];

    // Zones de consolidation validées (rectangles colorés)
    for (const b of resultat.boites) {
      boites.push({
        id: 'sweep-' + b.indexDebut + '-' + b.type,
        prixHaut: b.prixHaut,
        prixBas: b.prixBas,
        dateDebut: b.tempsDebut,
        dateFin: b.tempsFin,
        couleurFond: b.type === 'achat'
          ? 'rgba(8, 153, 129, 0.20)'
          : 'rgba(242, 54, 69, 0.20)',
        couleurBordure: b.type === 'achat' ? '#089981' : '#f23645',
        label: b.type === 'achat' ? '🟢 Spring' : '🔴 UTAD',
      });
    }

    // Flèches de signaux (labels positionnés)
    for (const s of resultat.signaux) {
      labels.push({
        id: 'signal-' + s.indexSignal + '-' + s.direction,
        prix: s.prixEntree,
        date: s.tempsSignal,
        texte: s.direction === 'achat' ? '▲ Spring' : '▼ UTAD',
        couleur: s.direction === 'achat' ? '#00c853' : '#ff1744',
        position: s.direction === 'achat' ? 'below' : 'above',
      });
    }

    return {
      donnees: resultat,
      primitives: { boites, labels },
      typeSpecial: 'sweep-spring'
    };
  }
};`
  },
  {
    id: 'script-fractal-ltf-entry',
    nom: 'Entrées Fractales LTF (Order Blocks & micro-BOS)',
    description: 'Scanne la zone protégée issue de la liquidation pour détecter les Order Blocks fractals et déclencher des entrées sniper avec Stop Loss ultra-serré.',
    auteur: 'TradeLog Bot / SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      choixNiveauEntree: 'median_ob',
      tamponSLPips: 1.0,
      activerAchats: true,
      activerVentes: true,
      afficherZoneProtegee: true,
      afficherOrderBlocks: true,
      afficherLignesEntreeSL: true,
      maxLookbackBars: 600,
    },
    definitionsVariables: [
      {
        cle: 'choixNiveauEntree',
        label: "Niveau d'Exécution de l'Entrée",
        description: "Point de déclenchement dans l'Order Block (50% Médian recommandé pour un R:R maximal)",
        type: 'select',
        valeurParDefaut: 'median_ob',
        options: [
          { label: "50% Équilibre de l'Order Block (Sniper)", value: 'median_ob' },
          { label: "Bordure Extérieure de l'Order Block (Agressif)", value: 'bordure_ob' },
          { label: "Clôture de la Bougie de Retest (Prudent)", value: 'cloture_confirmation' },
        ],
        groupe: "Exécution & Déclencheur",
      },
      {
        cle: 'tamponSLPips',
        label: 'Marge SL sous Prix Protégé (Pips)',
        description: 'Pips de sécurité ajoutés au-delà du creux ou sommet extrême de liquidation',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.0,
        max: 10.0,
        step: 0.5,
        groupe: "Gestion du Risque & Invalidation",
      },
      {
        cle: 'activerAchats',
        label: "Activer les Signaux d'Achat (Long)",
        description: 'Détecte les Order Blocks haussiers après les Springs de liquidité',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'activerVentes',
        label: 'Activer les Signaux de Vente (Short)',
        description: 'Détecte les Order Blocks baissiers après les UTAD de liquidité',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'afficherZoneProtegee',
        label: 'Afficher la Boîte de Zone Protégée',
        description: 'Trace le rectangle [Prix Protégé ↔ BOS de réintégration]',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherOrderBlocks',
        label: "Afficher les Boîtes d'Order Blocks LTF",
        description: 'Affiche les rectangles des Order Blocks internes validés',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLignesEntreeSL',
        label: 'Afficher les Lignes Entry et SL',
        description: "Trace les lignes horizontales d'entrée et de Stop Loss avec labels pips",
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Bougies Historiques Analysées',
        description: 'Nombre de bougies récentes analysées pour les entrées fractales',
        type: 'number',
        valeurParDefaut: 600,
        min: 100,
        max: 3000,
        step: 50,
        groupe: 'Historique',
      },
    ],
    creeLe: '2026-10-02T00:00:00.000Z',
    misAJourLe: '2026-10-02T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Entrées Fractales LTF
 * Détecte les Order Blocks et génère des entrées chirurgicales dans la zone protégée
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, resultatsPrecedents, donneesM1 } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    return calculerFractalLtfEntry(bougies, {
      choixNiveauEntree: String(parametres.choixNiveauEntree || 'median_ob'),
      tamponSLPips: Number(parametres.tamponSLPips || 1.0),
      activerAchats: parametres.activerAchats !== false,
      activerVentes: parametres.activerVentes !== false,
      afficherZoneProtegee: parametres.afficherZoneProtegee !== false,
      afficherOrderBlocks: parametres.afficherOrderBlocks !== false,
      afficherLignesEntreeSL: parametres.afficherLignesEntreeSL !== false,
      maxLookbackBars: Number(parametres.maxLookbackBars || 600),
      resultatsPrecedents: resultatsPrecedents,
      donneesM1: donneesM1,
    });
  }
};`
  },
  {
    id: 'script-money-management',
    nom: 'Money Management Dynamique (R:R, Lot & Break-Even)',
    description: 'Relie l\'entrée chirurgicale LTF au TP Optimal pour calculer le R:R, dimensionner la taille de lot exacte et piloter le passage à Break-Even.',
    auteur: 'TradeLog Bot / SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      ratioRRMin: 2.5,
      capitalCompte: 10000,
      risquePourcent: 1.0,
      ratioDeclenchementBE: 0.50,
      afficherBoiteTrade: true,
      afficherNiveauBE: true,
      afficherBadgeResume: true,
    },
    definitionsVariables: [
      {
        cle: 'ratioRRMin',
        label: 'Ratio Risque/Rendement Minimal (R:R Min)',
        description: 'Seuil de rentabilité mathématique. Rejette automatiquement les trades en dessous de ce ratio (ex: 2.5)',
        type: 'number',
        valeurParDefaut: 2.5,
        min: 1.0,
        max: 10.0,
        step: 0.1,
        groupe: 'Filtre de Rentabilité',
      },
      {
        cle: 'capitalCompte',
        label: 'Capital du Compte ($)',
        description: 'Solde du compte servant de base pour le calcul du risque monétaire et de la taille de lot',
        type: 'number',
        valeurParDefaut: 10000,
        min: 100,
        max: 1000000,
        step: 500,
        groupe: 'Dimensionnement de Position',
      },
      {
        cle: 'risquePourcent',
        label: 'Risque par Trade (% Capital)',
        description: 'Pourcentage maximum du capital alloué au risque de perte sur ce setup (ex: 1.0% = 100$ sur 10k)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.1,
        max: 5.0,
        step: 0.1,
        groupe: 'Dimensionnement de Position',
      },
      {
        cle: 'ratioDeclenchementBE',
        label: 'Seuil de Déclenchement Break-Even (%)',
        description: 'Proportion de la distance vers le TP à laquelle le Stop Loss est remonté à Break-Even (ex: 0.50 = 50%)',
        type: 'number',
        valeurParDefaut: 0.50,
        min: 0.20,
        max: 0.80,
        step: 0.05,
        groupe: 'Gestion Active du Trade',
      },
      {
        cle: 'afficherBoiteTrade',
        label: 'Afficher la Boîte de Trade (Gain / Risque)',
        description: 'Dessine les rectangles verts et rouges du ratio Risque/Rendement sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherNiveauBE',
        label: 'Afficher la Ligne de Seuil Break-Even',
        description: 'Trace une ligne en pointillés jaunes indiquant le niveau cible pour sécuriser le trade',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherBadgeResume',
        label: 'Afficher le Badge de Synthèse',
        description: 'Affiche l\'étiquette récapitulative : R:R, taille de lot recommandée et gain monétaire estimé',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-10-02T00:00:00.000Z',
    misAJourLe: '2026-10-02T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Money Management Dynamique
 * Évalue le R:R, calcule la taille de lot et pilote les sécurisations Break-Even
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, resultatsPrecedents } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    return calculerMoneyManagementRules(bougies, {
      ratioRRMin: Number(parametres.ratioRRMin || 2.5),
      capitalCompte: Number(parametres.capitalCompte || 10000),
      risquePourcent: Number(parametres.risquePourcent || 1.0),
      ratioDeclenchementBE: Number(parametres.ratioDeclenchementBE || 0.50),
      afficherBoiteTrade: parametres.afficherBoiteTrade !== false,
      afficherNiveauBE: parametres.afficherNiveauBE !== false,
      afficherBadgeResume: parametres.afficherBadgeResume !== false,
      resultatsPrecedents: resultatsPrecedents,
    });
  }
};`
  },
  {
    id: 'script-mtf-conductor',
    nom: 'Chef d\'Orchestre MTF (Le Drone)',
    description: 'Supervise les unités de temps supérieures (H4/D1) pour piloter l\'extension du TP (Mode Runner) ou la réduction préventive avant un obstacle macro.',
    auteur: 'TradeLog Bot / SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      timeframeHTF: 'H4',
      activerExtensionRunner: false,
      facteurExtensionRunner: 1.5,
      margeObstaclePips: 3.0,
      filtrerContreTendance: true,
      afficherHUDDrone: true,
      afficherLigneTPAjuste: true,
      afficherZonesObstacles: true,
    },
    definitionsVariables: [
      {
        cle: 'timeframeHTF',
        label: 'Unité de Temps Supérieure (HTF)',
        description: 'Timeframe analysé par le drone pour évaluer la macro-structure et les obstacles',
        type: 'select',
        valeurParDefaut: 'H4',
        options: [
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
          { label: 'D1 (Journalier)', value: 'D1' },
        ],
        groupe: 'Supervision Macro',
      },
      {
        cle: 'activerExtensionRunner',
        label: 'Activer Extension Runner (TP Étendu)',
        description: 'Étend le Take Profit (Mode Runner) quand l\'autoroute HTF est totalement dégagée. Désactivé par défaut pour figer le TP.',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Ajustement des Cibles',
      },
      {
        cle: 'facteurExtensionRunner',
        label: 'Multiplicateur TP Runner (Extension)',
        description: 'Facteur d\'extension du Take Profit lorsque l\'autoroute HTF est totalement dégagée (ex: 1.5 = +50%)',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 1.1,
        max: 3.0,
        step: 0.1,
        groupe: 'Ajustement des Cibles',
      },
      {
        cle: 'margeObstaclePips',
        label: 'Marge Retrait Obstacle (Pips)',
        description: 'Distance en pips de retrait pour sortir avant une résistance ou un support HTF majeur',
        type: 'number',
        valeurParDefaut: 3.0,
        min: 1.0,
        max: 20.0,
        step: 0.5,
        groupe: 'Ajustement des Cibles',
      },
      {
        cle: 'filtrerContreTendance',
        label: 'Détecter les Trades Contre-Tendance',
        description: 'Alerte et réduit le risque si le trade LTF est à contre-courant du flux macro HTF',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sécurité & Risque',
      },
      {
        cle: 'afficherHUDDrone',
        label: 'Afficher le Badge HUD du Drone',
        description: 'Affiche le statut et la recommandation du drone directement sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLigneTPAjuste',
        label: 'Afficher la Ligne du TP Ajusté',
        description: 'Trace la ligne pointillée violette (Runner) ou orange (Sécurité) suggérée par le drone',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherZonesObstacles',
        label: 'Afficher les Boîtes d\'Obstacles HTF',
        description: 'Projette les rectangles des zones de Supply/Demand HTF identifiées',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-10-02T00:00:00.000Z',
    misAJourLe: '2026-10-02T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Chef d'Orchestre MTF (Le Drone)
 * Analyse la structure macro pour moduler le TP (Extension Runner ou Réduction Sécurité)
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, resultatsPrecedents, donneesM1 } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    return calculerMtfConductor(bougies, {
      timeframeHTF: String(parametres.timeframeHTF || 'H4'),
      activerExtensionRunner: parametres.activerExtensionRunner === true,
      facteurExtensionRunner: Number(parametres.facteurExtensionRunner || 1.5),
      margeObstaclePips: Number(parametres.margeObstaclePips || 3.0),
      filtrerContreTendance: parametres.filtrerContreTendance !== false,
      afficherHUDDrone: parametres.afficherHUDDrone !== false,
      afficherLigneTPAjuste: parametres.afficherLigneTPAjuste !== false,
      afficherZonesObstacles: parametres.afficherZonesObstacles !== false,
      resultatsPrecedents: resultatsPrecedents,
      donneesM1: donneesM1,
    });
  }
};`
  },
  {
    id: 'script-complete-setup-visualizer',
    nom: 'Aperçu du Bot : Setup Complet & Confluences',
    description: 'Consolide les 6 modules en un setup de trading unifié. Affiche la boîte de position exacte du bot, le palier Break-Even, le TP Runner et la checklist des 6 confluences.',
    auteur: 'TradeLog Bot / SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      ratioRRMin: 2.5,
      scoreMinConfluences: 5,
      afficherBoitePosition: true,
      afficherPanneauChecklist: true,
      afficherLigneRunner: true,
    },
    definitionsVariables: [
      {
        cle: 'ratioRRMin',
        label: 'Ratio Risque/Rendement Minimal (R:R)',
        description: 'Exigence minimale de R:R pour considérer le setup du bot comme prêt à trader',
        type: 'number',
        valeurParDefaut: 2.5,
        min: 1.5,
        max: 10.0,
        step: 0.1,
        groupe: 'Critères de Validation',
      },
      {
        cle: 'scoreMinConfluences',
        label: 'Score Minimal de Confluences (sur 6)',
        description: 'Nombre de signaux confluents requis (Sweep, Prix Protégé, OB LTF, TP UOP, R:R, Drone MTF)',
        type: 'number',
        valeurParDefaut: 5,
        min: 3,
        max: 6,
        step: 1,
        groupe: 'Critères de Validation',
      },
      {
        cle: 'afficherBoitePosition',
        label: 'Afficher la Boîte de Position Complète',
        description: 'Trace les rectangles de gain (vert) et de risque (rouge) du trade avec Entry, SL et TP',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherPanneauChecklist',
        label: 'Afficher le Statut et la Checklist',
        description: 'Affiche le badge récapitulatif du bot : confluences réunies et autorisation d\'exécution',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLigneRunner',
        label: 'Afficher la Cible Runner Étendue',
        description: 'Trace la ligne violette du TP Runner lorsque le drone MTF conseille d\'étendre l\'objectif',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-10-02T00:00:00.000Z',
    misAJourLe: '2026-10-02T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Aperçu du Bot (Setup Complet & Confluences)
 * Synthétise les 6 modules dans une boîte de position unifiée
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, resultatsPrecedents } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    return calculerCompleteSetupVisualizer(bougies, {
      ratioRRMin: Number(parametres.ratioRRMin || 2.5),
      scoreMinConfluences: Number(parametres.scoreMinConfluences || 5),
      afficherBoitePosition: parametres.afficherBoitePosition !== false,
      afficherPanneauChecklist: parametres.afficherPanneauChecklist !== false,
      afficherLigneRunner: parametres.afficherLigneRunner !== false,
      resultatsPrecedents: resultatsPrecedents,
    });
  }
};`
  },
  {
    id: 'script-detection-liquidite-eq',
    nom: 'Détection Liquidité EQH / EQL (Double Tops/Bottoms)',
    description: 'Détecte les accumulations de liquidité institutionnelle sur les sommets égaux (Equal Highs / BSL) et creux égaux (Equal Lows / SSL) selon le modèle SMC Sweep Profiler.',
    auteur: 'Wyckoff Bot / TradeLog',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      profondeurPivot: 5,
      tolerancePips: 1.5,
      minBougiesEntrePivots: 4,
      maxBougiesEntrePivots: 75,
      maxBougiesHistorique: 600,
      afficherLignes: true,
      afficherEtiquettes: true,
      masquerNiveauxBalayes: false,
    },
    definitionsVariables: [
      {
        cle: 'profondeurPivot',
        label: 'Sensibilité des Pivots',
        description: 'Nombre de bougies à gauche et à droite pour valider un sommet ou un creux',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Détection des Pivots',
      },
      {
        cle: 'tolerancePips',
        label: 'Tolérance Alignement (Pips)',
        description: 'Écart maximal de prix en pips entre deux sommets ou creux pour être considérés comme égaux',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.1,
        max: 10.0,
        step: 0.1,
        groupe: 'Règles d\'Alignement',
      },
      {
        cle: 'minBougiesEntrePivots',
        label: 'Écart Minimal (Bougies)',
        description: 'Nombre minimum de bougies séparant les deux sommets ou creux',
        type: 'number',
        valeurParDefaut: 4,
        min: 2,
        max: 30,
        step: 1,
        groupe: 'Espacement Temporel',
      },
      {
        cle: 'maxBougiesEntrePivots',
        label: 'Écart Maximal (Bougies)',
        description: 'Nombre maximum de bougies séparant les deux sommets ou creux',
        type: 'number',
        valeurParDefaut: 75,
        min: 10,
        max: 200,
        step: 5,
        groupe: 'Espacement Temporel',
      },
      {
        cle: 'maxBougiesHistorique',
        label: 'Bougies Historiques Analysées',
        description: 'Nombre de bougies en arrière à scanner',
        type: 'number',
        valeurParDefaut: 600,
        min: 50,
        max: 2000,
        step: 50,
        groupe: 'Historique',
      },
      {
        cle: 'afficherLignes',
        label: 'Afficher les Niveaux EQH / EQL',
        description: 'Trace les lignes horizontales reliant les pivots et prolongées',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherEtiquettes',
        label: 'Afficher les Étiquettes de Statut',
        description: 'Affiche les badges EQH (BSL) et EQL (SSL) avec état Actif ou Purgé',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'masquerNiveauxBalayes',
        label: 'Masquer les Niveaux Purgés',
        description: 'N\'affiche que les niveaux où la liquidité n\'a pas encore été balayée',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtrage',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Détection Liquidité EQH / EQL
 * Identifie les accumulations de liquidité sur Double Tops (EQH) et Double Bottoms (EQL).
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const resultat = calculerDetectionLiquiditeEQ(bougies, {
      profondeurPivot: Number(parametres.profondeurPivot || 5),
      tolerancePips: Number(parametres.tolerancePips || 1.5),
      minBougiesEntrePivots: Number(parametres.minBougiesEntrePivots || 4),
      maxBougiesEntrePivots: Number(parametres.maxBougiesEntrePivots || 75),
      maxBougiesHistorique: Number(parametres.maxBougiesHistorique || 600),
    });

    const lignes = [];
    const labels = [];
    const boites = [];
    const masquerBalayes = Boolean(parametres.masquerNiveauxBalayes);

    for (const niveau of resultat.niveaux) {
      if (masquerBalayes && niveau.estSwept) continue;

      const estEQH = niveau.type === 'EQH';
      const couleur = estEQH ? '#f59e0b' : '#0ea5e9'; // Doré pour EQH (BSL), Cyan pour EQL (SSL)

      // 1️⃣ Ligne horizontale de niveau de liquidité
      if (parametres.afficherLignes !== false) {
        lignes.push({
          id: 'eq-' + niveau.id,
          prix: niveau.prix,
          dateDebut: niveau.tempsPivot1,
          dateFin: niveau.tempsFin,
          couleur: couleur,
          style: niveau.estSwept ? 'solid' : 'dashed',
          label: (estEQH ? 'EQH (BSL)' : 'EQL (SSL)') + (niveau.estSwept ? ' [Purgé]' : ' [Actif]'),
        });
      }

      // 2️⃣ Étiquettes de repère sur le second pivot
      if (parametres.afficherEtiquettes !== false) {
        labels.push({
          id: 'lbl-' + niveau.id,
          prix: niveau.prix,
          date: niveau.tempsPivot2,
          texte: estEQH ? '🎯 EQH' : '🎯 EQL',
          couleur: couleur,
          position: estEQH ? 'above' : 'below',
        });
      }

      // 3️⃣ Si le niveau a été balayé, petite zone encadrant le sweep
      if (niveau.estSwept && niveau.prixSweep && niveau.tempsSweep) {
        boites.push({
          id: 'box-sweep-' + niveau.id,
          prixHaut: Math.max(niveau.prix, niveau.prixSweep),
          prixBas: Math.min(niveau.prix, niveau.prixSweep),
          dateDebut: niveau.tempsSweep,
          couleurFond: estEQH ? 'rgba(239, 68, 68, 0.20)' : 'rgba(16, 185, 129, 0.20)',
          couleurBordure: estEQH ? '#ef4444' : '#10b981',
          label: estEQH ? '🔴 Sweep EQH' : '🟢 Sweep EQL',
        });
      }
    }

    return {
      donnees: resultat,
      primitives: { lignes, labels, boites },
      typeSpecial: 'detection-liquidite-eq'
    };
  }
};`
  },
  {
    id: 'script-detection-liquidite-srtl',
    nom: 'Détection Liquidité : Zones S/R',
    description: 'Détecte les zones de liquidité horizontales sur les Supports (SSL) et Résistances (BSL) avec au minimum 2 retests et marges rectangulaires visibles.',
    auteur: 'TradeLog AI / Wyckoff',
    version: '2.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      profondeurPivot: 5,
      margeZonePips: 4.0,
      epaisseurBufferPips: 1.5,
      minTouches: 2,
      minBougiesEntrePivots: 4,
      maxBougiesHistorique: 600,
      afficherZones: true,
      afficherLignes: true,
      afficherEtiquettes: true,
      masquerZonesCassees: false,
    },
    definitionsVariables: [
      {
        cle: 'profondeurPivot',
        label: 'Sensibilité des Pivots',
        description: 'Nombre de bougies à gauche et à droite pour valider un sommet ou un creux',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Détection des Pivots',
      },
      {
        cle: 'margeZonePips',
        label: 'Marge Tolérance Retests (Pips)',
        description: 'Marge autorisée pour qu\'un retest fasse partie de la zone même s\'il dépasse légèrement',
        type: 'number',
        valeurParDefaut: 4.0,
        min: 0.5,
        max: 20.0,
        step: 0.5,
        groupe: 'Marge & Tolérance',
      },
      {
        cle: 'epaisseurBufferPips',
        label: 'Épaisseur Rectangle (Pips)',
        description: 'Marge ajoutée pour donner du corps et de l\'épaisseur visible au rectangle',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 10.0,
        step: 0.5,
        groupe: 'Marge & Tolérance',
      },
      {
        cle: 'minTouches',
        label: 'Retests Minima Requis (>=2)',
        description: 'Nombre minimum de points d\'ancrage pour valider une zone de liquidité',
        type: 'number',
        valeurParDefaut: 2,
        min: 2,
        max: 6,
        step: 1,
        groupe: 'Validation',
      },
      {
        cle: 'minBougiesEntrePivots',
        label: 'Écart Minimal entre Retests',
        description: 'Nombre minimum de bougies séparant deux retests',
        type: 'number',
        valeurParDefaut: 4,
        min: 2,
        max: 30,
        step: 1,
        groupe: 'Espacement Temporel',
      },
      {
        cle: 'maxBougiesHistorique',
        label: 'Bougies Historiques Analysées',
        description: 'Nombre de bougies en arrière à scanner',
        type: 'number',
        valeurParDefaut: 600,
        min: 50,
        max: 2000,
        step: 50,
        groupe: 'Historique',
      },
      {
        cle: 'afficherZones',
        label: 'Afficher les Rectangles de Zones',
        description: 'Affiche les boîtes de zones de liquidité sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLignes',
        label: 'Afficher les Lignes Médianes',
        description: 'Trace la ligne médiane horizontale de la zone',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherEtiquettes',
        label: 'Afficher les Étiquettes (Badges)',
        description: 'Affiche le statut et le nombre de touches sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'masquerZonesCassees',
        label: 'Masquer les Zones Cassées',
        description: 'Masque les zones qui ont été invalidées par une clôture franche',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtrage',
      },
    ],
    creeLe: '2026-09-23T00:00:00.000Z',
    misAJourLe: '2026-09-23T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Détection Liquidité Zones S/R
 * Détecte les zones de liquidité sur Supports/Résistances avec marge et retests obligatoires.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const res = calculerDetectionLiquiditeSRTL(bougies, {
      profondeurPivot: Number(parametres.profondeurPivot || 5),
      margeZonePips: Number(parametres.margeZonePips || 4.0),
      epaisseurBufferPips: Number(parametres.epaisseurBufferPips || 1.5),
      minTouches: Number(parametres.minTouches || 2),
      minBougiesEntrePivots: Number(parametres.minBougiesEntrePivots || 4),
      maxBougiesHistorique: Number(parametres.maxBougiesHistorique || 600),
      masquerZonesCassees: Boolean(parametres.masquerZonesCassees),
      afficherZones: parametres.afficherZones !== false,
      afficherLignes: parametres.afficherLignes !== false,
      afficherEtiquettes: parametres.afficherEtiquettes !== false,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'detection-liquidite-srtl'
    };
  }
};`
  },
  {
    id: 'script-shved-supply-demand',
    nom: 'Détection de Liquidité : Shved Supply & Demand',
    description: 'Détecte les zones institutionnelles de Demande (Support/SSL) et d\'Offre (Supply/BSL) via ATR dynamique. Retire les zones cassées et masque par défaut les zones non retestées.',
    auteur: 'Shved / TradeLog AI',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      timeframeSource: 'M15',
      supprimerZonesCassees: true,
      afficherNonRetestees: false,
      minRetests: 1,
      afficherFaibles: false,
      zoneFuzzFactor: 0.75,
      zoneExtend: true,
      fractalFastFactor: 3.0,
      fractalSlowFactor: 6.0,
      zoneMerge: true,
      maxLookbackBars: 200,
      afficherZones: true,
      afficherLignes: true,
      afficherEtiquettes: true,
    },
    definitionsVariables: [
      {
        cle: 'maxLookbackBars',
        label: 'Historique Récent (Bougies)',
        description: 'Nombre de bougies récentes analysées pour détecter les zones de liquidité (défaut: 200 au lieu de tout l\'historique ancien)',
        type: 'number',
        valeurParDefaut: 200,
        min: 30,
        max: 1000,
        step: 10,
        groupe: 'Fraîcheur & Historique Récent',
      },
      {
        cle: 'timeframeSource',
        label: 'Unité de Temps de la Liquidité (Option B / MTF)',
        description: 'Calcule les zones de liquidité sur la basse unité de temps (M15, M30, M5) et les projette sur le graphique actuel (ex: H4)',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Graphique Actuel', value: 'ACTUEL' },
          { label: 'M1 (1 minute)', value: 'M1' },
          { label: 'M5 (5 minutes)', value: 'M5' },
          { label: 'M15 (15 minutes)', value: 'M15' },
          { label: 'M30 (30 minutes)', value: 'M30' },
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
          { label: 'D1 (Journalier)', value: 'D1' },
        ],
        groupe: 'Multi-Timeframe (MTF / Option B)',
      },
      {
        cle: 'supprimerZonesCassees',
        label: 'Retirer les Zones Cassées',
        description: 'Supprime immédiatement les supports ou résistances dès qu\'une bougie clôture au-delà (pas de Turncoat conservé)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Règles de Liquidité & Invalidation',
      },
      {
        cle: 'afficherNonRetestees',
        label: 'Afficher les Zones Non Retestées',
        description: 'Affiche ou masque les zones neuves sans rebond (Désactivé par défaut car la liquidité nécessite un retest)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Règles de Liquidité & Invalidation',
      },
      {
        cle: 'minRetests',
        label: 'Retests Minima Requis',
        description: 'Nombre minimum de rebonds pour valider une zone de liquidité',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Règles de Liquidité & Invalidation',
      },
      {
        cle: 'afficherFaibles',
        label: 'Afficher les Zones Faibles',
        description: 'Affiche les zones issues uniquement de micro-fractals rapides',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Règles de Liquidité & Invalidation',
      },
      {
        cle: 'zoneFuzzFactor',
        label: 'Facteur ATR Épaisseur Zone',
        description: 'Multiplicateur de l\'ATR pour l\'épaisseur et la marge de tolérance du rectangle',
        type: 'number',
        valeurParDefaut: 0.75,
        min: 0.25,
        max: 2.5,
        step: 0.05,
        groupe: 'Sensibilité & Épaisseur',
      },
      {
        cle: 'zoneExtend',
        label: 'Étendre la Zone au-delà de la Mèche',
        description: 'Étend la zone pour englober la mèche extrême et son buffer ATR',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sensibilité & Épaisseur',
      },
      {
        cle: 'fractalFastFactor',
        label: 'Sensibilité Fractale Rapide',
        description: 'Rayon de bougies pour les sommets/creux réactifs',
        type: 'number',
        valeurParDefaut: 3.0,
        min: 2.0,
        max: 10.0,
        step: 0.5,
        groupe: 'Structure & Pivots',
      },
      {
        cle: 'fractalSlowFactor',
        label: 'Sensibilité Fractale Majeure',
        description: 'Rayon de bougies pour les sommets/creux majeurs solides',
        type: 'number',
        valeurParDefaut: 6.0,
        min: 3.0,
        max: 20.0,
        step: 0.5,
        groupe: 'Structure & Pivots',
      },
      {
        cle: 'zoneMerge',
        label: 'Fusionner les Zones Superposées',
        description: 'Combine les zones qui se chevauchent sur la même tranche de prix',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Agrégation & Nettoyage',
      },
      {
        cle: 'afficherZones',
        label: 'Afficher les Boîtes Rectangulaires',
        description: 'Dessine les rectangles vert (Demand/SSL) et rouge (Supply/BSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLignes',
        label: 'Afficher les Lignes Médianes',
        description: 'Trace la ligne médiane horizontale de chaque zone',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherEtiquettes',
        label: 'Afficher les Badges de Force',
        description: 'Affiche le nombre de retests et le statut (Vérifié / Prouvé)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-09-24T00:00:00.000Z',
    misAJourLe: '2026-09-24T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Shved Supply & Demand
 * Détecte les zones de liquidité horizontales avec ATR dynamique.
 * Élimine les zones cassées et masque par défaut les zones non retestées.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const res = calculerShvedSupplyDemand(bougies, {
      timeframeSource: String(parametres.timeframeSource || 'M15'),
      donneesM1: donneesM1,
      chartTimeframe: timeframe,
      supprimerZonesCassees: parametres.supprimerZonesCassees !== false,
      afficherNonRetestees: Boolean(parametres.afficherNonRetestees),
      minRetests: Number(parametres.minRetests || 1),
      afficherFaibles: Boolean(parametres.afficherFaibles),
      zoneFuzzFactor: Number(parametres.zoneFuzzFactor || 0.75),
      zoneExtend: parametres.zoneExtend !== false,
      fractalFastFactor: Number(parametres.fractalFastFactor || 3.0),
      fractalSlowFactor: Number(parametres.fractalSlowFactor || 6.0),
      zoneMerge: parametres.zoneMerge !== false,
      maxLookbackBars: Number(parametres.maxLookbackBars || 800),
      afficherZones: parametres.afficherZones !== false,
      afficherLignes: parametres.afficherLignes !== false,
      afficherEtiquettes: parametres.afficherEtiquettes !== false,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'shved-supply-demand'
    };
  }
};`
  },
  {
    id: 'script-overmitigation-highway',
    nom: 'Couloir d\'Over-Mitigation (Autoroute vers le TP)',
    description: 'Analyse l\'espace entre le prix actuel et la liquidité opposée (TP). Vérifie l\'absence d\'imbalances (FVG) et calcule le score d\'autoroute dégagée (Highway Score).',
    auteur: 'Wyckoff SMC / TradeLog',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      direction: 'achat',
      seuilAutoroutePourcent: 80,
      prixTPManuel: 0,
      nbPaliersAnalyse: 15,
      maxLookbackBars: 300,
    },
    definitionsVariables: [
      {
        cle: 'direction',
        label: 'Direction du Setup',
        description: 'Direction du trade anticipé vers la cible',
        type: 'select',
        valeurParDefaut: 'achat',
        options: [
          { label: 'Achat (Vers Résistance / BSL)', value: 'achat' },
          { label: 'Vente (Vers Support / SSL)', value: 'vente' },
        ],
        groupe: 'Configuration du Couloir',
      },
      {
        cle: 'seuilAutoroutePourcent',
        label: 'Seuil de Validation de l\'Autoroute (%)',
        description: 'Pourcentage minimum de mitigation requis pour valider le couloir libre',
        type: 'number',
        valeurParDefaut: 80,
        min: 50,
        max: 100,
        step: 5,
        groupe: 'Règles de Décision',
      },
      {
        cle: 'prixTPManuel',
        label: 'Prix TP Manuel (0 = Auto)',
        description: 'Si 0, l\'indicateur cible automatiquement la liquidité opposée la plus proche',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 100000,
        step: 0.0001,
        groupe: 'Cible de Prix',
      },
      {
        cle: 'nbPaliersAnalyse',
        label: 'Nombre de Paliers Verticaux',
        description: 'Précision du découpage du couloir de prix pour évaluer les traversées',
        type: 'number',
        valeurParDefaut: 15,
        min: 5,
        max: 30,
        step: 1,
        groupe: 'Sensibilité Mathématique',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Historique des Bougies (Lookback)',
        description: 'Nombre de bougies passées analysées pour mesurer l\'historique d\'échange',
        type: 'number',
        valeurParDefaut: 300,
        min: 50,
        max: 800,
        step: 25,
        groupe: 'Sensibilité Mathématique',
      },
    ],
    creeLe: '2026-09-26T00:00:00.000Z',
    misAJourLe: '2026-09-26T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Couloir d'Over-Mitigation & Autoroute vers le TP
 * Évalue la propreté du chemin vers la liquidité opposée.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres, resultatsPrecedents } = contexte;
    if (!bougies || bougies.length < 15) return { donnees: {}, primitives: {} };

    const res = calculerOverMitigationHighway(bougies, {
      direction: String(parametres.direction || 'achat'),
      prixTPManuel: Number(parametres.prixTPManuel || 0),
      seuilAutoroutePourcent: Number(parametres.seuilAutoroutePourcent || 80),
      nbPaliersAnalyse: Number(parametres.nbPaliersAnalyse || 15),
      maxLookbackBars: Number(parametres.maxLookbackBars || 300),
      resultatsPrecedents: resultatsPrecedents,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'overmitigation-highway'
    };
  }
};`
  },
  {
    id: 'script-methode-a-compression',
    nom: '[Test 1/3] Bougie Mère Non-Mitigée : Chevauchement Direct (Méthode A)',
    description: 'Partitionne la zone de prix par bougies mères non-mitigées et compte uniquement les bougies qui la suivent directement (arrêt au premier saut/imbalance).',
    auteur: 'TradeLog AI / Research',
    version: '2.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      lookbackBars: 500,
      seuilOverlapPourcent: 50,
      minBougiesDirectes: 3,
      uniquementNonMitigues: false,
      prolongerNonMitigues: true,
      afficherPoints: true,
      afficherBoites: false,
      afficherTexte: false,
    },
    definitionsVariables: [
      {
        cle: 'lookbackBars',
        label: 'Historique Analysé (Bougies)',
        description: 'Nombre de bougies récentes analysées depuis la bougie courante (ex: 500 bougies)',
        type: 'number',
        valeurParDefaut: 500,
        min: 50,
        max: 1000,
        step: 50,
        groupe: 'Historique',
      },
      {
        cle: 'seuilOverlapPourcent',
        label: 'Seuil Chevauchement Direct (%)',
        description: 'Pourcentage minimal de surface commune entre deux bougies directes',
        type: 'number',
        valeurParDefaut: 50,
        min: 25,
        max: 85,
        step: 5,
        groupe: 'Règles de Détection',
      },
      {
        cle: 'minBougiesDirectes',
        label: 'Bougies Directes Minimum (Fort Trafic)',
        description: 'Nombre de bougies consécutives directes pour qualifier un fort trafic (ex: 3 bougies)',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 8,
        step: 1,
        groupe: 'Règles de Détection',
      },
      {
        cle: 'uniquementNonMitigues',
        label: 'Uniquement Non-Mitigés',
        description: 'Ne conserver que les bougies mères dont la tranche n\'a jamais été revisitée par le futur',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'prolongerNonMitigues',
        label: 'Prolonger vers la Droite',
        description: 'Étendre les bougies mères non mitigées jusqu\'à la bougie courante',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'afficherPoints',
        label: 'Afficher les Points sur Bougies Mères',
        description: 'Place un point épuré (vert/rouge) sur chaque bougie mère',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Épure',
      },
      {
        cle: 'afficherBoites',
        label: 'Afficher les Boîtes Rectangulaires',
        description: 'Dessine les rectangles de zone sur le cours (désactivé par défaut pour ne pas surcharger)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Affichage & Épure',
      },
      {
        cle: 'afficherTexte',
        label: 'Afficher les Étiquettes de Texte',
        description: 'Affiche les badges texte (désactivé par défaut pour un graphique propre)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Affichage & Épure',
      },
    ],
    creeLe: '2026-09-26T00:00:00.000Z',
    misAJourLe: '2026-09-28T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Méthode A - Bougie Mère Non-Mitigée & Chevauchement Direct
 * Séquence contiguë stricte : points épurés sur les bougies mères
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 3) return { donnees: {}, primitives: {} };

    const res = calculerMethodeACompression(bougies, {
      lookbackBars: Number(parametres.lookbackBars || 500),
      seuilOverlapPourcent: Number(parametres.seuilOverlapPourcent || 50),
      minBougiesDirectes: Number(parametres.minBougiesDirectes || 3),
      uniquementNonMitigues: Boolean(parametres.uniquementNonMitigues),
      prolongerNonMitigues: parametres.prolongerNonMitigues !== false,
      afficherPoints: parametres.afficherPoints !== false,
      afficherBoites: Boolean(parametres.afficherBoites),
      afficherTexte: Boolean(parametres.afficherTexte),
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'methode-a-compression'
    };
  }
};`
  },
  {
    id: 'script-methode-b-overlap',
    nom: '[Test 2/3] Chevauchement Non-Mitigé : Surface Commune (Méthode B)',
    description: 'Mesure l\'intersection géométrique exacte entre bougies successives. Met en valeur les chaînes où 3+ bougies partagent plus de 55% de leur surface de prix et prolonge les bandes non mitigées.',
    auteur: 'TradeLog AI / Research',
    version: '1.1.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      minBougiesChaine: 3,
      seuilOverlapPourcent: 55,
      uniquementNonMitigues: false,
      prolongerNonMitigues: true,
      maxLookbackBars: 300,
    },
    definitionsVariables: [
      {
        cle: 'minBougiesChaine',
        label: 'Longueur Minimale de la Chaîne',
        description: 'Nombre minimum de bougies successives qui doivent se chevaucher (ex: 3 bougies)',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 8,
        step: 1,
        groupe: 'Règles de la Chaîne',
      },
      {
        cle: 'seuilOverlapPourcent',
        label: 'Seuil de Surface Commune (%)',
        description: 'Pourcentage minimal d\'intersection entre deux bougies consécutives pour valider le contact',
        type: 'number',
        valeurParDefaut: 55,
        min: 30,
        max: 90,
        step: 5,
        groupe: 'Règles de la Chaîne',
      },
      {
        cle: 'uniquementNonMitigues',
        label: 'Uniquement Non-Mitigés',
        description: 'Ne conserver que les couloirs qui n\'ont jamais été revisités par le prix futur',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'prolongerNonMitigues',
        label: 'Prolonger vers la Droite',
        description: 'Étendre la surface commune non mitigée jusqu\'à la bougie courante',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Historique des Bougies (Lookback)',
        description: 'Nombre de bougies récentes analysées sur le graphique',
        type: 'number',
        valeurParDefaut: 300,
        min: 50,
        max: 800,
        step: 25,
        groupe: 'Historique',
      },
    ],
    creeLe: '2026-09-26T00:00:00.000Z',
    misAJourLe: '2026-09-27T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Méthode B - Surface Commune Bougie à Bougie Non-Mitigée
 * Intersection géométrique entre bougies avec prolongation des couloirs vierges
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 3) return { donnees: {}, primitives: {} };

    const res = calculerMethodeBOverlap(bougies, {
      minBougiesChaine: Number(parametres.minBougiesChaine || 3),
      seuilOverlapPourcent: Number(parametres.seuilOverlapPourcent || 55),
      uniquementNonMitigues: Boolean(parametres.uniquementNonMitigues),
      prolongerNonMitigues: parametres.prolongerNonMitigues !== false,
      maxLookbackBars: Number(parametres.maxLookbackBars || 300),
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'methode-b-overlap'
    };
  }
};`
  },
  {
    id: 'script-methode-c-slice',
    nom: '[Test 3/3] Chevauchement Non-Mitigé : Tranches Couloir (Méthode C)',
    description: 'Découpe l\'espace vertical en tranches horizontales, calcule le trafic de bougies par niveau et prolonge les tranches denses non mitigées.',
    auteur: 'TradeLog AI / Research',
    version: '1.1.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      direction: 'achat',
      nbTranches: 12,
      minBougiesParTranche: 3,
      prixTPManuel: 0,
      uniquementNonMitigues: false,
      prolongerNonMitigues: true,
      maxLookbackBars: 300,
    },
    definitionsVariables: [
      {
        cle: 'direction',
        label: 'Direction de l\'Analyse',
        description: 'Sens du couloir vers l\'objectif',
        type: 'select',
        valeurParDefaut: 'achat',
        options: [
          { label: 'Achat (Vers le Haut)', value: 'achat' },
          { label: 'Vente (Vers le Bas)', value: 'vente' },
        ],
        groupe: 'Orientation',
      },
      {
        cle: 'nbTranches',
        label: 'Nombre de Tranches Horizontales',
        description: 'Nombre de niveaux découpant le couloir de prix',
        type: 'number',
        valeurParDefaut: 12,
        min: 5,
        max: 25,
        step: 1,
        groupe: 'Résolution',
      },
      {
        cle: 'minBougiesParTranche',
        label: 'Bougies Minimum par Tranche',
        description: 'Seuil de bougies pour qu\'une tranche soit déclarée dense (en vert)',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 10,
        step: 1,
        groupe: 'Règles de Densité',
      },
      {
        cle: 'uniquementNonMitigues',
        label: 'Uniquement Non-Mitigés',
        description: 'Ne tracer que les tranches à fort trafic non revisitées',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'prolongerNonMitigues',
        label: 'Prolonger vers la Droite',
        description: 'Prolonger les niveaux non mitigés vers la bougie courante',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'prixTPManuel',
        label: 'Prix Cible Manuel (0 = Auto)',
        description: 'Niveau TP haut du couloir (si 0, calculé automatiquement)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 100000,
        step: 0.0001,
        groupe: 'Cible de Prix',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Historique des Bougies (Lookback)',
        description: 'Nombre de bougies récentes analysées sur le graphique',
        type: 'number',
        valeurParDefaut: 300,
        min: 50,
        max: 800,
        step: 25,
        groupe: 'Historique',
      },
    ],
    creeLe: '2026-09-26T00:00:00.000Z',
    misAJourLe: '2026-09-27T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Méthode C - Tranches Horizontales de Trafic Non-Mitigées
 * Découpe du couloir avec calcul du trafic de bougies et mise en avant des niveaux vierges
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 15) return { donnees: {}, primitives: {} };

    const res = calculerMethodeCSlice(bougies, {
      direction: String(parametres.direction || 'achat'),
      nbTranches: Number(parametres.nbTranches || 12),
      minBougiesParTranche: Number(parametres.minBougiesParTranche || 3),
      prixTPManuel: Number(parametres.prixTPManuel || 0),
      uniquementNonMitigues: Boolean(parametres.uniquementNonMitigues),
      prolongerNonMitigues: parametres.prolongerNonMitigues !== false,
      maxLookbackBars: Number(parametres.maxLookbackBars || 300),
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'methode-c-slice'
    };
  }
};`
  },
  {
    id: 'script-unmitigated-overlap-profile',
    nom: 'Profil de Chevauchement Non-Mitigé (UOP)',
    description: 'Volume Profile basé sur le vrai taux de chevauchement des bougies (et non les ticks). Détecte les paliers non mitigés et identifie les plages de prix uniformes.',
    auteur: 'TradeLog AI / Research',
    version: '1.1.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      modeZigZag: 'ADAPTATIF_ATR',
      multiplicateurAtrZigZag: 1.5,
      zigzagDepth: 8,
      zigzagDeviation: 0,
      zigzagBackstep: 3,
      inclureVagueCourante: true,
      nbVaguesSuperposees: 4,
      minVaguesSuperposition: 1,
      maxVagues: 4,
      lookbackBars: 500,
      seuilBougiesBleuFonce: 3,
      minBougiesUniforme: 2,
      toleranceUniformite: 1,
      prolongerNiveaux: true,
      uniquementNonMitigues: false,
      afficherZigZag: true,
      afficherBarresProfil: true,
      afficherProlongation: true,
      afficherTPOptimaux: true,
      seuilMargeTrouPourcent: 5,
      maxTPAffiches: 3,
      typeChevauchementUOP: 'PONDERE',
      poidsCorps: 1.0,
      poidsMeche: 0.25,
    },
    definitionsVariables: [
      {
        cle: 'typeChevauchementUOP',
        label: 'Traitement Anatomique des Bougies',
        description: 'PONDERE (Corps=1.0, Mèches=0.25 : filtre le bruit), CORPS_SEUL (Ignore 100% des mèches) ou CORPS_ET_MECHES (Égalitaire)',
        type: 'select',
        valeurParDefaut: 'PONDERE',
        options: [
          { label: 'Pondéré (Corps = 1.0, Mèches = 0.25 - Recommandé)', value: 'PONDERE' },
          { label: 'Corps Seul (Ignore les mèches éphémères)', value: 'CORPS_SEUL' },
          { label: 'Corps et Mèches (Classique / Égalitaire)', value: 'CORPS_ET_MECHES' },
        ],
        groupe: 'Traitement Anatomique des Bougies',
      },
      {
        cle: 'poidsCorps',
        label: 'Poids du Corps de Bougie',
        description: 'Poids accordé au corps de la bougie (défaut: 1.0)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.5,
        max: 3.0,
        step: 0.1,
        groupe: 'Traitement Anatomique des Bougies',
      },
      {
        cle: 'poidsMeche',
        label: 'Poids des Mèches Éphémères',
        description: 'Poids accordé aux mèches (défaut: 0.25)',
        type: 'number',
        valeurParDefaut: 0.25,
        min: 0.0,
        max: 1.0,
        step: 0.05,
        groupe: 'Traitement Anatomique des Bougies',
      },
      {
        cle: 'modeZigZag',
        label: '📐 Mode Structure ZigZag',
        description: 'ADAPTATIF_ATR ajuste automatiquement la sensibilité des vagues selon la volatilité réelle (ATR 14) ; FIXE utilise une profondeur fixe en bougies.',
        type: 'select',
        valeurParDefaut: 'ADAPTATIF_ATR',
        options: [
          { label: '⚡ Adaptatif ATR (Auto-calibré · Recommandé)', value: 'ADAPTATIF_ATR' },
          { label: 'Fixe (Profondeur en bougies)', value: 'FIXE' },
        ],
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'multiplicateurAtrZigZag',
        label: 'Multiplicateur ATR ZigZag (Adaptatif)',
        description: 'Amplitude de retournement en multiple d\'ATR 14 requise pour valider un nouveau pivot (défaut : 1.5)',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 5.0,
        step: 0.1,
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'zigzagDepth',
        label: 'Sensibilité Pivots ZigZag (Mode Fixe)',
        description: 'Nombre de bougies de confirmation à gauche et à droite pour délimiter les sommets et creux',
        type: 'number',
        valeurParDefaut: 8,
        min: 2,
        max: 50,
        step: 1,
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'zigzagDeviation',
        label: 'Déviation Minimale ZigZag',
        description: 'Écart minimum en points de prix requis pour valider un renversement de tendance',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 50,
        step: 0.1,
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'zigzagBackstep',
        label: 'Backstep Barres ZigZag',
        description: 'Distance minimale en nombre de barres entre deux pivots successifs de type opposé',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 20,
        step: 1,
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'inclureVagueCourante',
        label: 'Calculer ZigZag avec Vague Courante',
        description: 'Connecte dynamiquement le dernier pivot à la bougie en cours (close actuel) pour suivre le marché en direct',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Structure ZigZag',
      },
      {
        cle: 'nbVaguesSuperposees',
        label: 'Nombre de Vagues Superposées',
        description: 'Nombre de vagues ZigZag (vagues précédentes + vague courante) superposées pour déterminer le TP Optimal',
        type: 'number',
        valeurParDefaut: 4,
        min: 1,
        max: 15,
        step: 1,
        groupe: 'Superposition des Vagues',
      },
      {
        cle: 'minVaguesSuperposition',
        label: 'Vagues Min par Palier TP',
        description: 'Nombre minimum de vagues distinctes devant traverser un palier pour qualifier un corridor de TP Optimal',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Superposition des Vagues',
      },
      {
        cle: 'lookbackBars',
        label: 'Historique des Bougies',
        description: 'Nombre de bougies analysées sur le graphique',
        type: 'number',
        valeurParDefaut: 500,
        min: 50,
        max: 1000,
        step: 50,
        groupe: 'Historique',
      },
      {
        cle: 'seuilBougiesBleuFonce',
        label: 'Seuil Bougies Bleu Foncé (Sweep)',
        description: 'Nombre minimum de bougies de chevauchement pour qu\'un palier soit considéré comme une zone de Sweep (barre bleu foncé)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Corridors Uniformes & TPO',
      },
      {
        cle: 'toleranceUniformite',
        label: 'Tolérance Écart Bougies',
        description: 'Écart maximal de bougies entre paliers successifs pour être déclarés uniformes',
        type: 'number',
        valeurParDefaut: 1,
        min: 0,
        max: 5,
        step: 1,
        groupe: 'Corridors Uniformes & TPO',
      },
      {
        cle: 'uniquementNonMitigues',
        label: 'Uniquement Non-Mitigés',
        description: 'Ne retenir que les paliers et plages qui n\'ont jamais été revisités après leur formation',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'prolongerNiveaux',
        label: 'Prolonger Niveaux Vierges',
        description: 'Prolonger les niveaux non mitigés vers la bougie courante',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre de Mitigation',
      },
      {
        cle: 'afficherZigZag',
        label: 'Afficher les Lignes ZigZag',
        description: 'Affiche la structure brisée ZigZag sur le cours',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Options d\'Affichage',
      },
      {
        cle: 'afficherBarresProfil',
        label: 'Afficher les Barres de Profil',
        description: 'Affiche l\'histogramme horizontal du profil de chevauchement sur chaque vague',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Options d\'Affichage',
      },
      {
        cle: 'afficherProlongation',
        label: 'Afficher Lignes en Pointillés',
        description: 'Affiche les pointillés verts prolongeant les niveaux vierges vers la droite',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Options d\'Affichage',
      },
      {
        cle: 'afficherTPOptimaux',
        label: 'Afficher Take Profit Optimaux (TPO)',
        description: 'Calcule et affiche simultanément les TP Optimaux Achat (vert) et Vente (rouge) par superposition de vagues',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Take Profit Optimaux (TPO)',
      },
      {
        cle: 'seuilMargeTrouPourcent',
        label: 'Marge Tolérance Micro-Creux (%)',
        description: 'Pourcentage maximum de trou toléré (ex: 5%) au sein d\'une zone uniforme sans interrompre le TP',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 20,
        step: 1,
        groupe: 'Take Profit Optimaux (TPO)',
      },
      {
        cle: 'maxTPAffiches',
        label: 'Nombre Max de TP par Direction',
        description: 'Nombre maximal de niveaux de Take Profit affichés (TP1, TP2, TP3...)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Take Profit Optimaux (TPO)',
      },
    ],
    creeLe: '2026-09-28T00:00:00.000Z',
    misAJourLe: '2026-09-29T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Profil de Chevauchement Non-Mitigé (UOP)
 * Volume Profile mesurant le taux de chevauchement réel et calculant les TP Optimaux Achat/Vente
 * par superposition des vagues précédentes et de la vague courante du ZigZag.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 15) return { donnees: {}, primitives: {} };

    const res = calculerUnmitigatedOverlapProfile(bougies, {
      modeZigZag: parametres.modeZigZag || 'ADAPTATIF_ATR',
      multiplicateurAtrZigZag: Number(parametres.multiplicateurAtrZigZag ?? 1.5),
      zigzagDepth: Number(parametres.zigzagDepth || 8),
      zigzagDeviation: Number(parametres.zigzagDeviation || 0),
      zigzagBackstep: Number(parametres.zigzagBackstep || 3),
      inclureVagueCourante: parametres.inclureVagueCourante !== false,
      nbVaguesSuperposees: Number(parametres.nbVaguesSuperposees || parametres.maxVagues || 4),
      minVaguesSuperposition: Number(parametres.minVaguesSuperposition || 1),
      maxVagues: Number(parametres.nbVaguesSuperposees || parametres.maxVagues || 4),
      lookbackBars: Number(parametres.lookbackBars || 500),
      seuilBougiesBleuFonce: Number(parametres.seuilBougiesBleuFonce || 3),
      minBougiesUniforme: Number(parametres.minBougiesUniforme || 2),
      toleranceUniformite: Number(parametres.toleranceUniformite || 1),
      prolongerNiveaux: parametres.prolongerNiveaux !== false,
      uniquementNonMitigues: Boolean(parametres.uniquementNonMitigues),
      afficherZigZag: parametres.afficherZigZag !== false,
      afficherBarresProfil: parametres.afficherBarresProfil !== false,
      afficherProlongation: parametres.afficherProlongation !== false,
      afficherTPOptimaux: parametres.afficherTPOptimaux !== false,
      seuilMargeTrouPourcent: Number(parametres.seuilMargeTrouPourcent || 5),
      maxTPAffiches: Number(parametres.maxTPAffiches || 3),
      typeChevauchementUOP: parametres.typeChevauchementUOP || 'PONDERE',
      poidsCorps: Number(parametres.poidsCorps ?? 1.0),
      poidsMeche: Number(parametres.poidsMeche ?? 0.25),
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'unmitigated-overlap-profile'
    };
  }
};`
  },
  {
    id: 'script-wyckoff-point-figure',
    nom: 'Wyckoff Point & Figure (Spring & UTAD)',
    description: 'Détecte les structures de Range, les Springs et les UTAD grâce au lissage géométrique Point & Figure (P&F), avec calcul de l\'objectif de Cause à Effet et filtre de volume institutionnel personnalisable.',
    auteur: 'TradeLog AI / Wyckoff',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      modeTailleBox: 'auto_atr',
      ratioBoxATR: 0.5,
      tailleBoxPips: 10,
      reversalCount: 3,
      colonnesMinRange: 4,
      minRetestsRequis: 2,
      maxLookbackBars: 1000,
      activerFiltreVolume: true,
      typeValidationVolume: 'climax_ou_test',
      seuilRatioVolume: 1.3,
      periodeMoyenneVolume: 20,
      activerFiltreGrandesBougies: true,
      multiplicateurTailleATR: 1.3,
      exigerRetourSuperieurOuEgal: true,
      maxBougiesHorsRange: 3,
      ratioMecheRejetSimple: 0.40,
      activerSpring: true,
      activerUTAD: true,
      afficherRanges: true,
      afficherLignesNiveaux: true,
      afficherCiblesWyckoff: true,
    },
    definitionsVariables: [
      {
        cle: 'modeTailleBox',
        label: 'Mode de Calcul de la Boîte (Box Size)',
        description: 'Calcul automatique basé sur l\'ATR de volatilité ou taille fixe en pips',
        type: 'select',
        valeurParDefaut: 'auto_atr',
        options: [
          { label: 'Automatique (ATR Dynamique)', value: 'auto_atr' },
          { label: 'Fixe (Pips définis manuellement)', value: 'fixe' },
        ],
        groupe: 'Configuration Point et Figure',
      },
      {
        cle: 'ratioBoxATR',
        label: 'Ratio ATR (si mode Auto)',
        description: 'Fraction de l\'ATR utilisée pour dimensionner une boîte P&F (ex: 0.5 = 50% de l\'ATR)',
        type: 'number',
        valeurParDefaut: 0.5,
        min: 0.1,
        max: 2.0,
        step: 0.1,
        groupe: 'Configuration Point et Figure',
      },
      {
        cle: 'tailleBoxPips',
        label: 'Taille de Boîte Fixe (si mode Fixe)',
        description: 'Taille d\'une boîte Point & Figure en pips',
        type: 'number',
        valeurParDefaut: 10,
        min: 1,
        max: 200,
        step: 1,
        groupe: 'Configuration Point et Figure',
      },
      {
        cle: 'reversalCount',
        label: 'Seuil de Retournement (Boîtes)',
        description: 'Nombre de boîtes nécessaires pour changer de colonne (Standard Wyckoff = 3 boîtes)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Configuration Point et Figure',
      },
      {
        cle: 'colonnesMinRange',
        label: 'Largeur Minimale du Range (Colonnes P&F)',
        description: 'Nombre minimum de colonnes P&F consécutives pour valider une phase de Range / Accumulation',
        type: 'number',
        valeurParDefaut: 4,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Structure du Range & Retests',
      },
      {
        cle: 'minRetestsRequis',
        label: 'Retests Minima Requis du Niveau (Touches)',
        description: 'Nombre minimum de colonnes P&F distinctes ayant rebondi sur le support/résistance pour valider sa solidité (2 = Standard, 3 = Majeur, >=4 = Institutionnel A+)',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 8,
        step: 1,
        groupe: 'Structure du Range & Retests',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Historique Analysé (Bougies)',
        description: 'Nombre maximum de bougies récentes à convertir en colonnes Point et Figure',
        type: 'number',
        valeurParDefaut: 1000,
        min: 100,
        max: 3000,
        step: 100,
        groupe: 'Structure du Range & Retests',
      },
      {
        cle: 'activerFiltreVolume',
        label: 'Activer le Filtre de Volume Wyckoff',
        description: 'Active la confirmation par le volume (Effort vs Résultat). Si désactivé, le setup est validé uniquement sur la géométrie P&F.',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre Volume Wyckoff (Optionnel)',
      },
      {
        cle: 'typeValidationVolume',
        label: 'Type d\'Analyse du Volume',
        description: 'Règle de validation du volume requise lors du Spring / UTAD',
        type: 'select',
        valeurParDefaut: 'climax_ou_test',
        options: [
          { label: 'Absorption (Fort Climax) OU Assèchement (Faible Test)', value: 'climax_ou_test' },
          { label: 'Uniquement Fort Volume d\'Absorption (Climax)', value: 'climax' },
          { label: 'Uniquement Faible Volume d\'Épuisement (Test)', value: 'test' },
        ],
        groupe: 'Filtre Volume Wyckoff (Optionnel)',
      },
      {
        cle: 'seuilRatioVolume',
        label: 'Ratio Volume vs Moyenne',
        description: 'Facteur multiplicateur du volume moyen pour qualifier un Climax ou un Test',
        type: 'number',
        valeurParDefaut: 1.3,
        min: 1.0,
        max: 4.0,
        step: 0.1,
        groupe: 'Filtre Volume Wyckoff (Optionnel)',
      },
      {
        cle: 'periodeMoyenneVolume',
        label: 'Période Moyenne de Volume',
        description: 'Nombre de bougies pour calculer le volume moyen de référence',
        type: 'number',
        valeurParDefaut: 20,
        min: 5,
        max: 100,
        step: 5,
        groupe: 'Filtre Volume Wyckoff (Optionnel)',
      },
      {
        cle: 'activerFiltreGrandesBougies',
        label: 'Activer le Filtre Grandes Bougies (V-Shape & Pinbar)',
        description: 'Exige que le Spring / UTAD soit formé de grandes bougies dynamiques ou d\'un rejet Pinbar violent',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre Grandes Bougies & V-Shape',
      },
      {
        cle: 'multiplicateurTailleATR',
        label: 'Seuil Multiplicateur ATR (Taille Totale)',
        description: 'Multiplicateur de l\'ATR pour qualifier une bougie de "Grande" (High - Low)',
        type: 'number',
        valeurParDefaut: 1.3,
        min: 1.0,
        max: 3.0,
        step: 0.1,
        groupe: 'Filtre Grandes Bougies & V-Shape',
      },
      {
        cle: 'exigerRetourSuperieurOuEgal',
        label: 'Exiger Bougie Retour >= Liquidation',
        description: 'En cas de V-Shape en 2/3 bougies, la bougie de réintégration doit être au moins aussi grande que la bougie de sortie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre Grandes Bougies & V-Shape',
      },
      {
        cle: 'maxBougiesHorsRange',
        label: 'Rapidité Maximale (Bougies Hors Range)',
        description: 'Nombre maximum de bougies tolérées en dehors du range avant réintégration',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 6,
        step: 1,
        groupe: 'Filtre Grandes Bougies & V-Shape',
      },
      {
        cle: 'ratioMecheRejetSimple',
        label: 'Ratio Mèche Rejet (Pinbar 1 Bougie)',
        description: 'Pour un Spring/UTAD en 1 bougie seule, fraction minimale de la bougie constituée par la mèche de rejet',
        type: 'number',
        valeurParDefaut: 0.40,
        min: 0.25,
        max: 0.80,
        step: 0.05,
        groupe: 'Filtre Grandes Bougies & V-Shape',
      },
      {
        cle: 'activerSpring',
        label: 'Détecter les Springs (Achats)',
        description: 'Active la détection des faux franchissements baissiers sous les supports de Range P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Signaux',
      },
      {
        cle: 'activerUTAD',
        label: 'Détecter les UTAD (Ventes)',
        description: 'Active la détection des Upthrusts haussiers au-dessus des résistances de Range P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Signaux',
      },
      {
        cle: 'afficherRanges',
        label: 'Afficher les Boîtes de Trading Range',
        description: 'Trace les zones rectangulaires délimitant les trading ranges P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherLignesNiveaux',
        label: 'Afficher les Lignes S/R avec Compteur de Retests',
        description: 'Trace les niveaux horizontaux de supports/résistances avec indication de la force et du nombre de retests',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherCiblesWyckoff',
        label: 'Projeter les Cibles de Cause à Effet',
        description: 'Trace les lignes horizontales d\'objectifs de prix calculés selon le comptage horizontal Wyckoff',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-10-07T00:00:00.000Z',
    misAJourLe: '2026-10-07T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Wyckoff Point & Figure (Spring & UTAD)
 * Combine le filtrage de bruit Point & Figure, la détection des Springs / UTAD
 * et un filtre de volume institutionnel débrayable.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 50) return { donnees: {}, primitives: {} };

    const res = calculerWyckoffPointAndFigure(bougies, parametres);
    return {
      donnees: res,
      primitives: {
        boites: res.boites,
        lignes: res.lignes,
        labels: res.labels
      },
      typeSpecial: 'wyckoff-point-figure'
    };
  }
};`
  },
  {
    id: 'script-fractal-zigzag',
    nom: 'ZigZag Fractal Multi-Niveaux (Multi-Depth)',
    description: 'Imbrique 3 échelles de ZigZag (Macro, Intermédiaire, Micro) pour décomposer les vagues fractales, mesurer la confluence 3/3 et détecter les essoufflements précoces.',
    auteur: 'TradeLog AI / SMC',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      profondeurMacro: 21,
      profondeurIntermediaire: 8,
      profondeurMicro: 3,
      lookbackBars: 600,
      afficherLignesMacro: true,
      afficherLignesIntermediaires: true,
      afficherLignesMicro: true,
      afficherLabelsMacro: true,
      afficherAlerteRetournement: true,
      afficherBadgeConfluence: true,
    },
    definitionsVariables: [
      {
        cle: 'profondeurMacro',
        label: 'Profondeur Vague Macro (HTF)',
        description: 'Sensibilité du ZigZag majeur définissant la grande orientation (défaut: 21)',
        type: 'number',
        valeurParDefaut: 21,
        min: 10,
        max: 60,
        step: 1,
        groupe: 'Échelles Fractales',
      },
      {
        cle: 'profondeurIntermediaire',
        label: 'Profondeur Vague Intermédiaire (MTF)',
        description: 'Sensibilité des sous-vagues de respiration et de swing (défaut: 8)',
        type: 'number',
        valeurParDefaut: 8,
        min: 5,
        max: 25,
        step: 1,
        groupe: 'Échelles Fractales',
      },
      {
        cle: 'profondeurMicro',
        label: 'Profondeur Micro-Vague (LTF)',
        description: 'Sensibilité de la micro-structure et des cassures internes (défaut: 3)',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 10,
        step: 1,
        groupe: 'Échelles Fractales',
      },
      {
        cle: 'lookbackBars',
        label: 'Historique de Bougies Analysé',
        description: 'Nombre de bougies récentes prises en compte pour le calcul',
        type: 'number',
        valeurParDefaut: 600,
        min: 100,
        max: 2000,
        step: 50,
        groupe: 'Échelles Fractales',
      },
      {
        cle: 'afficherLignesMacro',
        label: 'Afficher la Ligne Macro (Or Épais)',
        description: 'Trace la grande vague directrice sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage des Vagues',
      },
      {
        cle: 'afficherLignesIntermediaires',
        label: 'Afficher les Lignes Intermédiaires (Bleu)',
        description: 'Trace les vagues secondaires de swing',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage des Vagues',
      },
      {
        cle: 'afficherLignesMicro',
        label: 'Afficher les Lignes Micro (Cyan Pointillé)',
        description: 'Trace les micro-impulsions et respirations internes',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage des Vagues',
      },
      {
        cle: 'afficherLabelsMacro',
        label: 'Afficher les Labels HH / LL Macro',
        description: 'Indique les sommets et creux majeurs de la structure',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Analyses & Alertes',
      },
      {
        cle: 'afficherAlerteRetournement',
        label: 'Alerte Retournement Précoce (Micro CHoCH)',
        description: 'Alerte visuelle lorsque la micro-structure casse à contre-sens de la grande vague macro',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Analyses & Alertes',
      },
      {
        cle: 'afficherBadgeConfluence',
        label: 'Afficher le Badge de Confluence (3/3)',
        description: 'Affiche un badge de synthèse des 3 niveaux sur la dernière bougie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Analyses & Alertes',
      },
    ],
    creeLe: '2026-10-08T00:00:00.000Z',
    misAJourLe: '2026-10-08T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : ZigZag Fractal Multi-Niveaux
 * Superpose 3 niveaux fractals de vagues pour visualiser l'imbrication du marché.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 40) return { donnees: {}, primitives: {} };

    const res = calculerFractalZigZag(bougies, parametres);
    return {
      donnees: res,
      primitives: {
        boites: res.boites,
        lignes: res.lignes,
        labels: res.labels
      },
      typeSpecial: 'fractal-zigzag'
    };
  }
};`
  },
  {
    id: 'script-candlestick-patterns-repo32',
    nom: 'Candlesticks Patterns Identified (repo32)',
    description: 'Détection automatique de 15 figures en chandeliers japonais (Doji, Engulfing, Harami, Hammer, Morning/Evening Star, Kickers...) selon le script officiel TradingView de repo32 (mise à jour 1-17-26).',
    auteur: 'repo32 / TradeLog',
    version: '1.17.26',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      dojiSize: 0.05,
      activerFiltreTendance: false,
      trendBars: 5,
      bullColor: '#00E676',
      bearColor: '#F23645',
      dojiColor: '#FFFFFF',
      activerDoji: true,
      activerBearishHarami: true,
      activerBullishHarami: true,
      activerBearishEngulfing: true,
      activerBullishEngulfing: true,
      activerPiercingLine: true,
      activerBullishBelt: true,
      activerBullishKicker: true,
      activerBearishKicker: true,
      activerHangingMan: true,
      activerEveningStar: true,
      activerMorningStar: true,
      activerShootingStar: true,
      activerHammer: true,
      activerInvertedHammer: true,
    },
    definitionsVariables: [
      {
        cle: 'dojiSize',
        label: 'Taille Relative du Doji',
        description: 'Proportion maximale du corps par rapport à la hauteur totale (0.05 = 5%)',
        type: 'number',
        valeurParDefaut: 0.05,
        min: 0.01,
        max: 0.20,
        step: 0.01,
        groupe: 'Sensibilité & Tendance',
      },
      {
        cle: 'activerFiltreTendance',
        label: 'Activer le Filtre de Tendance',
        description: 'Filtre les motifs selon la tendance précédente des barres (désactivé par défaut comme dans la mise à jour 1-17-26 pour voir tous les motifs)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Sensibilité & Tendance',
      },
      {
        cle: 'trendBars',
        label: 'Nombre de Barres de Tendance',
        description: 'Nombre de bougies pour estimer la tendance précédente si le filtre est activé',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 50,
        step: 1,
        groupe: 'Sensibilité & Tendance',
      },
      {
        cle: 'bullColor',
        label: 'Couleur des Motifs Haussiers',
        description: 'Couleur des étiquettes haussières (Engulfing, Harami, Hammer, Morning Star...)',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Couleurs & Style',
      },
      {
        cle: 'bearColor',
        label: 'Couleur des Motifs Baissiers',
        description: 'Couleur des étiquettes baissières (Engulfing, Harami, Hanging Man, Evening Star...)',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Couleurs & Style',
      },
      {
        cle: 'dojiColor',
        label: 'Couleur du Doji',
        description: 'Couleur de l\'étiquette pour les bougies Doji',
        type: 'string',
        valeurParDefaut: '#FFFFFF',
        groupe: 'Couleurs & Style',
      },
      {
        cle: 'activerDoji',
        label: 'Détecter les Doji',
        description: 'Affiche les Dojis sur le graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBullishEngulfing',
        label: 'Bullish Engulfing (Avalement Haussier)',
        description: 'Affiche les avalements haussiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBearishEngulfing',
        label: 'Bearish Engulfing (Avalement Baissier)',
        description: 'Affiche les avalements baissiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBullishHarami',
        label: 'Bullish Harami (Harami Haussier)',
        description: 'Affiche les haramis haussiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBearishHarami',
        label: 'Bearish Harami (Harami Baissier)',
        description: 'Affiche les haramis baissiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerHammer',
        label: 'Hammer (Marteau "H")',
        description: 'Affiche les marteaux haussiers avec le label "H"',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerInvertedHammer',
        label: 'Inverted Hammer (Marteau Inversé "IH")',
        description: 'Affiche les marteaux inversés avec le label "IH"',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerMorningStar',
        label: 'Morning Star (Étoile du Matin)',
        description: 'Affiche les étoiles du matin sur 3 bougies',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerEveningStar',
        label: 'Evening Star (Étoile du Soir)',
        description: 'Affiche les étoiles du soir sur 3 bougies',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerShootingStar',
        label: 'Shooting Star (Étoile Filante)',
        description: 'Affiche les étoiles filantes baissières',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerHangingMan',
        label: 'Hanging Man (Pendu)',
        description: 'Affiche les pendus baissiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerPiercingLine',
        label: 'Piercing Line (Pénétrante Haussière)',
        description: 'Affiche les lignes pénétrantes',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBullishBelt',
        label: 'Bullish Belt (Ceinture Haussière)',
        description: 'Affiche les ceintures haussières (Belt Hold)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBullishKicker',
        label: 'Bullish Kicker',
        description: 'Affiche les kickers haussiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
      {
        cle: 'activerBearishKicker',
        label: 'Bearish Kicker',
        description: 'Affiche les kickers baissiers',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection des Motifs',
      },
    ],
    creeLe: '2026-10-09T00:00:00.000Z',
    misAJourLe: '2026-10-09T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Candlesticks Patterns Identified (repo32)
 * Détecte les 15 figures en chandeliers japonais selon le script TradingView de repo32.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 2) return { donnees: {}, primitives: {} };

    const res = calculerCandlestickPatterns(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'candlestick-patterns'
    };
  }
};`
  },
  {
    id: 'script-liquidation-reintegration',
    nom: 'Liquidation & Réintégration (Liq / Reint)',
    description: 'Détecte les setups exclusifs de sweep / liquidation suivis d\'une réintégration impulsive immédiate : Bougie 1 étendue (corps+mèches >= 1.75x moyenne), Bougie 2 au corps plein (>= 1.75x moyenne) et clôture millimétrée au niveau de l\'ouverture de départ (marge <= 5%).',
    auteur: 'TradeLog Strategy',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      toleranceDeficit: 0.3,
      toleranceDepassement: 200,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1,
      multiplicateurCorps2: 1.2,
      activerFiltreZigzag: true,
      profondeurZigzag: 5,
      afficherZigzag: false,
      couleurZigzag: '#06b6d4',
      activerAchat: true,
      activerVente: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq\\nReint',
    },
    definitionsVariables: [
      {
        cle: 'toleranceDeficit',
        label: 'Tolérance en Retrait (En deçà d\'Open 1)',
        description: 'Marge maximale admise si la réintégration reste un peu courte par rapport à l\'ouverture de départ (0.30 = 30% de la hauteur moyenne)',
        type: 'number',
        valeurParDefaut: 0.30,
        min: 0.01,
        max: 0.50,
        step: 0.01,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'toleranceDepassement',
        label: 'Tolérance en Dépassement Favorable',
        description: 'Marge élargie autorisée si la réintégration dépasse l\'ouverture de départ dans le sens du retournement (200 = 200% ou 2.0x la hauteur moyenne)',
        type: 'number',
        valeurParDefaut: 200,
        min: 0.05,
        max: 300,
        step: 0.05,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'activerFiltreTaille',
        label: 'Activer le Filtre de Taille & Impulsion',
        description: 'Exige que les bougies dépassent la moyenne récente pour confirmer un vrai sweep et un fort engagement',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'periodeHistorique',
        label: 'Période Récente de Référence',
        description: 'Nombre de bougies d\'historique servant à calculer la moyenne de référence',
        type: 'number',
        valeurParDefaut: 10,
        min: 3,
        max: 50,
        step: 1,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurBougie1',
        label: 'Multiplicateur Bougie 1 (Entière)',
        description: 'Multiplicateur minimum pour toute la bougie 1 de liquidation (corps + mèches) par rapport à la moyenne des tailles',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.5,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurCorps2',
        label: 'Multiplicateur Bougie 2 (Corps Pur)',
        description: 'Multiplicateur minimum pour le corps de la bougie 2 de réintégration (sans les mèches) par rapport à la moyenne des corps',
        type: 'number',
        valeurParDefaut: 1.2,
        min: 0.5,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'activerFiltreZigzag',
        label: 'Filtre Pic ZigZag (Creux/Sommet)',
        description: 'Exige impérativement que le Doji acheteur se forme sur un creux (plus bas) et le Doji vendeur sur un sommet (plus haut)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre de Structure ZigZag',
      },
      {
        cle: 'profondeurZigzag',
        label: 'Profondeur Pic ZigZag (Bougies)',
        description: 'Nombre de bougies antérieures devant être dépassées pour valider le pic (creux ou sommet)',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 50,
        step: 1,
        groupe: 'Filtre de Structure ZigZag',
      },
      {
        cle: 'afficherZigzag',
        label: 'Afficher Tracé ZigZag',
        description: 'Affiche visuellement les vagues et segments du ZigZag sur le graphique',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre de Structure ZigZag',
      },
      {
        cle: 'couleurZigzag',
        label: 'Couleur Tracé ZigZag',
        description: 'Couleur des segments reliant les creux et sommets ZigZag',
        type: 'string',
        valeurParDefaut: '#06b6d4',
        groupe: 'Filtre de Structure ZigZag',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Signaux d\'Achat (Long)',
        description: 'Affiche les signaux de réintégration haussière après liquidation vendeuse',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'activerVente',
        label: 'Activer Signaux de Vente (Short)',
        description: 'Affiche les signaux de réintégration baissière après liquidation acheteuse',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur de l\'étiquette acheteuse',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Couleurs & Style',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'étiquette vendeuse',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Couleurs & Style',
      },
      {
        cle: 'texteLabel',
        label: 'Texte Affiché sur le Graphique',
        description: 'Texte de l\'étiquette (utiliser \\n pour un retour à la ligne)',
        type: 'string',
        valeurParDefaut: 'Liq\\nReint',
        groupe: 'Couleurs & Style',
      },
    ],
    creeLe: '2026-10-11T00:00:00.000Z',
    misAJourLe: '2026-10-11T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable Autonome : Liquidation & Réintégration (Liq / Reint)
 * Détecte les setups impulsifs de sweep suivis d'une réintégration immédiate.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 2) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationReintegration(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-reintegration'
    };
  }
};`
  },
  {
    id: 'script-liquidation-sweep-combo',
    nom: 'Liq/Reint + Sweep Liquidité (BSL/SSL)',
    description: 'Combine le setup de chandelier Liquidation & Réintégration avec la détection de la liquidité balayée. Montre précisément la ligne du niveau SSL ou BSL qui a été balayé par la mèche extrême, la zone de sweep et le signal de reprise.',
    auteur: 'TradeLog Strategy',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      exigerLiquiditeBalayee: true,
      modeSelectionLiquidite: 'SCORE_OPTIMAL',
      sensibilitePivotLiquidite: 3,
      lookbackLiquidite: 80,
      distanceMinBougies: 3,
      reliefMinPivot: 0.5,
      penetrationMaxRatio: 1.5,
      penetrationMinRatio: 0.05,
      exigerNiveauIntact: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherLigneLiquidite: true,
      afficherZoneSweep: false,
      afficherBadgeScore: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'exigerLiquiditeBalayee',
        label: 'Exiger Liquidité Antérieure Balayée',
        description: 'Ne valide le setup QUE si le point extrême (mèche) a réellement balayé un creux (SSL) ou sommet (BSL) préalable',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Sélection de la Liquidité Adaptée',
      },
      {
        cle: 'modeSelectionLiquidite',
        label: 'Mode de Sélection de Liquidité',
        description: 'SCORE_OPTIMAL (compromis relief/pénétration/proximité), SWING_MAJEUR (plus fort relief) ou RECENT_VALIDE (premier niveau récent)',
        type: 'select',
        valeurParDefaut: 'SCORE_OPTIMAL',
        options: [
          { label: 'Score Optimal (Recommandé)', value: 'SCORE_OPTIMAL' },
          { label: 'Swing Majeur (Plus Fort Relief)', value: 'SWING_MAJEUR' },
          { label: 'Récent Valide (Structure Immédiate)', value: 'RECENT_VALIDE' },
        ],
        groupe: 'Sélection de la Liquidité Adaptée',
      },
      {
        cle: 'sensibilitePivotLiquidite',
        label: 'Sensibilité Détection Pivot',
        description: 'Nombre de bougies à gauche et à droite pour valider un sommet ou un creux',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 10,
        step: 1,
        groupe: 'Sélection de la Liquidité Adaptée',
      },
      {
        cle: 'lookbackLiquidite',
        label: 'Historique Recherche (Bougies)',
        description: 'Nombre maximal de bougies antérieures scannées pour trouver le niveau balayé',
        type: 'number',
        valeurParDefaut: 80,
        min: 10,
        max: 300,
        step: 10,
        groupe: 'Sélection de la Liquidité Adaptée',
      },
      {
        cle: 'distanceMinBougies',
        label: 'Distance Minimale (Bougies)',
        description: 'Écart minimal en bougies pour ignorer le micro-bruit interne immédiat',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 20,
        step: 1,
        groupe: 'Sélection de la Liquidité Adaptée',
      },
      {
        cle: 'reliefMinPivot',
        label: 'Relief Minimal du Pivot (Ratio)',
        description: 'Hauteur minimale du creux ou sommet par rapport à la taille moyenne d\'une bougie (0.5 = 50% de la taille moyenne)',
        type: 'number',
        valeurParDefaut: 0.5,
        min: 0.1,
        max: 3.0,
        step: 0.1,
        groupe: 'Proportionnalité & Pénétration',
      },
      {
        cle: 'penetrationMaxRatio',
        label: 'Pénétration Maximale Tolérée (Ratio)',
        description: 'Dépassement maximal au-delà du niveau pour éviter les cassures franches / breakouts violents (1.5 = 150%)',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 5.0,
        step: 0.1,
        groupe: 'Proportionnalité & Pénétration',
      },
      {
        cle: 'penetrationMinRatio',
        label: 'Pénétration Minimale Requise (Ratio)',
        description: 'Dépassement minimal nécessaire pour confirmer le déclenchement effectif des stop-loss (0.05 = 5%)',
        type: 'number',
        valeurParDefaut: 0.05,
        min: 0.01,
        max: 0.5,
        step: 0.01,
        groupe: 'Proportionnalité & Pénétration',
      },
      {
        cle: 'exigerNiveauIntact',
        label: 'Exiger Niveau Intact (Non-Mitigé)',
        description: 'Garantit que le niveau n\'a jamais été percé avant notre setup (liquidité fraîche)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Proportionnalité & Pénétration',
      },
      {
        cle: 'afficherBadgeScore',
        label: 'Afficher Badge de Score & Qualité',
        description: 'Affiche la note de pertinence sur 100 et le statut majeur/mineur sur l\'étiquette',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'toleranceDeficit',
        label: 'Tolérance en Retrait (En deçà d\'Open 1)',
        description: 'Marge maximale admise si la réintégration reste un peu courte par rapport à l\'ouverture de départ (0.05 = 5% de la hauteur moyenne)',
        type: 'number',
        valeurParDefaut: 0.05,
        min: 0.01,
        max: 0.20,
        step: 0.01,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'toleranceDepassement',
        label: 'Tolérance en Dépassement Favorable',
        description: 'Marge élargie autorisée si la réintégration dépasse l\'ouverture de départ dans le sens du retournement (0.25 = 25% de la hauteur moyenne)',
        type: 'number',
        valeurParDefaut: 0.25,
        min: 0.05,
        max: 1.00,
        step: 0.05,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'activerFiltreTaille',
        label: 'Activer le Filtre de Taille & Impulsion',
        description: 'Exige que les bougies dépassent la moyenne récente pour confirmer un vrai sweep et un fort engagement',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'periodeHistorique',
        label: 'Période Récente de Référence',
        description: 'Nombre de bougies d\'historique servant à calculer la moyenne de référence',
        type: 'number',
        valeurParDefaut: 10,
        min: 3,
        max: 50,
        step: 1,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurBougie1',
        label: 'Multiplicateur Bougie 1 (Entière)',
        description: 'Multiplicateur minimum pour toute la bougie 1 de liquidation (corps + mèches) par rapport à la moyenne des tailles',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurCorps2',
        label: 'Multiplicateur Bougie 2 (Corps Pur)',
        description: 'Multiplicateur minimum pour le corps de la bougie 2 de réintégration (sans les mèches) par rapport à la moyenne des corps',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Signaux d\'Achat (Long)',
        description: 'Affiche les signaux d\'achat (Spring / Sweep de creux SSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'activerVente',
        label: 'Activer Signaux de Vente (Short)',
        description: 'Affiche les signaux de vente (UTAD / Sweep de sommet BSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur de l\'étiquette et de la ligne de liquidité balayée acheteuse',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'étiquette et de la ligne de liquidité balayée vendeuse',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'texteLabel',
        label: 'Texte du Signal',
        description: 'Texte affiché sur le graphique au moment de la confirmation',
        type: 'string',
        valeurParDefaut: 'Liq/Reint',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'activerFiltreTendance',
        label: 'Activer Filtre de Tendance Globale',
        description: 'Exige que le signal aille dans le sens opposé à la tendance des barres précédentes',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'trendBars',
        label: 'Barres d\'Estimation de Tendance',
        description: 'Nombre de bougies pour estimer la tendance préalable',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 50,
        step: 1,
        groupe: 'Directions & Filtres',
      },
    ],
    creeLe: '2026-10-11T00:00:00.000Z',
    misAJourLe: '2026-10-11T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Liq/Reint + Sweep Liquidité (BSL/SSL)
 * Détecte le setup de réintégration et identifie la liquidité antérieure balayée.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepCombo(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-combo'
    };
  }
};`
  },
  {
    id: 'script-liquidation-sweep-pf',
    nom: 'Liq/Reint + Sweep Point & Figure (P&F)',
    description: 'Combine le setup de chandelier Liquidation & Réintégration avec la détection du palier de Support ou Résistance Point & Figure (P&F) le plus testé (« le niveau carré »). Trace le niveau P&F, la boîte de la cause Wyckoff et la zone de sweep.',
    auteur: 'TradeLog / Wyckoff P&F',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      exigerNiveauPFBalaye: true,
      modeTailleBox: 'auto_atr',
      periodeATR: 14,
      ratioBoxATR: 0.5,
      tailleBoxPips: 10,
      reversalCount: 3,
      minColonnesAlignees: 2,
      lookbackBars: 60,
      exigerPalierIntact: true,
      detecterDoubleLiquidation: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherLignePF: true,
      afficherZoneSweep: false,
      afficherBoiteCausePF: false,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'exigerNiveauPFBalaye',
        label: 'Exiger Palier P&F Balayé',
        description: 'Ne valide le setup QUE si la mèche extrême a percé un niveau carré de support ou résistance P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Grille Point & Figure',
      },
      {
        cle: 'modeTailleBox',
        label: 'Mode Taille de Boîte P&F',
        description: 'Calcul automatique selon l\'ATR ou pas fixe en pips',
        type: 'select',
        valeurParDefaut: 'auto_atr',
        options: [
          { label: 'Automatique (ATR Adaptatif)', value: 'auto_atr' },
          { label: 'Fixe en Pips', value: 'fixe' },
        ],
        groupe: 'Grille Point & Figure',
      },
      {
        cle: 'reversalCount',
        label: 'Nombre de Boîtes Retournement (Reversal)',
        description: 'Seuil de retournement pour changer de colonne (3 = standard Wyckoff)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Grille Point & Figure',
      },
      {
        cle: 'minColonnesAlignees',
        label: 'Min Colonnes Alignées (Palier Carré)',
        description: 'Nombre minimum de colonnes P&F arrêtées sur le même niveau pour valider un support/résistance carré (défaut: 2)',
        type: 'number',
        valeurParDefaut: 2,
        min: 2,
        max: 6,
        step: 1,
        groupe: 'Grille Point & Figure',
      },
      {
        cle: 'lookbackBars',
        label: 'Historique Analyse P&F (Bougies)',
        description: 'Nombre de bougies récentes analysées pour construire la consolidation P&F (défaut: 60)',
        type: 'number',
        valeurParDefaut: 60,
        min: 20,
        max: 200,
        step: 10,
        groupe: 'Grille Point & Figure',
      },
      {
        cle: 'exigerPalierIntact',
        label: 'Palier Intact Uniquement (Non Consommé)',
        description: 'Exige qu\'aucune bougie antérieure n\'ait clôturé au-delà du palier avant le setup (Unmitigated)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Fraîcheur & Précision de Liquidité',
      },
      {
        cle: 'detecterDoubleLiquidation',
        label: 'Détecter Doubles Liquidations (Re-Sweep)',
        description: 'Identifie si une 1ère incursion a eu lieu récemment et que le setup fait une 2ème liquidation de confirmation',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Fraîcheur & Précision de Liquidité',
      },
      {
        cle: 'afficherLignePF',
        label: 'Afficher Ligne Horizontale P&F',
        description: 'Trace le niveau horizontal du palier P&F carré balayé',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherBoiteCausePF',
        label: 'Afficher Boîte de Cause P&F',
        description: 'Affiche la boîte de consolidation Wyckoff proportionnelle à la largeur des colonnes alignées',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherZoneSweep',
        label: 'Afficher Zone de Sweep',
        description: 'Affiche la boîte rectangulaire illustrant l\'espace percé sous/sur le palier',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'toleranceDeficit',
        label: 'Tolérance en Retrait (En deçà d\'Open 1)',
        description: 'Marge maximale admise si la réintégration reste un peu courte (0.05 = 5%)',
        type: 'number',
        valeurParDefaut: 0.05,
        min: 0.01,
        max: 0.20,
        step: 0.01,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'toleranceDepassement',
        label: 'Tolérance en Dépassement Favorable',
        description: 'Marge élargie autorisée si la réintégration dépasse l\'ouverture (0.25 = 25%)',
        type: 'number',
        valeurParDefaut: 0.25,
        min: 0.05,
        max: 1.00,
        step: 0.05,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'activerFiltreTaille',
        label: 'Activer Filtre de Taille & Impulsion',
        description: 'Exige que les bougies dépassent la moyenne récente',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurBougie1',
        label: 'Multiplicateur Bougie 1 (Entière)',
        description: 'Taille minimale par rapport à la moyenne récente (défaut: 1.75x)',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurCorps2',
        label: 'Multiplicateur Bougie 2 (Corps Pur)',
        description: 'Taille minimale du corps par rapport à la moyenne des corps (défaut: 1.75x)',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Signaux d\'Achat (Long)',
        description: 'Affiche les springs et balayages de supports P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'activerVente',
        label: 'Activer Signaux de Vente (Short)',
        description: 'Affiche les UTAD et balayages de résistances P&F',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur de l\'étiquette et de la ligne de support P&F',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'étiquette et de la ligne de résistance P&F',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
    ],
    creeLe: '2026-10-12T00:00:00.000Z',
    misAJourLe: '2026-10-12T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Liq/Reint + Sweep Point & Figure (P&F)
 * Détecte le setup de réintégration et identifie le palier carré P&F balayé.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 10) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepPointFigure(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-pf'
    };
  }
};`
  },
  {
    id: 'script-liquidation-sweep-shved',
    nom: 'Liq/Reint + Sweep Shved Supply & Demand',
    description: 'Combine le setup de chandelier Liquidation & Réintégration avec les zones institutionnelles Shved Supply & Demand. Identifie quelle zone de Demande (Support) ou Offre (Résistance) a été balayée, en priorisant les zones les plus solides (PROVEN / grand nombre de retests) et en supportant l\'analyse multi-timeframe LTF.',
    auteur: 'TradeLog / Shved Strategy',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      exigerZoneShvedBalayee: true,
      forceMinimaleZone: 'TOUTES',
      minRetests: 0,
      timeframeSource: 'ACTUEL',
      lookbackMaxBars: 40,
      exigerZoneIntacte: true,
      detecterDoubleLiquidation: true,
      periodeATR: 7,
      zoneFuzzFactor: 0.75,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherZoneShved: false,
      afficherZoneSweep: false,
      afficherLigneConnexion: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'exigerZoneShvedBalayee',
        label: 'Exiger Zone Shved Balayée',
        description: 'Ne valide le setup QUE si la mèche extrême a percé une vraie zone Shved Supply ou Demand',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Zones Shved Supply & Demand',
      },
      {
        cle: 'forceMinimaleZone',
        label: 'Force Minimale de Zone Requise',
        description: 'Filtre de solidité institutionnelle (PROVEN_SEULEMENT = > 3 retests)',
        type: 'select',
        valeurParDefaut: 'TOUTES',
        options: [
          { label: 'Toutes les Zones (Untested, Verified, Proven)', value: 'TOUTES' },
          { label: 'Au moins Vérifiée (Verified & Proven)', value: 'VERIFIED_MIN' },
          { label: 'Prouvée / Majeure Uniquement (> 3 retests)', value: 'PROVEN_SEULEMENT' },
        ],
        groupe: 'Zones Shved Supply & Demand',
      },
      {
        cle: 'minRetests',
        label: 'Nombre Minimum de Retests',
        description: 'Seuil minimum de rebonds constatés (0 = inclut les zones fraîches immédiates)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 10,
        step: 1,
        groupe: 'Zones Shved Supply & Demand',
      },
      {
        cle: 'lookbackMaxBars',
        label: 'Fenêtre Récente (Lookback Bougies)',
        description: 'Nombre de bougies récentes analysées pour trouver la zone balayée (défaut: 40)',
        type: 'number',
        valeurParDefaut: 40,
        min: 10,
        max: 200,
        step: 5,
        groupe: 'Fraîcheur & Précision de Liquidité',
      },
      {
        cle: 'exigerZoneIntacte',
        label: 'Zone Intacte Uniquement (Non Consommée)',
        description: 'Exige qu\'aucune bougie antérieure n\'ait clôturé au-delà de la zone avant le setup (Unmitigated)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Fraîcheur & Précision de Liquidité',
      },
      {
        cle: 'detecterDoubleLiquidation',
        label: 'Détecter Doubles Liquidations (Re-Sweep)',
        description: 'Identifie si une 1ère incursion a eu lieu récemment et que le setup fait une 2ème liquidation de confirmation',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Fraîcheur & Précision de Liquidité',
      },
      {
        cle: 'timeframeSource',
        label: 'Unité de Temps Source (LTF / HTF)',
        description: 'Timeframe d\'analyse des zones (ACTUEL, M15, M5, H1, etc.)',
        type: 'string',
        valeurParDefaut: 'ACTUEL',
        groupe: 'Zones Shved Supply & Demand',
      },
      {
        cle: 'periodeATR',
        label: 'Période ATR Shved (Tolérance)',
        description: 'Période pour dimensionner l\'épaisseur dynamique de chaque zone',
        type: 'number',
        valeurParDefaut: 7,
        min: 3,
        max: 20,
        step: 1,
        groupe: 'Dimensions Shved',
      },
      {
        cle: 'zoneFuzzFactor',
        label: 'Facteur d\'Épaisseur Zone (ATR)',
        description: 'Multiplicateur de l\'ATR pour l\'épaisseur du rectangle de zone (défaut: 0.75)',
        type: 'number',
        valeurParDefaut: 0.75,
        min: 0.1,
        max: 2.0,
        step: 0.05,
        groupe: 'Dimensions Shved',
      },
      {
        cle: 'afficherZoneShved',
        label: 'Afficher Rectangle Zone Shved',
        description: 'Affiche la boîte de la zone d\'offre ou de demande balayée',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherZoneSweep',
        label: 'Afficher Boîte de Sweep',
        description: 'Affiche le rectangle semi-transparent sous/sur la zone',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherLigneConnexion',
        label: 'Afficher Ligne Médiane de Zone',
        description: 'Trace la ligne pointillée horizontale au centre de la zone',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'toleranceDeficit',
        label: 'Tolérance en Retrait (En deçà d\'Open 1)',
        description: 'Marge maximale admise si la réintégration reste un peu courte (0.05 = 5%)',
        type: 'number',
        valeurParDefaut: 0.05,
        min: 0.01,
        max: 0.20,
        step: 0.01,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'toleranceDepassement',
        label: 'Tolérance en Dépassement Favorable',
        description: 'Marge élargie autorisée si la réintégration dépasse l\'ouverture (0.25 = 25%)',
        type: 'number',
        valeurParDefaut: 0.25,
        min: 0.05,
        max: 1.00,
        step: 0.05,
        groupe: 'Règles de Proximité Asymétrique',
      },
      {
        cle: 'activerFiltreTaille',
        label: 'Activer Filtre de Taille & Impulsion',
        description: 'Exige que les bougies dépassent la moyenne récente',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurBougie1',
        label: 'Multiplicateur Bougie 1 (Entière)',
        description: 'Taille minimale par rapport à la moyenne récente (défaut: 1.75x)',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'multiplicateurCorps2',
        label: 'Multiplicateur Bougie 2 (Corps Pur)',
        description: 'Taille minimale du corps par rapport à la moyenne des corps (défaut: 1.75x)',
        type: 'number',
        valeurParDefaut: 1.75,
        min: 1.0,
        max: 5.0,
        step: 0.05,
        groupe: 'Filtres de Momentum',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Signaux d\'Achat (Long)',
        description: 'Affiche les sweeps de zones Demand (Support)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'activerVente',
        label: 'Activer Signaux de Vente (Short)',
        description: 'Affiche les sweeps de zones Supply (Résistance)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Filtres',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur de l\'étiquette et de la zone Demand',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'étiquette et de la zone Supply',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
    ],
    creeLe: '2026-10-12T00:00:00.000Z',
    misAJourLe: '2026-10-12T00:00:00.000Z',
    code: `/**
 * Indicateur Scriptable : Liq/Reint + Sweep Shved Supply & Demand
 * Détecte le setup de réintégration et identifie la zone Shved balayée.
 */
return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 10) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepShved(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-shved'
    };
  }
};`
  },
  {
    id: 'script-liq-sweep-chevauchement-extremes',
    nom: 'Liq/Reint + Sweep Chevauchement Extrêmes (Mèches)',
    description: 'Combine le setup Liquidation & Réintégration avec le chevauchement concentré sur les mèches extrêmes (Face Basse pour Spring, Face Haute pour UTAD). Trace un segment horizontal discontinu.',
    auteur: 'TradeLog Institutional',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      lookbackBars: 50,
      minBougiesChevauchement: 2,
      exigerPalierIntact: true,
      exigerNiveauBalaye: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherSegmentDiscontinue: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'lookbackBars',
        label: 'Historique des Mèches (Bougies)',
        description: 'Nombre de bougies antérieures scannées pour accumuler les mèches extrêmes',
        type: 'number',
        valeurParDefaut: 50,
        min: 10,
        max: 200,
        step: 5,
        groupe: 'Chevauchement des Extrêmes',
      },
      {
        cle: 'minBougiesChevauchement',
        label: 'Min Bougies de Chevauchement',
        description: 'Nombre minimum de mèches superposées sur le palier pour qualifier la liquidité',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Chevauchement des Extrêmes',
      },
      {
        cle: 'exigerPalierIntact',
        label: 'Exiger Palier Non Consommé (Unmitigated)',
        description: 'Exige qu\'aucune clôture antérieure ne soit passée au-delà du palier',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Chevauchement des Extrêmes',
      },
      {
        cle: 'exigerNiveauBalaye',
        label: 'Exiger Niveau Balayé',
        description: 'Filtre les signaux pour n\'afficher que ceux qui purgent une vraie zone extrême',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Chevauchement des Extrêmes',
      },
      {
        cle: 'afficherSegmentDiscontinue',
        label: 'Afficher Segment Discontinu',
        description: 'Trace le niveau de liquidité balayé sous forme de segment en ligne discontinue (dashed)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur du Spring et du segment face basse',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'UTAD et du segment face haute',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
    ],
    creeLe: '2026-10-14T00:00:00.000Z',
    misAJourLe: '2026-10-14T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepChevauchementExtremes(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-chevauchement-extremes'
    };
  }
};`
  },
  {
    id: 'script-liq-sweep-chevauchement-vague-opposee',
    nom: 'Liq/Reint + Sweep Chevauchement Vague Opposée (ZigZag)',
    description: 'Analyse le profil de chevauchement de la vague ZigZag opposée antérieure (descente pour Spring, montée pour UTAD) et trace un segment en ligne discontinue sur le palier balayé.',
    auteur: 'TradeLog Institutional',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      zigzagDepth: 4,
      zigzagDeviation: 0,
      zigzagBackstep: 2,
      lookbackBars: 100,
      minBougiesChevauchement: 2,
      exigerNiveauBalaye: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherSegmentDiscontinue: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'zigzagDepth',
        label: 'Sensibilité Pivots ZigZag (Depth)',
        description: 'Nombre de barres d\'isolation pour valider les vagues',
        type: 'number',
        valeurParDefaut: 4,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Structure ZigZag Vague Opposée',
      },
      {
        cle: 'minBougiesChevauchement',
        label: 'Min Bougies de Chevauchement',
        description: 'Seuil minimal de trafic dans la vague opposée',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Structure ZigZag Vague Opposée',
      },
      {
        cle: 'exigerNiveauBalaye',
        label: 'Exiger Niveau Balayé',
        description: 'Exige que le palier de la vague opposée ait été balayé par la mèche extrême',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Structure ZigZag Vague Opposée',
      },
      {
        cle: 'afficherSegmentDiscontinue',
        label: 'Afficher Segment Discontinu',
        description: 'Trace le niveau de la vague balayé en ligne discontinue (dashed)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur du Spring et du segment vague opposée',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'UTAD et du segment vague opposée',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
    ],
    creeLe: '2026-10-14T00:00:00.000Z',
    misAJourLe: '2026-10-14T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepChevauchementVagueOpposee(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-chevauchement-vague-opposee'
    };
  }
};`
  },
  {
    id: 'script-liq-sweep-chevauchement-multi-vagues',
    nom: 'Liq/Reint + Sweep Chevauchement Multi-Vagues (UOP)',
    description: 'Superpose les vagues ZigZag récentes et identifie la zone dense de chevauchement (bleu foncé) balayée par le pattern. Trace un segment en ligne discontinue.',
    auteur: 'TradeLog Institutional',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      nbVaguesSuperposees: 4,
      zigzagDepth: 4,
      zigzagDeviation: 0,
      zigzagBackstep: 2,
      seuilBougiesBleuFonce: 3,
      lookbackBars: 150,
      exigerNiveauBalaye: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      afficherSegmentDiscontinue: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
      activerFiltreTendance: false,
      trendBars: 5,
    },
    definitionsVariables: [
      {
        cle: 'nbVaguesSuperposees',
        label: 'Nombre de Vagues Superposées',
        description: 'Nombre de vagues ZigZag récentes superposées pour mesurer la concentration de liquidité',
        type: 'number',
        valeurParDefaut: 4,
        min: 1,
        max: 8,
        step: 1,
        groupe: 'Superposition Multi-Vagues UOP',
      },
      {
        cle: 'seuilBougiesBleuFonce',
        label: 'Seuil Zone Forte (Bougies)',
        description: 'Nombre minimum de bougies cumulées pour qualifier une zone dense de liquidité',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 10,
        step: 1,
        groupe: 'Superposition Multi-Vagues UOP',
      },
      {
        cle: 'exigerNiveauBalaye',
        label: 'Exiger Niveau Balayé',
        description: 'Exige qu\'une zone forte UOP ait été balayée par la mèche extrême',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Superposition Multi-Vagues UOP',
      },
      {
        cle: 'afficherSegmentDiscontinue',
        label: 'Afficher Segment Discontinu',
        description: 'Trace la zone UOP balayée sous forme de segment en ligne discontinue (dashed)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat',
        description: 'Couleur du Spring et du segment UOP',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente',
        description: 'Couleur de l\'UTAD et du segment UOP',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
    ],
    creeLe: '2026-10-14T00:00:00.000Z',
    misAJourLe: '2026-10-14T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationSweepChevauchementMultiVagues(bougies, parametres);
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-sweep-chevauchement-multi-vagues'
    };
  }
};`
  },
  {
    id: 'script-shved-mtf-broken-sr',
    nom: 'Détection de Liquidité : Shved S/R Actifs & Cassés (MTF)',
    description: 'Affiche les Supports et Résistances Shved retestés au moins une fois (jamais de niveau vierge) : niveaux ACTIFS en trait continu, niveaux CASSÉS en trait discontinu. Calculé sur une unité de temps inférieure (ex: M15) et projeté sur le graphique actuel (ex: H4). Sans texte ni rectangle.',
    auteur: 'Shved / TradeLog Institutional',
    version: '2.1.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      timeframeSource: 'M15',
      minRetests: 1,
      afficherNonCasses: true,
      afficherCasses: true,
      prolongerVersLePresent: false,
      afficherFaibles: false,
      afficherEtiquettes: false,
      periodeATR: 15,
      zoneFuzzFactor: 0.1,
      maxLookbackBars: 200,
      bullColor: '#10b981',
      bearColor: '#ef4444',
    },
    definitionsVariables: [
      {
        cle: 'maxLookbackBars',
        label: 'Historique Récent (Bougies)',
        description: 'Nombre de bougies récentes analysées pour détecter les niveaux de liquidité (ex: 150-200 bougies pour se concentrer sur les niveaux récents)',
        type: 'number',
        valeurParDefaut: 200,
        min: 30,
        max: 1000,
        step: 10,
        groupe: 'Fraîcheur & Historique Récent',
      },
      {
        cle: 'timeframeSource',
        label: 'Unité de Temps Source (MTF)',
        description: 'Unité de temps analysée pour détecter les S/R Shved (ex: M15, M30, H1) projetée sur le graphique actuel',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Graphique Actuel', value: 'ACTUEL' },
          { label: 'M1 (1 minute)', value: 'M1' },
          { label: 'M5 (5 minutes)', value: 'M5' },
          { label: 'M15 (15 minutes)', value: 'M15' },
          { label: 'M30 (30 minutes)', value: 'M30' },
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
          { label: 'D1 (Journalier)', value: 'D1' },
        ],
        groupe: 'Multi-Timeframe (MTF)',
      },
      {
        cle: 'periodeATR',
        label: 'Période ATR',
        description: 'Période de l\'ATR servant à dimensionner chaque niveau Shved',
        type: 'number',
        valeurParDefaut: 15,
        min: 3,
        max: 50,
        step: 1,
        groupe: 'Paramètres Shved',
      },
      {
        cle: 'zoneFuzzFactor',
        label: 'Zone Fuzz Factor',
        description: 'Épaisseur de la zone en fraction d\'ATR (0.1 = niveaux très fins et précis)',
        type: 'number',
        valeurParDefaut: 0.1,
        min: 0.05,
        max: 2,
        step: 0.05,
        groupe: 'Paramètres Shved',
      },
      {
        cle: 'minRetests',
        label: 'Nombre Minimum de Retests',
        description: 'Exige au moins ce nombre de retests (ignore strictement les niveaux vierges sans retest)',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Filtrage des Niveaux',
      },
      {
        cle: 'afficherNonCasses',
        label: 'Afficher les Niveaux Actifs',
        description: 'Supports / résistances jamais clôturés au-delà (trait continu)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtrage des Niveaux',
      },
      {
        cle: 'afficherCasses',
        label: 'Afficher les Niveaux Cassés',
        description: 'Supports / résistances clôturés au-delà (trait discontinu)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtrage des Niveaux',
      },
      {
        cle: 'prolongerVersLePresent',
        label: 'Prolonger les Niveaux Cassés',
        description: 'Prolonge le trait discontinu des niveaux cassés jusqu\'à la bougie courante (sinon il s\'arrête à la cassure)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Visuels & Segments',
      },
      {
        cle: 'afficherFaibles',
        label: 'Afficher les Zones Faibles',
        description: 'Inclut les niveaux issus de fractals secondaires / faibles',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtrage des Niveaux',
      },
      {
        cle: 'afficherEtiquettes',
        label: 'Afficher le Prix en Étiquette',
        description: 'Affiche uniquement le niveau de prix en étiquette discrète (sans texte encombrant)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Visuels & Segments',
      },
      {
        cle: 'bullColor',
        label: 'Couleur des Supports',
        description: 'Couleur des supports (continu = actif, discontinu = cassé)',
        type: 'string',
        valeurParDefaut: '#10b981',
        groupe: 'Visuels & Segments',
      },
      {
        cle: 'bearColor',
        label: 'Couleur des Résistances',
        description: 'Couleur des résistances (continu = active, discontinu = cassée)',
        type: 'string',
        valeurParDefaut: '#ef4444',
        groupe: 'Visuels & Segments',
      },
    ],
    creeLe: '2026-10-14T00:00:00.000Z',
    misAJourLe: '2026-10-16T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 5) return { donnees: {}, primitives: {} };

    // Appel du module Shved Broken S/R MTF avec projection en segments discontinus
    const res = calculerShvedBrokenSRMTF(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'shved-broken-sr-mtf'
    };
  }
};`
  },
  {
    id: 'script-liq-sweep-shved-plus-fort',
    nom: 'Liq/Reint + Liquidité Shved la Plus Forte (MTF)',
    description: 'Quand le Doji personnalisé (Liq/Reint = Spring / UTAD) se forme, identifie tous les supports / résistances Shved balayés par sa mèche et retient le PLUS FORT (le plus retesté avant le pattern). Affiche la force du niveau et la liquidité totale récupérée. Segment en ligne discontinue.',
    auteur: 'TradeLog Institutional',
    version: '1.2.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      timeframeSource: 'M15',
      periodeATR: 15,
      zoneFuzzFactor: 0.1,
      maxLookbackBars: 200,
      lookbackMaxBarsAvantPattern: 100,
      minRetests: 1,
      afficherFaibles: false,
      exigerNiveauBalaye: true,
      afficherNiveauxShved: true,
      afficherNiveauxCasses: true,
      afficherTousDojis: true,
      toleranceDeficit: 0.05,
      toleranceDepassement: 0.25,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.75,
      multiplicateurCorps2: 1.75,
      activerAchat: true,
      activerVente: true,
      activerFiltreTendance: false,
      trendBars: 5,
      afficherForceDansLabel: true,
      afficherBadgeScore: true,
      scoreMinimum: 0,
      activerFiltreProportionnalite: false,
      ratioProportionMin: 0.15,
      ratioProportionMax: 1.5,
      afficherAutresNiveaux: false,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
    },
    definitionsVariables: [
      {
        cle: 'maxLookbackBars',
        label: 'Historique Récent (Bougies)',
        description: 'Nombre de bougies récentes analysées pour calculer les niveaux Shved (ex: 150-200 pour cibler la liquidité récente)',
        type: 'number',
        valeurParDefaut: 200,
        min: 30,
        max: 1000,
        step: 10,
        groupe: 'Fraîcheur & Historique Récent',
      },
      {
        cle: 'lookbackMaxBarsAvantPattern',
        label: 'Âge Max du Niveau avant le Pattern',
        description: 'Nombre maximum de bougies entre la création du niveau et le Doji (ex: 100 bougies pour ne balayer que des niveaux récents, 0 = sans limite)',
        type: 'number',
        valeurParDefaut: 100,
        min: 0,
        max: 500,
        step: 5,
        groupe: 'Fraîcheur & Historique Récent',
      },
      {
        cle: 'timeframeSource',
        label: 'Unité de Temps des Niveaux (MTF)',
        description: 'Unité de temps sur laquelle les niveaux Shved sont calculés puis projetés sur le graphique',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Graphique Actuel', value: 'ACTUEL' },
          { label: 'M5 (5 minutes)', value: 'M5' },
          { label: 'M15 (15 minutes)', value: 'M15' },
          { label: 'M30 (30 minutes)', value: 'M30' },
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
        ],
        groupe: 'Multi-Timeframe (MTF)',
      },
      {
        cle: 'periodeATR',
        label: 'Période ATR',
        description: 'Période de l\'ATR servant à dimensionner chaque niveau Shved',
        type: 'number',
        valeurParDefaut: 15,
        min: 3,
        max: 50,
        step: 1,
        groupe: 'Paramètres Shved',
      },
      {
        cle: 'zoneFuzzFactor',
        label: 'Zone Fuzz Factor',
        description: 'Épaisseur de la zone en fraction d\'ATR (0.1 = niveaux très fins)',
        type: 'number',
        valeurParDefaut: 0.1,
        min: 0.05,
        max: 2,
        step: 0.05,
        groupe: 'Paramètres Shved',
      },
      {
        cle: 'minRetests',
        label: 'Retests Minimum avant le Pattern',
        description: 'Un niveau n\'est retenu que s\'il a été retesté au moins ce nombre de fois AVANT le Doji',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Règles de Liquidité',
      },
      {
        cle: 'exigerNiveauBalaye',
        label: 'Exiger un Niveau Balayé',
        description: 'N\'affiche le pattern que s\'il a balayé au moins un niveau Shved',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Règles de Liquidité',
      },
      {
        cle: 'afficherBadgeScore',
        label: 'Afficher le Score de Liquidité [0-100]',
        description: 'Affiche un badge épuré du score de liquidité institutionnelle sur le signal (ex: [85] ou [95 ⭐])',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Score de Liquidité SMC & Proportionnalité',
      },
      {
        cle: 'scoreMinimum',
        label: 'Score de Liquidité Minimum Requis',
        description: 'Filtre anti-bruit : n\'affiche les signaux que si le niveau atteint au moins ce score (0 = désactivé)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 100,
        step: 5,
        groupe: 'Score de Liquidité SMC & Proportionnalité',
      },
      {
        cle: 'activerFiltreProportionnalite',
        label: 'Filtre Proportionnalité (Liquidation / Montagne)',
        description: 'Exige que la taille de la liquidation soit proportionnelle à la hauteur moyenne des rejets du niveau Shved',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Score de Liquidité SMC & Proportionnalité',
      },
      {
        cle: 'ratioProportionMin',
        label: 'Proportion Minimale (Bougie 1 / Rejet Shved)',
        description: 'Taille minimale de la liquidation par rapport à la montagne Shved (0.15 = 15%)',
        type: 'number',
        valeurParDefaut: 0.15,
        min: 0.05,
        max: 1.0,
        step: 0.05,
        groupe: 'Score de Liquidité SMC & Proportionnalité',
      },
      {
        cle: 'ratioProportionMax',
        label: 'Proportion Maximale (Bougie 1 / Rejet Shved)',
        description: 'Taille maximale autorisée pour éviter les crashs incontrôlés (1.50 = 150%)',
        type: 'number',
        valeurParDefaut: 1.50,
        min: 0.50,
        max: 5.0,
        step: 0.1,
        groupe: 'Score de Liquidité SMC & Proportionnalité',
      },
      {
        cle: 'afficherForceDansLabel',
        label: 'Afficher la Force du Niveau',
        description: 'Ajoute sous le pattern le nombre de retests du niveau le plus fort (ex: 5x) et le nombre de niveaux balayés',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherAutresNiveaux',
        label: 'Afficher les Autres Niveaux Balayés',
        description: 'Trace en pointillés fins les niveaux balayés moins forts',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Signal Achat (Spring)',
        description: 'Couleur du Spring et de son niveau balayé',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Signal Vente (UTAD)',
        description: 'Couleur de l\'UTAD et de son niveau balayé',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Visuels & Graphique',
      },
      {
        cle: 'afficherNiveauxShved',
        label: 'Afficher les Supports & Résistances Shved',
        description: 'Trace sur le graphique tous les supports et résistances Shved pour visualiser les niveaux de liquidité environnants',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: "Vision d'Ensemble & Contexte",
      },
      {
        cle: 'afficherNiveauxCasses',
        label: 'Afficher les Niveaux Shved Cassés',
        description: 'Affiche également les niveaux Shved déjà franchis (en traits pointillés discrets)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: "Vision d'Ensemble & Contexte",
      },
      {
        cle: 'afficherTousDojis',
        label: 'Afficher Tous les Dojis (même sans S/R)',
        description: 'Affiche tous les signaux de chandelier Liq/Reint (Spring/UTAD) pour repérer ceux qui n\'ont pas balayé de niveau Shved',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: "Vision d'Ensemble & Contexte",
      },
    ],
    creeLe: '2026-10-16T00:00:00.000Z',
    misAJourLe: '2026-10-16T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 10) return { donnees: {}, primitives: {} };

    // Doji personnalisé + niveau Shved le plus fort balayé (MTF)
    const res = calculerSweepNiveauShvedLePlusFort(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liq-sweep-shved-plus-fort'
    };
  }
};`
  },
  {
    id: 'script-sandbox-doji-shved-plage',
    nom: 'Sandbox : Doji Liq/Reint + S/R Shved (Plage Ciblée)',
    description: 'Version bac à sable épurée et pas à pas : reproduit le Doji personnalisé en direct et n\'affiche QUE les supports/résistances Shved existant dans la plage reliant le creux/sommet antérieur au Doji. Choix libre entre segments continus (solid) ou discontinus (dashed).',
    auteur: 'TradeLog Sandbox',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      timeframeSource: 'M15',
      periodeATR: 2,
      zoneFuzzFactor: 0.01,
      minRetests: 0,
      afficherNiveauxCasses: true,
      maxReculRecherche: 100,
      exigerDebutEtFinDansPlage: true,
      filtrerParDirectionSetup: true,
      sectionnerNiveauxAnterieurs: true,
      topNiveauxScore: 3,
      scoreMinimum: 0,
      afficherScoreSurLigne: true,
      styleLignesSupport: 'dashed',
      styleLignesResistance: 'dashed',
      epaisseurLignes: 2,
      bornerALaPlage: true,
      toleranceDeficit: 0.30,
      toleranceDepassement: 2.0,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.0,
      multiplicateurCorps2: 1.2,
      activerAchat: true,
      activerVente: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
      texteLabel: 'Liq/Reint',
    },
    definitionsVariables: [
      {
        cle: 'topNiveauxScore',
        label: 'Filtre Top N Niveaux (Score Élevé)',
        description: 'Affiche uniquement les N meilleurs supports ou résistances ayant le plus grand score (ex: 1, 3, 5, ou 0 pour tout afficher)',
        type: 'number',
        valeurParDefaut: 3,
        min: 0,
        max: 10,
        step: 1,
        groupe: 'Score de Liquidité (Top N)',
      },
      {
        cle: 'scoreMinimum',
        label: 'Score Minimum Requis (0 à 100)',
        description: 'Score minimal de liquidité pour qu\'un niveau soit conservé sur le graphique (0 = aucun seuil)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 100,
        step: 5,
        groupe: 'Score de Liquidité (Top N)',
      },
      {
        cle: 'afficherScoreSurLigne',
        label: 'Afficher Score sur le Segment',
        description: 'Affiche la valeur du score directement sur chaque ligne de support/résistance (ex: "Sup [85 pts]")',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Score de Liquidité (Top N)',
      },
      {
        cle: 'styleLignesSupport',
        label: 'Style des Lignes de Support',
        description: 'Style de tracé des supports Shved : discontinu (dashed) ou continu (solid)',
        type: 'select',
        valeurParDefaut: 'dashed',
        options: [
          { label: 'Discontinu (Pointillés)', value: 'dashed' },
          { label: 'Continu (Plein)', value: 'solid' },
        ],
        groupe: 'Style des Supports & Résistances',
      },
      {
        cle: 'styleLignesResistance',
        label: 'Style des Lignes de Résistance',
        description: 'Style de tracé des résistances Shved : discontinu (dashed) ou continu (solid)',
        type: 'select',
        valeurParDefaut: 'dashed',
        options: [
          { label: 'Discontinu (Pointillés)', value: 'dashed' },
          { label: 'Continu (Plein)', value: 'solid' },
        ],
        groupe: 'Style des Supports & Résistances',
      },
      {
        cle: 'epaisseurLignes',
        label: 'Épaisseur des Lignes',
        description: 'Épaisseur des segments de support et résistance sur le graphique',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 5,
        step: 1,
        groupe: 'Style des Supports & Résistances',
      },
      {
        cle: 'filtrerParDirectionSetup',
        label: 'Filtrer par Sens (Support Achat / Résist. Vente)',
        description: 'Si activé, affiche uniquement les Supports pour un setup Achat et uniquement les Résistances pour un setup Vente',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Plage Temporelle Ciblée',
      },
      {
        cle: 'exigerDebutEtFinDansPlage',
        label: 'Épuration Totale (Début et Fin dans Plage)',
        description: 'Si activé, affiche UNIQUEMENT les S/R dont le début ET la fin sont compris à l\'intérieur de la plage temporelle ciblée',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Plage Temporelle Ciblée',
      },
      {
        cle: 'bornerALaPlage',
        label: 'Borner à la Plage Ciblée',
        description: 'Si activé, les segments démarrent exactement à la bougie du creux/sommet précédent et s\'arrêtent au Doji',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Plage Temporelle Ciblée',
      },
      {
        cle: 'maxReculRecherche',
        label: 'Recul Max Extrême Précédent (Bougies)',
        description: 'Nombre maximal de bougies antérieures pour trouver le creux ou sommet précédent créant la plage',
        type: 'number',
        valeurParDefaut: 100,
        min: 10,
        max: 300,
        step: 10,
        groupe: 'Plage Temporelle Ciblée',
      },
      {
        cle: 'timeframeSource',
        label: 'Unité de Temps Shved (MTF)',
        description: 'Timeframe sur lequel les supports/résistances Shved sont détectés',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Graphique Actuel', value: 'ACTUEL' },
          { label: 'M5 (5 minutes)', value: 'M5' },
          { label: 'M15 (15 minutes)', value: 'M15' },
          { label: 'M30 (30 minutes)', value: 'M30' },
          { label: 'H1 (1 heure)', value: 'H1' },
          { label: 'H4 (4 heures)', value: 'H4' },
        ],
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'afficherNiveauxCasses',
        label: 'Afficher Niveaux Shved Cassés',
        description: 'Affiche également les niveaux Shved rompus s\'ils ont existé dans la plage',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'minRetests',
        label: 'Retests Minima Shved',
        description: 'Nombre de touches minimales pour retenir un niveau (0 = zones vierges acceptées)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 10,
        step: 1,
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'periodeATR',
        label: 'Période ATR Shved',
        description: 'Période de calcul de la volatilité ATR pour dimensionner les zones Shved (défaut: 2)',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 50,
        step: 1,
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'zoneFuzzFactor',
        label: 'Zone Fuzz Factor (Épaisseur)',
        description: 'Multiplicateur ATR pour l\'épaisseur de la zone Shved (défaut: 0.01 = très fin)',
        type: 'number',
        valeurParDefaut: 0.01,
        min: 0.001,
        max: 2,
        step: 0.005,
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'sectionnerNiveauxAnterieurs',
        label: 'Sectionner Niveaux Antérieurs (Retests Locaux)',
        description: 'Si un niveau a débuté avant la plage mais possède des retests à l\'intérieur, il est sectionné au début de la plage pour créer un nouveau niveau local (Option A + Option 1)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Supports & Résistances Shved',
      },
      {
        cle: 'toleranceDeficit',
        label: 'Tolérance Retrait Doji (Déficit)',
        description: 'Tolérance si la réintégration reste un peu courte sous Open1 (0.30 = 30%)',
        type: 'number',
        valeurParDefaut: 0.30,
        min: 0.01,
        max: 0.50,
        step: 0.01,
        groupe: 'Doji Personnalisé (Liq / Reint)',
      },
      {
        cle: 'toleranceDepassement',
        label: 'Tolérance Dépassement Favorable',
        description: 'Tolérance si la réintégration dépasse Open1 dans le sens favorable (2.0 = 200%)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 0.1,
        max: 3.0,
        step: 0.1,
        groupe: 'Doji Personnalisé (Liq / Reint)',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Achat (Spring)',
        description: 'Détecte les setups acheteurs',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'activerVente',
        label: 'Activer Vente (UTAD)',
        description: 'Détecte les setups vendeurs',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Achat / Support',
        description: 'Couleur pour le Spring et les supports',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Couleurs',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Vente / Résistance',
        description: 'Couleur pour l\'UTAD et les résistances',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Couleurs',
      },
      {
        cle: 'texteLabel',
        label: 'Texte Affiché',
        description: 'Texte principal de l\'étiquette sur le graphique',
        type: 'string',
        valeurParDefaut: 'Liq/Reint',
        groupe: 'Couleurs',
      },
    ],
    creeLe: '2026-10-18T00:00:00.000Z',
    misAJourLe: '2026-10-18T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 10) return { donnees: {}, primitives: {} };

    const res = calculerSandboxDojiShvedPlage(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'sandbox-doji-shved-plage'
    };
  }
};`
  },
  {
    id: 'script-orchestrateur-smc',
    nom: "Chef d'Orchestre SMC (Doji + Shved + UOP)",
    description: "Orchestre la stratégie complète : détection de Dojis personnalisés, score de liquidité Shved sur 100, validation par range de confirmation (3 bougies sans casser le SL) et Take Profit Optimal issu de l'Overlap Profile proportionnel au score.",
    auteur: 'TradeLog Strategy',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: true,
    collecteActive: true,
    parametres: {
      nbBougiesConfirmation: 3,
      afficherSetupsAnnules: false,
      bornerRangeConfirmationParAmplitudeDoji: true,
      typeVerificationBorneRange: 'CLOTURE',
      multiplicateurAmplitudeBorneRange: 1.0,
      masquerSetupsTermines: true,
      modeCalculTP: 'ENERGIE_FRICTION',
      palierTPVise: 'TP1',
      peagePalierUOP: 100,
      coutParATR: 50,
      coutFrictionFortOverlap: 0.5,
      coutFrictionMoyenOverlap: 1.0,
      coutFrictionFaibleOverlap: 2.0,
      seuilFortOverlap: 4.0,
      seuilFaibleOverlap: 2.0,
      margeSecuriteDevantPalier: 0.15,
      pointsParRetest: 100,
      plafondCarburantRetests: 400,
      bonusMecheProfonde: 1.6,
      bonusMecheNormale: 1.3,
      seuilScoreGrandMouvement: 70,
      modeVisuel: 'EPURE',
      afficherPointDoji: true,
      afficherPointsLiquidation: true,
      afficherSegmentSR: true,
      afficherPaliersUOP: true,
      afficherProfilVolumeUOP: true,
      afficherSegmentSL: true,
      afficherSegmentTP: true,
      afficherOrderBlocksProteges: true,
      activerCalqueFractalHTF: true,
      timeframeMaitreFractal: '4h',
      plageRechercheHTF: 'PLAGE_RANGE_DOJI',
      dureeSegmentsCibles: 3,
      activerZigZagDynamique: true,
      zigzagDepthMin: 1,
      zigzagDepthMax: 8,
      zigzagDepth: 4,
      nbVaguesSuperposees: 10,
      activerAchat: true,
      activerVente: true,
      activerFiltreTaille: true,
      periodeHistorique: 10,
      multiplicateurBougie1: 1.0,
      multiplicateurCorps2: 1.2,
      toleranceDeficit: 0.30,
      toleranceDepassement: 2.0,
      maxReculRecherche: 100,
      timeframeSource: 'M15',
      exigerAutorouteUOP: true,
      minTauxChevauchementAutoroute: 3.0,
      activerFiltrePlageTP: true,
      maxReculPlageTP: 100,
      activerTPCibleLiquiditeSR: false,
      comportementAbsenceSR: 'REPLI_TP_UOP',
      tauxMinChevauchementTrajetSR: 1.5,
      couvertureMinTrajetSRPourcent: 70,
      typeChevauchementUOP: 'CORPS_ET_MECHES',
      poidsCorpsUOP: 1.0,
      poidsMecheUOP: 1.0,
      bullColor: '#00E676',
      bearColor: '#F23645',
    },
    definitionsVariables: [
      {
        cle: 'modeVisuel',
        label: 'Mode d\'Affichage Graphique',
        description: 'EPURE (point discret + micro-segments chirurgicaux sans texte lourd) ou COMPLET (avec étiquettes détaillées)',
        type: 'select',
        valeurParDefaut: 'EPURE',
        options: [
          { label: 'Épuré Minimaliste (Recommandé)', value: 'EPURE' },
          { label: 'Complet & Détaillé', value: 'COMPLET' },
        ],
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherPointDoji',
        label: 'Point Discret sur le Doji',
        description: 'Affiche un point discret sur la mèche basse (Achat) ou haute (Vente) du Doji',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherPointsLiquidation',
        label: 'Badge Points Liquidation (Carburant)',
        description: 'Affiche un badge discret sur le Doji indiquant la quantité de liquidité captée (ex: ⚡ 450 pts)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherSegmentSR',
        label: 'Segment S/R Shved Balayé',
        description: 'Affiche le support ou la résistance Shved balayée en pointillés fins',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherPaliersUOP',
        label: 'Micro-segments Paliers UOP (Percés / Murs)',
        description: 'Affiche de courts micro-segments pointillés pour chaque palier d\'overlap UOP analysé (cyan pour percé, orange pour mur bloquant)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherProfilVolumeUOP',
        label: '📊 Histogramme Volume Profile du Setup (UOP)',
        description: 'Affiche à partir de la 3ème bougie de confirmation l\'histogramme horizontal du taux de chevauchement qui a permis de déterminer le TP',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherSegmentSL',
        label: 'Micro-segment Stop Loss (SL)',
        description: 'Affiche le petit segment horizontal rouge du Stop Loss',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'afficherSegmentTP',
        label: 'Micro-segment Take Profit (TP)',
        description: 'Affiche le petit segment horizontal vert du Take Profit Optimal avec son ratio R:R',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'dureeSegmentsCibles',
        label: 'Longueur Segments SL/TP (Bougies)',
        description: 'Nombre de bougies de largeur pour les micro-segments horizontaux de SL et TP',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 15,
        step: 1,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      {
        cle: 'nbBougiesConfirmation',
        label: 'Bougies de Confirmation (Range)',
        description: 'Nombre de bougies consécutives observées après le Doji pour valider le setup (défaut: 3)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Validation du Range (Confirmation)',
      },
      {
        cle: 'afficherSetupsAnnules',
        label: 'Afficher les Setups Annulés',
        description: 'Affiche un repère discret sur les signaux invalidés par une sortie du range',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Validation du Range (Confirmation)',
      },
      {
        cle: 'bornerRangeConfirmationParAmplitudeDoji',
        label: 'Borner le Range (3 Bougies) par Clôture B2 + Amplitude Doji',
        description: 'Exige que chacune des 3 bougies du range reste comprise entre le SL et Close(B2) + AmplitudeDuDoji (en Achat) ou Close(B2) - AmplitudeDuDoji (en Vente)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Validation du Range (Confirmation)',
      },
      {
        cle: 'typeVerificationBorneRange',
        label: 'Vérification de la Borne Haute/Basse du Range',
        description: 'Choisir si c\'est la clôture (Close) ou toute la bougie (mèche comprise High/Low) qui ne doit pas dépasser Close(B2) ± AmplitudeDuDoji',
        type: 'select',
        valeurParDefaut: 'CLOTURE',
        options: [
          { label: 'Clôture des 3 bougies (Close)', value: 'CLOTURE' },
          { label: 'Bougie entière avec mèche (High / Low)', value: 'MECHE' },
        ],
        groupe: 'Validation du Range (Confirmation)',
      },
      {
        cle: 'multiplicateurAmplitudeBorneRange',
        label: 'Multiplicateur d\'Amplitude du Doji pour le Range',
        description: 'Multiplicateur appliqué à l\'amplitude du Doji pour définir la borne du range (1.0 = Close(B2) ± 1x AmplitudeDuDoji)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.25,
        max: 5.0,
        step: 0.25,
        groupe: 'Validation du Range (Confirmation)',
      },
      {
        cle: 'masquerSetupsTermines',
        label: 'Masquer Setups Passés (TP ou SL Atteint)',
        description: 'Épuration active : retire du graphique les setups dont l\'objectif TP ou le Stop Loss a déjà été touché par la suite',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés (Zéro Surcharge)',
      },
      // ─── 🚀 Moteur d'Énergie & Coût des Péages UOP ───
      {
        cle: 'modeCalculTP',
        label: 'Méthode de Calcul du TP Optimal',
        description: 'ENERGIE_FRICTION (Moteur dynamique : Carburant vs Péages UOP) ou STANDARD_SHVED (Proportionnalité directe)',
        type: 'select',
        valeurParDefaut: 'ENERGIE_FRICTION',
        options: [
          { label: 'Énergie & Friction UOP (Recommandé)', value: 'ENERGIE_FRICTION' },
          { label: 'Standard Shved (TP1 / TP2)', value: 'STANDARD_SHVED' },
        ],
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'peagePalierUOP',
        label: 'Péage Palier UOP (Points de Carburant)',
        description: 'Coût en points pour traverser et percer un mur de liquidité / palier vierge UOP (défaut: 100 pts)',
        type: 'number',
        valeurParDefaut: 100,
        min: 0,
        max: 500,
        step: 10,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'coutParATR',
        label: 'Consommation par Unité d\'ATR',
        description: 'Consommation continue de base en points de carburant par tranche de 1 ATR de distance parcourue',
        type: 'number',
        valeurParDefaut: 50,
        min: 5,
        max: 200,
        step: 5,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'coutFrictionFortOverlap',
        label: 'Coût Friction : Fort Overlap (Autoroute)',
        description: 'Multiplicateur de consommation dans les zones à fort chevauchement (défaut: 0.5x)',
        type: 'number',
        valeurParDefaut: 0.5,
        min: 0.1,
        max: 3.0,
        step: 0.1,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'coutFrictionMoyenOverlap',
        label: 'Coût Friction : Overlap Moyen (Standard)',
        description: 'Multiplicateur de consommation dans les zones à chevauchement standard (défaut: 1.0x)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.2,
        max: 4.0,
        step: 0.1,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'coutFrictionFaibleOverlap',
        label: 'Coût Friction : Faible Overlap (Zone Vierge)',
        description: 'Multiplicateur de consommation dans les zones peu négociées / déséquilibres (défaut: 2.0x)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 0.5,
        max: 10.0,
        step: 0.2,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'seuilFortOverlap',
        label: 'Seuil Fort Overlap (Bougies)',
        description: 'Nombre de bougies de chevauchement requis pour qualifier une zone d\'autoroute fluide (défaut: 4.0)',
        type: 'number',
        valeurParDefaut: 4.0,
        min: 1.0,
        max: 15.0,
        step: 0.5,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'seuilFaibleOverlap',
        label: 'Seuil Faible Overlap (Bougies)',
        description: 'Seuil de bougies en dessous duquel la zone est considérée comme vierge / difficile (défaut: 2.0)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 0.5,
        max: 10.0,
        step: 0.5,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'margeSecuriteDevantPalier',
        label: 'Marge Sécurité devant Palier Bloquant (% ATR)',
        description: 'Distance de sécurité avant un mur infranchissable pour garantir la sortie avant rejet (défaut: 0.15 = 15% d\'ATR)',
        type: 'number',
        valeurParDefaut: 0.15,
        min: 0.0,
        max: 0.50,
        step: 0.05,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'exigerAutorouteUOP',
        label: 'Exiger une Autoroute UOP en Face',
        description: 'Rejette le setup si le marché en face n\'a pas de vraie autoroute (zone à faible chevauchement uniquement)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'minTauxChevauchementAutoroute',
        label: 'Taux Min de Chevauchement Autoroute',
        description: 'Nombre minimum moyen de bougies par palier pour qualifier une vraie autoroute fluide (défaut: 3.0)',
        type: 'number',
        valeurParDefaut: 3.0,
        min: 1.0,
        max: 10.0,
        step: 0.5,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'pointsParRetest',
        label: 'Carburant par Retest S/R Balayé',
        description: 'Nombre de points de carburant injectés par rebond antérieur sur le support ou la résistance (défaut: 100 pts)',
        type: 'number',
        valeurParDefaut: 100,
        min: 20,
        max: 500,
        step: 10,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'plafondCarburantRetests',
        label: 'Plafond Carburant des Retests S/R',
        description: 'Plafond maximal de carburant attribuable au cumul des retests (défaut: 400 pts)',
        type: 'number',
        valeurParDefaut: 400,
        min: 100,
        max: 1500,
        step: 50,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'bonusMecheProfonde',
        label: 'Multiplicateur Mèche Profonde (> 1.2 ATR)',
        description: 'Coefficient multiplicateur appliqué si la mèche s\'enfonce profondément au-delà du S/R (défaut: 1.6x)',
        type: 'number',
        valeurParDefaut: 1.6,
        min: 1.0,
        max: 3.0,
        step: 0.1,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'bonusMecheNormale',
        label: 'Multiplicateur Mèche Normale (0.5 - 1.2 ATR)',
        description: 'Coefficient multiplicateur si la mèche pénètre normalement au-delà du S/R (défaut: 1.3x)',
        type: 'number',
        valeurParDefaut: 1.3,
        min: 1.0,
        max: 2.0,
        step: 0.1,
        groupe: "Moteur d'Énergie & Coût des Péages UOP",
      },
      {
        cle: 'palierTPVise',
        label: 'Palier TP Visé',
        description: 'TP1 (1er palier garanti par défaut), TP2 (2ème palier), TP3 (3ème palier), AUTO (calcul dynamique selon énergie ou score)',
        type: 'select',
        valeurParDefaut: 'TP1',
        options: [
          { label: '1er Palier (TP1 - Objectif Rapide / Défaut)', value: 'TP1' },
          { label: '2ème Palier (TP2 - Grand Mouvement)', value: 'TP2' },
          { label: '3ème Palier (TP3 - Extension Maximale)', value: 'TP3' },
          { label: 'Automatique (Dynamique / Moteur Énergie)', value: 'AUTO' },
        ],
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'typeChevauchementUOP',
        label: 'Traitement Anatomique des Bougies UOP',
        description: 'CORPS_ET_MECHES (Prend en compte toute la bougie : corps + mèches = 1.0), PONDERE (Corps=1.0, Mèches=0.25) ou CORPS_SEUL',
        type: 'select',
        valeurParDefaut: 'CORPS_ET_MECHES',
        options: [
          { label: 'Corps et Mèches (Toute la bougie High..Low - Recommandé)', value: 'CORPS_ET_MECHES' },
          { label: 'Pondéré (Corps = 1.0, Mèches = 0.25)', value: 'PONDERE' },
          { label: 'Corps Seul (Ignore les mèches)', value: 'CORPS_SEUL' },
        ],
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'poidsCorpsUOP',
        label: 'Poids du Corps de Bougie UOP',
        description: 'Densité de liquidité accordée au corps réel de la bougie (défaut: 1.0)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.5,
        max: 3.0,
        step: 0.1,
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'poidsMecheUOP',
        label: 'Poids des Mèches de Bougie UOP',
        description: 'Densité de liquidité accordée aux mèches des bougies (défaut: 1.0)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.0,
        max: 1.0,
        step: 0.05,
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'seuilScoreGrandMouvement',
        label: 'Seuil Score pour Grand Mouvement (TP2 en Mode Standard)',
        description: 'Score Shved à partir duquel on vise TP2 au lieu de TP1 grâce à la liquidité massive (défaut: 70 pts)',
        type: 'number',
        valeurParDefaut: 70,
        min: 30,
        max: 100,
        step: 5,
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'scoreMinimumShved',
        label: 'Score Shved Minimum Requis',
        description: 'Seuil minimal de score pour autoriser le déclenchement d\'un setup (0 = tout accepter)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 95,
        step: 5,
        groupe: 'Take Profit Optimal & Proportionnalité',
      },
      {
        cle: 'activerAchat',
        label: 'Activer Setups Achat (Spring)',
        description: 'Détecte les setups acheteurs',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'activerVente',
        label: 'Activer Setups Vente (UTAD)',
        description: 'Détecte les setups vendeurs',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions',
      },
      {
        cle: 'bullColor',
        label: 'Couleur Achat / Support',
        description: 'Couleur pour l\'achat et ses cibles',
        type: 'string',
        valeurParDefaut: '#00E676',
        groupe: 'Couleurs',
      },
      {
        cle: 'bearColor',
        label: 'Couleur Vente / Résistance',
        description: 'Couleur pour la vente et ses cibles',
        type: 'string',
        valeurParDefaut: '#F23645',
        groupe: 'Couleurs',
      },
      // ─── 🌊 ZigZag Dynamique (de 1 à 8 selon la taille de la liquidation du Doji) ───
      {
        cle: 'activerZigZagDynamique',
        label: 'Activer ZigZag Dynamique (1 à 8 selon Doji)',
        description: 'Fait varier automatiquement zigzagDepth de 1 à 8 dans le Profil de Chevauchement selon la taille de la liquidation (notre Doji personnalisé)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Vagues ZigZag Dynamiques (Score /100)',
      },
      {
        cle: 'zigzagDepthMin',
        label: 'Taille Min des Vagues ZigZag (Petite Liquidation)',
        description: 'Profondeur minimale du ZigZag lorsque notre Doji de liquidation est petit (défaut: 1)',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 8,
        step: 1,
        groupe: 'Vagues ZigZag Dynamiques (Score /100)',
      },
      {
        cle: 'zigzagDepthMax',
        label: 'Taille Max des Vagues ZigZag (Forte Liquidation)',
        description: 'Profondeur maximale du ZigZag lorsque notre Doji de liquidation est massif (défaut: 8, max: 8)',
        type: 'number',
        valeurParDefaut: 8,
        min: 1,
        max: 8,
        step: 1,
        groupe: 'Vagues ZigZag Dynamiques (Score /100)',
      },
      // ─── 🎯 Filtre Plage TP UOP ───
      {
        cle: 'activerFiltrePlageTP',
        label: 'Activer Filtre Plage TP UOP',
        description: 'Exige que le Doji forme l\'extrême absolu de toute la plage entre la bougie contenant le prix du TP UOP et le Doji',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Filtre Plage TP UOP',
      },
      {
        cle: 'maxReculPlageTP',
        label: 'Recul Max Recherche Bougie TP',
        description: 'Nombre maximal de bougies de recul dans le passé pour identifier la bougie contenant le TP',
        type: 'number',
        valeurParDefaut: 100,
        min: 10,
        max: 300,
        step: 10,
        groupe: 'Filtre Plage TP UOP',
      },
      // ─── 🧲 Cible de Liquidité S/R Actif + Trajet Chevauchement UOP ───
      {
        cle: 'activerTPCibleLiquiditeSR',
        label: 'Activer TP sur S/R Actif + Trajet Chevauchement',
        description: 'Cherche un Support (Vente) ou une Résistance (Achat) toujours actif (non cassé) comme cible de liquidité TP, à condition que tout le trajet ait un bon taux de chevauchement UOP',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Cible de Liquidité S/R Actif + Chevauchement',
      },
      {
        cle: 'comportementAbsenceSR',
        label: 'Comportement si aucun S/R Actif avec Trajet valide',
        description: 'Choisir entre basculer sur le TP normal du profil de chevauchement UOP ou rejeter strictement le setup si aucun S/R actif valide n\'est trouvé',
        type: 'select',
        valeurParDefaut: 'REPLI_TP_UOP',
        options: [
          { label: 'Repli sur le TP UOP normal (Souple)', value: 'REPLI_TP_UOP' },
          { label: 'Rejeter le setup (Strict - S/R obligatoire)', value: 'REJETER_SETUP' },
        ],
        groupe: 'Cible de Liquidité S/R Actif + Chevauchement',
      },
      {
        cle: 'tauxMinChevauchementTrajetSR',
        label: 'Taux Moyen Min. de Chevauchement du Trajet S/R',
        description: 'Taux moyen minimal de chevauchement (en bougies) exigé sur tout le trajet entre l\'entrée et le S/R actif (défaut: 1.5)',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 8.0,
        step: 0.25,
        groupe: 'Cible de Liquidité S/R Actif + Chevauchement',
      },
      {
        cle: 'couvertureMinTrajetSRPourcent',
        label: 'Couverture Minimale du Trajet S/R (%)',
        description: 'Pourcentage minimal du trajet [Entrée ➔ S/R] devant être couvert par des barres de chevauchement UOP sans trou majeur (défaut: 70%)',
        type: 'number',
        valeurParDefaut: 70,
        min: 20,
        max: 100,
        step: 5,
        groupe: 'Cible de Liquidité S/R Actif + Chevauchement',
      },
      // ─── 🔬 Mode Cockpit Fractal HTF ➔ LTF (Backtest Manuel) ───
      {
        cle: 'afficherOrderBlocksProteges',
        label: '📦 Afficher les Rectangles d\'Order Blocks Protégés',
        description: 'Trace les rectangles des Order Blocks classiques SMC protégés dans la plage du setup [SL ➔ Close(B2) ± AmplitudeDoji] et met en évidence le Dernier OB Protégé',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Mode Cockpit Fractal HTF ➔ LTF (Backtest Manuel)',
      },
      {
        cle: 'activerCalqueFractalHTF',
        label: '🏛️ Activer le Calque Maître HTF en Timeframe LTF (M15 / M30)',
        description: 'Lorsque vous basculez en M15 ou M30 pendant le Replay Manuel, conserve à l\'écran la Grande Plage Protégée H4, le Grand TP H4, les Order Blocks LTF internes et détecte les seconds setups LTF sans filtre UOP',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Mode Cockpit Fractal HTF ➔ LTF (Backtest Manuel)',
      },
      {
        cle: 'timeframeMaitreFractal',
        label: 'Timeframe Maître HTF (Plage & Grand TP)',
        description: 'Timeframe supérieur utilisé pour déterminer la plage protégée [SL_HTF ➔ Close(B2) ± AmplitudeDoji] et le Grand TP Premier (défaut: 4h)',
        type: 'select',
        valeurParDefaut: '4h',
        options: [
          { label: 'H4 (4 Heures - Recommandé)', value: '4h' },
          { label: 'H1 (1 Heure)', value: '1h' },
          { label: 'D1 (Journalier)', value: '1d' },
          { label: 'M30 (30 Minutes)', value: '30m' },
        ],
        groupe: 'Mode Cockpit Fractal HTF ➔ LTF (Backtest Manuel)',
      },
      {
        cle: 'plageRechercheHTF',
        label: '📏 Plage de Prix de Recherche HTF',
        description: 'Délimite la zone de prix du setup HTF dans laquelle on recherche les Order Blocks et confirmations LTF (entre SL HTF et Clôture B2 du Doji index 0, ou toute la plage)',
        type: 'select',
        valeurParDefaut: 'PLAGE_RANGE_DOJI',
        options: [
          { label: 'SL ➔ Clôture Bougie 2 (Doji index 0)', value: 'SL_VERS_CLOTURE_B2' },
          { label: 'Plage Range Doji (SL ➔ Clôture B2 ± Amplitude)', value: 'PLAGE_RANGE_DOJI' },
          { label: 'Toute la Plage (SL HTF ➔ Grand TP HTF)', value: 'SL_VERS_TP_HTF' },
        ],
        groupe: 'Mode Cockpit Fractal HTF ➔ LTF (Backtest Manuel)',
      },
    ],
    creeLe: '2026-10-18T00:00:00.000Z',
    misAJourLe: '2026-10-18T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 15) return { donnees: {}, primitives: {} };

    const res = calculerOrchestrateurSMC(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'orchestrateur-smc'
    };
  }
};`
  },
  {
    id: 'script-orchestrateur-aimant-tp',
    nom: '🧲 Orchestrateur SMC v2 — Aimant TP & Autoroute',
    description:
      'Nouvelle version à priorité inversée : cherche d\'abord un Support/Résistance Shved intact (Aimant TP), valide l\'autoroute UOP avec tolérance adaptative aux nids-de-poule selon la liquidité du S/R cible, puis confirme avec le Doji existant et le range de 3 bougies.',
    auteur: 'TradeLog Strategie',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      timeframeSource: 'M15',
      maxLookbackBars: 1000,
      scoreMinLiquiditeAimant: 25,
      minRatioRR: 1.0,
      distanceMinTPATR: 0.5,
      zigzagDepth: 4,
      nbVaguesSuperposees: 10,
      typeChevauchementUOP: 'CORPS_ET_MECHES',
      poidsCorpsUOP: 1.0,
      poidsMecheUOP: 1.0,
      seuilTauxPalierAutoroute: 1.5,
      tauxMinMoyenBase: 1.5,
      baseMaxTrouTotalPourcent: 15,
      bonusMaxTrouTotalPourcent: 35,
      baseMaxTrouContiguPourcent: 10,
      bonusMaxTrouContiguPourcent: 25,
      attenuationSeuilMoyenMax: 0.35,
      modeScoreZoneAvantNidDePoule: 'INTENSITE',
      nbBougiesConfirmation: 3,
      bornerRangeConfirmation: false,
      multiplicateurAmplitudeBorneRange: 1.5,
      afficherSetupsAnnules: false,
      masquerSetupsTermines: true,
      modeVisuel: 'EPURE',
      afficherAimantsActifs: true,
      afficherNidsDePoule: true,
      couleurNidDePouleMaxOverlap: '#06B6D4',
      afficherSegmentSR: true,
      afficherSegmentSL: true,
      afficherSegmentTP: true,
      afficherPointDoji: true,
      dureeSegmentsCibles: 3,
      bullColor: '#00E676',
      bearColor: '#F23645',
    },
    definitionsVariables: [
      {
        cle: 'timeframeSource',
        label: 'Timeframe Shved (Aimant S/R)',
        description: 'Unité de temps des niveaux Shved utilisés comme aimants TP (ex: M15, H1, ACTUEL)',
        type: 'select',
        valeurParDefaut: 'M15',
        options: [
          { label: 'Même que le graphique (ACTUEL)', value: 'ACTUEL' },
          { label: 'M15', value: 'M15' },
          { label: 'M30', value: 'M30' },
          { label: 'H1', value: 'H1' },
          { label: 'H4', value: 'H4' },
        ],
        groupe: 'Priorité 1 — Aimant Liquidité S/R (TP)',
      },
      {
        cle: 'scoreMinLiquiditeAimant',
        label: 'Score Min Liquidité S/R (/100)',
        description: 'Liquidité minimale requise pour qu\'un Support/Résistance intact soit retenu comme aimant TP',
        type: 'number',
        valeurParDefaut: 25,
        min: 0,
        max: 95,
        step: 5,
        groupe: 'Priorité 1 — Aimant Liquidité S/R (TP)',
      },
      {
        cle: 'minRatioRR',
        label: 'Ratio R:R Minimum',
        description: 'Ratio Risque/Récompense minimum entre le SL du Doji et l\'aimant TP S/R',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.3,
        max: 5.0,
        step: 0.1,
        groupe: 'Priorité 1 — Aimant Liquidité S/R (TP)',
      },
      {
        cle: 'seuilTauxPalierAutoroute',
        label: 'Seuil Palier Nid-de-Poule',
        description: 'Un palier UOP sous ce taux de chevauchement est compté comme un nid-de-poule sur la route',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 5.0,
        step: 0.25,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'tauxMinMoyenBase',
        label: 'Chevauchement Moyen de Base',
        description: 'Taux moyen minimum requis sur le trajet quand la liquidité du S/R vaut 0',
        type: 'number',
        valeurParDefaut: 1.5,
        min: 0.5,
        max: 5.0,
        step: 0.25,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'baseMaxTrouTotalPourcent',
        label: 'Tolérance Base Trous Totaux (%)',
        description: '% maximal du trajet en nids-de-poule pour un S/R faible (liquidité 0)',
        type: 'number',
        valeurParDefaut: 15,
        min: 0,
        max: 50,
        step: 1,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'bonusMaxTrouTotalPourcent',
        label: 'Bonus Liquidité Trous Totaux (%)',
        description: '% supplémentaire de nids-de-poule toléré quand l\'aimant atteint 100/100 de liquidité',
        type: 'number',
        valeurParDefaut: 35,
        min: 0,
        max: 60,
        step: 1,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'baseMaxTrouContiguPourcent',
        label: 'Tolérance Base Plus Gros Trou (%)',
        description: '% maximal d\'un seul nid-de-poule continu pour un S/R faible',
        type: 'number',
        valeurParDefaut: 10,
        min: 0,
        max: 40,
        step: 1,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'bonusMaxTrouContiguPourcent',
        label: 'Bonus Liquidité Plus Gros Trou (%)',
        description: '% supplémentaire toléré sur un seul nid-de-poule pour un aimant majeur (100/100)',
        type: 'number',
        valeurParDefaut: 25,
        min: 0,
        max: 50,
        step: 1,
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'modeScoreZoneAvantNidDePoule',
        label: 'Mesure Zone Juste Avant Nid-de-Poule',
        description: 'Critère pour élire la plus forte zone de chevauchement située juste avant un nid-de-poule (sens Entrée ➔ TP) et colorer son rectangle',
        type: 'select',
        valeurParDefaut: 'INTENSITE',
        options: [
          { label: 'Intensité (Pic de chevauchement juste avant)', value: 'INTENSITE' },
          { label: 'Masse totale (Cumul du bloc juste avant)', value: 'MASSE_TOTALE' },
        ],
        groupe: 'Priorité 2 — Autoroute & Tolérance Nids-de-Poule',
      },
      {
        cle: 'nbBougiesConfirmation',
        label: 'Bougies de Confirmation (Range)',
        description: 'Nombre de bougies consécutives suivant le Doji devant respecter le SL (défaut: 3)',
        type: 'number',
        valeurParDefaut: 3,
        min: 1,
        max: 10,
        step: 1,
        groupe: 'Priorité 3 — Doji & Confirmation',
      },
      {
        cle: 'bornerRangeConfirmation',
        label: 'Borner aussi le Haut du Range',
        description: 'Optionnel : annule si le prix part trop vite pendant les 3 bougies (défaut: désactivé pour rester souple)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Priorité 3 — Doji & Confirmation',
      },
      {
        cle: 'afficherAimantsActifs',
        label: 'Afficher Aimants TP en Direct',
        description: 'Trace en pointillés l\'aimant Achat/Vente actif devant la dernière bougie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés',
      },
      {
        cle: 'afficherNidsDePoule',
        label: 'Afficher Zones Nids-de-Poule Tolérées',
        description: 'Affiche de discrètes boîtes orange aux endroits où la route contient un trou toléré',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Visuels Épurés',
      },
      {
        cle: 'couleurNidDePouleMaxOverlap',
        label: 'Couleur Nid-de-Poule Max Chevauchement',
        description: 'Couleur spéciale du rectangle pour le nid-de-poule précédé par la plus grosse zone de chevauchement',
        type: 'select',
        valeurParDefaut: '#06B6D4',
        options: [
          { label: 'Cyan Vif (Recommandé)', value: '#06B6D4' },
          { label: 'Jaune Doré', value: '#FACC15' },
          { label: 'Magenta Vif', value: '#EC4899' },
          { label: 'Bleu Électrique', value: '#3B82F6' },
        ],
        groupe: 'Visuels Épurés',
      },
      {
        cle: 'modeVisuel',
        label: 'Mode d\'Affichage',
        description: 'EPURE ou COMPLET avec badges textuels détaillés',
        type: 'select',
        valeurParDefaut: 'EPURE',
        options: [
          { label: 'Épuré Minimaliste', value: 'EPURE' },
          { label: 'Complet & Détaillé', value: 'COMPLET' },
        ],
        groupe: 'Visuels Épurés',
      },
    ],
    creeLe: '2026-12-03T00:00:00.000Z',
    misAJourLe: '2026-12-03T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    const res = calculerOrchestrateurAimantTP(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'orchestrateur-aimant-tp'
    };
  }
};`
  },
  {
    id: 'script-liquidation-reintegration-ltf',
    nom: '💧 Liquidation & Réintégration LTF (Calibré Mes Trades)',
    description:
      'Détecte la liquidation + réintégration par le mouvement pur du prix (mèche pure ou clôture hors S/R suivie de réintégration, sans pattern Doji), analysée en Lower Timeframe (ex: M15 pour graphique H4) et calibrée sur vos 249 trades.',
    auteur: 'TradeLog Strategie',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      timeframeLTF: 'AUTO',
      modeLiquidation: 'MECHE_OU_CLOTURE',
      sensibilitePivotLTF: 5,
      minRetestsSR: 1,
      maxBougiesHorsSR: 6,
      ageMaxSRBougiesLTF: 60,
      profondeurMinSweepATR: 0.15,
      profondeurMaxSweepATR: 2.5,
      maxLookbackBougiesGraph: 300,
      activerAchat: true,
      activerVente: true,
      modeVisuel: 'EPURE',
      afficherLigneSR: true,
      afficherPointExtremeSweep: true,
      afficherBadgeSignal: true,
      bullColor: '#00E676',
      bearColor: '#F23645',
    },
    definitionsVariables: [
      {
        cle: 'timeframeLTF',
        label: 'Timeframe LTF Analysé',
        description: 'AUTO descend automatiquement (H4 ➔ M15, D1 ➔ H1, H1 ➔ M15) selon vos données M1, ou forcez un TF manuel',
        type: 'select',
        valeurParDefaut: 'AUTO',
        options: [
          { label: 'Automatique (Recommandé : H4 ➔ M15)', value: 'AUTO' },
          { label: 'M5', value: 'M5' },
          { label: 'M15', value: 'M15' },
          { label: 'M30', value: 'M30' },
          { label: 'H1', value: 'H1' },
          { label: 'Timeframe du Graphique (ACTUEL)', value: 'ACTUEL' },
        ],
        groupe: 'Multi-Timeframe (LTF ➔ HTF)',
      },
      {
        cle: 'modeLiquidation',
        label: 'Type de Liquidation Accepté',
        description: 'MECHE_OU_CLOTURE (calibré : 46% mèche pure / 54% clôture hors S/R observés sur vos trades)',
        type: 'select',
        valeurParDefaut: 'MECHE_OU_CLOTURE',
        options: [
          { label: 'Mèche ou Clôture + Réintégration (Recommandé)', value: 'MECHE_OU_CLOTURE' },
          { label: 'Clôture hors S/R obligatoire', value: 'CLOTURE_OBLIGATOIRE' },
          { label: 'Mèche pure seulement', value: 'MECHE_PURE_SEULEMENT' },
        ],
        groupe: 'Mécanique Prix Pure (Sans Doji)',
      },
      {
        cle: 'sensibilitePivotLTF',
        label: 'Sensibilité des Pivots S/R (LTF)',
        description: 'Bougies à gauche/droite requises pour former un S/R (5 = compromis sélectif calibré)',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 12,
        step: 1,
        groupe: 'Mécanique Prix Pure (Sans Doji)',
      },
      {
        cle: 'minRetestsSR',
        label: 'Touches Préalables Minimum sur le S/R',
        description: 'Exige un niveau déjà testé avant liquidation (1 = réduit nettement le bruit et monte le Lift WIN à ~1.89x)',
        type: 'number',
        valeurParDefaut: 1,
        min: 0,
        max: 5,
        step: 1,
        groupe: 'Filtres Calibrés (WIN vs LOSS)',
      },
      {
        cle: 'maxBougiesHorsSR',
        label: 'Durée Max hors S/R (Bougies LTF)',
        description: 'Nombre max de bougies LTF passées hors niveau avant réintégration (6 = P90 sur vos trades M15)',
        type: 'number',
        valeurParDefaut: 6,
        min: 1,
        max: 20,
        step: 1,
        groupe: 'Filtres Calibrés (WIN vs LOSS)',
      },
      {
        cle: 'ageMaxSRBougiesLTF',
        label: 'Âge Max du S/R Liquidé (Bougies LTF)',
        description: 'Privilégie les S/R LTF frais (les WIN ont une moyenne de 13.7 bougies en M15 contre 20 pour les LOSS)',
        type: 'number',
        valeurParDefaut: 60,
        min: 10,
        max: 300,
        step: 5,
        groupe: 'Filtres Calibrés (WIN vs LOSS)',
      },
      {
        cle: 'profondeurMinSweepATR',
        label: 'Profondeur Min du Sweep (ATR LTF)',
        description: 'Dépassement minimum au-delà du niveau S/R en multiples d\'ATR LTF (défaut: 0.15)',
        type: 'number',
        valeurParDefaut: 0.15,
        min: 0.02,
        max: 1.5,
        step: 0.05,
        groupe: 'Filtres Calibrés (WIN vs LOSS)',
      },
      {
        cle: 'profondeurMaxSweepATR',
        label: 'Profondeur Max du Sweep (ATR LTF)',
        description: 'Évite les vraies cassures violentes au-delà du niveau (défaut: 2.5 ATR)',
        type: 'number',
        valeurParDefaut: 2.5,
        min: 0.5,
        max: 6.0,
        step: 0.25,
        groupe: 'Filtres Calibrés (WIN vs LOSS)',
      },
      {
        cle: 'activerAchat',
        label: 'Signaux Achat (Purge Support)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Visuels',
      },
      {
        cle: 'activerVente',
        label: 'Signaux Vente (Purge Résistance)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Visuels',
      },
      {
        cle: 'modeVisuel',
        label: 'Mode d\'Affichage',
        type: 'select',
        valeurParDefaut: 'EPURE',
        options: [
          { label: 'Épuré Minimaliste', value: 'EPURE' },
          { label: 'Complet & Détaillé', value: 'COMPLET' },
        ],
        groupe: 'Directions & Visuels',
      },
      {
        cle: 'afficherLigneSR',
        label: 'Tracer la Ligne S/R Purgée',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Directions & Visuels',
      },
    ],
    creeLe: '2026-12-07T00:00:00.000Z',
    misAJourLe: '2026-12-07T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 25) return { donnees: {}, primitives: {} };

    const res = calculerLiquidationReintegrationLTF(bougies, {
      ...parametres,
      donneesM1: donneesM1,
      chartTimeframe: timeframe
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'liquidation-reintegration-ltf'
    };
  }
};`
  },
  {
    id: 'script-order-blocks-proteges-vagues',
    nom: '🛡️ Order Blocks Protégés par Vague (V1 vs V2)',
    description:
      'Détecte les Order Blocks par vague structurelle (défaut : Vague 2 + OB Extrême + Sweep), filtre les zones Premium (> 50 %) et applique le Plan de Guerre auto-adaptatif par UT (Maturation & Expiration auto, Survie + Anti-enlisement + Coussin SL +10 % + Frais courtier réalistes + R:R net ≥ 2, BE 65 %, SL -0.5R).',
    auteur: 'TradeLog Strategie',
    version: '2.4.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      filtreVague: 'VAGUE_2',
      modeSelectionOB: 'EXTREME_SEUL',
      modeInvalidationOB: 'MECHE_SL_REEL',
      swingLength: 8,
      exigerFVG: false,
      exigerSweepLiquiditeAvant: true,
      rejeterOBZonePremium: true,
      activerPlanDeGuerre: true,
      modeDelaiMaturation: 'AUTO_UT',
      delaiMaturationMinBougies: 18,
      delaiExpirationMaxBougies: 0,
      bougiesSurvieApresTouche: 2,
      rejeterEnlisementAvantEntree: true,
      maxCloturesDansOBAvantEntree: 2,
      rrMinimumEntree: 2.0,
      margeStopLossPct: 10,
      spreadFraisPips: 1.0,
      activerBreakeven65Pct: true,
      maxCloturesDansOBPendantGuerre: 6,
      reduireSlMoitieApresBougies: 18,
      sortirSurChochInverse: false,
      afficherReperesGuerre: true,
      exigerInducementDevantOB: false,
      exigerAlignementTendanceFond: false,
      periodeEMATendance: 200,
      lookbackSweepBougies: 100,
      afficherNiveauSweep: true,
      afficherStructure: true,
      afficherBandeauStats: true,
      masquerOBCasses: false,
      masquerOBProteges: false,
      maxLookbackBougies: 600,
      modeVisuel: 'COMPLET',
    },
    definitionsVariables: [
      {
        cle: 'filtreVague',
        label: 'Vague de Structure à Afficher',
        description: 'Permet d\'isoler uniquement la Vague 2 (1er BOS, défaut recommandé), la Vague 1 (CHoCH), ou de comparer toutes les vagues',
        type: 'select',
        valeurParDefaut: 'VAGUE_2',
        options: [
          { label: 'Vague 2 seulement (1er BOS - Recommandé)', value: 'VAGUE_2' },
          { label: 'Toutes les vagues (V1 + V2 + V3+)', value: 'TOUTES' },
          { label: 'Vague 1 seulement (CHoCH)', value: 'VAGUE_1' },
          { label: 'Vagues 1 & 2', value: 'VAGUES_1_ET_2' },
          { label: 'Vague 3+ (Tendance mature)', value: 'VAGUE_3_PLUS' },
        ],
        groupe: 'Filtre par Vague (Hypothèse V1 vs V2)',
      },
      {
        cle: 'modeSelectionOB',
        label: 'Order Blocks Retenus dans la Jambe',
        description: 'EXTREME_SEUL (meilleur OB validé sur 78 ans) ou TOUS les OB intacts de la jambe',
        type: 'select',
        valeurParDefaut: 'EXTREME_SEUL',
        options: [
          { label: 'OB extrême uniquement (Recommandé)', value: 'EXTREME_SEUL' },
          { label: 'Tous les OB intacts de la jambe', value: 'TOUS' },
        ],
        groupe: 'Détection Structure & Order Blocks',
      },
      {
        cle: 'modeInvalidationOB',
        label: 'Mode d\'Invalidation (SL & TP)',
        description: 'MECHE_SL_REEL reflète à 100% un vrai SL broker (cassé dès traversée en mèche), ou CLOTURE pour attendre la clôture de bougie',
        type: 'select',
        valeurParDefaut: 'MECHE_SL_REEL',
        options: [
          { label: 'Simple traversée / Mèche = Vrai SL (Défaut)', value: 'MECHE_SL_REEL' },
          { label: 'Clôture au-delà de l\'OB (Structure pure)', value: 'CLOTURE' },
        ],
        groupe: 'Détection Structure & Order Blocks',
      },
      {
        cle: 'swingLength',
        label: 'Sensibilité Pivots Structure (Swing)',
        description: 'Nombre de bougies à gauche et droite pour valider un sommet ou creux (défaut: 8 sur V2)',
        type: 'number',
        valeurParDefaut: 8,
        min: 2,
        max: 20,
        step: 1,
        groupe: 'Détection Structure & Order Blocks',
      },
      {
        cle: 'exigerFVG',
        label: 'Exiger un FVG (Déséquilibre) sur l\'OB',
        description: 'Filtre uniquement les Order Blocks ayant laissé un Fair Value Gap juste après eux',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Détection Structure & Order Blocks',
      },
      {
        cle: 'exigerSweepLiquiditeAvant',
        label: '💧 Exiger un Sweep de Liquidité avant l\'OB',
        description: 'L\'origine/OB doit avoir balayé un pivot intact précédent (cœur de la protection sur V2)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'rejeterOBZonePremium',
        label: '📐 Rejeter les OB en Zone Premium (> 50 %)',
        description: 'Exclut les OB situés dans la moitié haute (achat) ou basse (vente) de la jambe (< 50 % de retracement)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'exigerInducementDevantOB',
        label: '🎯 Exiger un Inducement (IDM) devant l\'OB',
        description: 'Exige un micro-creux/sommet piégé juste devant l\'OB avant le retour du prix',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'exigerAlignementTendanceFond',
        label: '📈 Aligner avec la Tendance de Fond (EMA 200)',
        description: 'N\'affiche que les OB dans le sens de l\'EMA 200 (déconseillé sur V2 de retournement)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'lookbackSweepBougies',
        label: 'Recul Recherche Liquidité Balayée (Bougies)',
        description: 'Nombre max de bougies amont pour trouver le pivot balayé avant l\'OB (défaut: 100)',
        type: 'number',
        valeurParDefaut: 100,
        min: 15,
        max: 300,
        step: 5,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'afficherNiveauSweep',
        label: 'Tracer la Ligne de Liquidité Balayée 💧',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Contexte & Filtres de Protection',
      },
      {
        cle: 'activerPlanDeGuerre',
        label: '⚔️ Activer le Plan de Guerre (Avant + Pendant)',
        description: 'Combine maturation adaptée à l\'UT, survie après contact, R:R >= 2 et gestion dynamique (BE 65%, SL -0.5R, CHoCH inverse)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'modeDelaiMaturation',
        label: 'Délai de Maturation & Expiration',
        description: 'AUTO_UT adapte automatiquement la fenêtre à l\'UT (M15=0..96b, H1=48..500b, H4=18..illimité, D1=24..illimité)',
        type: 'select',
        valeurParDefaut: 'AUTO_UT',
        options: [
          { label: 'Automatique selon UT (Recommandé)', value: 'AUTO_UT' },
          { label: 'Manuel (nb de bougies fixe)', value: 'MANUEL' },
          { label: 'Aucun délai ni expiration (0)', value: 'AUCUN' },
        ],
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'delaiMaturationMinBougies',
        label: 'Maturation Manuelle Min (Bougies)',
        description: 'Nombre minimum de bougies entre BOS et retour si mode MANUEL (défaut: 18)',
        type: 'number',
        valeurParDefaut: 18,
        min: 0,
        max: 120,
        step: 1,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'delaiExpirationMaxBougies',
        label: 'Expiration Manuelle Max d\'un OB (Bougies)',
        description: 'Ignore les OB trop anciens au-delà de N bougies en mode MANUEL (0 = illimité ; en AUTO_UT : M15=96b, H1=500b, H4=0)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 2000,
        step: 24,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'bougiesSurvieApresTouche',
        label: 'Bougies de Survie après Contact',
        description: 'Attente de confirmation avant entrée (2 = 8h H4 équilibré, 6 = 24h H4 haut Winrate ; 0 auto en M15)',
        type: 'number',
        valeurParDefaut: 2,
        min: 0,
        max: 18,
        step: 1,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'rejeterEnlisementAvantEntree',
        label: '🚫 Refuser Enlisement Avant Entrée',
        description: 'Écarte le trade si le prix reste scotché en clôture dans l\'OB pendant la fenêtre de survie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'maxCloturesDansOBAvantEntree',
        label: 'Clôtures Max dans l\'OB Avant Entrée',
        description: 'Maximum autorisé de bougies clôturées dans l\'OB pendant l\'observation (2 = refuse le blocage 3/3 ; 1 = mode strict PF 3.03)',
        type: 'number',
        valeurParDefaut: 2,
        min: 0,
        max: 10,
        step: 1,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'rrMinimumEntree',
        label: 'R:R Potentiel Minimum à l\'Entrée',
        description: 'Refuse l\'entrée si le gain restant jusqu\'au TP BOS est inférieur à ce multiple de risque (défaut: 2.0)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 0,
        max: 10,
        step: 0.5,
        groupe: 'Avant la Guerre (Maturation & Entrée)',
      },
      {
        cle: 'margeStopLossPct',
        label: '🛑 Coussin de Sécurité Stop Loss (% de l\'OB)',
        description: 'Place le Stop Loss au-delà du bord de l\'OB pour éviter les chasses aux mèches (10 % = SL à 110 %, validé sur 78 ans)',
        type: 'number',
        valeurParDefaut: 10,
        min: 0,
        max: 50,
        step: 5,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'spreadFraisPips',
        label: '💸 Frais Courtier (Spread + Commission en pips)',
        description: 'Déduit le coût réel en R sur chaque trade et exige un R:R net ≥ 2 (ex: 1.0 pip = -0.02R en H4 mais -0.14R sur un petit SL M15)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0,
        max: 50,
        step: 0.1,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'activerBreakeven65Pct',
        label: '🛡️ Breakeven Tardif à 65 % du TP',
        description: 'Remonte le SL à l\'entrée uniquement lorsque 65 % du trajet vers le TP BOS est atteint',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'maxCloturesDansOBPendantGuerre',
        label: 'Sortie Enlisement après N Clôtures dans OB',
        description: 'Ferme la position si le prix cumule N bougies clôturées dans l\'OB avant Breakeven (défaut: 6 en Swing = 24h H4 ; 0 = désactivé)',
        type: 'number',
        valeurParDefaut: 6,
        min: 0,
        max: 24,
        step: 1,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'reduireSlMoitieApresBougies',
        label: 'Réduire SL à -0.5R après (Bougies)',
        description: 'Resserre le SL à mi-risque (-0.5R) si le trade dure au moins N bougies sans TP (0 = désactivé, auto 0 en M15)',
        type: 'number',
        valeurParDefaut: 18,
        min: 0,
        max: 60,
        step: 1,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'sortirSurChochInverse',
        label: 'Retraite sur CHoCH Opposé (Optionnel)',
        description: 'Clôture la position si la structure se retourne (CHoCH inverse) — désactivé par défaut suite aux tests LTF/HTF',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'afficherReperesGuerre',
        label: 'Tracer Repères Tactiques (TP, BE 65%, SL -0.5R)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Pendant la Guerre (Gestion Tactique)',
      },
      {
        cle: 'maxLookbackBougies',
        label: 'Historique Analysé (Bougies)',
        description: 'Nombre de bougies scannées pour détecter les vagues et calculer les stats V1 vs V2',
        type: 'number',
        valeurParDefaut: 600,
        min: 100,
        max: 3000,
        step: 100,
        groupe: 'Détection Structure & Order Blocks',
      },
      {
        cle: 'afficherStructure',
        label: 'Tracer CHoCH / BOS sur le Graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Audit Visuel',
      },
      {
        cle: 'afficherBandeauStats',
        label: 'Badge Stats Winrate & R:R sur Dernière Bougie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Audit Visuel',
      },
      {
        cle: 'masquerOBCasses',
        label: 'Masquer les OB Cassés ❌',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Affichage & Audit Visuel',
      },
      {
        cle: 'masquerOBProteges',
        label: 'Masquer les OB déjà Protégés ✅',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Affichage & Audit Visuel',
      },
      {
        cle: 'modeVisuel',
        label: 'Mode d\'Affichage',
        type: 'select',
        valeurParDefaut: 'COMPLET',
        options: [
          { label: 'Complet (CHoCH/BOS + OB V2 ✅)', value: 'COMPLET' },
          { label: 'Épuré (V2 ✅)', value: 'EPURE' },
        ],
        groupe: 'Affichage & Audit Visuel',
      },
    ],
    creeLe: '2026-12-07T00:00:00.000Z',
    misAJourLe: '2026-12-08T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, timeframe, paire } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const res = calculerOrderBlocksProtegesVagues(bougies, {
      ...parametres,
      chartTimeframe: timeframe,
      paireSymbole: paire,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'order-blocks-proteges-vagues'
    };
  }
};`
  },
  {
    id: 'script-bot1-macro-fractal',
    nom: '🤖 Bot 1 v2.5 — Macro-Fractal (Biais + BOS D1 ➔ Micro-W / Ligne Départ 3B & Autoroute FVG)',
    description:
      'Architecture en 4 sections : 1) Détermination du Biais Macro + Filtre Structure BOS D1 -> 2) Raffinage Entrée, Maturité v2.5 Micro-W H1 + Ligne de Départ 3 Bougies (+151.7R, PF 1.42 CAL=OOS sur 26 ans) & Autoroute OverMitigation FVG -> 3) Gestion Pendant la Guerre -> 4) Visuel Sprint, Boîte 3B & Frais Courtier.',
    auteur: 'TradeLog Quant',
    version: '2.5.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      activerUS2YFade: true,
      activerVIXPanique: true,
      activerEcartEurUs2Y: true,
      seuilChocUS2YBps: 10,
      seuilChocVIXPct: 20,
      seuilEcartEurUsBps: 12,
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
      profondeurPivotD1: 3,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      fenetreRechercheJours: 5,
      fenetreRechercheVixJours: 1,
      filtreAutorouteFvg: 'MAX_1_FVG',
      lookbackFvgH4: 100,
      filtreMaturiteLtf: 'MICROW_OU_LIGNE_DEPART_3B',
      fenetreMicroWHeures: 16,
      toleranceMicroWAtr: 1.2,
      seuilHybrideOvermitigationPct: 50,
      exclureRolloverUtc: true,
      rrCibleD1: 2.0,
      dureeMaxTradeJours: 20,
      dureeMaxTradeVixJours: 10,
      modeCarpet: 'TRAIL_FVG_D1_REPLI_H4_48H',
      partCarpetPourcent: 15,
      spreadFraisPips: 1.0,
      commissionPips: 0.0,
      afficherZonesPositions: true,
      afficherZoneFusee: true,
      margeZoneFuseePourcent: 25,
      afficherSignauxMacro: true,
      afficherBandeauStats: true,
    },
    definitionsVariables: [
      // 🧭 SECTION 1 — Détermination du Biais (Direction à haut Win-Rate)
      {
        cle: 'activerUS2YFade',
        label: '⚡ Groupe 1 — Contre-pied Choc US 2Y (6 Majeures USD)',
        description: 'Joue la correction après un choc journalier sur les taux US 2 ans (prouvé à 99 % sur 6/6 majeures)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'activerEcartEurUs2Y',
        label: '📈 Groupe 1 — Momentum Écart 2Y EUR-US (EURUSD)',
        description: 'Suit l\'évolution sur 10 jours de l\'écart obligataire 2 ans Zone Euro vs US',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'activerVIXPanique',
        label: '🚨 Groupe 2 — Panique VIX (AUDJPY · GBPJPY · CADJPY)',
        description: 'Vend les 3 paires pures Risk-On / Yen refuge quand le VIX bondit en 1 jour (WR 47.5 %, PF 1.81)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'seuilChocUS2YBps',
        label: 'Seuil Choc US 2Y (points de base)',
        type: 'number',
        valeurParDefaut: 10,
        min: 4,
        max: 30,
        step: 1,
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'seuilChocVIXPct',
        label: 'Seuil Choc VIX (% sur 1 jour)',
        type: 'number',
        valeurParDefaut: 20,
        min: 10,
        max: 50,
        step: 2,
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'filtreStructureBosD1',
        label: '📐 Filtre Structure BOS D1 (HTF)',
        description:
          'Validé sur 26 ans (CAL + OOS, 6/6 paires OOS) : évite les entrées tardives dans le sens d\'une tendance D1 déjà à son 2e BOS ou plus (G/DD 5.20 ➔ 7.09 sur G1, 5.65 ➔ 7.80 sur G2).',
        type: 'select',
        valeurParDefaut: 'EXCLURE_ALIGNE_BOS2_PLUS',
        options: [
          { label: '🏆 Exclure Aligné BOS 2+ D1 (Recommandé · ~85 % trades)', value: 'EXCLURE_ALIGNE_BOS2_PLUS' },
          { label: '🎯 Mode Sniper : Uniquement Contre BOS 2+ D1 (WR max)', value: 'SNIPER_CONTRE_BOS2_PLUS' },
          { label: 'Désactivé (Tous les rangs BOS D1)', value: 'DESACTIVE' },
        ],
        groupe: '1️⃣ Détermination du Biais',
      },
      {
        cle: 'profondeurPivotD1',
        label: 'Profondeur Pivot D1 (jours · plateau 2–5)',
        description: 'Nombre de jours D1 à gauche/droite pour confirmer causalement un swing D1 (défaut validé : 3)',
        type: 'number',
        valeurParDefaut: 3,
        min: 2,
        max: 5,
        step: 1,
        groupe: '1️⃣ Détermination du Biais',
      },
      // 🎯 SECTION 2 — Raffinage d'Entrée & Réduction du SL
      {
        cle: 'modeEntreeGroupe1',
        label: 'Entrée Groupe 1 (Majeures USD)',
        description: 'Micro-Retest 25 % + TP 2.5R maximise Win-Rate (33.6 %) et G/DD (5.55) ; Direct H1 6b divise le SL par 2 (R:R 7.82).',
        type: 'select',
        valeurParDefaut: 'MICRO_RETEST_25_TP25R',
        options: [
          { label: '🏆 Micro-Retest 25% BOS H4 + TP 2.5R (WR 33.6% · G/DD 5.55)', value: 'MICRO_RETEST_25_TP25R' },
          { label: '🚌 Ligne de Départ 3B H4 + Retest Limite (898 tr · +77.2R)', value: 'LIGNE_DEPART_3B_RETEST_LIMITE' },
          { label: '🔥 Direct H1 — Mini-BOS 6b H1 (SL -41% · R:R 7.82)', value: 'DIRECT_H1_6B' },
          { label: 'Mini-BOS SMC H4 Classique (Grand TP D1)', value: 'MINI_BOS_H4' },
          { label: 'Entrée D1 Directe (Open J+1)', value: 'D1_DIRECT' },
        ],
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'modeEntreeGroupe2',
        label: 'Entrée Groupe 2 (Panique VIX JPY)',
        description: 'Fractionné 50/50 conserve et monte le WR (47.5 %) tout en boostant le R:R (2.46) ; BOS H1 après H4 divise le SL par 2 (PF 1.99).',
        type: 'select',
        valeurParDefaut: 'FRACTIONNE_50_OB',
        options: [
          { label: '🏆 Fractionné 50% Marché + 50% Bord OB (WR 47.5% · PF 1.81)', value: 'FRACTIONNE_50_OB' },
          { label: '🔥 Setup dans Setup : BOS H1 après H4 (SL -42% · PF 1.99)', value: 'BOS_H1_APRES_H4' },
          { label: 'Mini-BOS SMC H4 Classique (24h)', value: 'MINI_BOS_H4' },
          { label: 'Entrée D1 Directe (Open J+1)', value: 'D1_DIRECT' },
        ],
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'fenetreRechercheJours',
        label: 'Fenêtre Entrée Groupe 1 (jours)',
        description: 'Validé sur plateau 3.5j–6j (défaut : 5 jours = 1 semaine de bourse)',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 7,
        step: 1,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'fenetreRechercheVixJours',
        label: 'Fenêtre Entrée Groupe 2 VIX (jours)',
        description: 'Choc émotionnel rapide : défaut validé = 1 jour (24h)',
        type: 'number',
        valeurParDefaut: 1,
        min: 1,
        max: 5,
        step: 1,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'filtreAutorouteFvg',
        label: '🛣️ Filtre Autoroute FVG (OverMitigation)',
        description:
          'Vérifie le nombre de FVG opposés non comblés dans le couloir Entrée ➔ TP (validé 26 ans : <= 1 obstacle augmente le WR et rend 6/6 paires gagnantes en OOS).',
        type: 'select',
        valeurParDefaut: 'MAX_1_FVG',
        options: [
          { label: '🏆 Autoroute <= 1 FVG obstacle (Recommandé · 6/6 paires OOS)', value: 'MAX_1_FVG' },
          { label: '🎯 Autoroute 0 FVG Strict (WR & PF max)', value: 'STRICT_0_FVG' },
          { label: 'Désactivé (Tous les couloirs)', value: 'DESACTIVE' },
        ],
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'lookbackFvgH4',
        label: 'Historique FVG couloir (bougies H4 · plateau 40–200)',
        description: 'Nombre de bougies H4 analysées pour repérer les FVG non comblés entre l\'entrée et le TP (défaut : 100)',
        type: 'number',
        valeurParDefaut: 100,
        min: 40,
        max: 200,
        step: 10,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'filtreMaturiteLtf',
        label: '🧬 Filtre Maturité LTF (Wyckoff / Ligne Départ 3B)',
        description:
          'Validé sur 26 ans (CAL + OOS) : v2.5 combine Secondary Test Wyckoff Micro-W H1 et Ligne de Départ 3 Bougies (WR 37.4%, PF 1.42 CAL=OOS, +151.7R sur 586 trades).',
        type: 'select',
        valeurParDefaut: 'MICROW_OU_LIGNE_DEPART_3B',
        options: [
          { label: '🚀 v2.5 Micro-W H1 OU Ligne Départ 3B (WR 37.4% · PF 1.42 · +151.7R)', value: 'MICROW_OU_LIGNE_DEPART_3B' },
          { label: '🏆 v2.4 Wyckoff Micro-W H1 Seul (WR 38.4% · PF 1.50 · +136.7R)', value: 'WYCKOFF_MICRO_W_H1' },
          { label: '🚌 Ligne de Départ 3 Bougies H1 Seule (Overlap >= 35%)', value: 'LIGNE_DEPART_3B_H1' },
          { label: '🔀 Hybride Overmitigation >= 50% (WR 36.4% · 825 trades)', value: 'HYBRIDE_OVERMITIGATION_50' },
          { label: 'Désactivé (1er BOS H4 standard)', value: 'DESACTIVE' },
        ],
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'fenetreMicroWHeures',
        label: 'Fenêtre Micro-W H1 (heures · plateau 10–24h)',
        description: 'Profondeur horaire de recherche du 1er creux/sommet avant le Secondary Test H1 (défaut : 16h)',
        type: 'number',
        valeurParDefaut: 16,
        min: 10,
        max: 24,
        step: 2,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'toleranceMicroWAtr',
        label: 'Tolérance Micro-W (multiple ATR H1 · plateau 0.8–3.0)',
        description: 'Écart maximal autorisé entre le 1er et le 2e creux/sommet en ATR H1 (défaut : 1.2)',
        type: 'number',
        valeurParDefaut: 1.2,
        min: 0.8,
        max: 3.0,
        step: 0.1,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      {
        cle: 'exclureRolloverUtc',
        label: '🛡️ Exclure Rollover 21h–23h UTC',
        description: 'Évite le créneau nocturne 21h–23h UTC (seul créneau négatif sur 26 ans ; réduit MaxDD de 16.4% à 14.2%).',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '2️⃣ Raffinage Entrée & R:R',
      },
      // ⚔️ SECTION 3 — Gestion Pendant la Guerre
      {
        cle: 'rrCibleD1',
        label: 'Cible Grand TP D1 (multiple de SL D1)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 1.0,
        max: 4.0,
        step: 0.5,
        groupe: '3️⃣ Pendant la Guerre',
      },
      {
        cle: 'dureeMaxTradeJours',
        label: 'Durée Max Position Groupe 1 (jours)',
        type: 'number',
        valeurParDefaut: 20,
        min: 5,
        max: 35,
        step: 1,
        groupe: '3️⃣ Pendant la Guerre',
      },
      {
        cle: 'dureeMaxTradeVixJours',
        label: 'Durée Max Position Groupe 2 VIX (jours)',
        description: 'Clôture automatique VIX Panique (défaut validé : 10 jours)',
        type: 'number',
        valeurParDefaut: 10,
        min: 3,
        max: 25,
        step: 1,
        groupe: '3️⃣ Pendant la Guerre',
      },
      {
        cle: 'modeCarpet',
        label: '🧶 Trailing Carpet (Reliquat Post-TP1)',
        description:
          'Laisse courir une part du trade au Break-Even après TP1 derrière les Imbalances Daily (FVG D1) ou Swings H4.',
        type: 'select',
        valeurParDefaut: 'TRAIL_FVG_D1_REPLI_H4_48H',
        options: [
          { label: '🥇 Hybride FVG D1 + Repli Swing H4 > 48h (+163.1R)', value: 'TRAIL_FVG_D1_REPLI_H4_48H' },
          { label: '🥈 FVG D1 Pur (Meilleur G/DD)', value: 'TRAIL_FVG_D1' },
          { label: '🥉 Swing H4 Pur (Rapide 2.1j)', value: 'TRAIL_SWING_H4' },
          { label: 'Désactivé (100% TP1)', value: 'DESACTIVE' },
        ],
        groupe: '3️⃣ Pendant la Guerre',
      },
      {
        cle: 'partCarpetPourcent',
        label: 'Part en Carpet (%)',
        description: 'Pourcentage du trade conservé en runner post-TP1 (recommandé : 15 % à 30 %)',
        type: 'number',
        valeurParDefaut: 15,
        min: 0,
        max: 50,
        step: 5,
        groupe: '3️⃣ Pendant la Guerre',
      },
      // 📊 SECTION 4 — Visuel & Frais Courtier
      {
        cle: 'spreadFraisPips',
        label: '💸 Spread Courtier (pips)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0,
        max: 20,
        step: 0.1,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
      {
        cle: 'afficherZonesPositions',
        label: 'Tracer les Boîtes TP / SL & Ligne OB',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
      {
        cle: 'afficherZoneFusee',
        label: '⚡ Surligner le Sprint Réel (20% ➔ 80% du TP)',
        description: 'Encadre en doré uniquement le vrai segment d\'accélération (20% -> 80% du TP) et marque les bougies chocs majeures (>= 25% du TP et >= 3× ATR)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
      {
        cle: 'margeZoneFuseePourcent',
        label: 'Marge de tolérance Zone Fusée (%)',
        description: 'Ajoute une marge de confort à la durée attendue de la fusée (défaut : +25 %)',
        type: 'number',
        valeurParDefaut: 25,
        min: 0,
        max: 100,
        step: 5,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
      {
        cle: 'afficherSignauxMacro',
        label: 'Afficher les Étiquettes de Biais (Section 1)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
      {
        cle: 'afficherBandeauStats',
        label: 'Badge Stats Nettes (Win-Rate en tête)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Visuel & Frais Courtier',
      },
    ],
    creeLe: '2026-12-09T00:00:00.000Z',
    misAJourLe: '2026-12-09T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, timeframe, paire, donneesM1 } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    const res = calculerBot1MacroFractal(bougies, {
      ...parametres,
      chartTimeframe: timeframe,
      paireSymbole: paire,
      donneesM1Optionnelles: donneesM1,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'bot1-macro-fractal'
    };
  }
};`
  },
  {
    id: 'script-bot2-portefeuille-prix',
    nom: '🤖 Bot 2 — Portefeuille Prix (Connors D1 + SMC V2 Simple)',
    description:
      'Backtest visuel en direct de Bot 2 (100 % autonome sur le prix) : combine Connors RSI(2)<10 + EMA 200 en D1 (haut Winrate) et SMC Vague 2 Simple en H4 (gros R:R, version sans filtres sur-ajustés).',
    auteur: 'TradeLog Quant',
    version: '1.0.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      activerConnorsD1: true,
      activerSMCSimpleH4: true,
      seuilRSIConnors: 10,
      multiplicateurSLConnors: 2.0,
      swingLengthSMC: 8,
      coussinSLSMCPourcent: 10,
      rrMinimumSMC: 2.0,
      spreadFraisPips: 1.0,
      commissionPips: 0.0,
      afficherZonesPositions: true,
      afficherBandeauStats: true,
    },
    definitionsVariables: [
      {
        cle: 'activerConnorsD1',
        label: '📈 Brique 1 : Connors RSI(2) + EMA 200 (D1)',
        description: 'Achète les replis courts (RSI 2 < 10) au-dessus de l\'EMA 200 D1 vers l\'EMA 10 (~73.6 % WR sur majeures)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Briques du Portefeuille',
      },
      {
        cle: 'activerSMCSimpleH4',
        label: '🛡️ Brique 2 : SMC Vague 2 Simple (H4)',
        description: 'Version épurée sans filtres sur-ajustés (OB Extrême Vague 2 + Coussin SL +10 % + R:R >= 2.0)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Briques du Portefeuille',
      },
      {
        cle: 'seuilRSIConnors',
        label: 'Seuil RSI(2) Connors (défaut : 10)',
        type: 'number',
        valeurParDefaut: 10,
        min: 2,
        max: 25,
        step: 1,
        groupe: 'Réglages Connors D1',
      },
      {
        cle: 'multiplicateurSLConnors',
        label: 'Stop Loss Connors (× ATR 14 D1)',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 1.0,
        max: 4.0,
        step: 0.5,
        groupe: 'Réglages Connors D1',
      },
      {
        cle: 'swingLengthSMC',
        label: 'Sensibilité Pivots SMC (Swing)',
        type: 'number',
        valeurParDefaut: 8,
        min: 3,
        max: 16,
        step: 1,
        groupe: 'Réglages SMC V2 Simple',
      },
      {
        cle: 'coussinSLSMCPourcent',
        label: 'Coussin Stop Loss SMC (% OB)',
        type: 'number',
        valeurParDefaut: 10,
        min: 0,
        max: 30,
        step: 5,
        groupe: 'Réglages SMC V2 Simple',
      },
      {
        cle: 'rrMinimumSMC',
        label: 'R:R Net Minimum SMC',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 1.0,
        max: 5.0,
        step: 0.5,
        groupe: 'Réglages SMC V2 Simple',
      },
      {
        cle: 'spreadFraisPips',
        label: '💸 Spread Courtier (pips)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0,
        max: 20,
        step: 0.1,
        groupe: 'Frais Courtier & Visuel',
      },
      {
        cle: 'afficherZonesPositions',
        label: 'Tracer les Boîtes TP / SL sur le Graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Frais Courtier & Visuel',
      },
      {
        cle: 'afficherBandeauStats',
        label: 'Badge Stats Nettes sur Dernière Bougie',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Frais Courtier & Visuel',
      },
    ],
    creeLe: '2026-12-09T00:00:00.000Z',
    misAJourLe: '2026-12-09T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, timeframe, paire } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    const res = calculerBot2PortefeuillePrix(bougies, {
      ...parametres,
      chartTimeframe: timeframe,
      paireSymbole: paire,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'bot2-portefeuille-prix'
    };
  }
};`
  },
  {
    id: 'script-bot3-ligne-depart-uop',
    nom: '🚌 Bot 3 v1.1 — Bassin Overmitigation Cumulée & Ligne de Départ (3B H4/H1)',
    description:
      'Calibré sur 251 trades manuels Supabase + 26 ans (CAL+OOS) : trace la boîte cyan des 3 bougies (H4 ou H1), le vrai Bassin d\'Overmitigation Cumulée (~4.5 ATR sans effacer les sous-vagues revisitées), l\'Aimant Pivot Intact du TP (avec arrêt avant gros FVG adverse) et la Purge + léger BOS opposé.',
    auteur: 'TradeLog Quant',
    version: '1.1.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      versionMoteur: 'v1.1',
      timeframeLigneDepart: 'H4',
      modePlacementTP: 'PIVOT_EQUILIBRE_BASSIN_OM',
      fenetreBassinOvermitigationH4: 75,
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      modeExecution: 'RETEST_LIMITE_BORD',
      nbBougiesLigneDepart: 3,
      seuilOverlapPourcent: 30,
      maxRatioTailleBougies: 2.0,
      maxRatioStagnation: 1.70,
      minAutorouteDevantAtr: 1.0,
      maxAutorouteOpposeeAtr: 0.75,
      maxFvgAdverses: 1,
      exigerPurgeEtLegerBos: false,
      fenetrePurgeBougiesH4: 12,
      activerTurboMacroOptionnel: false,
      ratioRRCible: 2.45,
      activerCarpetRunner15: false,
      dureeMaxTradeJours: 12,
      spreadFraisPips: 1.0,
      commissionPips: 0.0,
      afficherBoiteLigneDepart: true,
      afficherCouloirUop: true,
      afficherMarqueurPurge: true,
      afficherZonesPositions: true,
      afficherBandeauStats: true,
    },
    definitionsVariables: [
      {
        cle: 'versionMoteur',
        label: '🗂️ Version du Moteur Bot 3',
        description: 'v1.1 restitue la vraie taille du Bassin d\'Overmitigation Cumulée (~4.5 ATR) et le TP sur Pivot Intact ; v1.0 conserve l\'ancien UOP court + R:R fixe.',
        type: 'select',
        valeurParDefaut: 'v1.1',
        options: [
          { label: '🚀 v1.1 Bassin Overmitigé Cumulé + TP Pivot Intact (Calibré Mes Trades)', value: 'v1.1' },
          { label: '⏪ v1.0 UOP Court + R:R Fixe (Version initiale archivée)', value: 'v1.0' },
        ],
        groupe: '1️⃣ Version, Profil & Exécution',
      },
      {
        cle: 'timeframeLigneDepart',
        label: '🚌 Unité de Temps de la Ligne de Départ (3 Bougies)',
        description: 'H4 détecte les 3 bougies en H4 ; H1 ou Hybride détecte aussi les 3 bougies en H1 après Purge+BOS H4 (60 % de tes setups manuels).',
        type: 'select',
        valeurParDefaut: 'H4',
        options: [
          { label: '📐 H4 (3 Bougies H4 = 12h · Plus robuste sur 26 ans)', value: 'H4' },
          { label: '🔀 Hybride H4 ou H1 (LD3 H4 sinon LD3 H1 après Purge+BOS H4)', value: 'HYBRIDE_H4_OU_H1' },
          { label: '🔬 H1 uniquement (3 Bougies H1 = 3h après Purge+BOS H4)', value: 'H1' },
        ],
        groupe: '1️⃣ Version, Profil & Exécution',
      },
      {
        cle: 'modePlacementTP',
        label: '🎯 Placement du Take Profit (Bassin Overmitigé)',
        description: 'Ancre le TP sur le Sommet/Creux Intact coiffant l\'overmitigation cumulée (avec arrêt de sécurité avant gros FVG adverse).',
        type: 'select',
        valeurParDefaut: 'PIVOT_EQUILIBRE_BASSIN_OM',
        options: [
          { label: '🎯 Pivot Intact Équilibré du Bassin OM + Sécurité FVG (Recommandé · WR 41.9%)', value: 'PIVOT_EQUILIBRE_BASSIN_OM' },
          { label: '🪄 Carpet 75% TP1 + 25% Sommet Complet Bassin OM (~4.9 ATR · WR OOS 38.4%)', value: 'CARPET_75_TP1_25_SOMMET_OM' },
          { label: '🧭 Dernier Pivot Plein Bassin OM (~4.4 ATR · Ratio 1.006 vs tes trades)', value: 'DERNIER_PIVOT_PLEIN_BASSIN_OM' },
          { label: '⏪ R:R Mécanique Fixe (Mode v1.0)', value: 'RR_FIXE_V10' },
        ],
        groupe: '1️⃣ Version, Profil & Exécution',
      },
      {
        cle: 'profilStrategie',
        label: '🎚️ Profil de Stratégie (Sélecteur 1 clic)',
        description:
          'Cadence Retest Limite génère le maximum de positions (~2 285 tr/26 ans) ; Sniper Chirurgical maximise le Win-Rate (WR OOS 40.6-42.9%) ; Fractal H1 active la Ligne de Départ H1.',
        type: 'select',
        valeurParDefaut: 'CADENCE_RETEST_LIMITE',
        options: [
          { label: '⚡ Cadence Élargie / Retest Limite (Défaut · 2 285 tr · PF OOS 1.12)', value: 'CADENCE_RETEST_LIMITE' },
          { label: '⚖️ Cadence Purge + BOS Élargie (Équilibré)', value: 'CADENCE_PURGE_ELARGIE' },
          { label: '🎯 Sniper Chirurgical (Purge+BOS + Ov>=42% · WR OOS 40.6% · PF OOS 1.31)', value: 'SNIPER_CHIRURGICAL' },
          { label: '🔬 Ligne de Départ Fractale H1/H4 + Bassin OM', value: 'FRACTAL_H1_BASSIN_OM' },
          { label: '🛠️ Personnalisé (Curseurs manuels ci-dessous)', value: 'PERSONNALISE' },
        ],
        groupe: '1️⃣ Version, Profil & Exécution',
      },
      {
        cle: 'modeExecution',
        label: 'Mode d\'Entrée sur la Ligne de Départ',
        type: 'select',
        valeurParDefaut: 'RETEST_LIMITE_BORD',
        options: [
          { label: '🎯 Retest Limite du Bord 3B après Cassure H1 (SL ultra-serré)', value: 'RETEST_LIMITE_BORD' },
          { label: '⚡ Cassure Fractale Clôture H1 directe (Zéro sprint manqué)', value: 'CASSURE_FRACTALE_H1' },
          { label: '🔀 Fractionné 50% Cassure H1 + 50% Limite Bord 3B', value: 'FRACTIONNE_50_CASSURE_50_LIMITE' },
        ],
        groupe: '1️⃣ Version, Profil & Exécution',
      },
      {
        cle: 'fenetreBassinOvermitigationH4',
        label: '🧭 Horizon du Bassin d\'Overmitigation Cumulée (bougies H4)',
        description: 'Nombre de bougies H4 cumulées pour mesurer toute la jambe overmitigée (calibré sur tes trades : 75 bougies)',
        type: 'number',
        valeurParDefaut: 75,
        min: 40,
        max: 150,
        step: 5,
        groupe: '3️⃣ Bassin Overmitigation & Purge Opposée',
      },
      {
        cle: 'seuilOverlapPourcent',
        label: 'Overlap Mutuel des 3 Bougies (% Méthode B)',
        description: 'Surface de prix commune partagée par les 3 bougies (plateau validé : 30 % à 50 %)',
        type: 'number',
        valeurParDefaut: 30,
        min: 20,
        max: 65,
        step: 5,
        groupe: '2️⃣ Géométrie Ligne de Départ (3B)',
      },
      {
        cle: 'maxRatioTailleBougies',
        label: 'Ratio Taille Max / Min des 3 Bougies',
        type: 'number',
        valeurParDefaut: 2.0,
        min: 1.4,
        max: 2.6,
        step: 0.05,
        groupe: '2️⃣ Géométrie Ligne de Départ (3B)',
      },
      {
        cle: 'minAutorouteDevantAtr',
        label: '🛣️ Autoroute UOP minimale devant (× ATR H4)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0.5,
        max: 2.5,
        step: 0.1,
        groupe: '3️⃣ Autoroute UOP & Purge Opposée',
      },
      {
        cle: 'maxAutorouteOpposeeAtr',
        label: '🛑 Route Opposée max derrière (× ATR H4)',
        type: 'number',
        valeurParDefaut: 0.75,
        min: 0.3,
        max: 1.5,
        step: 0.05,
        groupe: '3️⃣ Autoroute UOP & Purge Opposée',
      },
      {
        cle: 'exigerPurgeEtLegerBos',
        label: '🧹 Exiger Purge Liquidité Opposée + Léger BOS',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: '3️⃣ Autoroute UOP & Purge Opposée',
      },
      {
        cle: 'activerTurboMacroOptionnel',
        label: '🌐 Option Turbo Macro (US2Y / EUR2Y / VIX)',
        description: 'Désactivé par défaut (100% Price Action pur). Activer filtre dans le sens obligataire/VIX.',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: '3️⃣ Autoroute UOP & Purge Opposée',
      },
      {
        cle: 'ratioRRCible',
        label: 'Ratio R:R Cible',
        type: 'number',
        valeurParDefaut: 2.45,
        min: 1.2,
        max: 4.0,
        step: 0.1,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'activerCarpetRunner15',
        label: '🪄 Activer Carpet 15% (Runner 4R à Break-Even)',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'spreadFraisPips',
        label: '💸 Spread Courtier (pips)',
        type: 'number',
        valeurParDefaut: 1.0,
        min: 0,
        max: 20,
        step: 0.1,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'afficherBoiteLigneDepart',
        label: '🚌 Tracer la Boîte Cyan des 3 Bougies (Ligne de Départ)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'afficherCouloirUop',
        label: '🛣️ Tracer le Couloir d\'Autoroute UOP visée',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'afficherMarqueurPurge',
        label: '🧹 Afficher les Marqueurs Purge + Léger BOS',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'afficherZonesPositions',
        label: 'Tracer les Boîtes TP / SL sur le Graphique',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
      {
        cle: 'afficherBandeauStats',
        label: 'Badge Stats Nettes (Win-Rate en 1er)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: '4️⃣ Gestion, Frais & Visuel',
      },
    ],
    creeLe: '2026-12-15T00:00:00.000Z',
    misAJourLe: '2026-12-15T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, timeframe, paire, donneesM1 } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    const res = calculerBot3LigneDepartUop(bougies, {
      ...parametres,
      chartTimeframe: timeframe,
      paireSymbole: paire,
      donneesM1Optionnelles: donneesM1,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'bot3-ligne-depart-uop'
    };
  }
};`
  },
  {
    id: 'script-mini-bos-sweep-choch',
    nom: '⚡ Mini-BOS après Sweep (CHoCH H1 MTF)',
    description:
      'Détecte les prises de liquidité (Sweep BSL / SSL) sur le graphique courant (ex: H4), puis cherche immédiatement le Mini-BOS / CHoCH en H1 (ou M30/M15/Actuel) et le projette sur le graphique avec badge de violence ATR (🔥). 100 % causal et compatible Bar-Replay.',
    auteur: 'TradeLog Quant',
    version: '1.1.0',
    type: 'overlay',
    actif: false,
    visibleSurGraphique: false,
    collecteActive: true,
    parametres: {
      timeframeChoch: 'H1',
      profondeurLiquidite: 5,
      maxBougiesSweep: 5,
      exigerReintegrationSweep: false,
      profondeurMicroStructure: 2,
      delaiMaxMiniBos: 24,
      ratioCorpsMinATR: 0,
      ratioCorpsRangeMin: 0,
      seuilBadgeViolentATR: 1.2,
      activerAchat: true,
      activerVente: true,
      maxLookbackBars: 1000,
      afficherLigneLiquidite: true,
      afficherZoneSweep: true,
      afficherLabelDetaille: true,
    },
    definitionsVariables: [
      {
        cle: 'timeframeChoch',
        label: '⏱️ Timeframe de recherche du CHoCH (après Sweep)',
        description: 'Dès qu\'un Sweep BSL/SSL est détecté sur le graphique (ex: H4), cherche le CHoCH dans cette unité de temps',
        type: 'select',
        valeurParDefaut: 'H1',
        options: [
          { label: 'H1 (Recommandé sur H4)', value: 'H1' },
          { label: 'M30', value: 'M30' },
          { label: 'M15', value: 'M15' },
          { label: 'Même Timeframe que le graphique', value: 'ACTUEL' },
        ],
        groupe: 'Multi-Timeframe (MTF)',
      },
      {
        cle: 'profondeurLiquidite',
        label: '💧 Sensibilité Pivots de Liquidité (SSL / BSL)',
        description: 'Nombre de bougies gauche/droite (sur le graphique HTF) pour valider un creux ou sommet à balayer',
        type: 'number',
        valeurParDefaut: 5,
        min: 2,
        max: 15,
        step: 1,
        groupe: 'Prise de Liquidité (Sweep)',
      },
      {
        cle: 'maxBougiesSweep',
        label: 'Durée max du Sweep (bougies HTF hors niveau)',
        description: 'Nombre maximum de bougies HTF autorisées au-delà du niveau balayé avant invalidation',
        type: 'number',
        valeurParDefaut: 5,
        min: 1,
        max: 15,
        step: 1,
        groupe: 'Prise de Liquidité (Sweep)',
      },
      {
        cle: 'exigerReintegrationSweep',
        label: 'Exiger réintégration du niveau balayé',
        description: 'Si activé, le prix doit clôturer de retour du bon côté du niveau SSL/BSL avant ou lors du CHoCH',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Prise de Liquidité (Sweep)',
      },
      {
        cle: 'profondeurMicroStructure',
        label: '⚡ Sensibilité Micro-Structure CHoCH (en bougies H1/LTF)',
        description: 'Nombre de bougies gauche/droite en H1 pour repérer le micro-pivot à casser juste après le Sweep',
        type: 'number',
        valeurParDefaut: 2,
        min: 1,
        max: 6,
        step: 1,
        groupe: 'Mini-BOS / CHoCH',
      },
      {
        cle: 'delaiMaxMiniBos',
        label: 'Délai max Sweep ➔ CHoCH (en bougies H1/LTF)',
        description: 'Nombre maximum de bougies H1 entre le Sweep et la cassure CHoCH (24 bougies H1 = 24 heures = 6 bougies H4)',
        type: 'number',
        valeurParDefaut: 24,
        min: 2,
        max: 60,
        step: 2,
        groupe: 'Mini-BOS / CHoCH',
      },
      {
        cle: 'ratioCorpsMinATR',
        label: '🔥 Filtre Violence Mini (Corps / ATR)',
        description: '0 = afficher tous les CHoCH ; ex: 1.0 ou 1.2 pour ne garder que les cassures violentes',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 3.0,
        step: 0.1,
        groupe: 'Filtre Violence & Qualité',
      },
      {
        cle: 'ratioCorpsRangeMin',
        label: 'Filtre Netteté Mini (Corps / Range)',
        description: '0 = tout afficher ; ex: 0.65 pour exiger une bougie pleine sans grosse mèche de rejet',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 0.95,
        step: 0.05,
        groupe: 'Filtre Violence & Qualité',
      },
      {
        cle: 'seuilBadgeViolentATR',
        label: 'Seuil Badge 🔥 Violent (× ATR)',
        description: 'Met en surbrillance 🔥 les Mini-BOS dont le corps dépasse ce multiple d\'ATR',
        type: 'number',
        valeurParDefaut: 1.2,
        min: 0.5,
        max: 3.0,
        step: 0.1,
        groupe: 'Filtre Violence & Qualité',
      },
      {
        cle: 'activerAchat',
        label: '🟢 Activer CHoCH Haussiers (Sweep SSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Directions',
      },
      {
        cle: 'activerVente',
        label: '🔴 Activer CHoCH Baissiers (Sweep BSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Directions',
      },
      {
        cle: 'afficherLigneLiquidite',
        label: 'Tracer la ligne pointillée du Sweep (SSL/BSL)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Directions',
      },
      {
        cle: 'afficherZoneSweep',
        label: 'Afficher la zone translucide du Sweep',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Directions',
      },
      {
        cle: 'afficherLabelDetaille',
        label: 'Afficher le TF et la force (× ATR) sur les badges',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage & Directions',
      },
      {
        cle: 'maxLookbackBars',
        label: 'Historique analysé (bougies HTF)',
        type: 'number',
        valeurParDefaut: 1000,
        min: 100,
        max: 5000,
        step: 100,
        groupe: 'Affichage & Directions',
      },
    ],
    creeLe: '2026-12-09T00:00:00.000Z',
    misAJourLe: '2026-12-09T00:00:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 20) return { donnees: {}, primitives: {} };

    const res = calculerMiniBosSweepChoch(bougies, {
      ...(parametres || {}),
      donneesM1: donneesM1,
      chartTimeframe: timeframe,
    });

    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'mini-bos-sweep-choch'
    };
  }
};`
  },
  {
    id: 'script-clotures-horaires-00-16-20',
    nom: '🕒 Clôtures Horaires (00h / 16h / 20h)',
    description: 'Met en évidence sur le graphique toutes les bougies qui se clôturent exactement à 00h00 (Violet), 16h00 (Cyan) ou 20h00 (Ambre), sur M1 à H4 avec réglage du décalage UTC.',
    auteur: 'TradeLog Quant',
    version: '1.0.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: false,
    collecteActive: false,
    parametres: {
      activer00h: true,
      activer16h: true,
      activer20h: true,
      decalageUtcHeures: 0,
      afficherColonneVerticale: true,
      afficherEncadrementBougie: true,
      afficherBadgeHeure: true,
    },
    definitionsVariables: [
      {
        cle: 'activer00h',
        label: 'Marquer clôture 00h (Violet)',
        description: 'Met en évidence la bougie qui clôture à minuit (00h00)',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Heures de Clôture',
      },
      {
        cle: 'activer16h',
        label: 'Marquer clôture 16h (Cyan)',
        description: 'Met en évidence la bougie qui clôture à 16h00',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Heures de Clôture',
      },
      {
        cle: 'activer20h',
        label: 'Marquer clôture 20h (Ambre)',
        description: 'Met en évidence la bougie qui clôture à 20h00',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Heures de Clôture',
      },
      {
        cle: 'decalageUtcHeures',
        label: 'Décalage horaire vs UTC (heures)',
        description: '0 = UTC (par défaut), +1 = Paris hiver (CET), +2 = Paris été (CEST), -4/-5 = New York',
        type: 'number',
        valeurParDefaut: 0,
        min: -12,
        max: 14,
        step: 1,
        groupe: 'Fuseau Horaire',
      },
      {
        cle: 'afficherColonneVerticale',
        label: 'Afficher la colonne verticale',
        description: 'Surligne toute la hauteur du graphique sur la bougie ciblée',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherEncadrementBougie',
        label: 'Encadrer la bougie (High/Low)',
        description: 'Entoure la bougie exacte d’un cadre coloré',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
      {
        cle: 'afficherBadgeHeure',
        label: 'Afficher la pilule horaire (00h / 16h / 20h)',
        description: 'Affiche l’heure de clôture juste au-dessus de la mèche haute',
        type: 'boolean',
        valeurParDefaut: true,
        groupe: 'Affichage Graphique',
      },
    ],
    creeLe: '2026-12-21T20:45:00.000Z',
    misAJourLe: '2026-12-21T20:45:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, timeframe } = contexte;
    if (!bougies || bougies.length === 0) return { donnees: {}, primitives: {} };

    return calculerCloturesHoraires(bougies, {
      ...(parametres || {}),
      chartTimeframe: timeframe,
    });
  }
};`
  },
  {
    id: 'script-bot4-autoroute-overmitigee',
    nom: '🛣️ Bot 4 — Autoroute Overmitigée v1.2 (V0 / V6 / V9 / V10–V12)',
    description: 'Bot itératif : compare V0 (baseline), V9 (H4), V6 (H1), V10 (Propulsion 🚀 → Frein 🧊), V11 (Entonnoir 🔻 → 🧊) et V12 (Sur-couche OM ≥8t + 🚀 → 🧊).',
    auteur: 'TradeLog Quant',
    version: '1.2.0',
    type: 'overlay',
    actif: true,
    visibleSurGraphique: false,
    collecteActive: false,
    parametres: {
      modeZoneDepart: 'V9_FILTRE_5B',
      timeframeTravail: 'H4',
      nbBougiesLigneDepart: 3,
      fenetreOvermitigation: 70,
      seuilTouchesMedDevant: 10,
      ratioMinDevantDerriere: 1.2,
      rrMinimum: 2.0,
      seuilBreakEvenR: 0,
      bougiesTimeStop: 0,
      filtrerClotures00_16_20: false,
      spreadFraisPips: 1.0,
      commissionPips: 0.0,
      afficherCouloirOM: true,
      afficherLigneDepart: true,
      afficherZonesPositions: true,
      afficherBandeauStats: true,
    },
    definitionsVariables: [
      {
        cle: 'modeZoneDepart',
        label: 'Version Zone de Départ (V0 / V6 / V9 / V10–V12)',
        description: 'V9 (H4), V6 (H1), V10 (Propulsion → Frein), V11 (Entonnoir), V12 (Sur-couche + Propulsion)',
        type: 'select',
        valeurParDefaut: 'V9_FILTRE_5B',
        options: [
          { label: 'V9 — H4 Filtre 5b + Doji + SL 5b (Recommandé H4)', value: 'V9_FILTRE_5B' },
          { label: 'V6 — H1 Sprint hors Boîte 5b (Recommandé H1)', value: 'V6_BOITE_5B' },
          { label: 'V10 — Propulsion sens trade 🚀 → Freinage 🧊', value: 'V10_PROPULSION_FREIN' },
          { label: 'V11 — Entonnoir / Décélération 🔻 → 🧊', value: 'V11_ENTONNOIR' },
          { label: 'V12 — Sur-couche OM (≥8t) + Propulsion 🚀 → 🧊', value: 'V12_SURCOUCHE_PROPULSION' },
          { label: 'V0 — Baseline v1.0 (Ligne de Départ 3b)', value: 'V0_BASELINE' },
        ],
        groupe: 'Version Zone de Départ',
      },
      {
        cle: 'timeframeTravail',
        label: 'Unité de travail du Bot',
        type: 'select',
        valeurParDefaut: 'H4',
        options: [
          { label: 'H4 (Swing)', value: 'H4' },
          { label: 'H1 (Intraday rapide)', value: 'H1' },
        ],
        groupe: 'Structure',
      },
      {
        cle: 'seuilTouchesMedDevant',
        label: 'Densité OM médiane min (touches)',
        description: 'Preuve sur tes trades : >= 10 touches = 1,8× plus rapide et 78 % du profit',
        type: 'number',
        valeurParDefaut: 10,
        min: 3,
        max: 25,
        step: 1,
        groupe: 'Autoroute Overmitigée',
      },
      {
        cle: 'ratioMinDevantDerriere',
        label: 'Ratio minimal Devant / Derrière',
        type: 'number',
        valeurParDefaut: 1.2,
        min: 0.5,
        max: 4.0,
        step: 0.1,
        groupe: 'Autoroute Overmitigée',
      },
      {
        cle: 'seuilBreakEvenR',
        label: 'Break-Even patient (en R, 0 = OFF)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 4.0,
        step: 0.25,
        groupe: 'Gestion Pendant Guerre',
      },
      {
        cle: 'bougiesTimeStop',
        label: 'Time-Stop si <= 0R (bougies UT, 0 = OFF)',
        type: 'number',
        valeurParDefaut: 0,
        min: 0,
        max: 24,
        step: 1,
        groupe: 'Gestion Pendant Guerre',
      },
      {
        cle: 'filtrerClotures00_16_20',
        label: 'Filtrer clôtures 00h / 16h / 20h UTC',
        type: 'boolean',
        valeurParDefaut: false,
        groupe: 'Filtre Horaire',
      },
    ],
    creeLe: '2026-12-23T03:45:00.000Z',
    misAJourLe: '2026-12-23T03:45:00.000Z',
    code: `return {
  calculer: function(contexte) {
    const { bougies, parametres, donneesM1, timeframe, paire } = contexte;
    if (!bougies || bougies.length < 30) return { donnees: {}, primitives: {} };

    const res = calculerBot4AutorouteOvermitigee(bougies, {
      ...(parametres || {}),
      paireSymbole: paire,
      chartTimeframe: timeframe,
      donneesM1Optionnelles: donneesM1,
    });
    return {
      donnees: res,
      primitives: res.primitives,
      typeSpecial: 'bot4-autoroute-overmitigee',
    };
  }
};`
  }
];

/**
 * Génère automatiquement des définitions de variables externes visuelles
 * à partir d'un objet de paramètres brut, en déduisant intelligemment les types.
 * 
 * Exemple :
 * const defs = genererDefinitionsVariablesAutomatiques({ periode: 14, afficher: true });
 */
export function genererDefinitionsVariablesAutomatiques(
  parametres: Record<string, any>
): VariableExterneDef[] {
  if (!parametres || typeof parametres !== 'object') return [];

  return Object.entries(parametres).map(([cle, valeur]) => {
    // Formatage du nom affiché (camelCase ou snake_case -> Mots Séparés)
    const labelLisible = cle
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^\w/, (c) => c.toUpperCase())
      .trim();

    if (typeof valeur === 'boolean') {
      return {
        cle,
        label: labelLisible,
        type: 'boolean' as const,
        valeurParDefaut: valeur,
        groupe: 'Options d\'Affichage',
      };
    }

    if (typeof valeur === 'number') {
      const estEntier = Number.isInteger(valeur);
      return {
        cle,
        label: labelLisible,
        type: 'number' as const,
        valeurParDefaut: valeur,
        min: valeur < 0 ? valeur * 2 : 0,
        max: valeur === 0 ? 100 : Math.max(valeur * 3, 50),
        step: estEntier ? 1 : 0.1,
        groupe: 'Paramètres Numériques',
      };
    }

    return {
      cle,
      label: labelLisible,
      type: 'string' as const,
      valeurParDefaut: String(valeur ?? ''),
      groupe: 'Paramètres Généraux',
    };
  });
}

/**
 * Nettoie et convertit un script TypeScript en JavaScript pur exécutable dans le bac à sable.
 * Retire les imports de modules, les interfaces, les exports et les annotations de types.
 * 
 * Exemple :
 * const codeJS = convertirScriptTypeScriptEnJavaScript(codeTS);
 */
export function convertirScriptTypeScriptEnJavaScript(codeTS: string): string {
  if (!codeTS) return '';

  let js = codeTS;

  // 1️⃣ Supprimer les déclarations d'imports (qui provoquent SyntaxError dans new Function)
  // Ex: import type { Bougie } from '@/lib/chartDataHelper';
  // Ex: import { calculerDetectionLiquidite } from './detectionLiquidite';
  js = js.replace(/import\s+(?:type\s+)?(?:{[^}]*}|[A-Za-z0-9_$\s*,]+)\s+from\s+['"][^'"]+['"];?/g, '');

  // 2️⃣ Supprimer les interfaces et alias de type TypeScript
  // Ex: export interface SignalSweepSpring { ... }
  js = js.replace(/(?:export\s+)?interface\s+[A-Za-z0-9_$]+\s*(?:<[^>]*>)?(?:\s+extends\s+[A-Za-z0-9_$,\s]+)?\s*\{[\s\S]*?\n\}/g, '');
  // Ex: export type Direction = 'achat' | 'vente';
  js = js.replace(/(?:export\s+)?type\s+[A-Za-z0-9_$]+\s*(?:<[^>]*>)?\s*=\s*[^;]+;/g, '');

  // 3️⃣ Supprimer les mots-clés d'export
  // Ex: export function foo() -> function foo()
  // Ex: export const bar = -> const bar =
  js = js.replace(/export\s+(?:default\s+)?(function|const|let|var|class)\b/g, '$1 ');
  js = js.replace(/export\s+\{[^}]*\};?/g, '');

  // 4️⃣ Nettoyer les casts TypeScript "as any", "as const", "as Type"
  js = js.replace(/\s+as\s+[A-Za-z0-9_$<>\[\]|&]+/g, '');

  // 5️⃣ Nettoyer les annotations de types simples de paramètres et retours
  js = js.replace(/:\s*(?:string|number|boolean|any|void|unknown|never|Bougie\[\]|IndicatorContext|IndicatorExecutionResult|Record<[^>]+>|Array<[^>]+>|{\s*[^}]*\})\b/g, '');

  // 6️⃣ Si le fichier TypeScript est un module complet contenant `calculerSweepSpringValidation`
  // ou `calculerDetectionLiquidite` mais sans bloc `return { calculer: ... }`,
  // l'envelopper automatiquement pour créer un indicateur immédiatement exécutable :
  if (!js.includes('return {') && !js.includes('return{')) {
    if (js.includes('calculerUnmitigatedVolumeProfile')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerUnmitigatedVolumeProfile(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerUnmitigatedOverlapProfile')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerUnmitigatedOverlapProfile(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerCompleteSetupVisualizer')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerCompleteSetupVisualizer(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerMtfConductor')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerMtfConductor(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerMoneyManagementRules')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerMoneyManagementRules(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerFractalLtfEntry')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerFractalLtfEntry(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerSweepSpringValidation')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerSweepSpringValidation(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerWyckoffPointAndFigure')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerWyckoffPointAndFigure(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerFractalZigZag')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerFractalZigZag(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerCandlestickPatterns')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerCandlestickPatterns(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepPointFigure')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepPointFigure(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepShved')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepShved(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepChevauchementExtremes')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepChevauchementExtremes(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepChevauchementVagueOpposee')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepChevauchementVagueOpposee(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepChevauchementMultiVagues')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepChevauchementMultiVagues(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerSweepNiveauShvedLePlusFort')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerSweepNiveauShvedLePlusFort(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerSandboxDojiShvedPlage')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerSandboxDojiShvedPlage(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerOrchestrateurSMC')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerOrchestrateurSMC(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerOrchestrateurAimantTP')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerOrchestrateurAimantTP(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationReintegrationLTF')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationReintegrationLTF(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerOrderBlocksProtegesVagues')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerOrderBlocksProtegesVagues(contexte.bougies, { ...contexte.parametres, chartTimeframe: contexte.timeframe, paireSymbole: contexte.paire });\n  }\n};\n`;
    } else if (js.includes('calculerBot1MacroFractal')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerBot1MacroFractal(contexte.bougies, { ...contexte.parametres, chartTimeframe: contexte.timeframe, paireSymbole: contexte.paire, donneesM1Optionnelles: contexte.donneesM1 });\n  }\n};\n`;
    } else if (js.includes('calculerBot2PortefeuillePrix')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerBot2PortefeuillePrix(contexte.bougies, { ...contexte.parametres, chartTimeframe: contexte.timeframe, paireSymbole: contexte.paire });\n  }\n};\n`;
    } else if (js.includes('calculerMiniBosSweepChoch')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerMiniBosSweepChoch(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerCloturesHoraires')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerCloturesHoraires(contexte.bougies, { ...contexte.parametres, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerBot4AutorouteOvermitigee')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerBot4AutorouteOvermitigee(contexte.bougies, { ...contexte.parametres, chartTimeframe: contexte.timeframe, paireSymbole: contexte.paire, donneesM1Optionnelles: contexte.donneesM1 });\n  }\n};\n`;
    } else if (js.includes('calculerShvedBrokenSRMTF')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerShvedBrokenSRMTF(contexte.bougies, { ...contexte.parametres, donneesM1: contexte.donneesM1, chartTimeframe: contexte.timeframe });\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationSweepCombo')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationSweepCombo(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerLiquidationReintegration')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerLiquidationReintegration(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerDetectionLiquiditeSRTL')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerDetectionLiquiditeSRTL(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerDetectionLiquiditeEQ')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerDetectionLiquiditeEQ(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (js.includes('calculerDetectionLiquidite')) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: function(contexte) {\n    return calculerDetectionLiquidite(contexte.bougies, contexte.parametres);\n  }\n};\n`;
    } else if (/function\s+calculer\s*\(/.test(js)) {
      js += `\n\n// Enveloppe automatique générée pour le sandbox\nreturn {\n  calculer: calculer\n};\n`;
    }
  }

  return js.trim();
}

/**
 * Récupère la liste de tous les indicateurs scriptables enregistrés sur le smartphone.
 * Si aucun script n'est encore enregistré, initialise avec les indicateurs par défaut.
 * Assure que chaque script dispose de définitions de variables externes visuelles.
 * Synchronise automatiquement les nouveaux indicateurs officiels s'ils manquent.
 * 
 * Exemple :
 * const mesIndicateurs = recupererIndicateursStockes();
 */
export function recupererIndicateursStockes(): IndicatorScript[] {
  try {
    const jsonStocke = localStorage.getItem(CLE_STORAGE_INDICATEURS);
    let scripts: IndicatorScript[] = [];

    if (!jsonStocke) {
      localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(INDICATEURS_PAR_DEFAUT));
      localStorage.setItem(CLE_STORAGE_VERSION_INDICATEURS, VERSION_CATALOGUE_INDICATEURS);
      scripts = INDICATEURS_PAR_DEFAUT;
    } else {
      const parsed = JSON.parse(jsonStocke) as IndicatorScript[];
      scripts = Array.isArray(parsed) && parsed.length > 0 ? parsed : INDICATEURS_PAR_DEFAUT;

      const versionEnregistree = localStorage.getItem(CLE_STORAGE_VERSION_INDICATEURS);
      const supprimesRaw = localStorage.getItem(CLE_STORAGE_INDICATEURS_SUPPRIMES);
      const supprimesList: string[] = supprimesRaw ? JSON.parse(supprimesRaw) : [];
      const setSupprimes = new Set(supprimesList);

      const idsExistants = new Set(scripts.map((s) => s.id));
      let aModifie = false;

      // 🚀 Ajout automatique immédiat de tout nouvel indicateur officiel (ex: Liq/Reint + Sweep)
      // s'il manque dans la liste et n'a pas été explicitement supprimé par l'utilisateur
      for (const indDefaut of INDICATEURS_PAR_DEFAUT) {
        if (!idsExistants.has(indDefaut.id) && !setSupprimes.has(indDefaut.id)) {
          scripts.push(indDefaut);
          idsExistants.add(indDefaut.id);
          aModifie = true;
          console.log(`✨ [IndicatorEngine] Nouvel indicateur officiel injecté automatiquement : ${indDefaut.nom}`);
        }
      }

      // 🚀 Migration des mises à jour lors d'une montée de version du catalogue
      if (versionEnregistree !== VERSION_CATALOGUE_INDICATEURS) {
        for (const indDefaut of INDICATEURS_PAR_DEFAUT) {
          if (indDefaut.id.startsWith('script-') && !setSupprimes.has(indDefaut.id)) {
            const idx = scripts.findIndex((s) => s.id === indDefaut.id);
            if (idx !== -1) {
              scripts[idx] = {
                ...indDefaut,
                visibleSurGraphique: scripts[idx].visibleSurGraphique !== undefined ? scripts[idx].visibleSurGraphique : indDefaut.visibleSurGraphique,
                parametres: { ...indDefaut.parametres, ...scripts[idx].parametres },
              };
              aModifie = true;
            }
          }
        }
        localStorage.setItem(CLE_STORAGE_VERSION_INDICATEURS, VERSION_CATALOGUE_INDICATEURS);
      }

      if (aModifie) {
        localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(scripts));
        console.log('🔄 [IndicatorEngine] Stockage local des indicateurs synchronisé.');
      }
    }

    // 🔄 Migration à la volée et nettoyage automatique pour garantir que les définitions officielles
    // sont toujours parfaitement à jour (notamment la proximité asymétrique : toleranceDeficit et toleranceDepassement)
    let aModifieAuVol = false;
    const scriptsAjustes = scripts.map((s) => {
      const officiel = INDICATEURS_PAR_DEFAUT.find((def) => def.id === s.id);
      if (officiel) {
        const paramsMigres = { ...officiel.parametres, ...(s.parametres || {}) };
        if (paramsMigres.toleranceProximite !== undefined) {
          if (paramsMigres.toleranceDeficit === undefined) {
            paramsMigres.toleranceDeficit = paramsMigres.toleranceProximite;
          }
          if (paramsMigres.toleranceDepassement === undefined) {
            paramsMigres.toleranceDepassement = 0.25;
          }
          delete paramsMigres.toleranceProximite;
          aModifieAuVol = true;
        }

        // 🔄 Migration automatique des valeurs par défaut de l'indicateur Sandbox Doji Shved Plage
        if (s.id === 'script-mini-bos-sweep-choch' && paramsMigres.delaiMaxMiniBos === 10) {
          paramsMigres.delaiMaxMiniBos = 24;
          aModifieAuVol = true;
        }
        if (s.id === 'script-sandbox-doji-shved-plage') {
          if (paramsMigres.periodeATR === 15) {
            paramsMigres.periodeATR = 2;
            aModifieAuVol = true;
          }
          if (paramsMigres.zoneFuzzFactor === 0.1) {
            paramsMigres.zoneFuzzFactor = 0.01;
            aModifieAuVol = true;
          }
          if (paramsMigres.sectionnerNiveauxAnterieurs === undefined) {
            paramsMigres.sectionnerNiveauxAnterieurs = true;
            aModifieAuVol = true;
          }
          if (paramsMigres.activerFiltreZigzag === undefined) {
            paramsMigres.activerFiltreZigzag = true;
            aModifieAuVol = true;
          }
          if (paramsMigres.profondeurZigzag === undefined) {
            paramsMigres.profondeurZigzag = 5;
            aModifieAuVol = true;
          }
          if (paramsMigres.afficherLignesZigzag === undefined) {
            paramsMigres.afficherLignesZigzag = false;
            aModifieAuVol = true;
          }
          if (paramsMigres.couleurZigzag === undefined) {
            paramsMigres.couleurZigzag = '#FFA726';
            aModifieAuVol = true;
          }
        }

        // 🔄 Migration automatique du cache localStorage de l'Orchestrateur SMC (plafond strict zigzagDepth de 1 à 8)
        if (s.id === 'script-orchestrateur-smc') {
          if (typeof paramsMigres.zigzagDepthMax === 'number' && paramsMigres.zigzagDepthMax > 8) {
            paramsMigres.zigzagDepthMax = 8;
            aModifieAuVol = true;
          }
          if (paramsMigres.zigzagDepthMin === 4 || (typeof paramsMigres.zigzagDepthMin === 'number' && paramsMigres.zigzagDepthMin > 8)) {
            paramsMigres.zigzagDepthMin = 1;
            aModifieAuVol = true;
          }
          if (typeof paramsMigres.zigzagDepth === 'number' && paramsMigres.zigzagDepth > 8) {
            paramsMigres.zigzagDepth = 4;
            aModifieAuVol = true;
          }
          if (paramsMigres.nbVaguesSuperposees === 4 || paramsMigres.nbVaguesSuperposees === undefined) {
            paramsMigres.nbVaguesSuperposees = 10;
            aModifieAuVol = true;
          }
          if (paramsMigres.typeChevauchementUOP === 'PONDERE' || paramsMigres.typeChevauchementUOP === undefined) {
            paramsMigres.typeChevauchementUOP = 'CORPS_ET_MECHES';
            paramsMigres.poidsMecheUOP = 1.0;
            aModifieAuVol = true;
          }
        }

        // 🔄 Migration unique v1.0.0 -> v2.4.0 pour Order Blocks Protégés par Vague
        if (
          s.id === 'script-order-blocks-proteges-vagues' &&
          (!s.version || s.version === '1.0.0' || s.version === '2.0.0' || s.version === '2.1.0' || s.version === '2.2.0' || s.version === '2.3.0')
        ) {
          if (!s.version || s.version === '1.0.0') {
            if (paramsMigres.filtreVague === 'TOUTES') {
              paramsMigres.filtreVague = 'VAGUE_2';
            }
            if (paramsMigres.swingLength === 5) {
              paramsMigres.swingLength = 8;
            }
          }
          if (!s.version || s.version === '1.0.0' || s.version === '2.0.0') {
            paramsMigres.sortirSurChochInverse = false;
          }
          if (paramsMigres.margeStopLossPct === undefined) {
            paramsMigres.margeStopLossPct = 10;
          }
          if (paramsMigres.delaiExpirationMaxBougies === undefined) {
            paramsMigres.delaiExpirationMaxBougies = 0;
          }
          if (paramsMigres.spreadFraisPips === undefined) {
            paramsMigres.spreadFraisPips = 1.0;
          }
          aModifieAuVol = true;
        }

        // 🔄 Migration unique v1.0.0 -> v1.1.0 pour UOP (ZigZag Adaptatif ATR)
        if (s.id === 'script-unmitigated-overlap-profile' && (!s.version || s.version === '1.0.0')) {
          if (paramsMigres.modeZigZag === undefined) {
            paramsMigres.modeZigZag = 'ADAPTATIF_ATR';
          }
          if (paramsMigres.multiplicateurAtrZigZag === undefined) {
            paramsMigres.multiplicateurAtrZigZag = 1.5;
          }
          aModifieAuVol = true;
        }

        // 🔄 Migration unique v1.x .. v2.4 -> v2.5.0 pour Bot 1 Macro-Fractal (+ Ligne de Départ 3B)
        if (
          s.id === 'script-bot1-macro-fractal' &&
          (!s.version ||
            s.version === '1.0.0' ||
            s.version === '1.1.0' ||
            s.version === '2.0.0' ||
            s.version === '2.1.0' ||
            s.version === '2.2.0' ||
            s.version === '2.3.0' ||
            s.version === '2.4.0')
        ) {
          if (!s.version || s.version === '1.0.0' || s.version === '1.1.0') {
            paramsMigres.modeEntreeGroupe1 = 'MICRO_RETEST_25_TP25R';
            paramsMigres.modeEntreeGroupe2 = 'FRACTIONNE_50_OB';
            paramsMigres.fenetreRechercheJours = 5;
            paramsMigres.fenetreRechercheVixJours = 1;
            paramsMigres.dureeMaxTradeVixJours = 10;
          }
          if (paramsMigres.afficherZoneFusee === undefined) {
            paramsMigres.afficherZoneFusee = true;
          }
          if (paramsMigres.margeZoneFuseePourcent === undefined) {
            paramsMigres.margeZoneFuseePourcent = 25;
          }
          if (paramsMigres.filtreStructureBosD1 === undefined) {
            paramsMigres.filtreStructureBosD1 = 'EXCLURE_ALIGNE_BOS2_PLUS';
          }
          if (paramsMigres.profondeurPivotD1 === undefined) {
            paramsMigres.profondeurPivotD1 = 3;
          }
          if (paramsMigres.filtreAutorouteFvg === undefined) {
            paramsMigres.filtreAutorouteFvg = 'MAX_1_FVG';
          }
          if (paramsMigres.lookbackFvgH4 === undefined) {
            paramsMigres.lookbackFvgH4 = 100;
          }
          if (paramsMigres.filtreMaturiteLtf === undefined || s.version === '2.4.0') {
            paramsMigres.filtreMaturiteLtf = 'MICROW_OU_LIGNE_DEPART_3B';
          }
          if (paramsMigres.fenetreMicroWHeures === undefined) {
            paramsMigres.fenetreMicroWHeures = 16;
          }
          if (paramsMigres.toleranceMicroWAtr === undefined) {
            paramsMigres.toleranceMicroWAtr = 1.2;
          }
          if (paramsMigres.seuilHybrideOvermitigationPct === undefined) {
            paramsMigres.seuilHybrideOvermitigationPct = 50;
          }
          aModifieAuVol = true;
        }

        return {
          ...s,
          nom: officiel.nom,
          description: officiel.description,
          version: officiel.version,
          code: officiel.code,
          definitionsVariables: officiel.definitionsVariables,
          parametres: paramsMigres,
        };
      }

      // Si c'est un indicateur importé ou personnalisé de Combo Sweep Liquidité
      if (s.id.includes('combo') || s.nom.toLowerCase().includes('combo') || s.nom.toLowerCase().includes('sweep')) {
        const officielCombo = INDICATEURS_PAR_DEFAUT.find((def) => def.id === 'script-liquidation-sweep-combo');
        if (officielCombo?.definitionsVariables) {
          return {
            ...s,
            definitionsVariables: officielCombo.definitionsVariables,
            parametres: { ...officielCombo.parametres, ...(s.parametres || {}) },
          };
        }
      }

      // Si c'est un indicateur importé ou personnalisé de Liquidation & Réintégration
      if (s.id.includes('liquidation') || s.nom.toLowerCase().includes('liquidation')) {
        const officielLiq = INDICATEURS_PAR_DEFAUT.find((def) => def.id === 'script-liquidation-reintegration');
        if (officielLiq?.definitionsVariables) {
          const paramsMigres = { ...officielLiq.parametres, ...(s.parametres || {}) };
          if (paramsMigres.toleranceProximite !== undefined) {
            if (paramsMigres.toleranceDeficit === undefined) {
              paramsMigres.toleranceDeficit = paramsMigres.toleranceProximite;
            }
            if (paramsMigres.toleranceDepassement === undefined) {
              paramsMigres.toleranceDepassement = 0.25;
            }
            delete paramsMigres.toleranceProximite;
            aModifieAuVol = true;
          }
          return {
            ...s,
            definitionsVariables: officielLiq.definitionsVariables,
            parametres: paramsMigres,
          };
        }
      }

      if (s.definitionsVariables && s.definitionsVariables.length > 0) {
        return s;
      }
      return {
        ...s,
        definitionsVariables: genererDefinitionsVariablesAutomatiques(s.parametres || {}),
      };
    });

    if (aModifieAuVol) {
      localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(scriptsAjustes));
    }
    return scriptsAjustes;
  } catch (err) {
    console.warn('⚠️ [IndicatorEngine] Impossible de lire les indicateurs du stockage local:', err);
    return INDICATEURS_PAR_DEFAUT;
  }
}

/**
 * Sauvegarde ou met à jour un indicateur scriptable.
 * 
 * Exemple :
 * sauvegarderIndicateurStocke(monIndicateur);
 */
export function sauvegarderIndicateurStocke(indicateur: IndicatorScript): void {
  try {
    const scripts = recupererIndicateursStockes();
    const indexExistant = scripts.findIndex(s => s.id === indicateur.id);
    const scriptAJour = {
      ...indicateur,
      misAJourLe: new Date().toISOString(),
    };

    if (indexExistant >= 0) {
      scripts[indexExistant] = scriptAJour;
    } else {
      scripts.push(scriptAJour);
    }

    localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(scripts));
    console.log(`✅ [IndicatorEngine] Indicateur "${indicateur.nom}" sauvegardé avec succès.`);
  } catch (err) {
    console.error('❌ [IndicatorEngine] Erreur lors de la sauvegarde de l\'indicateur:', err);
  }
}

/**
 * Supprime un indicateur personnalisé.
 */
export function supprimerIndicateurStocke(idIndicateur: string): void {
  try {
    const scripts = recupererIndicateursStockes();
    const filtres = scripts.filter(s => s.id !== idIndicateur);
    localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(filtres));

    // Mémorise la suppression pour ne pas le réinjecter automatiquement au redémarrage
    const supprimesRaw = localStorage.getItem(CLE_STORAGE_INDICATEURS_SUPPRIMES);
    const supprimesList: string[] = supprimesRaw ? JSON.parse(supprimesRaw) : [];
    if (!supprimesList.includes(idIndicateur)) {
      supprimesList.push(idIndicateur);
      localStorage.setItem(CLE_STORAGE_INDICATEURS_SUPPRIMES, JSON.stringify(supprimesList));
    }

    console.log(`🗑️ [IndicatorEngine] Indicateur "${idIndicateur}" supprimé.`);
  } catch (err) {
    console.error('❌ [IndicatorEngine] Erreur lors de la suppression de l\'indicateur:', err);
  }
}

/**
 * Réinitialise tous les indicateurs aux versions officielles par défaut.
 */
export function reinitialiserIndicateursParDefaut(): IndicatorScript[] {
  try {
    localStorage.removeItem(CLE_STORAGE_INDICATEURS_SUPPRIMES);
    localStorage.setItem(CLE_STORAGE_INDICATEURS, JSON.stringify(INDICATEURS_PAR_DEFAUT));
    localStorage.setItem(CLE_STORAGE_VERSION_INDICATEURS, VERSION_CATALOGUE_INDICATEURS);
    console.log('🔄 [IndicatorEngine] Indicateurs réinitialisés aux valeurs d\'origine.');
    return INDICATEURS_PAR_DEFAUT;
  } catch (err) {
    console.error('❌ [IndicatorEngine] Erreur de réinitialisation:', err);
    return INDICATEURS_PAR_DEFAUT;
  }
}

// ─── 🚀 Cache de Compilation V8 des Scripts d'Indicateurs ──────────────────────
// Évite de réinstancier new Function() à chaque nouvelle bougie.
// Accélère l'exécution d'un facteur 5x à 10x lors du replay et du backtest.
const cacheFonctionsScripts = new Map<string, Function>();

function recupererConstructeurScript(codeScript: string): Function {
  let fn = cacheFonctionsScripts.get(codeScript);
  if (!fn) {
    fn = new Function(
      'contexte',
      'calculerLuxAlgoSMC',
      'calculerProtectedSwings',
      'calculerZigZag',
      'calculerUnmitigatedVolumeProfile',
      'calculerDetectionLiquidite',
      'calculerSweepSpringValidation',
      'calculerDetectionLiquiditeEQ',
      'calculerDetectionLiquiditeSRTL',
      'calculerShvedSupplyDemand',
      'calculerOverMitigationHighway',
      'calculerMethodeACompression',
      'calculerMethodeBOverlap',
      'calculerMethodeCSlice',
      'calculerUnmitigatedOverlapProfile',
      'calculerFractalLtfEntry',
      'calculerMoneyManagementRules',
      'calculerMtfConductor',
      'calculerCompleteSetupVisualizer',
      'calculerWyckoffPointAndFigure',
      'calculerFractalZigZag',
      'calculerCandlestickPatterns',
      'calculerLiquidationReintegration',
      'calculerLiquidationSweepCombo',
      'calculerLiquidationSweepPointFigure',
      'calculerLiquidationSweepShved',
      'calculerLiquidationSweepChevauchementExtremes',
      'calculerLiquidationSweepChevauchementVagueOpposee',
      'calculerLiquidationSweepChevauchementMultiVagues',
      'calculerShvedBrokenSRMTF',
      'calculerSweepNiveauShvedLePlusFort',
      'calculerSandboxDojiShvedPlage',
      'calculerOrchestrateurSMC',
      'calculerOrchestrateurAimantTP',
      'calculerLiquidationReintegrationLTF',
      'calculerOrderBlocksProtegesVagues',
      'calculerBot1MacroFractal',
      'calculerBot2PortefeuillePrix',
      'calculerBot3LigneDepartUop',
      'calculerMiniBosSweepChoch',
      'calculerCloturesHoraires',
      'calculerBot4AutorouteOvermitigee',
      codeScript
    );
    cacheFonctionsScripts.set(codeScript, fn);
  }
  return fn;
}

/**
 * Évalue un script d'indicateur dans un bac à sable (sandbox) isolé.
 * Utilise le cache de compilation V8 pour des performances optimales.
 * 
 * Exemple :
 * const resultat = evaluerIndicateurScript(script.code, { bougies: bougiesM1, parametres: script.parametres });
 */
export function evaluerIndicateurScript(
  codeScript: string,
  contexte: IndicatorContext
): IndicatorExecutionResult | null {
  try {
    // 1️⃣ Récupération de la fonction dynamique depuis le cache haute performance
    const constructeurFn = recupererConstructeurScript(codeScript);

    const instance = constructeurFn(
      contexte,
      calculerLuxAlgoSMC,
      calculerProtectedSwings,
      calculerZigZag,
      calculerUnmitigatedVolumeProfile,
      calculerDetectionLiquidite,
      calculerSweepSpringValidation,
      calculerDetectionLiquiditeEQ,
      calculerDetectionLiquiditeSRTL,
      calculerShvedSupplyDemand,
      calculerOverMitigationHighway,
      calculerMethodeACompression,
      calculerMethodeBOverlap,
      calculerMethodeCSlice,
      calculerUnmitigatedOverlapProfile,
      calculerFractalLtfEntry,
      calculerMoneyManagementRules,
      calculerMtfConductor,
      calculerCompleteSetupVisualizer,
      calculerWyckoffPointAndFigure,
      calculerFractalZigZag,
      calculerCandlestickPatterns,
      calculerLiquidationReintegration,
      calculerLiquidationSweepCombo,
      calculerLiquidationSweepPointFigure,
      calculerLiquidationSweepShved,
      calculerLiquidationSweepChevauchementExtremes,
      calculerLiquidationSweepChevauchementVagueOpposee,
      calculerLiquidationSweepChevauchementMultiVagues,
      calculerShvedBrokenSRMTF,
      calculerSweepNiveauShvedLePlusFort,
      calculerSandboxDojiShvedPlage,
      calculerOrchestrateurSMC,
      calculerOrchestrateurAimantTP,
      calculerLiquidationReintegrationLTF,
      calculerOrderBlocksProtegesVagues,
      calculerBot1MacroFractal,
      calculerBot2PortefeuillePrix,
      calculerBot3LigneDepartUop,
      calculerMiniBosSweepChoch,
      calculerCloturesHoraires,
      calculerBot4AutorouteOvermitigee
    );

    // 2️⃣ Si le script expose une méthode calculer()
    if (instance && typeof instance.calculer === 'function') {
      const res = instance.calculer(contexte);
      return validerResultatIndicateur(res);
    }

    // 3️⃣ Si le script retourne directement le résultat
    if (instance && typeof instance === 'object') {
      return validerResultatIndicateur(instance);
    }

    return null;
  } catch (erreur: any) {
    console.warn(`⚠️ [IndicatorEngine] Erreur d'exécution de l'indicateur :`, erreur.message);
    return null;
  }
}

/**
 * Valide et sécurise l'objet retourné par l'indicateur.
 */
function validerResultatIndicateur(res: any): IndicatorExecutionResult {
  if (!res || typeof res !== 'object') {
    return { donnees: {}, primitives: {} };
  }

  const primitives: VisualPrimitives = {
    boites: Array.isArray(res.primitives?.boites) ? res.primitives.boites : [],
    lignes: Array.isArray(res.primitives?.lignes) ? res.primitives.lignes : [],
    labels: Array.isArray(res.primitives?.labels) ? res.primitives.labels : [],
    courbes: Array.isArray(res.primitives?.courbes) ? res.primitives.courbes : [],
  };

  return {
    donnees: res.donnees && typeof res.donnees === 'object' ? res.donnees : {},
    primitives: primitives,
    typeSpecial: res.typeSpecial,
  };
}
