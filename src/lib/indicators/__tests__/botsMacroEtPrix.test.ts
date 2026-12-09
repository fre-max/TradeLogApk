import { describe, it, expect } from 'vitest';
import { lireUS2Y, lireEUR2Y, lireVIX } from '@/data/macroDailyData';
import {
  calculerBot1MacroFractal,
  executerSimulationBot1MacroFractal,
} from '../favoris/bot1MacroFractal';
import {
  calculerBot2PortefeuillePrix,
  executerSimulationBot2PortefeuillePrix,
} from '../favoris/bot2PortefeuillePrix';
import { INDICATEURS_PAR_DEFAUT, evaluerIndicateurScript } from '../indicatorEngine';
import type { Bougie } from '@/lib/chartDataHelper';

// Génère 260 jours de bougies H4 synthétiques (environ 1 560 bougies) autour d'une vraie fenêtre historique (2023)
function genererBougiesH4Historiques(dateDebutIso: string, nbJours: number, prixDepart = 1.08): Bougie[] {
  const bougies: Bougie[] = [];
  const tDebut = Math.floor(Date.parse(dateDebutIso) / 1000);
  let prix = prixDepart;

  for (let jour = 0; jour < nbJours; jour++) {
    for (let slot = 0; slot < 6; slot++) {
      const idx = jour * 6 + slot;
      const t = tDebut + jour * 86400 + slot * 14400;
      // Oscillation réaliste avec impulsions franches et mèches proportionnées (pour valider les Mini-BOS H4)
      const vague = Math.sin(idx / 6) * 0.0065 + Math.cos(idx / 2.2) * 0.0025;
      const open = prix;
      const close = Number((prixDepart + jour * 0.00025 + vague).toFixed(5));
      const high = Number((Math.max(open, close) + 0.0004).toFixed(5));
      const low = Number((Math.min(open, close) - 0.0004).toFixed(5));
      bougies.push({ time: t, open, high, low, close });
      prix = close;
    }
  }
  return bougies;
}

describe('Bot 1 (Macro-Fractal) & Bot 2 (Portefeuille Prix)', () => {
  it('lit correctement les séries macro officielles embarquées (US2Y, EUR2Y, VIX)', () => {
    // 16 mars 2020 : pic historique du VIX Covid (> 70)
    const vixCovid = lireVIX('2020-03-16', 0);
    expect(vixCovid).not.toBeNull();
    expect(vixCovid!.valeur).toBeGreaterThan(70);

    // 13 mars 2023 : krach SVB -> choc violent sur US 2 ans
    const us2ySvb = lireUS2Y('2023-03-13', 0);
    const us2yVeille = lireUS2Y('2023-03-13', 1);
    expect(us2ySvb).not.toBeNull();
    expect(us2yVeille).not.toBeNull();
    expect(Math.abs(us2ySvb!.valeur - us2yVeille!.valeur)).toBeGreaterThan(0.2);

    const eur2y = lireEUR2Y('2023-03-13', 0);
    expect(eur2y).not.toBeNull();
    expect(eur2y!.valeur).toBeGreaterThan(1.5);
  });

  it('exécute Bot 1 Macro-Fractal sur des bougies H4 2023 et génère primitives visuelles + rapport', () => {
    const bougies = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 180, 1.07);

    const resVisuel = calculerBot1MacroFractal(bougies, {
      paireSymbole: 'EURUSD',
      modeEtage2: 'MINI_BOS_H4',
      spreadFraisPips: 1.0,
    });

    expect(resVisuel.trades.length).toBeGreaterThan(0);
    expect(resVisuel.primitives.boites?.length ?? 0).toBeGreaterThan(0);
    expect(resVisuel.primitives.labels?.length ?? 0).toBeGreaterThan(0);
    // Vérifie que les frais courtier sont bien calculés sur chaque trade
    expect(resVisuel.trades[0].coutFraisEnR).toBeGreaterThan(0);

    const rapport = executerSimulationBot1MacroFractal(bougies, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      spreadPips: 1.0,
    });
    expect(rapport.botId).toBe('bot-1-macro-fractal');
    expect(rapport.totalTrades).toBeGreaterThan(0);
    expect(rapport.fraisTotalPips).toBe(1);
    expect(rapport.courbeEquity.length).toBeGreaterThan(1);
  });

  it('exécute Bot 2 Portefeuille Prix (Connors D1 + SMC Simple H4) et produit un rapport complet', () => {
    const bougies = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 260, 1.21);

    const resVisuel = calculerBot2PortefeuillePrix(bougies, {
      paireSymbole: 'GBPUSD',
      activerConnorsD1: true,
      activerSMCSimpleH4: true,
      spreadFraisPips: 1.0,
    });

    expect(resVisuel.primitives.labels?.length ?? 0).toBeGreaterThan(0);

    const rapport = executerSimulationBot2PortefeuillePrix(bougies, {
      paire: 'GBPUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      spreadPips: 1.0,
    });
    expect(rapport.botId).toBe('bot-2-portefeuille-prix');
    expect(rapport.fraisTotalPips).toBe(1);
    expect(rapport.capitalInitial).toBe(10000);
  });

  it('enregistre et évalue Bot 1 et Bot 2 dans le sandbox indicatorEngine', () => {
    const scriptBot1 = INDICATEURS_PAR_DEFAUT.find((s) => s.id === 'script-bot1-macro-fractal');
    const scriptBot2 = INDICATEURS_PAR_DEFAUT.find((s) => s.id === 'script-bot2-portefeuille-prix');
    expect(scriptBot1).toBeDefined();
    expect(scriptBot2).toBeDefined();

    const bougies = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 120, 1.08);

    const eval1 = evaluerIndicateurScript(scriptBot1!.code, {
      bougies,
      timeframe: '4h',
      paire: 'EURUSD',
      parametres: scriptBot1!.parametres,
    });
    expect(eval1).not.toBeNull();
    expect(eval1?.primitives?.labels?.length).toBeGreaterThan(0);

    const eval2 = evaluerIndicateurScript(scriptBot2!.code, {
      bougies,
      timeframe: '4h',
      paire: 'GBPUSD',
      parametres: scriptBot2!.parametres,
    });
    expect(eval2).not.toBeNull();
    expect(eval2?.primitives?.labels?.length).toBeGreaterThan(0);
  });

  it('applique bien les 3 réglages optimisés du Groupe 2 VIX Panique (3 JPY pures, fenêtre 24h, max 10j)', () => {
    // Fenêtre début 2020 incluant les chocs VIX Covid (février-mars 2020)
    const bougiesJpy = genererBougiesH4Historiques('2020-01-15T00:00:00Z', 90, 142.0).map((b) => ({
      ...b,
      // Amplification réaliste à l'échelle JPY (1 pip = 0.01) pour que l'ATR et le SL dépassent 6 pips
      open: Number((142 + (b.open - 142) * 100).toFixed(3)),
      high: Number((142 + (b.high - 142) * 100).toFixed(3)),
      low: Number((142 + (b.low - 142) * 100).toFixed(3)),
      close: Number((142 + (b.close - 142) * 100).toFixed(3)),
    }));

    // 1️⃣ EURJPY a été retiré du Groupe 2 -> 0 trade VIX_PANIC
    const resEurJpy = calculerBot1MacroFractal(bougiesJpy, {
      paireSymbole: 'EURJPY',
      activerUS2YFade: false,
      activerEcartEurUs2Y: false,
      activerVIXPanique: true,
    });
    expect(resEurJpy.trades.length).toBe(0);

    // 2️⃣ GBPJPY fait partie des 3 paires JPY pures -> trades short VIX_PANIC avec durée max <= 10 jours (61 bougies H4)
    const resGbpJpy = calculerBot1MacroFractal(bougiesJpy, {
      paireSymbole: 'GBPJPY',
      activerUS2YFade: false,
      activerEcartEurUs2Y: false,
      activerVIXPanique: true,
      modeEntreeGroupe2: 'FRACTIONNE_50_OB',
      spreadFraisPips: 2.0,
    });
    expect(resGbpJpy.trades.length).toBeGreaterThan(0);
    for (const t of resGbpJpy.trades) {
      expect(t.moteur).toBe('VIX_PANIC');
      expect(t.groupe).toBe('GROUPE_2');
      expect(t.direction).toBe('short');
      expect(t.modeEntreeUtilise).toBe('50% Marché + 50% Bord OB');
      // 10 jours calendaires = 60 bougies H4 (+1 bougie de tolérance d'horodatage)
      expect(t.indexSortie - t.indexEntree).toBeLessThanOrEqual(61);
    }

    // 3️⃣ Vérifie aussi le mode alternatif Groupe 2 "Setup dans Setup : BOS H1 après H4" avec série H1
    const bougiesH1Jpy = genererBougiesH4Historiques('2020-01-15T00:00:00Z', 90, 142.0).flatMap((b) => {
      // Découpe chaque bougie H4 en 4 bougies H1 synthétiques réalistes
      const t0 = Number(b.time);
      const o = 142 + (b.open - 142) * 100;
      const c = 142 + (b.close - 142) * 100;
      const step = (c - o) / 4;
      return [0, 1, 2, 3].map((h) => {
        const oh = Number((o + step * h).toFixed(3));
        const ch = Number((o + step * (h + 1)).toFixed(3));
        return {
          time: t0 + h * 3600,
          open: oh,
          high: Number((Math.max(oh, ch) + 0.04).toFixed(3)),
          low: Number((Math.min(oh, ch) - 0.04).toFixed(3)),
          close: ch,
        };
      });
    });

    const resBosH1 = calculerBot1MacroFractal(bougiesJpy, {
      paireSymbole: 'GBPJPY',
      bougiesH1Optionnelles: bougiesH1Jpy,
      activerUS2YFade: false,
      activerEcartEurUs2Y: false,
      activerVIXPanique: true,
      modeEntreeGroupe2: 'BOS_H1_APRES_H4',
      spreadFraisPips: 2.0,
    });
    expect(resBosH1.trades.length).toBeGreaterThan(0);
    expect(resBosH1.trades[0].modeEntreeUtilise).toBe('BOS H1 après H4');
  });

  it('supporte les 2 nouveaux modes optimisés du Groupe 1 (Micro-Retest 25% + TP 2.5R et Direct H1 6b)', () => {
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 180, 1.07);
    const bougiesH1 = bougiesH4.flatMap((b) => {
      const t0 = Number(b.time);
      const mid = (b.open + b.close) / 2;
      return [
        { time: t0, open: b.open, high: Math.max(b.open, mid) + 0.0005, low: Math.min(b.open, mid) - 0.0005, close: mid },
        { time: t0 + 3600, open: mid, high: Math.max(mid, b.open) + 0.0004, low: Math.min(mid, b.open) - 0.0004, close: (mid + b.open) / 2 },
        { time: t0 + 7200, open: (mid + b.open) / 2, high: Math.max(mid, b.close) + 0.0005, low: Math.min(mid, b.open) - 0.0004, close: mid },
        { time: t0 + 10800, open: mid, high: Math.max(mid, b.close) + 0.0005, low: Math.min(mid, b.close) - 0.0004, close: b.close },
      ];
    });

    const resRetest = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      spreadFraisPips: 1.0,
    });
    expect(resRetest.trades.length).toBeGreaterThan(0);
    expect(resRetest.trades[0].modeEntreeUtilise).toBe('Micro-Retest 25% + TP 2.5R');
    // TP fixe à 2.5R -> rrBrut doit être très proche de 2.5
    expect(resRetest.trades[0].rrBrut).toBeCloseTo(2.5, 1);

    const resDirectH1 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'DIRECT_H1_6B',
      spreadFraisPips: 1.0,
    });
    expect(resDirectH1.trades.length).toBeGreaterThan(0);
    expect(resDirectH1.trades[0].modeEntreeUtilise).toBe('Direct H1 (BOS 6b)');
  });
});
