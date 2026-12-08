//+------------------------------------------------------------------+
//|                                           Module_CaptureIA.mqh   |
//|     Module Partagé de Rendu TradingView & Capture IA 640x640     |
//|                         Projet TradeLog                          |
//+------------------------------------------------------------------+
#property copyright "TradeLog"
#property link      "https://tradelog.local"

// ─── Palette TradingView Dark Exacte (partagée Replay + Live) ─────
#define IA_COULEUR_FOND    C'19,23,34'     // #131722
#define IA_COULEUR_TEXTE   C'120,123,134'  // #787b86
#define IA_COULEUR_HAUSSE  C'38,166,154'   // #26a69a
#define IA_COULEUR_BAISSE  C'239,83,80'    // #ef5350
#define IA_COULEUR_LIGNE   C'42,46,57'     // #2a2e39
#define IA_ZOOM_FIXE       3               // 3 = 8 pixels par bougie

/**
 * Applique le thème sombre TradingView confortable pour le trader (avec échelles
 * prix/dates et marge de 10% à droite) pendant ses séances de backtest manuel.
 *
 * Exemple :
 * IA_AppliquerStyleConfortTradingView(0);
 */
void IA_AppliquerStyleConfortTradingView(long chart_id)
{
   // 1️⃣ Masquage des éléments parasites MT5
   ChartSetInteger(chart_id, CHART_SHOW_GRID, false);
   ChartSetInteger(chart_id, CHART_SHOW_VOLUMES, CHART_VOLUME_HIDE);
   ChartSetInteger(chart_id, CHART_SHOW_PERIOD_SEP, false);
   ChartSetInteger(chart_id, CHART_SHOW_OHLC, false);
   ChartSetInteger(chart_id, CHART_SHOW_ONE_CLICK, false);
   ChartSetInteger(chart_id, CHART_SHOW_ASK_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_BID_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_TRADE_LEVELS, false);
   ChartSetInteger(chart_id, CHART_SHOW_OBJECT_DESCR, false);

   // 2️⃣ Bougies japonaises TradingView et zoom fixe
   ChartSetInteger(chart_id, CHART_MODE, CHART_CANDLES);
   ChartSetInteger(chart_id, CHART_SCALE, IA_ZOOM_FIXE);
   ChartSetInteger(chart_id, CHART_SCALEFIX, false);

   // 3️⃣ Couleurs TradingView Dark
   ChartSetInteger(chart_id, CHART_COLOR_BACKGROUND, IA_COULEUR_FOND);
   ChartSetInteger(chart_id, CHART_COLOR_FOREGROUND, IA_COULEUR_TEXTE);
   ChartSetInteger(chart_id, CHART_COLOR_GRID, IA_COULEUR_LIGNE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_UP, IA_COULEUR_HAUSSE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_DOWN, IA_COULEUR_BAISSE);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BULL, IA_COULEUR_HAUSSE);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BEAR, IA_COULEUR_BAISSE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_LINE, IA_COULEUR_LIGNE);

   // 4️⃣ Confort humain : échelles visibles + marge à droite + suivi du prix
   ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, true);
   ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, true);
   ChartSetInteger(chart_id, CHART_SHIFT, true);
   ChartSetDouble(chart_id, CHART_SHIFT_SIZE, 10.0);
   ChartSetInteger(chart_id, CHART_AUTOSCROLL, true);

   ChartRedraw(chart_id);
}

/**
 * Verrouille l'échelle verticale du graphique en respectant la règle MT5
 * qui ignore un changement de MAX si MAX < ancien MIN (ou inversement).
 *
 * Exemple :
 * IA_AppliquerEchelleVerticaleCentree(0, 1.0800, 1.0900);
 */
void IA_AppliquerEchelleVerticaleCentree(long chart_id, double nouveauMin, double nouveauMax)
{
   ChartSetInteger(chart_id, CHART_SCALEFIX, true);
   double ancienMax = ChartGetDouble(chart_id, CHART_FIXED_MAX);

   // Si on monte en prix, on pousse d'abord le plafond (MAX), sinon on descend d'abord le plancher (MIN)
   if(nouveauMin >= ancienMax)
   {
      ChartSetDouble(chart_id, CHART_FIXED_MAX, nouveauMax);
      ChartSetDouble(chart_id, CHART_FIXED_MIN, nouveauMin);
   }
   else
   {
      ChartSetDouble(chart_id, CHART_FIXED_MIN, nouveauMin);
      ChartSetDouble(chart_id, CHART_FIXED_MAX, nouveauMax);
   }

   // Contrôle par relecture pour garantir que MT5 a bien appliqué les 2 bornes
   double verifMin = ChartGetDouble(chart_id, CHART_FIXED_MIN);
   double verifMax = ChartGetDouble(chart_id, CHART_FIXED_MAX);
   if(MathAbs(verifMin - nouveauMin) > 0.000001 || MathAbs(verifMax - nouveauMax) > 0.000001)
   {
      ChartSetInteger(chart_id, CHART_SCALEFIX, false);
      ChartRedraw(chart_id);
      ChartSetInteger(chart_id, CHART_SCALEFIX, true);
      ChartSetDouble(chart_id, CHART_FIXED_MIN, nouveauMin);
      ChartSetDouble(chart_id, CHART_FIXED_MAX, nouveauMax);
      ChartSetDouble(chart_id, CHART_FIXED_MIN, nouveauMin);
   }
}

/**
 * Fonction UNIQUE appelée à la fois par le Studio Backtest et par le futur Robot Temps Réel.
 * Garantit des captures 640x640 style TradingView 100% identiques au pixel près :
 * - Masque temporairement tous les objets (HUD + dessins personnels) sans les supprimer.
 * - Passe en mode strict IA (sans échelles, sans marge droite, sans Bid/Ask, zoom 3).
 * - Centre les bougies verticalement sur les `nbBougies` dernières barres jusqu'à `indexBougieDroite`.
 * - Prend la photo puis restaure instantanément l'interface et les dessins du trader.
 *
 * Exemple en Replay (dernière bougie = 0) :
 * IA_PrendreCaptureStandard(0, _Symbol, _Period, 0, "dataset_replay_ia\\buy_setup\\img.png", 640, 640, 78, 10.0, 200);
 *
 * Exemple en Temps Réel (exclut la bougie 0 naissante -> s'arrête à 1) :
 * IA_PrendreCaptureStandard(0, _Symbol, _Period, 1, "live_tmp\\check.png", 640, 640, 78, 10.0, 200);
 */
bool IA_PrendreCaptureStandard(
   long            chart_id,
   string          symbole,
   ENUM_TIMEFRAMES tf,
   int             indexBougieDroite,
   string          cheminRelatifImage,
   int             largeur,
   int             hauteur,
   int             nbBougies,
   double          margeYPct,
   int             pauseMs
)
{
   int totalDispo = Bars(symbole, tf);
   if(indexBougieDroite < 0 || totalDispo <= indexBougieDroite + 5)
   {
      PrintFormat("⚠️ [Module CaptureIA] Pas assez de bougies disponibles (%d) sur %s.", totalDispo, symbole);
      return false;
   }

   int nbBougiesCalcul = MathMin(nbBougies, totalDispo - indexBougieDroite);

   // 1️⃣ Sauvegarde de l'état actuel du graphique (pour restauration parfaite après la photo)
   bool   svgPriceScale = (bool)ChartGetInteger(chart_id, CHART_SHOW_PRICE_SCALE);
   bool   svgDateScale  = (bool)ChartGetInteger(chart_id, CHART_SHOW_DATE_SCALE);
   bool   svgShift      = (bool)ChartGetInteger(chart_id, CHART_SHIFT);
   double svgShiftSize  = ChartGetDouble(chart_id, CHART_SHIFT_SIZE);
   bool   svgAutoscroll = (bool)ChartGetInteger(chart_id, CHART_AUTOSCROLL);
   bool   svgScaleFix   = (bool)ChartGetInteger(chart_id, CHART_SCALEFIX);
   double svgFixedMin   = ChartGetDouble(chart_id, CHART_FIXED_MIN);
   double svgFixedMax   = ChartGetDouble(chart_id, CHART_FIXED_MAX);
   long   svgScale      = ChartGetInteger(chart_id, CHART_SCALE);
   bool   svgBidLine    = (bool)ChartGetInteger(chart_id, CHART_SHOW_BID_LINE);
   bool   svgAskLine    = (bool)ChartGetInteger(chart_id, CHART_SHOW_ASK_LINE);

   // 2️⃣ Masquage temporaire de TOUS les objets (HUD + éventuels tracés manuels du trader)
   // On sauvegarde aussi ZORDER et BACK pour qu'aucun fond ne recouvre les boutons après restauration
   int nbObjets = ObjectsTotal(chart_id, -1, -1);
   string nomsObjets[];
   long   visibilitesObjets[];
   long   zordersObjets[];
   long   backsObjets[];
   ArrayResize(nomsObjets, nbObjets);
   ArrayResize(visibilitesObjets, nbObjets);
   ArrayResize(zordersObjets, nbObjets);
   ArrayResize(backsObjets, nbObjets);

   for(int i = 0; i < nbObjets; i++)
   {
      string nomObj = ObjectName(chart_id, i, -1, -1);
      nomsObjets[i]        = nomObj;
      visibilitesObjets[i] = ObjectGetInteger(chart_id, nomObj, OBJPROP_TIMEFRAMES);
      zordersObjets[i]     = ObjectGetInteger(chart_id, nomObj, OBJPROP_ZORDER);
      backsObjets[i]       = ObjectGetInteger(chart_id, nomObj, OBJPROP_BACK);
      ObjectSetInteger(chart_id, nomObj, OBJPROP_TIMEFRAMES, OBJ_NO_PERIODS);
   }

   // 3️⃣ Passage temporaire en mode strict TradingView_IA (bougies pures, zoom 3, 0 marge)
   ChartSetInteger(chart_id, CHART_SHOW_GRID, false);
   ChartSetInteger(chart_id, CHART_SHOW_VOLUMES, CHART_VOLUME_HIDE);
   ChartSetInteger(chart_id, CHART_SHOW_PERIOD_SEP, false);
   ChartSetInteger(chart_id, CHART_SHOW_OHLC, false);
   ChartSetInteger(chart_id, CHART_SHOW_ONE_CLICK, false);
   ChartSetInteger(chart_id, CHART_SHOW_ASK_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_BID_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_TRADE_LEVELS, false);
   ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, false);
   ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, false);

   ChartSetInteger(chart_id, CHART_MODE, CHART_CANDLES);
   ChartSetInteger(chart_id, CHART_SCALE, IA_ZOOM_FIXE);
   ChartSetInteger(chart_id, CHART_SHIFT, false);
   ChartSetInteger(chart_id, CHART_AUTOSCROLL, false);

   ChartSetInteger(chart_id, CHART_COLOR_BACKGROUND, IA_COULEUR_FOND);
   ChartSetInteger(chart_id, CHART_COLOR_FOREGROUND, IA_COULEUR_TEXTE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_UP, IA_COULEUR_HAUSSE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_DOWN, IA_COULEUR_BAISSE);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BULL, IA_COULEUR_HAUSSE);
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BEAR, IA_COULEUR_BAISSE);
   ChartSetInteger(chart_id, CHART_COLOR_CHART_LINE, IA_COULEUR_LIGNE);

   // 4️⃣ Cadrage horizontal sur `indexBougieDroite`
   ENUM_ALIGN_MODE modeAlign = ALIGN_RIGHT;
   int barreDebutCalculY = indexBougieDroite;

   ChartSetInteger(chart_id, CHART_SCALEFIX, false);
   ChartRedraw(chart_id);

   if(indexBougieDroite == 0)
   {
      // Cas Replay (et live si on veut inclure la bougie 0) : extrême droite
      ChartNavigate(chart_id, CHART_END, 0);
      ChartRedraw(chart_id);
      Sleep(100);
   }
   else
   {
      // Cas Live clôture (indexBougieDroite = 1) : exclut la bougie 0 naissante
      int visibleBars = (int)ChartGetInteger(chart_id, CHART_VISIBLE_BARS);
      if(visibleBars <= 0) visibleBars = nbBougiesCalcul;

      int targetFirstBar = indexBougieDroite + nbBougiesCalcul - 1;
      int targetRightBar = targetFirstBar - visibleBars + 1;

      if(targetRightBar >= 0)
      {
         ChartNavigate(chart_id, CHART_END, -targetRightBar);
         ChartRedraw(chart_id);
         Sleep(120);

         int actualFirstBar = (int)ChartGetInteger(chart_id, CHART_FIRST_VISIBLE_BAR);
         if(actualFirstBar != targetFirstBar)
         {
            int correction = actualFirstBar - targetFirstBar;
            int rightCorrige = MathMax(0, targetRightBar - correction);
            ChartNavigate(chart_id, CHART_END, -rightCorrige);
            ChartRedraw(chart_id);
            Sleep(120);
            actualFirstBar = (int)ChartGetInteger(chart_id, CHART_FIRST_VISIBLE_BAR);
         }
         modeAlign = ALIGN_LEFT;
         barreDebutCalculY = MathMax(0, actualFirstBar - nbBougiesCalcul + 1);
      }
      else
      {
         ChartNavigate(chart_id, CHART_END, -indexBougieDroite);
         ChartRedraw(chart_id);
         Sleep(120);
         modeAlign = ALIGN_RIGHT;
      }
   }

   // 5️⃣ Centrage vertical strict sur les `nbBougiesCalcul` bougies affichées
   double hauts[], bas[];
   bool captureOk = false;

   if(CopyHigh(symbole, tf, barreDebutCalculY, nbBougiesCalcul, hauts) == nbBougiesCalcul &&
      CopyLow(symbole, tf, barreDebutCalculY, nbBougiesCalcul, bas) == nbBougiesCalcul)
   {
      double prixMax = hauts[ArrayMaximum(hauts)];
      double prixMin = bas[ArrayMinimum(bas)];
      double pointSym = SymbolInfoDouble(symbole, SYMBOL_POINT);
      if(pointSym <= 0) pointSym = 0.00001;

      double amplitude = MathMax(prixMax - prixMin, pointSym * 20);
      double marge = amplitude * (margeYPct / 100.0);

      IA_AppliquerEchelleVerticaleCentree(chart_id, prixMin - marge, prixMax + marge);
      ChartRedraw(chart_id);
      Sleep(pauseMs);

      captureOk = ChartScreenShot(chart_id, cheminRelatifImage, largeur, hauteur, modeAlign);
   }
   else
   {
      PrintFormat("❌ [Module CaptureIA] Échec CopyHigh/CopyLow sur %s.", symbole);
   }

   // 6️⃣ Restauration immédiate des réglages confort et de tous les objets graphiques
   ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, svgPriceScale);
   ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, svgDateScale);
   ChartSetInteger(chart_id, CHART_SHIFT, svgShift);
   ChartSetDouble(chart_id, CHART_SHIFT_SIZE, svgShiftSize);
   ChartSetInteger(chart_id, CHART_AUTOSCROLL, svgAutoscroll);
   ChartSetInteger(chart_id, CHART_SCALE, svgScale);
   ChartSetInteger(chart_id, CHART_SHOW_BID_LINE, svgBidLine);
   ChartSetInteger(chart_id, CHART_SHOW_ASK_LINE, svgAskLine);

   if(svgScaleFix)
   {
      IA_AppliquerEchelleVerticaleCentree(chart_id, svgFixedMin, svgFixedMax);
   }
   else
   {
      ChartSetInteger(chart_id, CHART_SCALEFIX, false);
   }

   for(int i = 0; i < nbObjets; i++)
   {
      if(ObjectFind(chart_id, nomsObjets[i]) >= 0)
      {
         ObjectSetInteger(chart_id, nomsObjets[i], OBJPROP_TIMEFRAMES, visibilitesObjets[i]);
         ObjectSetInteger(chart_id, nomsObjets[i], OBJPROP_BACK, backsObjets[i]);
         ObjectSetInteger(chart_id, nomsObjets[i], OBJPROP_ZORDER, zordersObjets[i]);
      }
   }

   ChartNavigate(chart_id, CHART_END, 0);
   ChartRedraw(chart_id);
   return captureOk;
}
//+------------------------------------------------------------------+
