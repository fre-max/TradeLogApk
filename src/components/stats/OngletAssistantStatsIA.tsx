import { useEffect, useMemo, useRef, useState } from 'react'
import { construireContexteStatsPourIA } from '@/lib/statsHorairesHelper'
import {
  enregistrerCleApiGeminiLocale,
  lireCleApiGeminiLocale,
  poserQuestionStatsIA,
  type MessageChatStatsIA,
} from '@/lib/statsAiHelper'
import { useUIStore } from '@/store'
import { cn } from '@/lib/utils'
import type { ReasonCatalogItem, TradeWithSteps } from '@/types'

interface OngletAssistantStatsIAProps {
  trades: TradeWithSteps[]
  catalogItems: ReasonCatalogItem[]
  questionInitiale?: string | null
  onConsommerQuestionInitiale?: () => void
}

const QUESTIONS_RAPIDES = [
  "Quelles sont mes heures d'ouverture qui reviennent le plus souvent ?",
  'Sur mes heures les plus fréquentes, lesquelles sont rentables ou perdantes ?',
  'Quel est mon meilleur combo Paire + Session + Direction ?',
  'Quelle est la différence principale entre mes Wins et mes Losses ?',
  'Quels jours de la semaine devrais-je privilégier ou éviter ?',
]

// Rendu Markdown léger et sûr (titres, gras, listes à puces et lignes de tableaux simples)
function RenduMarkdownIA({ texte }: { texte: string }) {
  const lignes = texte.split('\n')

  return (
    <div className="space-y-1">
      {lignes.map((ligneBrute, idx) => {
        const ligne = ligneBrute.trim()
        if (!ligne) return <div key={idx} className="h-1.5" />

        // Ignorer la ligne de séparation Markdown "|---|---|"
        if (/^\|[\s\-:|]+\|$/.test(ligne)) return null

        // Ligne de tableau simple
        if (ligne.startsWith('|') && ligne.endsWith('|')) {
          const cellules = ligne
            .slice(1, -1)
            .split('|')
            .map((c) => c.trim())
          return (
            <div
              key={idx}
              className="grid gap-1.5 px-2 py-1 rounded bg-surface2/60 text-[11px] font-mono text-txt2"
              style={{ gridTemplateColumns: `repeat(${Math.max(1, cellules.length)}, minmax(0, 1fr))` }}
            >
              {cellules.map((cel, i) => (
                <span key={i} className="truncate" title={cel.replace(/\*\*/g, '')}>
                  {formaterGras(cel)}
                </span>
              ))}
            </div>
          )
        }

        if (ligne.startsWith('###')) {
          return (
            <h4 key={idx} className="text-[12.5px] font-bold text-accent pt-2">
              {ligne.replace(/^###\s*/, '')}
            </h4>
          )
        }
        if (ligne.startsWith('##')) {
          return (
            <h3 key={idx} className="text-[13px] font-bold text-txt pt-2 border-b border-border/50 pb-0.5">
              {ligne.replace(/^##\s*/, '')}
            </h3>
          )
        }

        const estPuce = /^[-*•]\s+/.test(ligne)
        if (estPuce) {
          return (
            <div key={idx} className="flex gap-1.5 text-[12px] text-txt2 leading-relaxed pl-1">
              <span className="text-accent shrink-0">•</span>
              <span>{formaterGras(ligne.replace(/^[-*•]\s+/, ''))}</span>
            </div>
          )
        }

        return (
          <p key={idx} className="text-[12px] text-txt2 leading-relaxed">
            {formaterGras(ligne)}
          </p>
        )
      })}
    </div>
  )
}

function formaterGras(texte: string) {
  const parts = texte.split('**')
  return parts.map((seg, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="text-txt font-semibold">
        {seg}
      </strong>
    ) : (
      seg
    )
  )
}

/**
 * Onglet Chat « Assistant Stats IA » permettant de poser n'importe quelle question en français
 * sur les trades du journal, appuyé sur des agrégats exacts pré-calculés.
 *
 * Exemple :
 * <OngletAssistantStatsIA trades={trades} catalogItems={catalogItems} />
 */
export function OngletAssistantStatsIA({
  trades,
  catalogItems,
  questionInitiale,
  onConsommerQuestionInitiale,
}: OngletAssistantStatsIAProps) {
  const addToast = useUIStore((s) => s.addToast)
  const [messages, setMessages] = useState<MessageChatStatsIA[]>([])
  const [saisie, setSaisie] = useState('')
  const [enChargement, setEnChargement] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [panneauCleOuvert, setPanneauCleOuvert] = useState(false)
  const [cleSaisie, setCleSaisie] = useState(() => lireCleApiGeminiLocale())
  const [cleActive, setCleActive] = useState(() => lireCleApiGeminiLocale().length > 0)
  const finListeRef = useRef<HTMLDivElement>(null)

  // Contexte exact pré-calculé (sans images base64)
  const contexteStats = useMemo(
    () => construireContexteStatsPourIA(trades, catalogItems),
    [trades, catalogItems]
  )

  const envoyerQuestion = async (texteQuestion: string) => {
    const propre = texteQuestion.trim()
    if (!propre || enChargement) return
    if (trades.length === 0) {
      setErreur("Ajoute d'abord au moins un trade pour interroger l'assistant.")
      return
    }

    setErreur(null)
    const messageUser: MessageChatStatsIA = {
      id: `u-${Date.now()}`,
      role: 'user',
      texte: propre,
      creeLe: new Date().toISOString(),
    }

    const historiquePourIA = messages.map((m) => ({ role: m.role, texte: m.texte }))
    setMessages((prev) => [...prev, messageUser])
    setSaisie('')
    setEnChargement(true)

    try {
      const { reponse, source } = await poserQuestionStatsIA({
        question: propre,
        historique: historiquePourIA,
        contexteStats,
      })

      const messageAssistant: MessageChatStatsIA = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        texte: reponse,
        creeLe: new Date().toISOString(),
        source,
      }
      setMessages((prev) => [...prev, messageAssistant])
    } catch (err: any) {
      console.error('❌ [OngletAssistantStatsIA] Erreur :', err)
      setErreur(err?.message || "Impossible d'obtenir une réponse de l'IA.")
    } finally {
      setEnChargement(false)
    }
  }

  // Si une question arrive depuis un autre onglet (ex: bouton de "Heures & Jours"), l'exécute automatiquement
  useEffect(() => {
    if (questionInitiale && questionInitiale.trim().length > 0) {
      const q = questionInitiale
      if (onConsommerQuestionInitiale) onConsommerQuestionInitiale()
      envoyerQuestion(q)
    }
  }, [questionInitiale]) // eslint-disable-line react-hooks/exhaustive-deps

  // Défilement automatique vers la dernière réponse
  useEffect(() => {
    finListeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages, enChargement])

  const sauvegarderCleLocale = () => {
    enregistrerCleApiGeminiLocale(cleSaisie)
    const estActive = cleSaisie.trim().length > 0
    setCleActive(estActive)
    setPanneauCleOuvert(false)
    addToast(
      estActive
        ? 'Clé API Gemini enregistrée localement (mode direct activé).'
        : 'Clé locale supprimée (bascule sur Supabase Edge Function).',
      'success'
    )
  }

  return (
    <div className="p-4 md:p-5 space-y-3 bg-surface">
      {/* En-tête compact + configuration clé API locale */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[13.5px] font-bold text-txt">🤖 Assistant Stats IA</span>
          <span
            className={cn(
              'px-2 py-0.5 rounded-full text-[10px] font-bold border',
              cleActive
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/35'
                : 'bg-accent/15 text-accent border-accent/35'
            )}
          >
            {cleActive ? '🔑 Gemini direct' : '☁️ Supabase Edge'}
          </span>
          <span className="text-[11px] text-txt3 font-mono">
            {trades.length} trade{trades.length > 1 ? 's' : ''} ({contexteStats.couverture_horaire.avec_heure} avec heure)
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPanneauCleOuvert((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-border text-txt2 hover:text-txt text-[11px] font-semibold cursor-pointer"
          >
            ⚙️ Clé API
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([])
                setErreur(null)
              }}
              className="px-2.5 py-1.5 rounded-lg bg-surface2 border border-border text-txt2 hover:text-loss text-[11px] font-semibold cursor-pointer"
            >
              🗑️ Effacer
            </button>
          )}
        </div>
      </div>

      {/* Panneau pliable optionnel pour configurer la clé API Gemini directement depuis l'onglet Stats */}
      {panneauCleOuvert && (
        <div className="p-3 rounded-xl bg-bg/60 border border-border2 space-y-2 text-xs">
          <p className="text-txt2 text-[11.5px] leading-relaxed">
            Optionnel : colle ta clé API Gemini pour interroger l'IA directement depuis l'application sans avoir à redéployer la fonction Supabase. Elle reste stockée uniquement sur cet appareil.
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="password"
              value={cleSaisie}
              onChange={(e) => setCleSaisie(e.target.value)}
              placeholder="AIza..."
              className="flex-1 min-h-[38px] px-3 rounded-lg bg-surface border border-border text-txt text-xs outline-none focus:border-accent"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={sauvegarderCleLocale}
                className="min-h-[38px] px-3 rounded-lg bg-accent text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer
              </button>
              {cleActive && (
                <button
                  type="button"
                  onClick={() => {
                    setCleSaisie('')
                    enregistrerCleApiGeminiLocale('')
                    setCleActive(false)
                    setPanneauCleOuvert(false)
                    addToast('Clé API Gemini locale supprimée.', 'info')
                  }}
                  className="min-h-[38px] px-3 rounded-lg bg-loss/15 text-loss border border-loss/30 text-xs font-bold cursor-pointer"
                >
                  Retirer
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Puces de questions rapides (1 tap sur mobile) */}
      <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {QUESTIONS_RAPIDES.map((q) => (
          <button
            key={q}
            type="button"
            disabled={enChargement || trades.length === 0}
            onClick={() => envoyerQuestion(q)}
            className="px-3 py-1.5 rounded-full bg-surface2 hover:bg-accent/15 border border-border hover:border-accent/40 text-txt2 hover:text-txt text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors disabled:opacity-40 cursor-pointer"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Fil de discussion */}
      <div className="min-h-[260px] max-h-[52vh] overflow-y-auto rounded-xl bg-bg/40 border border-border p-3 space-y-3">
        {messages.length === 0 && !enChargement && (
          <div className="py-10 text-center space-y-2">
            <div className="text-3xl">🧠</div>
            <p className="text-txt font-semibold text-sm">Pose n'importe quelle question sur tes trades</p>
            <p className="text-txt3 text-xs max-w-md mx-auto">
              L'application calcule tes vraies statistiques (heures, jours, paires, sessions, setups, tri) puis Gemini analyse et croise les tendances pour toi.
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={cn(
              'rounded-xl px-3.5 py-2.5 text-xs',
              msg.role === 'user'
                ? 'ml-8 bg-accent/20 border border-accent/35 text-txt font-medium'
                : 'mr-2 sm:mr-6 bg-surface border border-border2 text-txt2'
            )}
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-txt3">
                {msg.role === 'user' ? 'Toi' : '🤖 Assistant IA'}
              </span>
              {msg.source && (
                <span className="text-[9.5px] text-txt3">
                  {msg.source === 'gemini_direct' ? 'Gemini direct' : 'Supabase Edge'}
                </span>
              )}
            </div>
            {msg.role === 'user' ? (
              <p className="whitespace-pre-wrap leading-relaxed">{msg.texte}</p>
            ) : (
              <RenduMarkdownIA texte={msg.texte} />
            )}
          </div>
        ))}

        {enChargement && (
          <div className="mr-6 rounded-xl px-3.5 py-3 bg-surface border border-border2 flex items-center gap-2 text-xs text-txt2">
            <span className="w-3.5 h-3.5 border-2 border-accent/30 border-t-accent rounded-full animate-spin" />
            Analyse exacte de tes {trades.length} trades en cours...
          </div>
        )}

        <div ref={finListeRef} />
      </div>

      {erreur && (
        <div className="p-3 rounded-lg bg-loss/10 border border-loss/25 text-loss text-xs font-medium">
          ⚠️ {erreur}
        </div>
      )}

      {/* Barre de saisie adaptée au pouce sur mobile */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          envoyerQuestion(saisie)
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={saisie}
          onChange={(e) => setSaisie(e.target.value)}
          disabled={enChargement}
          placeholder="Ex: À quelle heure je gagne le plus sur EURUSD ?"
          className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-bg/60 border border-border text-txt placeholder-txt3 text-xs sm:text-sm outline-none focus:border-accent"
        />
        <button
          type="submit"
          disabled={enChargement || saisie.trim().length === 0 || trades.length === 0}
          className="min-h-[42px] px-4 rounded-xl bg-gradient-to-r from-accent to-[#7c3aed] text-white text-xs sm:text-sm font-bold hover:opacity-90 transition-opacity disabled:opacity-40 shrink-0 cursor-pointer"
        >
          Envoyer
        </button>
      </form>
    </div>
  )
}
