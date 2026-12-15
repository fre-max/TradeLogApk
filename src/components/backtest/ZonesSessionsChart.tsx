/**
 * ==============================================================================
 * 🕒 ZONES D'OUVERTURE LONDRES & NEW YORK SUR LE GRAPHIQUE REPLAY
 * ==============================================================================
 * Dessine des bandes verticales translucides (style Killzones TradingView)
 * pour repérer visuellement les deux grandes fenêtres de liquidité Forex :
 *
 * - 🇬🇧 Ouverture Londres  : 02h00 -> 05h00 EST (bougies 02h, 03h, 04h)
 * - 🇺🇸 Ouverture New York : 07h00 -> 11h00 EST (bougies 07h, 08h, 09h, 10h)
 *
 * Note horaire : les données Forex Cloud / HistData dans l'application sont
 * horodatées en heure EST fixe (UTC-5, sans changement d'heure), directement
 * lue via `getUTCHours()` sur le timestamp Unix de chaque bougie.
 * ==============================================================================
 */

import React from 'react';
import type { Bougie } from '@/lib/chartDataHelper';

export type TypeSessionOuverture = 'LONDRES' | 'NEW_YORK';

export interface SegmentSessionBougies {
  session: TypeSessionOuverture;
  idxDebut: number;
  idxFin: number;
  dateYmd: string;
}

export interface BandeSessionPositionnee {
  id: string;
  session: TypeSessionOuverture;
  xDebut: number;
  xFin: number;
  dateYmd: string;
}

interface ZonesSessionsChartProps {
  bandes: BandeSessionPositionnee[];
  largeurZone: number;
  uniteTropGrande: boolean;
  theme: 'dark' | 'light';
}

/**
 * Convertit le temps d'une bougie en secondes Unix.
 * Retourne null si le format n'est pas exploitable (ex: date journalière sans heure).
 */
function lireSecondesBougie(time: number | string): number | null {
  if (typeof time === 'number' && Number.isFinite(time)) {
    return time;
  }
  if (typeof time === 'string' && time.includes(':')) {
    const ms = Date.parse(time);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
  }
  return null;
}

/**
 * Détermine si une heure EST fixe (0..23) appartient à l'ouverture Londres ou New York.
 *
 * Exemple :
 * detecterSessionHeure(3)  // 'LONDRES' (02h00 -> 05h00 EST)
 * detecterSessionHeure(8)  // 'NEW_YORK' (07h00 -> 11h00 EST)
 * detecterSessionHeure(22) // null (session Asie)
 */
export function detecterSessionHeure(heureEst: number): TypeSessionOuverture | null {
  if (heureEst >= 2 && heureEst <= 4) return 'LONDRES';
  if (heureEst >= 7 && heureEst <= 10) return 'NEW_YORK';
  return null;
}

/**
 * Extrait les segments contigus de bougies appartenant aux ouvertures
 * Londres (02h–05h EST) et New York (07h–11h EST) sur la plage demandée.
 *
 * Exemple :
 * const segments = extraireSegmentsSessions(bougiesH1, 100, 350);
 */
export function extraireSegmentsSessions(
  bougies: Bougie[],
  idxMin: number,
  idxMax: number
): SegmentSessionBougies[] {
  if (!bougies || bougies.length === 0) return [];

  // 1️⃣ Bornage strict pour respecter la fenêtre visible ET la limite Replay
  const debut = Math.max(0, Math.floor(idxMin));
  const fin = Math.min(bougies.length - 1, Math.floor(idxMax));
  if (debut > fin) return [];

  const segments: SegmentSessionBougies[] = [];
  let courant: SegmentSessionBougies | null = null;

  // 2️⃣ Parcours linéaire des bougies visibles uniquement
  for (let i = debut; i <= fin; i++) {
    const tSec = lireSecondesBougie(bougies[i].time);
    if (tSec === null) {
      if (courant) {
        segments.push(courant);
        courant = null;
      }
      continue;
    }

    const dt = new Date(tSec * 1000);
    const session = detecterSessionHeure(dt.getUTCHours());
    const dateYmd = dt.toISOString().slice(0, 10);

    if (!session) {
      if (courant) {
        segments.push(courant);
        courant = null;
      }
      continue;
    }

    // Prolonge le segment si même session et même journée
    if (courant && courant.session === session && courant.dateYmd === dateYmd) {
      courant.idxFin = i;
    } else {
      if (courant) segments.push(courant);
      courant = {
        session,
        idxDebut: i,
        idxFin: i,
        dateYmd,
      };
    }
  }

  if (courant) {
    segments.push(courant);
  }

  return segments;
}

export const ZonesSessionsChart: React.FC<ZonesSessionsChartProps> = ({
  bandes,
  largeurZone,
  uniteTropGrande,
  theme,
}) => {
  const estSombre = theme === 'dark';

  // Message discret si l'utilisateur est en H4 ou D1 (où une session de 3h est plus petite qu'une bougie)
  if (uniteTropGrande) {
    return (
      <div
        className="absolute top-2 right-[72px] pointer-events-none select-none"
        style={{ zIndex: 18 }}
      >
        <span
          className={`px-2 py-0.5 rounded-md text-[10px] font-medium border backdrop-blur-xs ${
            estSombre
              ? 'bg-[#131722]/85 border-slate-700/70 text-slate-400'
              : 'bg-white/90 border-slate-300 text-slate-500'
          }`}
        >
          🕒 Londres / NY : passer en H1 ou M15
        </span>
      </div>
    );
  }

  if (bandes.length === 0) return null;

  return (
    <div
      className="absolute top-0 left-0 bottom-[28px] overflow-hidden pointer-events-none select-none"
      style={{ right: 64, zIndex: 5 }}
    >
      {bandes.map((bande) => {
        // Clamp propre dans la zone visible du graphique
        const left = Math.max(0, bande.xDebut);
        const right = Math.min(largeurZone, bande.xFin);
        const width = right - left;
        if (width < 2) return null;

        const estLondres = bande.session === 'LONDRES';

        // Couleurs douces style TradingView : bleu ciel pour Londres, ambre chaud pour New York
        const couleurFond = estLondres
          ? estSombre
            ? 'rgba(56, 189, 248, 0.085)'
            : 'rgba(14, 165, 233, 0.09)'
          : estSombre
            ? 'rgba(245, 158, 11, 0.095)'
            : 'rgba(217, 119, 6, 0.10)';

        const couleurBordure = estLondres
          ? estSombre
            ? 'rgba(56, 189, 248, 0.35)'
            : 'rgba(2, 132, 199, 0.35)'
          : estSombre
            ? 'rgba(245, 158, 11, 0.38)'
            : 'rgba(217, 119, 6, 0.38)';

        const couleurBarreHaut = estLondres ? '#38BDF8' : '#F59E0B';

        const texteBadge =
          width >= 96
            ? estLondres
              ? '🇬🇧 Londres 02–05h'
              : '🇺🇸 New York 07–11h'
            : width >= 54
              ? estLondres
                ? '🇬🇧 Londres'
                : '🇺🇸 NY'
              : width >= 28
                ? estLondres
                  ? 'LDN'
                  : 'NY'
                : null;

        return (
          <div
            key={bande.id}
            className="absolute top-0 bottom-0"
            style={{
              left: `${left}px`,
              width: `${width}px`,
              backgroundColor: couleurFond,
              borderLeft: `1px dashed ${couleurBordure}`,
              borderRight: `1px dashed ${couleurBordure}`,
            }}
          >
            {/* Liseré coloré fin en haut de la session */}
            <div
              className="w-full h-[2px] opacity-75"
              style={{ backgroundColor: couleurBarreHaut }}
            />

            {/* Étiquette discrète en haut de la bande (si la largeur le permet) */}
            {texteBadge && (
              <div className="mt-1 flex justify-center overflow-hidden px-0.5">
                <span
                  className={`px-1.5 py-[1px] rounded text-[9.5px] font-semibold whitespace-nowrap tracking-tight ${
                    estLondres
                      ? estSombre
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-400/30'
                        : 'bg-sky-100/90 text-sky-800 border border-sky-300'
                      : estSombre
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-400/30'
                        : 'bg-amber-100/90 text-amber-900 border border-amber-300'
                  }`}
                >
                  {texteBadge}
                </span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
