//+------------------------------------------------------------------+
//|                                     GenerateurCapturesMT5.mq5    |
//|         Générateur de Captures IA Style TradingView (v2.1)       |
//|                         Projet TradeLog                          |
//+------------------------------------------------------------------+
#property copyright "TradeLog"
#property link      "https://tradelog.local"
#property version   "2.10"
#property script_show_inputs

// ─── Paramètres de Source & Destination ───────────────────────────
input group "─── 1. Source JSON & Dossier de Sortie ───"
input string          InpNomFichierJSON      = "";                    // Nom du JSON dans MQL5/Files (vide = prend le plus récent automatiquement)
input string          InpDossierSortie       = "dataset_ia_a_trier";  // Dossier créé dans MQL5/Files/ pour ton tri manuel
input string          InpNomTemplate         = "TradingView_IA.tpl";  // Template unique appliqué à toutes les captures

input group "─── 2. Filtres & Contenu du Dataset ───"
input ENUM_TIMEFRAMES InpTimeframeMinimum    = PERIOD_H1;             // Timeframe minimum à capturer (ex: PERIOD_H1 ou PERIOD_M30)
input bool            InpInclureTousResultats = true;                 // Capturer win ET loss/missed pour que tu tries toi-même ?
input int             InpNbNegatifsParTrade  = 2;                     // Nombre d'exemples négatifs 'no_setup' générés par trade (0 = désactivé)
input bool            InpGenererVerification = true;                  // Sauvegarder 5 images témoins avec trait bleu sur la bougie d'entrée ?

input group "─── 3. Cadrage & Format Image (Identique au Live) ───"
input int             InpLargeurImage        = 640;                   // Largeur carrée standard (px)
input int             InpHauteurImage        = 640;                   // Hauteur carrée standard (px)
input int             InpNiveauZoom          = 3;                     // Zoom fixe (3 = 8px par bougie)
input int             InpNbBougiesCapture    = 78;                    // Nombre de bougies visibles à gauche jusqu'à l'entrée (0 bougie future !)
input bool            InpMasquerEchelles     = true;                  // Masquer axes prix/dates sur les images IA
input double          InpMargeVerticalePct   = 10.0;                  // Marge haute/basse autour des bougies (%) -> bougies centrées dans 80% de l'image
input int             InpPauseAffichageMs    = 500;                   // Attente de rendu DirectX avant photo (ms)

// ─── Structure d'un Trade lu depuis le JSON TradeLog ──────────────
struct TradeJSON
{
   string          id;
   string          symboleBrut;
   string          symboleCourtier;
   string          tfStr;
   ENUM_TIMEFRAMES tf;
   datetime        dateTrade;
   string          direction; // "BUY" ou "SELL"
   string          resultat;  // "win", "loss", "missed", etc.
};

//+------------------------------------------------------------------+
//| Fonctions Utilitaires : Timeframes, Symboles & Fichiers          |
//+------------------------------------------------------------------+

/**
 * Convertit un texte de timeframe (ex: "H4", "4H", "1D", "30m") en constante MT5.
 * Retourne PERIOD_CURRENT si le format est inconnu.
 *
 * Exemple :
 * ENUM_TIMEFRAMES tf = ConvertirTimeframe("4H"); // PERIOD_H4
 */
ENUM_TIMEFRAMES ConvertirTimeframe(string tf)
{
   StringTrimLeft(tf);
   StringTrimRight(tf);
   StringToUpper(tf);

   if(tf == "M1"  || tf == "1M"  || tf == "1")    return PERIOD_M1;
   if(tf == "M5"  || tf == "5M"  || tf == "5")    return PERIOD_M5;
   if(tf == "M15" || tf == "15M" || tf == "15")   return PERIOD_M15;
   if(tf == "M30" || tf == "30M" || tf == "30")   return PERIOD_M30;
   if(tf == "H1"  || tf == "1H"  || tf == "60")   return PERIOD_H1;
   if(tf == "H4"  || tf == "4H"  || tf == "240")  return PERIOD_H4;
   if(tf == "D1"  || tf == "1D"  || tf == "1440") return PERIOD_D1;
   if(tf == "W1"  || tf == "1W")                  return PERIOD_W1;

   return PERIOD_CURRENT;
}

/**
 * Convertit une constante ENUM_TIMEFRAMES en nom court lisible ("H1", "H4", "D1").
 */
string TFEnTexte(ENUM_TIMEFRAMES tf)
{
   if(tf == PERIOD_M1)  return "M1";
   if(tf == PERIOD_M5)  return "M5";
   if(tf == PERIOD_M15) return "M15";
   if(tf == PERIOD_M30) return "M30";
   if(tf == PERIOD_H1)  return "H1";
   if(tf == PERIOD_H4)  return "H4";
   if(tf == PERIOD_D1)  return "D1";
   if(tf == PERIOD_W1)  return "W1";
   return "H1";
}

/**
 * Détecte automatiquement le fichier JSON TradeLog le plus récent dans MQL5/Files/.
 *
 * Exemple :
 * string fichier = TrouverFichierJSONLePlusRecent();
 */
string TrouverFichierJSONLePlusRecent()
{
   string nomTrouve = "";
   string meilleurFichier = "";
   long dateMax = -1;

   long handle = FileFindFirst("trades_mt5_dataset*.json", nomTrouve);
   if(handle == INVALID_HANDLE)
   {
      // Plan B : chercher n'importe quel fichier .json dans MQL5/Files
      handle = FileFindFirst("*.json", nomTrouve);
   }

   if(handle != INVALID_HANDLE)
   {
      do
      {
         long dateModif = FileGetInteger(nomTrouve, FILE_MODIFY_DATE);
         if(dateModif > dateMax)
         {
            dateMax = dateModif;
            meilleurFichier = nomTrouve;
         }
      }
      while(FileFindNext(handle, nomTrouve));

      FileFindClose(handle);
   }

   return meilleurFichier;
}

/**
 * Trouve le nom exact du symbole chez le courtier connecté (gère les suffixes comme .r, .pro, _i).
 */
string ResoudreSymboleCourtier(string baseSymbole)
{
   if(SymbolSelect(baseSymbole, true)) return baseSymbole;

   int total = SymbolsTotal(false);
   for(int i = 0; i < total; i++)
   {
      string nom = SymbolName(i, false);
      if(StringFind(nom, baseSymbole) != -1)
      {
         SymbolSelect(nom, true);
         return nom;
      }
   }
   return baseSymbole;
}

/**
 * Extrait la valeur d'une clé dans un objet JSON simple.
 */
string ExtraireValeurJSON(string json, string cle)
{
   string motif = "\"" + cle + "\"";
   int posCle = StringFind(json, motif);
   if(posCle == -1) return "";

   int posDeuxPoints = StringFind(json, ":", posCle);
   if(posDeuxPoints == -1) return "";

   int debut = posDeuxPoints + 1;
   while(debut < StringLen(json) && (StringGetCharacter(json, debut) == ' ' || StringGetCharacter(json, debut) == '\t'))
      debut++;

   if(debut >= StringLen(json)) return "";

   if(StringGetCharacter(json, debut) == '\"')
   {
      debut++;
      int fin = StringFind(json, "\"", debut);
      if(fin == -1) return "";
      return StringSubstr(json, debut, fin - debut);
   }

   int finVirgule = StringFind(json, ",", debut);
   int finAccolade = StringFind(json, "}", debut);
   int fin = -1;

   if(finVirgule != -1 && finAccolade != -1)
      fin = MathMin(finVirgule, finAccolade);
   else if(finVirgule != -1)
      fin = finVirgule;
   else
      fin = finAccolade;

   if(fin == -1) return "";
   string val = StringSubstr(json, debut, fin - debut);
   StringTrimLeft(val);
   StringTrimRight(val);
   return val;
}

/**
 * Lit l'intégralité du fichier JSON et remplit le tableau des trades.
 * Ce chargement global permet aussi de vérifier les distances lors de la création des négatifs.
 */
int ChargerTousLesTrades(string nomFichier, TradeJSON &trades[])
{
   int handle = FileOpen(nomFichier, FILE_READ | FILE_TXT | FILE_ANSI);
   if(handle == INVALID_HANDLE)
   {
      PrintFormat("❌ [JSON] Impossible d'ouvrir '%s' dans MQL5/Files/.", nomFichier);
      return 0;
   }

   string contenu = "";
   while(!FileIsEnding(handle))
   {
      contenu += FileReadString(handle) + "\n";
   }
   FileClose(handle);

   ArrayResize(trades, 0);
   int curseur = 0;

   while(true)
   {
      int debutObjet = StringFind(contenu, "{", curseur);
      if(debutObjet == -1) break;

      int finObjet = StringFind(contenu, "}", debutObjet);
      if(finObjet == -1) break;

      string bloc = StringSubstr(contenu, debutObjet, (finObjet - debutObjet) + 1);
      curseur = finObjet + 1;

      string symboleBrut  = ExtraireValeurJSON(bloc, "symbole");
      string timestampStr = ExtraireValeurJSON(bloc, "timestamp_unix");
      if(symboleBrut == "" || timestampStr == "") continue;

      TradeJSON t;
      t.id              = ExtraireValeurJSON(bloc, "id");
      t.symboleBrut     = symboleBrut;
      t.symboleCourtier = ResoudreSymboleCourtier(symboleBrut);
      t.tfStr           = ExtraireValeurJSON(bloc, "timeframe");
      t.tf              = ConvertirTimeframe(t.tfStr);
      t.dateTrade       = (datetime)StringToInteger(timestampStr);

      string dir = ExtraireValeurJSON(bloc, "direction");
      StringToUpper(dir);
      t.direction = (dir == "SELL" || dir == "SHORT") ? "SELL" : "BUY";

      string res = ExtraireValeurJSON(bloc, "resultat");
      StringToLower(res);
      t.resultat = (res == "") ? "inconnu" : res;

      int n = ArraySize(trades);
      ArrayResize(trades, n + 1);
      trades[n] = t;
   }

   return ArraySize(trades);
}

//+------------------------------------------------------------------+
//| Style Graphique TradingView & Synchronisation Historique         |
//+------------------------------------------------------------------+

/**
 * Supprime tous les indicateurs et sous-fenêtres du graphique dédié.
 */
void SupprimerTousLesIndicateurs(long chart_id)
{
   int totalFenetres = (int)ChartGetInteger(chart_id, CHART_WINDOWS_TOTAL);
   for(int w = totalFenetres - 1; w >= 0; w--)
   {
      int totalInd = ChartIndicatorsTotal(chart_id, w);
      for(int i = totalInd - 1; i >= 0; i--)
      {
         string nom = ChartIndicatorName(chart_id, w, i);
         if(nom != "") ChartIndicatorDelete(chart_id, w, nom);
      }
   }
}

/**
 * Applique le template TradingView_IA.tpl et verrouille tous les paramètres
 * visuels pour garantir 100% d'identité entre l'entraînement et le temps réel.
 */
void AppliquerStyleTradingViewIA(long chart_id)
{
   bool tplOk = false;
   if(InpNomTemplate != "")
   {
      tplOk = ChartApplyTemplate(chart_id, InpNomTemplate);
      if(tplOk) Sleep(150);
   }

   // Sécurité : on force quand même le style TradingView exact par-dessus
   SupprimerTousLesIndicateurs(chart_id);
   ObjectsDeleteAll(chart_id, 0, -1);

   ChartSetInteger(chart_id, CHART_SHOW_GRID, false);
   ChartSetInteger(chart_id, CHART_SHOW_VOLUMES, CHART_VOLUME_HIDE);
   ChartSetInteger(chart_id, CHART_SHOW_PERIOD_SEP, false);
   ChartSetInteger(chart_id, CHART_SHOW_OHLC, false);
   ChartSetInteger(chart_id, CHART_SHOW_ONE_CLICK, false);
   ChartSetInteger(chart_id, CHART_SHOW_ASK_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_BID_LINE, false);
   ChartSetInteger(chart_id, CHART_SHOW_TRADE_LEVELS, false);
   ChartSetInteger(chart_id, CHART_SHOW_OBJECT_DESCR, false);

   ChartSetInteger(chart_id, CHART_MODE, CHART_CANDLES);
   ChartSetInteger(chart_id, CHART_SCALE, InpNiveauZoom);

   // Couleurs exactes TradingView Dark (#131722 / #26a69a / #ef5350)
   ChartSetInteger(chart_id, CHART_COLOR_BACKGROUND, C'19,23,34');
   ChartSetInteger(chart_id, CHART_COLOR_FOREGROUND, C'120,123,134');
   ChartSetInteger(chart_id, CHART_COLOR_CHART_UP, C'38,166,154');
   ChartSetInteger(chart_id, CHART_COLOR_CHART_DOWN, C'239,83,80');
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BULL, C'38,166,154');
   ChartSetInteger(chart_id, CHART_COLOR_CANDLE_BEAR, C'239,83,80');
   ChartSetInteger(chart_id, CHART_COLOR_CHART_LINE, C'42,46,57');

   ChartSetInteger(chart_id, CHART_SHOW_PRICE_SCALE, !InpMasquerEchelles);
   ChartSetInteger(chart_id, CHART_SHOW_DATE_SCALE, !InpMasquerEchelles);

   // Indispensable pour cadrer exactement la bougie d'entrée au bord droit
   ChartSetInteger(chart_id, CHART_AUTOSCROLL, false);
   ChartSetInteger(chart_id, CHART_SHIFT, false);
   ChartRedraw(chart_id);
}

/**
 * Demande à MT5 de télécharger/synchroniser l'historique autour de dateCible.
 */
bool SynchroniserHistorique(string symbole, ENUM_TIMEFRAMES tf, datetime dateCible)
{
   datetime tabTemps[];
   for(int essai = 0; essai < 30; essai++)
   {
      int nb = CopyTime(symbole, tf, dateCible, 100, tabTemps);
      if(nb > 0) return true;
      Sleep(150);
   }
   return false;
}

//+------------------------------------------------------------------+
//| Moteur de Capture Strictement Sans Fuite du Futur                |
//+------------------------------------------------------------------+

/**
 * Verrouille l'échelle verticale du graphique en contournant la règle MT5 qui ignore
 * un changement de MAX si MAX < ancien MIN (ou de MIN si MIN > ancien MAX).
 *
 * Exemple :
 * AppliquerEchelleVerticaleCentree(chart_id, 1.0800, 1.0900);
 */
void AppliquerEchelleVerticaleCentree(long chart_id, double nouveauMin, double nouveauMax)
{
   ChartSetInteger(chart_id, CHART_SCALEFIX, true);
   double ancienMax = ChartGetDouble(chart_id, CHART_FIXED_MAX);

   // Si la nouvelle plage est au-dessus de l'ancienne, on monte d'abord le plafond (MAX)
   // Sinon, on descend d'abord le plancher (MIN) pour que MAX > MIN soit toujours vrai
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

   // Contrôle par relecture : si MT5 a ignoré une borne, on réinitialise et réapplique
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
 * Navigue en position absolue vers barIndex (0 bougie future), puis calcule et centre
 * l'échelle verticale uniquement sur les bougies réellement affichées dans la capture.
 *
 * Exemple :
 * CapturerFenetreSansFutur(chart_id, "EURUSD", PERIOD_H4, barIndex, "dossier\\img.png", false);
 */
bool CapturerFenetreSansFutur(long chart_id, string symbole, ENUM_TIMEFRAMES tf, int barIndex, string cheminImage, bool avecLigneVerification)
{
   // Nombre de bougies visibles (si les échelles sont visibles, l'axe prix prend un peu de largeur)
   int nbBougies = InpMasquerEchelles ? InpNbBougiesCapture : MathMin(InpNbBougiesCapture, 70);
   int maxDispo = Bars(symbole, tf);
   if(barIndex < 0 || barIndex + nbBougies >= maxDispo)
   {
      PrintFormat("⚠️ [Capture] Pas assez d'historique avant la barre #%d sur %s %s.", barIndex, symbole, TFEnTexte(tf));
      return false;
   }

   // 1️⃣ Libérer l'échelle verticale avant de naviguer pour éviter tout blocage d'affichage
   ChartSetInteger(chart_id, CHART_SCALEFIX, false);
   ChartRedraw(chart_id);

   int visibleBars = (int)ChartGetInteger(chart_id, CHART_VISIBLE_BARS);
   if(visibleBars <= 0)
   {
      ChartRedraw(chart_id);
      Sleep(200);
      visibleBars = (int)ChartGetInteger(chart_id, CHART_VISIBLE_BARS);
   }
   if(visibleBars <= 0) visibleBars = nbBougies;

   // targetFirstBar = bougie la plus à gauche de notre fenêtre de capture 640px
   // targetRightBar = bougie la plus à droite de la fenêtre MT5 si elle est plus large que 640px
   int targetFirstBar = barIndex + nbBougies - 1;
   int targetRightBar = targetFirstBar - visibleBars + 1;

   ENUM_ALIGN_MODE modeAlign = ALIGN_LEFT;
   int barreDebutCalculY = barIndex;

   // 2️⃣ Navigation absolue (jamais de boucle CHART_CURRENT_POS qui accumule du retard)
   if(targetRightBar >= 0)
   {
      ChartNavigate(chart_id, CHART_END, -targetRightBar);
      ChartRedraw(chart_id);
      Sleep(200);

      int actualFirstBar = (int)ChartGetInteger(chart_id, CHART_FIRST_VISIBLE_BAR);
      if(actualFirstBar != targetFirstBar)
      {
         int correction = actualFirstBar - targetFirstBar;
         int rightBarCorrige = MathMax(0, targetRightBar - correction);
         ChartNavigate(chart_id, CHART_END, -rightBarCorrige);
         ChartRedraw(chart_id);
         Sleep(200);
         actualFirstBar = (int)ChartGetInteger(chart_id, CHART_FIRST_VISIBLE_BAR);
      }

      // On cale le calcul Y exactement sur les bougies réellement affichées à gauche dans la capture
      barreDebutCalculY = MathMax(0, actualFirstBar - nbBougies + 1);
   }
   else
   {
      // Cas d'un trade très récent proche de la bougie 0 : on aligne à droite
      ChartNavigate(chart_id, CHART_END, -barIndex);
      ChartRedraw(chart_id);
      Sleep(200);
      modeAlign = ALIGN_RIGHT;
      barreDebutCalculY = barIndex;
   }

   // 3️⃣ Calcul de l'échelle verticale STRICTEMENT sur les bougies affichées [barreDebutCalculY .. +nbBougies-1]
   // Aucune bougie future (< barIndex) n'est utilisée et les bougies sont centrées verticalement
   double hauts[], bas[];
   if(CopyHigh(symbole, tf, barreDebutCalculY, nbBougies, hauts) < nbBougies) return false;
   if(CopyLow(symbole, tf, barreDebutCalculY, nbBougies, bas) < nbBougies) return false;

   double prixMax = hauts[ArrayMaximum(hauts)];
   double prixMin = bas[ArrayMinimum(bas)];
   double pointSymbole = SymbolInfoDouble(symbole, SYMBOL_POINT);
   if(pointSymbole <= 0) pointSymbole = 0.00001;

   double amplitude = MathMax(prixMax - prixMin, pointSymbole * 20);
   double marge = amplitude * (InpMargeVerticalePct / 100.0);

   AppliquerEchelleVerticaleCentree(chart_id, prixMin - marge, prixMax + marge);

   // 4️⃣ Ligne verticale bleue uniquement pour les images de vérification humaine
   if(avecLigneVerification)
   {
      datetime tEntree = iTime(symbole, tf, barIndex);
      string nomLigne = "TL_VERIF_ENTREE";
      ObjectCreate(chart_id, nomLigne, OBJ_VLINE, 0, tEntree, 0);
      ObjectSetInteger(chart_id, nomLigne, OBJPROP_COLOR, clrDodgerBlue);
      ObjectSetInteger(chart_id, nomLigne, OBJPROP_STYLE, STYLE_DOT);
      ObjectSetInteger(chart_id, nomLigne, OBJPROP_WIDTH, 1);
      PrintFormat("🔍 [Verif Cadrage] barIndex=%d | barreDebutY=%d | min=%.5f | max=%.5f",
                  barIndex, barreDebutCalculY, prixMin - marge, prixMax + marge);
   }

   ChartRedraw(chart_id);
   Sleep(InpPauseAffichageMs);

   // 5️⃣ Prise de capture 640x640
   bool ok = ChartScreenShot(chart_id, cheminImage, InpLargeurImage, InpHauteurImage, modeAlign);

   // Nettoyage de la ligne de vérification pour laisser le graphique pur
   if(avecLigneVerification)
   {
      ObjectsDeleteAll(chart_id, "TL_VERIF_");
   }

   return ok;
}

/**
 * Vérifie qu'une date candidate pour un exemple négatif ('no_setup') est bien éloignée
 * d'au moins 30 bougies de TOUS les vrais trades du JSON sur la même paire.
 */
bool EstZoneSainePourNegatif(datetime dateCandidate, string symboleCourtier, ENUM_TIMEFRAMES tf, const TradeJSON &trades[])
{
   long distanceMinSec = (long)PeriodSeconds(tf) * 30;
   int total = ArraySize(trades);

   for(int i = 0; i < total; i++)
   {
      if(trades[i].symboleCourtier != symboleCourtier) continue;
      if(MathAbs((long)trades[i].dateTrade - (long)dateCandidate) < distanceMinSec)
      {
         return false; // Trop proche d'un vrai setup
      }
   }
   return true;
}

/**
 * Formate une date en texte propre pour les noms de fichiers (ex: 20250516_1200).
 */
string FormaterDateFichier(datetime d)
{
   string s = TimeToString(d, TIME_DATE | TIME_MINUTES);
   StringReplace(s, ".", "");
   StringReplace(s, ":", "");
   StringReplace(s, " ", "_");
   return s;
}

/**
 * Nettoie un identifiant pour qu'il soit valide dans un nom de fichier Windows.
 */
string NettoyerIdFichier(string id)
{
   StringReplace(id, "/", "_");
   StringReplace(id, "\\", "_");
   StringReplace(id, ":", "_");
   return (StringLen(id) > 12) ? StringSubstr(id, 0, 12) : id;
}

//+------------------------------------------------------------------+
//| Point d'Entrée Principal du Script                               |
//+------------------------------------------------------------------+

void OnStart()
{
   Print("🚀 [TradeLog v2.1] Démarrage du Générateur de Captures Style TradingView...");

   // 1️⃣ Résolution du fichier JSON source
   string fichierJSON = InpNomFichierJSON;
   if(fichierJSON == "")
   {
      fichierJSON = TrouverFichierJSONLePlusRecent();
   }

   if(fichierJSON == "")
   {
      MessageBox(
         "Aucun fichier JSON trouvé dans MQL5/Files/.\n\nExporte d'abord tes trades depuis TradeLog (Paramètres -> Exporter JSON MT5) et place le fichier dans MQL5/Files/.",
         "TradeLog - Fichier JSON manquant",
         MB_OK | MB_ICONERROR
      );
      return;
   }

   PrintFormat("📖 [JSON] Fichier utilisé : %s", fichierJSON);

   // 2️⃣ Chargement de tous les trades
   TradeJSON trades[];
   int totalTrades = ChargerTousLesTrades(fichierJSON, trades);
   if(totalTrades == 0)
   {
      Print("❌ [JSON] Aucun trade valide trouvé dans le fichier.");
      return;
   }
   PrintFormat("📊 [JSON] %d trades chargés.", totalTrades);

   // 3️⃣ Création de l'arborescence propre pour le tri manuel
   FolderCreate(InpDossierSortie);
   FolderCreate(InpDossierSortie + "\\buy_setup");
   FolderCreate(InpDossierSortie + "\\sell_setup");
   FolderCreate(InpDossierSortie + "\\no_setup");
   if(InpGenererVerification)
   {
      FolderCreate(InpDossierSortie + "\\verification_cadrage");
   }

   // 4️⃣ Ouverture d'un graphique dédié unique (pour ne pas redémarrer le script courant)
   long chartCapture = -1;
   string symboleActuel = "";
   ENUM_TIMEFRAMES tfActuel = PERIOD_CURRENT;

   int nbBuy = 0;
   int nbSell = 0;
   int nbNegatifs = 0;
   int nbVerif = 0;
   int nbIgnoresTF = 0;
   int nbIgnoresHisto = 0;
   string detailIgnores = "";

   // 5️⃣ Boucle de traitement de chaque trade
   for(int i = 0; i < totalTrades; i++)
   {
      TradeJSON t = trades[i];

      // Filtre 1 : Timeframe valide et >= InpTimeframeMinimum
      if(t.tf == PERIOD_CURRENT || PeriodSeconds(t.tf) < PeriodSeconds(InpTimeframeMinimum))
      {
         nbIgnoresTF++;
         continue;
      }

      // Filtre 2 : Résultat (si l'utilisateur décoche InpInclureTousResultats, ne prend que les win)
      if(!InpInclureTousResultats && t.resultat != "win")
      {
         continue;
      }

      // Ouverture ou réutilisation du graphique dédié sur le bon symbole/TF
      if(chartCapture <= 0)
      {
         chartCapture = ChartOpen(t.symboleCourtier, t.tf);
         if(chartCapture <= 0)
         {
            PrintFormat("⚠️ Impossible d'ouvrir %s (%s).", t.symboleCourtier, TFEnTexte(t.tf));
            nbIgnoresHisto++;
            detailIgnores += StringFormat("- %s | %s | %s (symbole introuvable)\n", t.symboleBrut, t.tfStr, TimeToString(t.dateTrade));
            continue;
         }
         symboleActuel = t.symboleCourtier;
         tfActuel = t.tf;
         AppliquerStyleTradingViewIA(chartCapture);
      }
      else if(symboleActuel != t.symboleCourtier || tfActuel != t.tf)
      {
         ChartSetSymbolPeriod(chartCapture, t.symboleCourtier, t.tf);
         symboleActuel = t.symboleCourtier;
         tfActuel = t.tf;
         Sleep(300);
         AppliquerStyleTradingViewIA(chartCapture);
      }

      // Synchronisation historique et recherche exacte de la bougie d'entrée
      SynchroniserHistorique(t.symboleCourtier, t.tf, t.dateTrade);
      int barIndex = iBarShift(t.symboleCourtier, t.tf, t.dateTrade, false);
      datetime dateReelle = (barIndex >= 0) ? iTime(t.symboleCourtier, t.tf, barIndex) : 0;

      // Vérification stricte : la bougie trouvée doit correspondre à la date du trade (tolérance max 3 bougies pour week-end/fuseau)
      long ecartMaxSec = (long)PeriodSeconds(t.tf) * 3;
      if(barIndex < 0 || dateReelle == 0 || MathAbs((long)dateReelle - (long)t.dateTrade) > ecartMaxSec)
      {
         nbIgnoresHisto++;
         string msgIgn = StringFormat("- %s | %s | %s (historique manquant sur ce serveur MT5)\n",
                                      t.symboleBrut, TFEnTexte(t.tf), TimeToString(t.dateTrade));
         detailIgnores += msgIgn;
         Print("⚠️ " + msgIgn);
         continue;
      }

      // Construction du nom de fichier clair pour le tri humain
      string dateTexte = FormaterDateFichier(dateReelle);
      string resMaj = t.resultat;
      StringToUpper(resMaj);
      string sousDossier = (t.direction == "BUY") ? "buy_setup" : "sell_setup";
      string nomFichierImg = StringFormat("%s_%s_%s_%s_%s_%s.png",
                                          t.symboleBrut, TFEnTexte(t.tf), dateTexte,
                                          t.direction, resMaj, NettoyerIdFichier(t.id));
      string cheminComplet = InpDossierSortie + "\\" + sousDossier + "\\" + nomFichierImg;

      // Capture propre (0 bougie future)
      if(CapturerFenetreSansFutur(chartCapture, t.symboleCourtier, t.tf, barIndex, cheminComplet, false))
      {
         if(t.direction == "BUY") nbBuy++; else nbSell++;
         PrintFormat("📸 [%d/%d] %s -> %s", i + 1, totalTrades, sousDossier, nomFichierImg);

         // Sauvegarde jusqu'à 5 témoins visuels pour que l'utilisateur vérifie le cadrage
         if(InpGenererVerification && nbVerif < 5)
         {
            string cheminVerif = InpDossierSortie + "\\verification_cadrage\\VERIF_" + nomFichierImg;
            if(CapturerFenetreSansFutur(chartCapture, t.symboleCourtier, t.tf, barIndex, cheminVerif, true))
            {
               nbVerif++;
            }
         }

         // Génération d'exemples négatifs 'no_setup' dans le passé sain
         int decalages[4] = {45, 110, 175, 240};
         int negCreesPourCeTrade = 0;
         for(int k = 0; k < 4 && negCreesPourCeTrade < InpNbNegatifsParTrade; k++)
         {
            int barNeg = barIndex + decalages[k];
            if(barNeg + InpNbBougiesCapture >= Bars(t.symboleCourtier, t.tf)) continue;

            datetime dateNeg = iTime(t.symboleCourtier, t.tf, barNeg);
            if(dateNeg == 0) continue;

            if(EstZoneSainePourNegatif(dateNeg, t.symboleCourtier, t.tf, trades))
            {
               string nomNeg = StringFormat("%s_%s_%s_NOSETUP_%d_%d.png",
                                            t.symboleBrut, TFEnTexte(t.tf), FormaterDateFichier(dateNeg), i, k);
               string cheminNeg = InpDossierSortie + "\\no_setup\\" + nomNeg;
               if(CapturerFenetreSansFutur(chartCapture, t.symboleCourtier, t.tf, barNeg, cheminNeg, false))
               {
                  nbNegatifs++;
                  negCreesPourCeTrade++;
               }
            }
         }
      }
   }

   // Fermeture propre du graphique dédié
   if(chartCapture > 0)
   {
      ChartClose(chartCapture);
   }

   // 6️⃣ Écriture du rapport clair pour l'utilisateur
   string cheminRapport = InpDossierSortie + "\\rapport_captures.txt";
   int hRap = FileOpen(cheminRapport, FILE_WRITE | FILE_TXT | FILE_ANSI);
   string resume = StringFormat(
      "=== RAPPORT DE CAPTURES IA (STYLE TRADINGVIEW) ===\n"
      "Fichier JSON lu        : %s\n"
      "Trades dans le JSON    : %d\n"
      "Timeframe minimum      : %s\n"
      "Captures BUY           : %d (dossier buy_setup/)\n"
      "Captures SELL          : %d (dossier sell_setup/)\n"
      "Captures NO_SETUP      : %d (dossier no_setup/)\n"
      "Images de verif        : %d (dossier verification_cadrage/)\n"
      "Ignores (TF < min)     : %d\n"
      "Ignores (Histo absent) : %d\n",
      fichierJSON, totalTrades, TFEnTexte(InpTimeframeMinimum),
      nbBuy, nbSell, nbNegatifs, nbVerif, nbIgnoresTF, nbIgnoresHisto
   );

   if(hRap != INVALID_HANDLE)
   {
      FileWriteString(hRap, resume);
      if(detailIgnores != "")
      {
         FileWriteString(hRap, "\n--- Détail des trades ignorés (historique manquant) ---\n");
         FileWriteString(hRap, detailIgnores);
      }
      FileClose(hRap);
   }

   Print(resume);

   string msgFin = StringFormat(
      "✅ Captures terminées dans MQL5/Files/%s/\n\n"
      "• BUY (buy_setup) : %d\n"
      "• SELL (sell_setup) : %d\n"
      "• Négatifs (no_setup) : %d\n"
      "• Ignorés (TF < %s) : %d\n"
      "• Ignorés (historique absent) : %d\n\n"
      "👉 Vérifie d'abord le dossier 'verification_cadrage/', puis trie tes images dans 'buy_setup/' et 'sell_setup/'.",
      InpDossierSortie, nbBuy, nbSell, nbNegatifs, TFEnTexte(InpTimeframeMinimum), nbIgnoresTF, nbIgnoresHisto
   );
   MessageBox(msgFin, "TradeLog - Captures IA Terminées", MB_OK | MB_ICONINFORMATION);
}
//+------------------------------------------------------------------+
