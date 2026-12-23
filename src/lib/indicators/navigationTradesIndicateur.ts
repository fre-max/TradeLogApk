import type { Bougie } from '@/lib/chartDataHelper';
import { normaliserTempsAnnotationEnSecondes } from '@/types/annotationTrade';
import type { IndicatorExecutionResult } from '@/types/indicatorScript';

/**
 * Représente un point de navigation (trade, setup, signal ou clôture)
 * vers lequel les boutons ◀ / ▶ du dock Replay peuvent sauter.
 */
export interface PointNavigationIndicateur {
  id: string;
  tempsSec: number;
  label: string;
  direction?: 'long' | 'short';
}

/**
 * Convertit une valeur de temps (secondes, millisecondes, ISO) en secondes Unix.
 * Si le timestamp est absent ou invalide, tente une résolution via l'index de bougie.
 *
 * Exemple :
 * const ts = resoudreTempsSec(undefined, 12, bougies); // -> bougies[12].time en secondes
 */
function resoudreTempsSec(
  valeurTemps: unknown,
  indexBougie: unknown,
  bougies: Bougie[]
): number {
  const tempsDirect = normaliserTempsAnnotationEnSecondes(valeurTemps);
  if (tempsDirect > 0) return tempsDirect;

  if (
    typeof indexBougie === 'number' &&
    Number.isInteger(indexBougie) &&
    indexBougie >= 0 &&
    indexBougie < bougies.length
  ) {
    return normaliserTempsAnnotationEnSecondes(bougies[indexBougie].time);
  }

  return 0;
}

/**
 * Normalise une direction textuelle libre vers 'long' ou 'short'.
 *
 * Exemple :
 * normaliserDirection('ACHAT'); // 'long'
 * normaliserDirection('sell');  // 'short'
 */
function normaliserDirection(valeur: unknown): 'long' | 'short' | undefined {
  if (typeof valeur !== 'string') return undefined;
  const texte = valeur.trim().toLowerCase();
  if (/\b(long|buy|achat)\b/.test(texte) || texte.includes('bull')) {
    return 'long';
  }
  if (/\b(short|sell|vente)\b/.test(texte) || texte.includes('bear')) {
    return 'short';
  }
  return undefined;
}

/**
 * Trie par date croissante et supprime les doublons partageant exactement le même timestamp.
 * Garde le premier élément rencontré pour chaque seconde Unix.
 *
 * Exemple :
 * trierEtDedoublonner([{ id: '2', tempsSec: 200, label: 'B' }, { id: '1', tempsSec: 100, label: 'A' }]);
 */
function trierEtDedoublonner(points: PointNavigationIndicateur[]): PointNavigationIndicateur[] {
  const tries = [...points].sort((a, b) => a.tempsSec - b.tempsSec);
  const vus = new Set<number>();
  const uniques: PointNavigationIndicateur[] = [];

  for (const point of tries) {
    if (point.tempsSec <= 0 || vus.has(point.tempsSec)) continue;
    vus.add(point.tempsSec);
    uniques.push(point);
  }

  return uniques;
}

/**
 * Vérifie si un label visuel correspond à un bandeau d'information (HUD / légende / stats)
 * qu'il ne faut surtout pas traiter comme un signal navigable.
 */
function estLabelInformatif(id: unknown, texte: unknown): boolean {
  const idMin = typeof id === 'string' ? id.toLowerCase() : '';
  if (
    idMin.includes('hud') ||
    idMin.includes('bandeau') ||
    idMin.includes('resume') ||
    idMin.includes('stat') ||
    idMin.includes('legende')
  ) {
    return true;
  }

  const textePropre = typeof texte === 'string' ? texte.trim() : '';
  if (!textePropre) return true;
  if (textePropre.startsWith('📊') || textePropre.startsWith('🛣️ Bot')) {
    return true;
  }

  return false;
}

/**
 * Extrait une liste chronologique de points navigables à partir du résultat d'exécution
 * d'un indicateur (Bot 1/2/3/4, Orchestrateur SMC, Sandbox, Clôtures Horaires ou script importé).
 *
 * On s'arrête dès qu'une source prioritaire produit au moins 1 point valide afin de ne pas
 * mélanger les vrais trades d'un bot avec ses étiquettes secondaires (TP, SL, HUD).
 *
 * Exemple :
 * const points = extrairePointsNavigationIndicateur(resultat, donneesCompletes);
 * // [{ id: 'trade-0', tempsSec: 1700000000, label: 'LONG (+2.5R)', direction: 'long' }]
 */
export function extrairePointsNavigationIndicateur(
  resultat: IndicatorExecutionResult | null,
  bougies: Bougie[]
): PointNavigationIndicateur[] {
  if (!resultat || typeof resultat !== 'object') return [];

  const donnees = resultat.donnees || {};

  // 1️⃣ Source prioritaire : les trades complets (Bot 1, Bot 2, Bot 3, Bot 4)
  if (Array.isArray(donnees.trades) && donnees.trades.length > 0) {
    const pointsTrades: PointNavigationIndicateur[] = [];

    for (let i = 0; i < donnees.trades.length; i++) {
      const t = donnees.trades[i];
      if (!t || typeof t !== 'object') continue;

      const tempsSec = resoudreTempsSec(
        t.dateEntree ?? t.tempsEntree ?? t.date ?? t.time,
        t.indexEntree ?? t.index,
        bougies
      );
      if (tempsSec <= 0) continue;

      const direction = normaliserDirection(t.direction ?? t.type);
      const libelleDir = direction === 'long' ? 'LONG' : direction === 'short' ? 'SHORT' : 'TRADE';

      // Affiche le résultat en R s'il est disponible, sinon le statut ou motif de sortie
      const rBrut = t.resultatRNet ?? t.resultatR;
      let detail = '';
      if (typeof rBrut === 'number' && Number.isFinite(rBrut)) {
        const signe = rBrut > 0 ? '+' : '';
        detail = `${signe}${rBrut.toFixed(1)}R`;
      } else if (typeof (t.motifSortie ?? t.statut) === 'string' && String(t.motifSortie ?? t.statut).trim()) {
        detail = String(t.motifSortie ?? t.statut).trim();
      } else {
        detail = 'EN COURS';
      }

      pointsTrades.push({
        id: typeof t.id === 'string' && t.id ? t.id : `trade-${i}`,
        tempsSec,
        label: `${libelleDir} (${detail})`,
        direction,
      });
    }

    const uniques = trierEtDedoublonner(pointsTrades);
    if (uniques.length > 0) return uniques;
  }

  // 2️⃣ Source 2 : les setups structurels (Orchestrateur SMC, etc.)
  if (Array.isArray(donnees.setups) && donnees.setups.length > 0) {
    const pointsSetups: PointNavigationIndicateur[] = [];

    for (let i = 0; i < donnees.setups.length; i++) {
      const s = donnees.setups[i];
      if (!s || typeof s !== 'object') continue;

      const tempsSec = resoudreTempsSec(
        s.tempsConfirmation ?? s.tempsDoji ?? s.temps ?? s.date,
        s.indexConfirmation ?? s.indexDoji ?? s.index,
        bougies
      );
      if (tempsSec <= 0) continue;

      const direction = normaliserDirection(s.type ?? s.direction);
      const libelleBase = typeof s.type === 'string' && s.type.trim()
        ? s.type.trim().toUpperCase()
        : direction === 'long'
          ? 'ACHAT'
          : direction === 'short'
            ? 'VENTE'
            : 'SETUP';
      const statut = typeof s.statut === 'string' && s.statut.trim() ? ` (${s.statut.trim()})` : '';

      pointsSetups.push({
        id: typeof s.id === 'string' && s.id ? s.id : `setup-${i}`,
        tempsSec,
        label: `${libelleBase}${statut}`,
        direction,
      });
    }

    const uniques = trierEtDedoublonner(pointsSetups);
    if (uniques.length > 0) return uniques;
  }

  // 3️⃣ Source 3 : les signaux ponctuels (Sandbox Doji, Sweep/Spring, Mini BOS, Liquidation)
  if (Array.isArray(donnees.signaux) && donnees.signaux.length > 0) {
    const pointsSignaux: PointNavigationIndicateur[] = [];

    for (let i = 0; i < donnees.signaux.length; i++) {
      const s = donnees.signaux[i];
      if (!s || typeof s !== 'object') continue;

      const tempsSec = resoudreTempsSec(
        s.temps ?? s.date ?? s.time ?? s.tempsSignal,
        s.indexBougie ?? s.indexSignal ?? s.index,
        bougies
      );
      if (tempsSec <= 0) continue;

      const direction = normaliserDirection(s.direction ?? s.type);
      const texteSignal = String(s.direction ?? s.type ?? s.label ?? 'Signal').trim();

      pointsSignaux.push({
        id: typeof s.id === 'string' && s.id ? s.id : `signal-${i}`,
        tempsSec,
        label: texteSignal || 'Signal',
        direction,
      });
    }

    const uniques = trierEtDedoublonner(pointsSignaux);
    if (uniques.length > 0) return uniques;
  }

  // 4️⃣ Source 4 : les bougies marquées (Clôtures Horaires 00h / 16h / 20h)
  if (Array.isArray(donnees.bougiesMarquees) && donnees.bougiesMarquees.length > 0) {
    const pointsBougies: PointNavigationIndicateur[] = [];

    for (let i = 0; i < donnees.bougiesMarquees.length; i++) {
      const b = donnees.bougiesMarquees[i];
      if (!b || typeof b !== 'object') continue;

      const tempsSec = resoudreTempsSec(
        b.tempsOuverture ?? b.temps,
        b.index,
        bougies
      );
      if (tempsSec <= 0) continue;

      const heure = typeof b.labelHeure === 'string' ? b.labelHeure.trim() : '';
      pointsBougies.push({
        id: typeof b.id === 'string' && b.id ? b.id : `bougie-${i}`,
        tempsSec,
        label: heure ? `Clôture ${heure}` : 'Clôture marquée',
      });
    }

    const uniques = trierEtDedoublonner(pointsBougies);
    if (uniques.length > 0) return uniques;
  }

  // 5️⃣ Repli générique : étiquettes visuelles des indicateurs importés (.js)
  const labels = resultat.primitives?.labels;
  if (Array.isArray(labels) && labels.length > 0) {
    const pointsLabels: PointNavigationIndicateur[] = [];

    for (let i = 0; i < labels.length; i++) {
      const l = labels[i];
      if (!l || typeof l !== 'object') continue;
      if (estLabelInformatif(l.id, l.texte)) continue;

      const tempsSec = normaliserTempsAnnotationEnSecondes(l.date);
      if (tempsSec <= 0) continue;

      const texte = String(l.texte).trim();
      pointsLabels.push({
        id: typeof l.id === 'string' && l.id ? l.id : `label-${i}`,
        tempsSec,
        label: texte,
        direction: normaliserDirection(texte),
      });
    }

    return trierEtDedoublonner(pointsLabels);
  }

  return [];
}

/**
 * Trouve le point de navigation précédent ou suivant par rapport au timestamp courant du Replay.
 * Boucle proprement au début ou à la fin de la liste lorsqu'on atteint une extrémité.
 *
 * Exemple :
 * const cible = trouverProchainPointNavigation(points, tempsCourantSec, 'suivant');
 * if (cible) sauterVersTimestampReplay(cible.point.tempsSec * 1000, 0, cible.point.label);
 */
export function trouverProchainPointNavigation(
  points: PointNavigationIndicateur[],
  tempsCourantSec: number,
  direction: 'precedent' | 'suivant'
): { point: PointNavigationIndicateur; index: number } | null {
  if (!Array.isArray(points) || points.length === 0) return null;

  if (direction === 'suivant') {
    for (let i = 0; i < points.length; i++) {
      if (points[i].tempsSec > tempsCourantSec) {
        return { point: points[i], index: i };
      }
    }
    // Fin de la liste atteinte : on revient au tout premier point
    return { point: points[0], index: 0 };
  }

  // Recherche du dernier point strictement antérieur au curseur actuel
  for (let i = points.length - 1; i >= 0; i--) {
    if (points[i].tempsSec < tempsCourantSec) {
      return { point: points[i], index: i };
    }
  }
  // Début de la liste atteint : on boucle sur le tout dernier point
  const dernierIndex = points.length - 1;
  return { point: points[dernierIndex], index: dernierIndex };
}
