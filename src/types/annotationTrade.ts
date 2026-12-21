/**
 * Types et helpers pour l'environnement « Atelier de Tri & Annotation Vérité Terrain » sur les trades.
 * Permet de :
 * 1. Classifier chaque trade de la base (Retenu Autoroute, Cas limite / Piège, Exclu / Hors setup).
 * 2. Marquer directement sur le graphique la lecture manuelle exacte du trader
 *    (Avant-Départ, Autoroute Overmitigée, Ligne de Départ, Sprint, Purge/BOS, Aimant TP).
 * 3. Stocker le tout proprement dans `trade.backtest_context`.
 */

export type TypeAnnotationManuelle =
  | 'avant_depart'
  | 'overmitigation'
  | 'ligne_depart'
  | 'sprint_depart'
  | 'point_cle_structure'
  | 'aimant_tp';

export type OutilAnnotationId =
  | 'annot-avant-depart'
  | 'annot-overmitigation'
  | 'annot-ligne-depart'
  | 'annot-sprint-depart'
  | 'annot-point-cle'
  | 'annot-aimant-tp';

export type StatutTriBot =
  | 'a_trier'
  | 'retenu_autoroute'
  | 'cas_limite_piege'
  | 'exclu_hors_setup';

export type QualiteSetupTri = 'A+' | 'standard' | 'piege_perdant';

export interface ClassificationTradeBot {
  statutTri: StatutTriBot;
  qualiteSetup?: QualiteSetupTri;
  noteTri?: string;
  modifieLe: string; // Date ISO
}

export const LABELS_STATUT_TRI: Record<
  StatutTriBot,
  { icone: string; court: string; classeBadge: string }
> = {
  a_trier: {
    icone: '⏳',
    court: 'À trier',
    classeBadge: 'bg-slate-700/60 text-slate-200 border-slate-500/40',
  },
  retenu_autoroute: {
    icone: '✅',
    court: 'Retenu Autoroute',
    classeBadge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  cas_limite_piege: {
    icone: '⚠️',
    court: 'Cas limite / Piège',
    classeBadge: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  exclu_hors_setup: {
    icone: '🚫',
    court: 'Exclu',
    classeBadge: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  },
};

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
  avant_depart: {
    type: 'avant_depart',
    outilId: 'annot-avant-depart',
    forme: 'rectangle',
    ancres: 2,
    icone: '🟣',
    labelCourt: 'Avant-Départ',
    description: 'Ce qui est fait avant le départ (accumulation, purge, manipulation — 2 clics)',
    couleurBordure: '#8b5cf6',
    couleurFond: 'rgba(139, 92, 246, 0.20)',
  },
  overmitigation: {
    type: 'overmitigation',
    outilId: 'annot-overmitigation',
    forme: 'rectangle',
    ancres: 2,
    icone: '🟠',
    labelCourt: 'Autoroute Overmit.',
    description: 'Autoroute Overmitigée dégagée avant le sprint (2 clics)',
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
    description: "Ligne de Départ juste avant le sprint sur l'autoroute (2 clics)",
    couleurBordure: '#06b6d4',
    couleurFond: 'rgba(6, 182, 212, 0.22)',
  },
  sprint_depart: {
    type: 'sprint_depart',
    outilId: 'annot-sprint-depart',
    forme: 'rectangle',
    ancres: 2,
    icone: '⚡',
    labelCourt: 'Sprint',
    description: "Sprint / Cassure franche au départ sur l'autoroute (2 clics)",
    couleurBordure: '#eab308',
    couleurFond: 'rgba(234, 179, 8, 0.20)',
  },
  point_cle_structure: {
    type: 'point_cle_structure',
    outilId: 'annot-point-cle',
    forme: 'point_niveau',
    ancres: 1,
    icone: '📍',
    labelCourt: 'Purge / BOS',
    description: 'Niveau structurel précis de Purge ou BOS (1 clic)',
    couleurBordure: '#d946ef',
    couleurFond: 'rgba(217, 70, 239, 0.22)',
  },
  aimant_tp: {
    type: 'aimant_tp',
    outilId: 'annot-aimant-tp',
    forme: 'point_niveau',
    ancres: 1,
    icone: '🎯',
    labelCourt: 'Aimant TP',
    description: "Aimant / Fin d'autoroute visé pour le Take Profit (1 clic)",
    couleurBordure: '#10b981',
    couleurFond: 'rgba(16, 185, 129, 0.22)',
  },
};

/**
 * Extrait proprement la classification de tri stockée dans `trade.backtest_context.classification_bot`.
 * Ne modifie jamais automatiquement `statutTri` même si des annotations existent déjà :
 * seul un tri explicite de l'utilisateur change le statut (zéro confusion dans les filtres).
 *
 * Exemple :
 * const cls = extraireClassificationDuTrade(trade);
 * console.log(cls.statutTri); // 'a_trier' | 'retenu_autoroute' | 'cas_limite_piege' | 'exclu_hors_setup'
 */
export function extraireClassificationDuTrade(
  trade: { backtest_context?: any } | null | undefined
): ClassificationTradeBot {
  const brut = trade?.backtest_context?.classification_bot;
  const statutsValides: StatutTriBot[] = [
    'a_trier',
    'retenu_autoroute',
    'cas_limite_piege',
    'exclu_hors_setup',
  ];
  const qualitesValides: QualiteSetupTri[] = ['A+', 'standard', 'piege_perdant'];

  if (brut && typeof brut === 'object') {
    const statutTri = statutsValides.includes(brut.statutTri) ? brut.statutTri : 'a_trier';
    const qualiteSetup = qualitesValides.includes(brut.qualiteSetup)
      ? brut.qualiteSetup
      : undefined;
    const noteTri = typeof brut.noteTri === 'string' && brut.noteTri.trim().length > 0
      ? brut.noteTri
      : undefined;
    const modifieLe = typeof brut.modifieLe === 'string' && brut.modifieLe
      ? brut.modifieLe
      : '';

    return {
      statutTri,
      qualiteSetup,
      noteTri,
      modifieLe,
    };
  }

  return {
    statutTri: 'a_trier',
    modifieLe: '',
  };
}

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
