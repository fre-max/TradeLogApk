import { describe, expect, it } from 'vitest';
import type { Bougie } from '@/lib/chartDataHelper';
import type { IndicatorExecutionResult } from '@/types/indicatorScript';
import {
  extrairePointsNavigationIndicateur,
  trouverProchainPointNavigation,
} from '../navigationTradesIndicateur';

// Jeu minimal de bougies de test (espacées d'une heure)
const bougiesTest: Bougie[] = [
  { time: 1700000000, open: 1.1, high: 1.11, low: 1.09, close: 1.105 },
  { time: 1700003600, open: 1.105, high: 1.12, low: 1.1, close: 1.115 },
  { time: 1700007200, open: 1.115, high: 1.125, low: 1.11, close: 1.12 },
  { time: 1700010800, open: 1.12, high: 1.13, low: 1.115, close: 1.125 },
];

describe('extrairePointsNavigationIndicateur', () => {
  it('extrait, trie et dédoublonne donnees.trades en priorité sur primitives.labels', () => {
    const resultat: IndicatorExecutionResult = {
      donnees: {
        trades: [
          {
            id: 't2',
            dateEntree: 1700007200,
            direction: 'short',
            resultatRNet: -1.0,
          },
          {
            id: 't1',
            dateEntree: 1700000000 * 1000,
            direction: 'long',
            resultatRNet: 2.8,
          },
          {
            id: 't1-doublon',
            dateEntree: 1700000000,
            direction: 'long',
            resultatRNet: 1.0,
          },
          {
            id: 't3',
            indexEntree: 3,
            direction: 'long',
            statut: 'EN COURS',
          },
        ],
      },
      primitives: {
        labels: [
          { id: 'tp-label', date: 1700003600, prix: 1.12, texte: 'TP ATTEINT' },
          { id: 'bot4-hud', date: 1700010800, prix: 1.13, texte: '📊 Stats' },
        ],
      },
    };

    const points = extrairePointsNavigationIndicateur(resultat, bougiesTest);

    expect(points).toHaveLength(3);
    expect(points[0]).toMatchObject({
      id: 't1',
      tempsSec: 1700000000,
      label: 'LONG (+2.8R)',
      direction: 'long',
    });
    expect(points[1]).toMatchObject({
      id: 't2',
      tempsSec: 1700007200,
      label: 'SHORT (-1.0R)',
      direction: 'short',
    });
    expect(points[2]).toMatchObject({
      id: 't3',
      tempsSec: 1700010800,
      label: 'LONG (EN COURS)',
      direction: 'long',
    });
  });

  it('extrait donnees.setups (Orchestrateur SMC)', () => {
    const resultat: IndicatorExecutionResult = {
      donnees: {
        setups: [
          { id: 's1', tempsConfirmation: 1700003600, type: 'ACHAT', statut: 'VALIDÉ' },
          { id: 's2', indexDoji: 2, type: 'VENTE' },
        ],
      },
      primitives: {},
    };

    const points = extrairePointsNavigationIndicateur(resultat, bougiesTest);

    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({
      tempsSec: 1700003600,
      label: 'ACHAT (VALIDÉ)',
      direction: 'long',
    });
    expect(points[1]).toMatchObject({
      tempsSec: 1700007200,
      label: 'VENTE',
      direction: 'short',
    });
  });

  it('extrait donnees.signaux avec résolution via indexBougie', () => {
    const resultat: IndicatorExecutionResult = {
      donnees: {
        signaux: [
          { indexBougie: 1, direction: 'buy' },
          { temps: 1700010800, type: 'SELL Sweep' },
        ],
      },
      primitives: {},
    };

    const points = extrairePointsNavigationIndicateur(resultat, bougiesTest);

    expect(points).toHaveLength(2);
    expect(points[0]).toMatchObject({ tempsSec: 1700003600, label: 'buy', direction: 'long' });
    expect(points[1]).toMatchObject({ tempsSec: 1700010800, label: 'SELL Sweep', direction: 'short' });
  });

  it('extrait donnees.bougiesMarquees (Clôtures Horaires)', () => {
    const resultat: IndicatorExecutionResult = {
      donnees: {
        bougiesMarquees: [
          { tempsOuverture: 1700000000, labelHeure: '00h' },
          { tempsOuverture: 1700007200, labelHeure: '16h' },
        ],
      },
      primitives: {},
    };

    const points = extrairePointsNavigationIndicateur(resultat, bougiesTest);

    expect(points).toHaveLength(2);
    expect(points[0].label).toBe('Clôture 00h');
    expect(points[1].label).toBe('Clôture 16h');
  });

  it('se replie sur primitives.labels en ignorant les banderoles HUD et stats', () => {
    const resultat: IndicatorExecutionResult = {
      donnees: {},
      primitives: {
        labels: [
          { id: 'bot4-hud', date: 1700000000, prix: 1.1, texte: 'Info HUD' },
          { id: 'bandeau-top', date: 1700003600, prix: 1.11, texte: 'Résumé' },
          { id: 'lbl-stat', date: 1700007200, prix: 1.12, texte: '📊 WR 60%' },
          { id: 'lbl-bot', date: 1700007200, prix: 1.12, texte: '🛣️ Bot 4 actif' },
          { id: 'sig-1', date: 1700003600, prix: 1.115, texte: 'BUY CHOCH' },
        ],
      },
    };

    const points = extrairePointsNavigationIndicateur(resultat, bougiesTest);

    expect(points).toHaveLength(1);
    expect(points[0]).toMatchObject({
      id: 'sig-1',
      tempsSec: 1700003600,
      label: 'BUY CHOCH',
      direction: 'long',
    });
  });

  it('retourne un tableau vide pour un résultat null', () => {
    expect(extrairePointsNavigationIndicateur(null, bougiesTest)).toEqual([]);
  });
});

describe('trouverProchainPointNavigation', () => {
  const points = [
    { id: 'p1', tempsSec: 100, label: 'P1' },
    { id: 'p2', tempsSec: 200, label: 'P2' },
    { id: 'p3', tempsSec: 300, label: 'P3' },
  ];

  it('retourne null si la liste est vide', () => {
    expect(trouverProchainPointNavigation([], 100, 'suivant')).toBeNull();
    expect(trouverProchainPointNavigation([], 100, 'precedent')).toBeNull();
  });

  it('avance vers le prochain point strictement postérieur et boucle au début', () => {
    expect(trouverProchainPointNavigation(points, 100, 'suivant')).toEqual({
      point: points[1],
      index: 1,
    });
    expect(trouverProchainPointNavigation(points, 250, 'suivant')).toEqual({
      point: points[2],
      index: 2,
    });
    expect(trouverProchainPointNavigation(points, 300, 'suivant')).toEqual({
      point: points[0],
      index: 0,
    });
  });

  it('recule vers le point strictement antérieur et boucle à la fin', () => {
    expect(trouverProchainPointNavigation(points, 300, 'precedent')).toEqual({
      point: points[1],
      index: 1,
    });
    expect(trouverProchainPointNavigation(points, 150, 'precedent')).toEqual({
      point: points[0],
      index: 0,
    });
    expect(trouverProchainPointNavigation(points, 100, 'precedent')).toEqual({
      point: points[2],
      index: 2,
    });
  });
});
