import { describe, expect, it } from 'vitest';
import type { Bougie } from '@/lib/chartDataHelper';
import type { ZoneShved } from '@/lib/bot/modules/01_liquidite/shvedSupplyDemand';
import type { PalierSuperpositionVagues } from '@/lib/indicators/favoris/unmitigatedOverlapProfile';
import {
  analyserAutorouteAvecNidsDePoule,
  calculerOrchestrateurAimantTP,
  calculerScoreLiquiditeAimant,
  estSRIntactJusquaIndex,
} from '@/lib/indicators/favoris/orchestrateurAimantTP';
import {
  evaluerIndicateurScript,
  INDICATEURS_PAR_DEFAUT,
} from '@/lib/indicators/indicatorEngine';

/**
 * Construit un tableau synthétique de paliers UOP sur une plage de prix [100 -> 119]
 * pour tester la tolérance adaptative aux nids-de-poule.
 */
function creerPaliersAvecNidsDePoule(): PalierSuperpositionVagues[] {
  const paliers: PalierSuperpositionVagues[] = [];

  for (let i = 0; i < 20; i++) {
    // Trous contigus aux index 4..7 (4 paliers = 20%) et isolés aux index 12..14 (3 paliers = 15%)
    // Total trous = 7 / 20 = 35%
    const estTrouContigu = i >= 4 && i <= 7;
    const estSecondTrou = i >= 12 && i <= 14;
    const taux = estTrouContigu || estSecondTrou ? 0.5 : 3.0;

    paliers.push({
      prix: 100 + i,
      sommeBougies: Math.round(taux * 4),
      nbVagues: 4,
      vaguesIndices: [0, 1, 2, 3],
      tauxMoyenBougies: taux,
      estBleuFonce: !estTrouContigu && !estSecondTrou,
      isMitigated: false,
    });
  }

  return paliers;
}

/**
 * Génère une série de bougies synthétiques formant un range puis un retour
 */
function creerBougiesSynthetiques(nombre = 80): Bougie[] {
  const bougies: Bougie[] = [];
  const t0 = 1700000000;

  for (let i = 0; i < nombre; i++) {
    const oscillation = Math.sin(i / 4) * 5;
    const base = 100 + oscillation;
    const open = base;
    const close = base + (i % 2 === 0 ? 1.2 : -1.0);
    const high = Math.max(open, close) + 0.8;
    const low = Math.min(open, close) - 0.8;

    bougies.push({
      time: t0 + i * 900,
      open,
      high,
      low,
      close,
    });
  }

  return bougies;
}

describe('Orchestrateur SMC v2 — Aimant TP & Autoroute Adaptative', () => {
  it('rejette une route avec 35% de nids-de-poule pour un S/R faible (score=15) mais l’accepte pour un S/R majeur (score=95)', () => {
    const paliers = creerPaliersAvecNidsDePoule();

    // Cas 1 : Aimant faible (15/100) ➔ tolérance stricte (environ 20% total, 13.75% contigu)
    const analyseFaible = analyserAutorouteAvecNidsDePoule(paliers, 100, 119, 15);
    expect(analyseFaible.estValide).toBe(false);
    expect(analyseFaible.totalPaliersRoute).toBe(20);
    expect(analyseFaible.pourcentageTotalTrous).toBe(35);
    expect(analyseFaible.plusGrandTrouContiguPourcent).toBe(20);
    expect(analyseFaible.nidsDePoule.length).toBe(2);

    // Cas 2 : Même route vers un aimant majeur (95/100) ➔ tolère les trous jusqu'au TP
    const analyseForte = analyserAutorouteAvecNidsDePoule(paliers, 100, 119, 95);
    expect(analyseForte.estValide).toBe(true);
    expect(analyseForte.motifRejet).toBeUndefined();
    expect(analyseForte.toleranceMaxTrouTotalPourcent).toBeGreaterThan(35);
    expect(analyseForte.toleranceMaxTrouContiguPourcent).toBeGreaterThan(20);
  });

  it('vérifie estSRIntactJusquaIndex sans fuite vers le futur', () => {
    const bougies = creerBougiesSynthetiques(40);
    // On simule une résistance créée à l'index 5 entre 110 et 112
    for (let i = 6; i <= 20; i++) {
      bougies[i] = { ...bougies[i], open: 105, high: 108, low: 104, close: 106 };
    }
    // Cassure nette en clôture uniquement à l'index 21 (> 112)
    bougies[21] = { ...bougies[21], open: 109, high: 115, low: 108, close: 114 };

    const resistance: ZoneShved = {
      id: 'res-test',
      type: 'RESISTANCE',
      prixHaut: 112,
      prixBas: 110,
      prixMedian: 111,
      retests: 2,
      force: 'VERIFIED',
      estFaible: false,
      estCassee: true,
      indexOrigine: 5,
      dateDebut: bougies[5].time,
      dateFin: bougies[39].time,
    };

    // Avant l'origine ➔ invalide
    expect(estSRIntactJusquaIndex(resistance, bougies, 4)).toBe(false);
    // À l'horizon 20 (juste avant la cassure future) ➔ encore INTACT
    expect(estSRIntactJusquaIndex(resistance, bougies, 20)).toBe(true);
    // À l'horizon 21 (clôture au-dessus) ➔ CASSÉ
    expect(estSRIntactJusquaIndex(resistance, bougies, 21)).toBe(false);
  });

  it('donne un meilleur score de liquidité à une zone PROVEN retestée avec collines qu’à une zone WEAK récente', () => {
    const bougies = creerBougiesSynthetiques(60);

    // Création de 2 touches espacées avec une colline nette entre elles sur la zone [100..101]
    bougies[5] = { ...bougies[5], open: 102, high: 103, low: 100.5, close: 102 };
    bougies[12] = { ...bougies[12], open: 105, high: 108, low: 105, close: 107 };
    bougies[20] = { ...bougies[20], open: 102, high: 103, low: 100.4, close: 102.5 };

    const zoneForte: ZoneShved = {
      id: 'sup-fort',
      type: 'SUPPORT',
      prixHaut: 101,
      prixBas: 100,
      prixMedian: 100.5,
      retests: 2,
      force: 'PROVEN',
      estFaible: false,
      estCassee: false,
      indexOrigine: 5,
      dateDebut: bougies[5].time,
      dateFin: bougies[59].time,
    };

    const zoneFaible: ZoneShved = {
      id: 'sup-faible',
      type: 'SUPPORT',
      prixHaut: 99,
      prixBas: 98,
      prixMedian: 98.5,
      retests: 0,
      force: 'WEAK',
      estFaible: true,
      estCassee: false,
      indexOrigine: 55,
      dateDebut: bougies[55].time,
      dateFin: bougies[59].time,
    };

    const scoreFort = calculerScoreLiquiditeAimant(zoneForte, bougies, 58, 1.5);
    const scoreFaible = calculerScoreLiquiditeAimant(zoneFaible, bougies, 58, 1.5);

    expect(scoreFort.score).toBeGreaterThan(scoreFaible.score);
    expect(scoreFort.nbRetestsValides).toBeGreaterThanOrEqual(1);
  });

  it('exécute calculerOrchestrateurAimantTP et le script sandbox par défaut sans erreur', () => {
    const bougies = creerBougiesSynthetiques(90);

    // Cas court (< 30 bougies) ➔ retour propre à zéro
    const resCourt = calculerOrchestrateurAimantTP(bougies.slice(0, 10));
    expect(resCourt.setups).toEqual([]);
    expect(resCourt.statistiques.totalDetectes).toBe(0);

    // Cas complet ➔ structures valides
    const resComplet = calculerOrchestrateurAimantTP(bougies, {
      timeframeSource: 'ACTUEL',
      nbBougiesConfirmation: 3,
      scoreMinLiquiditeAimant: 10,
    });
    expect(resComplet.primitives).toBeDefined();
    expect(Array.isArray(resComplet.primitives.lignes)).toBe(true);
    expect(typeof resComplet.statistiques.scoreMoyenLiquiditeTP).toBe('number');

    // Vérification de l'enregistrement officiel dans indicatorEngine.ts
    const scriptDefaut = INDICATEURS_PAR_DEFAUT.find(
      (ind) => ind.id === 'script-orchestrateur-aimant-tp'
    );
    expect(scriptDefaut).toBeDefined();
    expect(scriptDefaut?.visibleSurGraphique).toBe(false);

    const execSandbox = evaluerIndicateurScript(scriptDefaut!.code, {
      bougies,
      timeframe: 'M15',
      parametres: scriptDefaut!.parametres,
    });
    expect(execSandbox).not.toBeNull();
    expect(execSandbox?.typeSpecial).toBe('orchestrateur-aimant-tp');
    expect(execSandbox?.donnees?.statistiques).toBeDefined();

    // Vérification des paramètres externes de mise en évidence des nids-de-poule
    const defMode = scriptDefaut?.definitionsVariables?.find(
      (v) => v.cle === 'modeScoreZoneAvantNidDePoule'
    );
    const defCouleur = scriptDefaut?.definitionsVariables?.find(
      (v) => v.cle === 'couleurNidDePouleMaxOverlap'
    );
    expect(defMode?.type).toBe('select');
    expect(defMode?.valeurParDefaut).toBe('INTENSITE');
    expect(defCouleur?.valeurParDefaut).toBe('#06B6D4');
  });

  it('bascule le nid-de-poule prioritaire entre INTENSITE et MASSE_TOTALE selon le bloc juste avant chaque trou', () => {
    // Construction d'une route [100 -> 113] avec 2 nids-de-poule :
    // - Bloc 1 (prix 100..101) : 2 paliers très intenses à 8.0 (pic = 8.0, masse = 16.0)
    // - Trou 1 (prix 102..103) : 2 paliers à 0.4
    // - Bloc 2 (prix 104..110) : 7 paliers modérés à 3.0 (pic = 3.0, masse = 21.0)
    // - Trou 2 (prix 111..112) : 2 paliers à 0.4
    // - Fin solide (prix 113) : 1 palier à 2.5
    const tauxParPalier = [8.0, 8.0, 0.4, 0.4, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 3.0, 0.4, 0.4, 2.5];
    const paliers: PalierSuperpositionVagues[] = tauxParPalier.map((taux, i) => ({
      prix: 100 + i,
      sommeBougies: Math.round(taux * 4),
      nbVagues: 4,
      vaguesIndices: [0, 1, 2, 3],
      tauxMoyenBougies: taux,
      estBleuFonce: taux >= 3.0,
      isMitigated: false,
    }));

    // En mode INTENSITE ➔ Trou 1 gagne (pic 8.0 > 3.0)
    const resIntensite = analyserAutorouteAvecNidsDePoule(paliers, 100, 113, 95, {
      modeScoreZoneAvantNidDePoule: 'INTENSITE',
    });
    expect(resIntensite.estValide).toBe(true);
    expect(resIntensite.modeScoreZoneAvant).toBe('INTENSITE');
    expect(resIntensite.indexNidDePoulePrioritaire).toBe(0);
    expect(resIntensite.nidsDePoule[0].estLieAuPlusHautChevauchement).toBe(true);
    expect(resIntensite.nidsDePoule[1].estLieAuPlusHautChevauchement).toBe(false);
    expect(resIntensite.nidsDePoule[0].picOverlapZoneAvant).toBe(8);

    // En mode MASSE_TOTALE ➔ Trou 2 gagne (masse 21.0 > 16.0)
    const resMasse = analyserAutorouteAvecNidsDePoule(paliers, 100, 113, 95, {
      modeScoreZoneAvantNidDePoule: 'MASSE_TOTALE',
    });
    expect(resMasse.estValide).toBe(true);
    expect(resMasse.modeScoreZoneAvant).toBe('MASSE_TOTALE');
    expect(resMasse.indexNidDePoulePrioritaire).toBe(1);
    expect(resMasse.nidsDePoule[0].estLieAuPlusHautChevauchement).toBe(false);
    expect(resMasse.nidsDePoule[1].estLieAuPlusHautChevauchement).toBe(true);
    expect(resMasse.nidsDePoule[1].masseOverlapZoneAvant).toBe(21);
  });

  it('respecte le sens Entrée -> TP en direction VENTE (la zone avant est du côté entrée haut)', () => {
    // Trajet VENTE de prixDepart=111 vers prixCible=100 :
    // En descendant depuis 111 vers 100 :
    // - 111..109 : bloc fort juste avant Trou 1 (taux 7.5)
    // - 108..107 : Trou 1 (taux 0.4)
    // - 106..104 : bloc faible juste avant Trou 2 (taux 2.2)
    // - 103..102 : Trou 2 (taux 0.4)
    // - 101..100 : arrivée solide (taux 2.0)
    const tauxAscendants = [2.0, 2.0, 0.4, 0.4, 2.2, 2.2, 2.2, 0.4, 0.4, 7.5, 7.5, 7.5];
    const paliers: PalierSuperpositionVagues[] = tauxAscendants.map((taux, i) => ({
      prix: 100 + i,
      sommeBougies: Math.round(taux * 4),
      nbVagues: 4,
      vaguesIndices: [0, 1, 2, 3],
      tauxMoyenBougies: taux,
      estBleuFonce: taux >= 3.0,
      isMitigated: false,
    }));

    const resVente = analyserAutorouteAvecNidsDePoule(paliers, 111, 100, 95, {
      modeScoreZoneAvantNidDePoule: 'INTENSITE',
    });
    expect(resVente.nidsDePoule.length).toBe(2);
    // Le 1er trou rencontré en descendant (108..107) est précédé côté entrée par 7.5
    expect(resVente.indexNidDePoulePrioritaire).toBe(0);
    expect(resVente.nidsDePoule[0].estLieAuPlusHautChevauchement).toBe(true);
    expect(resVente.nidsDePoule[0].picOverlapZoneAvant).toBe(7.5);
    expect(resVente.nidsDePoule[0].prixBas).toBeLessThan(resVente.nidsDePoule[0].prixHaut);
    expect(resVente.nidsDePoule[1].prixBas).toBeLessThan(resVente.nidsDePoule[1].prixHaut);
  });
});
