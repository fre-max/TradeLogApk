import { describe, it, expect } from 'vitest'
import { calculerCloturesHoraires } from '@/lib/indicators/cloturesHoraires'
import type { Bougie } from '@/lib/chartDataHelper'

function creerBougie(isoOuverture: string, prix = 1.1): Bougie {
  return {
    time: Math.floor(Date.parse(isoOuverture) / 1000),
    open: prix,
    high: prix + 0.002,
    low: prix - 0.002,
    close: prix + 0.001,
  }
}

describe('Indicateur Clôtures Horaires (00h / 16h / 20h)', () => {
  it('détecte exactement les clôtures 16h, 20h et 00h en H4', () => {
    const bougies = [
      creerBougie('2026-05-12T08:00:00Z'), // clôture 12h -> ignorée
      creerBougie('2026-05-12T12:00:00Z'), // clôture 16h -> marquée
      creerBougie('2026-05-12T16:00:00Z'), // clôture 20h -> marquée
      creerBougie('2026-05-12T20:00:00Z'), // clôture 00h -> marquée
      creerBougie('2026-05-13T00:00:00Z'), // clôture 04h -> ignorée
    ]

    const res = calculerCloturesHoraires(bougies, { chartTimeframe: '4h' })
    expect(res.typeSpecial).toBe('clotures-horaires')
    expect(res.donnees.bougiesMarquees.map((b) => b.labelHeure)).toEqual(['16h', '20h', '00h'])
    expect(res.donnees.bougiesMarquees.map((b) => b.index)).toEqual([1, 2, 3])
  })

  it('détecte exactement les clôtures 16h, 20h et 00h en H1', () => {
    const bougies = [
      creerBougie('2026-05-12T15:00:00Z'), // clôture 16h -> marquée
      creerBougie('2026-05-12T16:00:00Z'), // clôture 17h -> ignorée
      creerBougie('2026-05-12T19:00:00Z'), // clôture 20h -> marquée
      creerBougie('2026-05-12T23:00:00Z'), // clôture 00h -> marquée
    ]

    const res = calculerCloturesHoraires(bougies, { chartTimeframe: '1h' })
    expect(res.donnees.bougiesMarquees.map((b) => b.labelHeure)).toEqual(['16h', '20h', '00h'])
    expect(res.donnees.bougiesMarquees.map((b) => b.index)).toEqual([0, 2, 3])
  })

  it('détecte exactement les clôtures 16h, 20h et 00h en M15', () => {
    const bougies = [
      creerBougie('2026-05-12T15:30:00Z'), // clôture 15h45 -> ignorée
      creerBougie('2026-05-12T15:45:00Z'), // clôture 16h00 -> marquée
      creerBougie('2026-05-12T19:45:00Z'), // clôture 20h00 -> marquée
      creerBougie('2026-05-12T23:45:00Z'), // clôture 00h00 -> marquée
    ]

    const res = calculerCloturesHoraires(bougies, { chartTimeframe: '15m' })
    expect(res.donnees.bougiesMarquees.map((b) => b.labelHeure)).toEqual(['16h', '20h', '00h'])
  })

  it('applique correctement le décalage horaire UTC et le filtre par heure', () => {
    const bougies = [
      creerBougie('2026-05-12T14:00:00Z'), // clôture 15:00 UTC = 16:00 UTC+1
      creerBougie('2026-05-12T18:00:00Z'), // clôture 19:00 UTC = 20:00 UTC+1
      creerBougie('2026-05-12T22:00:00Z'), // clôture 23:00 UTC = 00:00 UTC+1
    ]

    const res = calculerCloturesHoraires(bougies, {
      chartTimeframe: '1h',
      decalageUtcHeures: 1,
      activer16h: false,
    })
    expect(res.donnees.bougiesMarquees.map((b) => b.labelHeure)).toEqual(['20h', '00h'])
  })

  it('ne marque rien sur les unités supérieures à H4 (ex: Daily)', () => {
    const bougies = [creerBougie('2026-05-12T00:00:00Z')]
    const res = calculerCloturesHoraires(bougies, { chartTimeframe: '1d' })
    expect(res.donnees.totalDetectees).toBe(0)
  })
})
