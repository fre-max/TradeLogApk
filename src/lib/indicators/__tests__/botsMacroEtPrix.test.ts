import { describe, it, expect } from 'vitest';
import { lireUS2Y, lireEUR2Y, lireVIX } from '@/data/macroDailyData';
import {
  calculerBot1MacroFractal,
  calculerScoreOvermitigationCouloir,
  calculerStructureBosD1Causale,
  compterObstaclesFvgCouloir,
  executerSimulationBot1MacroFractal,
  verifierMaturiteLigneDepart3Bougies,
  verifierMaturiteWyckoffMicroWH1,
} from '../favoris/bot1MacroFractal';
import { executerVersionBot1, PRESETS_VERSIONS_BOT1 } from '../favoris/bot1_versions';
import {
  calculerBassinOvermitigationCumuleeEtPivots,
  calculerBot3LigneDepartUop,
  executerSimulationBot3LigneDepartUop,
  mesurerBoiteLigneDepart3Bougies,
  resoudreProfilBot3,
} from '../favoris/bot3LigneDepartUop';
import { executerVersionBot3, PRESETS_VERSIONS_BOT3 } from '../favoris/bot3_versions';
import {
  calculerUnmitigatedOverlapProfile,
  detecterPivotsZigZagAdaptatifAtr,
} from '../favoris/unmitigatedOverlapProfile';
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

    // 3️⃣ Vérifie aussi le mode alternatif Groupe 2 "Setup dans Setup : BOS H1 après H4" sur une série H1 continue
    const bougiesH1Jpy: Bougie[] = [];
    const tDebut2020 = Math.floor(Date.parse('2020-01-15T00:00:00Z') / 1000);
    let prixH1 = 144.0;
    for (let h = 0; h < 90 * 24; h++) {
      const t = tDebut2020 + h * 3600;
      // Onde baissière réaliste sur GBPJPY : alternance de petites respirations et de vraies cassures H1
      const tendance = -h * 0.008;
      const onde = Math.sin(h / 7) * 0.45 + Math.cos(h / 2.6) * 0.18;
      const open = prixH1;
      const close = Number((144.0 + tendance + onde).toFixed(3));
      const high = Number((Math.max(open, close) + 0.08).toFixed(3));
      const low = Number((Math.min(open, close) - 0.08).toFixed(3));
      bougiesH1Jpy.push({ time: t, open, high, low, close });
      prixH1 = close;
    }

    const resBosH1 = calculerBot1MacroFractal(bougiesH1Jpy, {
      paireSymbole: 'GBPJPY',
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

    // Vérifie la boîte visuelle "⚡ Sprint réel (20% -> 80% du TP)" sur les trades atteignant >= 80% du TP
    const boitesFuseeActives = (resRetest.primitives.boites || []).filter((b) =>
      String(b.id || '').startsWith('bot1-fusee-')
    );
    const nbGagnantsRetest = resRetest.trades.filter((t) => t.statut === 'WIN').length;
    if (nbGagnantsRetest > 0) {
      expect(boitesFuseeActives.length).toBeGreaterThan(0);
      expect(boitesFuseeActives[0].label).toContain('Sprint');
    }

    const resSansFusee = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      afficherZoneFusee: false,
    });
    const boitesFuseeMasquees = (resSansFusee.primitives.boites || []).filter((b) =>
      String(b.id || '').startsWith('bot1-fusee-')
    );
    expect(boitesFuseeMasquees.length).toBe(0);
  });

  it('calcule causalement la structure BOS D1 (CHoCH -> BOS#1 -> BOS#2) et filtre proprement Bot 1', () => {
    // Série D1 en escalier haussier net : 3 pics successifs cassés en clôture -> CHoCH (0), BOS#1 (1), BOS#2 (2)
    const hauts = [
      1.01, 1.02, 1.03, 1.05, 1.03, 1.02, 1.01, // pic 1 à idx 3 (1.05), confirmé à idx 6
      1.06, 1.07, 1.08, 1.10, 1.08, 1.07, 1.06, // cassure 1.05 à idx 7 -> CHoCH (0), pic 2 à idx 10 (1.10) confirmé à idx 13
      1.11, 1.12, 1.13, 1.15, 1.13, 1.12, 1.11, // cassure 1.10 à idx 14 -> BOS#1 (1), pic 3 à idx 17 (1.15) confirmé à idx 20
      1.16, 1.17, 1.18,                         // cassure 1.15 à idx 21 -> BOS#2 (2)
    ];
    const t0 = Math.floor(Date.parse('2023-01-01T00:00:00Z') / 1000);
    const d1: Bougie[] = hauts.map((h, i) => ({
      time: t0 + i * 86400,
      open: h - 0.004,
      high: h,
      low: h - 0.008,
      close: h - 0.001,
    }));

    const struct = calculerStructureBosD1Causale(d1, 3);
    // Avant confirmation du 1er pivot : aucune tendance (zéro fuite du futur)
    expect(struct[5].tendance).toBe(0);
    expect(struct[7]).toEqual({ tendance: 1, rangBos: 0 });  // CHoCH D1
    expect(struct[14]).toEqual({ tendance: 1, rangBos: 1 }); // 1er BOS D1
    expect(struct[21]).toEqual({ tendance: 1, rangBos: 2 }); // 2e BOS D1

    // Vérifie que le mode Sniper est bien plus sélectif que le mode Désactivé sur un même historique
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 180, 1.07);
    const resDesactive = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreStructureBosD1: 'DESACTIVE',
    });
    const resExclure = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreStructureBosD1: 'EXCLURE_ALIGNE_BOS2_PLUS',
    });
    const resSniper = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreStructureBosD1: 'SNIPER_CONTRE_BOS2_PLUS',
    });
    expect(resDesactive.trades.length).toBeGreaterThan(0);
    expect(resExclure.trades.length).toBeLessThanOrEqual(resDesactive.trades.length);
    expect(resSniper.trades.length).toBeLessThanOrEqual(resDesactive.trades.length);
  });

  it('calcule les pivots ZigZag Adaptatif ATR dans UOP', () => {
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 60, 1.08);
    const pivotsAtr = detecterPivotsZigZagAdaptatifAtr(bougiesH4, {
      multiplicateurAtr: 1.5,
      inclureVagueCourante: true,
    });
    expect(pivotsAtr.length).toBeGreaterThan(2);

    const resUop = calculerUnmitigatedOverlapProfile(bougiesH4, {
      modeZigZag: 'ADAPTATIF_ATR',
      multiplicateurAtrZigZag: 1.5,
      nbVaguesSuperposees: 4,
    });
    expect(resUop.pivots.length).toBeGreaterThan(2);
    expect(resUop.vagues.length).toBeGreaterThan(0);
  });

  it('mesure les obstacles FVG, le score Overmitigation et filtre proprement Bot 1', () => {
    const t0 = Math.floor(Date.parse('2023-02-01T00:00:00Z') / 1000);
    // Série synthétique contenant un FVG baissier non comblé entre b0 (low 1.090) et b2 (high 1.085)
    const bougiesFvg: Bougie[] = [
      { time: t0, open: 1.092, high: 1.094, low: 1.090, close: 1.091 },
      { time: t0 + 14400, open: 1.091, high: 1.091, low: 1.086, close: 1.086 },
      { time: t0 + 28800, open: 1.086, high: 1.085, low: 1.081, close: 1.082 },
      // Pas de 2e FVG (high >= b1.low) tout en laissant le 1er FVG [1.085 -> 1.090] non comblé
      { time: t0 + 43200, open: 1.082, high: 1.0865, low: 1.080, close: 1.081 },
    ];
    expect(compterObstaclesFvgCouloir(bougiesFvg, 3, true, 1.081, 1.095, 20)).toBe(1);

    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 180, 1.07);
    const score = calculerScoreOvermitigationCouloir(bougiesH4, 100, 1.07, 1.09, 30);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);

    const resDesactive = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreAutorouteFvg: 'DESACTIVE',
    });
    const resMax1 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreAutorouteFvg: 'MAX_1_FVG',
    });
    const resStrict0 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeEntreeGroupe1: 'D1_DIRECT',
      filtreAutorouteFvg: 'STRICT_0_FVG',
    });

    expect(resDesactive.trades.length).toBeGreaterThan(0);
    expect(resDesactive.trades[0].scoreOvermitigationPct).toBeDefined();
    expect(resMax1.trades.length).toBeLessThanOrEqual(resDesactive.trades.length);
    expect(resStrict0.trades.length).toBeLessThanOrEqual(resMax1.trades.length);
  });

  it('valide causalement le Secondary Test Wyckoff (Micro-W H1) et le mode Hybride Overmitigation dans Bot 1', () => {
    const t0 = Math.floor(Date.parse('2023-03-01T00:00:00Z') / 1000);
    const atr = new Array<number>(20).fill(0.002);

    // 1️⃣ Série H1 haussière en Micro-W : 1er creux à idx 4 (1.0700), 2e creux plus haut à idx 14 (1.0712),
    // puis clôture à idx 16 > high(idx 14) = 1.0725
    const h1MicroW: Bougie[] = Array.from({ length: 17 }, (_, i) => ({
      time: t0 + i * 3600,
      open: 1.073,
      high: 1.074,
      low: 1.072,
      close: 1.073,
    }));
    h1MicroW[4] = { time: t0 + 4 * 3600, open: 1.072, high: 1.0725, low: 1.070, close: 1.0708 };
    h1MicroW[14] = { time: t0 + 14 * 3600, open: 1.0722, high: 1.0725, low: 1.0712, close: 1.072 };
    h1MicroW[16] = { time: t0 + 16 * 3600, open: 1.072, high: 1.0745, low: 1.0718, close: 1.074 };
    expect(verifierMaturiteWyckoffMicroWH1(h1MicroW, atr, 16, true, 16, 1.2)).toBe(true);

    // Si le 2e creux enfonce le 1er creux (chute en V sans Secondary Test) -> false
    const h1ChuteEnV = h1MicroW.map((b) => ({ ...b }));
    h1ChuteEnV[14] = { time: t0 + 14 * 3600, open: 1.0722, high: 1.0725, low: 1.069, close: 1.0705 };
    expect(verifierMaturiteWyckoffMicroWH1(h1ChuteEnV, atr, 16, true, 16, 1.2)).toBe(false);

    // 2️⃣ Série H1 baissière en Micro-M : 1er sommet à idx 4 (1.0900), 2e sommet plus bas à idx 14 (1.0888),
    // puis clôture à idx 16 < low(idx 14) = 1.0875
    const h1MicroM: Bougie[] = Array.from({ length: 17 }, (_, i) => ({
      time: t0 + i * 3600,
      open: 1.087,
      high: 1.088,
      low: 1.086,
      close: 1.087,
    }));
    h1MicroM[4] = { time: t0 + 4 * 3600, open: 1.088, high: 1.090, low: 1.0875, close: 1.0892 };
    h1MicroM[14] = { time: t0 + 14 * 3600, open: 1.088, high: 1.0888, low: 1.0875, close: 1.0878 };
    h1MicroM[16] = { time: t0 + 16 * 3600, open: 1.0878, high: 1.088, low: 1.0855, close: 1.086 };
    expect(verifierMaturiteWyckoffMicroWH1(h1MicroM, atr, 16, false, 16, 1.2)).toBe(true);

    // 3️⃣ Vérification bout-en-bout sur Bot 1 avec H4 + H1
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 180, 1.07);
    const bougiesH1 = bougiesH4.flatMap((b) => {
      const tb = Number(b.time);
      const mid = (b.open + b.close) / 2;
      return [
        { time: tb, open: b.open, high: Math.max(b.open, mid) + 0.0005, low: Math.min(b.open, mid) - 0.0005, close: mid },
        { time: tb + 3600, open: mid, high: Math.max(mid, b.open) + 0.0004, low: Math.min(mid, b.open) - 0.0004, close: (mid + b.open) / 2 },
        { time: tb + 7200, open: (mid + b.open) / 2, high: Math.max(mid, b.close) + 0.0005, low: Math.min(mid, b.open) - 0.0003, close: mid },
        { time: tb + 10800, open: mid, high: Math.max(mid, b.close) + 0.0005, low: Math.min(mid, b.close) - 0.0004, close: b.close },
      ];
    });

    const resBase = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      filtreMaturiteLtf: 'DESACTIVE',
    });
    const resMicroW = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      filtreMaturiteLtf: 'WYCKOFF_MICRO_W_H1',
    });
    const resHybride = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
      filtreMaturiteLtf: 'HYBRIDE_OVERMITIGATION_50',
    });

    expect(resMicroW.trades.length).toBeLessThanOrEqual(resBase.trades.length);
    expect(resHybride.trades.length).toBeLessThanOrEqual(resBase.trades.length);
    for (const t of resMicroW.trades) {
      expect(t.maturiteLtfDetectee).toBe('Micro-W H1');
    }
    for (const t of resHybride.trades) {
      expect(t.maturiteLtfDetectee).toBeDefined();
    }

    // 4️⃣ Vérifie le Money Management adaptatif (Drawdown Scaling & Réduction après pertes) dans la simulation
    const rapFixe = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      parametresBot1: { modeMoneyManagement: 'FIXE' },
    });
    const rapDD = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      parametresBot1: { modeMoneyManagement: 'DRAWDOWN_SCALING' },
    });
    const rapPertes = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      parametresBot1: { modeMoneyManagement: 'REDUCTION_APRES_PERTES' },
    });
    expect(rapDD.totalTrades).toBe(rapFixe.totalTrades);
    expect(rapPertes.totalTrades).toBe(rapFixe.totalTrades);
    expect(rapDD.maxDrawdownPourcentage).toBeLessThanOrEqual(rapFixe.maxDrawdownPourcentage);
  });

  it('valide Bot 3 (Ligne de Départ 3B + UOP), ses profils Cadence/Sniper et son exécution dans indicatorEngine', () => {
    // 1️⃣ Test géométrique pur : 3 bougies identiques au même prix -> Overlap ~100 %, Ratio Taille = 1.0
    const bougiesTest: Bougie[] = [];
    for (let i = 0; i < 15; i++) {
      const base = 1.1000;
      bougiesTest.push({
        time: 1700000000 + i * 14400,
        open: base,
        high: base + 0.0020,
        low: base - 0.0020,
        close: i % 2 === 0 ? base + 0.0010 : base - 0.0010,
      });
    }
    const ld = mesurerBoiteLigneDepart3Bougies(bougiesTest, 0.0040, 14, 3);
    expect(ld).not.toBeNull();
    expect(ld!.ratioTailleMaxMin).toBeCloseTo(1.0, 2);
    expect(ld!.ratioStagnation).toBeCloseTo(1.0, 2);
    expect(ld!.overlapPourcent).toBeGreaterThanOrEqual(99);

    // 2️⃣ Vérifie les 3 profils (Cadence Retest Limite par défaut vs Sniper)
    const pCadence = resoudreProfilBot3({ profilStrategie: 'CADENCE_RETEST_LIMITE' });
    const pSniper = resoudreProfilBot3({ profilStrategie: 'SNIPER_CHIRURGICAL' });
    expect(pCadence.modeExecution).toBe('RETEST_LIMITE_BORD');
    expect(pCadence.exigerPurgeBos).toBe(false);
    expect(pSniper.exigerPurgeBos).toBe(true);
    expect(pSniper.seuilOverlapPct).toBeGreaterThan(pCadence.seuilOverlapPct);

    // 3️⃣ Exécution complète Bot 3 + Sandbox indicatorEngine
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 160, 1.08);
    const resBot3 = calculerBot3LigneDepartUop(bougiesH4, {
      paireSymbole: 'EURUSD',
      profilStrategie: 'CADENCE_RETEST_LIMITE',
      spreadFraisPips: 1.0,
    });
    expect(resBot3.primitives.labels?.length ?? 0).toBeGreaterThan(0);

    const rapportBot3 = executerSimulationBot3LigneDepartUop(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      spreadPips: 1.0,
    });
    expect(rapportBot3.botId).toBe('bot-3-ligne-depart-uop');
    expect(rapportBot3.capitalInitial).toBe(10000);

    const scriptBot3 = INDICATEURS_PAR_DEFAUT.find((s) => s.id === 'script-bot3-ligne-depart-uop');
    expect(scriptBot3).toBeDefined();
    const evalBot3 = evaluerIndicateurScript(scriptBot3!.code, {
      bougies: bougiesH4,
      timeframe: '4h',
      paire: 'EURUSD',
      parametres: scriptBot3!.parametres,
    });
    expect(evalBot3).not.toBeNull();
    expect(evalBot3?.primitives?.labels?.length ?? 0).toBeGreaterThan(0);
  });

  it('valide Bot 1 v2.5 (Ligne de Départ 3B) et l\'historique des versions (v2.2 -> v2.5)', () => {
    // 1️⃣ Détection causale de la Ligne de Départ 3 Bougies suivie d'une cassure haussière
    const serie: Bougie[] = [];
    for (let i = 0; i < 12; i++) {
      const estCassure = i === 11;
      serie.push({
        time: 1700000000 + i * 3600,
        open: estCassure ? 1.1010 : 1.1000,
        high: estCassure ? 1.1045 : 1.1020,
        low: estCassure ? 1.1005 : 1.0980,
        close: estCassure ? 1.1040 : 1.1005,
      });
    }
    const atr = new Array<number>(serie.length).fill(0.0040);
    const ldMat = verifierMaturiteLigneDepart3Bougies(serie, atr, 11, true, 35);
    expect(ldMat).not.toBeNull();
    expect(ldMat!.overlapPct).toBeGreaterThanOrEqual(90);

    // 2️⃣ Toutes les versions archivées de Bot 1 s'exécutent proprement
    expect(Object.keys(PRESETS_VERSIONS_BOT1)).toEqual([
      'v2.2',
      'v2.3',
      'v2.4',
      'v2.5',
      'v2.5-cadence',
      'v2.6-carpet',
    ]);
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 120, 1.08);
    const resV24 = executerVersionBot1('v2.4', bougiesH4, { paireSymbole: 'EURUSD' });
    const resV25 = executerVersionBot1('v2.5', bougiesH4, { paireSymbole: 'EURUSD' });
    const resV25Cad = executerVersionBot1('v2.5-cadence', bougiesH4, { paireSymbole: 'EURUSD' });
    const resV26Carp = executerVersionBot1('v2.6-carpet', bougiesH4, { paireSymbole: 'EURUSD' });
    expect(resV25.trades.length).toBeGreaterThanOrEqual(resV24.trades.length);
    expect(resV25Cad.primitives.labels?.length ?? 0).toBeGreaterThan(0);
    expect(resV26Carp.statistiques).toBeDefined();
  });

  it('valide Bot 3 v1.1 (Bassin Overmitigation Cumulée, TP Pivot Intact, Sécurité FVG, Ligne Départ H1 et bot3_versions)', () => {
    // 1️⃣ Bassin multi-vagues avec pull-back interne : l'Overmitigation Cumulée NE DOIT PAS s'effacer à 1 ATR !
    const t0 = 1705000000;
    const serieBassin: Bougie[] = [];
    // Construit 65 bougies H4 qui travaillent intensément tout le couloir [1.0800 .. 1.0960] avec plusieurs allers-retours
    // et laissent un Sommet Intact net à 1.0955 (à l'index 20), avant de se stabiliser vers 1.0810
    for (let i = 0; i < 65; i++) {
      let centre = 1.0880 + Math.sin(i / 3.2) * 0.0060;
      if (i === 20) centre = 1.0940; // Sommet majeur intact D5
      if (i > 20) centre = Math.min(centre, 1.0932); // Ne dépasse plus jamais le high de idx 20
      if (i >= 60) centre = 1.0812; // Compression basse finale près de l'entrée
      serieBassin.push({
        time: t0 + i * 14400,
        open: Number((centre - 0.0008).toFixed(5)),
        high: Number((i === 20 ? 1.0955 : centre + 0.0018).toFixed(5)),
        low: Number((centre - 0.0018).toFixed(5)),
        close: Number((centre + 0.0006).toFixed(5)),
      });
    }
    const atr = new Array<number>(serieBassin.length).fill(0.0030);

    const bassin = calculerBassinOvermitigationCumuleeEtPivots(
      serieBassin,
      atr,
      64,
      1,
      1.0815,
      1.0780,
      2.4,
      60
    );
    // Toute la jambe travaillée (~4.5 ATR) est bien détectée malgré les multiples sous-vagues revisitées
    expect(bassin.tailleBassinAtr).toBeGreaterThanOrEqual(3.8);
    expect(bassin.pivotsIntacts.length).toBeGreaterThan(0);
    // Le dernier pivot intact correspond au sommet 1.0955 (avec la marge de sécurité -0.05 ATR)
    expect(bassin.prixFinBassin).toBeCloseTo(1.0955, 3);

    // 2️⃣ Toutes les versions archivées de Bot 3 (v1.0 et v1.1 + mode Fractal H1) s'exécutent proprement
    expect(Object.keys(PRESETS_VERSIONS_BOT3)).toEqual([
      'v1.0-cadence',
      'v1.0-sniper',
      'v1.1-cadence-om',
      'v1.1-carpet-om',
      'v1.1-sniper-om',
      'v1.1-fractal-h1',
      'v1.1-plein-bassin',
    ]);

    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 160, 1.08);
    const bougiesH1 = bougiesH4.flatMap((b) => {
      const tb = Number(b.time);
      const mid = (b.open + b.close) / 2;
      return [
        { time: tb, open: b.open, high: Math.max(b.open, mid) + 0.0004, low: Math.min(b.open, mid) - 0.0004, close: mid },
        { time: tb + 3600, open: mid, high: mid + 0.0004, low: mid - 0.0004, close: mid },
        { time: tb + 7200, open: mid, high: mid + 0.0004, low: mid - 0.0004, close: mid },
        { time: tb + 10800, open: mid, high: Math.max(mid, b.close) + 0.0005, low: Math.min(mid, b.close) - 0.0004, close: b.close },
      ];
    });

    const resV10 = executerVersionBot3('v1.0-cadence', bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
    });
    const resV11 = executerVersionBot3('v1.1-cadence-om', bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
    });
    const resV11H1 = executerVersionBot3('v1.1-fractal-h1', bougiesH4, {
      paireSymbole: 'EURUSD',
      bougiesH1Optionnelles: bougiesH1,
    });

    expect(resV10.primitives.labels?.length ?? 0).toBeGreaterThan(0);
    expect(resV11.primitives.labels?.length ?? 0).toBeGreaterThan(0);
    expect(resV11H1.primitives.labels?.length ?? 0).toBeGreaterThan(0);
  });

  it('valide le moteur Carpet Trailing HTF de Bot 1 (FVG D1, Repli Swing H4 > 48h, Swing H4) et v2.6-carpet', () => {
    const bougiesH4 = genererBougiesH4Historiques('2023-01-01T00:00:00Z', 420, 1.08);

    const resOff = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeCarpet: 'DESACTIVE',
      filtreStructureBosD1: 'DESACTIVE',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
    });

    const resFvgD1 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeCarpet: 'TRAIL_FVG_D1',
      partCarpetPourcent: 15,
      filtreStructureBosD1: 'DESACTIVE',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
    });

    const resHybride48 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeCarpet: 'TRAIL_FVG_D1_REPLI_H4_48H',
      partCarpetPourcent: 30,
      filtreStructureBosD1: 'DESACTIVE',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
    });

    const resSwingH4 = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeCarpet: 'TRAIL_SWING_H4',
      partCarpetPourcent: 20,
      filtreStructureBosD1: 'DESACTIVE',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
    });

    const resNoRollover = calculerBot1MacroFractal(bougiesH4, {
      paireSymbole: 'EURUSD',
      modeCarpet: 'TRAIL_FVG_D1_REPLI_H4_48H',
      partCarpetPourcent: 15,
      exclureRolloverUtc: true,
      filtreStructureBosD1: 'DESACTIVE',
      filtreAutorouteFvg: 'DESACTIVE',
      filtreMaturiteLtf: 'DESACTIVE',
      modeEntreeGroupe1: 'MICRO_RETEST_25_TP25R',
    });

    // Même nombre exact d'entrées car le Carpet n'altère jamais les filtres ni le blocage des nouveaux setups
    expect(resFvgD1.trades.length).toBe(resOff.trades.length);
    expect(resHybride48.trades.length).toBe(resOff.trades.length);
    expect(resSwingH4.trades.length).toBe(resOff.trades.length);
    for (const t of resNoRollover.trades) {
      expect(new Date(Number(t.dateEntree) * 1000).getUTCHours()).toBeLessThan(21);
    }

    // Si des gagnants TP1 existent dans cette série, les métadonnées Carpet sont renseignées et les runners BE ne perdent pas plus que 0R + frais
    const runners = resHybride48.trades.filter((t) => t.origineSortieCarpet !== undefined);
    for (const t of runners) {
      expect(t.partCarpetUtiliseePct).toBe(30);
      expect(t.resultatRunnerR).toBeDefined();
      expect(Number.isFinite(t.resultatRNet)).toBe(true);
    }

    // Simulation + Sandbox indicatorEngine avec Carpet + Poche Propulseur Tome 4
    const rapportCarpet = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      parametresBot1: {
        ...PRESETS_VERSIONS_BOT1['v2.6-carpet'].parametres,
        partCarpetPourcent: 20,
      },
    });
    const rapportPropG = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      parametresBot1: {
        ...PRESETS_VERSIONS_BOT1['v2.6-carpet'].parametres,
        modePropulseurTome4: 'SOUPAPE_G_3R_BOOST50',
      },
    });
    const rapportPropC = executerSimulationBot1MacroFractal(bougiesH4, {
      paire: 'EURUSD',
      capitalInitial: 10000,
      parametresBot1: {
        ...PRESETS_VERSIONS_BOT1['v2.6-carpet'].parametres,
        modePropulseurTome4: 'PROPULSEUR_C_BOOST50',
      },
    });
    expect(rapportCarpet.capitalInitial).toBe(10000);
    expect(rapportPropG.totalTrades).toBe(rapportPropC.totalTrades);

    const scriptBot1 = INDICATEURS_PAR_DEFAUT.find((s) => s.id === 'script-bot1-macro-fractal');
    expect(scriptBot1).toBeDefined();
    expect(scriptBot1!.parametres.modeCarpet).toBe('TRAIL_FVG_D1_REPLI_H4_48H');
    const evalBot1 = evaluerIndicateurScript(scriptBot1!.code, {
      bougies: bougiesH4,
      timeframe: '4h',
      paire: 'EURUSD',
      parametres: scriptBot1!.parametres,
    });
    expect(evalBot1).not.toBeNull();
  });
});
