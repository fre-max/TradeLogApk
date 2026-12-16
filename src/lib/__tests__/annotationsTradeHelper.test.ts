import { describe, it, expect, beforeEach } from 'vitest';
import {
  CONFIG_ANNOTATIONS_MANUELLES,
  extraireAnnotationsDuTrade,
  normaliserTempsAnnotationEnSecondes,
  outilIdVersTypeAnnotation,
  type AnnotationManuelleTrade,
} from '@/types/annotationTrade';
import {
  construireBacktestContextAvecAnnotations,
  exporterAnnotationsJson,
} from '@/lib/annotationsTradeHelper';
import { useBacktestStore } from '@/store/backtestStore';
import type { TradeWithSteps } from '@/types';

describe('Environnement Annotation Vérité Terrain (annotationTrade & backtestStore)', () => {
  beforeEach(() => {
    useBacktestStore.getState().reinitialiserSession();
  });

  it('normalise correctement les timestamps en secondes Unix', () => {
    expect(normaliserTempsAnnotationEnSecondes(1708934400)).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes(1708934400000)).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes('2024-02-26T08:00:00Z')).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes('')).toBe(0);
  });

  it('mappe les 4 outils graphiques vers les types métiers attendus', () => {
    expect(outilIdVersTypeAnnotation('annot-overmitigation')).toBe('overmitigation');
    expect(outilIdVersTypeAnnotation('annot-ligne-depart')).toBe('ligne_depart');
    expect(outilIdVersTypeAnnotation('annot-point-cle')).toBe('point_cle_structure');
    expect(outilIdVersTypeAnnotation('annot-aimant-tp')).toBe('aimant_tp');
    expect(outilIdVersTypeAnnotation('rectangle')).toBeNull();
    expect(Object.keys(CONFIG_ANNOTATIONS_MANUELLES)).toHaveLength(4);
  });

  it('construit le backtest_context en préservant les coordonnées existantes et extrait les annotations', () => {
    const annots: AnnotationManuelleTrade[] = [
      {
        id: 'a1',
        type: 'overmitigation',
        forme: 'rectangle',
        timeframe: '4h',
        tempsDebut: 1708800000,
        tempsFin: 1708934400,
        prixBas: 1.078,
        prixHaut: 1.086,
        creeLe: '2026-12-16T21:00:00.000Z',
      },
      {
        id: 'a2',
        type: 'ligne_depart',
        forme: 'rectangle',
        timeframe: '1h',
        tempsDebut: 1708920000,
        tempsFin: 1708930800,
        prixBas: 1.081,
        prixHaut: 1.0825,
        creeLe: '2026-12-16T21:01:00.000Z',
      },
    ];

    const contexteInitial = {
      pair: 'EURUSD',
      annee: '2024',
      timeframe: '4h',
      timestamp: 1708934400,
      prixEntree: 1.0825,
      stopLoss: 1.0805,
      takeProfit: 1.0885,
    };

    const nouveauContexte = construireBacktestContextAvecAnnotations(contexteInitial, annots);
    expect(nouveauContexte.pair).toBe('EURUSD');
    expect(nouveauContexte.prixEntree).toBe(1.0825);
    expect(nouveauContexte.annotations_manuelles).toHaveLength(2);
    expect(nouveauContexte.annotations_mise_a_jour_le).toBeDefined();

    const extraites = extraireAnnotationsDuTrade({ backtest_context: nouveauContexte });
    expect(extraites).toHaveLength(2);
    expect(extraites[0].type).toBe('overmitigation');
    expect(extraites[1].timeframe).toBe('1h');
  });

  it('gère ajout, sélection, suppression et nettoyage des annotations dans backtestStore', () => {
    const store = useBacktestStore.getState();
    const annot: AnnotationManuelleTrade = {
      id: 'annot-test-1',
      type: 'aimant_tp',
      forme: 'point_niveau',
      timeframe: '4h',
      tempsDebut: 1708900000,
      tempsFin: 1708900000,
      prixBas: 1.09,
      prixHaut: 1.09,
      creeLe: '2026-12-16T21:00:00.000Z',
    };

    store.ajouterAnnotationManuelle(annot);
    expect(useBacktestStore.getState().annotationsManuelles).toHaveLength(1);
    expect(useBacktestStore.getState().annotationSelectionneeId).toBe('annot-test-1');

    store.supprimerAnnotationManuelle('annot-test-1');
    expect(useBacktestStore.getState().annotationsManuelles).toHaveLength(0);
    expect(useBacktestStore.getState().annotationSelectionneeId).toBeNull();
  });

  it('exporte uniquement les trades annotés au format JSON propre', () => {
    const trades = [
      {
        id: 't1',
        pair: 'EURUSD',
        direction: 'long',
        result: 'win',
        rr_planned: 3.2,
        rr_realized: 3.2,
        date_backtested: '2026-12-16',
        backtest_context: {
          pair: 'EURUSD',
          timestamp: 1708934400,
          annotations_manuelles: [
            {
              id: 'a1',
              type: 'point_cle_structure',
              forme: 'point_niveau',
              timeframe: '4h',
              tempsDebut: 1708920000,
              tempsFin: 1708920000,
              prixBas: 1.079,
              prixHaut: 1.079,
              creeLe: '2026-12-16T21:00:00.000Z',
            },
          ],
        },
      },
      {
        id: 't2',
        pair: 'GBPUSD',
        direction: 'short',
        result: 'loss',
        backtest_context: { pair: 'GBPUSD', timestamp: 1708934400 },
      },
    ] as unknown as TradeWithSteps[];

    const json = JSON.parse(exporterAnnotationsJson(trades));
    expect(json.total_trades_annotes).toBe(1);
    expect(json.trades).toHaveLength(1);
    expect(json.trades[0].id).toBe('t1');
    expect(json.trades[0].annotations_manuelles[0].type).toBe('point_cle_structure');
  });
});
