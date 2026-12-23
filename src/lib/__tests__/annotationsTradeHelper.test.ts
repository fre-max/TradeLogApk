import { describe, it, expect, beforeEach } from 'vitest';
import {
  CONFIG_ANNOTATIONS_MANUELLES,
  extraireAnnotationsDuTrade,
  extraireClassificationDuTrade,
  normaliserTempsAnnotationEnSecondes,
  outilIdVersTypeAnnotation,
  type AnnotationManuelleTrade,
  type ClassificationTradeBot,
} from '@/types/annotationTrade';
import {
  construireBacktestContextAvecAnnotations,
  exporterAnnotationsJson,
} from '@/lib/annotationsTradeHelper';
import { useBacktestStore } from '@/store/backtestStore';
import type { TradeWithSteps } from '@/types';

describe('Atelier de Tri & Annotation Vérité Terrain (annotationTrade & backtestStore)', () => {
  beforeEach(() => {
    useBacktestStore.getState().reinitialiserSession();
  });

  it('normalise correctement les timestamps en secondes Unix', () => {
    expect(normaliserTempsAnnotationEnSecondes(1708934400)).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes(1708934400000)).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes('2024-02-26T08:00:00Z')).toBe(1708934400);
    expect(normaliserTempsAnnotationEnSecondes('')).toBe(0);
  });

  it('mappe les 6 outils graphiques anatomiques vers les types métiers attendus', () => {
    expect(outilIdVersTypeAnnotation('annot-avant-depart')).toBe('avant_depart');
    expect(outilIdVersTypeAnnotation('annot-overmitigation')).toBe('overmitigation');
    expect(outilIdVersTypeAnnotation('annot-ligne-depart')).toBe('ligne_depart');
    expect(outilIdVersTypeAnnotation('annot-sprint-depart')).toBe('sprint_depart');
    expect(outilIdVersTypeAnnotation('annot-point-cle')).toBe('point_cle_structure');
    expect(outilIdVersTypeAnnotation('annot-aimant-tp')).toBe('aimant_tp');
    expect(outilIdVersTypeAnnotation('rectangle')).toBeNull();
    expect(Object.keys(CONFIG_ANNOTATIONS_MANUELLES)).toHaveLength(6);
  });

  it('construit le backtest_context avec zones, classification et secours pour un trade manuel', () => {
    const annots: AnnotationManuelleTrade[] = [
      {
        id: 'a0',
        type: 'avant_depart',
        forme: 'rectangle',
        timeframe: '4h',
        tempsDebut: 1708780000,
        tempsFin: 1708800000,
        prixBas: 1.077,
        prixHaut: 1.08,
        note: 'Purge asiatique',
        creeLe: '2026-12-21T03:00:00.000Z',
      },
      {
        id: 'a1',
        type: 'overmitigation',
        forme: 'rectangle',
        timeframe: '4h',
        tempsDebut: 1708800000,
        tempsFin: 1708934400,
        prixBas: 1.078,
        prixHaut: 1.086,
        creeLe: '2026-12-21T03:01:00.000Z',
      },
      {
        id: 'a2',
        type: 'sprint_depart',
        forme: 'rectangle',
        timeframe: '1h',
        tempsDebut: 1708930800,
        tempsFin: 1708934400,
        prixBas: 1.0815,
        prixHaut: 1.084,
        creeLe: '2026-12-21T03:02:00.000Z',
      },
    ];

    const classification: ClassificationTradeBot = {
      statutTri: 'retenu_autoroute',
      qualiteSetup: 'A+',
      noteTri: 'Cas d école H4->H1',
      modifieLe: '2026-12-21T03:05:00.000Z',
    };

    const contexteSecours = {
      pair: 'EURUSD',
      annee: '2024',
      timeframe: '1h',
      timestamp: 1708934400,
      position: {
        direction: 'long' as const,
        prixEntree: 1.0825,
        stopLoss: 1.0805,
        takeProfit: 1.0885,
      },
    };

    // Simule un ancien trade manuel du Journal sans backtest_context initial
    const nouveauContexte = construireBacktestContextAvecAnnotations(
      null,
      annots,
      classification,
      contexteSecours
    );
    expect(nouveauContexte.pair).toBe('EURUSD');
    expect(nouveauContexte.prixEntree).toBe(1.0825);
    expect(nouveauContexte.stopLoss).toBe(1.0805);
    expect(nouveauContexte.takeProfit).toBe(1.0885);
    expect(nouveauContexte.annotations_manuelles).toHaveLength(3);
    expect(nouveauContexte.annotations_mise_a_jour_le).toBeDefined();

    const extraites = extraireAnnotationsDuTrade({ backtest_context: nouveauContexte });
    expect(extraites).toHaveLength(3);
    expect(extraites[0].type).toBe('avant_depart');
    expect(extraites[0].note).toBe('Purge asiatique');
    expect(extraites[2].type).toBe('sprint_depart');

    const clsExtraite = extraireClassificationDuTrade({ backtest_context: nouveauContexte });
    expect(clsExtraite.statutTri).toBe('retenu_autoroute');
    expect(clsExtraite.qualiteSetup).toBe('A+');
    expect(clsExtraite.noteTri).toBe('Cas d école H4->H1');
  });

  it('gère ajout, édition de note, sélection et suppression des annotations dans backtestStore', () => {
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
      creeLe: '2026-12-21T03:00:00.000Z',
    };

    store.ajouterAnnotationManuelle(annot);
    expect(useBacktestStore.getState().annotationsManuelles).toHaveLength(1);
    expect(useBacktestStore.getState().annotationSelectionneeId).toBe('annot-test-1');

    store.modifierNoteAnnotationManuelle('annot-test-1', 'Fin autoroute D1');
    expect(useBacktestStore.getState().annotationsManuelles[0].note).toBe('Fin autoroute D1');

    store.modifierNoteAnnotationManuelle('annot-test-1', '   ');
    expect(useBacktestStore.getState().annotationsManuelles[0].note).toBeUndefined();

    // Vérifie le réajustement tactile de géométrie (même si les coins sont croisés)
    store.modifierAnnotationManuelle('annot-test-1', {
      tempsDebut: 1708950000,
      tempsFin: 1708900000,
      prixBas: 1.095,
      prixHaut: 1.085,
      note: 'Ajusté au doigt',
    });
    const maj = useBacktestStore.getState().annotationsManuelles[0];
    expect(maj.tempsDebut).toBe(1708900000);
    expect(maj.tempsFin).toBe(1708950000);
    expect(maj.prixBas).toBe(1.085);
    expect(maj.prixHaut).toBe(1.095);
    expect(maj.note).toBe('Ajusté au doigt');

    store.supprimerAnnotationManuelle('annot-test-1');
    expect(useBacktestStore.getState().annotationsManuelles).toHaveLength(0);
    expect(useBacktestStore.getState().annotationSelectionneeId).toBeNull();
  });

  it('retourne a_trier par défaut si aucune classification n est enregistrée', () => {
    expect(extraireClassificationDuTrade(null).statutTri).toBe('a_trier');
    expect(extraireClassificationDuTrade({ backtest_context: {} }).statutTri).toBe('a_trier');
    expect(
      extraireClassificationDuTrade({
        backtest_context: {
          annotations_manuelles: [
            {
              id: 'a1',
              type: 'ligne_depart',
              forme: 'rectangle',
              timeframe: '1h',
              tempsDebut: 1708920000,
              tempsFin: 1708930800,
              prixBas: 1.081,
              prixHaut: 1.082,
              creeLe: '2026-12-21T03:00:00.000Z',
            },
          ],
        },
      }).statutTri
    ).toBe('a_trier');
  });

  it('exporte les trades classifiés et/ou annotés avec un résumé complet en JSON', () => {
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
          classification_bot: {
            statutTri: 'retenu_autoroute',
            qualiteSetup: 'A+',
            noteTri: 'Propre',
            modifieLe: '2026-12-21T03:00:00.000Z',
          },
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
        date_backtested: '2026-12-17',
        backtest_context: {
          pair: 'GBPUSD',
          timestamp: 1708934400,
          classification_bot: {
            statutTri: 'exclu_hors_setup',
            noteTri: 'News CPI',
            modifieLe: '2026-12-21T03:01:00.000Z',
          },
        },
      },
      {
        id: 't3',
        pair: 'USDJPY',
        direction: 'long',
        result: 'win',
        backtest_context: { pair: 'USDJPY', timestamp: 1708934400 },
      },
    ] as unknown as TradeWithSteps[];

    const json = JSON.parse(exporterAnnotationsJson(trades));
    expect(json.format).toBe('tradelog_tri_et_annotations_verite_terrain_v2');
    expect(json.total_trades_annotes).toBe(2);
    expect(json.resume).toEqual({
      total_trades_traites: 2,
      nb_retenus_autoroute: 1,
      nb_cas_limites: 0,
      nb_exclus: 1,
      nb_avec_zones_tracees: 1,
    });
    expect(json.trades).toHaveLength(2);
    expect(json.trades[0].id).toBe('t1');
    expect(json.trades[0].classification_bot.statutTri).toBe('retenu_autoroute');
    expect(json.trades[1].id).toBe('t2');
    expect(json.trades[1].classification_bot.statutTri).toBe('exclu_hors_setup');
  });
});
