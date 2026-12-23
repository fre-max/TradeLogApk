import type { Bougie } from '@/lib/chartDataHelper'
import { normaliserTempsAnnotationEnSecondes } from '@/types/annotationTrade'

export interface OptionsCloturesHoraires {
  activer00h?: boolean
  activer16h?: boolean
  activer20h?: boolean
  decalageUtcHeures?: number // Ex: 0 = UTC, 1 = CET, 2 = CEST, -4/-5 = New York
  afficherColonneVerticale?: boolean
  afficherEncadrementBougie?: boolean
  afficherBadgeHeure?: boolean
  chartTimeframe?: string
}

export interface BougieClotureHoraire {
  index: number
  tempsOuverture: number
  tempsCloture: number
  heureCloture: number
  labelHeure: string
  high: number
  low: number
  open: number
  close: number
  couleur: string
  couleurFond: string
}

export interface ResultatCloturesHoraires {
  bougiesMarquees: BougieClotureHoraire[]
  totalDetectees: number
  decalageUtcHeures: number
  dureeBougieSec: number
}

// Couleurs distinctes et lisibles aussi bien en thème sombre qu'en thème clair
const COULEURS_PAR_HEURE: Record<number, { couleur: string; fond: string }> = {
  0: { couleur: '#a855f7', fond: 'rgba(168, 85, 247, 0.16)' },  // Violet : clôture 00h
  16: { couleur: '#06b6d4', fond: 'rgba(6, 182, 212, 0.16)' },  // Cyan   : clôture 16h
  20: { couleur: '#f59e0b', fond: 'rgba(245, 158, 11, 0.18)' }, // Ambre  : clôture 20h
}

/**
 * Convertit un nom d'unité de temps (ex: '15m', 'H1', '4h') en durée en secondes.
 * Si l'unité est inconnue, retourne 0 pour laisser la détection automatique agir.
 */
function dureeTimeframeEnSecondes(timeframe?: string): number {
  const tf = String(timeframe || '').trim().toUpperCase()
  switch (tf) {
    case '1M':
      return timeframe === '1M' ? 2592000 : 60 // '1M' = 1 mois, '1m' = 1 minute
    case 'M1':
      return 60
    case '3M':
    case 'M3':
      return 180
    case '5M':
    case 'M5':
      return 300
    case '15M':
    case 'M15':
      return 900
    case '30M':
    case 'M30':
      return 1800
    case '1H':
    case 'H1':
      return 3600
    case '2H':
    case 'H2':
      return 7200
    case '4H':
    case 'H4':
      return 14400
    case '1D':
    case 'D1':
      return 86400
    case '1W':
    case 'W1':
      return 604800
    case 'MN':
    case 'MONTHLY':
      return 2592000
    default:
      return 0
  }
}

/**
 * Estime la durée d'une bougie via la médiane des écarts consécutifs (utile en secours).
 */
function estimerDureeBougieDepuisHistorique(bougies: Bougie[]): number {
  const ecarts: number[] = []
  const maxScan = Math.min(bougies.length, 60)
  for (let i = 1; i < maxScan; i++) {
    const tPrev = normaliserTempsAnnotationEnSecondes(bougies[i - 1].time)
    const tCur = normaliserTempsAnnotationEnSecondes(bougies[i].time)
    const diff = tCur - tPrev
    if (diff > 0 && diff <= 86400) {
      ecarts.push(diff)
    }
  }
  if (ecarts.length === 0) return 3600
  ecarts.sort((a, b) => a - b)
  return ecarts[Math.floor(ecarts.length / 2)]
}

/**
 * Détecte toutes les bougies dont l'heure EXACTE de clôture tombe à 00h00, 16h00 ou 20h00
 * (en tenant compte de la durée réelle de la bougie et du décalage horaire choisi).
 *
 * Exemple :
 * const res = calculerCloturesHoraires(bougiesH1, { chartTimeframe: '1h', decalageUtcHeures: 0 })
 * // En H1, marque les bougies ouvertes à 23:00 (clôture 00h), 15:00 (16h) et 19:00 (20h).
 */
export function calculerCloturesHoraires(
  bougies: Bougie[],
  options: OptionsCloturesHoraires = {}
): {
  donnees: ResultatCloturesHoraires
  primitives: { boites: never[]; lignes: never[]; labels: never[] }
  typeSpecial: 'clotures-horaires'
} {
  const activer00h = options.activer00h !== false
  const activer16h = options.activer16h !== false
  const activer20h = options.activer20h !== false
  const decalageUtcHeures = Number.isFinite(Number(options.decalageUtcHeures))
    ? Number(options.decalageUtcHeures)
    : 0

  if (!Array.isArray(bougies) || bougies.length === 0) {
    return {
      donnees: { bougiesMarquees: [], totalDetectees: 0, decalageUtcHeures, dureeBougieSec: 0 },
      primitives: { boites: [], lignes: [], labels: [] },
      typeSpecial: 'clotures-horaires',
    }
  }

  // 1️⃣ Calcul de la durée exacte d'une bougie en secondes
  const dureeTf = dureeTimeframeEnSecondes(options.chartTimeframe)
  const dureeBougieSec = dureeTf > 0 ? dureeTf : estimerDureeBougieDepuisHistorique(bougies)

  // Sur les unités > 4h (Daily, Weekly, Monthly), on ne peut pas isoler 16h ou 20h
  if (dureeBougieSec > 14400) {
    return {
      donnees: { bougiesMarquees: [], totalDetectees: 0, decalageUtcHeures, dureeBougieSec },
      primitives: { boites: [], lignes: [], labels: [] },
      typeSpecial: 'clotures-horaires',
    }
  }

  // 2️⃣ Ensemble des heures cibles activées par le trader
  const heuresCibles = new Set<number>()
  if (activer00h) heuresCibles.add(0)
  if (activer16h) heuresCibles.add(16)
  if (activer20h) heuresCibles.add(20)

  const decalageSec = Math.round(decalageUtcHeures * 3600)
  const bougiesMarquees: BougieClotureHoraire[] = []

  // 3️⃣ Parcours linéaire des bougies pour tester leur heure exacte de clôture
  for (let i = 0; i < bougies.length; i++) {
    const b = bougies[i]
    const tempsOuverture = normaliserTempsAnnotationEnSecondes(b.time)
    if (tempsOuverture <= 0) continue

    const tempsCloture = tempsOuverture + dureeBougieSec
    const dateClotureLocale = new Date((tempsCloture + decalageSec) * 1000)
    const heureCloture = dateClotureLocale.getUTCHours()
    const minuteCloture = dateClotureLocale.getUTCMinutes()

    if (minuteCloture !== 0 || !heuresCibles.has(heureCloture)) continue

    const style = COULEURS_PAR_HEURE[heureCloture] ?? {
      couleur: '#38bdf8',
      fond: 'rgba(56, 189, 248, 0.16)',
    }

    bougiesMarquees.push({
      index: i,
      tempsOuverture,
      tempsCloture,
      heureCloture,
      labelHeure: `${String(heureCloture).padStart(2, '0')}h`,
      high: Number(b.high),
      low: Number(b.low),
      open: Number(b.open),
      close: Number(b.close),
      couleur: style.couleur,
      couleurFond: style.fond,
    })
  }

  return {
    donnees: {
      bougiesMarquees,
      totalDetectees: bougiesMarquees.length,
      decalageUtcHeures,
      dureeBougieSec,
    },
    primitives: { boites: [], lignes: [], labels: [] },
    typeSpecial: 'clotures-horaires',
  }
}
