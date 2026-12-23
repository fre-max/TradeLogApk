import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  flexRender,
  createColumnHelper,
  type SortingState,
} from '@tanstack/react-table'
import { useState, useEffect, useMemo } from 'react'
import { useTrades, useDeleteTrade } from '@/hooks/useTrades'
import { useUIStore, useFilterStore } from '@/store'
import { formatDate, formatRR, cn } from '@/lib/utils'
import { SkeletonTableRow } from '@/components/ui/Skeleton'
import { StatusBadge } from '@/components/trade/StatusBadge'
import { useParams, useNavigate } from 'react-router-dom'
import type { TradeWithSteps } from '@/types'
import { useBacktestStore } from '@/store/backtestStore'
import { extraireContexteReplay } from '@/lib/replayHelper'
import { useLocalDatabase } from '@/store/useLocalDatabase'
import {
  LABELS_STATUT_TRI,
  extraireAnnotationsDuTrade,
  extraireClassificationDuTrade,
} from '@/types/annotationTrade'

// ─── TradeTable ───────────────────────────────────────────
// Tableau principal des trades avec :
// - Onglets (Tableau / Calendrier / Courbe)
// - Skeleton loader pendant le chargement
// - Empty state enrichi quand 0 trades
// - Tri par colonnes
// - Adaptation dynamique des colonnes selon le sous-journal choisi

export function TradeTable() {
  const navigate = useNavigate()
  const lancerRestaurationContexte = useBacktestStore((state) => state.lancerRestaurationContexte)
  const { data: trades = [], isLoading, isError } = useTrades()
  const { mutateAsync: deleteTrade, isPending: isDeleting } = useDeleteTrade()
  const openDetail = useUIStore((state) => state.openDetail)
  const openEditTrade = useUIStore((state) => state.openEditTrade)
  const openNewTrade = useUIStore((state) => state.openNewTrade)
  const addToast = useUIStore((state) => state.addToast)
  const filterPair = useFilterStore((state) => state.filterPair)
  const filterResult = useFilterStore((state) => state.filterResult)
  const filterStrategyId = useFilterStore((state) => state.filterStrategyId)
  const filterQuality = useFilterStore((state) => state.filterQuality)
  const setFilter = useFilterStore((state) => state.setFilter)
  const updateTradeLocal = useLocalDatabase((state) => state.updateTrade)
  const [sorting, setSorting] = useState<SortingState>([])

  // On récupère le type de journal depuis les paramètres d'URL ( bias, poi, confirmation, global )
  const { type } = useParams<{ type: string }>()
  const journalType = (type || 'global') as 'global' | 'bias' | 'poi' | 'confirmation'

  // ─── Définition des colonnes ──────────────────────────────
  const col = createColumnHelper<TradeWithSteps>()

  const columns = useMemo(() => {
    // Colonnes communes à toutes les configurations de journal
    const baseCols = [
      col.accessor('created_at', {
        header: 'Ajouté le',
        cell: (info) => <span className="text-txt2">{formatDate(info.getValue())}</span>,
      }),
      col.accessor('pair', {
        header: 'Paire',
        cell: (info) => {
          const trade = info.row.original
          const cls = extraireClassificationDuTrade(trade)
          const nbZones = extraireAnnotationsDuTrade(trade).length
          return (
            <div className="flex items-center gap-1.5">
              <span className="text-txt font-medium">{info.getValue()}</span>
              {(cls.statutTri !== 'a_trier' || nbZones > 0) && (
                <span
                  className={cn(
                    'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold',
                    LABELS_STATUT_TRI[cls.statutTri].classeBadge
                  )}
                  title={`${LABELS_STATUT_TRI[cls.statutTri].court}${nbZones > 0 ? ` · ${nbZones} zone(s)` : ''}${cls.noteTri ? ` — ${cls.noteTri}` : ''}`}
                >
                  {LABELS_STATUT_TRI[cls.statutTri].icone}
                  {nbZones > 0 && <span>{nbZones}z</span>}
                </span>
              )}
            </div>
          )
        },
      }),
      col.accessor('direction', {
        header: journalType === 'bias' ? 'Biais' : 'Direction',
        cell: (info) => (
          <Badge variant={info.getValue() === 'long' ? 'long' : 'short'}>
            {info.getValue() === 'long' ? '↑ Long' : '↓ Short'}
          </Badge>
        ),
      }),
      col.display({
        id: 'note_qualite',
        header: 'Qualité',
        cell: (info) => {
          const trade = info.row.original
          const note = (trade.backtest_context?.noteQualite as 'A+' | 'A' | 'B') || null

          return (
            <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
              <select
                value={note || ''}
                onChange={(e) => {
                  const val = e.target.value as 'A+' | 'A' | 'B' | ''
                  updateTradeLocal(trade.id, {
                    backtest_context: {
                      ...(trade.backtest_context || {}),
                      noteQualite: val || undefined,
                    },
                  })
                  addToast(val ? `Trade ${trade.pair} noté ${val} !` : 'Note retirée', 'info')
                }}
                className={cn(
                  'text-[11px] font-bold px-1.5 py-0.5 rounded cursor-pointer border transition-colors outline-none',
                  note === 'A+'
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : note === 'A'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : note === 'B'
                    ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                    : 'bg-surface2 text-txt3 border-border hover:text-txt'
                )}
                title="Attribuer une note qualité à ce trade"
              >
                <option value="" className="bg-[#1e222d] text-gray-300">—</option>
                <option value="A+" className="bg-[#1e222d] text-amber-400 font-bold">⭐ A+</option>
                <option value="A" className="bg-[#1e222d] text-emerald-400 font-bold">🟢 A</option>
                <option value="B" className="bg-[#1e222d] text-indigo-400 font-bold">🔵 B</option>
              </select>
            </div>
          )
        },
      }),
    ]

    // Configuration des colonnes pour le Journal de Biais
    if (journalType === 'bias') {
      return [
        ...baseCols,
        col.accessor('steps', {
          id: 'biais_timeframe',
          header: 'UT Biais',
          cell: (info) => {
            const step = info.getValue().find((s) => s.type === 'biais')
            return <span className="text-txt2">{step?.timeframe ?? '—'}</span>
          },
        }),
        col.accessor('entry_time', {
          header: 'Début Biais',
          cell: (info) => <span className="text-txt2">{info.getValue() ? String(info.getValue()).slice(0, 5) : '—'}</span>,
        }),
        col.accessor('exit_time', {
          header: 'Fin Biais',
          cell: (info) => <span className="text-txt2">{info.getValue() ? String(info.getValue()).slice(0, 5) : '—'}</span>,
        }),
        col.accessor('result', {
          header: 'Biais Correct ?',
          cell: (info) => {
            const v = info.getValue()
            if (!v) return <span className="text-txt3">—</span>
            return <Badge variant={v}>{v === 'win' ? '✓ Oui' : v === 'loss' ? '✗ Non' : v === 'missed' ? '∅ Manqué' : '— BE'}</Badge>
          },
        }),
        col.accessor('status', {
          header: 'Statut',
          cell: (info) => {
            const statut = (info.getValue() || 'in_progress') as 'quick' | 'in_progress' | 'complete'
            return <StatusBadge status={statut} />
          },
        }),
        col.display({
          id: 'actions',
          header: 'Actions',
          cell: (info) => (
            <div className="flex gap-2">
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  openEditTrade(info.row.original)
                }}
                className="px-3 py-1.5 bg-accent text-white rounded-md text-[11.5px] font-medium hover:bg-accent/90 transition-colors"
              >
                Modifier
              </button>
            </div>
          ),
        }),
      ]
    }

    // Configuration des colonnes pour le Journal des Zones POI
    if (journalType === 'poi') {
      return [
        ...baseCols,
        col.accessor('steps', {
          id: 'poi_timeframe',
          header: 'UT POI',
          cell: (info) => {
            const step = info.getValue().find((s) => s.type === 'poi')
            return <span className="text-txt2">{step?.timeframe ?? '—'}</span>
          },
        }),
        col.accessor('steps', {
          id: 'poi_type',
          header: 'Type POI',
          cell: (info) => {
            const step = info.getValue().find((s) => s.type === 'poi')
            const fields = (step?.fields ?? {}) as Record<string, unknown>
            return <span className="text-txt2">{String(fields.zone_type || '—')}</span>
          },
        }),
        col.accessor('result', {
          header: 'Réaction ?',
          cell: (info) => {
            const v = info.getValue()
            if (!v) return <span className="text-txt3">—</span>
            return <Badge variant={v}>{v === 'win' ? '✓ Réagi' : v === 'loss' ? '✗ Cassé' : v === 'missed' ? '∅ Manqué' : '— BE'}</Badge>
          },
        }),
        col.accessor('status', {
          header: 'Statut',
          cell: (info) => {
            const statut = (info.getValue() || 'in_progress') as 'quick' | 'in_progress' | 'complete'
            return <StatusBadge status={statut} />
          },
        }),
        col.display({
          id: 'actions',
          header: 'Actions',
          cell: (info) => {
            const trade = info.row.original
            const contexte = extraireContexteReplay(trade)
            return (
              <div className="flex gap-1.5">
                {contexte && (
                  <>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        lancerRestaurationContexte({ ...contexte, ouvrirModeAnnotation: true })
                        navigate('/backtest')
                      }}
                      title="Trier et annoter les zones de ce trade pour le robot"
                      className="px-2 py-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-md text-[11.5px] font-semibold hover:bg-amber-500 hover:text-slate-950 transition-all"
                    >
                      🏷️
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        lancerRestaurationContexte(contexte)
                        navigate('/backtest')
                      }}
                      title="Rejouer ce trade dans le Backtest au moment précis"
                      className="px-2.5 py-1.5 bg-accent/20 border border-accent/40 text-accent rounded-md text-[11.5px] font-semibold hover:bg-accent hover:text-white transition-all flex items-center gap-1"
                    >
                      🔄 Rejouer
                    </button>
                  </>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    openEditTrade(trade)
                  }}
                  className="px-3 py-1.5 bg-accent text-white rounded-md text-[11.5px] font-medium hover:bg-accent/90 transition-colors"
                >
                  Modifier
                </button>
              </div>
            )
          },
        }),
      ]
    }

    // Configuration des colonnes pour le Journal des Confirmations LTF
    if (journalType === 'confirmation') {
      return [
        ...baseCols,
        col.accessor('steps', {
          id: 'setup_ltf',
          header: 'Setup LTF',
          cell: (info) => {
            const step = info.getValue().find((s) => s.type === 'entry')
            const fields = (step?.fields ?? {}) as Record<string, unknown>
            return <span className="text-txt2">{String(fields.setup || '—')}</span>
          },
        }),
        col.accessor('rr_planned', {
          header: 'R:R Prévu',
          cell: (info) => <span className="text-txt font-medium">{formatRR(info.getValue())}</span>,
        }),
        col.accessor('rr_realized', {
          header: 'R:R Réalisé',
          cell: (info) => <span className="text-txt font-medium">{formatRR(info.getValue())}</span>,
        }),
        col.accessor('result', {
          header: 'Résultat',
          cell: (info) => {
            const v = info.getValue()
            if (!v) return <span className="text-txt3">—</span>
            return <Badge variant={v}>{v === 'win' ? '✓ Win' : v === 'loss' ? '✗ Loss' : v === 'missed' ? '∅ Missed' : '— BE'}</Badge>
          },
        }),
        col.accessor('emotion', {
          header: 'Émotion',
          cell: (info) => <span className="text-txt2">{info.getValue() ?? '—'}</span>,
        }),
        col.accessor('status', {
          header: 'Statut',
          cell: (info) => {
            const statut = (info.getValue() || 'in_progress') as 'quick' | 'in_progress' | 'complete'
            return <StatusBadge status={statut} />
          },
        }),
        col.display({
          id: 'actions',
          header: 'Actions',
          cell: (info) => {
            const trade = info.row.original
            const contexte = extraireContexteReplay(trade)
            return (
              <div className="flex gap-1.5">
                {contexte && (
                  <>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        lancerRestaurationContexte({ ...contexte, ouvrirModeAnnotation: true })
                        navigate('/backtest')
                      }}
                      title="Trier et annoter les zones de ce trade pour le robot"
                      className="px-2 py-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-md text-[11.5px] font-semibold hover:bg-amber-500 hover:text-slate-950 transition-all"
                    >
                      🏷️
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        lancerRestaurationContexte(contexte)
                        navigate('/backtest')
                      }}
                      title="Rejouer ce trade dans le Backtest au moment précis"
                      className="px-2.5 py-1.5 bg-accent/20 border border-accent/40 text-accent rounded-md text-[11.5px] font-semibold hover:bg-accent hover:text-white transition-all flex items-center gap-1"
                    >
                      🔄 Rejouer
                    </button>
                  </>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    openEditTrade(trade)
                  }}
                  className="px-3 py-1.5 bg-accent text-white rounded-md text-[11.5px] font-medium hover:bg-accent/90 transition-colors"
                >
                  Modifier
                </button>
              </div>
            )
          },
        }),
      ]
    }

    // Par défaut, configuration du Journal Global (affichage classique)
    return [
      ...baseCols,
      col.accessor('steps', {
        header: 'Setup',
        cell: (info) => {
          const entryStep = info.getValue().find((s) => s.type === 'entry')
          return <span className="text-txt2">{entryStep?.title ?? '—'}</span>
        },
      }),
      col.accessor('session', {
        header: 'Session',
        cell: (info) => <span className="text-txt2">{info.getValue()}</span>,
      }),
      col.accessor('rr_realized', {
        header: 'R:R',
        cell: (info) => <span className="text-txt font-medium">{formatRR(info.getValue())}</span>,
      }),
      col.accessor('result', {
        header: 'Résultat',
        cell: (info) => {
          const v = info.getValue()
          if (!v) return <span className="text-txt3">—</span>
          return <Badge variant={v}>{v === 'win' ? '✓ Win' : v === 'loss' ? '✗ Loss' : v === 'missed' ? '∅ Missed' : '— BE'}</Badge>
        },
      }),
      col.accessor('status', {
        header: 'Statut',
        cell: (info) => {
          const statut = (info.getValue() || 'in_progress') as 'quick' | 'in_progress' | 'complete'
          return <StatusBadge status={statut} />
        },
      }),
      col.accessor('steps', {
        id: 'steps_count',
        header: 'Étapes',
        cell: (info) => (
          <div className="flex gap-1">
            {info.getValue().map((_, i) => (
              <div key={i} className="w-1.5 h-1.5 rounded-full bg-accent" />
            ))}
          </div>
        ),
      }),
      col.display({
        id: 'actions',
        header: 'Actions',
        cell: (info) => {
          const trade = info.row.original
          const contexte = extraireContexteReplay(trade)
          return (
            <div className="flex gap-1.5">
              {contexte && (
                <>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      lancerRestaurationContexte({ ...contexte, ouvrirModeAnnotation: true })
                      navigate('/backtest')
                    }}
                    title="Trier et annoter les zones de ce trade pour le robot"
                    className="px-2 py-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-md text-[11.5px] font-semibold hover:bg-amber-500 hover:text-slate-950 transition-all"
                  >
                    🏷️
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      lancerRestaurationContexte(contexte)
                      navigate('/backtest')
                    }}
                    title="Rejouer ce trade dans le Backtest au moment précis"
                    className="px-2.5 py-1.5 bg-accent/20 border border-accent/40 text-accent rounded-md text-[11.5px] font-semibold hover:bg-accent hover:text-white transition-all flex items-center gap-1"
                  >
                    🔄 Rejouer
                  </button>
                </>
              )}
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  openEditTrade(trade)
                }}
                className="px-3 py-1.5 bg-accent text-white rounded-md text-[11.5px] font-medium hover:bg-accent/90 transition-colors"
              >
                Modifier
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  if (confirm('Êtes-vous sûr de vouloir supprimer ce trade ?')) {
                    deleteTrade(trade.id)
                      .then(() => {
                        addToast('Trade supprimé avec succès', 'success')
                      })
                      .catch((err) => {
                        addToast(err.message || 'Erreur lors de la suppression', 'error')
                      })
                  }
                }}
                disabled={isDeleting}
                className="px-3 py-1.5 bg-loss/10 text-loss border border-loss/30 rounded-md text-[11.5px] font-medium hover:bg-loss/20 transition-colors disabled:opacity-50"
              >
                Supprimer
              </button>
            </div>
          )
        },
      }),
    ]
  }, [journalType, isDeleting])

  console.log('📊 [TradeTable] Rendu :', { 
    isLoading, 
    isError, 
    totalTrades: trades.length, 
    filterPair, 
    filterResult,
    journalType
  })

  // Filtrage côté client mémoïsé pour stabiliser la référence et inclure le type de journal
  const filtered = useMemo(() => {
    return trades.filter((t) => {
      // Filtre Type de Journal
      if (journalType !== 'global' && (t.journal_type || 'global') !== journalType) return false
      // Filtre Paire
      if (filterPair && t.pair !== filterPair) return false
      // Filtre Résultat
      if (filterResult && t.result !== filterResult) return false
      // Filtre Stratégie
      if (filterStrategyId && t.strategy_id !== filterStrategyId) return false
      // Filtre Qualité (A+, A, B)
      if (filterQuality) {
        const noteTrade = (t.backtest_context?.noteQualite as string) || null
        if (noteTrade !== filterQuality) return false
      }
      return true
    })
  }, [trades, filterPair, filterResult, filterStrategyId, filterQuality, journalType])

  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: {
      pagination: {
        pageSize: 25, // Limite à 25 trades par page pour le mobile et les performances
      },
    },
  })

  return (
    <div className="flex-1 overflow-auto">
      {/* Onglets */}
      <div className="flex gap-0 px-4 border-b border-border">
        {['📋 Tableau', '📅 Calendrier', '📈 Courbe'].map((tab, i) => (
          <div
            key={tab}
            className={cn(
              'px-3 py-2.5 text-[13px] cursor-pointer border-b-2 whitespace-nowrap',
              i === 0
                ? 'text-txt border-accent'
                : 'text-txt2 border-transparent hover:text-txt'
            )}
          >
            {tab}
          </div>
        ))}
      </div>

      {/* 🌟 Barre de filtre par qualité pour isoler les meilleurs trades pour le Laboratoire */}
      <div className="flex items-center gap-1.5 px-4 py-2 bg-surface2/30 border-b border-border overflow-x-auto select-none">
        <span className="text-[11px] font-bold text-txt3 mr-1 whitespace-nowrap">Filtre Qualité :</span>
        <button
          onClick={() => setFilter('filterQuality', null)}
          className={cn(
            'px-2.5 py-0.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap',
            filterQuality === null
              ? 'bg-accent text-white shadow-sm'
              : 'text-txt2 hover:text-txt hover:bg-surface2'
          )}
        >
          Tous ({trades.length})
        </button>
        <button
          onClick={() => setFilter('filterQuality', 'A+')}
          className={cn(
            'px-2.5 py-0.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1 whitespace-nowrap',
            filterQuality === 'A+'
              ? 'bg-amber-500 text-black font-black shadow-sm'
              : 'text-amber-400 hover:bg-amber-500/10'
          )}
        >
          ⭐ A+ ({trades.filter((t) => t.backtest_context?.noteQualite === 'A+').length})
        </button>
        <button
          onClick={() => setFilter('filterQuality', 'A')}
          className={cn(
            'px-2.5 py-0.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1 whitespace-nowrap',
            filterQuality === 'A'
              ? 'bg-emerald-600 text-white font-bold shadow-sm'
              : 'text-emerald-400 hover:bg-emerald-500/10'
          )}
        >
          🟢 A ({trades.filter((t) => t.backtest_context?.noteQualite === 'A').length})
        </button>
        <button
          onClick={() => setFilter('filterQuality', 'B')}
          className={cn(
            'px-2.5 py-0.5 rounded-md text-xs font-semibold transition-all flex items-center gap-1 whitespace-nowrap',
            filterQuality === 'B'
              ? 'bg-indigo-600 text-white font-bold shadow-sm'
              : 'text-indigo-400 hover:bg-indigo-500/10'
          )}
        >
          🔵 B ({trades.filter((t) => t.backtest_context?.noteQualite === 'B').length})
        </button>
      </div>

      {/* Vue Cartes Mobile (écrans < 768px) */}
      <div className="block md:hidden p-3 space-y-2.5">
        {/* Skeleton loader mobile */}
        {isLoading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="bg-surface border border-border rounded-xl p-4 animate-pulse space-y-3">
                <div className="flex justify-between">
                  <div className="h-5 w-24 bg-surface2 rounded" />
                  <div className="h-5 w-16 bg-surface2 rounded" />
                </div>
                <div className="h-8 w-full bg-surface2 rounded" />
                <div className="h-7 w-1/2 bg-surface2 rounded" />
              </div>
            ))}
          </div>
        )}

        {/* Cartes réelles sur smartphone */}
        {!isLoading && table.getRowModel().rows.map((row) => {
          const trade = row.original
          const contexte = extraireContexteReplay(trade)
          const entryStep = trade.steps?.find((s) => s.type === 'entry')
          const estLong = trade.direction === 'long'
          const estWin = trade.result === 'win'
          const estLoss = trade.result === 'loss'
          const estBE = trade.result === 'breakeven'
          const clsTri = extraireClassificationDuTrade(trade)
          const nbZones = extraireAnnotationsDuTrade(trade).length

          return (
            <div
              key={row.id}
              onClick={() => openDetail(trade)}
              className="bg-surface border border-border rounded-xl p-3.5 shadow-sm active:scale-[0.99] transition-transform space-y-2.5 cursor-pointer hover:border-accent/40"
            >
              {/* Ligne 1 : Paire, Direction, Résultat, Date */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-txt text-base tracking-tight">{trade.pair}</span>
                  {(clsTri.statutTri !== 'a_trier' || nbZones > 0) && (
                    <span
                      className={cn(
                        'inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[10px] font-bold',
                        LABELS_STATUT_TRI[clsTri.statutTri].classeBadge
                      )}
                      title={LABELS_STATUT_TRI[clsTri.statutTri].court}
                    >
                      {LABELS_STATUT_TRI[clsTri.statutTri].icone}
                      {nbZones > 0 && <span>{nbZones}z</span>}
                    </span>
                  )}
                  <span className={cn(
                    "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                    estLong ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                  )}>
                    {estLong ? '↑ Long' : '↓ Short'}
                  </span>

                  {/* Note Qualité Rapide sur Mobile */}
                  <select
                    value={(trade.backtest_context?.noteQualite as string) || ''}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const val = e.target.value as 'A+' | 'A' | 'B' | ''
                      updateTradeLocal(trade.id, {
                        backtest_context: {
                          ...(trade.backtest_context || {}),
                          noteQualite: val || undefined,
                        },
                      })
                      addToast(val ? `Noté ${val} !` : 'Note retirée', 'info')
                    }}
                    className={cn(
                      'text-[10px] font-black px-1.5 py-0.5 rounded cursor-pointer border transition-colors outline-none',
                      trade.backtest_context?.noteQualite === 'A+'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : trade.backtest_context?.noteQualite === 'A'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : trade.backtest_context?.noteQualite === 'B'
                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                        : 'bg-surface2 text-txt3 border-border'
                    )}
                  >
                    <option value="" className="bg-[#1e222d] text-gray-300">—</option>
                    <option value="A+" className="bg-[#1e222d] text-amber-400 font-bold">⭐ A+</option>
                    <option value="A" className="bg-[#1e222d] text-emerald-400 font-bold">🟢 A</option>
                    <option value="B" className="bg-[#1e222d] text-indigo-400 font-bold">🔵 B</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  {trade.result && (
                    <span className={cn(
                      "px-2 py-0.5 rounded text-[11px] font-bold",
                      estWin ? "bg-win/15 text-win" : estLoss ? "bg-loss/15 text-loss" : "bg-slate-500/20 text-slate-300"
                    )}>
                      {estWin ? '✓ Win' : estLoss ? '✗ Loss' : estBE ? '— BE' : '🟡 Missed'}
                    </span>
                  )}
                  <span className="text-txt3 text-[11px]">{formatDate(trade.created_at)}</span>
                </div>
              </div>

              {/* Ligne 2 : Setup, Session, R:R */}
              <div className="flex items-center justify-between text-xs py-1 px-2.5 bg-surface2/60 rounded-lg">
                <div className="flex items-center gap-2 text-txt2 truncate">
                  <span>{entryStep?.title || (entryStep?.fields as any)?.setup || 'Standard'}</span>
                  {trade.session && <span className="text-txt3">· {trade.session}</span>}
                </div>

                <div className="flex items-center gap-2 font-mono flex-shrink-0">
                  {trade.rr_planned != null && (
                    <span className="text-txt3 text-[11px]">Prévu: {formatRR(trade.rr_planned)}</span>
                  )}
                  {trade.rr_realized != null && (
                    <span className={cn("font-bold text-sm", trade.rr_realized > 0 ? "text-win" : "text-loss")}>
                      {formatRR(trade.rr_realized)}
                    </span>
                  )}
                </div>
              </div>

              {/* Ligne 3 : Actions rapides */}
              <div className="flex items-center justify-between pt-1 gap-2 border-t border-border/50">
                <StatusBadge status={trade.status || 'in_progress'} />

                <div className="flex items-center gap-2">
                  {contexte && (
                    <>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          lancerRestaurationContexte({ ...contexte, ouvrirModeAnnotation: true })
                          navigate('/backtest')
                        }}
                        title="Trier et annoter les zones de ce trade pour le robot"
                        className="min-h-[36px] px-3 py-1.5 bg-amber-500/20 border border-amber-500/40 text-amber-300 rounded-lg text-xs font-bold hover:bg-amber-500 hover:text-slate-950 transition-all flex items-center gap-1"
                      >
                        🏷️ Trier
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          lancerRestaurationContexte(contexte)
                          navigate('/backtest')
                        }}
                        className="px-3 py-1.5 bg-accent/20 border border-accent/40 text-accent rounded-lg text-xs font-bold hover:bg-accent hover:text-white transition-all flex items-center gap-1"
                      >
                        🔄 Rejouer
                      </button>
                    </>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation()
                      openEditTrade(trade)
                    }}
                    className="px-3 py-1.5 bg-surface2 hover:bg-surface border border-border2 text-txt2 rounded-lg text-xs font-medium transition-colors"
                  >
                    Modifier
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {/* Contenu du tableau Desktop et Tablette (écrans >= 768px) */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse min-w-[700px]">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-border">
                {hg.headers.map((header) => (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className="px-3 py-2.5 text-left text-[11.5px] font-medium text-txt3 uppercase tracking-wider cursor-pointer hover:text-txt2 whitespace-nowrap"
                  >
                    {flexRender(header.column.columnDef.header, header.getContext())}
                    {header.column.getIsSorted() === 'asc' ? ' ↑' : header.column.getIsSorted() === 'desc' ? ' ↓' : ''}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {/* Skeleton loader — 6 lignes animées */}
            {isLoading && (
              <>
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <SkeletonTableRow key={i} />
                ))}
              </>
            )}

            {/* Lignes réelles */}
            {!isLoading && table.getRowModel().rows.map((row) => (
              <tr
                key={row.id}
                onClick={() => {
                  console.log('🔍 [TradeTable] Clic ligne trade (ouverture détail) :', row.original.id)
                  openDetail(row.original)
                }}
                className="border-b border-border cursor-pointer hover:bg-surface2 transition-colors"
              >
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id} className="px-3 py-3 text-[13.5px] whitespace-nowrap">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Contrôles de pagination (accessibles sur mobile et desktop) */}
      {!isLoading && filtered.length > 0 && (
        <div className="flex flex-col sm:flex-row justify-between items-center gap-3 px-4 py-3 border-t border-border bg-surface2/10 text-xs">
          <div className="text-txt3 text-center sm:text-left">
            Affichage de{' '}
            <span className="font-semibold text-txt2">
              {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1}
            </span>{' '}
            à{' '}
            <span className="font-semibold text-txt2">
              {Math.min(
                (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
                filtered.length
              )}
            </span>{' '}
            sur <span className="font-semibold text-txt">{filtered.length}</span> trades
          </div>
          
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
              className="px-3 py-1.5 bg-surface border border-border rounded text-txt2 disabled:opacity-40 hover:text-txt transition-colors text-[11.5px] font-medium active:scale-95"
            >
              ◀ Précédent
            </button>
            <span className="text-txt3 text-xs">
              Page <span className="font-semibold text-txt2">{table.getState().pagination.pageIndex + 1}</span> sur{' '}
              <span className="font-semibold text-txt2">{table.getPageCount()}</span>
            </span>
            <button
              type="button"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
              className="px-3 py-1.5 bg-surface border border-border rounded text-txt2 disabled:opacity-40 hover:text-txt transition-colors text-[11.5px] font-medium active:scale-95"
            >
              Suivant ▶
            </button>
          </div>
        </div>
      )}

      {/* État vide (empty state) — affiché sur mobile et desktop quand aucun trade n'est trouvé */}
      {!isLoading && filtered.length === 0 && (
        <div className="py-16 px-4 flex flex-col items-center justify-center gap-4 text-center">
          {/* Illustration */}
          <div className="w-16 h-16 sm:w-20 sm:h-20 bg-surface2 rounded-2xl flex items-center justify-center text-3xl sm:text-4xl border border-border">
            📊
          </div>

          {/* Texte */}
          <div>
            <p className="text-txt font-medium text-[15px] mb-1">Aucun trade enregistré</p>
            <p className="text-txt3 text-xs sm:text-sm max-w-[280px]">
              Commencez votre journal de backtesting en ajoutant votre premier trade
            </p>
          </div>

          {/* Bouton CTA */}
          <button
            onClick={() => {
              console.log('➕ [TradeTable] Clic bouton CTA (ouverture formulaire)')
              openNewTrade()
            }}
            className="bg-accent text-white px-5 py-2.5 rounded-lg text-[13.5px] font-medium hover:bg-accent/90 transition-colors flex items-center gap-2 shadow-sm active:scale-95"
          >
            + Créer mon premier trade
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Badge ────────────────────────────────────────────────

type BadgeVariant = 'win' | 'loss' | 'breakeven' | 'missed' | 'long' | 'short'

function Badge({ variant, children }: { variant: BadgeVariant; children: React.ReactNode }) {
  const styles: Record<BadgeVariant, string> = {
    win: 'bg-win/10 text-win',
    loss: 'bg-loss/10 text-loss',
    breakeven: 'bg-be/10 text-be',
    missed: 'bg-txt3/10 text-txt3',
    long: 'bg-accent/10 text-accent',
    short: 'bg-[#f08a4f]/10 text-[#f08a4f]',
  }
  return (
    <span className={cn('inline-flex items-center px-2 py-0.5 rounded text-[11.5px] font-medium', styles[variant])}>
      {children}
    </span>
  )
}
