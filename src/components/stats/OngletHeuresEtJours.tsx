import { useMemo, useState } from 'react'
import { calculerStatsHorairesEtJours } from '@/lib/statsHorairesHelper'
import { cn } from '@/lib/utils'
import type { TradeWithSteps } from '@/types'

interface OngletHeuresEtJoursProps {
  trades: TradeWithSteps[]
  onDemanderIA?: (question: string) => void
}

/**
 * Onglet 100 % hors-ligne affichant les heures d'ouverture les plus fréquentes (00h–23h)
 * ainsi que la répartition par jour de la semaine (Lundi à Dimanche).
 *
 * Exemple :
 * <OngletHeuresEtJours trades={trades} onDemanderIA={(q) => ouvrirChatIA(q)} />
 */
export function OngletHeuresEtJours({ trades, onDemanderIA }: OngletHeuresEtJoursProps) {
  const stats = useMemo(() => calculerStatsHorairesEtJours(trades), [trades])

  // Par défaut, sélectionne l'heure la plus fréquente pour afficher immédiatement son détail
  const [heureSelectionnee, setHeureSelectionnee] = useState<number | null>(null)
  const heureActive = useMemo(() => {
    if (heureSelectionnee !== null) return stats.parHeure[heureSelectionnee] ?? null
    return stats.heureLaPlusFrequente ?? null
  }, [heureSelectionnee, stats])

  const maxTradesHeure = useMemo(
    () => Math.max(1, ...stats.parHeure.map((h) => h.totalTrades)),
    [stats.parHeure]
  )

  if (trades.length === 0) {
    return (
      <div className="p-8 text-center text-txt3 text-sm">
        Aucun trade enregistré — ajoute des trades pour analyser tes heures d'ouverture.
      </div>
    )
  }

  return (
    <div className="p-4 md:p-6 space-y-5 bg-surface">
      {/* 1️⃣ Cartes de synthèse horaire */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-bg/50 border border-border rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-txt3 uppercase tracking-wider">Heure favorite</div>
          <div className="text-xl font-extrabold text-accent mt-1">
            {stats.heureLaPlusFrequente ? stats.heureLaPlusFrequente.label : '—'}
          </div>
          <div className="text-[11px] text-txt2 mt-0.5">
            {stats.heureLaPlusFrequente
              ? `${stats.heureLaPlusFrequente.totalTrades} trades (${stats.heureLaPlusFrequente.partPct}%)`
              : 'Aucune heure détectée'}
          </div>
        </div>

        <div className="bg-bg/50 border border-win/25 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-txt3 uppercase tracking-wider">La plus rentable</div>
          <div className="text-xl font-extrabold text-win mt-1">
            {stats.heureLaPlusRentable ? stats.heureLaPlusRentable.label : '—'}
          </div>
          <div className="text-[11px] text-txt2 mt-0.5">
            {stats.heureLaPlusRentable
              ? `${stats.heureLaPlusRentable.moyenneRR > 0 ? '+' : ''}${stats.heureLaPlusRentable.moyenneRR}R moy. · ${stats.heureLaPlusRentable.winRate}% WR`
              : 'Données insuffisantes'}
          </div>
        </div>

        <div className="bg-bg/50 border border-loss/25 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-txt3 uppercase tracking-wider">À surveiller</div>
          <div className="text-xl font-extrabold text-loss mt-1">
            {stats.heureLaPlusRisquee ? stats.heureLaPlusRisquee.label : '—'}
          </div>
          <div className="text-[11px] text-txt2 mt-0.5">
            {stats.heureLaPlusRisquee
              ? `${stats.heureLaPlusRisquee.moyenneRR > 0 ? '+' : ''}${stats.heureLaPlusRisquee.moyenneRR}R moy. · ${stats.heureLaPlusRisquee.winRate}% WR`
              : 'Pas assez de créneaux'}
          </div>
        </div>

        <div className="bg-bg/50 border border-border rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-txt3 uppercase tracking-wider">Couverture</div>
          <div className="text-xl font-extrabold text-txt mt-1">
            {stats.nbTradesAvecHeure}/{trades.length}
          </div>
          <div className="text-[11px] text-txt2 mt-0.5">
            {stats.nbTradesSansHeure > 0
              ? `${stats.nbTradesSansHeure} sans heure`
              : '100 % des trades horodatés'}
          </div>
        </div>
      </div>

      {/* 2️⃣ Histogramme interactif 24h (touchable sur mobile) */}
      <div className="bg-bg/40 border border-border rounded-xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="text-[13.5px] font-bold text-txt">🕒 Fréquence par heure d'ouverture (00h – 23h)</h4>
            <p className="text-[11px] text-txt3">
              Touche une barre pour voir le détail. Utilise `entry_time` (prioritaire) ou `backtest_context.timestamp` (UTC).
            </p>
          </div>
          {onDemanderIA && stats.nbTradesAvecHeure > 0 && (
            <button
              type="button"
              onClick={() =>
                onDemanderIA(
                  "Analyse mes heures d'ouverture les plus fréquentes : quelles heures reviennent le plus, lesquelles sont rentables et lesquelles devrais-je éviter ?"
                )
              }
              className="px-3 py-2 rounded-lg bg-gradient-to-r from-accent to-[#7c3aed] text-white text-xs font-bold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              🤖 Analyser avec l'IA
            </button>
          )}
        </div>

        {stats.nbTradesAvecHeure === 0 ? (
          <div className="py-8 text-center text-xs text-txt3">
            Aucun trade ne contient encore d'heure (`entry_time` ou contexte Backtest).
          </div>
        ) : (
          <>
            <div className="overflow-x-auto pb-1">
              <div className="flex items-end gap-1 min-w-[540px] h-40 pt-4 px-1 border-b border-border">
                {stats.parHeure.map((h) => {
                  const estActif = heureActive?.heure === h.heure
                  const hauteurPct = h.totalTrades > 0 ? Math.max(10, Math.round((h.totalTrades / maxTradesHeure) * 100)) : 0
                  const couleurBarre =
                    h.totalTrades === 0
                      ? 'bg-surface2/50'
                      : h.moyenneRR > 0 || h.winRate >= 50
                        ? 'bg-win'
                        : 'bg-loss'

                  return (
                    <button
                      key={h.heure}
                      type="button"
                      onClick={() => setHeureSelectionnee(h.heure)}
                      className={cn(
                        'flex-1 flex flex-col items-center justify-end h-full rounded-t transition-all cursor-pointer group',
                        estActif ? 'bg-accent/15 ring-1 ring-accent/50' : 'hover:bg-surface2/60'
                      )}
                      title={`${h.label} : ${h.totalTrades} trade(s) — ${h.winRate}% WR — ${h.moyenneRR}R moy.`}
                    >
                      {h.totalTrades > 0 && (
                        <span className="text-[9px] font-bold text-txt2 mb-0.5">{h.totalTrades}</span>
                      )}
                      <div
                        className={cn('w-[72%] rounded-t transition-all', couleurBarre, estActif && 'brightness-115')}
                        style={{ height: `${hauteurPct}%` }}
                      />
                      <span
                        className={cn(
                          'text-[9px] font-mono mt-1 pb-0.5',
                          estActif ? 'text-accent font-bold' : 'text-txt3'
                        )}
                      >
                        {String(h.heure).padStart(2, '0')}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Détail de l'heure sélectionnée */}
            {heureActive && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-lg bg-surface border border-border2 text-xs">
                <div className="flex items-center gap-2 font-bold text-txt">
                  <span className="px-2 py-0.5 rounded bg-accent/20 text-accent font-mono">
                    {heureActive.label} – {String((heureActive.heure + 1) % 24).padStart(2, '0')}h
                  </span>
                  <span>
                    {heureActive.totalTrades} trade{heureActive.totalTrades > 1 ? 's' : ''} ({heureActive.partPct}%)
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11.5px]">
                  <span className="text-win font-semibold">{heureActive.wins}W</span>
                  <span className="text-loss font-semibold">{heureActive.losses}L</span>
                  <span className="text-txt3">{heureActive.be}BE</span>
                  <span className={cn('font-bold', heureActive.winRate >= 50 ? 'text-win' : 'text-loss')}>
                    WR {heureActive.winRate}%
                  </span>
                  <span className="text-accent font-bold">
                    Moy. {heureActive.moyenneRR > 0 ? '+' : ''}{heureActive.moyenneRR}R
                  </span>
                  <span className="text-txt2">
                    Cumul {heureActive.sommeRR > 0 ? '+' : ''}{heureActive.sommeRR}R
                  </span>
                  {heureActive.paireDominante !== '—' && (
                    <span className="px-1.5 py-0.5 rounded bg-surface2 text-txt font-mono text-[10px]">
                      Top: {heureActive.paireDominante}
                    </span>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* 3️⃣ Tableaux : Classement des heures fréquentes + Jours de la semaine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Classement des heures les plus répétées */}
        <div className="bg-bg/40 border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex items-center justify-between">
            <h4 className="text-[13px] font-bold text-txt">🔥 Heures qui se répètent le plus</h4>
            <span className="text-[11px] text-txt3">{stats.topHeuresFrequentes.length} créneau(x)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-txt3 uppercase text-[10px]">
                  <th className="px-3 py-2 text-left">Heure</th>
                  <th className="px-3 py-2 text-left">Trades</th>
                  <th className="px-3 py-2 text-left">Part</th>
                  <th className="px-3 py-2 text-left">WR</th>
                  <th className="px-3 py-2 text-left">Avg R</th>
                  <th className="px-3 py-2 text-left">Top Paire</th>
                </tr>
              </thead>
              <tbody>
                {stats.topHeuresFrequentes.slice(0, 10).map((h) => (
                  <tr
                    key={h.heure}
                    onClick={() => setHeureSelectionnee(h.heure)}
                    className={cn(
                      'border-b border-border/60 cursor-pointer transition-colors',
                      heureActive?.heure === h.heure ? 'bg-accent/10' : 'hover:bg-surface2'
                    )}
                  >
                    <td className="px-3 py-2 font-mono font-bold text-txt">{h.label}</td>
                    <td className="px-3 py-2 text-txt2 font-semibold">{h.totalTrades}</td>
                    <td className="px-3 py-2 text-txt3">{h.partPct}%</td>
                    <td className={cn('px-3 py-2 font-semibold', h.winRate >= 50 ? 'text-win' : 'text-loss')}>
                      {h.winRate}%
                    </td>
                    <td className={cn('px-3 py-2 font-semibold', h.moyenneRR >= 0 ? 'text-accent' : 'text-loss')}>
                      {h.moyenneRR > 0 ? '+' : ''}{h.moyenneRR}R
                    </td>
                    <td className="px-3 py-2 font-mono text-txt2 text-[11px]">{h.paireDominante}</td>
                  </tr>
                ))}
                {stats.topHeuresFrequentes.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-8 text-center text-txt3">
                      Aucune donnée horaire disponible.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Performance par jour de la semaine */}
        <div className="bg-bg/40 border border-border rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-border">
            <h4 className="text-[13px] font-bold text-txt">📅 Performance par jour de la semaine</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-border text-txt3 uppercase text-[10px]">
                  <th className="px-3 py-2 text-left">Jour</th>
                  <th className="px-3 py-2 text-left">Trades</th>
                  <th className="px-3 py-2 text-left">W / L</th>
                  <th className="px-3 py-2 text-left">WR</th>
                  <th className="px-3 py-2 text-left">Avg R</th>
                  <th className="px-3 py-2 text-left">Cumul R</th>
                </tr>
              </thead>
              <tbody>
                {stats.parJour.map((j) => (
                  <tr key={j.nomJour} className="border-b border-border/60 hover:bg-surface2 transition-colors">
                    <td className="px-3 py-2 font-semibold text-txt">{j.nomJour}</td>
                    <td className="px-3 py-2 text-txt2">{j.totalTrades}</td>
                    <td className="px-3 py-2 text-txt3">
                      <span className="text-win">{j.wins}</span> / <span className="text-loss">{j.losses}</span>
                    </td>
                    <td className={cn('px-3 py-2 font-semibold', j.totalTrades === 0 ? 'text-txt3' : j.winRate >= 50 ? 'text-win' : 'text-loss')}>
                      {j.totalTrades > 0 ? `${j.winRate}%` : '—'}
                    </td>
                    <td className={cn('px-3 py-2 font-semibold', j.totalTrades === 0 ? 'text-txt3' : j.moyenneRR >= 0 ? 'text-accent' : 'text-loss')}>
                      {j.totalTrades > 0 ? `${j.moyenneRR > 0 ? '+' : ''}${j.moyenneRR}R` : '—'}
                    </td>
                    <td className={cn('px-3 py-2 font-mono', j.totalTrades === 0 ? 'text-txt3' : j.sommeRR >= 0 ? 'text-win' : 'text-loss')}>
                      {j.totalTrades > 0 ? `${j.sommeRR > 0 ? '+' : ''}${j.sommeRR}R` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
