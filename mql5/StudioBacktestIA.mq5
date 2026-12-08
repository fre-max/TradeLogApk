//+------------------------------------------------------------------+
//|                                           StudioBacktestIA.mq5   |
//|   Studio Backtest Bar-Replay & Simulateur TradeLog + IA (v2.2)   |
//|                         Projet TradeLog                          |
//+------------------------------------------------------------------+
#property copyright "TradeLog"
#property link      "https://tradelog.local"
#property version   "2.20"
#property description "Bar-Replay bougie par bougie style TradingView + Mode Capture Seule ou Position SL/TP + Export universel 80 bougies OHLC (.jsonl)."

#include <Module_CaptureIA.mqh>

// ─── 1. Période & Vitesse de Replay ───────────────────────────────
input group "─── 1. Période & Vitesse de Replay ───"
input datetime InpDateDebut           = D'2023.01.01 00:00'; // Date de départ du backtest
input int      InpNbBougiesInitiales  = 100;                 // Contexte historique visible avant le départ
input int      InpVitessePlayMs       = 800;                 // Vitesse Play auto en ms par bougie
input bool     InpRepriseAuto         = true;                // Reprendre là où tu t'es arrêté la dernière fois ?
input bool     InpRepriseSurDernierSetup = false;            // Si true, reprend directement à la date du dernier setup capturé

// ─── 2. Simulation de Trades (Façon TradeLog) ─────────────────────
input group "─── 2. Simulation de Trades (Façon TradeLog) ───"
input bool     InpActiverSimulationSLTP = false;             // Démarrer en mode SL/TP ? (false = Capture Seule par défaut, modifiable sur le HUD)
input double   InpCapitalInitial      = 10000.0;             // Capital de départ ($)
input double   InpRisqueParTradePct   = 1.0;                 // Risque par trade (% du capital)
input double   InpRatioRRDefaut       = 2.0;                 // R:R proposé à l'ouverture (ajustable à la souris)
input double   InpMultiplicateurATR_SL = 1.5;                // Distance initiale du SL (en multiples d'ATR 14)

// ─── 3. Captures IA (Standard TradingView) ────────────────────────
input group "─── 3. Captures IA (Standard TradingView) ───"
input string   InpDossierDataset      = "dataset_replay_ia"; // Dossier de sortie dans MQL5/Files/
input int      InpLargeurImage        = 640;                 // Largeur standard IA (px)
input int      InpHauteurImage        = 640;                 // Hauteur standard IA (px)
input int      InpNbBougiesCaptureIA  = 78;                  // Bougies cadrées sur la photo IA
input double   InpMargeVerticalePct   = 10.0;                // Marge haute/basse (%)
input int      InpPauseCaptureMs      = 200;                 // Attente rendu graphique avant photo (ms)
input int      InpNbBougiesOHLC       = 80;                  // Nombre de bougies OHLC enregistrées dans dataset_bougies_80.jsonl
input bool     InpFigerZoom           = false;               // Verrouiller le zoom à 3 dès le démarrage ? (modifiable sur le HUD)

// ─── Dimensions & Constantes du HUD ───────────────────────────────
#define HUD_X        12
#define HUD_Y        24
#define HUD_LARGEUR  340
#define HUD_HAUTEUR  368
#define DATE_FIN_MAX D'2099.12.31 23:59'

// ─── État Global du Replay ────────────────────────────────────────
string   g_prefixe            = "TL_REPLAY_";
string   g_prefixeTrade       = "TL_TRADE_";
string   g_symboleSource      = "";
bool     g_modeReplayActif    = false;
MqlRates g_bougies[];
int      g_totalBougies       = 0;
int      g_indexActuel        = 0;
bool     g_enLecture          = false;
int      g_vitesseMs          = 800;
bool     g_majLigneEnCours    = false;
bool     g_modeSimulationSLTP = false;
bool     g_zoomFige           = false;
bool     g_captureEnCours     = false;
datetime g_dateDerniereCapture = 0;

// ─── Statistiques de Compte & Captures IA ─────────────────────────
double   g_capital         = 10000.0;
int      g_nbWins          = 0;
int      g_nbLosses        = 0;
int      g_nbBE            = 0;
double   g_totalR          = 0.0;
int      g_nbBuy           = 0;
int      g_nbSell          = 0;
int      g_nbNoSetup       = 0;
string   g_statutTexte     = "Prêt : [->] avancer | [B]/[S] entrer + capturer";

// ─── État de la Position Active Simulée ───────────────────────────
bool     g_positionOuverte = false;
string   g_posDirection    = "";
datetime g_posDateEntree   = 0;
int      g_posIndexEntree  = 0;
double   g_posEntree       = 0.0;
double   g_posSL           = 0.0;
double   g_posTP           = 0.0;
double   g_posDistSLInit   = 0.0;
double   g_posRisqueMontant = 0.0;
double   g_posRRPrevu      = 0.0;
string   g_posFichierImage = "";

//+------------------------------------------------------------------+
//| Utilitaires Généraux & Sauvegardes                               |
//+------------------------------------------------------------------+

string ObtenirNomTF(ENUM_TIMEFRAMES tf)
{
   switch(tf)
   {
      case PERIOD_M1:  return "M1";
      case PERIOD_M5:  return "M5";
      case PERIOD_M15: return "M15";
      case PERIOD_M30: return "M30";
      case PERIOD_H1:  return "H1";
      case PERIOD_H4:  return "H4";
      case PERIOD_D1:  return "D1";
      case PERIOD_W1:  return "W1";
      default:         return EnumToString(tf);
   }
}

string FormaterDatePourFichier(datetime d)
{
   string s = TimeToString(d, TIME_DATE | TIME_MINUTES);
   StringReplace(s, ".", "");
   StringReplace(s, ":", "");
   StringReplace(s, " ", "_");
   return s;
}

string CheminFichierProgression()
{
   return InpDossierDataset + "\\progression_" + g_symboleSource + "_" + ObtenirNomTF(_Period) + ".txt";
}

/**
 * Calcule un ATR(14) simple sur l'historique déjà révélé (jusqu'à g_indexActuel).
 */
double CalculerATRSimple()
{
   int periode = 14;
   int debut = MathMax(1, g_indexActuel - periode + 1);
   double somme = 0.0;
   int compte = 0;

   for(int i = debut; i <= g_indexActuel; i++)
   {
      double tr1 = g_bougies[i].high - g_bougies[i].low;
      double tr2 = MathAbs(g_bougies[i].high - g_bougies[i - 1].close);
      double tr3 = MathAbs(g_bougies[i].low  - g_bougies[i - 1].close);
      somme += MathMax(tr1, MathMax(tr2, tr3));
      compte++;
   }

   double pt = SymbolInfoDouble(g_symboleSource, SYMBOL_POINT);
   if(pt <= 0) pt = 0.00001;
   if(compte == 0) return pt * 50.0;
   return MathMax(somme / compte, pt * 20.0);
}

void SauvegarderProgression()
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;

   FolderCreate(InpDossierDataset);
   int h = FileOpen(CheminFichierProgression(), FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h != INVALID_HANDLE)
   {
      long ts = (long)g_bougies[g_indexActuel].time;
      long tsDernierSetup = (long)g_dateDerniereCapture;
      string ligne = StringFormat("%I64d;%d;%d;%d;%.2f;%d;%d;%d;%.4f;%I64d",
                                  ts, g_nbBuy, g_nbSell, g_nbNoSetup,
                                  g_capital, g_nbWins, g_nbLosses, g_nbBE, g_totalR, tsDernierSetup);
      FileWriteString(h, ligne);
      FileClose(h);
   }
}

/**
 * Retrouve la date de la dernière capture depuis journal_captures.csv
 * si le fichier de progression ne la contient pas encore.
 */
datetime LireDerniereDateCaptureDepuisCSV()
{
   string cheminCsv = InpDossierDataset + "\\journal_captures.csv";
   int h = FileOpen(cheminCsv, FILE_READ | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return 0;

   string tfCible = ObtenirNomTF(_Period);
   datetime derniereDate = 0;

   while(!FileIsEnding(h))
   {
      string ligne = FileReadString(h);
      if(ligne == "" || StringFind(ligne, "date_bougie;") == 0) continue;

      string cols[];
      if(StringSplit(ligne, ';', cols) >= 3)
      {
         if(cols[1] == g_symboleSource && cols[2] == tfCible)
         {
            datetime d = StringToTime(cols[0]);
            if(d > 0) derniereDate = d;
         }
      }
   }
   FileClose(h);
   return derniereDate;
}

bool ChargerProgression(datetime &dateSauvee)
{
   int h = FileOpen(CheminFichierProgression(), FILE_READ | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE)
   {
      g_dateDerniereCapture = LireDerniereDateCaptureDepuisCSV();
      return false;
   }

   string ligne = FileReadString(h);
   FileClose(h);

   string m[];
   int nb = StringSplit(ligne, ';', m);
   if(nb < 1) return false;

   dateSauvee = (datetime)StringToInteger(m[0]);
   if(nb >= 4)
   {
      g_nbBuy     = (int)StringToInteger(m[1]);
      g_nbSell    = (int)StringToInteger(m[2]);
      g_nbNoSetup = (int)StringToInteger(m[3]);
   }
   if(nb >= 9)
   {
      g_capital  = StringToDouble(m[4]);
      g_nbWins   = (int)StringToInteger(m[5]);
      g_nbLosses = (int)StringToInteger(m[6]);
      g_nbBE     = (int)StringToInteger(m[7]);
      g_totalR   = StringToDouble(m[8]);
   }
   if(nb >= 10)
   {
      g_dateDerniereCapture = (datetime)StringToInteger(m[9]);
   }
   if(g_dateDerniereCapture <= 0)
   {
      g_dateDerniereCapture = LireDerniereDateCaptureDepuisCSV();
   }
   return (dateSauvee > 0);
}

void EnregistrerCaptureCSV(datetime dateBougie, string classe, string cheminImage)
{
   string cheminCsv = InpDossierDataset + "\\journal_captures.csv";
   bool existeDeja = FileIsExist(cheminCsv);

   int h = FileOpen(cheminCsv, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;

   if(!existeDeja || FileSize(h) == 0)
   {
      FileWriteString(h, "date_bougie;symbole;timeframe;classe;fichier\n");
   }
   FileSeek(h, 0, SEEK_END);
   string ligne = StringFormat("%s;%s;%s;%s;%s\n",
                               TimeToString(dateBougie, TIME_DATE | TIME_MINUTES),
                               g_symboleSource,
                               ObtenirNomTF(_Period),
                               classe,
                               cheminImage);
   FileWriteString(h, ligne);
   FileClose(h);
}

/**
 * Échappe les backslashes et guillemets pour produire du JSON 100 % valide.
 */
string EchapperPourJSON(string texte)
{
   StringReplace(texte, "\\", "\\\\");
   StringReplace(texte, "\"", "\\\"");
   return texte;
}

/**
 * Enregistre la fenêtre chronologique exacte des N dernières bougies OHLC (par défaut 80)
 * jusqu'à la bougie courante (0 bougie future) au format JSONL universel partagé avec TradeLog.
 *
 * Exemple :
 * EnregistrerBougiesOHLC_JSONL("buy_setup", "dataset_replay_ia\\buy_setup\\EURUSD_H4_20230412_0800_BUY.png");
 */
void EnregistrerBougiesOHLC_JSONL(string classe, string cheminImage)
{
   if(g_totalBougies == 0 || g_indexActuel < 0) return;

   int nb = MathMin(InpNbBougiesOHLC, g_indexActuel + 1);
   int debut = g_indexActuel - nb + 1;

   int digits = (int)SymbolInfoInteger(g_symboleSource, SYMBOL_DIGITS);
   if(digits <= 0) digits = 5;

   // 1️⃣ Construction du tableau JSON chronologique [debut .. g_indexActuel]
   string tabBougies = "[";
   for(int i = debut; i <= g_indexActuel; i++)
   {
      if(i > debut) tabBougies += ",";
      MqlRates b = g_bougies[i];
      tabBougies += StringFormat("{\"t\":%I64d,\"o\":%s,\"h\":%s,\"l\":%s,\"c\":%s,\"v\":%I64d}",
                                 (long)b.time,
                                 DoubleToString(b.open, digits),
                                 DoubleToString(b.high, digits),
                                 DoubleToString(b.low, digits),
                                 DoubleToString(b.close, digits),
                                 (long)b.tick_volume);
   }
   tabBougies += "]";

   // 2️⃣ Construction de la ligne JSONL universelle (identique à TradeLog)
   datetime dateActuelle = g_bougies[g_indexActuel].time;
   string ligneJson = StringFormat(
      "{\"version\":1,\"source\":\"mt5_replay\",\"symbole\":\"%s\",\"timeframe\":\"%s\",\"date_bougie\":\"%s\",\"timestamp_unix\":%I64d,\"classe\":\"%s\",\"nb_bougies\":%d,\"image\":\"%s\",\"bougies\":%s}\n",
      EchapperPourJSON(g_symboleSource),
      EchapperPourJSON(ObtenirNomTF(_Period)),
      EchapperPourJSON(TimeToString(dateActuelle, TIME_DATE | TIME_MINUTES)),
      (long)dateActuelle,
      EchapperPourJSON(classe),
      nb,
      EchapperPourJSON(cheminImage),
      tabBougies
   );

   // 3️⃣ Ajout à la fin du fichier dataset_bougies_80.jsonl
   FolderCreate(InpDossierDataset);
   string cheminJsonl = InpDossierDataset + "\\dataset_bougies_80.jsonl";
   int h = FileOpen(cheminJsonl, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE)
   {
      PrintFormat("❌ [Dataset OHLC] Impossible d'ouvrir '%s'.", cheminJsonl);
      return;
   }

   FileSeek(h, 0, SEEK_END);
   FileWriteString(h, ligneJson);
   FileClose(h);

   PrintFormat("🧠 [Dataset OHLC] %d bougies enregistrées (%s) -> dataset_bougies_80.jsonl", nb, classe);
}

void EnregistrerTradeJournal(string resultatMotif, datetime dateSortie, double prixSortie, double pnlR, double pnlDollar)
{
   int digits = (int)SymbolInfoInteger(g_symboleSource, SYMBOL_DIGITS);
   if(digits <= 0) digits = 5;

   // 1️⃣ Export CSV détaillé
   string cheminCsv = InpDossierDataset + "\\journal_trades.csv";
   bool existeDeja = FileIsExist(cheminCsv);
   int h = FileOpen(cheminCsv, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h != INVALID_HANDLE)
   {
      if(!existeDeja || FileSize(h) == 0)
      {
         FileWriteString(h, "date_entree;date_sortie;symbole;timeframe;direction;entree;sl;tp;prix_sortie;resultat;pnl_r;pnl_dollar;capital_apres;image_ia\n");
      }
      FileSeek(h, 0, SEEK_END);
      string ligne = StringFormat("%s;%s;%s;%s;%s;%s;%s;%s;%s;%s;%.2f;%.2f;%.2f;%s\n",
                                  TimeToString(g_posDateEntree, TIME_DATE | TIME_MINUTES),
                                  TimeToString(dateSortie, TIME_DATE | TIME_MINUTES),
                                  g_symboleSource,
                                  ObtenirNomTF(_Period),
                                  g_posDirection,
                                  DoubleToString(g_posEntree, digits),
                                  DoubleToString(g_posSL, digits),
                                  DoubleToString(g_posTP, digits),
                                  DoubleToString(prixSortie, digits),
                                  resultatMotif,
                                  pnlR,
                                  pnlDollar,
                                  g_capital,
                                  g_posFichierImage);
      FileWriteString(h, ligne);
      FileClose(h);
   }

   // 2️⃣ Export JSONL (1 objet JSON par ligne, facile à relire en Python ou JS)
   string cheminJson = InpDossierDataset + "\\journal_trades.jsonl";
   int hj = FileOpen(cheminJson, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(hj != INVALID_HANDLE)
   {
      FileSeek(hj, 0, SEEK_END);
      string json = StringFormat(
         "{\"symbole\":\"%s\",\"timeframe\":\"%s\",\"date_entree\":\"%s\",\"date_sortie\":\"%s\",\"direction\":\"%s\",\"entree\":%s,\"sl\":%s,\"tp\":%s,\"sortie\":%s,\"resultat\":\"%s\",\"pnl_r\":%.2f,\"pnl_dollar\":%.2f,\"image\":\"%s\"}\n",
         g_symboleSource,
         ObtenirNomTF(_Period),
         TimeToString(g_posDateEntree, TIME_DATE | TIME_MINUTES),
         TimeToString(dateSortie, TIME_DATE | TIME_MINUTES),
         g_posDirection,
         DoubleToString(g_posEntree, digits),
         DoubleToString(g_posSL, digits),
         DoubleToString(g_posTP, digits),
         DoubleToString(prixSortie, digits),
         resultatMotif,
         pnlR,
         pnlDollar,
         g_posFichierImage
      );
      FileWriteString(hj, json);
      FileClose(hj);
   }
}

//+------------------------------------------------------------------+
//| Lignes Graphiques de Position (Entrée, SL et TP déplaçables)     |
//+------------------------------------------------------------------+

void TracerOuMajLignesPosition()
{
   if(!g_positionOuverte) return;

   g_majLigneEnCours = true;
   int digits = (int)SymbolInfoInteger(g_symboleSource, SYMBOL_DIGITS);
   if(digits <= 0) digits = 5;

   // 1️⃣ Ligne d'entrée (fixe)
   string objEntree = g_prefixeTrade + "ENTRY";
   if(ObjectFind(0, objEntree) < 0) ObjectCreate(0, objEntree, OBJ_HLINE, 0, 0, g_posEntree);
   ObjectSetDouble(0, objEntree, OBJPROP_PRICE, g_posEntree);
   ObjectSetInteger(0, objEntree, OBJPROP_COLOR, clrDodgerBlue);
   ObjectSetInteger(0, objEntree, OBJPROP_STYLE, STYLE_SOLID);
   ObjectSetInteger(0, objEntree, OBJPROP_WIDTH, 2);
   ObjectSetInteger(0, objEntree, OBJPROP_SELECTABLE, false);
   ObjectSetInteger(0, objEntree, OBJPROP_SELECTED, false);
   ObjectSetString(0, objEntree, OBJPROP_TEXT, "ENTREE " + g_posDirection + " : " + DoubleToString(g_posEntree, digits));

   // 2️⃣ Ligne Stop Loss (déplaçable directement à la souris)
   string objSL = g_prefixeTrade + "SL";
   if(ObjectFind(0, objSL) < 0) ObjectCreate(0, objSL, OBJ_HLINE, 0, 0, g_posSL);
   ObjectSetDouble(0, objSL, OBJPROP_PRICE, g_posSL);
   ObjectSetInteger(0, objSL, OBJPROP_COLOR, IA_COULEUR_BAISSE);
   ObjectSetInteger(0, objSL, OBJPROP_STYLE, STYLE_DASH);
   ObjectSetInteger(0, objSL, OBJPROP_WIDTH, 2);
   ObjectSetInteger(0, objSL, OBJPROP_SELECTABLE, true);
   ObjectSetInteger(0, objSL, OBJPROP_SELECTED, true);
   ObjectSetString(0, objSL, OBJPROP_TEXT, "SL (glisser) : " + DoubleToString(g_posSL, digits));

   // 3️⃣ Ligne Take Profit (déplaçable directement à la souris)
   string objTP = g_prefixeTrade + "TP";
   if(ObjectFind(0, objTP) < 0) ObjectCreate(0, objTP, OBJ_HLINE, 0, 0, g_posTP);
   ObjectSetDouble(0, objTP, OBJPROP_PRICE, g_posTP);
   ObjectSetInteger(0, objTP, OBJPROP_COLOR, IA_COULEUR_HAUSSE);
   ObjectSetInteger(0, objTP, OBJPROP_STYLE, STYLE_DASH);
   ObjectSetInteger(0, objTP, OBJPROP_WIDTH, 2);
   ObjectSetInteger(0, objTP, OBJPROP_SELECTABLE, true);
   ObjectSetInteger(0, objTP, OBJPROP_SELECTED, true);
   ObjectSetString(0, objTP, OBJPROP_TEXT, StringFormat("TP (1:%.1f) : %s", g_posRRPrevu, DoubleToString(g_posTP, digits)));

   g_majLigneEnCours = false;
   ChartRedraw(0);
}

void SupprimerLignesPosition()
{
   ObjectsDeleteAll(0, g_prefixeTrade);
}

//+------------------------------------------------------------------+
//| Interface Graphique (HUD avec Z-Order verrouillé)                |
//+------------------------------------------------------------------+

void CreerLabel(string nom, int x, int y, string texte, color couleur, int taille = 9, string police = "Segoe UI")
{
   string obj = g_prefixe + nom;
   if(ObjectFind(0, obj) < 0) ObjectCreate(0, obj, OBJ_LABEL, 0, 0, 0);
   ObjectSetInteger(0, obj, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, obj, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, obj, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, obj, OBJPROP_COLOR, couleur);
   ObjectSetInteger(0, obj, OBJPROP_FONTSIZE, taille);
   ObjectSetString(0, obj, OBJPROP_FONT, police);
   ObjectSetString(0, obj, OBJPROP_TEXT, texte);
   ObjectSetInteger(0, obj, OBJPROP_BACK, false);
   ObjectSetInteger(0, obj, OBJPROP_ZORDER, 5);
   ObjectSetInteger(0, obj, OBJPROP_SELECTABLE, false);
}

void CreerBouton(string nom, int x, int y, int w, int h, string texte, color fond, color bordure, color couleurTexte = clrWhite, int taille = 8)
{
   string obj = g_prefixe + nom;
   if(ObjectFind(0, obj) < 0) ObjectCreate(0, obj, OBJ_BUTTON, 0, 0, 0);
   ObjectSetInteger(0, obj, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, obj, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, obj, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, obj, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, obj, OBJPROP_YSIZE, h);
   ObjectSetInteger(0, obj, OBJPROP_BGCOLOR, fond);
   ObjectSetInteger(0, obj, OBJPROP_BORDER_COLOR, bordure);
   ObjectSetInteger(0, obj, OBJPROP_COLOR, couleurTexte);
   ObjectSetInteger(0, obj, OBJPROP_FONTSIZE, taille);
   ObjectSetString(0, obj, OBJPROP_FONT, "Segoe UI Semibold");
   ObjectSetString(0, obj, OBJPROP_TEXT, texte);
   ObjectSetInteger(0, obj, OBJPROP_STATE, false);
   ObjectSetInteger(0, obj, OBJPROP_BACK, false);
   ObjectSetInteger(0, obj, OBJPROP_ZORDER, 10);
   ObjectSetInteger(0, obj, OBJPROP_SELECTABLE, false);
}

/**
 * Construit le tableau de bord complet en respectant strictement l'ordre d'empilement
 * (Fond créé en premier avec ZORDER=0, puis Labels ZORDER=5, puis Boutons ZORDER=10).
 */
void ConstruireHUD()
{
   // Nettoyage complet avant reconstruction pour garantir le bon ordre d'empilement
   ObjectsDeleteAll(0, g_prefixe);

   string fond = g_prefixe + "00_FOND";
   ObjectCreate(0, fond, OBJ_RECTANGLE_LABEL, 0, 0, 0);
   ObjectSetInteger(0, fond, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, fond, OBJPROP_XDISTANCE, HUD_X);
   ObjectSetInteger(0, fond, OBJPROP_YDISTANCE, HUD_Y);
   ObjectSetInteger(0, fond, OBJPROP_XSIZE, HUD_LARGEUR);
   ObjectSetInteger(0, fond, OBJPROP_YSIZE, HUD_HAUTEUR);
   ObjectSetInteger(0, fond, OBJPROP_BGCOLOR, C'24,28,40');
   ObjectSetInteger(0, fond, OBJPROP_BORDER_TYPE, BORDER_FLAT);
   ObjectSetInteger(0, fond, OBJPROP_COLOR, C'52,58,76');
   ObjectSetInteger(0, fond, OBJPROP_BACK, false);
   ObjectSetInteger(0, fond, OBJPROP_ZORDER, 0);
   ObjectSetInteger(0, fond, OBJPROP_SELECTABLE, false);

   int x = HUD_X + 12;
   CreerLabel("TITRE",   x, HUD_Y + 10,  "STUDIO BACKTEST IA  |  " + g_symboleSource + " " + ObtenirNomTF(_Period), C'220,225,235', 10, "Segoe UI Bold");
   CreerLabel("DATE",    x, HUD_Y + 32,  "...", C'155,162,180', 8);
   CreerLabel("CAPITAL", x, HUD_Y + 50,  "...", C'220,225,235', 9, "Segoe UI Semibold");
   CreerLabel("TRADES",  x, HUD_Y + 68,  "...", C'175,182,200', 8);
   CreerLabel("STATSIA", x, HUD_Y + 86,  "...", C'147,197,253', 8);

   // Ligne Options : Mode (Capture Seule / SL-TP) + Zoom Normal + Verrou Zoom
   int y0 = HUD_Y + 110;
   CreerBouton("BTN_MODE",       x,       y0, 126, 26, "Mode: CAPTURE", C'45,55,75', C'75,90,120');
   CreerBouton("BTN_ZOOM_RESET", x + 132, y0, 90,  26, "Zoom OK (Z)",   C'42,48,64', C'70,78,100');
   CreerBouton("BTN_ZOOM_LOCK",  x + 228, y0, 88,  26, "Zoom: LIBRE",   C'42,48,64', C'70,78,100');

   // Ligne Replay
   int y1 = HUD_Y + 142;
   CreerBouton("BTN_RECUL", x,       y1, 58,  28, "< -1",          C'42,48,64', C'70,78,100');
   CreerBouton("BTN_PLAY",  x + 64,  y1, 124, 28, "PLAY (Espace)", C'41,98,255', C'70,120,255');
   CreerBouton("BTN_AV1",   x + 194, y1, 58,  28, "+1 >",          C'42,48,64', C'70,78,100');
   CreerBouton("BTN_AV5",   x + 258, y1, 58,  28, "+5 >>",         C'42,48,64', C'70,78,100');

   // Ligne Vitesse + Retour Dernier Setup
   int y2 = HUD_Y + 176;
   CreerBouton("BTN_LENT",          x,       y2, 56,  26, "- Lent",           C'32,37,50', C'58,65,84', C'190,196,210');
   CreerLabel ("VITESSE",           x + 62,  y2 + 5, "800 ms", C'150,158,176', 8);
   CreerBouton("BTN_VITE",          x + 124, y2, 56,  26, "+ Vite",           C'32,37,50', C'58,65,84', C'190,196,210');
   CreerBouton("BTN_DERNIER_SETUP", x + 186, y2, 130, 26, "|< Dernier Setup", C'55,48,88', C'95,82,148');

   // Ligne Entrée Position + Capture IA
   CreerLabel("LBL_CAP", x, HUD_Y + 210, "CAPTURE IA (ou Entree + Capture) :", C'140,148,166', 8);
   int y3 = HUD_Y + 228;
   CreerBouton("BTN_BUY",     x,       y3, 101, 32, "BUY (Haut/B)",  C'30,136,126', C'38,166,154');
   CreerBouton("BTN_SELL",    x + 107, y3, 101, 32, "SELL (Bas/S)", C'198,62,60',  C'239,83,80');
   CreerBouton("BTN_NOSETUP", x + 214, y3, 102, 32, "FAUX (N)", C'75,85,99',   C'107,114,128');

   // Bloc Gestion Position Active
   CreerLabel("POS_INFO", x, HUD_Y + 268, "Position : Aucune", C'200,206,220', 8, "Segoe UI Semibold");
   int y4 = HUD_Y + 288;
   CreerBouton("BTN_BE",      x,       y4, 101, 26, "BE (E)",     C'45,55,75', C'75,90,120');
   CreerBouton("BTN_FERMER",  x + 107, y4, 101, 26, "Fermer (X)", C'180,83,9', C'217,119,6');
   CreerBouton("BTN_ANNULER", x + 214, y4, 102, 26, "Annuler",    C'55,60,72', C'85,92,110');

   // Pied de panneau : statut
   CreerLabel("STATUT", x, HUD_Y + 324, g_statutTexte, C'147,197,253', 8);
   CreerLabel("AIDE",   x, HUD_Y + 344, "<- -> Espace | Haut=Buy Bas=Sell N=Faux Z=Zoom | E=BE X=Close", C'110,118,136', 7);

   MettreAJourHUD();
}

void MettreAJourHUD()
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;

   datetime dateActuelle = g_bougies[g_indexActuel].time;
   ObjectSetString(0, g_prefixe + "DATE", OBJPROP_TEXT,
                   StringFormat("%s   |   Bougie %d / %d",
                                TimeToString(dateActuelle, TIME_DATE | TIME_MINUTES),
                                g_indexActuel + 1, g_totalBougies));

   if(g_modeSimulationSLTP)
   {
      double pctCapital = ((g_capital - InpCapitalInitial) / MathMax(InpCapitalInitial, 1.0)) * 100.0;
      ObjectSetString(0, g_prefixe + "CAPITAL", OBJPROP_TEXT,
                      StringFormat("Capital: %.2f $ (%+.2f%%)   |   Net: %+.2f R",
                                   g_capital, pctCapital, g_totalR));
      ObjectSetInteger(0, g_prefixe + "CAPITAL", OBJPROP_COLOR,
                       (pctCapital >= 0) ? IA_COULEUR_HAUSSE : IA_COULEUR_BAISSE);

      ObjectSetString(0, g_prefixe + "BTN_MODE", OBJPROP_TEXT, "Mode: SL/TP ON");
      ObjectSetInteger(0, g_prefixe + "BTN_MODE", OBJPROP_BGCOLOR, C'21,128,61');
      ObjectSetInteger(0, g_prefixe + "BTN_MODE", OBJPROP_BORDER_COLOR, C'34,197,94');
   }
   else
   {
      ObjectSetString(0, g_prefixe + "CAPITAL", OBJPROP_TEXT, "Mode : CAPTURE SEULE (sans SL/TP)");
      ObjectSetInteger(0, g_prefixe + "CAPITAL", OBJPROP_COLOR, C'147,197,253');

      ObjectSetString(0, g_prefixe + "BTN_MODE", OBJPROP_TEXT, "Mode: CAPTURE");
      ObjectSetInteger(0, g_prefixe + "BTN_MODE", OBJPROP_BGCOLOR, C'45,55,75');
      ObjectSetInteger(0, g_prefixe + "BTN_MODE", OBJPROP_BORDER_COLOR, C'75,90,120');
   }

   if(g_zoomFige)
   {
      ObjectSetString(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_TEXT, "Zoom: FIGE");
      ObjectSetInteger(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_BGCOLOR, C'180,83,9');
      ObjectSetInteger(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_BORDER_COLOR, C'245,158,11');
   }
   else
   {
      ObjectSetString(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_TEXT, "Zoom: LIBRE");
      ObjectSetInteger(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_BGCOLOR, C'42,48,64');
      ObjectSetInteger(0, g_prefixe + "BTN_ZOOM_LOCK", OBJPROP_BORDER_COLOR, C'70,78,100');
   }

   int totalFermes = g_nbWins + g_nbLosses + g_nbBE;
   double wr = (g_nbWins + g_nbLosses > 0) ? ((double)g_nbWins / (g_nbWins + g_nbLosses)) * 100.0 : 0.0;
   ObjectSetString(0, g_prefixe + "TRADES", OBJPROP_TEXT,
                   StringFormat("Trades: %d (%dW / %dL / %dBE)   |   WR: %.1f%%",
                                totalFermes, g_nbWins, g_nbLosses, g_nbBE, wr));

   ObjectSetString(0, g_prefixe + "STATSIA", OBJPROP_TEXT,
                   StringFormat("Captures IA -> BUY: %d  |  SELL: %d  |  FAUX: %d",
                                g_nbBuy, g_nbSell, g_nbNoSetup));

   ObjectSetString(0, g_prefixe + "VITESSE", OBJPROP_TEXT, IntegerToString(g_vitesseMs) + " ms");
   ObjectSetString(0, g_prefixe + "STATUT", OBJPROP_TEXT, g_statutTexte);

   if(g_positionOuverte)
   {
      double prixActuel = g_bougies[g_indexActuel].close;
      double flottantR = (g_posDirection == "BUY")
                         ? (prixActuel - g_posEntree) / g_posDistSLInit
                         : (g_posEntree - prixActuel) / g_posDistSLInit;
      ObjectSetString(0, g_prefixe + "POS_INFO", OBJPROP_TEXT,
                      StringFormat("Ouverte: %s | R:R 1:%.1f | Flottant: %+.2f R",
                                   g_posDirection, g_posRRPrevu, flottantR));
      ObjectSetInteger(0, g_prefixe + "POS_INFO", OBJPROP_COLOR,
                       (flottantR >= 0) ? IA_COULEUR_HAUSSE : IA_COULEUR_BAISSE);
   }
   else
   {
      ObjectSetString(0, g_prefixe + "POS_INFO", OBJPROP_TEXT,
                      g_modeSimulationSLTP ? "Position active : Aucune" : "SL/TP désactivé (Mode Capture Seule)");
      ObjectSetInteger(0, g_prefixe + "POS_INFO", OBJPROP_COLOR, C'160,168,186');
   }

   if(g_enLecture)
   {
      ObjectSetString(0, g_prefixe + "BTN_PLAY", OBJPROP_TEXT, "PAUSE (Espace)");
      ObjectSetInteger(0, g_prefixe + "BTN_PLAY", OBJPROP_BGCOLOR, C'217,119,6');
      ObjectSetInteger(0, g_prefixe + "BTN_PLAY", OBJPROP_BORDER_COLOR, C'245,158,11');
   }
   else
   {
      ObjectSetString(0, g_prefixe + "BTN_PLAY", OBJPROP_TEXT, "PLAY (Espace)");
      ObjectSetInteger(0, g_prefixe + "BTN_PLAY", OBJPROP_BGCOLOR, C'41,98,255');
      ObjectSetInteger(0, g_prefixe + "BTN_PLAY", OBJPROP_BORDER_COLOR, C'70,120,255');
   }

   ChartRedraw(0);
}

//+------------------------------------------------------------------+
//| Gestion des Positions Simulées + Captures IA                     |
//+------------------------------------------------------------------+

/**
 * Prend une capture 640x640 propre en détruisant puis reconstruisant le HUD
 * afin qu'aucun bouton ne soit jamais masqué après la photo.
 */
bool ExecuterCaptureSansBugHUD(string classe, string &cheminRelatifOut)
{
   FolderCreate(InpDossierDataset);
   FolderCreate(InpDossierDataset + "\\buy_setup");
   FolderCreate(InpDossierDataset + "\\sell_setup");
   FolderCreate(InpDossierDataset + "\\no_setup");

   datetime dateBougie = g_bougies[g_indexActuel].time;
   string etiquette = (classe == "buy_setup") ? "BUY" : ((classe == "sell_setup") ? "SELL" : "NOSETUP");
   string nomFichier = StringFormat("%s_%s_%s_%s.png",
                                    g_symboleSource,
                                    ObtenirNomTF(_Period),
                                    FormaterDatePourFichier(dateBougie),
                                    etiquette);
   cheminRelatifOut = InpDossierDataset + "\\" + classe + "\\" + nomFichier;

   // On retire temporairement le HUD avant la capture, puis on le reconstruit proprement après
   g_captureEnCours = true;
   ObjectsDeleteAll(0, g_prefixe);

   bool ok = IA_PrendreCaptureStandard(
      0,
      _Symbol,
      _Period,
      0,
      cheminRelatifOut,
      InpLargeurImage,
      InpHauteurImage,
      InpNbBougiesCaptureIA,
      InpMargeVerticalePct,
      InpPauseCaptureMs
   );

   g_captureEnCours = false;
   ConstruireHUD();
   return ok;
}

/**
 * Bascule entre le mode Capture Seule (rapide, sans SL/TP) et le mode Simulation SL/TP.
 */
void BasculerModeSimulation()
{
   if(g_positionOuverte && g_modeSimulationSLTP)
   {
      g_statutTexte = "⚠️ Ferme ou annule d'abord la position active.";
      MettreAJourHUD();
      return;
   }

   g_modeSimulationSLTP = !g_modeSimulationSLTP;
   g_statutTexte = g_modeSimulationSLTP
                   ? "📊 Mode TRADE SL/TP actif (simulation complète)."
                   : "📸 Mode CAPTURE SEULE actif (sans SL/TP).";
   MettreAJourHUD();
}

/**
 * Restaure instantanément la vue normale TradingView (zoom 3, échelle auto, bout droit).
 */
void ReinitialiserVueNormale()
{
   IA_AppliquerStyleConfortTradingView(0);
   ChartNavigate(0, CHART_END, 0);
   g_statutTexte = "🔍 Vue et zoom normal (3) restaurés.";
   MettreAJourHUD();
}

/**
 * Active ou désactive le verrouillage du zoom sur la valeur standard (3).
 */
void BasculerVerrouZoom()
{
   g_zoomFige = !g_zoomFige;
   if(g_zoomFige)
   {
      ChartSetInteger(0, CHART_SCALE, IA_ZOOM_FIXE);
      ChartRedraw(0);
      g_statutTexte = "🔒 Zoom figé sur 3 (plus modifiable par erreur).";
   }
   else
   {
      g_statutTexte = "🔓 Zoom libre (utilise [Zoom OK (Z)] si besoin).";
   }
   MettreAJourHUD();
}

/**
 * Ramène le graphique Replay exactement à la date du dernier setup capturé.
 */
void RevenirAuDernierSetup()
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;

   if(g_positionOuverte)
   {
      g_statutTexte = "⚠️ Ferme ou annule d'abord la position active.";
      MettreAJourHUD();
      return;
   }

   if(g_enLecture) BasculerLectureAuto();

   if(g_dateDerniereCapture <= 0)
   {
      g_statutTexte = "ℹ️ Aucun setup encore capturé sur cette paire/UT.";
      MettreAJourHUD();
      return;
   }

   int indexMin = MathMin(InpNbBougiesInitiales, g_totalBougies - 1);
   int targetIdx = indexMin;
   for(int i = indexMin; i < g_totalBougies; i++)
   {
      if(g_bougies[i].time >= g_dateDerniereCapture)
      {
         targetIdx = i;
         break;
      }
   }

   MqlRates ratesCible[];
   int nb = targetIdx + 1;
   ArrayResize(ratesCible, nb);
   for(int i = 0; i < nb; i++) ratesCible[i] = g_bougies[i];

   if(CustomRatesReplace(_Symbol, 0, DATE_FIN_MAX, ratesCible) < 0)
   {
      g_statutTexte = "❌ Erreur lors du retour au dernier setup.";
      MettreAJourHUD();
      return;
   }

   g_indexActuel = targetIdx;
   ChartNavigate(0, CHART_END, 0);
   SauvegarderProgression();

   g_statutTexte = StringFormat("⏮ Revenu au dernier setup (%s)",
                                TimeToString(g_bougies[g_indexActuel].time, TIME_DATE | TIME_MINUTES));
   MettreAJourHUD();
}

/**
 * Prend la capture IA (et ouvre la position simulée SL/TP uniquement si le mode SL/TP est actif).
 */
void OuvrirPositionEtCapturer(string direction)
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;

   if(g_modeSimulationSLTP && g_positionOuverte)
   {
      g_statutTexte = "⚠️ Ferme ou annule d'abord la position en cours.";
      MettreAJourHUD();
      return;
   }

   if(g_enLecture) BasculerLectureAuto();

   string classe = (direction == "BUY") ? "buy_setup" : "sell_setup";
   string cheminImg = "";

   // 1️⃣ Capture IA 100% pure AVANT d'afficher d'éventuelles lignes de trade
   bool capOk = ExecuterCaptureSansBugHUD(classe, cheminImg);
   if(capOk)
   {
      if(direction == "BUY") g_nbBuy++; else g_nbSell++;
      g_dateDerniereCapture = g_bougies[g_indexActuel].time;
      EnregistrerCaptureCSV(g_dateDerniereCapture, classe, cheminImg);
   }
   EnregistrerBougiesOHLC_JSONL(classe, capOk ? cheminImg : "");

   // Si l'utilisateur est en Mode Capture Seule, on s'arrête ici sans poser de SL/TP !
   if(!g_modeSimulationSLTP)
   {
      SauvegarderProgression();
      g_statutTexte = capOk
                      ? StringFormat("✅ Capture %s enregistrée (%s)", direction, TimeToString(g_bougies[g_indexActuel].time, TIME_DATE | TIME_MINUTES))
                      : "❌ Échec de la capture.";
      MettreAJourHUD();
      return;
   }

   // 2️⃣ Mode SL/TP actif : calcul des niveaux initiaux Entrée / SL / TP
   double pt = SymbolInfoDouble(g_symboleSource, SYMBOL_POINT);
   if(pt <= 0) pt = 0.00001;
   double distSL = MathMax(CalculerATRSimple() * InpMultiplicateurATR_SL, pt * 30.0);

   g_positionOuverte  = true;
   g_posDirection     = direction;
   g_posDateEntree    = g_bougies[g_indexActuel].time;
   g_posIndexEntree   = g_indexActuel;
   g_posEntree        = g_bougies[g_indexActuel].close;
   g_posDistSLInit    = distSL;
   g_posRisqueMontant = g_capital * (InpRisqueParTradePct / 100.0);
   g_posRRPrevu       = InpRatioRRDefaut;
   g_posFichierImage  = capOk ? cheminImg : "";

   if(direction == "BUY")
   {
      g_posSL = g_posEntree - distSL;
      g_posTP = g_posEntree + distSL * InpRatioRRDefaut;
   }
   else
   {
      g_posSL = g_posEntree + distSL;
      g_posTP = g_posEntree - distSL * InpRatioRRDefaut;
   }

   TracerOuMajLignesPosition();
   SauvegarderProgression();

   g_statutTexte = StringFormat("✅ %s ouvert + Capture IA OK ! Déplace SL/TP à la souris.", direction);
   MettreAJourHUD();
}

/**
 * Capture un faux setup / piège ('no_setup') sans ouvrir de position.
 */
void CapturerFauxSetup()
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;
   if(g_enLecture) BasculerLectureAuto();

   string cheminImg = "";
   bool capOk = ExecuterCaptureSansBugHUD("no_setup", cheminImg);
   EnregistrerBougiesOHLC_JSONL("no_setup", capOk ? cheminImg : "");

   if(capOk)
   {
      g_nbNoSetup++;
      g_dateDerniereCapture = g_bougies[g_indexActuel].time;
      EnregistrerCaptureCSV(g_dateDerniereCapture, "no_setup", cheminImg);
      SauvegarderProgression();
      g_statutTexte = StringFormat("✅ FAUX SETUP capturé (%s)", TimeToString(g_dateDerniereCapture, TIME_DATE | TIME_MINUTES));
   }
   else
   {
      g_statutTexte = "❌ Échec capture FAUX SETUP.";
   }
   MettreAJourHUD();
}

/**
 * Clôture la position simulée, met à jour Capital / Winrate / Net R et écrit le journal.
 */
void CloturerPosition(string motif, double prixSortie, double pnlR)
{
   if(!g_positionOuverte) return;

   double pnlDollar = g_posRisqueMontant * pnlR;
   g_capital += pnlDollar;
   g_totalR  += pnlR;

   if(pnlR > 0.05)       g_nbWins++;
   else if(pnlR < -0.05) g_nbLosses++;
   else                  g_nbBE++;

   EnregistrerTradeJournal(motif, g_bougies[g_indexActuel].time, prixSortie, pnlR, pnlDollar);

   g_positionOuverte = false;
   SupprimerLignesPosition();
   SauvegarderProgression();

   string icone = (pnlR > 0.05) ? "🏆 WIN" : ((pnlR < -0.05) ? "🛑 LOSS" : "⚖️ BE");
   g_statutTexte = StringFormat("%s (%s) : %+.2f R (%+.2f $)", icone, motif, pnlR, pnlDollar);
   MettreAJourHUD();
}

void MettreBreakEven()
{
   if(!g_positionOuverte)
   {
      g_statutTexte = "ℹ️ Aucune position active à passer à BE.";
      MettreAJourHUD();
      return;
   }

   double prixActuel = g_bougies[g_indexActuel].close;
   bool enProfit = (g_posDirection == "BUY") ? (prixActuel > g_posEntree) : (prixActuel < g_posEntree);
   if(!enProfit)
   {
      g_statutTexte = "⚠️ Le prix doit être en profit pour passer à BE.";
      MettreAJourHUD();
      return;
   }

   g_posSL = g_posEntree;
   TracerOuMajLignesPosition();
   g_statutTexte = "🛡️ Stop Loss déplacé au Break-Even !";
   MettreAJourHUD();
}

void FermerPositionManuellement()
{
   if(!g_positionOuverte)
   {
      g_statutTexte = "ℹ️ Aucune position active à fermer.";
      MettreAJourHUD();
      return;
   }

   double prixSortie = g_bougies[g_indexActuel].close;
   double pnlR = (g_posDirection == "BUY")
                 ? (prixSortie - g_posEntree) / g_posDistSLInit
                 : (g_posEntree - prixSortie) / g_posDistSLInit;

   CloturerPosition("CLOTURE_MANUELLE", prixSortie, pnlR);
}

void AnnulerPosition()
{
   if(!g_positionOuverte)
   {
      g_statutTexte = "ℹ️ Aucune position active à annuler.";
      MettreAJourHUD();
      return;
   }

   g_positionOuverte = false;
   SupprimerLignesPosition();
   g_statutTexte = "↩️ Position simulée annulée (capital inchangé).";
   MettreAJourHUD();
}

/**
 * Met à jour g_posSL ou g_posTP quand l'utilisateur déplace les lignes à la souris.
 */
void GererDeplacementLigneSLTP(string nomObj)
{
   if(!g_positionOuverte || g_majLigneEnCours) return;
   if(nomObj != g_prefixeTrade + "SL" && nomObj != g_prefixeTrade + "TP") return;

   double nouveauPrix = ObjectGetDouble(0, nomObj, OBJPROP_PRICE);
   double pt = SymbolInfoDouble(g_symboleSource, SYMBOL_POINT);
   if(pt <= 0) pt = 0.00001;

   if(nomObj == g_prefixeTrade + "SL")
   {
      bool slValide = (g_posDirection == "BUY") ? (nouveauPrix < g_posTP - pt * 5) : (nouveauPrix > g_posTP + pt * 5);
      if(!slValide)
      {
         g_statutTexte = "⚠️ SL invalide (dépasse le Take Profit).";
         TracerOuMajLignesPosition();
         MettreAJourHUD();
         return;
      }
      g_posSL = nouveauPrix;
      // Tant qu'on est encore sur la bougie d'entrée, ajuster le SL redéfinit aussi le 1R initial
      if(g_indexActuel == g_posIndexEntree)
      {
         double dist = MathAbs(g_posEntree - g_posSL);
         if(dist >= pt * 5) g_posDistSLInit = dist;
      }
   }
   else if(nomObj == g_prefixeTrade + "TP")
   {
      bool tpValide = (g_posDirection == "BUY")
                      ? (nouveauPrix > g_posEntree + pt * 5 && nouveauPrix > g_posSL)
                      : (nouveauPrix < g_posEntree - pt * 5 && nouveauPrix < g_posSL);
      if(!tpValide)
      {
         g_statutTexte = "⚠️ TP invalide par rapport à l'entrée ou au SL.";
         TracerOuMajLignesPosition();
         MettreAJourHUD();
         return;
      }
      g_posTP = nouveauPrix;
   }

   g_posRRPrevu = MathAbs(g_posTP - g_posEntree) / MathMax(g_posDistSLInit, pt * 5);
   TracerOuMajLignesPosition();
   g_statutTexte = StringFormat("✏️ Niveaux ajustés (R:R prévu 1:%.2f)", g_posRRPrevu);
   MettreAJourHUD();
}

//+------------------------------------------------------------------+
//| Moteur Bar-Replay (Avancer / Reculer / Contrôle SL & TP)         |
//+------------------------------------------------------------------+

void AvancerBougies(int nb)
{
   if(!g_modeReplayActif || g_totalBougies == 0) return;

   if(g_indexActuel >= g_totalBougies - 1)
   {
      if(g_enLecture) BasculerLectureAuto();
      g_statutTexte = "🏁 Fin de l'historique disponible atteinte.";
      MettreAJourHUD();
      return;
   }

   int avancees = 0;
   for(int step = 0; step < nb; step++)
   {
      if(g_indexActuel >= g_totalBougies - 1) break;

      g_indexActuel++;
      MqlRates uneBougie[1];
      uneBougie[0] = g_bougies[g_indexActuel];
      CustomRatesUpdate(_Symbol, uneBougie);
      avancees++;

      // Contrôle automatique TP / SL sur la nouvelle bougie révélée
      if(g_positionOuverte)
      {
         bool slTouche = false;
         bool tpTouche = false;

         if(g_posDirection == "BUY")
         {
            slTouche = (uneBougie[0].low  <= g_posSL);
            tpTouche = (uneBougie[0].high >= g_posTP);
         }
         else
         {
            slTouche = (uneBougie[0].high >= g_posSL);
            tpTouche = (uneBougie[0].low  <= g_posTP);
         }

         // Règle conservatrice : si les deux sont touchés dans la même bougie, SL prioritaire
         if(slTouche)
         {
            double pnlR = (g_posDirection == "BUY")
                          ? (g_posSL - g_posEntree) / g_posDistSLInit
                          : (g_posEntree - g_posSL) / g_posDistSLInit;
            if(g_enLecture) BasculerLectureAuto();
            CloturerPosition("SL_TOUCHE", g_posSL, pnlR);
            ChartNavigate(0, CHART_END, 0);
            return;
         }
         if(tpTouche)
         {
            double pnlR = (g_posDirection == "BUY")
                          ? (g_posTP - g_posEntree) / g_posDistSLInit
                          : (g_posEntree - g_posTP) / g_posDistSLInit;
            if(g_enLecture) BasculerLectureAuto();
            CloturerPosition("TP_TOUCHE", g_posTP, pnlR);
            ChartNavigate(0, CHART_END, 0);
            return;
         }
      }
   }

   ChartNavigate(0, CHART_END, 0);
   SauvegarderProgression();

   if(g_indexActuel >= g_totalBougies - 1 && g_enLecture)
   {
      BasculerLectureAuto();
      g_statutTexte = "🏁 Fin de l'historique atteinte.";
   }
   else if(avancees > 0)
   {
      g_statutTexte = StringFormat("▶ +%d bougie(s) affichée(s).", avancees);
   }

   MettreAJourHUD();
}

void ReculerBougie()
{
   if(!g_modeReplayActif) return;

   if(g_positionOuverte && g_indexActuel <= g_posIndexEntree)
   {
      g_statutTexte = "⚠️ Impossible de reculer avant l'entrée du trade actif.";
      MettreAJourHUD();
      return;
   }

   int indexMin = MathMin(InpNbBougiesInitiales, g_totalBougies - 1);
   if(g_indexActuel <= indexMin)
   {
      g_statutTexte = "⛔ Limite de retour atteinte (contexte initial).";
      MettreAJourHUD();
      return;
   }

   datetime tempsASupprimer = g_bougies[g_indexActuel].time;
   CustomRatesDelete(_Symbol, tempsASupprimer, DATE_FIN_MAX);

   g_indexActuel--;
   ChartNavigate(0, CHART_END, 0);
   SauvegarderProgression();

   g_statutTexte = "◀ Retour d'1 bougie.";
   MettreAJourHUD();
}

void BasculerLectureAuto()
{
   g_enLecture = !g_enLecture;
   if(g_enLecture)
   {
      EventSetMillisecondTimer(g_vitesseMs);
      g_statutTexte = "▶ Lecture automatique en cours...";
   }
   else
   {
      EventKillTimer();
      g_statutTexte = "⏸ Replay en pause.";
   }
   MettreAJourHUD();
}

void ChangerVitesse(int deltaMs)
{
   g_vitesseMs = MathMax(150, MathMin(4000, g_vitesseMs + deltaMs));
   if(g_enLecture)
   {
      EventKillTimer();
      EventSetMillisecondTimer(g_vitesseMs);
   }
   g_statutTexte = StringFormat("⏱ Vitesse réglée à %d ms/bougie.", g_vitesseMs);
   MettreAJourHUD();
}

//+------------------------------------------------------------------+
//| Événements Principaux MetaTrader 5                               |
//+------------------------------------------------------------------+

int OnInit()
{
   g_vitesseMs          = MathMax(150, MathMin(4000, InpVitessePlayMs));
   g_capital            = InpCapitalInitial;
   g_modeSimulationSLTP = InpActiverSimulationSLTP;
   g_zoomFige           = InpFigerZoom;

   // 1️⃣ Bascule automatique vers le symbole virtuel REPLAY_<SYMBOLE>
   if(StringFind(_Symbol, "REPLAY_") != 0)
   {
      string nomReplay = "REPLAY_" + _Symbol;
      if(!SymbolInfoInteger(nomReplay, SYMBOL_EXIST))
      {
         if(!CustomSymbolCreate(nomReplay, "TradeLogReplay", _Symbol))
         {
            Alert("❌ Impossible de créer ", nomReplay, " (Erreur ", GetLastError(), ")");
            return INIT_FAILED;
         }
      }
      SymbolSelect(nomReplay, true);
      ChartSetSymbolPeriod(0, nomReplay, _Period);
      return INIT_SUCCEEDED;
   }

   // 2️⃣ Chargement de l'historique réel sur REPLAY_<SYMBOLE>
   g_modeReplayActif = true;
   g_symboleSource = StringSubstr(_Symbol, 7);
   SymbolSelect(g_symboleSource, true);

   datetime debutChargement = InpDateDebut - (datetime)((long)PeriodSeconds(_Period) * (InpNbBougiesInitiales + 50));
   datetime finChargement   = TimeCurrent() + PeriodSeconds(_Period);

   g_totalBougies = 0;
   for(int essai = 0; essai < 25; essai++)
   {
      g_totalBougies = CopyRates(g_symboleSource, _Period, debutChargement, finChargement, g_bougies);
      if(g_totalBougies > InpNbBougiesInitiales) break;
      Sleep(150);
   }

   if(g_totalBougies <= InpNbBougiesInitiales)
   {
      Alert("❌ Historique insuffisant pour ", g_symboleSource, " ", ObtenirNomTF(_Period),
            ". Ouvre un graphique normal et recule jusqu'à ta date de début, ou avance InpDateDebut.");
      return INIT_FAILED;
   }

   ArraySetAsSeries(g_bougies, false);
   for(int i = 0; i < g_totalBougies; i++)
   {
      if(g_bougies[i].tick_volume < 1) g_bougies[i].tick_volume = 1;
   }

   // 3️⃣ Reprise automatique ou date de départ
   g_indexActuel = MathMin(InpNbBougiesInitiales, g_totalBougies - 1);
   datetime dateReprise = 0;
   bool repriseTrouvee = (InpRepriseAuto && ChargerProgression(dateReprise));

   datetime dateCible = InpDateDebut;
   if(repriseTrouvee)
   {
      dateCible = (InpRepriseSurDernierSetup && g_dateDerniereCapture > 0) ? g_dateDerniereCapture : dateReprise;
   }

   for(int i = InpNbBougiesInitiales; i < g_totalBougies; i++)
   {
      if(g_bougies[i].time >= dateCible)
      {
         g_indexActuel = i;
         break;
      }
   }

   MqlRates initRates[];
   int nbInit = g_indexActuel + 1;
   ArrayResize(initRates, nbInit);
   for(int i = 0; i < nbInit; i++) initRates[i] = g_bougies[i];

   if(CustomRatesReplace(_Symbol, 0, DATE_FIN_MAX, initRates) < 0)
   {
      Alert("❌ Erreur CustomRatesReplace (", GetLastError(), ")");
      return INIT_FAILED;
   }

   FolderCreate(InpDossierDataset);
   FolderCreate(InpDossierDataset + "\\buy_setup");
   FolderCreate(InpDossierDataset + "\\sell_setup");
   FolderCreate(InpDossierDataset + "\\no_setup");

   IA_AppliquerStyleConfortTradingView(0);
   if(g_zoomFige)
   {
      ChartSetInteger(0, CHART_SCALE, IA_ZOOM_FIXE);
   }
   ChartNavigate(0, CHART_END, 0);

   if(repriseTrouvee)
   {
      g_statutTexte = (InpRepriseSurDernierSetup && g_dateDerniereCapture > 0)
                      ? "⏮ Repris au dernier setup capturé !"
                      : "🔄 Session et stats reprises automatiquement !";
   }
   ConstruireHUD();

   PrintFormat("✅ [StudioReplay v2.2] Prêt sur %s %s (%d bougies).",
               g_symboleSource, ObtenirNomTF(_Period), g_totalBougies);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   if(g_modeReplayActif)
   {
      SauvegarderProgression();
      ObjectsDeleteAll(0, g_prefixe);
      SupprimerLignesPosition();
   }
}

void OnTimer()
{
   if(g_enLecture) AvancerBougies(1);
}

void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
{
   if(!g_modeReplayActif) return;

   // 1️⃣ Clics sur les boutons du HUD
   if(id == CHARTEVENT_OBJECT_CLICK)
   {
      if(sparam == g_prefixe + "BTN_MODE")               BasculerModeSimulation();
      else if(sparam == g_prefixe + "BTN_ZOOM_RESET")  ReinitialiserVueNormale();
      else if(sparam == g_prefixe + "BTN_ZOOM_LOCK")   BasculerVerrouZoom();
      else if(sparam == g_prefixe + "BTN_DERNIER_SETUP") RevenirAuDernierSetup();
      else if(sparam == g_prefixe + "BTN_AV1")         AvancerBougies(1);
      else if(sparam == g_prefixe + "BTN_AV5")         AvancerBougies(5);
      else if(sparam == g_prefixe + "BTN_RECUL")       ReculerBougie();
      else if(sparam == g_prefixe + "BTN_PLAY")        BasculerLectureAuto();
      else if(sparam == g_prefixe + "BTN_LENT")        ChangerVitesse(200);
      else if(sparam == g_prefixe + "BTN_VITE")        ChangerVitesse(-200);
      else if(sparam == g_prefixe + "BTN_BUY")         OuvrirPositionEtCapturer("BUY");
      else if(sparam == g_prefixe + "BTN_SELL")        OuvrirPositionEtCapturer("SELL");
      else if(sparam == g_prefixe + "BTN_NOSETUP")     CapturerFauxSetup();
      else if(sparam == g_prefixe + "BTN_BE")          MettreBreakEven();
      else if(sparam == g_prefixe + "BTN_FERMER")      FermerPositionManuellement();
      else if(sparam == g_prefixe + "BTN_ANNULER")     AnnulerPosition();

      if(ObjectFind(0, sparam) >= 0)
      {
         ObjectSetInteger(0, sparam, OBJPROP_STATE, false);
         ChartRedraw(0);
      }
   }

   // 2️⃣ Verrouillage du zoom si activé (hors capture en cours)
   if(id == CHARTEVENT_CHART_CHANGE && g_zoomFige && !g_captureEnCours)
   {
      if(ChartGetInteger(0, CHART_SCALE) != IA_ZOOM_FIXE)
      {
         ChartSetInteger(0, CHART_SCALE, IA_ZOOM_FIXE);
         ChartRedraw(0);
      }
   }

   // 3️⃣ Déplacement des lignes SL ou TP à la souris
   if(id == CHARTEVENT_OBJECT_DRAG || id == CHARTEVENT_OBJECT_CHANGE)
   {
      GererDeplacementLigneSLTP(sparam);
   }

   // 4️⃣ Raccourcis Clavier rapides
   if(id == CHARTEVENT_KEYDOWN)
   {
      if(lparam == 39)                    AvancerBougies(1);                  // Flèche Droite
      else if(lparam == 37)               ReculerBougie();                    // Flèche Gauche
      else if(lparam == 32)               BasculerLectureAuto();              // Espace
      else if(lparam == 38 || lparam == 66) OuvrirPositionEtCapturer("BUY");  // Flèche Haut ou B
      else if(lparam == 40 || lparam == 83) OuvrirPositionEtCapturer("SELL"); // Flèche Bas ou S
      else if(lparam == 78)               CapturerFauxSetup();                // N
      else if(lparam == 90)               ReinitialiserVueNormale();          // Z
      else if(lparam == 69)               MettreBreakEven();                  // E
      else if(lparam == 88)               FermerPositionManuellement();       // X
   }
}
//+------------------------------------------------------------------+
