import { describe, it, expect } from 'vitest';
import {
  obtenirTaillePip,
  obtenirSpreadDefautPips,
  calculerImpactFraisCourtier,
  calculerResultatRNetApresFrais,
  calculerMediane,
  evaluerAlerteFraisStrategie,
} from '../brokerFees';
import { evaluerPlanDeGuerreOB, type CassureVagueStructure, type OrderBlockVague } from '../indicators/favoris/orderBlocksProtegesVagues';
import type { Bougie } from '../chartDataHelper';

describe('brokerFees — Calcul réaliste des frais courtier (spread + commission)', () => {
  it('détermine correctement la taille du pip selon la paire ou le prix de référence', () => {
    expect(obtenirTaillePip('EURUSD')).toBe(0.0001);
    expect(obtenirTaillePip('GBP/USD')).toBe(0.0001);
    expect(obtenirTaillePip('USDJPY')).toBe(0.01);
    expect(obtenirTaillePip('XAUUSD')).toBe(0.1);
    expect(obtenirTaillePip('US30')).toBe(1.0);
    // Fallback basé uniquement sur le niveau de prix
    expect(obtenirTaillePip(undefined, 1.095)).toBe(0.0001);
    expect(obtenirTaillePip(undefined, 152.3)).toBe(0.01);
    expect(obtenirTaillePip(undefined, 2650)).toBe(0.1);
  });

  it('retourne un spread réaliste par défaut selon la paire', () => {
    expect(obtenirSpreadDefautPips('EURUSD')).toBe(1.0);
    expect(obtenirSpreadDefautPips('XAUUSD')).toBe(2.5);
    expect(obtenirSpreadDefautPips('GBPJPY')).toBe(1.5);
  });

  it('reproduit le danger réel en M15 (Stop Loss 7 pips, 1 pip de spread -> ~0.14R mangés)', () => {
    const impactM15 = calculerImpactFraisCourtier({
      prixEntree: 1.1000,
      stopLoss: 1.0993, // 7 pips
      takeProfit: 1.1014, // 14 pips (R:R brut = 2.00)
      direction: 'long',
      paire: 'EURUSD',
      spreadPips: 1.0,
    });

    expect(impactM15.tailleStopLossPips).toBe(7);
    expect(impactM15.coutFraisEnR).toBeCloseTo(0.143, 2);
    expect(impactM15.rrBrut).toBe(2);
    expect(impactM15.rrNet).toBeCloseTo(1.86, 2);
    expect(impactM15.niveauAlerte).toBe('DANGER');
  });

  it('reproduit la robustesse en H4 (Stop Loss 47 pips, 1 pip de spread -> ~0.02R mangés)', () => {
    const impactH4 = calculerImpactFraisCourtier({
      prixEntree: 1.1000,
      stopLoss: 1.0953, // 47 pips
      takeProfit: 1.1141, // 141 pips (R:R brut = 3.00)
      direction: 'long',
      paire: 'EURUSD',
      spreadPips: 1.0,
    });

    expect(impactH4.tailleStopLossPips).toBe(47);
    expect(impactH4.coutFraisEnR).toBeCloseTo(0.021, 2);
    expect(impactH4.rrBrut).toBe(3);
    expect(impactH4.rrNet).toBeCloseTo(2.98, 2);
    expect(impactH4.niveauAlerte).toBe('OK');
  });

  it('cumule spread et commission correctement et déduit les frais du résultat en R', () => {
    const impact = calculerImpactFraisCourtier({
      prixEntree: 150.00,
      stopLoss: 150.20, // 20 pips sur USDJPY
      takeProfit: 149.40, // 60 pips (R:R brut = 3.0)
      direction: 'short',
      paire: 'USDJPY',
      spreadPips: 1.0,
      commissionPips: 0.6, // 1.6 pips au total -> 0.08R
    });

    expect(impact.tailleStopLossPips).toBe(20);
    expect(impact.fraisTotalPips).toBe(1.6);
    expect(impact.coutFraisEnR).toBe(0.08);
    expect(impact.niveauAlerte).toBe('ATTENTION');

    expect(calculerResultatRNetApresFrais(3.0, 0.08)).toBe(2.92);
    expect(calculerResultatRNetApresFrais(-1.0, 0.08)).toBe(-1.08);
    expect(calculerResultatRNetApresFrais(0, 0.08)).toBe(-0.08);
  });

  it('calcule la médiane et évalue le diagnostic stratégie M15 vs H4', () => {
    expect(calculerMediane([47, 5, 7])).toBe(7);
    expect(calculerMediane([10, 20, 30, 40])).toBe(25);

    const diagM15 = evaluerAlerteFraisStrategie({
      esperanceBruteR: 0.13,
      coutMoyenFraisEnR: 0.14,
      stopLossMedianPips: 7,
      fraisTotalPips: 1.0,
      totalTrades: 3147,
    });
    expect(diagM15.niveau).toBe('DANGER');
    expect(diagM15.esperanceNetteR).toBe(-0.01);

    const diagH4 = evaluerAlerteFraisStrategie({
      esperanceBruteR: 1.26,
      coutMoyenFraisEnR: 0.02,
      stopLossMedianPips: 47,
      fraisTotalPips: 1.0,
      totalTrades: 136,
    });
    expect(diagH4.niveau).toBe('OK');
    expect(diagH4.esperanceNetteR).toBe(1.24);
  });

  it('déduit le coût réel des frais dans evaluerPlanDeGuerreOB et filtre un R:R net < 2', () => {
    // Scénario EURUSD : OB de 10 pips (1.1000 à 1.1010), TP à 1.10305 (R:R brut = 2.05)
    // Avec 1 pip de spread (0.10R), le R:R net tombe à 1.95 < 2.0 -> le trade est rejeté !
    const bougies: Bougie[] = Array.from({ length: 10 }, (_, idx) => ({
      time: 1700000000 + idx * 900,
      open: 1.1015,
      high: 1.102,
      low: 1.1012,
      close: 1.1015,
    }));
    // Bougie 5 touche l'OB à 1.1010 sans casser 1.1000, bougie 7 atteint le TP à 1.1031
    bougies[5] = { time: 1700000000 + 5 * 900, open: 1.1015, high: 1.1016, low: 1.1009, close: 1.1013 };
    bougies[7] = { time: 1700000000 + 7 * 900, open: 1.1015, high: 1.1032, low: 1.1014, close: 1.1031 };

    const vague: CassureVagueStructure = {
      id: 'v-1',
      type: 'BOS',
      direction: 1,
      numeroVague: 2,
      indexOrigine: 0,
      prixOrigine: 1.1000,
      tempsOrigine: bougies[0].time,
      indexNiveauCasse: 1,
      prixCassure: 1.10305,
      indexCassure: 2,
      tempsCassure: bougies[2].time,
    };

    const obBase: OrderBlockVague = {
      id: 'ob-test-frais',
      vagueId: 'v-1',
      typeCassure: 'BOS',
      numeroVague: 2,
      direction: 1,
      index: 1,
      temps: bougies[1].time,
      haut: 1.1010,
      bas: 1.1000,
      estOBExtreme: true,
      aUnFVG: false,
      nbOBDansVague: 1,
      estRetesteAvantBOS: false,
      profondeurFiboPct: 80,
      zoneFibonacci: 'EXTREME_79_100',
      statut: 'PROTEGE',
      estTouche: true,
      indexTouche: 5,
      tempsTouche: bougies[5].time,
      prixObjectifBOS: 1.10305,
      aSweepLiquiditeAvant: true,
      aInducementDevant: false,
      aligneTendanceFond: true,
    };

    // 1. Sans frais : R:R brut = 2.05 >= 2.0 -> qualifié avec +2.05R
    const sansFrais = evaluerPlanDeGuerreOB(
      bougies,
      obBase,
      vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 0, bougiesReductionSL: 0 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: false,
        sortirSurChochInverse: false,
        margeStopLossPct: 0,
        spreadFraisPips: 0,
        paireSymbole: 'EURUSD',
      },
      new Map()
    );
    expect(sansFrais.qualifie).toBe(true);
    expect(sansFrais.ob?.resultatR).toBe(2.05);

    // 2. Avec 1 pip de spread : R:R net = 1.95 < 2.0 -> rejeté automatiquement
    const avecFraisRejete = evaluerPlanDeGuerreOB(
      bougies,
      obBase,
      vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 0, bougiesReductionSL: 0 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: false,
        sortirSurChochInverse: false,
        margeStopLossPct: 0,
        spreadFraisPips: 1.0,
        paireSymbole: 'EURUSD',
      },
      new Map()
    );
    expect(avecFraisRejete.qualifie).toBe(false);

    // 3. Avec TP plus loin (R:R brut = 3.0) et 1 pip de spread (0.10R) -> qualifié avec +2.90R net
    const obGrandTP = { ...obBase, prixObjectifBOS: 1.1040 };
    bougies[7] = { time: 1700000000 + 7 * 900, open: 1.1015, high: 1.1042, low: 1.1014, close: 1.1041 };
    const avecFraisQualifie = evaluerPlanDeGuerreOB(
      bougies,
      obGrandTP,
      vague,
      {
        delais: { delaiMaturationBougies: 0, bougiesSurvie: 0, bougiesReductionSL: 0 },
        modeInvalidation: 'MECHE_SL_REEL',
        rrMinimumEntree: 2.0,
        activerBreakeven65Pct: false,
        sortirSurChochInverse: false,
        margeStopLossPct: 0,
        spreadFraisPips: 1.0,
        paireSymbole: 'EURUSD',
      },
      new Map()
    );
    expect(avecFraisQualifie.qualifie).toBe(true);
    expect(avecFraisQualifie.ob?.coutFraisEnR).toBe(0.1);
    expect(avecFraisQualifie.ob?.resultatR).toBe(2.9);
  });
});
