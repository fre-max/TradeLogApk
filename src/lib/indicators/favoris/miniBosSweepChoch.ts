import {
  agregerBougies,
  extraireTimestampSecondes,
  type Bougie,
} from '@/lib/chartDataHelper';
import type { VisualBox, VisualLabel, VisualLine, VisualPrimitives } from '@/types/indicatorScript';

// ─── 📊 Types et Structures de Données ────────────────────────────────────────

/**
 * Niveau de liquidité structurel (Sommet BSL ou Creux SSL) détecté sur le graphique courant (ex: H4).
 */
export interface NiveauLiquiditePivot {
  id: string;
  type: 'BSL' | 'SSL'; // BSL = Liquidité au-dessus d'un sommet, SSL = Liquidité sous un creux
  prix: number;
  index: number;
  temps: number | string;
  tempsSec: number;
  estBalaye: boolean;
}

/**
 * Signal complet d'un Mini-BOS (CHoCH) déclenché après une prise de liquidité (Sweep).
 * Le Sweep est détecté sur le graphique principal (ex: H4) et le CHoCH peut être cherché
 * sur un timeframe inférieur (ex: H1 par défaut) dès que le Sweep est détecté.
 */
export interface SignalMiniBosSweepChoch {
  id: string;
  direction: 'ACHAT' | 'VENTE';
  timeframeChoch: string;         // Ex: 'H1', 'M30', 'M15' ou 'ACTUEL'
  // Infos de la prise de liquidité (Sweep sur le graphique principal)
  typeLiquidite: 'SSL' | 'BSL';
  indexPivotLiquidite: number;
  tempsPivotLiquidite: number | string;
  niveauLiquidite: number;
  indexSweep: number;
  tempsSweep: number | string;
  prixExtremeSweep: number;       // Plus bas (achat) ou plus haut (vente) atteint pendant le Sweep
  nbBougiesSweep: number;         // Nombre de bougies (dans le TF du CHoCH) passées au-delà du niveau
  // Infos du Mini-BOS (CHoCH) qui confirme le retournement
  indexMicroPivot: number;        // Index projeté sur le graphique principal
  tempsMicroPivot: number | string;
  niveauMiniBos: number;          // Prix exact du micro-pivot (H1 ou courant) cassé
  indexSignal: number;            // Index projeté sur le graphique principal
  tempsSignal: number | string;
  tempsExactChochSec: number;     // Timestamp exact en secondes de la bougie H1/LTF qui a validé le CHoCH
  prixEntree: number;             // Clôture exacte de la bougie H1/LTF qui valide le CHoCH
  // Qualité / Violence de la bougie de cassure
  violenceATR: number;            // Ratio |close - open| / ATR14 (calculé sur le TF du CHoCH)
  netteteCorps: number;           // Ratio |close - open| / (high - low)
  estViolent: boolean;            // Vrai si la bougie respecte les seuils de violence
  delaiSweepVersBos: number;      // Nombre de bougies (du TF CHoCH) entre le Sweep et la cassure CHoCH
}

/**
 * Paramètres personnalisables de l'indicateur Mini-BOS après Sweep (CHoCH MTF).
 */
export interface OptionsMiniBosSweepChoch {
  // ── ⏱️ Multi-Timeframe (Sweep HTF ➔ CHoCH LTF) ──
  timeframeChoch?: string;           // 'H1' (défaut) | 'M30' | 'M15' | 'ACTUEL'
  chartTimeframe?: string;           // Unité de temps du graphique courant (ex: '4h')
  donneesM1?: Bougie[];              // Données M1 brutes fournies par TradeLog pour reconstruire le H1
  // ── 💧 Détection de la Liquidité & du Sweep (sur graphique HTF, ex: H4) ──
  profondeurLiquidite?: number;      // Bougies gauche/droite pour valider un sommet/creux BSL/SSL (défaut: 5)
  maxBougiesSweep?: number;          // Durée max d'incursion au-delà du niveau en bougies HTF (défaut: 5)
  exigerReintegrationSweep?: boolean;// Exiger retour du bon côté du niveau balayé lors du CHoCH (défaut: false)
  // ── ⚡ Détection du Mini-BOS / CHoCH (en H1 ou TF choisi) ──
  profondeurMicroStructure?: number; // Bougies gauche/droite (en H1) pour le micro-pivot cassé (défaut: 2)
  delaiMaxMiniBos?: number;          // Délai max en bougies du TF CHoCH après le Sweep (défaut: 24 en H1 = 6 bougies H4)
  // ── 🔥 Filtre de Violence / Rapidité (optionnel) ──
  ratioCorpsMinATR?: number;         // Corps mini de la bougie CHoCH en multiple d'ATR (défaut: 0 = tout afficher)
  ratioCorpsRangeMin?: number;       // Netteté mini Corps/Range de 0 à 1 (défaut: 0 = tout afficher)
  seuilBadgeViolentATR?: number;     // Seuil à partir duquel le badge affiche 🔥 (défaut: 1.2)
  // ── 🧭 Filtres Généraux & Visuel ──
  activerAchat?: boolean;            // Afficher les CHoCH Haussiers après Sweep SSL (défaut: true)
  activerVente?: boolean;            // Afficher les CHoCH Baissiers après Sweep BSL (défaut: true)
  maxLookbackBars?: number;          // Historique analysé sur le graphique HTF (défaut: 1000)
  afficherLigneLiquidite?: boolean;  // Tracer la ligne pointillée du niveau balayé (défaut: true)
  afficherZoneSweep?: boolean;       // Tracer le rectangle discret de la zone balayée (défaut: true)
  afficherLabelDetaille?: boolean;   // Afficher le TF + la force en ATR sur les badges (défaut: true)
}

/**
 * Résultat complet retourné par le moteur Mini-BOS après Sweep (CHoCH MTF).
 */
export interface ResultatMiniBosSweepChoch {
  signaux: SignalMiniBosSweepChoch[];
  timeframeChochEffectif: string;
  statistiques: {
    totalSignaux: number;
    totalAchats: number;
    totalVentes: number;
    totalViolents: number;
  };
  primitives: VisualPrimitives;
}

// ─── ⏱️ Utilitaires Timeframe & Projection Multi-Timeframe ────────────────────

/**
 * Convertit un libellé de timeframe en durée en secondes.
 *
 * Exemple : convertirTfEnSecondes('4h') // 14400
 */
function convertirTfEnSecondes(tf?: string): number {
  if (!tf) return 14400;
  const norm = tf.trim().toUpperCase();
  const table: Record<string, number> = {
    '1M': 60, M1: 60,
    '5M': 300, M5: 300,
    '15M': 900, M15: 900,
    '30M': 1800, M30: 1800,
    '1H': 3600, H1: 3600, '60': 3600,
    '4H': 14400, H4: 14400, '240': 14400,
    '1D': 86400, D1: 86400, '1440': 86400,
  };
  return table[norm] ?? 14400;
}

/**
 * Normalise le timeframe cible vers le format attendu par `agregerBougies()`.
 *
 * Exemple : normaliserTfPourAgregation('H1') // '1h'
 */
function normaliserTfPourAgregation(tf: string): string {
  const norm = tf.trim().toUpperCase();
  if (norm === 'H1' || norm === '1H') return '1h';
  if (norm === 'M30' || norm === '30M') return '30m';
  if (norm === 'M15' || norm === '15M') return '15m';
  if (norm === 'M5' || norm === '5M') return '5m';
  return '1h';
}

/**
 * Trouve par recherche binaire la bougie du graphique principal (ex: H4)
 * qui contient un timestamp LTF donné (ex: H1), pour tracer proprement sur le graphique.
 */
function projeterTimestampSurGraphique(
  tempsCibleSec: number,
  bougiesGraph: Bougie[],
  tempsGraphSec: number[]
): { index: number; time: number | string } {
  let gauche = 0;
  let droite = tempsGraphSec.length - 1;
  let meilleurIndex = 0;

  while (gauche <= droite) {
    const milieu = (gauche + droite) >>> 1;
    if (tempsGraphSec[milieu] <= tempsCibleSec) {
      meilleurIndex = milieu;
      gauche = milieu + 1;
    } else {
      droite = milieu - 1;
    }
  }

  return {
    index: meilleurIndex,
    time: bougiesGraph[meilleurIndex].time,
  };
}

/**
 * Reconstruit les bougies LTF (ex: H1) à partir de `donneesM1` en coupant STRICTEMENT
 * à la fin de la dernière bougie visible sur le graphique (zéro fuite future en Bar-Replay).
 * Si `donneesM1` est absent ou si le graphique est déjà sur un TF <= au TF CHoCH,
 * retourne `null` pour indiquer qu'on travaille directement sur le TF actuel.
 *
 * Exemple :
 * const h1 = preparerBougiesChochLTF(bougiesH4, tempsH4Sec, 'H1', 1000, donneesM1, '4h');
 */
function preparerBougiesChochLTF(
  bougiesGraph: Bougie[],
  tempsGraphSec: number[],
  timeframeChoch: string,
  maxLookback: number,
  donneesM1?: Bougie[],
  chartTimeframe?: string
): { bougiesLTF: Bougie[]; tempsLTFSec: number[]; labelTF: string } | null {
  const choix = (timeframeChoch || 'H1').trim().toUpperCase();
  if (choix === 'ACTUEL' || !donneesM1 || donneesM1.length < 60) {
    return null;
  }

  const tfChochSec = convertirTfEnSecondes(choix);
  const tfChartSec = convertirTfEnSecondes(chartTimeframe);

  // Si on regarde déjà un graphique plus petit ou égal au TF CHoCH (ex: graphique H1 avec CHoCH H1),
  // inutile de réagréger : on utilise directement les bougies du graphique.
  if (chartTimeframe && tfChartSec <= tfChochSec) {
    return null;
  }

  // Borne de fin stricte : fin de la dernière bougie visible sur le graphique (anti-fuite future)
  const indexDebutGraph = Math.max(0, bougiesGraph.length - maxLookback);
  const tempsDebutSec = Math.max(0, tempsGraphSec[indexDebutGraph] - 72 * 3600); // Marge 72h pour ATR & micro-pivots H1
  const tempsFinSec = tempsGraphSec[tempsGraphSec.length - 1] + Math.max(0, tfChartSec - 60);

  // Recherche binaire dans donneesM1 pour extraire uniquement la fenêtre utile (ultra-rapide)
  let g1 = 0;
  let d1 = donneesM1.length - 1;
  let idxDebut = donneesM1.length;
  while (g1 <= d1) {
    const mid = (g1 + d1) >>> 1;
    if (extraireTimestampSecondes(donneesM1[mid].time) >= tempsDebutSec) {
      idxDebut = mid;
      d1 = mid - 1;
    } else {
      g1 = mid + 1;
    }
  }

  let g2 = 0;
  let d2 = donneesM1.length - 1;
  let idxFin = -1;
  while (g2 <= d2) {
    const mid = (g2 + d2) >>> 1;
    if (extraireTimestampSecondes(donneesM1[mid].time) <= tempsFinSec) {
      idxFin = mid;
      g2 = mid + 1;
    } else {
      d2 = mid - 1;
    }
  }

  if (idxDebut > idxFin || idxFin - idxDebut < 60) {
    return null;
  }

  const trancheM1 = donneesM1.slice(idxDebut, idxFin + 1);
  const bougiesLTF = agregerBougies(trancheM1, normaliserTfPourAgregation(choix));
  if (!bougiesLTF || bougiesLTF.length < 20) {
    return null;
  }

  const tempsLTFSec = bougiesLTF.map((b) => extraireTimestampSecondes(b.time));
  return { bougiesLTF, tempsLTFSec, labelTF: choix };
}

// ─── 📐 Fonctions Utilitaires Simples (1 fonction = 1 responsabilité) ─────────

/**
 * Calcule l'ATR 14 classique (Wilder) sur un tableau de bougies.
 *
 * Exemple :
 * const atrH1 = calculerATR14Simple(bougiesH1);
 */
function calculerATR14Simple(bougies: Bougie[]): number[] {
  const atr: number[] = new Array(bougies.length).fill(0);
  for (let i = 0; i < bougies.length; i++) {
    const b = bougies[i];
    if (i === 0) {
      atr[0] = Math.max(0.00001, b.high - b.low);
    } else {
      const prevClose = bougies[i - 1].close;
      const trueRange = Math.max(
        b.high - b.low,
        Math.abs(b.high - prevClose),
        Math.abs(b.low - prevClose)
      );
      atr[i] = i < 14
        ? (atr[i - 1] * i + trueRange) / (i + 1)
        : (atr[i - 1] * 13 + trueRange) / 14;
    }
  }
  return atr;
}

/**
 * Vérifie si la bougie à l'index `idx` est un sommet fractal confirmé sur `profondeur` barres.
 */
function estSommetFractal(bougies: Bougie[], idx: number, profondeur: number): boolean {
  if (idx - profondeur < 0 || idx + profondeur >= bougies.length) return false;
  const highRef = bougies[idx].high;
  for (let k = 1; k <= profondeur; k++) {
    if (bougies[idx - k].high > highRef) return false;
    if (bougies[idx + k].high >= highRef) return false;
  }
  return true;
}

/**
 * Vérifie si la bougie à l'index `idx` est un creux fractal confirmé sur `profondeur` barres.
 */
function estCreuxFractal(bougies: Bougie[], idx: number, profondeur: number): boolean {
  if (idx - profondeur < 0 || idx + profondeur >= bougies.length) return false;
  const lowRef = bougies[idx].low;
  for (let k = 1; k <= profondeur; k++) {
    if (bougies[idx - k].low < lowRef) return false;
    if (bougies[idx + k].low <= lowRef) return false;
  }
  return true;
}

/**
 * Recherche le dernier micro-pivot structurel (en H1 ou TF courant) à casser
 * juste après la bougie `indexSweep` pour valider un CHoCH.
 * - ACHAT (après Sweep SSL) : dernier micro-sommet juste au-dessus du creux de Sweep.
 * - VENTE (après Sweep BSL) : dernier micro-creux juste en-dessous du sommet de Sweep.
 *
 * 100 % causal : ne regarde jamais au-delà de `indexSweep`.
 */
function trouverMicroPivotPourChoch(
  bougiesChoch: Bougie[],
  indexSweep: number,
  direction: 'ACHAT' | 'VENTE',
  profondeurMicro: number,
  tempsDebutLiqSec: number,
  tempsChochSec: number[]
): { index: number; prix: number } | null {
  // On remonte au maximum 48 bougies (ex: 48h en H1) sans dépasser le pivot de liquidité d'origine
  const borneBasse = Math.max(profondeurMicro, indexSweep - 48);
  const borneHaute = Math.min(indexSweep - 1, bougiesChoch.length - 1 - profondeurMicro);

  // 1️⃣ Recherche du dernier vrai micro-pivot fractal confirmé avant le Sweep
  for (let p = borneHaute; p >= borneBasse; p--) {
    if (tempsChochSec[p] < tempsDebutLiqSec) break;

    if (direction === 'ACHAT') {
      let estHaut = true;
      const hRef = bougiesChoch[p].high;
      for (let k = 1; k <= profondeurMicro; k++) {
        if (p - k < 0 || p + k > indexSweep) { estHaut = false; break; }
        if (bougiesChoch[p - k].high > hRef || bougiesChoch[p + k].high >= hRef) { estHaut = false; break; }
      }
      if (estHaut && hRef > bougiesChoch[indexSweep].low) {
        return { index: p, prix: hRef };
      }
    } else {
      let estBas = true;
      const lRef = bougiesChoch[p].low;
      for (let k = 1; k <= profondeurMicro; k++) {
        if (p - k < 0 || p + k > indexSweep) { estBas = false; break; }
        if (bougiesChoch[p - k].low < lRef || bougiesChoch[p + k].low <= lRef) { estBas = false; break; }
      }
      if (estBas && lRef < bougiesChoch[indexSweep].high) {
        return { index: p, prix: lRef };
      }
    }
  }

  // 2️⃣ Secours simple si la jambe vers le Sweep était droite sans fractal interne
  const debutSecours = Math.max(borneBasse, indexSweep - Math.max(3, profondeurMicro + 2));
  if (debutSecours >= indexSweep) return null;

  let meilleurIdx = debutSecours;
  let meilleurPrix = direction === 'ACHAT' ? bougiesChoch[debutSecours].high : bougiesChoch[debutSecours].low;
  for (let p = debutSecours + 1; p < indexSweep; p++) {
    if (direction === 'ACHAT' && bougiesChoch[p].high > meilleurPrix) {
      meilleurPrix = bougiesChoch[p].high;
      meilleurIdx = p;
    } else if (direction === 'VENTE' && bougiesChoch[p].low < meilleurPrix) {
      meilleurPrix = bougiesChoch[p].low;
      meilleurIdx = p;
    }
  }

  return { index: meilleurIdx, prix: meilleurPrix };
}

/**
 * Trouve le premier index dans `tempsLTFSec` >= `tempsCibleSec` (recherche binaire).
 */
function trouverPremierIndexApres(tempsSec: number[], tempsCibleSec: number): number {
  let g = 0;
  let d = tempsSec.length - 1;
  let resultat = tempsSec.length;
  while (g <= d) {
    const mid = (g + d) >>> 1;
    if (tempsSec[mid] >= tempsCibleSec) {
      resultat = mid;
      d = mid - 1;
    } else {
      g = mid + 1;
    }
  }
  return resultat;
}

// ─── 🚀 Moteur Principal : Sweep HTF (H4) ➔ CHoCH LTF (H1) ──────────────────

/**
 * Détecte les Sweeps de liquidité (BSL / SSL) sur le graphique courant (ex: H4),
 * puis bascule automatiquement en H1 (ou TF choisi) dès qu'un Sweep est détecté
 * pour trouver le premier Mini-BOS / CHoCH de retournement.
 *
 * 100 % causal (zéro fuite du futur, compatible Bar-Replay bougie par bougie).
 *
 * Exemple :
 * const res = calculerMiniBosSweepChoch(bougiesH4, {
 *   timeframeChoch: 'H1',
 *   chartTimeframe: '4h',
 *   donneesM1: mesBougiesM1,
 *   profondeurLiquidite: 5,
 *   profondeurMicroStructure: 2
 * });
 */
export function calculerMiniBosSweepChoch(
  bougies: Bougie[],
  options: OptionsMiniBosSweepChoch = {}
): ResultatMiniBosSweepChoch {
  const boites: VisualBox[] = [];
  const lignes: VisualLine[] = [];
  const labels: VisualLabel[] = [];
  const signaux: SignalMiniBosSweepChoch[] = [];

  if (!bougies || bougies.length < 20) {
    return {
      signaux,
      timeframeChochEffectif: 'ACTUEL',
      statistiques: { totalSignaux: 0, totalAchats: 0, totalVentes: 0, totalViolents: 0 },
      primitives: { boites, lignes, labels },
    };
  }

  // 1️⃣ Lecture et sécurisation des paramètres
  const timeframeChochDemande = (options.timeframeChoch ?? 'H1').trim().toUpperCase();
  const profondeurLiq = Math.max(2, Math.min(20, Math.round(options.profondeurLiquidite ?? 5)));
  const maxBougiesSweepHTF = Math.max(1, Math.min(20, Math.round(options.maxBougiesSweep ?? 5)));
  const exigerReintegration = Boolean(options.exigerReintegrationSweep);
  const profondeurMicro = Math.max(1, Math.min(8, Math.round(options.profondeurMicroStructure ?? 2)));
  const delaiMaxChoch = Math.max(2, Math.min(60, Math.round(options.delaiMaxMiniBos ?? 24)));

  const ratioCorpsMinATR = Math.max(0, Number(options.ratioCorpsMinATR ?? 0));
  const ratioCorpsRangeMin = Math.max(0, Math.min(1, Number(options.ratioCorpsRangeMin ?? 0)));
  const seuilBadgeViolentATR = Math.max(0.5, Number(options.seuilBadgeViolentATR ?? 1.2));

  const activerAchat = options.activerAchat !== false;
  const activerVente = options.activerVente !== false;
  const maxLookback = Math.min(bougies.length, Math.max(50, Math.round(options.maxLookbackBars ?? 1000)));

  const afficherLigneLiquidite = options.afficherLigneLiquidite !== false;
  const afficherZoneSweep = options.afficherZoneSweep !== false;
  const afficherLabelDetaille = options.afficherLabelDetaille !== false;

  // 2️⃣ Préparation des timestamps HTF et reconstruction éventuelle des bougies H1 (LTF)
  const tempsGraphSec = bougies.map((b) => extraireTimestampSecondes(b.time));
  const donneesLTF = preparerBougiesChochLTF(
    bougies,
    tempsGraphSec,
    timeframeChochDemande,
    maxLookback,
    options.donneesM1,
    options.chartTimeframe
  );

  // Si on a les bougies H1 (LTF), on cherche le CHoCH dessus ; sinon on reste sur le TF du graphique
  const modeMTFActif = donneesLTF !== null;
  const bougiesChoch = modeMTFActif ? donneesLTF.bougiesLTF : bougies;
  const tempsChochSec = modeMTFActif ? donneesLTF.tempsLTFSec : tempsGraphSec;
  const timeframeChochEffectif = modeMTFActif
    ? donneesLTF.labelTF
    : (options.chartTimeframe ? options.chartTimeframe.toUpperCase() : 'ACTUEL');

  // Rapport entre 1 bougie HTF et 1 bougie CHoCH (ex: H4 / H1 = 4)
  const ratioTF = modeMTFActif
    ? Math.max(1, Math.round(convertirTfEnSecondes(options.chartTimeframe) / convertirTfEnSecondes(timeframeChochEffectif)))
    : 1;
  const maxBougiesSweepChoch = maxBougiesSweepHTF * ratioTF;

  // ATR 14 calculé sur le timeframe où le CHoCH est détecté (H1 si MTF actif)
  const atrChoch = calculerATR14Simple(bougiesChoch);

  // 3️⃣ Étape A — Détection 100 % causale des Sweeps BSL / SSL sur le graphique HTF (ex: H4)
  const indexDebut = Math.max(profondeurLiq * 2, bougies.length - maxLookback);
  const niveauxSSL: NiveauLiquiditePivot[] = [];
  const niveauxBSL: NiveauLiquiditePivot[] = [];

  interface EvenementSweepHTF {
    direction: 'ACHAT' | 'VENTE';
    pivotLiq: NiveauLiquiditePivot;
    indexSweepHTF: number;
    tempsDebutSweepSec: number;
  }

  const evenementsSweep: EvenementSweepHTF[] = [];

  for (let i = indexDebut; i < bougies.length; i++) {
    const b = bougies[i];

    // Enregistrement causal des nouveaux pivots de liquidité confirmés à `i`
    const idxCandidat = i - profondeurLiq;
    if (idxCandidat >= profondeurLiq) {
      if (estCreuxFractal(bougies, idxCandidat, profondeurLiq)) {
        niveauxSSL.push({
          id: `ssl-${idxCandidat}`,
          type: 'SSL',
          prix: bougies[idxCandidat].low,
          index: idxCandidat,
          temps: bougies[idxCandidat].time,
          tempsSec: tempsGraphSec[idxCandidat],
          estBalaye: false,
        });
        if (niveauxSSL.length > 40) niveauxSSL.shift();
      }

      if (estSommetFractal(bougies, idxCandidat, profondeurLiq)) {
        niveauxBSL.push({
          id: `bsl-${idxCandidat}`,
          type: 'BSL',
          prix: bougies[idxCandidat].high,
          index: idxCandidat,
          temps: bougies[idxCandidat].time,
          tempsSec: tempsGraphSec[idxCandidat],
          estBalaye: false,
        });
        if (niveauxBSL.length > 40) niveauxBSL.shift();
      }
    }

    // Détection Sweep SSL (pour ACHAT)
    if (activerAchat) {
      let sslBalaye: NiveauLiquiditePivot | null = null;
      for (let k = niveauxSSL.length - 1; k >= 0; k--) {
        const niv = niveauxSSL[k];
        if (!niv.estBalaye && b.low < niv.prix) {
          niv.estBalaye = true;
          if (!sslBalaye || niv.prix < sslBalaye.prix) sslBalaye = niv;
        }
      }
      if (sslBalaye) {
        evenementsSweep.push({
          direction: 'ACHAT',
          pivotLiq: sslBalaye,
          indexSweepHTF: i,
          tempsDebutSweepSec: tempsGraphSec[i],
        });
      }
    }

    // Détection Sweep BSL (pour VENTE)
    if (activerVente) {
      let bslBalaye: NiveauLiquiditePivot | null = null;
      for (let k = niveauxBSL.length - 1; k >= 0; k--) {
        const niv = niveauxBSL[k];
        if (!niv.estBalaye && b.high > niv.prix) {
          niv.estBalaye = true;
          if (!bslBalaye || niv.prix > bslBalaye.prix) bslBalaye = niv;
        }
      }
      if (bslBalaye) {
        evenementsSweep.push({
          direction: 'VENTE',
          pivotLiq: bslBalaye,
          indexSweepHTF: i,
          tempsDebutSweepSec: tempsGraphSec[i],
        });
      }
    }
  }

  // 4️⃣ Étape B — Pour chaque Sweep détecté en HTF, recherche immédiate du CHoCH en H1 (LTF)
  // Évite les doublons si deux Sweeps très proches valident exactement la même bougie CHoCH
  const clesDejaSignalees = new Set<string>();

  for (const evt of evenementsSweep) {
    const estAchat = evt.direction === 'ACHAT';
    const nivPrix = evt.pivotLiq.prix;

    // 4A. Trouver la 1re bougie H1 (dans la bougie H4 de Sweep) qui perce effectivement le niveau
    const idxDepartRecherche = modeMTFActif
      ? trouverPremierIndexApres(tempsChochSec, evt.tempsDebutSweepSec)
      : evt.indexSweepHTF;

    if (idxDepartRecherche >= bougiesChoch.length) continue;

    let idxSweepChoch = -1;
    const borneFinBougieHTF = Math.min(bougiesChoch.length - 1, idxDepartRecherche + ratioTF + 1);
    for (let j = idxDepartRecherche; j <= borneFinBougieHTF; j++) {
      const aPerce = estAchat ? bougiesChoch[j].low < nivPrix : bougiesChoch[j].high > nivPrix;
      if (aPerce) {
        idxSweepChoch = j;
        break;
      }
    }
    if (idxSweepChoch === -1) idxSweepChoch = idxDepartRecherche;

    // 4B. Identifier le micro-pivot H1 qui protégeait la poussée vers le Sweep
    const microInitial = trouverMicroPivotPourChoch(
      bougiesChoch,
      idxSweepChoch,
      evt.direction,
      profondeurMicro,
      evt.pivotLiq.tempsSec,
      tempsChochSec
    );
    if (!microInitial) continue;

    let microPivotIdx = microInitial.index;
    let microPivotPrix = microInitial.prix;
    let indexExtremeChoch = idxSweepChoch;
    let prixExtreme = estAchat ? bougiesChoch[idxSweepChoch].low : bougiesChoch[idxSweepChoch].high;
    let nbBougiesHorsNiveau = 0;
    let aReintegre = false;

    // 4C. Balayage causal bougie par bougie en H1 jusqu'au déclenchement du CHoCH
    const limiteScan = Math.min(bougiesChoch.length - 1, idxSweepChoch + delaiMaxChoch);
    for (let j = idxSweepChoch; j <= limiteScan; j++) {
      const bj = bougiesChoch[j];

      // Suivi de l'extrême du Sweep et du temps passé hors niveau
      if (estAchat) {
        if (bj.low < prixExtreme) {
          prixExtreme = bj.low;
          indexExtremeChoch = j;
        }
        if (bj.low < nivPrix) nbBougiesHorsNiveau++;
        if (bj.close > nivPrix) aReintegre = true;
      } else {
        if (bj.high > prixExtreme) {
          prixExtreme = bj.high;
          indexExtremeChoch = j;
        }
        if (bj.high > nivPrix) nbBougiesHorsNiveau++;
        if (bj.close < nivPrix) aReintegre = true;
      }

      // Si le prix s'installe trop longtemps au-delà du niveau, ce n'est plus un Sweep mais une vraie cassure
      if (nbBougiesHorsNiveau > maxBougiesSweepChoch) {
        break;
      }

      // Mise à jour causale du micro-pivot H1 si un micro-pivot plus frais se confirme avant le CHoCH
      const candMicro = j - profondeurMicro;
      if (candMicro > microPivotIdx && candMicro < j) {
        if (estAchat && estSommetFractal(bougiesChoch, candMicro, profondeurMicro) && bougiesChoch[candMicro].high < microPivotPrix) {
          microPivotIdx = candMicro;
          microPivotPrix = bougiesChoch[candMicro].high;
        } else if (!estAchat && estCreuxFractal(bougiesChoch, candMicro, profondeurMicro) && bougiesChoch[candMicro].low > microPivotPrix) {
          microPivotIdx = candMicro;
          microPivotPrix = bougiesChoch[candMicro].low;
        }
      }

      // Vérification de la cassure en clôture H1 (Mini-BOS / CHoCH)
      const aCasseChoch = estAchat ? bj.close > microPivotPrix : bj.close < microPivotPrix;
      if (aCasseChoch && (!exigerReintegration || aReintegre)) {
        const corps = Math.abs(bj.close - bj.open);
        const range = Math.max(0.00001, bj.high - bj.low);
        const atrCourant = Math.max(0.00001, atrChoch[j]);
        const violenceATR = Number((corps / atrCourant).toFixed(2));
        const netteteCorps = Number((corps / range).toFixed(2));

        if (violenceATR >= ratioCorpsMinATR && netteteCorps >= ratioCorpsRangeMin) {
          // Projection des dates H1 sur le graphique principal (ex: H4)
          const projSweep = modeMTFActif
            ? projeterTimestampSurGraphique(tempsChochSec[indexExtremeChoch], bougies, tempsGraphSec)
            : { index: indexExtremeChoch, time: bougies[indexExtremeChoch].time };
          const projMicro = modeMTFActif
            ? projeterTimestampSurGraphique(tempsChochSec[microPivotIdx], bougies, tempsGraphSec)
            : { index: microPivotIdx, time: bougies[microPivotIdx].time };
          const projSignal = modeMTFActif
            ? projeterTimestampSurGraphique(tempsChochSec[j], bougies, tempsGraphSec)
            : { index: j, time: bougies[j].time };

          const cleUnique = `${evt.direction}-${projSignal.index}-${Math.round(microPivotPrix * 100000)}`;
          if (!clesDejaSignalees.has(cleUnique)) {
            clesDejaSignalees.add(cleUnique);
            signaux.push({
              id: `choch-${estAchat ? 'buy' : 'sell'}-${projSignal.index}-${j}`,
              direction: evt.direction,
              timeframeChoch: timeframeChochEffectif,
              typeLiquidite: evt.pivotLiq.type,
              indexPivotLiquidite: evt.pivotLiq.index,
              tempsPivotLiquidite: evt.pivotLiq.temps,
              niveauLiquidite: nivPrix,
              indexSweep: projSweep.index,
              tempsSweep: projSweep.time,
              prixExtremeSweep: prixExtreme,
              nbBougiesSweep: nbBougiesHorsNiveau,
              indexMicroPivot: projMicro.index,
              tempsMicroPivot: projMicro.time,
              niveauMiniBos: microPivotPrix,
              indexSignal: projSignal.index,
              tempsSignal: projSignal.time,
              tempsExactChochSec: tempsChochSec[j],
              prixEntree: bj.close,
              violenceATR,
              netteteCorps,
              estViolent: violenceATR >= seuilBadgeViolentATR && netteteCorps >= 0.6,
              delaiSweepVersBos: j - idxSweepChoch,
            });
          }
        }
        // Un Sweep ne déclenche qu'un seul CHoCH
        break;
      }
    }
  }

  // 5️⃣ Construction des primitives visuelles propres sur le graphique
  for (const sig of signaux) {
    const estAchat = sig.direction === 'ACHAT';
    const couleurPrincipale = estAchat ? '#10b981' : '#ef4444';
    const couleurFondBadge = estAchat ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)';
    const tagTF = modeMTFActif ? ` ${sig.timeframeChoch}` : '';

    // A. Ligne pointillée de la liquidité balayée (du pivot HTF jusqu'au Sweep)
    if (afficherLigneLiquidite) {
      lignes.push({
        id: `${sig.id}-liq`,
        prix: sig.niveauLiquidite,
        dateDebut: sig.tempsPivotLiquidite,
        dateFin: sig.tempsSweep,
        couleur: '#f59e0b',
        epaisseur: 1.5,
        style: 'dashed',
        label: estAchat ? '💰 SSL Sweep' : '💰 BSL Sweep',
      });
    }

    // B. Boîte discrète de la zone de prise de liquidité (entre niveau balayé et extrême du Sweep)
    if (afficherZoneSweep) {
      boites.push({
        id: `${sig.id}-zone-sweep`,
        prixHaut: Math.max(sig.niveauLiquidite, sig.prixExtremeSweep),
        prixBas: Math.min(sig.niveauLiquidite, sig.prixExtremeSweep),
        dateDebut: sig.tempsSweep,
        dateFin: sig.tempsSignal,
        couleurFond: 'rgba(245, 158, 11, 0.14)',
        couleurBordure: 'rgba(245, 158, 11, 0.55)',
      });
    }

    // C. Ligne pleine du Mini-BOS / CHoCH (niveau exact H1 cassé)
    lignes.push({
      id: `${sig.id}-minibos`,
      prix: sig.niveauMiniBos,
      dateDebut: sig.tempsMicroPivot,
      dateFin: sig.tempsSignal,
      couleur: couleurPrincipale,
      epaisseur: sig.estViolent ? 2.6 : 1.8,
      style: 'solid',
      label: sig.estViolent ? `🔥 CHoCH${tagTF}` : `⚡ CHoCH${tagTF}`,
    });

    // D. Badge clair sur la bougie du graphique où le CHoCH a clôturé
    const bgSig = bougies[sig.indexSignal];
    const icone = estAchat ? (sig.estViolent ? '🔥⬆️' : '⬆️') : (sig.estViolent ? '🔥⬇️' : '⬇️');
    const texteLabel = afficherLabelDetaille
      ? `${icone} CHoCH${tagTF} (${sig.violenceATR}x ATR)`
      : `${icone} CHoCH${tagTF}`;

    labels.push({
      id: `${sig.id}-lbl`,
      prix: estAchat ? bgSig.low : bgSig.high,
      date: sig.tempsSignal,
      texte: texteLabel,
      couleur: couleurPrincipale,
      couleurFond: couleurFondBadge,
      position: estAchat ? 'below' : 'above',
    });
  }

  // 6️⃣ Statistiques globales de synthèse
  let totalAchats = 0;
  let totalVentes = 0;
  let totalViolents = 0;
  for (const s of signaux) {
    if (s.direction === 'ACHAT') totalAchats++;
    else totalVentes++;
    if (s.estViolent) totalViolents++;
  }

  return {
    signaux,
    timeframeChochEffectif,
    statistiques: {
      totalSignaux: signaux.length,
      totalAchats,
      totalVentes,
      totalViolents,
    },
    primitives: { boites, lignes, labels },
  };
}
