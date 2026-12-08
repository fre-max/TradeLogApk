import { describe, expect, it } from 'vitest';
import { agregerBougies, type Bougie } from '@/lib/chartDataHelper';
import {
  calculerLiquidationReintegrationLTF,
  resoudreTimeframeLTF,
} from '@/lib/indicators/favoris/liquidationReintegrationLTF';
import {
  evaluerIndicateurScript,
  INDICATEURS_PAR_DEFAUT,
} from '@/lib/indicators/indicatorEngine';

/**
 * Construit une série propre de bougies stables autour d'un prix de base
 */
function creerSerieBase(nb = 45, pasSec = 900, t0 = 1700000000): Bougie[] {
  const arr: Bougie[] = [];
  for (let i = 0; i < nb; i++) {
    const centre = 100 + Math.sin(i / 5) * 0.5;
    arr.push({
      time: t0 + i * pasSec,
      open: centre,
      high: centre + 0.6,
      low: centre - 0.6,
      close: centre + 0.1,
    });
  }
  return arr;
}

describe('Liquidation & Réintégration LTF (Calibré Mes Trades)', () => {
  it('résout automatiquement H4 -> M15 et D1 -> H1', () => {
    expect(resoudreTimeframeLTF('AUTO', '4h')).toBe('M15');
    expect(resoudreTimeframeLTF('AUTO', 'H4')).toBe('M15');
    expect(resoudreTimeframeLTF('AUTO', '1d')).toBe('H1');
    expect(resoudreTimeframeLTF('M5', '4h')).toBe('M5');
    expect(resoudreTimeframeLTF('ACTUEL', '4h')).toBe('ACTUEL');
  });

  it('détecte une liquidation par mèche pure sans pattern Doji et la filtre si CLOTURE_OBLIGATOIRE', () => {
    const bougies = creerSerieBase(50);

    // Formation d'un creux pivot net (Support) à l'index 10 (prix = 96.0)
    bougies[10] = { ...bougies[10], open: 98.5, high: 99.0, low: 96.0, close: 98.8 };
    // Retest propre du support à l'index 18 (sans le casser)
    bougies[18] = { ...bougies[18], open: 97.2, high: 98.2, low: 96.05, close: 97.9 };
    // Purge par mèche pure à l'index 28 : perce sous 96.0 jusqu'à 95.1 puis réintègre au-dessus (sans former de Doji)
    bougies[28] = { ...bougies[28], open: 97.0, high: 98.0, low: 95.1, close: 96.4 };

    const resMixte = calculerLiquidationReintegrationLTF(bougies, {
      timeframeLTF: 'ACTUEL',
      modeLiquidation: 'MECHE_OU_CLOTURE',
      sensibilitePivotLTF: 3,
      minRetestsSR: 1,
      profondeurMinSweepATR: 0.15,
    });

    const signalAchat = resMixte.signaux.find(
      (s) => s.direction === 'ACHAT' && s.indexSignalGraph === 28
    );
    expect(signalAchat).toBeDefined();
    expect(signalAchat?.modeDetecte).toBe('MECHE_PURE');
    expect(signalAchat?.nbBougiesHorsSR).toBe(1);
    expect(signalAchat?.extremeSweep).toBe(95.1);

    // Si l'utilisateur force CLOTURE_OBLIGATOIRE, une mèche pure doit être rejetée
    const resClotureSeule = calculerLiquidationReintegrationLTF(bougies, {
      timeframeLTF: 'ACTUEL',
      modeLiquidation: 'CLOTURE_OBLIGATOIRE',
      sensibilitePivotLTF: 3,
      minRetestsSR: 1,
      profondeurMinSweepATR: 0.15,
    });
    expect(
      resClotureSeule.signaux.some((s) => s.direction === 'ACHAT' && s.indexSignalGraph === 28)
    ).toBe(false);
  });

  it('détecte une liquidation multi-bougies clôturées hors S/R et respecte maxBougiesHorsSR', () => {
    const bougies = creerSerieBase(55);

    // Sommet pivot (Résistance) à l'index 12 à 104.0
    bougies[12] = { ...bougies[12], open: 101.5, high: 104.0, low: 101.0, close: 101.8 };
    // Retest sans cassure à l'index 20
    bougies[20] = { ...bougies[20], open: 103.0, high: 103.95, low: 102.5, close: 103.1 };
    // Clôtures au-dessus de 104.0 aux index 30, 31 puis réintégration en clôture sous 104.0 à l'index 32 (3 bougies hors S/R)
    bougies[30] = { ...bougies[30], open: 103.5, high: 104.7, low: 103.4, close: 104.5 };
    bougies[31] = { ...bougies[31], open: 104.5, high: 104.9, low: 104.2, close: 104.4 };
    bougies[32] = { ...bougies[32], open: 104.4, high: 104.5, low: 103.3, close: 103.6 };

    const resValide = calculerLiquidationReintegrationLTF(bougies, {
      timeframeLTF: 'ACTUEL',
      sensibilitePivotLTF: 3,
      minRetestsSR: 1,
      maxBougiesHorsSR: 6,
      profondeurMinSweepATR: 0.15,
    });
    const signalVente = resValide.signaux.find(
      (s) => s.direction === 'VENTE' && s.indexSignalGraph === 32
    );
    expect(signalVente).toBeDefined();
    expect(signalVente?.modeDetecte).toBe('CLOTURE_HORS_SR');
    expect(signalVente?.nbBougiesHorsSR).toBe(3);

    // Si maxBougiesHorsSR = 2, une séquence de 3 bougies hors S/R est rejetée comme vraie cassure
    const resStrict = calculerLiquidationReintegrationLTF(bougies, {
      timeframeLTF: 'ACTUEL',
      sensibilitePivotLTF: 3,
      minRetestsSR: 1,
      maxBougiesHorsSR: 2,
      profondeurMinSweepATR: 0.15,
    });
    expect(
      resStrict.signaux.some((s) => s.direction === 'VENTE' && s.indexSignalGraph === 32)
    ).toBe(false);
  });

  it('reconstruit M15 depuis donneesM1, projette sur graphique H4 et s’exécute dans le sandbox', () => {
    // Création de 120 heures (30 bougies H4 = 7200 bougies M1) à partir d'un timestamp aligné H4
    const t0 = 1704067200; // multiple exact de 14400 (H4)
    const nbM1 = 30 * 240;
    const donneesM1: Bougie[] = [];

    for (let m = 0; m < nbM1; m++) {
      const bloc15m = Math.floor(m / 15);
      let open = 100 + Math.sin(bloc15m / 6) * 0.4;
      let high = open + 0.15;
      let low = open - 0.15;
      let close = open + 0.05;

      // Crée un creux M15 à bloc15m = 300 (low 97.0), retesté à 312 (low 97.05),
      // puis purgé et réintégré au bloc15m = 326 (dans la bougie H4 d'index 20)
      if (bloc15m === 300) {
        low = 97.0;
        open = 98.5;
        close = 98.6;
      } else if (bloc15m === 312) {
        low = 97.05;
        open = 98.0;
        close = 98.2;
      } else if (bloc15m === 326) {
        open = 97.8;
        low = 96.4;
        close = 97.5;
      }

      donneesM1.push({
        time: t0 + m * 60,
        open,
        high,
        low,
        close,
      });
    }

    const bougiesH4 = agregerBougies(donneesM1, '4h');
    expect(bougiesH4.length).toBe(30);

    const resMTF = calculerLiquidationReintegrationLTF(bougiesH4, {
      timeframeLTF: 'AUTO',
      chartTimeframe: '4h',
      donneesM1,
      sensibilitePivotLTF: 3,
      minRetestsSR: 1,
      profondeurMinSweepATR: 0.15,
    });

    expect(resMTF.timeframeUtilise).toBe('M15');
    const sigProjete = resMTF.signaux.find((s) => s.direction === 'ACHAT');
    expect(sigProjete).toBeDefined();
    expect(sigProjete?.tempsSignalGraph).toBe(bougiesH4[sigProjete!.indexSignalGraph].time);

    // Vérification sandbox officiel dans indicatorEngine.ts
    const script = INDICATEURS_PAR_DEFAUT.find(
      (i) => i.id === 'script-liquidation-reintegration-ltf'
    );
    expect(script).toBeDefined();
    expect(script?.visibleSurGraphique).toBe(false);

    const exec = evaluerIndicateurScript(script!.code, {
      bougies: bougiesH4,
      timeframe: '4h',
      donneesM1,
      parametres: { ...script!.parametres, sensibilitePivotLTF: 3 },
    });
    expect(exec).not.toBeNull();
    expect(exec?.typeSpecial).toBe('liquidation-reintegration-ltf');
    expect(exec?.donnees?.timeframeUtilise).toBe('M15');
  });
});
