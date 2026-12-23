import { normaliserTempsAnnotationEnSecondes, extraireClassificationDuTrade } from '@/types/annotationTrade'
import type { ReasonCatalogItem, TradeWithSteps } from '@/types'

// ─── Types pour les statistiques horaires et journalières ─────────────────────

export interface HeureOuvertureExtraite {
  heure: number
  minute: number
  source: 'entry_time' | 'timestamp'
}

export interface StatHeure {
  heure: number
  label: string           // Ex: "08h"
  totalTrades: number
  wins: number
  losses: number
  be: number
  winRate: number         // 0 à 100
  moyenneRR: number       // moyenne des R:R réalisés
  sommeRR: number         // cumul des R:R réalisés
  partPct: number         // part des trades avec heure (0 à 100)
  paireDominante: string  // Paire la plus tradée à cette heure
}

export interface StatJour {
  ordre: number           // 0 = Lundi ... 6 = Dimanche
  nomJour: string
  nomCourt: string
  totalTrades: number
  wins: number
  losses: number
  be: number
  winRate: number
  moyenneRR: number
  sommeRR: number
}

export interface ResultatStatsHorairesEtJours {
  parHeure: StatHeure[]
  topHeuresFrequentes: StatHeure[]
  heureLaPlusFrequente: StatHeure | null
  heureLaPlusRentable: StatHeure | null
  heureLaPlusRisquee: StatHeure | null
  parJour: StatJour[]
  nbTradesAvecHeure: number
  nbTradesSansHeure: number
}

// Ordre naturel d'affichage (Lundi à Dimanche) et mapping depuis Date.getUTCDay()
const NOMS_JOURS_UTC = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const NOMS_COURTS_UTC = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
const ORDRE_SEMAINE_UTC = [1, 2, 3, 4, 5, 6, 0]

/**
 * Extrait l'heure exacte d'ouverture d'un trade.
 * Priorité à `entry_time` (heure saisie par le trader), puis secours sur `backtest_context.timestamp` (UTC).
 *
 * Exemple :
 * extraireHeureOuverture({ entry_time: '08:30', ... }) // { heure: 8, minute: 30, source: 'entry_time' }
 */
export function extraireHeureOuverture(trade: Partial<TradeWithSteps> | null | undefined): HeureOuvertureExtraite | null {
  if (!trade) return null

  // 1️⃣ Tentative via le champ texte entry_time ("08:30", "14:15:00", "9:05")
  if (typeof trade.entry_time === 'string' && trade.entry_time.trim().length > 0) {
    const match = trade.entry_time.trim().match(/^(\d{1,2}):(\d{2})/)
    if (match) {
      const heure = Number(match[1])
      const minute = Number(match[2])
      if (heure >= 0 && heure <= 23 && minute >= 0 && minute <= 59) {
        return { heure, minute, source: 'entry_time' }
      }
    }
  }

  // 2️⃣ Secours via le timestamp Unix stocké dans backtest_context
  const ts = normaliserTempsAnnotationEnSecondes(trade.backtest_context?.timestamp)
  if (ts > 0) {
    const date = new Date(ts * 1000)
    if (!isNaN(date.getTime())) {
      return {
        heure: date.getUTCHours(),
        minute: date.getUTCMinutes(),
        source: 'timestamp',
      }
    }
  }

  return null
}

/**
 * Extrait le jour de la semaine d'un trade à partir de `date_backtested` (prioritaire)
 * ou de `backtest_context.timestamp` en secours.
 *
 * Exemple :
 * extraireJourSemaine({ date_backtested: '2024-05-14' }) // { indexJour: 2, nomJour: 'Mardi' }
 */
export function extraireJourSemaine(
  trade: Partial<TradeWithSteps> | null | undefined
): { indexJour: number; nomJour: string } | null {
  if (!trade) return null

  // 1️⃣ Priorité à la date du trade (midday UTC pour éviter tout décalage de fuseau)
  if (typeof trade.date_backtested === 'string' && trade.date_backtested.trim().length > 0) {
    const datePart = trade.date_backtested.trim().split('T')[0]
    if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
      const ms = Date.parse(`${datePart}T12:00:00Z`)
      if (!isNaN(ms)) {
        const indexJour = new Date(ms).getUTCDay()
        return { indexJour, nomJour: NOMS_JOURS_UTC[indexJour] }
      }
    }
  }

  // 2️⃣ Secours via backtest_context.timestamp
  const ts = normaliserTempsAnnotationEnSecondes(trade.backtest_context?.timestamp)
  if (ts > 0) {
    const date = new Date(ts * 1000)
    if (!isNaN(date.getTime())) {
      const indexJour = date.getUTCDay()
      return { indexJour, nomJour: NOMS_JOURS_UTC[indexJour] }
    }
  }

  return null
}

/**
 * Calcule de façon exacte la répartition des trades sur les 24 heures d'ouverture (00h-23h)
 * et sur les 7 jours de la semaine (Lundi à Dimanche).
 *
 * Exemple :
 * const stats = calculerStatsHorairesEtJours(trades)
 * console.log(stats.heureLaPlusFrequente?.label) // "08h"
 */
export function calculerStatsHorairesEtJours(trades: TradeWithSteps[]): ResultatStatsHorairesEtJours {
  // Initialisation des 24 tranches horaires
  const accumulateursHeures = Array.from({ length: 24 }, (_, heure) => ({
    heure,
    totalTrades: 0,
    wins: 0,
    losses: 0,
    be: 0,
    sommeRR: 0,
    nbRR: 0,
    compteurPaires: new Map<string, number>(),
  }))

  // Initialisation des 7 jours de la semaine (indexés par getUTCDay)
  const accumulateursJours = Array.from({ length: 7 }, (_, indexJour) => ({
    indexJour,
    totalTrades: 0,
    wins: 0,
    losses: 0,
    be: 0,
    sommeRR: 0,
    nbRR: 0,
  }))

  let nbTradesAvecHeure = 0
  let nbTradesSansHeure = 0

  for (const trade of trades) {
    const rrVal = trade.rr_realized != null && Number.isFinite(Number(trade.rr_realized))
      ? Number(trade.rr_realized)
      : null

    // 1️⃣ Accumulation par heure d'ouverture
    const infoHeure = extraireHeureOuverture(trade)
    if (infoHeure) {
      nbTradesAvecHeure++
      const acc = accumulateursHeures[infoHeure.heure]
      acc.totalTrades++
      if (trade.result === 'win') acc.wins++
      else if (trade.result === 'loss') acc.losses++
      else if (trade.result === 'breakeven') acc.be++

      if (rrVal !== null) {
        acc.sommeRR += rrVal
        acc.nbRR++
      }

      const paire = String(trade.pair || 'INCONNU').toUpperCase()
      acc.compteurPaires.set(paire, (acc.compteurPaires.get(paire) ?? 0) + 1)
    } else {
      nbTradesSansHeure++
    }

    // 2️⃣ Accumulation par jour de la semaine
    const infoJour = extraireJourSemaine(trade)
    if (infoJour) {
      const accJ = accumulateursJours[infoJour.indexJour]
      accJ.totalTrades++
      if (trade.result === 'win') accJ.wins++
      else if (trade.result === 'loss') accJ.losses++
      else if (trade.result === 'breakeven') accJ.be++

      if (rrVal !== null) {
        accJ.sommeRR += rrVal
        accJ.nbRR++
      }
    }
  }

  // Finalisation des 24 heures
  const parHeure: StatHeure[] = accumulateursHeures.map((acc) => {
    let paireDominante = '—'
    let maxP = 0
    for (const [p, count] of acc.compteurPaires.entries()) {
      if (count > maxP) {
        maxP = count
        paireDominante = p
      }
    }

    const winRate = acc.totalTrades > 0 ? Math.round((acc.wins / acc.totalTrades) * 100) : 0
    const moyenneRR = acc.nbRR > 0 ? parseFloat((acc.sommeRR / acc.nbRR).toFixed(2)) : 0
    const sommeRR = parseFloat(acc.sommeRR.toFixed(2))
    const partPct = nbTradesAvecHeure > 0
      ? parseFloat(((acc.totalTrades / nbTradesAvecHeure) * 100).toFixed(1))
      : 0

    return {
      heure: acc.heure,
      label: `${String(acc.heure).padStart(2, '0')}h`,
      totalTrades: acc.totalTrades,
      wins: acc.wins,
      losses: acc.losses,
      be: acc.be,
      winRate,
      moyenneRR,
      sommeRR,
      partPct,
      paireDominante,
    }
  })

  // Heures actives triées par fréquence puis par performance
  const topHeuresFrequentes = parHeure
    .filter((h) => h.totalTrades > 0)
    .sort((a, b) => b.totalTrades - a.totalTrades || b.moyenneRR - a.moyenneRR)

  const heureLaPlusFrequente = topHeuresFrequentes[0] ?? null

  // Pour la rentabilité / le risque, on privilégie les heures avec >= 2 trades pour éviter le bruit
  const heuresSignificatives = topHeuresFrequentes.filter((h) => h.totalTrades >= 2)
  const poolRentabilite = heuresSignificatives.length > 0 ? heuresSignificatives : topHeuresFrequentes

  const heureLaPlusRentable =
    poolRentabilite.length > 0
      ? [...poolRentabilite].sort((a, b) => b.moyenneRR - a.moyenneRR || b.winRate - a.winRate)[0]
      : null

  const candidatesRisque =
    heuresSignificatives.length >= 2
      ? heuresSignificatives
      : poolRentabilite.length >= 2
        ? poolRentabilite
        : []

  const pire =
    candidatesRisque.length > 0
      ? [...candidatesRisque].sort((a, b) => a.moyenneRR - b.moyenneRR || a.winRate - b.winRate)[0]
      : null

  const heureLaPlusRisquee =
    pire && heureLaPlusRentable && pire.heure !== heureLaPlusRentable.heure ? pire : null

  // Finalisation des 7 jours dans l'ordre Lundi -> Dimanche
  const parJour: StatJour[] = ORDRE_SEMAINE_UTC.map((indexUtc, ordre) => {
    const acc = accumulateursJours[indexUtc]
    const winRate = acc.totalTrades > 0 ? Math.round((acc.wins / acc.totalTrades) * 100) : 0
    const moyenneRR = acc.nbRR > 0 ? parseFloat((acc.sommeRR / acc.nbRR).toFixed(2)) : 0
    return {
      ordre,
      nomJour: NOMS_JOURS_UTC[indexUtc],
      nomCourt: NOMS_COURTS_UTC[indexUtc],
      totalTrades: acc.totalTrades,
      wins: acc.wins,
      losses: acc.losses,
      be: acc.be,
      winRate,
      moyenneRR,
      sommeRR: parseFloat(acc.sommeRR.toFixed(2)),
    }
  })

  return {
    parHeure,
    topHeuresFrequentes,
    heureLaPlusFrequente,
    heureLaPlusRentable,
    heureLaPlusRisquee,
    parJour,
    nbTradesAvecHeure,
    nbTradesSansHeure,
  }
}

// Helper interne pour regrouper les trades par clé et produire un résumé compact pour l'IA
function grouperPourIA(trades: TradeWithSteps[], getKey: (t: TradeWithSteps) => string) {
  const map = new Map<string, { n: number; wins: number; losses: number; be: number; rrSum: number; rrCount: number }>()

  for (const t of trades) {
    const cle = getKey(t)
    const exist = map.get(cle) ?? { n: 0, wins: 0, losses: 0, be: 0, rrSum: 0, rrCount: 0 }
    exist.n++
    if (t.result === 'win') exist.wins++
    else if (t.result === 'loss') exist.losses++
    else if (t.result === 'breakeven') exist.be++
    if (t.rr_realized != null && Number.isFinite(Number(t.rr_realized))) {
      exist.rrSum += Number(t.rr_realized)
      exist.rrCount++
    }
    map.set(cle, exist)
  }

  return Array.from(map.entries())
    .map(([nom, d]) => ({
      nom,
      n: d.n,
      wins: d.wins,
      losses: d.losses,
      be: d.be,
      winRate: d.n > 0 ? Math.round((d.wins / d.n) * 100) : 0,
      avgRR: d.rrCount > 0 ? parseFloat((d.rrSum / d.rrCount).toFixed(2)) : 0,
      sumRR: parseFloat(d.rrSum.toFixed(2)),
    }))
    .sort((a, b) => b.n - a.n)
}

/**
 * Construit un résumé JSON exact et ultra-léger (SANS images base64) des statistiques
 * et des trades récents, prêt à être transmis à Gemini pour répondre aux questions libres.
 *
 * Exemple :
 * const ctx = construireContexteStatsPourIA(trades, catalogItems)
 * console.log(ctx.top_heures_frequentes)
 */
export function construireContexteStatsPourIA(
  trades: TradeWithSteps[],
  catalogItems: ReasonCatalogItem[] = []
) {
  const horaires = calculerStatsHorairesEtJours(trades)
  const wins = trades.filter((t) => t.result === 'win').length
  const losses = trades.filter((t) => t.result === 'loss').length
  const be = trades.filter((t) => t.result === 'breakeven').length
  const missed = trades.filter((t) => t.result === 'missed').length

  const tradesAvecRR = trades.filter((t) => t.rr_realized != null && Number.isFinite(Number(t.rr_realized)))
  const sommeRR = tradesAvecRR.reduce((acc, t) => acc + Number(t.rr_realized), 0)
  const expectancy = tradesAvecRR.length > 0 ? parseFloat((sommeRR / tradesAvecRR.length).toFixed(2)) : 0

  // Map rapide des titres du catalogue pour éviter des recherches O(N) répétées
  const titresCatalogue = new Map<string, string>()
  for (const item of catalogItems) {
    titresCatalogue.set(item.id, item.title)
  }

  // Tri des trades par date décroissante et limitation à 250 entrées compactes (0 image)
  const tradesTries = [...trades].sort(
    (a, b) => new Date(b.date_backtested || b.created_at).getTime() - new Date(a.date_backtested || a.created_at).getTime()
  )

  const tradesCompacts = tradesTries.slice(0, 250).map((t) => {
    const heureInfo = extraireHeureOuverture(t)
    const jourInfo = extraireJourSemaine(t)
    const entryStep = t.steps?.find((s) => s.type === 'entry')
    const cls = extraireClassificationDuTrade(t)

    // Extraction légère des noms de raisons associées au trade (si présentes)
    const raisons: string[] = []
    if (Array.isArray(t.reasons)) {
      for (const r of t.reasons) {
        const titre = titresCatalogue.get(r.reason_id)
        if (titre) raisons.push(r.variant_name ? `${titre}(${r.variant_name})` : titre)
      }
    }

    return {
      date: t.date_backtested || String(t.created_at || '').slice(0, 10),
      jour: jourInfo?.nomJour ?? null,
      heure: heureInfo
        ? `${String(heureInfo.heure).padStart(2, '0')}:${String(heureInfo.minute).padStart(2, '0')}`
        : null,
      pair: t.pair,
      dir: t.direction,
      tf: t.backtest_context?.timeframe || entryStep?.timeframe || null,
      session: t.session || null,
      res: t.result || null,
      rrP: t.rr_planned ?? null,
      rrR: t.rr_realized ?? null,
      emo: t.emotion || null,
      setup: entryStep?.title || null,
      tri: cls.statutTri !== 'a_trier' ? cls.statutTri : null,
      noteTri: cls.noteTri || null,
      raisons: raisons.length > 0 ? raisons.slice(0, 6) : undefined,
    }
  })

  return {
    total_trades: trades.length,
    nb_trades_detailles_inclus: tradesCompacts.length,
    globales: {
      wins,
      losses,
      be,
      missed,
      winRate: trades.length > 0 ? Math.round((wins / trades.length) * 100) : 0,
      expectancy,
      sommeRR: parseFloat(sommeRR.toFixed(2)),
    },
    couverture_horaire: {
      avec_heure: horaires.nbTradesAvecHeure,
      sans_heure: horaires.nbTradesSansHeure,
    },
    top_heures_frequentes: horaires.topHeuresFrequentes.map((h) => ({
      heure: h.label,
      n: h.totalTrades,
      partPct: h.partPct,
      wins: h.wins,
      losses: h.losses,
      be: h.be,
      winRate: h.winRate,
      avgRR: h.moyenneRR,
      sumRR: h.sommeRR,
      paireDominante: h.paireDominante,
    })),
    par_jour_semaine: horaires.parJour
      .filter((j) => j.totalTrades > 0)
      .map((j) => ({
        jour: j.nomJour,
        n: j.totalTrades,
        wins: j.wins,
        losses: j.losses,
        winRate: j.winRate,
        avgRR: j.moyenneRR,
        sumRR: j.sommeRR,
      })),
    par_paire: grouperPourIA(trades, (t) => t.pair || 'Non défini'),
    par_session: grouperPourIA(trades, (t) => t.session || 'Non défini'),
    par_direction: grouperPourIA(trades, (t) => t.direction || 'Non défini'),
    par_emotion: grouperPourIA(trades, (t) => t.emotion || 'Non défini'),
    par_setup: grouperPourIA(trades, (t) => {
      const entryStep = t.steps?.find((s) => s.type === 'entry')
      return entryStep?.title ?? 'Non défini'
    }),
    par_statut_tri: grouperPourIA(trades, (t) => extraireClassificationDuTrade(t).statutTri),
    trades_recents: tradesCompacts,
  }
}
