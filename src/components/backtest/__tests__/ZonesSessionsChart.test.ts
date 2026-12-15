import { describe, expect, it } from 'vitest';
import {
  detecterSessionHeure,
  extraireSegmentsSessions,
} from '../ZonesSessionsChart';
import type { Bougie } from '@/lib/chartDataHelper';

/**
 * Construit une série horaire H1 propre sur N jours consécutifs (00h -> 23h EST fixe)
 */
function genererBougiesH1(dateDebutIso: string, nbJours: number): Bougie[] {
  const debutSec = Math.floor(Date.parse(`${dateDebutIso}T00:00:00Z`) / 1000);
  const resultat: Bougie[] = [];
  for (let h = 0; h < nbJours * 24; h++) {
    resultat.push({
      time: debutSec + h * 3600,
      open: 1.1,
      high: 1.102,
      low: 1.098,
      close: 1.101,
    });
  }
  return resultat;
}

describe('ZonesSessionsChart — Ouvertures Londres & New York', () => {
  it('classe exactement les heures Londres (02h–04h) et New York (07h–10h) en EST fixe', () => {
    expect(detecterSessionHeure(1)).toBeNull();
    expect(detecterSessionHeure(2)).toBe('LONDRES');
    expect(detecterSessionHeure(3)).toBe('LONDRES');
    expect(detecterSessionHeure(4)).toBe('LONDRES');
    expect(detecterSessionHeure(5)).toBeNull();
    expect(detecterSessionHeure(6)).toBeNull();
    expect(detecterSessionHeure(7)).toBe('NEW_YORK');
    expect(detecterSessionHeure(8)).toBe('NEW_YORK');
    expect(detecterSessionHeure(9)).toBe('NEW_YORK');
    expect(detecterSessionHeure(10)).toBe('NEW_YORK');
    expect(detecterSessionHeure(11)).toBeNull();
    expect(detecterSessionHeure(22)).toBeNull();
  });

  it('extrait proprement les segments Londres et New York sur 2 jours en H1', () => {
    const bougies = genererBougiesH1('2025-03-10', 2);
    const segments = extraireSegmentsSessions(bougies, 0, bougies.length - 1);

    expect(segments).toHaveLength(4);
    expect(segments[0]).toEqual({
      session: 'LONDRES',
      idxDebut: 2,
      idxFin: 4,
      dateYmd: '2025-03-10',
    });
    expect(segments[1]).toEqual({
      session: 'NEW_YORK',
      idxDebut: 7,
      idxFin: 10,
      dateYmd: '2025-03-10',
    });
    expect(segments[2]).toEqual({
      session: 'LONDRES',
      idxDebut: 26,
      idxFin: 28,
      dateYmd: '2025-03-11',
    });
    expect(segments[3]).toEqual({
      session: 'NEW_YORK',
      idxDebut: 31,
      idxFin: 34,
      dateYmd: '2025-03-11',
    });
  });

  it('respecte strictement la limite idxMax du mode Replay (aucun futur affiché)', () => {
    const bougies = genererBougiesH1('2025-03-10', 2);
    // Replay arrêté à 08h le premier jour : Londres complet + New York coupé à 08h
    const segments = extraireSegmentsSessions(bougies, 0, 8);

    expect(segments).toHaveLength(2);
    expect(segments[0]).toEqual({
      session: 'LONDRES',
      idxDebut: 2,
      idxFin: 4,
      dateYmd: '2025-03-10',
    });
    expect(segments[1]).toEqual({
      session: 'NEW_YORK',
      idxDebut: 7,
      idxFin: 8,
      dateYmd: '2025-03-10',
    });
  });
});
