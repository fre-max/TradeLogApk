//+------------------------------------------------------------------+
//|                                   ConfigurateurTemplateMT5.mq5   |
//|         Script de création du Template Style TradingView         |
//|                         Projet TradeLog                          |
//+------------------------------------------------------------------+
#property copyright "TradeLog"
#property link      "https://tradelog.local"
#property version   "2.00"
#property script_show_inputs

// ─── Paramètres de sortie ─────────────────────────────────────────
input group "─── Templates TradingView à Générer ───"
input string InpNomTemplateIA           = "TradingView_IA.tpl";      // Template IA 100% nu (sans échelles, sans décalage)
input bool   InpCreerAussiTemplateConfort = true;                    // Créer aussi un 2ème template avec échelles pour l'œil humain ?
input string InpNomTemplateConfort      = "TradingView_Confort.tpl"; // Template Confort pour ton analyse manuelle sur MT5

input group "─── Standard Visuel IA (Ne pas modifier pour la cohérence) ───"
input int    InpNiveauZoom              = 3;                         // Zoom fixe (3 = 8 pixels par bougie)
input bool   InpMasquerEchellesIA       = true;                      // Masquer prix/dates sur TradingView_IA (empêche l'IA de mémoriser les dates/prix)
input bool   InpSupprimerIndicateurs    = true;                      // Retirer TOUS les indicateurs et sous-fenêtres

input group "─── Palette TradingView Exacte (Dark Mode) ───"
input color  InpCouleurFond             = C'19,23,34';                // Fond TradingView sombre (#131722)
input color  InpCouleurTexte            = C'120,123,134';            // Texte et axes discrets (#787b86)
input color  InpCouleurHausse           = C'38,166,154';             // Bougies haussières TradingView (#26a69a)
input color  InpCouleurBaisse           = C'239,83,80';              // Bougies baissières TradingView (#ef5350)
input color  InpCouleurLigne            = C'42,46,57';               // Couleur neutre (#2a2e39)
input bool   InpAfficherGrille          = false;                     // Pas de grille pour une lecture claire

/**
 * Supprime absolument tous les indicateurs techniques et sous-fenêtres du graphique
 * pour garantir un affichage 100% "Price Action pur" (bougies nues).
 *
 * Exemple :
 * SupprimerTousLesIndicateurs(ChartID());
 */
void SupprimerTousLesIndicateurs(long chart_id)
{
   int totalFenetres = (int)ChartGetInteger(chart_id, CHART_WINDOWS_TOTAL);

   // Parcours de la dernière sous-fenêtre vers le graphique principal (0)
   for(int w = totalFenetres - 1; w >= 0; w--)
   {
      int totalIndicateurs = ChartIndicatorsTotal(chart_id, w);
      for(int i = totalIndicateurs - 1; i >= 0; i--)
      {
         string nomIndicateur = ChartIndicatorName(chart_id, w, i);
         if(nomIndicateur != "")
         {
            ChartIndicatorDelete(chart_id, w, nomIndicateur);
            PrintFormat("🧹 [Nettoyage] Indicateur retiré : '%s' (fenêtre %d)", nomIndicateur, w);
         }
      }
   }
}

/**
 * Applique toute la charte graphique sombre TradingView sur le graphique donné.
 *
 * Exemple :
 * AppliquerStyleTradingView(ChartID(), false);
 */
void AppliquerStyleTradingView(long chart_id, bool modeConfortHumain)
{
   // 1️⃣ Masquage de tous les éléments parasites MT5
   ChartSetInteger(chart_id, CHART_SHOW_GRID, InpAfficherGrille);
   ChartSetInteger(chart_id, CHART_SHOW_VOLUMES, CHART_VOLUME_HIDE);
   ChartSetInteger(chart_id, CHART_SHOW_PERIOD_SEP, false);
   ChartSetInteger(chart_id, CHART_SHOW_OHLC, false);
   ChartSetInteger(chart_id, CHART_SHOW_ONE_CLICK, false);
   ChartSetInteger(chart_id, CHART_SHOW_ASK_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_BID_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_TRADE_LEVELS, false);
   ChartSetInteger(chart_id, CHART_SHOW_OBJECT_DESCR, false);

   // 2️⃣ Mode bougies japonaises et zoom fixe
   ChartSetInteger(chart_id, CHART_MODE, CHART_CANDLES);
   ChartSetInteger(chart_id, CHART_SCALE, InpNiveauZoom);
   ChartSetInteger(chart_id, CHART_SCALEFIX, false);

   // 3️⃣ Palette de couleurs exacte TradingView Dark (#131722 / #26a69a / #ef5350)
   ChartSetInteger(chart_id, CHART_COLOR_BACKGROUND, InpCouleurFond);
   ChartSetInteger(chart_id, CHART_COLOR_FOREGROUND, InpCouleurTexte);
   ChartSetInteger(chart_id, CHART_COLOR_GRID, InpCouleurLigne);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_UP, InpCouleurHausse);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_DOWN, InpCouleurBaisse);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BULL, InpCouleurHausse);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BEAR, InpCouleurBaisse);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_LINE, InpCouleurLigne);

   // 4️⃣ Réglage spécifique IA vs Confort Humain
   if(modeConfortHumain)
   {
      // Pour l'œil humain : échelles visibles, marge à droite et suivi du prix actif
      ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, true);
      ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, true);
      ChartSetInteger(chart_id, CHART_SHIFT, true);
      ChartSetDouble(chart_id, CHART_SHIFT_SIZE, 12.0);
      ChartSetInteger(chart_id, CHART_AUTOSCROLL, true);
   }
   else
   {
      // Pour l'IA : aucune marge vide à droite (la dernière bougie est au bord droit),
      // autoscroll off pour les captures historiques, et échelles masquées si demandé
      ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, !InpMasquerEchellesIA);
      ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, !InpMasquerEchellesIA);
      ChartSetInteger(chart_id, CHART_SHIFT, false);
      ChartSetInteger(chart_id, CHART_AUTOSCROLL, false);
   }

   ChartRedraw(chart_id);
}

/**
 * Fonction principale exécutée lorsque le script est déposé sur un graphique MT5.
 */
void OnStart()
{
   long chart_id = ChartID();
   Print("🎨 [TradeLog] Création du template style TradingView en cours...");

   // 1️⃣ Nettoyage complet du graphique
   if(InpSupprimerIndicateurs)
   {
      SupprimerTousLesIndicateurs(chart_id);
   }
   ObjectsDeleteAll(chart_id, 0, -1);

   // 2️⃣ Création et sauvegarde du template IA (strict et épuré)
   AppliquerStyleTradingView(chart_id, false);
   Sleep(150);

   bool iaOk = ChartSaveTemplate(chart_id, InpNomTemplateIA);
   if(iaOk)
   {
      PrintFormat("✅ [TradeLog] Template IA '%s' sauvegardé avec succès.", InpNomTemplateIA);
   }
   else
   {
      PrintFormat("❌ [TradeLog] Erreur lors de l'enregistrement du template '%s'.", InpNomTemplateIA);
   }

   // 3️⃣ Création optionnelle du template Confort pour tes graphiques d'analyse manuelle
   bool confortOk = false;
   if(InpCreerAussiTemplateConfort)
   {
      AppliquerStyleTradingView(chart_id, true);
      Sleep(150);
      confortOk = ChartSaveTemplate(chart_id, InpNomTemplateConfort);
      if(confortOk)
      {
         PrintFormat("✅ [TradeLog] Template Confort '%s' sauvegardé avec succès.", InpNomTemplateConfort);
      }
   }

   // 4️⃣ Confirmation claire à l'utilisateur
   if(iaOk)
   {
      string msg = "✅ Template IA créé :\n• " + InpNomTemplateIA + " (100% bougies TradingView pour l'entraînement et le live)\n";
      if(confortOk)
      {
         msg += "\n✅ Template Confort créé :\n• " + InpNomTemplateConfort + " (avec échelles prix/dates et marge à droite pour ton suivi)\n";
      }
      msg += "\nTu peux maintenant lancer le script 'GenerateurCapturesMT5' !";
      MessageBox(msg, "TradeLog - Style TradingView prêt", MB_OK | MB_ICONINFORMATION);
   }
}
//+------------------------------------------------------------------+
