import { describe, it, expect } from 'vitest'
import {
  calculerStatsHorairesEtJours,
  construireContexteStatsPourIA,
  extraireHeureOuverture,
  extraireJourSemaine,
} from '@/lib/statsHorairesHelper'
import type { ReasonCatalogItem, TradeWithSteps } from '@/types'

function creerTrade(overrides: Partial<TradeWithSteps> = {}): TradeWithSteps {
  return {
    id: overrides.id ?? 't-1',
    user_id: 'u-1',
    pair: 'EURUSD',
    direction: 'long',
    session: 'London',
    date_backtested: '2024-05-14', // Mardi
    entry_time: '08:30',
    exit_time: '11:00',
    result: 'win',
    rr_planned: 2,
    rr_realized: 2,
    exit_type: 'tp',
    emotion: 'Calme',
    status: 'complete',
    created_at: '2024-05-14T08:30:00Z',
    updated_at: '2024-05-14T11:00:00Z',
    steps: [],
    images: [],
    reasons: [],
    ...overrides,
  } as TradeWithSteps
}

describe('statsHorairesHelper — Heures d ouverture, jours et contexte IA', () => {
  it('extrait l heure depuis entry_time en priorité puis depuis backtest_context.timestamp en secours', () => {
    expect(extraireHeureOuverture({ entry_time: '08:30' })).toEqual({
      heure: 8,
      minute: 30,
      source: 'entry_time',
    })

    expect(extraireHeureOuverture({ entry_time: '14:15:00' })).toEqual({
      heure: 14,
      minute: 15,
      source: 'entry_time',
    })

    // 2024-02-26T08:00:00Z -> 1708934400
    expect(
      extraireHeureOuverture({
        entry_time: null,
        backtest_context: { timestamp: 1708934400 },
      })
    ).toEqual({
      heure: 8,
      minute: 0,
      source: 'timestamp',
    })

    expect(extraireHeureOuverture({ entry_time: null, backtest_context: null })).toBeNull()
  })

  it('extrait le jour de la semaine depuis date_backtested', () => {
    expect(extraireJourSemaine({ date_backtested: '2024-05-14' })).toEqual({
      indexJour: 2,
      nomJour: 'Mardi',
    })
    expect(extraireJourSemaine({ date_backtested: '2024-05-17' })).toEqual({
      indexJour: 5,
      nomJour: 'Vendredi',
    })
  })

  it('calcule correctement les heures les plus fréquentes, rentables, risquées et la couverture', () => {
    const trades: TradeWithSteps[] = [
      creerTrade({ id: '1', entry_time: '08:15', pair: 'EURUSD', result: 'win', rr_realized: 3, date_backtested: '2024-05-14' }),
      creerTrade({ id: '2', entry_time: '08:45', pair: 'EURUSD', result: 'win', rr_realized: 2, date_backtested: '2024-05-15' }),
      creerTrade({ id: '3', entry_time: '08:05', pair: 'GBPUSD', result: 'loss', rr_realized: -1, date_backtested: '2024-05-15' }),
      creerTrade({ id: '4', entry_time: '15:10', pair: 'XAUUSD', result: 'loss', rr_realized: -1, date_backtested: '2024-05-17' }),
      creerTrade({ id: '5', entry_time: '15:40', pair: 'XAUUSD', result: 'loss', rr_realized: -1, date_backtested: '2024-05-17' }),
      creerTrade({ id: '6', entry_time: null, backtest_context: null, result: 'breakeven', rr_realized: 0 }),
    ]

    const stats = calculerStatsHorairesEtJours(trades)
    expect(stats.nbTradesAvecHeure).toBe(5)
    expect(stats.nbTradesSansHeure).toBe(1)
    expect(stats.heureLaPlusFrequente?.label).toBe('08h')
    expect(stats.heureLaPlusFrequente?.totalTrades).toBe(3)
    expect(stats.heureLaPlusFrequente?.paireDominante).toBe('EURUSD')
    expect(stats.heureLaPlusFrequente?.partPct).toBe(60)
    expect(stats.heureLaPlusRentable?.label).toBe('08h')
    expect(stats.heureLaPlusRentable?.moyenneRR).toBe(1.33)
    expect(stats.heureLaPlusRisquee?.label).toBe('15h')
    expect(stats.heureLaPlusRisquee?.moyenneRR).toBe(-1)

    const mercredi = stats.parJour.find((j) => j.nomJour === 'Mercredi')
    expect(mercredi?.totalTrades).toBe(2)
  })

  it('construit un contexte JSON compact pour l IA sans images base64', () => {
    const trades: TradeWithSteps[] = [
      creerTrade({
        id: 't1',
        entry_time: '09:05',
        images: [{ id: 'i1', url: 'data:image/png;base64,AAAABBBB', source: 'upload', phase: 'avant' } as any],
        reasons: [{ reason_id: 'r1', variant_name: 'H4' } as any],
        backtest_context: {
          timestamp: 1708934400,
          classification_bot: { statutTri: 'retenu_autoroute', noteTri: 'Cas propre', modifieLe: '2026-12-21T00:00:00Z' },
        },
      }),
    ]
    const catalog = [{ id: 'r1', title: 'Overmitigation' }] as ReasonCatalogItem[]

    const ctx = construireContexteStatsPourIA(trades, catalog)
    expect(ctx.total_trades).toBe(1)
    expect(ctx.globales.wins).toBe(1)
    expect(ctx.top_heures_frequentes[0].heure).toBe('09h')
    expect(ctx.trades_recents[0].tri).toBe('retenu_autoroute')
    expect(ctx.trades_recents[0].raisons).toEqual(['Overmitigation(H4)'])
    expect(JSON.stringify(ctx)).not.toContain('data:image')
  })
})
