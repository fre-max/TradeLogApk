import { describe, expect, it } from 'vitest';
import { agregerBougies, type Bougie } from '@/lib/chartDataHelper';
import { calculerMiniBosSweepChoch } from '@/lib/indicators/favoris/miniBosSweepChoch';

/**
 * Construit un scénario synthétique mono-TF (sans M1) : Sweep SSL + CHoCH Haussier.
 */
function creerScenarioSweepSslChochHaussier(): Bougie[] {
  const prixBases: Array<[number, number, number, number]> = [
    [1.105, 1.108, 1.103, 1.104],
    [1.104, 1.106, 1.100, 1.101],
    [1.101, 1.103, 1.098, 1.099],
    [1.099, 1.101, 1.096, 1.097],
    [1.097, 1.099, 1.094, 1.095],
    [1.095, 1.097, 1.092, 1.093],
    [1.093, 1.095, 1.090, 1.094], // index 6 : Creux SSL (1.0900)
    [1.094, 1.098, 1.092, 1.097],
    [1.097, 1.101, 1.095, 1.100],
    [1.100, 1.104, 1.098, 1.103], // index 9 : confirme le SSL
    [1.103, 1.106, 1.101, 1.105],
    [1.105, 1.108, 1.103, 1.104], // index 11 : Micro-sommet (1.1080)
    [1.104, 1.106, 1.099, 1.100],
    [1.100, 1.102, 1.094, 1.095],
    [1.095, 1.097, 1.0885, 1.094], // index 14 : Sweep SSL
    [1.094, 1.102, 1.093, 1.101],
    [1.101, 1.114, 1.100, 1.113], // index 16 : CHoCH Haussier
    [1.113, 1.116, 1.111, 1.115],
    [1.115, 1.118, 1.113, 1.117],
    [1.117, 1.120, 1.115, 1.119],
    [1.119, 1.121, 1.116, 1.118],
  ];

  return prixBases.map(([open, high, low, close], idx) => ({
    time: 1700000000 + idx * 14400,
    open,
    high,
    low,
    close,
  }));
}

/**
 * Construit des bougies M1 synthétiques (4 par heure H1 -> 16 par H4) contenant :
 *  - Un sommet BSL H4 confirmé à 1.1200
 *  - Une remontée en H1 créant un micro-creux H1 propre à 1.1160
 *  - Un Sweep BSL H4 (pic H1 à 1.1215 > 1.1200)
 *  - Suivi immédiatement d'un CHoCH Baissier en H1 (clôture H1 sous 1.1160 -> 1.1130)
 */
function creerDonneesMTFBslSweepChochH1(): { bougiesH4: Bougie[]; donneesM1: Bougie[] } {
  // Définition heure par heure (en H1), 4 bougies H1 = 1 bougie H4
  const bougiesH1: Array<[number, number, number, number]> = [];
  const pousserH4 = (o: number, h: number, l: number, c: number) => {
    for (let k = 0; k < 4; k++) bougiesH1.push([o, h, l, c]);
  };

  // Montée vers le sommet BSL H4 (H4 index 5 => high = 1.1200)
  pousserH4(1.100, 1.104, 1.099, 1.103); // H4 0
  pousserH4(1.103, 1.108, 1.102, 1.107); // H4 1
  pousserH4(1.107, 1.112, 1.106, 1.111); // H4 2
  pousserH4(1.111, 1.116, 1.110, 1.115); // H4 3
  pousserH4(1.115, 1.118, 1.114, 1.117); // H4 4
  pousserH4(1.117, 1.120, 1.116, 1.118); // H4 5 : Sommet BSL = 1.1200 !
  pousserH4(1.118, 1.119, 1.113, 1.114); // H4 6
  pousserH4(1.114, 1.116, 1.110, 1.111); // H4 7
  pousserH4(1.111, 1.113, 1.108, 1.110); // H4 8 : confirme BSL (5+3=8)
  pousserH4(1.110, 1.115, 1.109, 1.114); // H4 9
  pousserH4(1.114, 1.119, 1.113, 1.118); // H4 10

  // H4 11 : structure interne H1 avec micro-creux H1 à 1.1160 puis poussée vers le BSL
  bougiesH1.push([1.118, 1.119, 1.117, 1.118]); // H1 44
  bougiesH1.push([1.118, 1.119, 1.116, 1.117]); // H1 45 : Micro-creux H1 = 1.1160 !
  bougiesH1.push([1.117, 1.119, 1.117, 1.1185]); // H1 46
  bougiesH1.push([1.1185, 1.1195, 1.118, 1.119]); // H1 47

  // H4 12 : Sweep BSL en H1 (1.1215 > 1.1200) suivi immédiatement d'un CHoCH Baissier H1 (< 1.1160) !
  bougiesH1.push([1.119, 1.1215, 1.1185, 1.1192]); // H1 48 : Sweep BSL H4 !
  bougiesH1.push([1.1192, 1.1195, 1.1170, 1.1172]); // H1 49
  bougiesH1.push([1.1172, 1.1175, 1.1125, 1.1130]); // H1 50 : CHoCH Baissier H1 (close 1.1130 < 1.1160) !
  bougiesH1.push([1.1130, 1.1140, 1.1110, 1.1115]); // H1 51

  // Quelques bougies H4 supplémentaires pour dépasser le minimum de 20 bougies
  for (let extra = 0; extra < 9; extra++) {
    pousserH4(1.111, 1.113, 1.109, 1.110);
  }

  // Transforme chaque bougie H1 en 2 bougies M1 (suffisant pour agregerBougies en 1h et 4h)
  const t0 = 1704067200; // 2024-01-01 00:00:00 UTC (aligné H4)
  const donneesM1: Bougie[] = [];
  for (let h = 0; h < bougiesH1.length; h++) {
    const [o, hi, lo, c] = bougiesH1[h];
    const baseT = t0 + h * 3600;
    donneesM1.push({ time: baseT, open: o, high: hi, low: lo, close: (o + c) / 2 });
    donneesM1.push({ time: baseT + 1800, open: (o + c) / 2, high: hi, low: lo, close: c });
  }

  const bougiesH4 = agregerBougies(donneesM1, '4h');
  return { bougiesH4, donneesM1 };
}

describe('calculerMiniBosSweepChoch', () => {
  it('détecte un Mini-BOS haussier (CHoCH) après Sweep SSL en mode mono-TF', () => {
    const bougies = creerScenarioSweepSslChochHaussier();
    const resultat = calculerMiniBosSweepChoch(bougies, {
      timeframeChoch: 'ACTUEL',
      profondeurLiquidite: 3,
      profondeurMicroStructure: 2,
      delaiMaxMiniBos: 8,
    });

    expect(resultat.signaux.length).toBeGreaterThanOrEqual(1);
    const sig = resultat.signaux[0];
    expect(sig.direction).toBe('ACHAT');
    expect(sig.typeLiquidite).toBe('SSL');
    expect(sig.niveauLiquidite).toBeCloseTo(1.090, 4);
    expect(sig.prixExtremeSweep).toBeCloseTo(1.0885, 4);
    expect(sig.niveauMiniBos).toBeCloseTo(1.108, 4);
    expect(sig.indexSignal).toBe(16);
    expect(resultat.primitives.lignes?.length).toBeGreaterThanOrEqual(2);
  });

  it('détecte un BSL Sweep en H4 puis trouve le CHoCH Baissier en H1 (Multi-Timeframe)', () => {
    const { bougiesH4, donneesM1 } = creerDonneesMTFBslSweepChochH1();
    const resultat = calculerMiniBosSweepChoch(bougiesH4, {
      timeframeChoch: 'H1',
      chartTimeframe: '4h',
      donneesM1,
      profondeurLiquidite: 3,
      profondeurMicroStructure: 1,
      delaiMaxMiniBos: 24,
    });

    expect(resultat.timeframeChochEffectif).toBe('H1');
    expect(resultat.signaux.length).toBeGreaterThanOrEqual(1);

    const sig = resultat.signaux[0];
    expect(sig.direction).toBe('VENTE');
    expect(sig.typeLiquidite).toBe('BSL');
    expect(sig.timeframeChoch).toBe('H1');
    expect(sig.niveauLiquidite).toBeCloseTo(1.120, 4);
    expect(sig.prixExtremeSweep).toBeCloseTo(1.1215, 4);
    expect(sig.niveauMiniBos).toBeCloseTo(1.116, 4);
    expect(sig.prixEntree).toBeCloseTo(1.113, 4);
    expect(sig.indexSignal).toBe(12); // Projeté exactement sur la bougie H4 du Sweep + CHoCH H1 !
  });

  it('filtre correctement les signaux lorsque le seuil de violence ATR est trop élevé', () => {
    const bougies = creerScenarioSweepSslChochHaussier();
    const resultat = calculerMiniBosSweepChoch(bougies, {
      timeframeChoch: 'ACTUEL',
      profondeurLiquidite: 3,
      profondeurMicroStructure: 2,
      ratioCorpsMinATR: 5.0,
    });

    expect(resultat.signaux.length).toBe(0);
  });
});
