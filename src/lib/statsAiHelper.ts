import { supabase } from '@/lib/supabase'

// Clé de stockage local optionnelle si l'utilisateur préfère appeler Gemini directement sans déploiement Supabase
export const CLE_STORAGE_GEMINI = 'tradelog_gemini_api_key'

export interface MessageChatStatsIA {
  id: string
  role: 'user' | 'assistant'
  texte: string
  creeLe: string
  source?: 'gemini_direct' | 'supabase_edge'
}

/**
 * Lit la clé API Gemini stockée localement sur l'appareil (si renseignée).
 *
 * Exemple :
 * const cle = lireCleApiGeminiLocale()
 */
export function lireCleApiGeminiLocale(): string {
  try {
    return (localStorage.getItem(CLE_STORAGE_GEMINI) || '').trim()
  } catch {
    return ''
  }
}

/**
 * Enregistre ou supprime la clé API Gemini locale dans le navigateur / WebView Android.
 *
 * Exemple :
 * enregistrerCleApiGeminiLocale('AIza...')
 * enregistrerCleApiGeminiLocale('') // supprime la clé
 */
export function enregistrerCleApiGeminiLocale(cle: string): void {
  try {
    const propre = cle.trim()
    if (propre.length > 0) {
      localStorage.setItem(CLE_STORAGE_GEMINI, propre)
    } else {
      localStorage.removeItem(CLE_STORAGE_GEMINI)
    }
  } catch (err) {
    console.warn('⚠️ [StatsAI] Impossible de sauvegarder la clé Gemini locale :', err)
  }
}

/**
 * Indique si une clé Gemini locale est configurée sur cet appareil.
 */
export function aCleApiGeminiLocale(): boolean {
  return lireCleApiGeminiLocale().length > 0
}

/**
 * Construit le prompt analytique strict envoyé à Gemini.
 * On injecte les agrégats exacts pré-calculés pour éviter les erreurs de comptage du LLM.
 *
 * Exemple :
 * const prompt = construirePromptStatsIA('Quelle heure revient le plus ?', [], contexte)
 */
export function construirePromptStatsIA(
  question: string,
  historique: Array<{ role: 'user' | 'assistant'; texte: string }>,
  contexteStats: Record<string, any>
): string {
  const historiqueCompact = historique
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${m.texte}`)
    .join('\n')

  return `Tu es un analyste quantitatif et coach de trading SMC francophone.
Tu dois répondre directement et précisément à la question de l'utilisateur à partir des DONNÉES EXACTES de son journal ci-dessous.

RÈGLES STRICTES :
1. Utilise UNIQUEMENT les chiffres présents dans le JSON ci-dessous. N'invente jamais de trade, de prix, d'heure ni de pourcentage.
2. Pour les comptages (heures, jours, paires, sessions, directions...), privilégie toujours les tableaux pré-calculés (top_heures_frequentes, par_jour_semaine, par_paire, par_session, par_direction, par_emotion, par_setup, par_statut_tri). Utilise trades_recents uniquement pour des croisements plus fins (ex: "EURUSD Long entre 08h et 11h").
3. Indique systématiquement la taille de l'échantillon (ex: "n = 12 trades") et préviens brièvement si n < 5.
4. Note que les heures issues du timestamp sont en UTC (si pertinent, mentionne-le en une courte phrase).
5. Réponds en français, de façon structurée, directe et facile à lire sur téléphone (titres courts, puces ou mini-tableau Markdown, conclusion actionnable).

DONNÉES EXACTES DU JOURNAL :
${JSON.stringify(contexteStats)}

${historiqueCompact ? `DERNIERS ÉCHANGES :\n${historiqueCompact}\n` : ''}
QUESTION DE L'UTILISATEUR :
${question}`
}

// Appel direct REST Gemini (sans SDK lourd, avec fallback de modèle simple)
async function appelerGeminiDirect(cleApi: string, prompt: string): Promise<string> {
  const modeles = ['gemini-2.5-flash', 'gemini-2.0-flash']
  let derniereErreur = 'Erreur inconnue avec l’API Gemini.'

  for (const modele of modeles) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${modele}:generateContent?key=${encodeURIComponent(cleApi)}`
    const reponse = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 1400,
        },
      }),
    })

    if (reponse.ok) {
      const json = await reponse.json()
      const texte = json?.candidates?.[0]?.content?.parts?.[0]?.text
      if (typeof texte === 'string' && texte.trim().length > 0) {
        return texte.trim()
      }
      throw new Error("Gemini n'a retourné aucune réponse exploitable.")
    }

    const erreurTexte = await reponse.text().catch(() => '')
    if (reponse.status === 404) {
      derniereErreur = `Modèle ${modele} indisponible (${reponse.status}).`
      continue
    }
    if (reponse.status === 429) {
      throw new Error('Quota Gemini atteint temporairement (429). Patiente quelques secondes et réessaie.')
    }
    if (reponse.status === 400 || reponse.status === 403) {
      throw new Error('Clé API Gemini invalide ou refusée. Vérifie-la dans Paramètres ou via le bouton ⚙️.')
    }
    derniereErreur = `Erreur Gemini (${reponse.status}) : ${erreurTexte.slice(0, 160)}`
    break
  }

  throw new Error(derniereErreur)
}

/**
 * Pose une question en langage naturel sur les statistiques du journal.
 * Stratégie hybride :
 * 1. Si une clé API Gemini locale est renseignée -> appel direct Gemini (fonctionne sans déployer Supabase).
 * 2. Sinon -> appel de l'Edge Function Supabase `analyze` en mode `stats_chat`.
 *
 * Exemple :
 * const res = await poserQuestionStatsIA({
 *   question: 'Quelles sont mes heures d’ouverture les plus fréquentes ?',
 *   historique: [],
 *   contexteStats,
 * })
 */
export async function poserQuestionStatsIA(params: {
  question: string
  historique: Array<{ role: 'user' | 'assistant'; texte: string }>
  contexteStats: Record<string, any>
}): Promise<{ reponse: string; source: 'gemini_direct' | 'supabase_edge' }> {
  const { question, historique, contexteStats } = params
  const questionPropre = question.trim()
  if (!questionPropre) {
    throw new Error('Écris d’abord une question avant d’envoyer.')
  }

  // Vérification réseau simple (utile sur APK mobile)
  const enLigne = typeof navigator === 'undefined' ? true : navigator.onLine
  if (!enLigne) {
    throw new Error("Pas de connexion Internet : l'Assistant IA nécessite du réseau (l'onglet 🕒 Heures & Jours reste 100% hors-ligne).")
  }

  const cleLocale = lireCleApiGeminiLocale()
  if (cleLocale) {
    console.log('🤖 [StatsAI] Appel direct Gemini (clé locale détectée)...')
    const prompt = construirePromptStatsIA(questionPropre, historique, contexteStats)
    const texte = await appelerGeminiDirect(cleLocale, prompt)
    return { reponse: texte, source: 'gemini_direct' }
  }

  // Fallback automatique : Edge Function Supabase `analyze` en mode `stats_chat`
  console.log('☁️ [StatsAI] Appel Edge Function Supabase `analyze` (mode stats_chat)...')
  const { data, error } = await supabase.functions.invoke('analyze', {
    body: {
      mode: 'stats_chat',
      question: questionPropre,
      historique: historique.slice(-6),
      contexteStats,
    },
  })

  if (error) {
    throw new Error(
      `Edge Function Supabase indisponible (${error.message}). Redéploie "analyze" sur Supabase ou ajoute ta clé API Gemini dans ⚙️.`
    )
  }

  if (typeof data?.analysis === 'string' && data.analysis.trim().length > 0) {
    return { reponse: data.analysis.trim(), source: 'supabase_edge' }
  }

  if (typeof data?.error === 'string' && data.error.trim().length > 0) {
    throw new Error(data.error)
  }

  throw new Error(
    "La fonction Supabase n'a pas encore le mode 'stats_chat'. Redéploie la fonction 'analyze' ou renseigne une clé API Gemini dans ⚙️."
  )
}
