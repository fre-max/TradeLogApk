//+------------------------------------------------------------------+
//|                                       FiligraneTradingView.mq5   |
//|         🏷️ Filigrane Discret Style TradingView (Paire + UT)      |
//|  Affiche en grand et en arrière-plan le symbole, le timeframe    |
//|  et la description sans jamais gêner la lecture des bougies.     |
//+------------------------------------------------------------------+
#property copyright   "JournalMobileAPK - Filigrane TradingView MT5"
#property version     "1.00"
#property description "Affiche en filigrane centré (arrière-plan) la paire, le timeframe et la description exacte, exactement comme sur TradingView."
#property indicator_chart_window
#property indicator_plots 0

// ==============================================================================
// ⚙️ PARAMÈTRES SIMPLES MODIFIABLES PAR L'UTILISATEUR
// ==============================================================================

input group "=== 🏷️ CONTENU DU FILIGRANE ==="
input bool   InpAfficherTimeframe   = true;          // Afficher la période (ex: EURUSD, H1)
input bool   InpAfficherDescription = true;          // Afficher le nom complet de l'actif en dessous

input group "=== 🎨 APPARENCE & DISCRÉTION ==="
input int    InpTailleSymbole       = 56;            // Taille du texte principal (Paire + UT)
input int    InpTailleDescription   = 20;            // Taille de la description en dessous
input string InpPolice              = "Arial";       // Police lisible sur Windows et Linux/VPS
input bool   InpCouleurAuto         = true;          // Adapter automatiquement la couleur au thème sombre/clair
input int    InpIntensitePourcent   = 14;            // Discrétion en % (10 = très léger, 20 = plus visible)
input color  InpCouleurManuelle     = C'45,50,63';    // Couleur utilisée si InpCouleurAuto = false

#define PREFIXE_FILIGRANE_TV "TV_WATERMARK_"

/**
 * Convertit une période MetaTrader 5 en libellé court style TradingView ("M15", "H1", "H4", "D1").
 *
 * Exemple :
 * string tf = ObtenirLibelleTimeframeCourt(PERIOD_H1); // "H1"
 */
string ObtenirLibelleTimeframeCourt(ENUM_TIMEFRAMES tf)
{
   switch(tf)
   {
      case PERIOD_M1:  return "M1";
      case PERIOD_M2:  return "M2";
      case PERIOD_M3:  return "M3";
      case PERIOD_M4:  return "M4";
      case PERIOD_M5:  return "M5";
      case PERIOD_M6:  return "M6";
      case PERIOD_M10: return "M10";
      case PERIOD_M12: return "M12";
      case PERIOD_M15: return "M15";
      case PERIOD_M20: return "M20";
      case PERIOD_M30: return "M30";
      case PERIOD_H1:  return "H1";
      case PERIOD_H2:  return "H2";
      case PERIOD_H3:  return "H3";
      case PERIOD_H4:  return "H4";
      case PERIOD_H6:  return "H6";
      case PERIOD_H8:  return "H8";
      case PERIOD_H12: return "H12";
      case PERIOD_D1:  return "D1";
      case PERIOD_W1:  return "W1";
      case PERIOD_MN1: return "MN1";
   }
   string nom = EnumToString(tf);
   StringReplace(nom, "PERIOD_", "");
   return nom;
}

/**
 * Calcule automatiquement une couleur de filigrane discrète en mélangeant la couleur
 * de fond du graphique avec une teinte claire (si fond sombre) ou foncée (si fond clair).
 *
 * Exemple :
 * color coul = CalculerCouleurFiligraneAuto(0, 14); // Gris-bleu discret sur fond #131722
 */
color CalculerCouleurFiligraneAuto(long chartId, int intensitePct)
{
   color fond = (color)ChartGetInteger(chartId, CHART_COLOR_BACKGROUND);
   int rFond  = (int)(fond & 0xFF);
   int gFond  = (int)((fond >> 8) & 0xFF);
   int bFond  = (int)((fond >> 16) & 0xFF);

   bool fondEstSombre = ((rFond + gFond + bFond) / 3) < 128;
   int rCible = fondEstSombre ? 210 : 20;
   int gCible = fondEstSombre ? 220 : 25;
   int bCible = fondEstSombre ? 240 : 35;

   double ratio = MathMax(4, MathMin(50, intensitePct)) / 100.0;
   int rFinal   = (int)MathRound(rFond + (rCible - rFond) * ratio);
   int gFinal   = (int)MathRound(gFond + (gCible - gFond) * ratio);
   int bFinal   = (int)MathRound(bFond + (bCible - bFond) * ratio);

   return (color)((bFinal << 16) | (gFinal << 8) | rFinal);
}

/**
 * Crée ou replace les étiquettes centrées en arrière-plan du graphique (derrière les bougies).
 *
 * Exemple :
 * DessinerFiligrane();
 */
void DessinerFiligrane()
{
   int largeur = (int)ChartGetInteger(0, CHART_WIDTH_IN_PIXELS);
   int hauteur = (int)ChartGetInteger(0, CHART_HEIGHT_IN_PIXELS);
   if(largeur <= 0) largeur = 1280;
   if(hauteur <= 0) hauteur = 720;

   color couleurTexte = InpCouleurAuto
      ? CalculerCouleurFiligraneAuto(0, InpIntensitePourcent)
      : InpCouleurManuelle;

   // 1️⃣ Texte principal : Symbole + Timeframe (ex: "EURUSD, H1")
   string textePrincipal = _Symbol;
   if(InpAfficherTimeframe)
      textePrincipal += ", " + ObtenirLibelleTimeframeCourt(_Period);

   int centreX = largeur / 2;
   int centreY = hauteur / 2;
   int decalageHaut = InpAfficherDescription ? 18 : 0;

   string nomSym = PREFIXE_FILIGRANE_TV + "SYM";
   if(ObjectFind(0, nomSym) < 0)
      ObjectCreate(0, nomSym, OBJ_LABEL, 0, 0, 0);

   ObjectSetInteger(0, nomSym, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, nomSym, OBJPROP_ANCHOR, ANCHOR_CENTER);
   ObjectSetInteger(0, nomSym, OBJPROP_XDISTANCE, centreX);
   ObjectSetInteger(0, nomSym, OBJPROP_YDISTANCE, centreY - decalageHaut);
   ObjectSetString(0, nomSym, OBJPROP_TEXT, textePrincipal);
   ObjectSetString(0, nomSym, OBJPROP_FONT, InpPolice);
   ObjectSetInteger(0, nomSym, OBJPROP_FONTSIZE, MathMax(14, InpTailleSymbole));
   ObjectSetInteger(0, nomSym, OBJPROP_COLOR, couleurTexte);
   ObjectSetInteger(0, nomSym, OBJPROP_BACK, true);        // Toujours derrière les bougies
   ObjectSetInteger(0, nomSym, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, nomSym, OBJPROP_HIDDEN, true);
   ObjectSetInteger(0, nomSym, OBJPROP_ZORDER, -1);

   // 2️⃣ Description complète sous le symbole (ex: "Euro vs US Dollar")
   string nomDesc = PREFIXE_FILIGRANE_TV + "DESC";
   string descActif = SymbolInfoString(_Symbol, SYMBOL_DESCRIPTION);
   if(InpAfficherDescription && descActif != "")
   {
      if(ObjectFind(0, nomDesc) < 0)
         ObjectCreate(0, nomDesc, OBJ_LABEL, 0, 0, 0);

      ObjectSetInteger(0, nomDesc, OBJPROP_CORNER, CORNER_LEFT_UPPER);
      ObjectSetInteger(0, nomDesc, OBJPROP_ANCHOR, ANCHOR_CENTER);
      ObjectSetInteger(0, nomDesc, OBJPROP_XDISTANCE, centreX);
      ObjectSetInteger(0, nomDesc, OBJPROP_YDISTANCE, centreY + 34);
      ObjectSetString(0, nomDesc, OBJPROP_TEXT, descActif);
      ObjectSetString(0, nomDesc, OBJPROP_FONT, InpPolice);
      ObjectSetInteger(0, nomDesc, OBJPROP_FONTSIZE, MathMax(8, InpTailleDescription));
      ObjectSetInteger(0, nomDesc, OBJPROP_COLOR, couleurTexte);
      ObjectSetInteger(0, nomDesc, OBJPROP_BACK, true);      // Toujours derrière les bougies
      ObjectSetInteger(0, nomDesc, OBJPROP_SELECTABLE, false);
      ObjectSetInteger(0, nomDesc, OBJPROP_HIDDEN, true);
      ObjectSetInteger(0, nomDesc, OBJPROP_ZORDER, -1);
   }
   else if(ObjectFind(0, nomDesc) >= 0)
   {
      ObjectDelete(0, nomDesc);
   }
}

//+------------------------------------------------------------------+
//| Initialisation de l'indicateur Filigrane TradingView             |
//+------------------------------------------------------------------+
int OnInit()
{
   DessinerFiligrane();
   ChartRedraw(0);
   return(INIT_SUCCEEDED);
}

//+------------------------------------------------------------------+
//| Nettoyage complet lors de la suppression de l'indicateur         |
//+------------------------------------------------------------------+
void OnDeinit(const int reason)
{
   ObjectsDeleteAll(0, PREFIXE_FILIGRANE_TV);
   ChartRedraw(0);
}

//+------------------------------------------------------------------+
//| Recentrage automatique dès que la fenêtre du graphique change    |
//+------------------------------------------------------------------+
void OnChartEvent(
   const int id,
   const long &lparam,
   const double &dparam,
   const string &sparam
)
{
   if(id == CHARTEVENT_CHART_CHANGE)
   {
      DessinerFiligrane();
      ChartRedraw(0);
   }
}

//+------------------------------------------------------------------+
//| Calcul minimal requis par MQL5 (aucune charge CPU sur les ticks) |
//+------------------------------------------------------------------+
int OnCalculate(
   const int rates_total,
   const int prev_calculated,
   const datetime &time[],
   const double &open[],
   const double &high[],
   const double &low[],
   const double &close[],
   const long &tick_volume[],
   const long &volume[],
   const int &spread[]
)
{
   return(rates_total);
}
//+------------------------------------------------------------------+
