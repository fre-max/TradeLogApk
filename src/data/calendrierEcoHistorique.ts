/**
 * ==============================================================================
 * 📅 CALENDRIER ÉCONOMIQUE HISTORIQUE HORS-LIGNE (2000–2026)
 * ==============================================================================
 * Permet d'afficher les annonces économiques majeures directement collées à
 * l'axe des temps du graphique Replay (style TradingView), sans aucune API externe :
 *
 * - 🇺🇸 FOMC (Décision taux Fed) : vraies dates officielles 2018–2026 (14h00 NY)
 * - 🇺🇸 CPI (Inflation US)       : vraies dates officielles BLS 2021–2026 (08h30 NY)
 * - 🇺🇸 NFP (Emploi US)          : 1er vendredi de chaque mois 2000–2026 (08h30 NY)
 * - 🇪🇺 BCE (Décision taux Euro) : vraies dates officielles BCE 2020–2026 (14h15 Paris)
 * - ⚡ Choc Taux US 2Y (>=10bp)  : mesuré sur FRED DGS2 (2000–2026)
 * - 🚨 Panique VIX (>= +18 %)    : mesuré sur FRED VIXCLS (2000–2026)
 * ==============================================================================
 */

import type { Bougie } from '@/lib/chartDataHelper';
import { lireUS2Y, lireVIX } from '@/data/macroDailyData';

export type TypeAnnonceEco = 'FOMC' | 'NFP' | 'CPI' | 'BCE' | 'CHOC_US2Y' | 'PANIQUE_VIX';
export type ImpactAnnonceEco = 'fort' | 'moyen';

export interface AnnonceEconomique {
  id: string;
  dateYmd: string;           // 'YYYY-MM-DD'
  heureAffichee: string;     // Ex : '14:00 NY' ou '08:30 NY'
  heureCibleUtc: number;     // Heure UTC approximative pour placer la pastille sur la bonne bougie H1/H4
  devise: 'USD' | 'EUR' | 'GLOBAL';
  drapeau: string;           // '🇺🇸' | '🇪🇺' | '🌍'
  type: TypeAnnonceEco;
  codeCourt: string;         // 'FOMC' | 'NFP' | 'CPI' | 'BCE' | '2Y' | 'VIX'
  titre: string;
  impact: ImpactAnnonceEco;
  detailMacro?: string;      // Ex : 'US 2Y : 4.62% (+14 bp) · VIX : 18.4'
}

export interface AnnoncePositionneeSurBougie {
  indexBougie: number;
  timeBougie: number | string;
  dateYmd: string;
  annonces: AnnonceEconomique[];
  impactMax: ImpactAnnonceEco;
}

// ─── Vraies dates officielles FOMC (Décision de taux Fed, 2018–2026) ─────────
const DATES_FOMC = new Set<string>([
  // 2018
  '2018-01-31', '2018-03-21', '2018-05-02', '2018-06-13', '2018-08-01', '2018-09-26', '2018-11-08', '2018-12-19',
  // 2019
  '2019-01-30', '2019-03-20', '2019-05-01', '2019-06-19', '2019-07-31', '2019-09-18', '2019-10-30', '2019-12-11',
  // 2020 (inclut les 2 coupes d'urgence Covid)
  '2020-01-29', '2020-03-03', '2020-03-15', '2020-04-29', '2020-06-10', '2020-07-29', '2020-09-16', '2020-11-05', '2020-12-16',
  // 2021
  '2021-01-27', '2021-03-17', '2021-04-28', '2021-06-16', '2021-07-28', '2021-09-22', '2021-11-03', '2021-12-15',
  // 2022
  '2022-01-26', '2022-03-16', '2022-05-04', '2022-06-15', '2022-07-27', '2022-09-21', '2022-11-02', '2022-12-14',
  // 2023
  '2023-02-01', '2023-03-22', '2023-05-03', '2023-06-14', '2023-07-26', '2023-09-20', '2023-11-01', '2023-12-13',
  // 2024
  '2024-01-31', '2024-03-20', '2024-05-01', '2024-06-12', '2024-07-31', '2024-09-18', '2024-11-07', '2024-12-18',
  // 2025
  '2025-01-29', '2025-03-19', '2025-05-07', '2025-06-18', '2025-07-30', '2025-09-17', '2025-10-29', '2025-12-10',
  // 2026
  '2026-01-28', '2026-03-18', '2026-04-29', '2026-06-17', '2026-07-29', '2026-09-16', '2026-10-28', '2026-12-09',
]);

// ─── Vraies dates officielles CPI US (Inflation BLS, 2021–2026) ──────────────
const DATES_CPI_US = new Set<string>([
  // 2021
  '2021-01-13', '2021-02-10', '2021-03-10', '2021-04-13', '2021-05-12', '2021-06-10',
  '2021-07-13', '2021-08-11', '2021-09-14', '2021-10-13', '2021-11-10', '2021-12-10',
  // 2022
  '2022-01-12', '2022-02-10', '2022-03-10', '2022-04-12', '2022-05-11', '2022-06-10',
  '2022-07-13', '2022-08-10', '2022-09-13', '2022-10-13', '2022-11-10', '2022-12-13',
  // 2023
  '2023-01-12', '2023-02-14', '2023-03-14', '2023-04-12', '2023-05-10', '2023-06-13',
  '2023-07-12', '2023-08-10', '2023-09-13', '2023-10-12', '2023-11-14', '2023-12-12',
  // 2024
  '2024-01-11', '2024-02-13', '2024-03-12', '2024-04-10', '2024-05-15', '2024-06-12',
  '2024-07-11', '2024-08-14', '2024-09-11', '2024-10-10', '2024-11-13', '2024-12-11',
  // 2025
  '2025-01-15', '2025-02-12', '2025-03-12', '2025-04-10', '2025-05-13', '2025-06-11',
  '2025-07-15', '2025-08-12', '2025-09-11', '2025-10-15', '2025-11-13', '2025-12-10',
  // 2026
  '2026-01-13', '2026-02-11', '2026-03-11', '2026-04-14', '2026-05-12', '2026-06-10',
]);

// ─── Vraies dates officielles BCE (Décision de taux Zone Euro, 2020–2026) ────
const DATES_BCE = new Set<string>([
  // 2020
  '2020-01-23', '2020-03-12', '2020-04-30', '2020-06-04', '2020-07-16', '2020-09-10', '2020-10-29', '2020-12-10',
  // 2021
  '2021-01-21', '2021-03-11', '2021-04-22', '2021-06-10', '2021-07-22', '2021-09-09', '2021-10-28', '2021-12-16',
  // 2022
  '2022-02-03', '2022-03-10', '2022-04-14', '2022-06-09', '2022-07-21', '2022-09-08', '2022-10-27', '2022-12-15',
  // 2023
  '2023-02-02', '2023-03-16', '2023-05-04', '2023-06-15', '2023-07-27', '2023-09-14', '2023-10-26', '2023-12-14',
  // 2024
  '2024-01-25', '2024-03-07', '2024-04-11', '2024-06-06', '2024-07-18', '2024-09-12', '2024-10-17', '2024-12-12',
  // 2025
  '2025-01-30', '2025-03-06', '2025-04-17', '2025-06-05', '2025-07-24', '2025-09-11', '2025-10-30', '2025-12-18',
  // 2026
  '2026-02-05', '2026-03-19', '2026-04-30', '2026-06-11',
]);

// Convertit un timestamp Bougie en secondes Unix
function versSecondes(temps: number | string): number {
  if (typeof temps === 'number') return temps > 1e11 ? Math.floor(temps / 1000) : temps;
  const n = Number(temps);
  if (Number.isFinite(n)) return n > 1e11 ? Math.floor(n / 1000) : n;
  const ms = Date.parse(temps);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

// Vérifie si la date YYYY-MM-DD est le 1er vendredi du mois (jour officiel du NFP US)
function estJourNFP(dateYmd: string): boolean {
  const dt = new Date(`${dateYmd}T12:00:00Z`);
  return dt.getUTCDay() === 5 && dt.getUTCDate() <= 7;
}

// Construit un résumé chiffré réel US 2Y + VIX pour enrichir l'infobulle de la journée
function construireResumeMacroJour(dateYmd: string): {
  texte: string | undefined;
  deltaUs2yBps: number | null;
  deltaVixPct: number | null;
  us2yVal: number | null;
  vixVal: number | null;
} {
  const u0 = lireUS2Y(dateYmd, 0);
  const u1 = lireUS2Y(dateYmd, 1);
  const v0 = lireVIX(dateYmd, 0);
  const v1 = lireVIX(dateYmd, 1);

  const morceaux: string[] = [];
  let deltaUs2yBps: number | null = null;
  let deltaVixPct: number | null = null;

  if (u0 && u1 && u0.date === dateYmd) {
    deltaUs2yBps = Math.round((u0.valeur - u1.valeur) * 100);
    const signe = deltaUs2yBps >= 0 ? '+' : '';
    morceaux.push(`US 2Y : ${u0.valeur.toFixed(2)}% (${signe}${deltaUs2yBps} bp)`);
  }
  if (v0 && v1 && v0.date === dateYmd && v1.valeur > 0) {
    deltaVixPct = Math.round(((v0.valeur - v1.valeur) / v1.valeur) * 100);
    const signe = deltaVixPct >= 0 ? '+' : '';
    morceaux.push(`VIX : ${v0.valeur.toFixed(1)} (${signe}${deltaVixPct}%)`);
  }

  return {
    texte: morceaux.length > 0 ? morceaux.join(' · ') : undefined,
    deltaUs2yBps,
    deltaVixPct,
    us2yVal: u0?.date === dateYmd ? u0.valeur : null,
    vixVal: v0?.date === dateYmd ? v0.valeur : null,
  };
}

/**
 * Retourne toutes les annonces économiques majeures d'une journée donnée (YYYY-MM-DD).
 *
 * Exemple :
 * const evts = listerAnnoncesDuJour('2024-05-03', 'EURUSD');
 * // -> [{ type: 'NFP', titre: 'NFP — Emploi Non-Agricole US', ... }]
 */
export function listerAnnoncesDuJour(dateYmd: string, paire?: string): AnnonceEconomique[] {
  const annonces: AnnonceEconomique[] = [];
  const pairePropre = (paire || 'EURUSD').toUpperCase();
  const concerneEur = pairePropre.includes('EUR');
  const macro = construireResumeMacroJour(dateYmd);

  // 1️⃣ FOMC — Décision de taux de la Fed (impact majeur sur tout le Forex)
  if (DATES_FOMC.has(dateYmd)) {
    annonces.push({
      id: `fomc-${dateYmd}`,
      dateYmd,
      heureAffichee: '14:00 NY',
      heureCibleUtc: 18,
      devise: 'USD',
      drapeau: '🇺🇸',
      type: 'FOMC',
      codeCourt: 'FED',
      titre: 'FOMC — Décision Taux Fed & Conférence Powell',
      impact: 'fort',
      detailMacro: macro.texte,
    });
  }

  // 2️⃣ CPI US — Inflation américaine (le plus gros déclencheur sur US 2Y)
  if (DATES_CPI_US.has(dateYmd)) {
    annonces.push({
      id: `cpi-${dateYmd}`,
      dateYmd,
      heureAffichee: '08:30 NY',
      heureCibleUtc: 13,
      devise: 'USD',
      drapeau: '🇺🇸',
      type: 'CPI',
      codeCourt: 'CPI',
      titre: 'CPI — Indice des Prix à la Consommation (US)',
      impact: 'fort',
      detailMacro: macro.texte,
    });
  }

  // 3️⃣ NFP — Emploi américain (1er vendredi de chaque mois)
  if (estJourNFP(dateYmd)) {
    annonces.push({
      id: `nfp-${dateYmd}`,
      dateYmd,
      heureAffichee: '08:30 NY',
      heureCibleUtc: 13,
      devise: 'USD',
      drapeau: '🇺🇸',
      type: 'NFP',
      codeCourt: 'NFP',
      titre: 'NFP — Créations d\'Emplois Non-Agricoles (US)',
      impact: 'fort',
      detailMacro: macro.texte,
    });
  }

  // 4️⃣ BCE — Décision de taux Zone Euro (pertinent surtout sur les paires EUR)
  if (concerneEur && DATES_BCE.has(dateYmd)) {
    annonces.push({
      id: `bce-${dateYmd}`,
      dateYmd,
      heureAffichee: '14:15 Paris',
      heureCibleUtc: 12,
      devise: 'EUR',
      drapeau: '🇪🇺',
      type: 'BCE',
      codeCourt: 'BCE',
      titre: 'BCE — Décision de Taux & Conférence Lagarde',
      impact: 'fort',
      detailMacro: macro.texte,
    });
  }

  // 5️⃣ Choc Obligataire US 2Y réel (>= 10 bps) s'il n'y a pas déjà une annonce US calendrier listée
  const aDejaAnnonceUS = annonces.some((a) => a.devise === 'USD');
  if (!aDejaAnnonceUS && macro.deltaUs2yBps !== null && Math.abs(macro.deltaUs2yBps) >= 10) {
    const signe = macro.deltaUs2yBps >= 0 ? '+' : '';
    annonces.push({
      id: `us2y-${dateYmd}`,
      dateYmd,
      heureAffichee: 'Macro US',
      heureCibleUtc: 14,
      devise: 'USD',
      drapeau: '🇺🇸',
      type: 'CHOC_US2Y',
      codeCourt: '2Y',
      titre: `Choc Taux US 2 ans (${signe}${macro.deltaUs2yBps} bp)`,
      impact: Math.abs(macro.deltaUs2yBps) >= 15 ? 'fort' : 'moyen',
      detailMacro: macro.texte,
    });
  }

  // 6️⃣ Choc Panique VIX réel (>= +18 % en 1 jour)
  if (macro.deltaVixPct !== null && macro.deltaVixPct >= 18) {
    annonces.push({
      id: `vix-${dateYmd}`,
      dateYmd,
      heureAffichee: 'Wall St.',
      heureCibleUtc: 15,
      devise: 'GLOBAL',
      drapeau: '🚨',
      type: 'PANIQUE_VIX',
      codeCourt: 'VIX',
      titre: `Panique Boursière VIX (+${macro.deltaVixPct}% en 1 jour)`,
      impact: 'fort',
      detailMacro: macro.texte,
    });
  }

  return annonces;
}

/**
 * Associe toutes les annonces économiques présentes dans la plage des bougies fournies
 * à leur `indexBougie` exact (pour un positionnement au pixel près sur la barre de temps).
 *
 * Exemple :
 * const marqueurs = construireAnnoncesPourBougies(bougiesVisibles, 'EURUSD');
 */
export function construireAnnoncesPourBougies(
  bougies: Bougie[],
  paire?: string
): AnnoncePositionneeSurBougie[] {
  if (!bougies || bougies.length === 0) return [];

  // 1️⃣ Regroupe les indices de bougies par journée calendrier YYYY-MM-DD
  const bougiesParJour = new Map<string, Array<{ idx: number; tSec: number; heureUtc: number }>>();
  for (let i = 0; i < bougies.length; i++) {
    const tSec = versSecondes(bougies[i].time);
    if (tSec <= 0) continue;
    const dt = new Date(tSec * 1000);
    const ymd = dt.toISOString().slice(0, 10);
    let liste = bougiesParJour.get(ymd);
    if (!liste) {
      liste = [];
      bougiesParJour.set(ymd, liste);
    }
    liste.push({ idx: i, tSec, heureUtc: dt.getUTCHours() });
  }

  // 2️⃣ Pour chaque journée, place chaque annonce sur la bougie la plus proche de son heure officielle
  const parIndexBougie = new Map<number, AnnoncePositionneeSurBougie>();

  for (const [ymd, bougiesDuJour] of bougiesParJour.entries()) {
    const annoncesJour = listerAnnoncesDuJour(ymd, paire);
    if (annoncesJour.length === 0) continue;

    for (const annonce of annoncesJour) {
      // Choisit la bougie du jour dont l'heure est la plus proche de l'heure de l'annonce
      let meilleure = bougiesDuJour[0];
      let meilleurEcart = Math.abs(meilleure.heureUtc - annonce.heureCibleUtc);
      for (let j = 1; j < bougiesDuJour.length; j++) {
        const ecart = Math.abs(bougiesDuJour[j].heureUtc - annonce.heureCibleUtc);
        if (ecart < meilleurEcart) {
          meilleurEcart = ecart;
          meilleure = bougiesDuJour[j];
        }
      }

      const existant = parIndexBougie.get(meilleure.idx);
      if (existant) {
        existant.annonces.push(annonce);
        if (annonce.impact === 'fort') existant.impactMax = 'fort';
      } else {
        parIndexBougie.set(meilleure.idx, {
          indexBougie: meilleure.idx,
          timeBougie: bougies[meilleure.idx].time,
          dateYmd: ymd,
          annonces: [annonce],
          impactMax: annonce.impact,
        });
      }
    }
  }

  return Array.from(parIndexBougie.values()).sort((a, b) => a.indexBougie - b.indexBougie);
}
