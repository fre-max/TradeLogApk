import { supabase } from '@/lib/supabase';
import { useLocalDatabase } from '@/store/useLocalDatabase';
import { useOfflineSyncStore } from '@/store/offlineSyncStore';
import { extraireAnnotationsDuTrade, type AnnotationManuelleTrade } from '@/types/annotationTrade';
import type { TradeWithSteps } from '@/types';

/**
 * Construit le `backtest_context` mis à jour en conservant toutes les coordonnées
 * existantes (paire, année, timeframe, timestamp, prixEntree, stopLoss, takeProfit...).
 *
 * Exemple :
 * const nouveauCtx = construireBacktestContextAvecAnnotations(trade.backtest_context, annotations);
 */
export function construireBacktestContextAvecAnnotations(
  contexteActuel: Record<string, any> | null | undefined,
  annotations: AnnotationManuelleTrade[]
): Record<string, any> {
  const base = contexteActuel && typeof contexteActuel === 'object' ? { ...contexteActuel } : {};
  return {
    ...base,
    annotations_manuelles: annotations,
    annotations_mise_a_jour_le: new Date().toISOString(),
  };
}

/**
 * Enregistre les annotations vérité terrain sur un trade existant (local + Supabase),
 * sans jamais écraser ses autres colonnes (`pair`, `direction`, `result`, `steps`, etc.).
 *
 * Exemple :
 * const res = await sauvegarderAnnotationsSurTrade(trade, annotationsManuelles);
 */
export async function sauvegarderAnnotationsSurTrade(
  trade: TradeWithSteps,
  annotations: AnnotationManuelleTrade[]
): Promise<{ ok: boolean; horsLigne: boolean; message: string }> {
  const nouveauContexte = construireBacktestContextAvecAnnotations(trade.backtest_context, annotations);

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
            message: `${annotations.length} marqueur(s) enregistré(s) dans Supabase`,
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
    message: `${annotations.length} marqueur(s) sauvé(s) localement (synchro auto dès reconnexion)`,
  };
}

/**
 * Charge depuis Supabase les trades disposant d'un `backtest_context` afin de remplir
 * ou actualiser la file d'annotation (tout en préservant d'éventuels trades locaux non synchronisés).
 *
 * Exemple :
 * const trades = await synchroniserTradesBacktestPourAnnotation();
 */
export async function synchroniserTradesBacktestPourAnnotation(): Promise<TradeWithSteps[]> {
  const localTrades = useLocalDatabase.getState().trades;

  try {
    const { data, error } = await supabase
      .from('trades')
      .select('*')
      .not('backtest_context', 'is', null)
      .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) {
      return localTrades;
    }

    const parId = new Map<string, TradeWithSteps>();
    for (const t of localTrades) {
      parId.set(t.id, t);
    }

    for (const row of data as any[]) {
      const existant = parId.get(row.id);
      if (existant) {
        // Préserve les annotations locales si plus récentes, sinon récupère celles du serveur
        const annotsLocales = extraireAnnotationsDuTrade(existant);
        const annotsServeur = extraireAnnotationsDuTrade(row);
        const contexteFusionne =
          annotsLocales.length > 0 && annotsServeur.length === 0
            ? existant.backtest_context
            : row.backtest_context;
        parId.set(row.id, {
          ...existant,
          ...row,
          backtest_context: contexteFusionne,
          steps: existant.steps || [],
        });
      } else {
        parId.set(row.id, {
          ...row,
          steps: [],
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
 * Exporte en JSON structuré tous les trades contenant au moins une annotation manuelle,
 * prêt pour les analyses statistiques et le calibrage de futurs bots.
 *
 * Exemple :
 * const json = exporterAnnotationsJson(trades);
 */
export function exporterAnnotationsJson(trades: TradeWithSteps[]): string {
  const annotes = trades
    .map((trade) => {
      const annotations = extraireAnnotationsDuTrade(trade);
      if (annotations.length === 0) return null;
      return {
        id: trade.id,
        pair: trade.backtest_context?.pair || trade.pair,
        direction: trade.direction,
        result: trade.result,
        rr_planned: trade.rr_planned,
        rr_realized: trade.rr_realized,
        date_backtested: trade.date_backtested,
        backtest_context: trade.backtest_context,
        annotations_manuelles: annotations,
      };
    })
    .filter(Boolean);

  return JSON.stringify(
    {
      format: 'tradelog_annotations_verite_terrain_v1',
      exporte_le: new Date().toISOString(),
      total_trades_annotes: annotes.length,
      trades: annotes,
    },
    null,
    2
  );
}
