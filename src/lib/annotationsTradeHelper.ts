import { supabase } from '@/lib/supabase';
import { useLocalDatabase } from '@/store/useLocalDatabase';
import { useOfflineSyncStore } from '@/store/offlineSyncStore';
import { extraireContexteReplay } from '@/lib/replayHelper';
import {
  extraireAnnotationsDuTrade,
  extraireClassificationDuTrade,
  LABELS_STATUT_TRI,
  type AnnotationManuelleTrade,
  type ClassificationTradeBot,
} from '@/types/annotationTrade';
import type { ContexteRestaurationReplay } from '@/store/backtestStore';
import type { TradeWithSteps } from '@/types';

/**
 * Construit le `backtest_context` mis à jour en conservant toutes les coordonnées
 * existantes (paire, année, timeframe, timestamp, prixEntree, stopLoss, takeProfit...).
 * Si un ancien trade manuel n'avait pas encore ces champs, `contexteReplaySecours`
 * les complète automatiquement sans jamais écraser les valeurs déjà présentes.
 *
 * Exemple :
 * const nouveauCtx = construireBacktestContextAvecAnnotations(
 *   trade.backtest_context,
 *   annotations,
 *   { statutTri: 'retenu_autoroute', qualiteSetup: 'A+', modifieLe: new Date().toISOString() },
 *   extraireContexteReplay(trade)
 * );
 */
export function construireBacktestContextAvecAnnotations(
  contexteActuel: Record<string, any> | null | undefined,
  annotations: AnnotationManuelleTrade[],
  classification?: ClassificationTradeBot,
  contexteReplaySecours?: ContexteRestaurationReplay | null
): Record<string, any> {
  const base: Record<string, any> =
    contexteActuel && typeof contexteActuel === 'object' ? { ...contexteActuel } : {};

  // Complète uniquement les coordonnées absentes pour rendre un trade manuel 100% exploitable
  if (contexteReplaySecours) {
    if (!base.pair && contexteReplaySecours.pair) base.pair = contexteReplaySecours.pair;
    if (!base.annee && contexteReplaySecours.annee) base.annee = contexteReplaySecours.annee;
    if (!base.timeframe && contexteReplaySecours.timeframe) base.timeframe = contexteReplaySecours.timeframe;
    if (!base.timestamp && contexteReplaySecours.timestamp) base.timestamp = contexteReplaySecours.timestamp;

    if (contexteReplaySecours.position) {
      if (base.prixEntree == null) base.prixEntree = contexteReplaySecours.position.prixEntree;
      if (base.stopLoss == null) base.stopLoss = contexteReplaySecours.position.stopLoss;
      if (base.takeProfit == null) base.takeProfit = contexteReplaySecours.position.takeProfit;
    }
  }

  const resultat: Record<string, any> = {
    ...base,
    annotations_manuelles: annotations,
    annotations_mise_a_jour_le: new Date().toISOString(),
  };

  if (classification) {
    resultat.classification_bot = {
      statutTri: classification.statutTri,
      qualiteSetup: classification.qualiteSetup,
      noteTri: classification.noteTri,
      modifieLe: classification.modifieLe || new Date().toISOString(),
    };
  }

  return resultat;
}

/**
 * Enregistre les annotations vérité terrain ET la classification de tri sur un trade existant
 * (local IndexedDB + Supabase + file hors-ligne), sans écraser les autres colonnes du trade.
 *
 * Exemple :
 * const res = await sauvegarderAnnotationsSurTrade(trade, annotationsManuelles, classification);
 * console.log(res.message); // "Tri [✅ Retenu Autoroute] + 3 marqueur(s) enregistré(s)"
 */
export async function sauvegarderAnnotationsSurTrade(
  trade: TradeWithSteps,
  annotations: AnnotationManuelleTrade[],
  classification?: ClassificationTradeBot
): Promise<{ ok: boolean; horsLigne: boolean; message: string }> {
  const contexteSecours = extraireContexteReplay(trade);
  const nouveauContexte = construireBacktestContextAvecAnnotations(
    trade.backtest_context,
    annotations,
    classification,
    contexteSecours
  );

  const labelTri = classification ? LABELS_STATUT_TRI[classification.statutTri] : null;
  const resumeTexte = labelTri
    ? `Tri [${labelTri.icone} ${labelTri.court}] + ${annotations.length} marqueur(s)`
    : `${annotations.length} marqueur(s)`;

  // 1️⃣ Mise à jour immédiate de la base locale IndexedDB (UX instantanée)
  useLocalDatabase.getState().updateTrade(trade.id, {
    backtest_context: nouveauContexte,
  });

  // 2️⃣ Tentative de mise à jour chirurgicale sur Supabase si connecté
  const enLigne = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (enLigne) {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (session?.user?.id) {
        const { error } = await supabase
          .from('trades')
          .update({ backtest_context: nouveauContexte } as never)
          .eq('id', trade.id);

        if (!error) {
          return {
            ok: true,
            horsLigne: false,
            message: `${resumeTexte} enregistré(s) dans Supabase`,
          };
        }
        console.warn('⚠️ [AnnotationsHelper] Échec update Supabase, bascule en file offline :', error.message);
      }
    } catch (err) {
      console.warn('⚠️ [AnnotationsHelper] Erreur réseau lors de la sauvegarde Supabase :', err);
    }
  }

  // 3️⃣ Fallback hors-ligne sécurisé : on inclut toutes les colonnes scalaires du trade
  // pour que `televerserTradeVersSupabase` ne remplace aucune donnée existante
  const { steps: _s, images: _i, reasons: _r, ...champsScalaires } = trade as any;
  useOfflineSyncStore.getState().ajouterALaFile({
    tradeId: trade.id,
    action: 'UPDATE',
    tradeData: {
      ...champsScalaires,
      backtest_context: nouveauContexte,
    },
  });

  return {
    ok: true,
    horsLigne: true,
    message: `${resumeTexte} sauvé(s) localement (synchro auto dès reconnexion)`,
  };
}

/**
 * Retourne l'horodatage le plus récent entre la dernière annotation et la dernière classification.
 * Sert lors de la fusion local/serveur pour ne jamais écraser un tri récent fait hors-ligne.
 */
function obtenirDateModificationContexte(ctx: any): number {
  if (!ctx || typeof ctx !== 'object') return 0;
  const tAnnot = Date.parse(String(ctx.annotations_mise_a_jour_le || '')) || 0;
  const tTri = Date.parse(String(ctx.classification_bot?.modifieLe || '')) || 0;
  return Math.max(tAnnot, tTri);
}

/**
 * Charge TOUS les trades depuis Supabase (Journal + Backtest, même sans `backtest_context`)
 * avec leurs `steps` si possible, afin que 100 % de la base soit triable et annotable.
 *
 * Exemple :
 * const trades = await synchroniserTradesBacktestPourAnnotation();
 * console.log(trades.length); // Ex: 124
 */
export async function synchroniserTradesBacktestPourAnnotation(): Promise<TradeWithSteps[]> {
  const localTrades = useLocalDatabase.getState().trades;

  try {
    // 1️⃣ Tentative complète avec la relation `steps(*)` pour extraire entry/SL/TP des anciens trades
    let data: any[] | null = null;
    const reqAvecSteps = await supabase
      .from('trades')
      .select('*, steps(*)')
      .order('created_at', { ascending: false });

    if (!reqAvecSteps.error && Array.isArray(reqAvecSteps.data)) {
      data = reqAvecSteps.data;
    } else {
      // 2️⃣ Secours sans relation si le schéma Supabase diffère ou bloque la jointure
      const reqSimple = await supabase
        .from('trades')
        .select('*')
        .order('created_at', { ascending: false });
      if (reqSimple.error || !Array.isArray(reqSimple.data)) {
        return localTrades;
      }
      data = reqSimple.data;
    }

    const parId = new Map<string, TradeWithSteps>();
    for (const t of localTrades) {
      parId.set(t.id, t);
    }

    for (const row of data) {
      const existant = parId.get(row.id);
      if (existant) {
        // On compare les dates de modification pour garder la version la plus récente
        const tsLocal = obtenirDateModificationContexte(existant.backtest_context);
        const tsServeur = obtenirDateModificationContexte(row.backtest_context);
        const annotsLocales = extraireAnnotationsDuTrade(existant);
        const annotsServeur = extraireAnnotationsDuTrade(row);
        const triLocal = extraireClassificationDuTrade(existant);
        const triServeur = extraireClassificationDuTrade(row);

        const localPlusComplet =
          (annotsLocales.length > 0 && annotsServeur.length === 0) ||
          (triLocal.statutTri !== 'a_trier' && triServeur.statutTri === 'a_trier');

        const contexteFusionne =
          tsLocal > tsServeur || localPlusComplet
            ? existant.backtest_context
            : row.backtest_context;

        const stepsFusionnes =
          Array.isArray(row.steps) && row.steps.length > 0 ? row.steps : existant.steps || [];

        parId.set(row.id, {
          ...existant,
          ...row,
          backtest_context: contexteFusionne,
          steps: stepsFusionnes,
          images: existant.images || [],
          reasons: existant.reasons || [],
        });
      } else {
        parId.set(row.id, {
          ...row,
          steps: Array.isArray(row.steps) ? row.steps : [],
          images: [],
          reasons: [],
        } as TradeWithSteps);
      }
    }

    const fusionnes = Array.from(parId.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    useLocalDatabase.getState().setTrades(fusionnes);
    return fusionnes;
  } catch (err) {
    console.warn('⚠️ [AnnotationsHelper] Impossible de synchroniser depuis Supabase :', err);
    return localTrades;
  }
}

/**
 * Exporte en JSON structuré tous les trades qui ont soit au moins une annotation manuelle,
 * soit une classification de tri explicite (`statutTri !== 'a_trier'`), prêt pour calibrer
 * le nouveau robot.
 *
 * Exemple :
 * const json = exporterAnnotationsJson(trades);
 * const payload = JSON.parse(json);
 * console.log(payload.resume.nb_retenus_autoroute);
 */
export function exporterAnnotationsJson(trades: TradeWithSteps[]): string {
  let nbRetenusAutoroute = 0;
  let nbCasLimites = 0;
  let nbExclus = 0;
  let nbAvecZonesTracees = 0;

  const exportes = trades
    .map((trade) => {
      const annotations = extraireAnnotationsDuTrade(trade);
      const classification = extraireClassificationDuTrade(trade);
      const estClasse = classification.statutTri !== 'a_trier';

      // Ignore uniquement les trades totalement vierges (ni triés, ni annotés)
      if (annotations.length === 0 && !estClasse) return null;

      if (classification.statutTri === 'retenu_autoroute') nbRetenusAutoroute++;
      if (classification.statutTri === 'cas_limite_piege') nbCasLimites++;
      if (classification.statutTri === 'exclu_hors_setup') nbExclus++;
      if (annotations.length > 0) nbAvecZonesTracees++;

      const ctxReplay = extraireContexteReplay(trade);

      return {
        id: trade.id,
        pair: ctxReplay?.pair || trade.backtest_context?.pair || trade.pair,
        direction: trade.direction,
        result: trade.result,
        rr_planned: trade.rr_planned,
        rr_realized: trade.rr_realized,
        date_backtested: trade.date_backtested,
        coordonnees_entree: ctxReplay
          ? {
              pair: ctxReplay.pair,
              timeframe: ctxReplay.timeframe,
              timestamp: ctxReplay.timestamp,
              prixEntree: ctxReplay.position?.prixEntree ?? null,
              stopLoss: ctxReplay.position?.stopLoss ?? null,
              takeProfit: ctxReplay.position?.takeProfit ?? null,
            }
          : null,
        classification_bot: classification,
        backtest_context: trade.backtest_context,
        annotations_manuelles: annotations,
      };
    })
    .filter(Boolean);

  return JSON.stringify(
    {
      format: 'tradelog_tri_et_annotations_verite_terrain_v2',
      exporte_le: new Date().toISOString(),
      // Conservé pour rétrocompatibilité avec les scripts/tests existants
      total_trades_annotes: exportes.length,
      resume: {
        total_trades_traites: exportes.length,
        nb_retenus_autoroute: nbRetenusAutoroute,
        nb_cas_limites: nbCasLimites,
        nb_exclus: nbExclus,
        nb_avec_zones_tracees: nbAvecZonesTracees,
      },
      trades: exportes,
    },
    null,
    2
  );
}
