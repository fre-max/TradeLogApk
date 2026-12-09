import { describe, expect, it } from 'vitest';
import type { Bougie } from '@/lib/chartDataHelper';
import {
  calculerOrderBlocksProtegesVagues,
  calculerZoneFibonacciOB,
  detecterPasTemporelSecondes,
  detecterVaguesStructure,
  evaluerPlanDeGuerreOB,
  evaluerProtectionOBStructure,
  resoudreDelaisPlanDeGuerre,
} from '@/lib/indicators/favoris/orderBlocksProtegesVagues';
import {
  evaluerIndicateurScript,
  INDICATEURS_PAR_DEFAUT,
} from '@/lib/indicators/indicatorEngine';

/**
 * Construit un tableau de bougies synthétiques à partir d'une courbe de prix (open -> close)
 * pour tester précisément les vagues CHoCH (V1), BOS (V2) et les réactions sur Order Blocks.
 */
function construireBougiesDepuisCourbe(
  etapes: Array<{ o: number; c: number; h?: number; l?: number }>,
  t0 = 1700000000
): Bougie[] {
  return etapes.map((e, i) => {
    const hautBase = Math.max(e.o, e.c);
    const basBase = Math.min(e.o, e.c);
    return {
      time: t0 + i * 14400,
      open: e.o,
      high: e.h ?? hautBase + 0.2,
      low: e.l ?? basBase - 0.2,
      close: e.c,
    };
  });
}

/**
 * Génère une structure complète :
 * - Baisse initiale (swing high à 110, descente jusqu'à 95)
 * - Vague 1 (CHoCH haussier) cassant 110 à la hausse avec 2 OB haussiers dans la jambe
 * - Retour dans un OB de V1 puis cassure du sommet V1 -> V1 PROTÉGÉ ✅
 * - Vague 2 (1er BOS haussier) cassant le nouveau sommet avec OB haussier
 * - Descente qui traverse en clôture l'OB de V2 -> V2 CASSÉ ❌ puis CHoCH baissier (retour à V1)
 */
function creerScenarioV1ProtegeEtV2Casse(): Bougie[] {
  const e: Array<{ o: number; c: number; h?: number; l?: number }> = [
    // 0..3 : montée initiale vers swing high 110 (index 4)
    { o: 105, c: 106 },
    { o: 106, c: 107 },
    { o: 107, c: 108 },
    { o: 108, c: 109.2 },
    { o: 109.2, c: 109.5, h: 110.0, l: 108.8 }, // 4: Swing High (swingLength=3)
    // 5..9 : baisse jusqu'à 95 (index 9 = origine V1)
    { o: 109.5, c: 107 },
    { o: 107, c: 104 },
    { o: 104, c: 100 },
    { o: 100, c: 97 },
    { o: 97, c: 95.5, h: 97.5, l: 95.0 }, // 9: bougie baisse = OB1 extrême [95.0..97.5]
    // 10..13 : impulsion V1 + petit repli (OB2 à 12) + cassure 110 à 14 (CHoCH = V1)
    { o: 95.8, c: 101.0, h: 101.5, l: 95.6 }, // 10: impulsion > 97.5
    { o: 101.0, c: 104.0 },
    { o: 104.0, c: 102.5, h: 104.5, l: 102.0 }, // 12: bougie baisse intermédiaire = OB2 [102.0..104.5]
    { o: 102.6, c: 108.5, h: 109.0, l: 102.4 }, // 13: impulsion > 104.5
    { o: 108.5, c: 111.5, h: 112.0, l: 108.2 }, // 14: CHoCH haussier (> 110) ➔ VAGUE 1
    // 15..16 : sommet V1 atteint à 114 (index 15 = Swing High)
    { o: 111.5, c: 113.5, h: 114.0, l: 111.2 }, // 15: Swing High 114
    { o: 113.5, c: 110.0 },
    { o: 110.0, c: 106.0 },
    { o: 106.0, c: 104.0, h: 106.5, l: 103.5 }, // 18: touche OB2 [102..104.5] SANS clôturer sous 102
    // 19..21 : rebond depuis OB2 et 1er BOS haussier (> 114) ➔ OB2 devient PROTEGE ✅ & crée VAGUE 2 !
    { o: 104.2, c: 109.0 },
    { o: 109.0, c: 112.5, h: 113.0, l: 108.8 },
    { o: 112.5, c: 111.2, h: 112.8, l: 110.8 }, // 21: bougie baisse OB de V2 [110.8..112.8]
    { o: 111.4, c: 115.2, h: 116.0, l: 111.2 }, // 22: 1er BOS (> 114) ➔ VAGUE 2 ! (et OB2 de V1 est PROTÉGÉ ✅)
    // 23..28 : sommet à 117 puis retournement baissier cassant l'OB V2 [110.8..112.8] et le HL 103.5
    { o: 115.2, c: 116.5, h: 117.0, l: 115.0 },
    { o: 116.5, c: 114.0 },
    { o: 114.0, c: 111.5 },
    { o: 111.5, c: 109.5, h: 112.0, l: 109.0 }, // 26: clôture 109.5 < 110.8 ➔ OB de V2 CASSÉ ❌
    { o: 109.5, c: 105.0 },
    { o: 105.0, c: 102.0, h: 105.5, l: 101.8 }, // 28: CHoCH baissier (< 103.5) ➔ nouvelle VAGUE 1 baissière
    { o: 102.0, c: 101.0 },
    { o: 101.0, c: 100.5 },
  ];

  return construireBougiesDepuisCourbe(e);
}

describe('Order Blocks Protégés par Vague (V1 vs V2)', () => {
  it('numérote correctement CHoCH -> V1, 1er BOS -> V2, et retour à V1 au CHoCH inverse', () => {
    const bougies = creerScenarioV1ProtegeEtV2Casse();
    const vagues = detecterVaguesStructure(bougies, 3);

    expect(vagues.length).toBeGreaterThanOrEqual(3);
    expect(vagues[0].type).toBe('CHoCH');
    expect(vagues[0].direction).toBe(1);
    expect(vagues[0].numeroVague).toBe(1);

    expect(vagues[1].type).toBe('BOS');
    expect(vagues[1].direction).toBe(1);
    expect(vagues[1].numeroVague).toBe(2);

    const vagueBaissiere = vagues.find((v) => v.direction === -1);
    expect(vagueBaissiere).toBeDefined();
    expect(vagueBaissiere?.type).toBe('CHoCH');
    expect(vagueBaissiere?.numeroVague).toBe(1);
  });

  it('évalue Option A (Protégé vs Cassé) et calcule les statistiques V1 vs V2', () => {
    const bougies = creerScenarioV1ProtegeEtV2Casse();
    const res = calculerOrderBlocksProtegesVagues(bougies, {
      swingLength: 3,
      modeSelectionOB: 'TOUS',
      filtreVague: 'TOUTES',
      exigerSweepLiquiditeAvant: false,
    });

    // Dans Vague 1 haussière : OB2 [102..104.5] est touché à 18 puis rebondit et casse 114 -> PROTEGE
    const obV1Protege = res.orderBlocks.find(
      (o) => o.numeroVague === 1 && o.direction === 1 && o.index === 12
    );
    expect(obV1Protege?.statut).toBe('PROTEGE');
    expect(obV1Protege?.estTouche).toBe(true);

    // Dans Vague 2 haussière : OB [110.8..112.8] est cassé en clôture à 26 -> CASSE
    const obV2Casse = res.orderBlocks.find(
      (o) => o.numeroVague === 2 && o.direction === 1
    );
    expect(obV2Casse?.statut).toBe('CASSE');

    expect(res.statistiquesParVague.vague1.proteges).toBeGreaterThanOrEqual(1);
    expect(res.statistiquesParVague.vague2.casses).toBeGreaterThanOrEqual(1);
    expect(res.statistiquesParVague.vague1.tauxProtectionPourcent).toBeGreaterThan(
      res.statistiquesParVague.vague2.tauxProtectionPourcent
    );
  });

  it('gère Option B (TOUS vs EXTREME_SEUL) et le filtre par vague (VAGUE_1 / VAGUE_2)', () => {
    const bougies = creerScenarioV1ProtegeEtV2Casse();

    const resTousV1 = calculerOrderBlocksProtegesVagues(bougies, {
      swingLength: 3,
      modeSelectionOB: 'TOUS',
      filtreVague: 'VAGUE_1',
      exigerSweepLiquiditeAvant: false,
    });
    const resExtremeV1 = calculerOrderBlocksProtegesVagues(bougies, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      filtreVague: 'VAGUE_1',
      exigerSweepLiquiditeAvant: false,
    });

    // Vague 1 haussière possède 2 OB en mode TOUS (index 9 extrême + index 12 intermédiaire) vs 1 seul en EXTREME_SEUL
    const obsV1HausseTous = resTousV1.orderBlocksAffiches.filter((o) => o.direction === 1);
    const obsV1HausseExtreme = resExtremeV1.orderBlocksAffiches.filter((o) => o.direction === 1);
    expect(obsV1HausseTous.length).toBeGreaterThan(obsV1HausseExtreme.length);
    expect(obsV1HausseExtreme.every((o) => o.estOBExtreme)).toBe(true);
    expect(resTousV1.orderBlocksAffiches.every((o) => o.numeroVague === 1)).toBe(true);

    const resV2Seule = calculerOrderBlocksProtegesVagues(bougies, {
      swingLength: 3,
      modeSelectionOB: 'TOUS',
      filtreVague: 'VAGUE_2',
      exigerSweepLiquiditeAvant: false,
    });
    expect(resV2Seule.orderBlocksAffiches.every((o) => o.numeroVague === 2)).toBe(true);
  });

  it('filtre uniquement les OB dont la vague a balayé un pivot de liquidité précédent (Sweep + Inducement)', () => {
    // Scénario avec un creux intact à l'index 4 (prix = 96.0) balayé ensuite par l'origine de la vague (low = 94.8),
    // puis un micro-creux Inducement devant l'OB avant son retour
    const scenario = construireBougiesDepuisCourbe([
      { o: 100, c: 99 },
      { o: 99, c: 98 },
      { o: 98, c: 97.2 },
      { o: 97.2, c: 96.5 },
      { o: 96.5, c: 96.8, h: 97.2, l: 96.0 }, // 4: Creux de liquidité intact (96.0)
      { o: 96.8, c: 98.5 },
      { o: 98.5, c: 101.0 },
      { o: 101.0, c: 104.5, h: 105.0, l: 100.8 }, // 7: Swing High 105.0 (swingLength=3)
      { o: 104.5, c: 102.0 },
      { o: 102.0, c: 99.0 },
      { o: 99.0, c: 97.0 },
      { o: 97.0, c: 95.6, h: 97.5, l: 94.8 }, // 11: BALAYE 96.0 (low=94.8) -> OB haussier [94.8..97.5] !
      { o: 95.8, c: 101.5, h: 102.0, l: 95.6 }, // 12: Impulsion > 97.5
      { o: 101.5, c: 106.2, h: 106.5, l: 101.2 }, // 13: CHoCH (> 105)
      { o: 106.2, c: 107.0, h: 107.5, l: 105.8 }, // 14: sommet avant IDM
      { o: 107.0, c: 102.0, h: 107.1, l: 101.5 }, // 15: creux IDM à 101.5 (> OB.haut 97.5)
      { o: 102.0, c: 104.5, h: 104.8, l: 101.9 }, // 16: rebond validant le creux IDM
      { o: 104.5, c: 99.5, h: 104.6, l: 99.0 }, // 17: casse l'IDM 101.5
      { o: 99.5, c: 97.2, h: 99.8, l: 96.2 }, // 18: touche l'OB [94.8..97.5] après sweep de l'IDM !
      { o: 97.2, c: 103.0 },
      { o: 103.0, c: 108.5, h: 109.0, l: 102.8 }, // 20: casse 107.5 -> OB PROTEGE ✅
    ]);

    const resAvecSweep = calculerOrderBlocksProtegesVagues(scenario, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: true,
      exigerInducementDevantOB: true,
    });
    const obTrouve = resAvecSweep.orderBlocks.find((o) => o.index === 11);
    expect(obTrouve).toBeDefined();
    expect(obTrouve?.aSweepLiquiditeAvant).toBe(true);
    expect(obTrouve?.prixLiquiditeBalayee).toBe(96.0);
    expect(obTrouve?.aInducementDevant).toBe(true);
    expect(obTrouve?.statut).toBe('PROTEGE');
    expect(resAvecSweep.primitives.lignes?.some((l) => l.id?.includes('-sweep'))).toBe(true);

    // Sur le scénario sans sweep préalable, exigerSweepLiquiditeAvant=true filtre les OB haussiers initiaux
    const resSansSweep = calculerOrderBlocksProtegesVagues(creerScenarioV1ProtegeEtV2Casse(), {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: true,
    });
    expect(resSansSweep.orderBlocks.some((o) => o.index === 9)).toBe(false);
  });

  it('invalide en CASSE dès qu’une mèche traverse le SL en mode MECHE_SL_REEL (défaut) mais pas en mode CLOTURE', () => {
    const scenarioMeche = construireBougiesDepuisCourbe([
      { o: 105, c: 106 },
      { o: 106, c: 107 },
      { o: 107, c: 108 },
      { o: 108, c: 109.2 },
      { o: 109.2, c: 109.5, h: 110.0, l: 108.8 }, // 4: Swing High 110.0 (swingLength=3)
      { o: 109.5, c: 107 },
      { o: 107, c: 104 },
      { o: 104, c: 99 },
      { o: 99, c: 96.5, h: 98.5, l: 96.0 }, // 8: OB haussier extrême [96.0..98.5]
      { o: 96.8, c: 101.0, h: 101.5, l: 96.6 }, // 9: Impulsion > 98.5
      { o: 101.0, c: 106.0 },
      { o: 106.0, c: 111.5, h: 112.0, l: 105.8 }, // 11: CHoCH (> 110)
      { o: 111.5, c: 113.5, h: 114.0, l: 111.0 }, // 12: Sommet objectif 114.0
      { o: 113.5, c: 105.0 },
      { o: 105.0, c: 97.5, h: 105.2, l: 95.5 }, // 14: Mèche traverse ob.bas (95.5 <= 96.0) MAIS clôture au-dessus (97.5 > 96.0) !
      { o: 97.5, c: 108.0 },
      { o: 108.0, c: 115.0, h: 115.5, l: 107.8 }, // 16: Casse 114.0
      { o: 115.0, c: 115.4 },
      { o: 115.4, c: 115.8 },
      { o: 115.8, c: 116.2 },
    ]);

    // Défaut = MECHE_SL_REEL : la mèche à 95.5 a touché le SL -> CASSE ❌
    const resSLReel = calculerOrderBlocksProtegesVagues(scenarioMeche, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: false,
    });
    expect(resSLReel.orderBlocks[0]?.statut).toBe('CASSE');

    // Mode CLOTURE : clôture restée à 97.5 (> 96.0) puis cassure 114.0 -> PROTEGE ✅
    const resCloture = calculerOrderBlocksProtegesVagues(scenarioMeche, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: false,
      modeInvalidationOB: 'CLOTURE',
    });
    expect(resCloture.orderBlocks[0]?.statut).toBe('PROTEGE');
  });

  it('est enregistré dans indicatorEngine.ts et s’exécute proprement dans le sandbox', () => {
    const bougies = creerScenarioV1ProtegeEtV2Casse();
    const script = INDICATEURS_PAR_DEFAUT.find(
      (i) => i.id === 'script-order-blocks-proteges-vagues'
    );
    expect(script).toBeDefined();
    expect(script?.visibleSurGraphique).toBe(false);
    expect(script?.parametres.filtreVague).toBe('VAGUE_2');
    expect(script?.parametres.swingLength).toBe(8);
    expect(script?.parametres.modeSelectionOB).toBe('EXTREME_SEUL');
    expect(script?.parametres.modeInvalidationOB).toBe('MECHE_SL_REEL');
    expect(script?.parametres.exigerSweepLiquiditeAvant).toBe(true);
    expect(script?.parametres.rejeterOBZonePremium).toBe(true);
    expect(script?.parametres.activerPlanDeGuerre).toBe(true);
    expect(script?.parametres.sortirSurChochInverse).toBe(false);
    expect(script?.parametres.rejeterEnlisementAvantEntree).toBe(true);
    expect(script?.parametres.maxCloturesDansOBAvantEntree).toBe(2);
    expect(script?.parametres.maxCloturesDansOBPendantGuerre).toBe(6);
    expect(script?.parametres.margeStopLossPct).toBe(10);
    expect(
      script?.definitionsVariables?.some((v) => v.cle === 'activerPlanDeGuerre')
    ).toBe(true);

    const exec = evaluerIndicateurScript(script!.code, {
      bougies,
      timeframe: '4h',
      parametres: {
        ...script!.parametres,
        filtreVague: 'TOUTES',
        swingLength: 3,
        exigerSweepLiquiditeAvant: false,
        rejeterOBZonePremium: false,
        activerPlanDeGuerre: false,
      },
    });
    expect(exec).not.toBeNull();
    expect(exec?.typeSpecial).toBe('order-blocks-proteges-vagues');
    expect(exec?.donnees?.statistiquesParVague).toBeDefined();
    expect(exec?.primitives?.boites?.length).toBeGreaterThan(0);
  });

  it('calcule les badges informatifs (nbOBDansVague, re-test, Fibonacci) et rejette la zone Premium (> 50 %)', () => {
    const scenario = creerScenarioV1ProtegeEtV2Casse();
    const resComplet = calculerOrderBlocksProtegesVagues(scenario, {
      swingLength: 3,
      modeSelectionOB: 'TOUS',
      filtreVague: 'TOUTES',
      exigerSweepLiquiditeAvant: false,
      rejeterOBZonePremium: false,
    });

    const obV1 = resComplet.orderBlocks.find((o) => o.numeroVague === 1 && o.direction === 1 && o.estOBExtreme);
    const obV2Premium = resComplet.orderBlocks.find(
      (o) => o.numeroVague === 2 && o.direction === 1 && o.index === 21
    );
    expect(obV1?.nbOBDansVague).toBe(2);
    expect(obV1?.zoneFibonacci).toBe('EXTREME_79_100');
    expect(obV2Premium?.zoneFibonacci).toBe('PREMIUM_SUP_50');

    // En activant le rejet Premium (< 50 % de profondeur), obV2Premium en haut de jambe est exclu
    const resSansPremium = calculerOrderBlocksProtegesVagues(scenario, {
      swingLength: 3,
      modeSelectionOB: 'TOUS',
      filtreVague: 'TOUTES',
      exigerSweepLiquiditeAvant: false,
      rejeterOBZonePremium: true,
    });
    expect(resSansPremium.orderBlocks.some((o) => o.id === obV1?.id)).toBe(true);
    expect(resSansPremium.orderBlocks.some((o) => o.id === obV2Premium?.id)).toBe(false);

    // Vérification unitaire directe des tranches Fibonacci et du badge re-test
    expect(calculerZoneFibonacciOB(true, 100, 110, 107).zoneFibonacci).toBe('PREMIUM_SUP_50');
    expect(calculerZoneFibonacciOB(true, 100, 110, 104.5).zoneFibonacci).toBe('DISCOUNT_50_62');
    expect(calculerZoneFibonacciOB(true, 100, 110, 103).zoneFibonacci).toBe('OTE_62_79');
    expect(calculerZoneFibonacciOB(true, 100, 110, 101).zoneFibonacci).toBe('EXTREME_79_100');
  });

  it('adapte automatiquement les délais Maturation, Survie et SL -0.5R selon l’UT du graphique', () => {
    const bM15 = construireBougiesDepuisCourbe(
      Array.from({ length: 10 }, () => ({ o: 100, c: 101 })),
      1700000000
    ).map((b, idx) => ({ ...b, time: 1700000000 + idx * 900 }));

    expect(detecterPasTemporelSecondes(bM15)).toBe(900);
    expect(resoudreDelaisPlanDeGuerre(900, { modeDelaiMaturation: 'AUTO_UT' })).toEqual({
      delaiMaturationBougies: 0,
      delaiExpirationMaxBougies: 96,
      bougiesSurvie: 0,
      bougiesReductionSL: 0,
    });
    expect(resoudreDelaisPlanDeGuerre(3600, { modeDelaiMaturation: 'AUTO_UT' })).toEqual({
      delaiMaturationBougies: 48,
      delaiExpirationMaxBougies: 500,
      bougiesSurvie: 2,
      bougiesReductionSL: 18,
    });
    expect(resoudreDelaisPlanDeGuerre(14400, { modeDelaiMaturation: 'AUTO_UT' })).toEqual({
      delaiMaturationBougies: 18,
      delaiExpirationMaxBougies: 0,
      bougiesSurvie: 2,
      bougiesReductionSL: 18,
    });
    expect(resoudreDelaisPlanDeGuerre(86400, { modeDelaiMaturation: 'AUTO_UT' })).toEqual({
      delaiMaturationBougies: 24,
      delaiExpirationMaxBougies: 0,
      bougiesSurvie: 2,
      bougiesReductionSL: 18,
    });
    expect(
      resoudreDelaisPlanDeGuerre(900, {
        modeDelaiMaturation: 'MANUEL',
        delaiMaturationMinBougies: 12,
        delaiExpirationMaxBougies: 240,
        bougiesSurvieApresTouche: 3,
        reduireSlMoitieApresBougies: 10,
      })
    ).toEqual({
      delaiMaturationBougies: 12,
      delaiExpirationMaxBougies: 240,
      bougiesSurvie: 3,
      bougiesReductionSL: 10,
    });
  });

  it('filtre Avant la Guerre (Maturation >= 18b, Survie 2 bougies et R:R >= 2.0)', () => {
    // Construit une vague haussière (origine OB [95..97], cassure à l'index 11) puis 20 bougies de consolidation avant touche
    const etapes = [
      { o: 104, c: 105 },
      { o: 105, c: 106 },
      { o: 106, c: 107 },
      { o: 107, c: 108.5, h: 109, l: 107 }, // 3: Swing High 109 (L=3)
      { o: 108.5, c: 105 },
      { o: 105, c: 100 },
      { o: 100, c: 96, h: 97, l: 95 }, // 6: OB haussier [95..97]
      { o: 96.5, c: 101, h: 101.5, l: 96.2 }, // 7: impulsion > 97
      { o: 101, c: 105 },
      { o: 105, c: 108 },
      { o: 108, c: 108.8 },
      { o: 108.8, c: 110.5, h: 111, l: 108.5 }, // 11: CHoCH > 109
      // 19 bougies au-dessus de 97 avant retour (maturation = 20 bougies >= 18)
      ...Array.from({ length: 19 }, () => ({ o: 107, c: 108, h: 112, l: 106 })),
      { o: 106, c: 96.8, h: 106.5, l: 96.5 }, // 31: touche OB (low 96.5 <= 97, > 95) -> dur = 31 - 11 = 20 >= 18
      { o: 96.8, c: 97.4, h: 98.0, l: 96.2 }, // 32: survie +1 (> 95)
      { o: 97.4, c: 98.0, h: 98.5, l: 96.8 }, // 33: survie +2 -> entrée à 98.0, SL=95 (risque 3), TP=112 -> RR=(112-98)/3=4.67 >= 2
      { o: 98.0, c: 105.0, h: 105.5, l: 97.8 },
      { o: 105.0, c: 112.5, h: 113.0, l: 104.5 }, // 35: TP atteint -> +4.67R
    ];
    const bougies = construireBougiesDepuisCourbe(etapes);
    const vagues = detecterVaguesStructure(bougies, 3);
    const vague0 = vagues[0];
    const obCand = {
      id: 'v0-ob-6',
      vagueId: vague0.id,
      typeCassure: vague0.type,
      numeroVague: 1,
      direction: 1 as const,
      index: 6,
      temps: bougies[6].time,
      haut: 97,
      bas: 95,
      estOBExtreme: true,
      aUnFVG: false,
      nbOBDansVague: 1,
      estRetesteAvantBOS: false,
    };
    const obBase = evaluerProtectionOBStructure(bougies, obCand, vague0, 'MECHE_SL_REEL');
    const delaisH4 = resoudreDelaisPlanDeGuerre(14400, { modeDelaiMaturation: 'AUTO_UT' });

    const qualifie = evaluerPlanDeGuerreOB(
      bougies,
      obBase,
      vague0,
      {
        delais: delaisH4,
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
      },
      new Map()
    );
    expect(qualifie.qualifie).toBe(true);
    expect(qualifie.ob?.statut).toBe('PROTEGE');
    expect(qualifie.ob?.resultatR).toBeCloseTo(4.67, 1);

    // Avec un R:R exigé de 6.0 (alors qu'il reste 4.67R), le filtre Avant la guerre refuse l'entrée
    const rejeteRR = evaluerPlanDeGuerreOB(
      bougies,
      obBase,
      vague0,
      {
        delais: delaisH4,
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 6.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
      },
      new Map()
    );
    expect(rejeteRR.qualifie).toBe(false);

    // Avec une expiration max de 15 bougies (alors que le retour arrive à 20 bougies), l'OB expiré est écarté
    const rejeteExpire = evaluerPlanDeGuerreOB(
      bougies,
      obBase,
      vague0,
      {
        delais: { ...delaisH4, delaiExpirationMaxBougies: 15 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
      },
      new Map()
    );
    expect(rejeteExpire.qualifie).toBe(false);
  });

  it('gère Pendant la Guerre (Breakeven 65 %, SL -0.5R, Retraite CHoCH inverse) et stats R:R / PF', () => {
    // Base commune : entrée à index 6 (close=100), SL=96 (risque 4), TP=112 (RR=3.0)
    // Breakeven 65% = 100 + 0.65 * 12 = 107.8
    const creerBougiesTest = (suite: Array<{ o: number; c: number; h: number; l: number }>) =>
      construireBougiesDepuisCourbe([
        { o: 100, c: 101, h: 102, l: 99 },
        { o: 101, c: 102, h: 103, l: 100 },
        { o: 102, c: 96.5, h: 98, l: 96 }, // 2: OB [96..98]
        { o: 96.5, c: 104, h: 105, l: 96.2 }, // 3: cassure
        { o: 104, c: 97.5, h: 104.5, l: 97.0 }, // 4: touche OB (dur=1)
        { o: 97.5, c: 99.0, h: 99.5, l: 97.2 }, // 5: survie +1
        { o: 99.0, c: 100.0, h: 100.5, l: 98.5 }, // 6: survie +2 -> entrée à 100.0
        ...suite,
      ]);

    const mkVagueEtBase = (b: Bougie[]) => {
      const vague = {
        id: 'v-guerre',
        type: 'BOS' as const,
        direction: 1 as const,
        numeroVague: 2,
        indexOrigine: 2,
        prixOrigine: 96,
        tempsOrigine: b[2].time,
        indexNiveauCasse: 1,
        prixCassure: 103,
        indexCassure: 3,
        tempsCassure: b[3].time,
      };
      const obBase = {
        id: 'ob-guerre',
        vagueId: vague.id,
        typeCassure: 'BOS' as const,
        numeroVague: 2,
        direction: 1 as const,
        index: 2,
        temps: b[2].time,
        haut: 98,
        bas: 96,
        estOBExtreme: true,
        aUnFVG: false,
        nbOBDansVague: 1,
        estRetesteAvantBOS: false,
        profondeurFiboPct: 87.5,
        zoneFibonacci: 'EXTREME_79_100' as const,
        statut: 'EN_COURS' as const,
        estTouche: true,
        indexTouche: 4,
        tempsTouche: b[4].time,
        prixObjectifBOS: 112,
        aSweepLiquiditeAvant: true,
        aInducementDevant: false,
        aligneTendanceFond: false,
      };
      return { vague, obBase };
    };

    // 1) Breakeven tardif à 65 % (107.8 atteint puis retour à l'entrée 100 -> BREAKEVEN 0R)
    const bBE = creerBougiesTest([
      { o: 100, c: 108.2, h: 108.5, l: 99.8 }, // 7: touche BE 65% (108.5 >= 107.8)
      { o: 108.2, c: 99.0, h: 108.2, l: 98.8 }, // 8: revient sous 100 -> stoppé à 0R
    ]);
    const g1 = mkVagueEtBase(bBE);
    const resBE = evaluerPlanDeGuerreOB(
      bBE,
      g1.obBase,
      g1.vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
      },
      new Map()
    );
    expect(resBE.qualifie).toBe(true);
    expect(resBE.ob?.statut).toBe('BREAKEVEN');
    expect(resBE.ob?.resultatR).toBe(0);
    expect(resBE.ob?.raisonSortie).toBe('BREAKEVEN_65PCT');

    // 2) Réduction du SL à -0.5R (98.0) après 2 bougies puis cassure à 97.5 -> -0.5R au lieu de -1R
    const bSL50 = creerBougiesTest([
      { o: 100, c: 99.5, h: 101.0, l: 99.0 }, // 7: +1b
      { o: 99.5, c: 99.2, h: 100.2, l: 98.8 }, // 8: +2b (>= reduction=2) -> SL remonte à 98.0
      { o: 99.2, c: 97.6, h: 99.5, l: 97.5 }, // 9: touche 98.0 -> -0.5R
    ]);
    const g2 = mkVagueEtBase(bSL50);
    const resSL50 = evaluerPlanDeGuerreOB(
      bSL50,
      g2.obBase,
      g2.vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 2 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
      },
      new Map()
    );
    expect(resSL50.ob?.statut).toBe('CASSE');
    expect(resSL50.ob?.resultatR).toBe(-0.5);
    expect(resSL50.ob?.raisonSortie).toBe('SL_REDUIT_MOITIE');

    // 3) Sortie défensive sur CHoCH inverse à l'index 8 (close=102 -> +0.5R)
    const bChoch = creerBougiesTest([
      { o: 100, c: 103.0, h: 103.5, l: 99.5 }, // 7
      { o: 103, c: 102.0, h: 103.2, l: 101.5 }, // 8: CHoCH baissier (-1) -> sortie à +0.5R
    ]);
    const g3 = mkVagueEtBase(bChoch);
    const chochMap = new Map<number, 1 | -1>([[8, -1]]);
    const resChoch = evaluerPlanDeGuerreOB(
      bChoch,
      g3.obBase,
      g3.vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: true,
      },
      chochMap
    );
    expect(resChoch.ob?.statut).toBe('PROTEGE');
    expect(resChoch.ob?.resultatR).toBe(0.5);
    expect(resChoch.ob?.raisonSortie).toBe('RETRAITE_CHOCH_INVERSE');

    // Vérification du calcul des stats Winrate + R:R sur un jeu réel de l'indicateur
    const resStats = calculerOrderBlocksProtegesVagues(creerScenarioV1ProtegeEtV2Casse(), {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: false,
    });
    expect(typeof resStats.statistiquesParVague.global.rrMoyen).toBe('number');
    expect(typeof resStats.statistiquesParVague.global.profitFactor).toBe('number');
    expect(typeof resStats.statistiquesParVague.global.totalR).toBe('number');
    expect(resStats.statistiquesParVague.global.breakevens).toBe(0);
  });

  it('applique l’anti-enlisement Avant (rejet 3/3) et Pendant la Guerre (sortie après 6 clôtures dans l’OB avant BE)', () => {
    // 1) Avant la guerre : OB [96..98], 3 bougies consécutives (contact + 2 survie) clôturées DANS [96..98]
    const bougiesBloquees = construireBougiesDepuisCourbe([
      { o: 100, c: 101, h: 102, l: 99 },
      { o: 101, c: 102, h: 103, l: 100 },
      { o: 102, c: 96.5, h: 98, l: 96 }, // 2: OB [96..98]
      { o: 96.5, c: 104, h: 105, l: 96.2 }, // 3: cassure
      { o: 104, c: 97.2, h: 104.5, l: 96.8 }, // 4: contact + clôture dans OB (1/3)
      { o: 97.2, c: 97.4, h: 98.2, l: 96.7 }, // 5: survie +1 clôture dans OB (2/3)
      { o: 97.4, c: 97.8, h: 98.5, l: 96.9 }, // 6: survie +2 clôture dans OB (3/3) -> bloqué !
      { o: 97.8, c: 112.5, h: 113.0, l: 97.5 },
    ]);
    const vagueBloquee = {
      id: 'v-enlisement-1',
      type: 'BOS' as const,
      direction: 1 as const,
      numeroVague: 2,
      indexOrigine: 2,
      prixOrigine: 96,
      tempsOrigine: bougiesBloquees[2].time,
      indexNiveauCasse: 1,
      prixCassure: 103,
      indexCassure: 3,
      tempsCassure: bougiesBloquees[3].time,
    };
    const obBloqueBase = {
      id: 'ob-enlisement-1',
      vagueId: vagueBloquee.id,
      typeCassure: 'BOS' as const,
      numeroVague: 2,
      direction: 1 as const,
      index: 2,
      temps: bougiesBloquees[2].time,
      haut: 98,
      bas: 96,
      estOBExtreme: true,
      aUnFVG: false,
      nbOBDansVague: 1,
      estRetesteAvantBOS: false,
      profondeurFiboPct: 87.5,
      zoneFibonacci: 'EXTREME_79_100' as const,
      statut: 'EN_COURS' as const,
      estTouche: true,
      indexTouche: 4,
      tempsTouche: bougiesBloquees[4].time,
      prixObjectifBOS: 112,
      aSweepLiquiditeAvant: true,
      aInducementDevant: false,
      aligneTendanceFond: false,
    };

    const resRejeteAvant = evaluerPlanDeGuerreOB(
      bougiesBloquees,
      obBloqueBase,
      vagueBloquee,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
        rejeterEnlisementAvantEntree: true,
        maxCloturesDansOBAvantEntree: 2,
        maxCloturesDansOBPendantGuerre: 6,
      },
      new Map()
    );
    expect(resRejeteAvant.qualifie).toBe(false);

    const resSansFiltreAvant = evaluerPlanDeGuerreOB(
      bougiesBloquees,
      obBloqueBase,
      vagueBloquee,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
        rejeterEnlisementAvantEntree: false,
      },
      new Map()
    );
    expect(resSansFiltreAvant.qualifie).toBe(true);

    // 2) Pendant la guerre : 2 clôtures pendant la survie puis 4 de plus (= 6 au total) avant BE 65 % -> SORTIE_ENLISEMENT_OB
    const bougiesCampent = construireBougiesDepuisCourbe([
      { o: 100, c: 101, h: 102, l: 99 },
      { o: 101, c: 102, h: 103, l: 100 },
      { o: 102, c: 96.5, h: 98, l: 96 }, // 2: OB [96..98]
      { o: 96.5, c: 104, h: 105, l: 96.2 }, // 3: cassure
      { o: 104, c: 97.2, h: 104.5, l: 96.8 }, // 4: touche + clôture dans OB (1)
      { o: 97.2, c: 97.4, h: 98.2, l: 96.7 }, // 5: survie +1 clôture dans OB (2)
      { o: 97.4, c: 99.0, h: 99.5, l: 97.0 }, // 6: survie +2 clôture HORS OB -> qualifié (2/3 <= max 2), entrée=99
      { o: 99.0, c: 97.5, h: 99.2, l: 97.1 }, // 7: clôture OB (3)
      { o: 97.5, c: 97.6, h: 98.4, l: 97.0 }, // 8: clôture OB (4)
      { o: 97.6, c: 97.7, h: 98.5, l: 97.1 }, // 9: clôture OB (5)
      { o: 97.7, c: 97.8, h: 98.6, l: 97.2 }, // 10: clôture OB (6) -> sortie d'urgence à 97.8 (-0.4R)
      { o: 97.8, c: 95.5, h: 98.0, l: 95.2 },
    ]);
    const resSortieEnlisement = evaluerPlanDeGuerreOB(
      bougiesCampent,
      { ...obBloqueBase, temps: bougiesCampent[2].time, tempsTouche: bougiesCampent[4].time },
      { ...vagueBloquee, tempsOrigine: bougiesCampent[2].time, tempsCassure: bougiesCampent[3].time },
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
        rejeterEnlisementAvantEntree: true,
        maxCloturesDansOBAvantEntree: 2,
        maxCloturesDansOBPendantGuerre: 6,
      },
      new Map()
    );
    expect(resSortieEnlisement.qualifie).toBe(true);
    expect(resSortieEnlisement.ob?.raisonSortie).toBe('SORTIE_ENLISEMENT_OB');
    expect(resSortieEnlisement.ob?.statut).toBe('CASSE');
    expect(resSortieEnlisement.ob?.resultatR).toBe(-0.4);

    // 3) Si le Breakeven 65 % (99 + 0.65*(112-99) = 107.45) est atteint avant la 6e clôture, plus de sortie enlisement
    const bougiesApresBE = construireBougiesDepuisCourbe([
      { o: 100, c: 101, h: 102, l: 99 },
      { o: 101, c: 102, h: 103, l: 100 },
      { o: 102, c: 96.5, h: 98, l: 96 }, // 2: OB [96..98]
      { o: 96.5, c: 104, h: 105, l: 96.2 }, // 3: cassure
      { o: 104, c: 97.2, h: 104.5, l: 96.8 }, // 4: clôture OB (1)
      { o: 97.2, c: 97.4, h: 98.2, l: 96.7 }, // 5: clôture OB (2)
      { o: 97.4, c: 99.0, h: 99.5, l: 97.0 }, // 6: entrée = 99
      { o: 99.0, c: 108.0, h: 108.5, l: 98.8 }, // 7: touche BE 65% (108.5 >= 107.45)
      { o: 108.0, c: 99.5, h: 108.2, l: 99.2 }, // 8: repli au-dessus du BE 99
      { o: 99.5, c: 112.5, h: 113.0, l: 99.4 }, // 9: TP atteint -> +4.33R
    ]);
    const resApresBE = evaluerPlanDeGuerreOB(
      bougiesApresBE,
      { ...obBloqueBase, temps: bougiesApresBE[2].time, tempsTouche: bougiesApresBE[4].time },
      { ...vagueBloquee, tempsOrigine: bougiesApresBE[2].time, tempsCassure: bougiesApresBE[3].time },
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 2, bougiesReductionSL: 18 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: true,
        sortirSurChochInverse: false,
        rejeterEnlisementAvantEntree: true,
        maxCloturesDansOBAvantEntree: 2,
        maxCloturesDansOBPendantGuerre: 6,
      },
      new Map()
    );
    expect(resApresBE.ob?.statut).toBe('PROTEGE');
    expect(resApresBE.ob?.raisonSortie).toBe('TP_ATTEINT');
  });

  it('applique le coussin de 10 % sur le Stop Loss (110 %) pour survivre aux légers balayages de mèches', () => {
    // OB haussier [96.0 .. 98.5] (hauteur = 2.5) -> coussin 10 % = 0.25 -> SL = 95.75
    // La bougie 14 fait une petite mèche à 95.85 (sous 96.0 mais au-dessus de 95.75) avant de partir au TP 114.0
    const scenarioCoussin = construireBougiesDepuisCourbe([
      { o: 105, c: 106 },
      { o: 106, c: 107 },
      { o: 107, c: 108 },
      { o: 108, c: 109.2 },
      { o: 109.2, c: 109.5, h: 110.0, l: 108.8 }, // 4: Swing High 110.0
      { o: 109.5, c: 107 },
      { o: 107, c: 104 },
      { o: 104, c: 99 },
      { o: 99, c: 96.5, h: 98.5, l: 96.0 }, // 8: OB haussier [96.0 .. 98.5]
      { o: 96.8, c: 101.0, h: 101.5, l: 96.6 }, // 9: Impulsion > 98.5
      { o: 101.0, c: 106.0 },
      { o: 106.0, c: 111.5, h: 112.0, l: 105.8 }, // 11: CHoCH (> 110)
      { o: 111.5, c: 113.5, h: 114.0, l: 111.0 }, // 12: Objectif 114.0
      { o: 113.5, c: 105.0 },
      { o: 105.0, c: 97.5, h: 105.2, l: 95.85 }, // 14: Mèche 95.85 (6 % sous ob.bas, dans le coussin de 10 %)
      { o: 97.5, c: 108.0 },
      { o: 108.0, c: 115.0, h: 115.5, l: 107.8 }, // 16: TP atteint -> PROTEGE si coussin 10 % !
      { o: 115.0, c: 115.4 },
      { o: 115.4, c: 115.8 },
      { o: 115.8, c: 116.2 },
    ]);

    // Sans coussin (0 %) : mèche à 95.85 <= 96.0 -> CASSE
    const resSansCoussin = calculerOrderBlocksProtegesVagues(scenarioCoussin, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: false,
      margeStopLossPct: 0,
    });
    expect(resSansCoussin.orderBlocks[0]?.statut).toBe('CASSE');
    expect(resSansCoussin.orderBlocks[0]?.prixSLInitial).toBe(96.0);

    // Avec coussin 10 % (défaut) : SL descend à 95.75 -> survit à la mèche 95.85 -> PROTEGE ✅
    const resAvecCoussin = calculerOrderBlocksProtegesVagues(scenarioCoussin, {
      swingLength: 3,
      modeSelectionOB: 'EXTREME_SEUL',
      exigerSweepLiquiditeAvant: false,
    });
    expect(resAvecCoussin.orderBlocks[0]?.statut).toBe('PROTEGE');
    expect(resAvecCoussin.orderBlocks[0]?.prixSLInitial).toBeCloseTo(95.75, 4);
  });
});
