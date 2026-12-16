/**
 * Types et helpers pour l'environnement « Annotation Vérité Terrain » sur les trades.
 * Permet de marquer directement sur le graphique la vision manuelle du trader
 * (Overmitigation, Ligne de Départ, Point Clé Purge/BOS, Aimant TP) et de la
 * stocker proprement dans `trade.backtest_context.annotations_manuelles`.
 */

export type TypeAnnotationManuelle =
  | 'overmitigation'
  | 'ligne_depart'
  | 'point_cle_structure'
  | 'aimant_tp';

export type OutilAnnotationId =
  | 'annot-overmitigation'
  | 'annot-ligne-depart'
  | 'annot-point-cle'
  | 'annot-aimant-tp';

export interface AnnotationManuelleTrade {
  id: string;
  type: TypeAnnotationManuelle;
  forme: 'rectangle' | 'point_niveau';
  timeframe: string; // Unité de temps sur laquelle l'annotation a été posée (ex: '4h', '1h', '15m')
  tempsDebut: number; // Timestamp Unix en secondes
  tempsFin: number;   // Timestamp Unix en secondes
  prixBas: number;
  prixHaut: number;
  note?: string;
  creeLe: string;     // Date ISO
}

export interface ConfigAnnotationVisuelle {
  type: TypeAnnotationManuelle;
  outilId: OutilAnnotationId;
  forme: 'rectangle' | 'point_niveau';
  ancres: 1 | 2;
  icone: string;
  labelCourt: string;
  description: string;
  couleurBordure: string;
  couleurFond: string;
}

export const CONFIG_ANNOTATIONS_MANUELLES: Record<TypeAnnotationManuelle, ConfigAnnotationVisuelle> = {
  overmitigation: {
    type: 'overmitigation',
    outilId: 'annot-overmitigation',
    forme: 'rectangle',
    ancres: 2,
    icone: '🟠',
    labelCourt: 'Overmitigation',
    description: 'Zone d\'Overmitigation (2 clics : coin début puis coin fin)',
    couleurBordure: '#f59e0b',
    couleurFond: 'rgba(245, 158, 11, 0.18)',
  },
  ligne_depart: {
    type: 'ligne_depart',
    outilId: 'annot-ligne-depart',
    forme: 'rectangle',
    ancres: 2,
    icone: '🔵',
    labelCourt: 'Ligne Départ',
    description: 'Ligne de Départ (2 clics : englobant les bougies de départ)',
    couleurBordure: '#06b6d4',
    couleurFond: 'rgba(6, 182, 212, 0.22)',
  },
  point_cle_structure: {
    type: 'point_cle_structure',
    outilId: 'annot-point-cle',
    forme: 'point_niveau',
    ancres: 1,
    icone: '🟣',
    labelCourt: 'Purge / BOS',
    description: 'Point clé Purge ou BOS (1 clic sur le niveau structurel)',
    couleurBordure: '#a855f7',
    couleurFond: 'rgba(168, 85, 247, 0.22)',
  },
  aimant_tp: {
    type: 'aimant_tp',
    outilId: 'annot-aimant-tp',
    forme: 'point_niveau',
    ancres: 1,
    icone: '🎯',
    labelCourt: 'Aimant TP',
    description: 'Aimant / Cible TP (1 clic sur le repère exact du Take Profit)',
    couleurBordure: '#10b981',
    couleurFond: 'rgba(16, 185, 129, 0.22)',
  },
};

/**
 * Convertit un identifiant d'outil graphique (`annot-*`) vers son type métier.
 *
 * Exemple :
 * const type = outilIdVersTypeAnnotation('annot-overmitigation'); // 'overmitigation'
 */
export function outilIdVersTypeAnnotation(outilId: string | null | undefined): TypeAnnotationManuelle | null {
  if (!outilId) return null;
  for (const config of Object.values(CONFIG_ANNOTATIONS_MANUELLES)) {
    if (config.outilId === outilId) return config.type;
  }
  return null;
}

/**
 * Normalise n'importe quel format de timestamp (secondes, millisecondes ou chaîne ISO)
 * en secondes Unix entières pour garantir un stockage uniforme dans Supabase.
 *
 * Exemple :
 * normaliserTempsAnnotationEnSecondes(1708934400000); // 1708934400
 */
export function normaliserTempsAnnotationEnSecondes(temps: unknown): number {
  if (typeof temps === 'number' && Number.isFinite(temps)) {
    return temps > 1e11 ? Math.floor(temps / 1000) : Math.floor(temps);
  }
  if (typeof temps === 'string' && temps.trim().length > 0) {
    const brut = temps.trim();
    const num = Number(brut);
    if (Number.isFinite(num)) {
      return num > 1e11 ? Math.floor(num / 1000) : Math.floor(num);
    }
    const ms = Date.parse(brut);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000);
  }
  return 0;
}

/**
 * Extrait proprement la liste des annotations manuelles stockées dans `trade.backtest_context`.
 *
 * Exemple :
 * const annots = extraireAnnotationsDuTrade(trade);
 */
export function extraireAnnotationsDuTrade(
  trade: { backtest_context?: any } | null | undefined
): AnnotationManuelleTrade[] {
  const brut = trade?.backtest_context?.annotations_manuelles;
  if (!Array.isArray(brut)) return [];

  const resultat: AnnotationManuelleTrade[] = [];
  for (const item of brut) {
    if (!item || typeof item !== 'object') continue;
    const type = item.type as TypeAnnotationManuelle;
    if (!CONFIG_ANNOTATIONS_MANUELLES[type]) continue;

    const tempsDebut = normaliserTempsAnnotationEnSecondes(item.tempsDebut);
    const tempsFin = normaliserTempsAnnotationEnSecondes(item.tempsFin);
    const prixBas = Number(item.prixBas);
    const prixHaut = Number(item.prixHaut);
    if (!Number.isFinite(prixBas) || !Number.isFinite(prixHaut) || tempsDebut <= 0) continue;

    resultat.push({
      id: typeof item.id === 'string' && item.id ? item.id : crypto.randomUUID(),
      type,
      forme: item.forme === 'point_niveau' ? 'point_niveau' : CONFIG_ANNOTATIONS_MANUELLES[type].forme,
      timeframe: typeof item.timeframe === 'string' && item.timeframe ? item.timeframe : '4h',
      tempsDebut: Math.min(tempsDebut, tempsFin > 0 ? tempsFin : tempsDebut),
      tempsFin: Math.max(tempsDebut, tempsFin > 0 ? tempsFin : tempsDebut),
      prixBas: Math.min(prixBas, prixHaut),
      prixHaut: Math.max(prixBas, prixHaut),
      note: typeof item.note === 'string' ? item.note : undefined,
      creeLe: typeof item.creeLe === 'string' ? item.creeLe : new Date().toISOString(),
    });
  }
  return resultat;
}
