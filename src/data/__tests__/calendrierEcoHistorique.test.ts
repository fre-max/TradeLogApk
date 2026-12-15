import { describe, it, expect } from 'vitest';
import {
  listerAnnoncesDuJour,
  construireAnnoncesPourBougies,
} from '../calendrierEcoHistorique';
import type { Bougie } from '@/lib/chartDataHelper';

describe('Calendrier Économique Historique (Style TradingView)', () => {
  it('détecte les vraies annonces majeures (FOMC, NFP, CPI, BCE, Panique VIX)', () => {
    // 1er vendredi de mai 2024 -> NFP US
    const nfp = listerAnnoncesDuJour('2024-05-03', 'EURUSD');
    expect(nfp.some((a) => a.type === 'NFP')).toBe(true);

    // 20 mars 2024 -> FOMC
    const fomc = listerAnnoncesDuJour('2024-03-20', 'EURUSD');
    expect(fomc.some((a) => a.type === 'FOMC')).toBe(true);

    // 10 avril 2024 -> CPI US (avec vraie variation US 2Y embarquée)
    const cpi = listerAnnoncesDuJour('2024-04-10', 'EURUSD');
    expect(cpi.some((a) => a.type === 'CPI')).toBe(true);
    expect(cpi[0].detailMacro).toContain('US 2Y');

    // 6 juin 2024 -> BCE (visible sur EURUSD, filtrée sur USDJPY)
    expect(listerAnnoncesDuJour('2024-06-06', 'EURUSD').some((a) => a.type === 'BCE')).toBe(true);
    expect(listerAnnoncesDuJour('2024-06-06', 'USDJPY').some((a) => a.type === 'BCE')).toBe(false);

    // 16 mars 2020 -> Panique VIX Covid
    const covid = listerAnnoncesDuJour('2020-03-16', 'GBPJPY');
    expect(covid.some((a) => a.type === 'PANIQUE_VIX')).toBe(true);
  });

  it('positionne les annonces sur la bougie H1 la plus proche de l\'heure officielle', () => {
    const tDebut = Math.floor(Date.parse('2024-05-03T00:00:00Z') / 1000);
    const bougiesH1: Bougie[] = Array.from({ length: 24 }, (_, h) => ({
      time: tDebut + h * 3600,
      open: 1.07,
      high: 1.072,
      low: 1.068,
      close: 1.071,
    }));

    const marqueurs = construireAnnoncesPourBougies(bougiesH1, 'EURUSD');
    expect(marqueurs.length).toBeGreaterThan(0);
    const marqueurNfp = marqueurs.find((m) => m.annonces.some((a) => a.type === 'NFP'));
    expect(marqueurNfp).toBeDefined();
    // NFP ciblé à 13h UTC -> indexBougie = 13
    expect(marqueurNfp!.indexBougie).toBe(13);
  });
});
