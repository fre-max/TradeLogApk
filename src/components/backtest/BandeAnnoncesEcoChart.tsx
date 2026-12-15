/**
 * ==============================================================================
 * 📅 BANDE D'ANNONCES ÉCONOMIQUES SUR LA BARRE DE TEMPS (STYLE TRADINGVIEW)
 * ==============================================================================
 * Affiche de petites pastilles circulaires collées juste au-dessus de l'axe des
 * temps du graphique Replay, parfaitement synchronisées avec le zoom / scroll.
 *
 * - Regroupe automatiquement les pastilles trop proches (< 24px) en 1 seul badge
 * - Survol ou clic : affiche une ligne verticale repère + une carte détaillée
 *   avec les vraies données macro du jour (FOMC, NFP, CPI, BCE, US 2Y, VIX).
 * ==============================================================================
 */

import React, { useMemo, useState } from 'react';
import type { AnnonceEconomique } from '@/data/calendrierEcoHistorique';

export interface PastilleEcoPositionnee {
  id: string;
  x: number;
  dateYmd: string;
  annonces: AnnonceEconomique[];
  impactMax: 'fort' | 'moyen';
}

interface BandeAnnoncesEcoChartProps {
  pastilles: PastilleEcoPositionnee[];
  largeurZone: number;
  theme: 'dark' | 'light';
}

/**
 * Regroupe les pastilles distantes de moins de 24px pour garder la barre toujours propre (comme TradingView)
 */
function regrouperPastillesProches(pastilles: PastilleEcoPositionnee[]): PastilleEcoPositionnee[] {
  if (pastilles.length <= 1) return pastilles;
  const tries = [...pastilles].sort((a, b) => a.x - b.x);
  const groupes: PastilleEcoPositionnee[] = [];

  for (const p of tries) {
    const dernier = groupes[groupes.length - 1];
    if (dernier && Math.abs(p.x - dernier.x) < 24) {
      dernier.annonces = [...dernier.annonces, ...p.annonces];
      if (p.impactMax === 'fort') dernier.impactMax = 'fort';
    } else {
      groupes.push({
        ...p,
        annonces: [...p.annonces],
      });
    }
  }
  return groupes;
}

export const BandeAnnoncesEcoChart: React.FC<BandeAnnoncesEcoChartProps> = ({
  pastilles,
  largeurZone,
  theme,
}) => {
  const [idSelectionne, setIdSelectionne] = useState<string | null>(null);
  const [idSurvole, setIdSurvole] = useState<string | null>(null);

  const pastillesVisibles = useMemo(() => {
    const dansEcran = pastilles.filter((p) => p.x >= 12 && p.x <= Math.max(12, largeurZone - 12));
    return regrouperPastillesProches(dansEcran);
  }, [pastilles, largeurZone]);

  const idActif = idSelectionne ?? idSurvole;
  const pastilleActive = useMemo(
    () => pastillesVisibles.find((p) => p.id === idActif) ?? null,
    [pastillesVisibles, idActif]
  );

  if (pastillesVisibles.length === 0) return null;

  const estSombre = theme === 'dark';

  // Calcule un décalage horizontal propre pour que le popover ne sorte jamais de l'écran
  const calculerLeftPopover = (x: number): number => {
    const largeurCard = 272;
    const minLeft = 8;
    const maxLeft = Math.max(minLeft, largeurZone - largeurCard - 8);
    return Math.min(maxLeft, Math.max(minLeft, x - largeurCard / 2));
  };

  return (
    <div
      className="absolute inset-x-0 top-0 bottom-[28px] pointer-events-none select-none"
      style={{ right: 64, zIndex: 25 }}
    >
      {/* Ligne verticale discrète de repère quand une annonce est survolée ou cliquée */}
      {pastilleActive && (
        <div
          className="absolute top-0 bottom-0 pointer-events-none"
          style={{
            left: `${pastilleActive.x}px`,
            borderLeft: `1px dashed ${pastilleActive.impactMax === 'fort' ? 'rgba(244, 63, 94, 0.55)' : 'rgba(245, 158, 11, 0.55)'}`,
          }}
        />
      )}

      {/* Carte Popover style TradingView au-dessus de la pastille active */}
      {pastilleActive && (
        <div
          className={`absolute bottom-7 w-[272px] rounded-xl p-2.5 shadow-2xl border pointer-events-auto backdrop-blur-md transition-opacity ${
            estSombre
              ? 'bg-[#131722]/95 border-slate-700/80 text-slate-100'
              : 'bg-white/95 border-slate-300 text-slate-900'
          }`}
          style={{ left: `${calculerLeftPopover(pastilleActive.x)}px` }}
          onMouseEnter={() => setIdSurvole(pastilleActive.id)}
          onMouseLeave={() => setIdSurvole(null)}
        >
          <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-slate-500/20">
            <span className="text-[10.5px] font-bold uppercase tracking-wider text-sky-400">
              📅 Annonces Éco · {pastilleActive.dateYmd}
            </span>
            {idSelectionne && (
              <button
                type="button"
                onClick={() => setIdSelectionne(null)}
                className="text-[11px] px-1 rounded text-slate-400 hover:text-white cursor-pointer"
                title="Fermer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 max-h-48 overflow-y-auto pr-0.5">
            {pastilleActive.annonces.map((evt) => (
              <div
                key={evt.id}
                className={`rounded-lg p-1.5 border text-[11px] ${
                  estSombre
                    ? 'bg-slate-900/70 border-slate-800'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 font-semibold truncate">
                    <span>{evt.drapeau}</span>
                    <span className="truncate">{evt.codeCourt}</span>
                    <span className="text-[10px] font-normal opacity-65">· {evt.heureAffichee}</span>
                  </div>
                  <span
                    className={`shrink-0 px-1.5 py-0.2 rounded text-[9.5px] font-bold ${
                      evt.impact === 'fort'
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
                    }`}
                  >
                    {evt.impact === 'fort' ? 'FORT' : 'MOYEN'}
                  </span>
                </div>
                <p className="text-[10.5px] opacity-90 mt-0.5 leading-snug">{evt.titre}</p>
                {evt.detailMacro && (
                  <p className="text-[10px] font-mono text-sky-400 mt-0.5">{evt.detailMacro}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Rangée de pastilles circulaires collée juste au-dessus de l'axe des temps */}
      <div className="absolute inset-x-0 bottom-0.5 h-5 pointer-events-none">
        {pastillesVisibles.map((p) => {
          const premier = p.annonces[0];
          const estActif = idActif === p.id;
          const nb = p.annonces.length;
          const estFort = p.impactMax === 'fort';

          return (
            <button
              key={p.id}
              type="button"
              onMouseEnter={() => setIdSurvole(p.id)}
              onMouseLeave={() => setIdSurvole((prev) => (prev === p.id ? null : prev))}
              onClick={() => setIdSelectionne((prev) => (prev === p.id ? null : p.id))}
              style={{ left: `${p.x}px`, transform: 'translateX(-50%)' }}
              className={`absolute bottom-0 w-5 h-5 rounded-full flex items-center justify-center text-[10px] pointer-events-auto cursor-pointer transition-transform border shadow-sm ${
                estActif ? 'scale-125 ring-2 ring-sky-400 z-30' : 'hover:scale-115'
              } ${
                estFort
                  ? estSombre
                    ? 'bg-[#1e222d] border-rose-500/80 text-rose-300'
                    : 'bg-white border-rose-500 text-rose-600'
                  : estSombre
                    ? 'bg-[#1e222d] border-amber-500/80 text-amber-300'
                    : 'bg-white border-amber-500 text-amber-600'
              }`}
              title={`${premier.drapeau} ${premier.titre} (${p.dateYmd})`}
            >
              <span className="leading-none">{premier.drapeau}</span>
              {nb > 1 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[13px] h-[13px] px-0.5 rounded-full bg-rose-600 text-white text-[8px] font-bold flex items-center justify-center leading-none">
                  {nb}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
