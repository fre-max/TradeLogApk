import { describe, it, expect } from 'vitest';
import {
  construireContenuJSONL_OHLC,
  normaliserSymboleIA,
  normaliserTimeframeIA,
  formaterDateMT5,
} from '../datasetStorage';
import type { EchantillonIA } from '@/types/dataset';

describe('datasetStorage - Format JSONL universel 80 bougies OHLC', () => {
  const bougiesExemple = [
    { t: 1681272000, o: 1.0840, h: 1.0860, l: 1.0835, c: 1.0852, v: 120 },
    { t: 1681286400, o: 1.0852, h: 1.0875, l: 1.0848, c: 1.0870, v: 185 },
  ];

  const baseEchantillon: EchantillonIA = {
    id: 'sample-1',
    dateCreation: '2026-12-01T10:00:00Z',
    paire: 'EUR/USD',
    timeframe: '4h',
    typeEchantillon: 'positif',
    direction: 'long',
    classeIA: 'buy_setup',
    nbBougies: 2,
    dateBougieDeclencheur: 1681286400,
    bougiesOHLC: bougiesExemple,
    imageCleanBase64: '',
    imageAnnotatedBase64: '',
    boundingBoxes: [],
  };

  it('normalise correctement symboles, timeframes et dates UTC MT5', () => {
    expect(normaliserSymboleIA('EUR/USD')).toBe('EURUSD');
    expect(normaliserSymboleIA('gbp-usd')).toBe('GBPUSD');
    expect(normaliserTimeframeIA('4h')).toBe('H4');
    expect(normaliserTimeframeIA('1d')).toBe('D1');
    expect(normaliserTimeframeIA('30m')).toBe('M30');
    expect(formaterDateMT5(1681286400)).toBe('2023.04.12 08:00');
  });

  it('génère un fichier JSONL strictement compatible avec StudioBacktestIA MT5', () => {
    const echantillonSell: EchantillonIA = {
      ...baseEchantillon,
      id: 'sample-2',
      paire: 'GBP/USD',
      timeframe: '1h',
      direction: 'short',
      classeIA: 'sell_setup',
    };

    const echantillonFaux: EchantillonIA = {
      ...baseEchantillon,
      id: 'sample-3',
      typeEchantillon: 'negatif',
      direction: 'neutre',
      classeIA: 'no_setup',
    };

    // Ancien échantillon sans bougiesOHLC (doit être ignoré proprement)
    const ancienSansOHLC: EchantillonIA = {
      ...baseEchantillon,
      id: 'sample-old',
      bougiesOHLC: undefined,
    };

    const { contenu, nbExportes } = construireContenuJSONL_OHLC([
      baseEchantillon,
      echantillonSell,
      echantillonFaux,
      ancienSansOHLC,
    ]);

    expect(nbExportes).toBe(3);

    const lignes = contenu.trim().split('\n');
    expect(lignes).toHaveLength(3);

    const obj0 = JSON.parse(lignes[0]);
    expect(obj0.version).toBe(1);
    expect(obj0.source).toBe('tradelog_replay');
    expect(obj0.symbole).toBe('EURUSD');
    expect(obj0.timeframe).toBe('H4');
    expect(obj0.date_bougie).toBe('2023.04.12 08:00');
    expect(obj0.timestamp_unix).toBe(1681286400);
    expect(obj0.classe).toBe('buy_setup');
    expect(obj0.nb_bougies).toBe(2);
    expect(obj0.bougies).toHaveLength(2);
    expect(obj0.bougies[0].t).toBeLessThan(obj0.bougies[1].t);

    expect(JSON.parse(lignes[1]).classe).toBe('sell_setup');
    expect(JSON.parse(lignes[1]).timeframe).toBe('H1');
    expect(JSON.parse(lignes[2]).classe).toBe('no_setup');
  });
});
