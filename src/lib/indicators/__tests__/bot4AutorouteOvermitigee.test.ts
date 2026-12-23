import { describe, it, expect } from 'vitest';
import {
  calculerBot4AutorouteOvermitigee,
  executerSimulationBot4Autoroute,
  type ModeZoneDepartBot4,
} from '@/lib/indicators/favoris/bot4AutorouteOvermitigee';
import type { Bougie } from '@/lib/chartDataHelper';

function genererRangeEtSprint(nbRange = 85): Bougie[] {
  const bs: Bougie[] = [];
  const t0 = Math.floor(Date.parse('2025-01-01T00:00:00Z') / 1000);

  // 1. Long bassin overmitigé entre 1.0800 et 1.0920 avec un sommet intact D5 vers 1.0920
  for (let i = 0; i < nbRange; i++) {
    const phase = i % 10;
    const base = 1.083 + (phase < 5 ? phase * 0.0014 : (10 - phase) * 0.0014);
    const high = i === 30 ? 1.0955 : base + 0.0022;
    const low = base - 0.0022;
    bs.push({
      time: t0 + i * 14400,
      open: base - 0.0005,
      high,
      low,
      close: base + 0.0005,
    });
  }

  // 2. Compression Ligne de Départ (3 bougies serrées autour de 1.0825)
  const idxLD = bs.length;
  for (let k = 0; k < 3; k++) {
    bs.push({
      time: t0 + (idxLD + k) * 14400,
      open: 1.0822,
      high: 1.0835,
      low: 1.0815,
      close: 1.0826,
    });
  }

  // 3. Bougie de Sprint haussière franche au-dessus de 1.0835
  const idxSprint = bs.length;
  bs.push({
    time: t0 + idxSprint * 14400,
    open: 1.0828,
    high: 1.0862,
    low: 1.0826,
    close: 1.0858,
  });

  // 4. Progression vers le pivot intact 1.0955
  for (let m = 1; m <= 12; m++) {
    const p = 1.0858 + m * 0.001;
    bs.push({
      time: t0 + (idxSprint + m) * 14400,
      open: p - 0.0004,
      high: p + 0.0006,
      low: p - 0.0008,
      close: p + 0.0002,
    });
  }

  return bs;
}

describe('Bot 4 v1.0 — Autoroute Overmitigée & Gestion Rapide', () => {
  it('ne plante pas sur un historique court', () => {
    const res = calculerBot4AutorouteOvermitigee([]);
    expect(res.trades).toHaveLength(0);
    expect(res.statistiques.totalTrades).toBe(0);
  });

  it('retourne un RapportPerformance valide et causal sur un scénario synthétique', () => {
    const bougies = genererRangeEtSprint(85);
    const rapport = executerSimulationBot4Autoroute(bougies, {
      paire: 'EURUSD',
      timeframe: '4h',
      capitalInitial: 10000,
      risquePourcent: 1.0,
      spreadPips: 1.0,
      parametresBot4: {
        timeframeTravail: 'H4',
        seuilTouchesMedDevant: 4,
        ratioMinDevantDerriere: 1.0,
        minCouverture3TouchesPct: 50,
        rrMinimum: 1.5,
      },
    });

    expect(rapport.botId).toBe('bot-4-autoroute-overmitigee');
    expect(rapport.courbeEquity.length).toBeGreaterThanOrEqual(1);
    expect(Number.isFinite(rapport.capitalFinal)).toBe(true);
    expect(Number.isFinite(rapport.profitFactor)).toBe(true);
  });

  it('exécute proprement les 6 modes V0, V9, V6, V10, V11 et V12 avec le bon tag HUD', () => {
    const bougies = genererRangeEtSprint(85);
    const modes: Array<{ mode: ModeZoneDepartBot4; tag: string }> = [
      { mode: 'V0_BASELINE', tag: '[V0 · H4]' },
      { mode: 'V9_FILTRE_5B', tag: '[V9 · H4]' },
      { mode: 'V6_BOITE_5B', tag: '[V6 · H4]' },
      { mode: 'V10_PROPULSION_FREIN', tag: '[V10 · H4]' },
      { mode: 'V11_ENTONNOIR', tag: '[V11 · H4]' },
      { mode: 'V12_SURCOUCHE_PROPULSION', tag: '[V12 · H4]' },
    ];

    for (const { mode, tag } of modes) {
      const res = calculerBot4AutorouteOvermitigee(bougies, {
        paireSymbole: 'EURUSD',
        timeframeTravail: 'H4',
        modeZoneDepart: mode,
        seuilTouchesMedDevant: 4,
        ratioMinDevantDerriere: 1.0,
        minCouverture3TouchesPct: 50,
        rrMinimum: 1.5,
      });
      expect(Number.isFinite(res.statistiques.totalNetR)).toBe(true);
      expect(Number.isFinite(res.statistiques.profitFactorNet)).toBe(true);
      const hud = res.primitives.labels?.find((l) => l.id === 'bot4-hud');
      expect(hud?.texte).toContain(tag);
    }
  });
});
