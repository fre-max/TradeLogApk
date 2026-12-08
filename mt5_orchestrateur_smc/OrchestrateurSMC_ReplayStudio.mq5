//+------------------------------------------------------------------+
//|                               OrchestrateurSMC_ReplayStudio.mq5  |
//|     🎼 Studio Bar-Replay Fractal (HTF -> LTF) Orchestrateur SMC  |
//|         Exécution fidèle des 6 Modules SMC bougie par bougie     |
//+------------------------------------------------------------------+
#property copyright   "JournalMobileAPK - Orchestrateur SMC Replay Studio"
#property version     "1.00"
#property strict
#property description "Studio Bar-Replay bougie par bougie pour analyser l'EA Orchestrateur SMC en Mode Fractal (HTF -> LTF)."
#property description "Contrôles: <- (-1), -> (+1), Espace (Play/Pause), S (Prochain Setup HTF), T (Prochain Trade LTF), Z (Zoom)."

// ─── 📦 Inclusion des 7 Modules de l'Orchestrateur SMC ─────────────────────────
#include "Modules/Module00_TypesEtOutils.mqh"
#include "Modules/Module01_DojiEtPlage.mqh"
#include "Modules/Module02_ShvedEtCollines.mqh"
#include "Modules/Module03_ZigZagDynamiqueUOP.mqh"
#include "Modules/Module04_EnergieEtConfirmation.mqh"
#include "Modules/Module05_VisuelsEtAlertes.mqh"
#include "Modules/Module06_MoteurEvaluationRapide.mqh"

// ─── Structures locales ────────────────────────────────────────────────────────
struct OrderBlockClassiqueReplay
{
   int                ordreHierarchie;
   bool               estDernierOB;
   ENUM_DIRECTION_SMC type;
   int                indexBougie;
   datetime           tempsDebut;
   double             prixHaut;
   double             prixBas;
   double             prixMedian;
   bool               aFVG;
   bool               estMitige;
};

struct PositionSimuleeSMC
{
   bool               ouverte;
   int                id;
   ENUM_DIRECTION_SMC direction;
   datetime           tempsEntree;
   int                indexEntreeLTF;
   double             prixEntree;
   double             slInitial;
   double             slActuel;
   double             tpCible;
   double             distSLInit;
   double             risqueMontant;
   double             ratioRR;
   bool               estEnBE;
};

// ==============================================================================
// ⚙️ PARAMÈTRES D'ENTRÉE (STUDIO REPLAY + PARAMÈTRES EXACTS DE L'EA FRACTAL)
// ==============================================================================

input group "=== 🎬 0. CONTRÔLES DU STUDIO BAR-REPLAY ==="
input datetime InpDateDebut            = D'2025.01.01 00:00'; // Date de départ du replay LTF
input int      InpNbBougiesLTFInit     = 120;                 // Contexte LTF visible au démarrage
input int      InpVitessePlayMs        = 600;                 // Vitesse Play auto (ms par bougie)
input bool     InpPauseAutoSurSetupHTF = true;                // Mettre en pause dès qu'un Setup Maître HTF apparaît ?
input bool     InpPauseAutoSurTrade    = true;                // Mettre en pause dès qu'un Trade LTF s'ouvre ou se ferme ?
input double   InpCapitalInitial       = 10000.0;             // Capital de départ simulé ($)

input group "=== 🏛️ 1. ARCHITECTURE FRACTALE HTF ➔ LTF ==="
input ENUM_TIMEFRAMES InpTimeframeMaitreHTF        = PERIOD_H4; // Timeframe Maître HTF (ex: H4)
input bool            InpExigerContactOrderBlock   = false;     // Exiger que le 2ème setup LTF touche un Order Block protégé
input bool            InpUniquementDernierOB       = false;     // Exiger un contact avec le Dernier OB (le plus proche du SL H4)
input int             InpMaxPositionsParSetupHTF   = 2;         // Nombre max de positions LTF autorisées par Setup H4
input bool            InpAutoriserReentreeSiSL     = true;      // Autoriser réentrée LTF si un Petit SL est touché (tant que H4 tient)
input double          InpRatioRRMinimum            = 1.0;       // Ratio R:R minimum requis

input group "=== 💰 2. MONEY MANAGEMENT & BREAK-EVEN ==="
input double InpRisqueParTradePct     = 1.0;   // Risque par trade (% du capital)
input int    InpMargeSecuriteSLPoints = 0;     // Marge ajoutée derrière le Petit SL (points)
input bool   InpActiverBreakEven      = false; // Mettre à Break-Even après X R de gain ?
input double InpDeclenchementBE_RR    = 3.0;   // Gain en R:R déclenchant le Break-Even

input group "=== 🕯️ 3. DÉCLENCHEUR DOJI LIQ/REINT & RANGE 3 BOUGIES (BLOC 1) ==="
input bool   InpActiverAchat              = true;
input bool   InpActiverVente              = true;
input bool   InpActiverFiltreTailleHTF    = true;
input bool   InpActiverFiltreTailleLTF    = false;
input int    InpPeriodeHistorique         = 10;
input double InpMultiplicateurBougie1     = 1.0;
input double InpMultiplicateurCorps2      = 1.2;
input double InpToleranceDeficit          = 0.30;
input double InpToleranceDepassement      = 2.0;
input int    InpMaxReculRecherche         = 100;
input int    InpNbBougiesConfirmation     = 3;

input group "=== 🌊 4. ZIGZAG DYNAMIQUE (1..8) & AUTOROUTE UOP 10 VAGUES ==="
input bool                        InpActiverZigZagDynamique     = true;
input int                         InpZigZagDepthMin             = 1;
input int                         InpZigZagDepthMax             = 8;
input int                         InpZigZagDepthSecours         = 4;
input int                         InpNbVaguesSuperposees        = 10;
input ENUM_TYPE_CHEVAUCHEMENT_UOP InpTypeChevauchementUOP       = UOP_CORPS_ET_MECHES;
input double                      InpPoidsCorpsUOP              = 1.0;
input double                      InpPoidsMecheUOP              = 1.0;
input bool                        InpExigerAutorouteUOP_HTF     = true;
input double                      InpMinTauxAutorouteHTF        = 1.5;
input bool                        InpActiverFiltrePlageTP_HTF   = true;
input int                         InpMaxReculPlageTP            = 100;

input group "=== ⚡ 5. S/R SHVED & MOTEUR D'ÉNERGIE DU GRAND TP HTF ==="
input int                          InpPeriodeATRShved            = 2;
input double                       InpZoneFuzzFactor             = 0.01;
input int                          InpScoreMinimumShved          = 0;
input bool                         InpExigerDebutEtFinDansPlage  = false;
input ENUM_MODE_CALCUL_TP          InpModeCalculTP               = MODE_TP_ENERGIE_FRICTION;
input ENUM_PALIER_TP_VISE          InpPalierTPVise               = PALIER_TP1;
input int                          InpPointsParRetest            = 100;
input int                          InpPlafondCarburantRetests    = 400;
input double                       InpBonusMecheProfonde         = 1.6;
input double                       InpBonusMecheNormale          = 1.3;
input int                          InpPeagePalierUOP             = 100;
input double                       InpCoutParATR                 = 50.0;
input double                       InpCoutFrictionFortOverlap    = 0.5;
input double                       InpCoutFrictionMoyenOverlap   = 1.0;
input double                       InpCoutFrictionFaibleOverlap  = 2.0;
input double                       InpSeuilFortOverlap           = 4.0;
input double                       InpSeuilFaibleOverlap         = 2.0;
input double                       InpMargeSecuriteDevantPalier  = 0.15;
input int                          InpSeuilScoreGrandMouvement   = 70;
input bool                         InpActiverTPCibleLiquiditeSR  = false;
input ENUM_COMPORTEMENT_ABSENCE_SR InpComportementAbsenceSR      = ABSENCE_SR_REPLI_UOP;
input double                       InpTauxMinChevauchementSR     = 1.5;
input double                       InpCouvertureMinTrajetSRPct   = 70.0;

input group "=== 🎨 6. AFFICHAGE GRAPHIQUE TRADINGVIEW ==="
input bool InpDessinerObjetsTradingView = true; // Tracer Plage HTF, Grand TP, OB LTF et Boîtes Position TradingView

// ─── Dimensions & Couleurs du HUD ──────────────────────────────────────────────
#define HUD_X        12
#define HUD_Y        24
#define HUD_LARGEUR  362
#define HUD_HAUTEUR  338
#define DATE_FIN_MAX D'2099.12.31 23:59'

#define TV_FOND      C'19,23,34'
#define TV_TEXTE     C'120,123,134'
#define TV_HAUSSE    C'38,166,154'
#define TV_BAISSE    C'239,83,80'
#define TV_LIGNE     C'42,46,57'

// ─── État Global du Studio ─────────────────────────────────────────────────────
string   g_prefixeHUD        = "SMC_RPL_HUD_";
string   g_prefixeVisuel     = "SMC_RPL_VIS_";
string   g_symboleSource     = "";
double   g_pointSource       = 0.00001;
int      g_digitsSource      = 5;
bool     g_modeReplayActif   = false;

MqlRates g_ratesLTF[];
int      g_totalLTF          = 0;
int      g_indexLTF          = 0;

MqlRates g_ratesHTF[];
int      g_totalHTF          = 0;

bool     g_enLecture         = false;
int      g_vitesseMs         = 600;
bool     g_pauseAutoActive   = true;

// ─── État du Moteur Fractal & Simulation ───────────────────────────────────────
bool                  g_aSetupMaitreHTFActif          = false;
SetupOrchestreSMC_MT5 g_setupMaitreHTFActif;
double                g_bornePlageMaitreHTF           = 0.0;
int                   g_nbTradesPrisSurSetupHTFActuel = 0;
datetime              g_derniereBarreHTFEvaluee       = 0;
datetime              g_dernierDojiLTFTradeTemps      = 0;
int                   g_dernierNbOBDetectes           = 0;

PositionSimuleeSMC    g_pos;
double                g_capital                       = 10000.0;
int                   g_nbSetupsHTF                   = 0;
int                   g_nbTradesOuverts               = 0;
int                   g_nbWins                        = 0;
int                   g_nbLosses                      = 0;
int                   g_nbBE                          = 0;
double                g_totalR                        = 0.0;
string                g_statutTexte                   = "Prêt : [->] avancer ou [S] chercher un Setup HTF.";

//+------------------------------------------------------------------+
//| Utilitaires Généraux                                             |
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

void AppliquerStyleTradingViewConfort()
{
   ChartSetInteger(0, CHART_SHOW_GRID, false);
   ChartSetInteger(0, CHART_SHOW_VOLUMES, CHART_VOLUME_HIDE);
   ChartSetInteger(0, CHART_SHOW_PERIOD_SEP, false);
   ChartSetInteger(0, CHART_SHOW_OHLC, false);
   ChartSetInteger(0, CHART_SHOW_ONE_CLICK, false);
   ChartSetInteger(0, CHART_SHOW_ASK_LINE, false);
   ChartSetInteger(0, CHART_SHOW_BID_LINE, false);
   ChartSetInteger(0, CHART_SHOW_TRADE_LEVELS, false);
   ChartSetInteger(0, CHART_SHOW_OBJECT_DESCR, false);

   ChartSetInteger(0, CHART_MODE, CHART_CANDLES);
   ChartSetInteger(0, CHART_SCALE, 3);
   ChartSetInteger(0, CHART_SCALEFIX, false);

   ChartSetInteger(0, CHART_COLOR_BACKGROUND, TV_FOND);
   ChartSetInteger(0, CHART_COLOR_FOREGROUND, TV_TEXTE);
   ChartSetInteger(0, CHART_COLOR_GRID, TV_LIGNE);
   ChartSetInteger(0, CHART_COLOR_CHART_UP, TV_HAUSSE);
   ChartSetInteger(0, CHART_COLOR_CHART_DOWN, TV_BAISSE);
   ChartSetInteger(0, CHART_COLOR_CANDLE_BULL, TV_HAUSSE);
   ChartSetInteger(0, CHART_COLOR_CANDLE_BEAR, TV_BAISSE);
   ChartSetInteger(0, CHART_COLOR_CHART_LINE, TV_LIGNE);

   ChartSetInteger(0, CHART_SHOW_PRICE_SCALE, true);
   ChartSetInteger(0, CHART_SHOW_DATE_SCALE, true);
   ChartSetInteger(0, CHART_SHIFT, true);
   ChartSetDouble(0, CHART_SHIFT_SIZE, 10.0);
   ChartSetInteger(0, CHART_AUTOSCROLL, true);
   ChartRedraw(0);
}

void EnregistrerTradeJournalCSV(string motif, datetime tSortie, double prixSortie, double pnlR, double pnlDollar)
{
   string dossier = "replay_orchestrateur_smc";
   FolderCreate(dossier);
   string chemin = dossier + "\\journal_fractal_" + g_symboleSource + "_" + ObtenirNomTF(_Period) + ".csv";
   bool existe = FileIsExist(chemin);

   int h = FileOpen(chemin, FILE_READ | FILE_WRITE | FILE_TXT | FILE_ANSI);
   if(h == INVALID_HANDLE) return;

   if(!existe || FileSize(h) == 0)
   {
      FileWriteString(h, "id;symbole;ltf;htf;direction;date_entree;date_sortie;entree;sl_init;tp;sortie;motif;pnl_r;pnl_dollar;capital_apres\n");
   }
   FileSeek(h, 0, SEEK_END);

   string ligne = StringFormat(
      "%d;%s;%s;%s;%s;%s;%s;%s;%s;%s;%s;%s;%.2f;%.2f;%.2f\n",
      g_pos.id,
      g_symboleSource,
      ObtenirNomTF(_Period),
      ObtenirNomTF(InpTimeframeMaitreHTF),
      (g_pos.direction == DIRECTION_ACHAT) ? "BUY" : "SELL",
      TimeToString(g_pos.tempsEntree, TIME_DATE | TIME_MINUTES),
      TimeToString(tSortie, TIME_DATE | TIME_MINUTES),
      DoubleToString(g_pos.prixEntree, g_digitsSource),
      DoubleToString(g_pos.slInitial, g_digitsSource),
      DoubleToString(g_pos.tpCible, g_digitsSource),
      DoubleToString(prixSortie, g_digitsSource),
      motif,
      pnlR,
      pnlDollar,
      g_capital
   );
   FileWriteString(h, ligne);
   FileClose(h);
}

//+------------------------------------------------------------------+
//| Construction 100% Sans Fuite du Futur des Bougies HTF            |
//+------------------------------------------------------------------+

/**
 * Construit un tableau de bougies HTF STRICTEMENT jusqu'à l'instant courant du Replay LTF :
 * - Les bougies HTF intégralement terminées viennent de g_ratesHTF[].
 * - La bougie HTF en cours (dernière case) est synthétisée uniquement depuis g_ratesLTF[..g_indexLTF].
 * Ainsi, l'EA ne voit JAMAIS la moindre mèche future !
 */
int ConstruireFenetreHTFSansFutur(BougieSMC &bougiesHTF[])
{
   ArrayResize(bougiesHTF, 0);
   if(g_totalHTF == 0 || g_totalLTF == 0) return 0;

   long secLTF = (long)PeriodSeconds(_Period);
   long secHTF = (long)PeriodSeconds(InpTimeframeMaitreHTF);
   if(secHTF <= 0) secHTF = 14400;

   datetime tempsLTFActuel = g_ratesLTF[g_indexLTF].time;
   datetime finLTFActuel   = (datetime)((long)tempsLTFActuel + secLTF);

   // 1️⃣ Trouver la dernière bougie HTF intégralement clôturée à l'instant finLTFActuel
   int dernierIdxHTFCloture = -1;
   for(int i = 0; i < g_totalHTF; i++)
   {
      if((long)g_ratesHTF[i].time + secHTF <= (long)finLTFActuel)
      {
         dernierIdxHTFCloture = i;
      }
      else
      {
         break;
      }
   }

   if(dernierIdxHTFCloture < 20) return 0;

   int debutHTF = MathMax(0, dernierIdxHTFCloture - 248);
   int nbCloturees = (dernierIdxHTFCloture - debutHTF) + 1;

   // 2️⃣ Déterminer le début de la bougie HTF en cours (après la dernière HTF clôturée)
   datetime finDerniereCloturee = (datetime)((long)g_ratesHTF[dernierIdxHTFCloture].time + secHTF);
   datetime debutHTFCourant = finDerniereCloturee;
   for(int i = dernierIdxHTFCloture + 1; i < g_totalHTF; i++)
   {
      if(g_ratesHTF[i].time <= tempsLTFActuel)
      {
         debutHTFCourant = g_ratesHTF[i].time;
      }
      else
      {
         break;
      }
   }

   // Synthèse de la bougie HTF en cours uniquement avec les bougies LTF <= g_indexLTF
   bool aBougieCourante = false;
   MqlRates htfEnCours;
   ZeroMemory(htfEnCours);

   for(int i = g_indexLTF; i >= 0; i--)
   {
      if(g_ratesLTF[i].time < debutHTFCourant) break;
      if(!aBougieCourante)
      {
         htfEnCours.time        = debutHTFCourant;
         htfEnCours.open        = g_ratesLTF[i].open;
         htfEnCours.high        = g_ratesLTF[i].high;
         htfEnCours.low         = g_ratesLTF[i].low;
         htfEnCours.close       = g_ratesLTF[i].close;
         htfEnCours.tick_volume = g_ratesLTF[i].tick_volume;
         aBougieCourante = true;
      }
      else
      {
         htfEnCours.open         = g_ratesLTF[i].open; // Le plus ancien LTF donne l'open réel
         htfEnCours.high         = MathMax(htfEnCours.high, g_ratesLTF[i].high);
         htfEnCours.low          = MathMin(htfEnCours.low, g_ratesLTF[i].low);
         htfEnCours.tick_volume += g_ratesLTF[i].tick_volume;
      }
   }

   // Si finLTFActuel tombe pile sur une clôture HTF, on duplique proprement le close comme bougie naissante 0
   // afin que bougiesHTF[copied - 2] soit toujours la dernière HTF clôturée !
   if(!aBougieCourante)
   {
      htfEnCours.time        = finDerniereCloturee;
      double dernierClose    = g_ratesLTF[g_indexLTF].close;
      htfEnCours.open        = dernierClose;
      htfEnCours.high        = dernierClose;
      htfEnCours.low         = dernierClose;
      htfEnCours.close       = dernierClose;
      htfEnCours.tick_volume = 1;
   }

   ArrayResize(bougiesHTF, nbCloturees + 1);
   for(int i = 0; i < nbCloturees; i++)
   {
      MqlRates r = g_ratesHTF[debutHTF + i];
      bougiesHTF[i].temps  = r.time;
      bougiesHTF[i].open   = r.open;
      bougiesHTF[i].high   = r.high;
      bougiesHTF[i].low    = r.low;
      bougiesHTF[i].close  = r.close;
      bougiesHTF[i].volume = r.tick_volume;
   }

   bougiesHTF[nbCloturees].temps  = htfEnCours.time;
   bougiesHTF[nbCloturees].open   = htfEnCours.open;
   bougiesHTF[nbCloturees].high   = htfEnCours.high;
   bougiesHTF[nbCloturees].low    = htfEnCours.low;
   bougiesHTF[nbCloturees].close  = htfEnCours.close;
   bougiesHTF[nbCloturees].volume = htfEnCours.tick_volume;

   return nbCloturees + 1;
}

//+------------------------------------------------------------------+
//| Détection des Order Blocks & Dessins TradingView (Fidèle à l'EA) |
//+------------------------------------------------------------------+

int DetecterOrderBlocksDansPlageReplay(
   const BougieSMC &bougiesLTF[],
   int indexDebutScan,
   int indexFinScan,
   ENUM_DIRECTION_SMC directionSetupHTF,
   double prixSL_HTF,
   double borneRange_HTF,
   OrderBlockClassiqueReplay &obsSortie[]
)
{
   ArrayResize(obsSortie, 0);
   if(indexFinScan - indexDebutScan < 3) return 0;

   bool   estAchat = (directionSetupHTF == DIRECTION_ACHAT);
   double minPlage = MathMin(prixSL_HTF, borneRange_HTF);
   double maxPlage = MathMax(prixSL_HTF, borneRange_HTF);

   int debut = MathMax(1, indexDebutScan);
   int fin   = MathMin(ArraySize(bougiesLTF) - 3, indexFinScan);

   for(int i = debut; i <= fin; i++)
   {
      BougieSMC b0 = bougiesLTF[i];
      BougieSMC b1 = bougiesLTF[i + 1];
      BougieSMC b2 = bougiesLTF[i + 2];

      double amp0   = MathMax(g_pointSource, b0.high - b0.low);
      double corps1 = MathAbs(b1.close - b1.open);
      double corps2 = MathAbs(b2.close - b2.open);

      if(estAchat)
      {
         bool estBougieBaissiere = (b0.close < b0.open);
         bool impulsionHaussiere = (b1.close > b0.high) || (b1.close > b1.open && b2.close > b0.high && (corps1 + corps2) >= amp0 * 1.1);
         if(!estBougieBaissiere || !impulsionHaussiere) continue;

         double prixBas  = b0.low;
         double prixHaut = MathMax(b0.open, b0.high);
         double median   = (prixHaut + prixBas) * 0.5;
         if(prixBas < minPlage || median > maxPlage) continue;

         bool estCasse = false;
         for(int k = i + 3; k <= indexFinScan && k < ArraySize(bougiesLTF); k++)
         {
            if(bougiesLTF[k].low < prixBas) { estCasse = true; break; }
         }
         if(estCasse) continue;

         int n = ArraySize(obsSortie);
         ArrayResize(obsSortie, n + 1);
         obsSortie[n].ordreHierarchie = n + 1;
         obsSortie[n].estDernierOB    = false;
         obsSortie[n].type            = DIRECTION_ACHAT;
         obsSortie[n].indexBougie     = i;
         obsSortie[n].tempsDebut      = b0.temps;
         obsSortie[n].prixHaut        = prixHaut;
         obsSortie[n].prixBas         = prixBas;
         obsSortie[n].prixMedian      = median;
         obsSortie[n].aFVG            = (b2.low > b0.high);
         obsSortie[n].estMitige       = false;
      }
      else
      {
         bool estBougieHaussiere = (b0.close > b0.open);
         bool impulsionBaissiere = (b1.close < b0.low) || (b1.close < b1.open && b2.close < b0.low && (corps1 + corps2) >= amp0 * 1.1);
         if(!estBougieHaussiere || !impulsionBaissiere) continue;

         double prixHaut = b0.high;
         double prixBas  = MathMin(b0.open, b0.low);
         double median   = (prixHaut + prixBas) * 0.5;
         if(prixHaut > maxPlage || median < minPlage) continue;

         bool estCasse = false;
         for(int k = i + 3; k <= indexFinScan && k < ArraySize(bougiesLTF); k++)
         {
            if(bougiesLTF[k].high > prixHaut) { estCasse = true; break; }
         }
         if(estCasse) continue;

         int n = ArraySize(obsSortie);
         ArrayResize(obsSortie, n + 1);
         obsSortie[n].ordreHierarchie = n + 1;
         obsSortie[n].estDernierOB    = false;
         obsSortie[n].type            = DIRECTION_VENTE;
         obsSortie[n].indexBougie     = i;
         obsSortie[n].tempsDebut      = b0.temps;
         obsSortie[n].prixHaut        = prixHaut;
         obsSortie[n].prixBas         = prixBas;
         obsSortie[n].prixMedian      = median;
         obsSortie[n].aFVG            = (b2.high < b0.low);
         obsSortie[n].estMitige       = false;
      }
   }

   int totalOB = ArraySize(obsSortie);
   if(totalOB > 0)
   {
      int idxDernier = 0;
      double distMinSL = DBL_MAX;
      for(int j = 0; j < totalOB; j++)
      {
         double dist = estAchat
            ? MathAbs(obsSortie[j].prixBas - prixSL_HTF)
            : MathAbs(prixSL_HTF - obsSortie[j].prixHaut);
         if(dist < distMinSL)
         {
            distMinSL  = dist;
            idxDernier = j;
         }
      }
      obsSortie[idxDernier].estDernierOB = true;
   }
   return totalOB;
}

void DessinerCalqueMaitreHTF_Replay(
   const SetupOrchestreSMC_MT5 &setupHTF,
   double borneRangeHTF,
   datetime tempsFinLTF,
   const OrderBlockClassiqueReplay &obsLTF[],
   int totalOB
)
{
   if(!InpDessinerObjetsTradingView) return;

   bool     estAchat = (setupHTF.type == DIRECTION_ACHAT);
   string   baseHTF  = g_prefixeVisuel + "HTF_" + IntegerToString(setupHTF.idSetup) + "_";
   datetime tFin     = tempsFinLTF + PeriodSeconds(_Period) * 20;

   // 1️⃣ Grande Boîte de la Plage Protégée HTF
   string nomPlage = baseHTF + "PLAGE_BOX";
   ObjectDelete(0, nomPlage);
   if(ObjectCreate(0, nomPlage, OBJ_RECTANGLE, 0, setupHTF.tempsDoji, setupHTF.prixSL, tFin, borneRangeHTF))
   {
      ObjectSetInteger(0, nomPlage, OBJPROP_COLOR, estAchat ? C'126,34,206' : C'190,18,60');
      ObjectSetInteger(0, nomPlage, OBJPROP_FILL, false);
      ObjectSetInteger(0, nomPlage, OBJPROP_WIDTH, 2);
      ObjectSetInteger(0, nomPlage, OBJPROP_STYLE, STYLE_DASH);
      ObjectSetInteger(0, nomPlage, OBJPROP_BACK, true);
      ObjectSetInteger(0, nomPlage, OBJPROP_SELECTABLE, false);
   }

   // 2️⃣ Ligne Grand TP HTF
   string nomLigneTP = baseHTF + "GRAND_TP";
   ObjectDelete(0, nomLigneTP);
   if(ObjectCreate(0, nomLigneTP, OBJ_TREND, 0, setupHTF.tempsDoji, setupHTF.prixTP, tFin, setupHTF.prixTP))
   {
      ObjectSetInteger(0, nomLigneTP, OBJPROP_COLOR, clrSpringGreen);
      ObjectSetInteger(0, nomLigneTP, OBJPROP_WIDTH, 2);
      ObjectSetInteger(0, nomLigneTP, OBJPROP_RAY_RIGHT, false);
      ObjectSetInteger(0, nomLigneTP, OBJPROP_SELECTABLE, false);
   }

   string nomTxtTP = baseHTF + "GRAND_TP_TXT";
   ObjectDelete(0, nomTxtTP);
   if(ObjectCreate(0, nomTxtTP, OBJ_TEXT, 0, setupHTF.tempsDoji, setupHTF.prixTP))
   {
      ObjectSetString(0, nomTxtTP, OBJPROP_TEXT,
                      StringFormat("  🎯 GRAND TP %s : %s (Prof.ZigZag: %d)",
                                   ObtenirNomTF(InpTimeframeMaitreHTF),
                                   DoubleToString(setupHTF.prixTP, g_digitsSource),
                                   setupHTF.scoreZigZag.zigzagDepthRetenu));
      ObjectSetString(0, nomTxtTP, OBJPROP_FONT, "Arial Bold");
      ObjectSetInteger(0, nomTxtTP, OBJPROP_FONTSIZE, 8);
      ObjectSetInteger(0, nomTxtTP, OBJPROP_COLOR, clrSpringGreen);
      ObjectSetInteger(0, nomTxtTP, OBJPROP_SELECTABLE, false);
   }

   // 3️⃣ Ligne SL Maître HTF
   string nomLigneSL = baseHTF + "SL_MAITRE";
   ObjectDelete(0, nomLigneSL);
   if(ObjectCreate(0, nomLigneSL, OBJ_TREND, 0, setupHTF.tempsDoji, setupHTF.prixSL, tFin, setupHTF.prixSL))
   {
      ObjectSetInteger(0, nomLigneSL, OBJPROP_COLOR, clrCrimson);
      ObjectSetInteger(0, nomLigneSL, OBJPROP_WIDTH, 2);
      ObjectSetInteger(0, nomLigneSL, OBJPROP_STYLE, STYLE_DASH);
      ObjectSetInteger(0, nomLigneSL, OBJPROP_RAY_RIGHT, false);
      ObjectSetInteger(0, nomLigneSL, OBJPROP_SELECTABLE, false);
   }

   // 4️⃣ Order Blocks Protégés LTF
   for(int i = 0; i < totalOB && i < 8; i++)
   {
      string nomOB = baseHTF + "OB_" + IntegerToString(i + 1);
      ObjectDelete(0, nomOB);
      if(ObjectCreate(0, nomOB, OBJ_RECTANGLE, 0, obsLTF[i].tempsDebut, obsLTF[i].prixHaut, tFin, obsLTF[i].prixBas))
      {
         color cOB = obsLTF[i].estDernierOB
            ? (estAchat ? C'0,200,83' : C'213,0,0')
            : C'2,132,199';
         ObjectSetInteger(0, nomOB, OBJPROP_COLOR, cOB);
         ObjectSetInteger(0, nomOB, OBJPROP_FILL, true);
         ObjectSetInteger(0, nomOB, OBJPROP_BACK, true);
         ObjectSetInteger(0, nomOB, OBJPROP_WIDTH, obsLTF[i].estDernierOB ? 2 : 1);
         ObjectSetInteger(0, nomOB, OBJPROP_SELECTABLE, false);
      }
   }
}

void DessinerObjetPositionTradingView_Replay(
   int idPosition,
   ENUM_DIRECTION_SMC direction,
   datetime tempsEntree,
   datetime tempsFinProjection,
   double prixEntree,
   double prixSL,
   double prixTP,
   double ratioRR
)
{
   if(!InpDessinerObjetsTradingView) return;

   bool   estAchat = (direction == DIRECTION_ACHAT);
   string baseId   = g_prefixeVisuel + "TV_POS_" + IntegerToString(idPosition) + "_";

   string nomBoiteTP = baseId + "TP_BOX";
   ObjectDelete(0, nomBoiteTP);
   if(ObjectCreate(0, nomBoiteTP, OBJ_RECTANGLE, 0, tempsEntree, prixEntree, tempsFinProjection, prixTP))
   {
      ObjectSetInteger(0, nomBoiteTP, OBJPROP_COLOR, C'8,153,129');
      ObjectSetInteger(0, nomBoiteTP, OBJPROP_FILL, true);
      ObjectSetInteger(0, nomBoiteTP, OBJPROP_BACK, true);
      ObjectSetInteger(0, nomBoiteTP, OBJPROP_SELECTABLE, false);
   }

   string nomBoiteSL = baseId + "SL_BOX";
   ObjectDelete(0, nomBoiteSL);
   if(ObjectCreate(0, nomBoiteSL, OBJ_RECTANGLE, 0, tempsEntree, prixEntree, tempsFinProjection, prixSL))
   {
      ObjectSetInteger(0, nomBoiteSL, OBJPROP_COLOR, C'242,54,69');
      ObjectSetInteger(0, nomBoiteSL, OBJPROP_FILL, true);
      ObjectSetInteger(0, nomBoiteSL, OBJPROP_BACK, true);
      ObjectSetInteger(0, nomBoiteSL, OBJPROP_SELECTABLE, false);
   }

   string nomLigneEntree = baseId + "ENTRY_LINE";
   ObjectDelete(0, nomLigneEntree);
   if(ObjectCreate(0, nomLigneEntree, OBJ_TREND, 0, tempsEntree, prixEntree, tempsFinProjection, prixEntree))
   {
      ObjectSetInteger(0, nomLigneEntree, OBJPROP_COLOR, clrWhiteSmoke);
      ObjectSetInteger(0, nomLigneEntree, OBJPROP_WIDTH, 2);
      ObjectSetInteger(0, nomLigneEntree, OBJPROP_RAY_RIGHT, false);
      ObjectSetInteger(0, nomLigneEntree, OBJPROP_SELECTABLE, false);
   }

   string nomDiagonale = baseId + "DIAG_LINE";
   ObjectDelete(0, nomDiagonale);
   if(ObjectCreate(0, nomDiagonale, OBJ_TREND, 0, tempsEntree, prixEntree, tempsFinProjection, prixTP))
   {
      ObjectSetInteger(0, nomDiagonale, OBJPROP_COLOR, C'16,185,129');
      ObjectSetInteger(0, nomDiagonale, OBJPROP_STYLE, STYLE_DOT);
      ObjectSetInteger(0, nomDiagonale, OBJPROP_WIDTH, 1);
      ObjectSetInteger(0, nomDiagonale, OBJPROP_RAY_RIGHT, false);
      ObjectSetInteger(0, nomDiagonale, OBJPROP_SELECTABLE, false);
   }

   string nomLabel = baseId + "LABEL";
   ObjectDelete(0, nomLabel);
   if(ObjectCreate(0, nomLabel, OBJ_TEXT, 0, tempsEntree, prixEntree))
   {
      string txt = StringFormat("  %s LTF | R/R: %.2fR | TP %s: %s",
                                estAchat ? "▲ LONG" : "▼ SHORT",
                                ratioRR,
                                ObtenirNomTF(InpTimeframeMaitreHTF),
                                DoubleToString(prixTP, g_digitsSource));
      ObjectSetString(0, nomLabel, OBJPROP_TEXT, txt);
      ObjectSetString(0, nomLabel, OBJPROP_FONT, "Arial Bold");
      ObjectSetInteger(0, nomLabel, OBJPROP_FONTSIZE, 8);
      ObjectSetInteger(0, nomLabel, OBJPROP_COLOR, clrGold);
      ObjectSetInteger(0, nomLabel, OBJPROP_ANCHOR, ANCHOR_LEFT_LOWER);
      ObjectSetInteger(0, nomLabel, OBJPROP_SELECTABLE, false);
   }
}

//+------------------------------------------------------------------+
//| Moteur Fractal & Simulation de Positions (Replay Sans Futur)     |
//+------------------------------------------------------------------+

/**
 * Gère le Break-Even et les sorties SL / TP sur la nouvelle bougie LTF révélée.
 * Retourne true si une position vient d'être clôturée.
 */
bool GererPositionSimuleeSurBougie(const MqlRates &b)
{
   if(!g_pos.ouverte) return false;

   bool estAchat = (g_pos.direction == DIRECTION_ACHAT);

   // 1️⃣ Vérification SL / TP sur la bougie (SL prioritaire en cas de double touche conservatrice)
   bool slTouche = estAchat ? (b.low <= g_pos.slActuel) : (b.high >= g_pos.slActuel);
   bool tpTouche = estAchat ? (b.high >= g_pos.tpCible) : (b.low <= g_pos.tpCible);

   if(slTouche || tpTouche)
   {
      double prixSortie = slTouche ? g_pos.slActuel : g_pos.tpCible;
      string motif      = slTouche ? (g_pos.estEnBE ? "BE_TOUCHE" : "SL_TOUCHE") : "TP_TOUCHE";
      double pnlR = estAchat
         ? (prixSortie - g_pos.prixEntree) / g_pos.distSLInit
         : (g_pos.prixEntree - prixSortie) / g_pos.distSLInit;

      double pnlDollar = g_pos.risqueMontant * pnlR;
      g_capital += pnlDollar;
      g_totalR  += pnlR;

      if(pnlR > 0.05)       g_nbWins++;
      else if(pnlR < -0.05) g_nbLosses++;
      else                  g_nbBE++;

      EnregistrerTradeJournalCSV(motif, b.time, prixSortie, pnlR, pnlDollar);
      g_pos.ouverte = false;

      string icone = (pnlR > 0.05) ? "🏆 WIN" : ((pnlR < -0.05) ? "🛑 LOSS" : "⚖️ BE");
      g_statutTexte = StringFormat("%s (%s) : %+.2f R (%+.2f $)", icone, motif, pnlR, pnlDollar);
      return true;
   }

   // 2️⃣ Passage automatique à Break-Even si activé
   if(InpActiverBreakEven && InpDeclenchementBE_RR > 0.0 && !g_pos.estEnBE)
   {
      double gainMax = estAchat ? (b.high - g_pos.prixEntree) : (g_pos.prixEntree - b.low);
      if(gainMax >= g_pos.distSLInit * InpDeclenchementBE_RR)
      {
         g_pos.slActuel = NormalizeDouble(estAchat ? (g_pos.prixEntree + g_pointSource * 2.0)
                                                   : (g_pos.prixEntree - g_pointSource * 2.0), g_digitsSource);
         g_pos.estEnBE = true;
         g_statutTexte = "🛡️ Trade LTF passé à Break-Even !";
      }
   }

   return false;
}

/**
 * Évalue le Timeframe Maître HTF uniquement sur les bougies déjà révélées.
 * Retourne true si un NOUVEAU Setup Maître HTF vient d'être confirmé.
 */
bool EvaluerSetupMaitreHTF_Replay()
{
   BougieSMC bougiesHTF[];
   int copied = ConstruireFenetreHTFSansFutur(bougiesHTF);
   if(copied < 30) return false;

   // 1️⃣ Invalidation / Grand TP du Setup HTF actif
   if(g_aSetupMaitreHTFActif)
   {
      BougieSMC bCloturee = bougiesHTF[copied - 2];
      BougieSMC bCourante = bougiesHTF[copied - 1];
      bool estAchatHTF    = (g_setupMaitreHTFActif.type == DIRECTION_ACHAT);

      bool tpTouche = estAchatHTF
         ? (bCloturee.high >= g_setupMaitreHTFActif.prixTP || bCourante.high >= g_setupMaitreHTFActif.prixTP)
         : (bCloturee.low <= g_setupMaitreHTFActif.prixTP || bCourante.low <= g_setupMaitreHTFActif.prixTP);

      bool slCasse = estAchatHTF
         ? (bCloturee.low <= g_setupMaitreHTFActif.prixSL || bCourante.low <= g_setupMaitreHTFActif.prixSL)
         : (bCloturee.high >= g_setupMaitreHTFActif.prixSL || bCourante.high >= g_setupMaitreHTFActif.prixSL);

      if(tpTouche || slCasse)
      {
         g_aSetupMaitreHTFActif = false;
      }
   }

   // 2️⃣ Recherche d'un nouveau Setup Maître HTF sur la dernière HTF clôturée (copied - 2)
   datetime tempsBarreHTFCourante = bougiesHTF[copied - 1].temps;
   if(tempsBarreHTFCourante == g_derniereBarreHTFEvaluee && g_aSetupMaitreHTFActif)
   {
      return false;
   }
   g_derniereBarreHTFEvaluee = tempsBarreHTFCourante;

   int nbConf                 = MathMax(1, InpNbBougiesConfirmation);
   int idxDerniereHTFCloturee = copied - 2;
   int idxDebutScanDojiHTF    = MathMax(15, idxDerniereHTFCloturee - nbConf - 8);

   for(int idxCandidat = idxDerniereHTFCloturee - nbConf; idxCandidat >= idxDebutScanDojiHTF; idxCandidat--)
   {
      SignalDojiPlageSMC dojiHTF;
      if(!ExtraireDojiSurIndexPrecisSMC(
         bougiesHTF, copied, idxCandidat,
         InpActiverAchat, InpActiverVente, InpActiverFiltreTailleHTF,
         InpPeriodeHistorique, InpMultiplicateurBougie1, InpMultiplicateurCorps2,
         InpToleranceDeficit, InpToleranceDepassement, InpMaxReculRecherche,
         dojiHTF
      ))
         continue;

      SetupOrchestreSMC_MT5 setupCandidat;
      if(!EvaluerDojiCompletUniqueSMC(
         dojiHTF, bougiesHTF, copied,
         InpPeriodeATRShved, InpZoneFuzzFactor, InpScoreMinimumShved, InpExigerDebutEtFinDansPlage,
         InpActiverZigZagDynamique, InpZigZagDepthMin, InpZigZagDepthMax, InpZigZagDepthSecours,
         InpNbVaguesSuperposees, InpTypeChevauchementUOP, InpPoidsCorpsUOP, InpPoidsMecheUOP,
         InpExigerAutorouteUOP_HTF, InpMinTauxAutorouteHTF, InpActiverFiltrePlageTP_HTF, InpMaxReculPlageTP,
         nbConf, InpModeCalculTP, InpPalierTPVise,
         InpPointsParRetest, InpPlafondCarburantRetests, InpBonusMecheProfonde, InpBonusMecheNormale,
         InpPeagePalierUOP, InpCoutParATR,
         InpCoutFrictionFortOverlap, InpCoutFrictionMoyenOverlap, InpCoutFrictionFaibleOverlap,
         InpSeuilFortOverlap, InpSeuilFaibleOverlap, InpMargeSecuriteDevantPalier,
         InpSeuilScoreGrandMouvement, g_pointSource, g_digitsSource, setupCandidat,
         InpActiverTPCibleLiquiditeSR, InpComportementAbsenceSR, InpTauxMinChevauchementSR, InpCouvertureMinTrajetSRPct
      ))
         continue;

      if(setupCandidat.statut == SETUP_CONFIRME && !setupCandidat.estTermine && setupCandidat.prixTP > 0.0)
      {
         if(!g_aSetupMaitreHTFActif || g_setupMaitreHTFActif.tempsDoji != setupCandidat.tempsDoji)
         {
            int idxB1 = MathMax(0, idxCandidat - 1);
            double ampDojiHTF = MathMax(
               bougiesHTF[idxCandidat].high - bougiesHTF[idxCandidat].low,
               bougiesHTF[idxB1].high - bougiesHTF[idxB1].low
            );
            bool estAchat = (setupCandidat.type == DIRECTION_ACHAT);
            g_bornePlageMaitreHTF = estAchat
               ? (setupCandidat.prixEntree + ampDojiHTF)
               : (setupCandidat.prixEntree - ampDojiHTF);

            g_nbSetupsHTF++;
            setupCandidat.idSetup           = g_nbSetupsHTF;
            g_setupMaitreHTFActif           = setupCandidat;
            g_aSetupMaitreHTFActif          = true;
            g_nbTradesPrisSurSetupHTFActuel = 0;

            g_statutTexte = StringFormat("🏛️ Nouveau Setup %s %s ! (Prof ZigZag: %d)",
                                         ObtenirNomTF(InpTimeframeMaitreHTF),
                                         estAchat ? "ACHAT" : "VENTE",
                                         setupCandidat.scoreZigZag.zigzagDepthRetenu);
            return true;
         }
         break;
      }
   }
   return false;
}

/**
 * Scanne le LTF dans la Plage Protégée HTF et ouvre un trade simulé si le 2ème setup est validé.
 * Retourne true si une NOUVELLE position LTF vient d'être ouverte.
 */
bool ScannerEtSimulerSecondSetupLTF_Replay(bool autoriserDessin)
{
   g_dernierNbOBDetectes = 0;
   if(!g_aSetupMaitreHTFActif) return false;

   int nbMax = MathMin(300, g_indexLTF + 1);
   if(nbMax < 25) return false;

   int debut = g_indexLTF - nbMax + 1;
   BougieSMC bougiesLTF[];
   ArrayResize(bougiesLTF, nbMax);
   int idxDebutHTFDansLTF = 0;

   for(int i = 0; i < nbMax; i++)
   {
      MqlRates r = g_ratesLTF[debut + i];
      bougiesLTF[i].temps  = r.time;
      bougiesLTF[i].open   = r.open;
      bougiesLTF[i].high   = r.high;
      bougiesLTF[i].low    = r.low;
      bougiesLTF[i].close  = r.close;
      bougiesLTF[i].volume = r.tick_volume;

      if(r.time < g_setupMaitreHTFActif.tempsDoji) idxDebutHTFDansLTF = i;
   }

   bool   estAchatHTF = (g_setupMaitreHTFActif.type == DIRECTION_ACHAT);
   double prixSL_HTF  = g_setupMaitreHTFActif.prixSL;
   double prixTP_HTF  = g_setupMaitreHTFActif.prixTP;
   double minPlageHTF = MathMin(prixSL_HTF, g_bornePlageMaitreHTF);
   double maxPlageHTF = MathMax(prixSL_HTF, g_bornePlageMaitreHTF);

   BougieSMC bCourante = bougiesLTF[nbMax - 1];
   if((estAchatHTF && (bCourante.low <= prixSL_HTF || bCourante.high >= prixTP_HTF)) ||
      (!estAchatHTF && (bCourante.high >= prixSL_HTF || bCourante.low <= prixTP_HTF)))
   {
      g_aSetupMaitreHTFActif = false;
      return false;
   }

   OrderBlockClassiqueReplay obsProt[];
   int totalOB = DetecterOrderBlocksDansPlageReplay(
      bougiesLTF, idxDebutHTFDansLTF, nbMax - 1,
      g_setupMaitreHTFActif.type, prixSL_HTF, g_bornePlageMaitreHTF, obsProt
   );
   g_dernierNbOBDetectes = totalOB;

   if(autoriserDessin)
   {
      DessinerCalqueMaitreHTF_Replay(g_setupMaitreHTFActif, g_bornePlageMaitreHTF, bCourante.temps, obsProt, totalOB);
   }

   if(g_nbTradesPrisSurSetupHTFActuel >= InpMaxPositionsParSetupHTF) return false;
   if(!InpAutoriserReentreeSiSL && g_nbTradesPrisSurSetupHTFActuel >= 1) return false;
   if(g_pos.ouverte) return false;

   int nbConf             = MathMax(1, InpNbBougiesConfirmation);
   int idxConfirmationLTF = nbMax - 1;
   int idxCandidatDojiLTF = idxConfirmationLTF - nbConf;

   if(idxCandidatDojiLTF < 5 || bougiesLTF[idxCandidatDojiLTF].temps < g_setupMaitreHTFActif.tempsDoji) return false;
   if(bougiesLTF[idxCandidatDojiLTF].temps == g_dernierDojiLTFTradeTemps) return false;

   SignalDojiPlageSMC dojiLTF;
   if(!ExtraireDojiSurIndexPrecisSMC(
      bougiesLTF, nbMax, idxCandidatDojiLTF,
      estAchatHTF, !estAchatHTF, InpActiverFiltreTailleLTF,
      InpPeriodeHistorique, InpMultiplicateurBougie1, InpMultiplicateurCorps2,
      InpToleranceDeficit, InpToleranceDepassement, InpMaxReculRecherche,
      dojiLTF
   ))
      return false;

   if(dojiLTF.type != g_setupMaitreHTFActif.type) return false;

   double prixEntreeLTF = dojiLTF.close2;
   double petitSL_LTF   = dojiLTF.prixExtreme;

   bool dansPlageHTF =
      (petitSL_LTF >= minPlageHTF && petitSL_LTF <= maxPlageHTF) ||
      (prixEntreeLTF >= minPlageHTF && prixEntreeLTF <= maxPlageHTF);
   if(!dansPlageHTF) return false;

   if(InpExigerContactOrderBlock)
   {
      bool toucheOB = false;
      for(int j = 0; j < totalOB; j++)
      {
         if(InpUniquementDernierOB && !obsProt[j].estDernierOB) continue;
         bool chevauche = estAchatHTF
            ? (petitSL_LTF <= obsProt[j].prixHaut && prixEntreeLTF >= obsProt[j].prixBas)
            : (petitSL_LTF >= obsProt[j].prixBas && prixEntreeLTF <= obsProt[j].prixHaut);
         if(chevauche) { toucheOB = true; break; }
      }
      if(!toucheOB) return false;
   }

   double ampDojiLTF = MathMax(
      bougiesLTF[idxCandidatDojiLTF].high - bougiesLTF[idxCandidatDojiLTF].low,
      bougiesLTF[idxCandidatDojiLTF - 1].high - bougiesLTF[idxCandidatDojiLTF - 1].low
   );
   double borneRangeLTF = estAchatHTF ? (prixEntreeLTF + ampDojiLTF) : (prixEntreeLTF - ampDojiLTF);

   for(int k = idxCandidatDojiLTF + 1; k <= idxConfirmationLTF; k++)
   {
      if(estAchatHTF)
      {
         if(bougiesLTF[k].low <= petitSL_LTF || bougiesLTF[k].close > borneRangeLTF) return false;
      }
      else
      {
         if(bougiesLTF[k].high >= petitSL_LTF || bougiesLTF[k].close < borneRangeLTF) return false;
      }
   }

   // Calcul des niveaux réels simulés au close de confirmation
   double prixExec = bCourante.close;
   double margeSL  = (double)MathMax(0, InpMargeSecuriteSLPoints) * g_pointSource;
   double slFinal  = NormalizeDouble(estAchatHTF ? (petitSL_LTF - margeSL) : (petitSL_LTF + margeSL), g_digitsSource);
   double tpFinal  = NormalizeDouble(prixTP_HTF, g_digitsSource);

   if(estAchatHTF && (slFinal >= prixExec - g_pointSource * 5.0 || tpFinal <= prixExec + g_pointSource * 5.0)) return false;
   if(!estAchatHTF && (slFinal <= prixExec + g_pointSource * 5.0 || tpFinal >= prixExec - g_pointSource * 5.0)) return false;

   double distSL = MathAbs(prixExec - slFinal);
   double distTP = MathAbs(tpFinal - prixExec);
   double rr     = NormalizeDouble(distTP / MathMax(g_pointSource, distSL), 2);
   if(rr < InpRatioRRMinimum) return false;

   // Ouverture du trade simulé !
   g_nbTradesOuverts++;
   g_nbTradesPrisSurSetupHTFActuel++;
   g_dernierDojiLTFTradeTemps = dojiLTF.temps;

   g_pos.ouverte        = true;
   g_pos.id             = g_nbTradesOuverts;
   g_pos.direction      = dojiLTF.type;
   g_pos.tempsEntree    = bCourante.temps;
   g_pos.indexEntreeLTF = g_indexLTF;
   g_pos.prixEntree     = prixExec;
   g_pos.slInitial      = slFinal;
   g_pos.slActuel       = slFinal;
   g_pos.tpCible        = tpFinal;
   g_pos.distSLInit     = distSL;
   g_pos.risqueMontant  = g_capital * (MathMax(0.05, InpRisqueParTradePct) / 100.0);
   g_pos.ratioRR        = rr;
   g_pos.estEnBE        = false;

   datetime tFinTV = bCourante.temps + PeriodSeconds(_Period) * 24;
   DessinerObjetPositionTradingView_Replay(g_pos.id, g_pos.direction, bCourante.temps, tFinTV, prixExec, slFinal, tpFinal, rr);

   g_statutTexte = StringFormat("🎯 TRADE %s LTF ouvert ! (R:R 1:%.2f)",
                                estAchatHTF ? "BUY" : "SELL", rr);
   return true;
}

//+------------------------------------------------------------------+
//| Interface Graphique HUD (Z-Order Strict)                         |
//+------------------------------------------------------------------+

void CreerLabelHUD(string nom, int x, int y, string texte, color couleur, int taille = 8, string police = "Segoe UI")
{
   string obj = g_prefixeHUD + nom;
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

void CreerBoutonHUD(string nom, int x, int y, int w, int h, string texte, color fond, color bordure, color txtClr = clrWhite, int taille = 8)
{
   string obj = g_prefixeHUD + nom;
   if(ObjectFind(0, obj) < 0) ObjectCreate(0, obj, OBJ_BUTTON, 0, 0, 0);
   ObjectSetInteger(0, obj, OBJPROP_CORNER, CORNER_LEFT_UPPER);
   ObjectSetInteger(0, obj, OBJPROP_XDISTANCE, x);
   ObjectSetInteger(0, obj, OBJPROP_YDISTANCE, y);
   ObjectSetInteger(0, obj, OBJPROP_XSIZE, w);
   ObjectSetInteger(0, obj, OBJPROP_YSIZE, h);
   ObjectSetInteger(0, obj, OBJPROP_BGCOLOR, fond);
   ObjectSetInteger(0, obj, OBJPROP_BORDER_COLOR, bordure);
   ObjectSetInteger(0, obj, OBJPROP_COLOR, txtClr);
   ObjectSetInteger(0, obj, OBJPROP_FONTSIZE, taille);
   ObjectSetString(0, obj, OBJPROP_FONT, "Segoe UI Semibold");
   ObjectSetString(0, obj, OBJPROP_TEXT, texte);
   ObjectSetInteger(0, obj, OBJPROP_STATE, false);
   ObjectSetInteger(0, obj, OBJPROP_BACK, false);
   ObjectSetInteger(0, obj, OBJPROP_ZORDER, 10);
   ObjectSetInteger(0, obj, OBJPROP_SELECTABLE, false);
}

void ConstruireHUD()
{
   ObjectsDeleteAll(0, g_prefixeHUD);

   string fond = g_prefixeHUD + "00_FOND";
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
   string titre = StringFormat("ORCHESTRATEUR SMC REPLAY | %s %s <- %s",
                               g_symboleSource, ObtenirNomTF(_Period), ObtenirNomTF(InpTimeframeMaitreHTF));
   CreerLabelHUD("TITRE",   x, HUD_Y + 10, titre, C'220,225,235', 9, "Segoe UI Bold");
   CreerLabelHUD("DATE",    x, HUD_Y + 32, "...", C'155,162,180', 8);
   CreerLabelHUD("CAPITAL", x, HUD_Y + 50, "...", C'220,225,235', 9, "Segoe UI Semibold");
   CreerLabelHUD("STATS",   x, HUD_Y + 68, "...", C'175,182,200', 8);
   CreerLabelHUD("HTFINFO", x, HUD_Y + 88, "...", C'147,197,253', 8, "Segoe UI Semibold");
   CreerLabelHUD("POSINFO", x, HUD_Y + 106,"...", C'175,182,200', 8);

   // Ligne 1 : Contrôles Replay (+H4 inclus !)
   int y1 = HUD_Y + 132;
   CreerBoutonHUD("BTN_RECUL", x,       y1, 50,  28, "< -1",          C'42,48,64', C'70,78,100');
   CreerBoutonHUD("BTN_PLAY",  x + 55,  y1, 114, 28, "PLAY (Espace)", C'41,98,255', C'70,120,255');
   CreerBoutonHUD("BTN_AV1",   x + 174, y1, 50,  28, "+1 >",          C'42,48,64', C'70,78,100');
   CreerBoutonHUD("BTN_AV5",   x + 229, y1, 50,  28, "+5 >>",         C'42,48,64', C'70,78,100');
   CreerBoutonHUD("BTN_AVHTF", x + 284, y1, 54,  28, "+" + ObtenirNomTF(InpTimeframeMaitreHTF), C'55,48,88', C'95,82,148');

   // Ligne 2 : Vitesse, Pause Auto & Zoom
   int y2 = HUD_Y + 168;
   CreerBoutonHUD("BTN_LENT",  x,       y2, 48, 25, "- Lent",       C'32,37,50', C'58,65,84', C'190,196,210');
   CreerLabelHUD ("VITESSE",   x + 53,  y2 + 5, "600ms", C'150,158,176', 8);
   CreerBoutonHUD("BTN_VITE",  x + 100, y2, 48, 25, "+ Vite",       C'32,37,50', C'58,65,84', C'190,196,210');
   CreerBoutonHUD("BTN_PAUSA", x + 154, y2, 102,25, "PauseAuto:ON", C'21,128,61', C'34,197,94');
   CreerBoutonHUD("BTN_ZOOM",  x + 262, y2, 76, 25, "Zoom (Z)",     C'42,48,64', C'70,78,100');

   // Ligne 3 : Saut Intelligent vers le Prochain Signal de l'EA
   CreerLabelHUD("LBL_SAUT", x, HUD_Y + 202, "ANALYSE RAPIDE (SAUT SANS FUTUR) :", C'140,148,166', 8);
   int y3 = HUD_Y + 220;
   CreerBoutonHUD("BTN_NEXT_HTF",   x,       y3, 166, 32, ">> Setup " + ObtenirNomTF(InpTimeframeMaitreHTF) + " (S)", C'30,136,126', C'38,166,154');
   CreerBoutonHUD("BTN_NEXT_TRADE", x + 172, y3, 166, 32, ">> Trade LTF (T)", C'180,83,9', C'245,158,11');

   // Pied de panneau : Statut & Raccourcis
   CreerLabelHUD("STATUT", x, HUD_Y + 264, g_statutTexte, C'147,197,253', 8);
   CreerLabelHUD("AIDE1",  x, HUD_Y + 288, "Raccourcis : <- (-1)  |  -> (+1)  |  Espace (Play/Pause)", C'120,128,146', 7);
   CreerLabelHUD("AIDE2",  x, HUD_Y + 306, "S = Prochain Setup HTF   |   T = Prochain Trade   |   Z = Zoom", C'120,128,146', 7);

   MettreAJourHUD();
}

void MettreAJourHUD()
{
   if(!g_modeReplayActif || g_totalLTF == 0) return;

   datetime dAct = g_ratesLTF[g_indexLTF].time;
   ObjectSetString(0, g_prefixeHUD + "DATE", OBJPROP_TEXT,
                   StringFormat("%s   |   Bougie LTF %d / %d",
                                TimeToString(dAct, TIME_DATE | TIME_MINUTES),
                                g_indexLTF + 1, g_totalLTF));

   double pctCap = ((g_capital - InpCapitalInitial) / MathMax(InpCapitalInitial, 1.0)) * 100.0;
   ObjectSetString(0, g_prefixeHUD + "CAPITAL", OBJPROP_TEXT,
                   StringFormat("Capital: %.2f $ (%+.2f%%)   |   Net: %+.2f R", g_capital, pctCap, g_totalR));
   ObjectSetInteger(0, g_prefixeHUD + "CAPITAL", OBJPROP_COLOR, (pctCap >= 0) ? TV_HAUSSE : TV_BAISSE);

   int totalFermes = g_nbWins + g_nbLosses + g_nbBE;
   double wr = (g_nbWins + g_nbLosses > 0) ? ((double)g_nbWins / (g_nbWins + g_nbLosses)) * 100.0 : 0.0;
   ObjectSetString(0, g_prefixeHUD + "STATS", OBJPROP_TEXT,
                   StringFormat("Setups %s: %d  |  Trades: %d (%dW/%dL/%dBE)  |  WR: %.1f%%",
                                ObtenirNomTF(InpTimeframeMaitreHTF), g_nbSetupsHTF,
                                totalFermes, g_nbWins, g_nbLosses, g_nbBE, wr));

   if(g_aSetupMaitreHTFActif)
   {
      ObjectSetString(0, g_prefixeHUD + "HTFINFO", OBJPROP_TEXT,
                      StringFormat("%s: %s Actif | TP: %s | OB: %d | Prof: %d",
                                   ObtenirNomTF(InpTimeframeMaitreHTF),
                                   (g_setupMaitreHTFActif.type == DIRECTION_ACHAT) ? "ACHAT" : "VENTE",
                                   DoubleToString(g_setupMaitreHTFActif.prixTP, g_digitsSource),
                                   g_dernierNbOBDetectes,
                                   g_setupMaitreHTFActif.scoreZigZag.zigzagDepthRetenu));
      ObjectSetInteger(0, g_prefixeHUD + "HTFINFO", OBJPROP_COLOR, clrSpringGreen);
   }
   else
   {
      ObjectSetString(0, g_prefixeHUD + "HTFINFO", OBJPROP_TEXT,
                      ObtenirNomTF(InpTimeframeMaitreHTF) + " : En attente d'un Setup Maitre...");
      ObjectSetInteger(0, g_prefixeHUD + "HTFINFO", OBJPROP_COLOR, C'147,197,253');
   }

   if(g_pos.ouverte)
   {
      double prixAct = g_ratesLTF[g_indexLTF].close;
      double flotR = (g_pos.direction == DIRECTION_ACHAT)
         ? (prixAct - g_pos.prixEntree) / g_pos.distSLInit
         : (g_pos.prixEntree - prixAct) / g_pos.distSLInit;
      ObjectSetString(0, g_prefixeHUD + "POSINFO", OBJPROP_TEXT,
                      StringFormat("Pos LTF: %s | Flottant: %+.2f R | SL: %s%s",
                                   (g_pos.direction == DIRECTION_ACHAT) ? "BUY" : "SELL",
                                   flotR,
                                   DoubleToString(g_pos.slActuel, g_digitsSource),
                                   g_pos.estEnBE ? " (BE)" : ""));
      ObjectSetInteger(0, g_prefixeHUD + "POSINFO", OBJPROP_COLOR, (flotR >= 0) ? TV_HAUSSE : TV_BAISSE);
   }
   else
   {
      ObjectSetString(0, g_prefixeHUD + "POSINFO", OBJPROP_TEXT, "Position LTF : Aucune");
      ObjectSetInteger(0, g_prefixeHUD + "POSINFO", OBJPROP_COLOR, C'160,168,186');
   }

   ObjectSetString(0, g_prefixeHUD + "VITESSE", OBJPROP_TEXT, IntegerToString(g_vitesseMs) + "ms");
   ObjectSetString(0, g_prefixeHUD + "STATUT", OBJPROP_TEXT, g_statutTexte);

   if(g_enLecture)
   {
      ObjectSetString(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_TEXT, "PAUSE (Espace)");
      ObjectSetInteger(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_BGCOLOR, C'217,119,6');
      ObjectSetInteger(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_BORDER_COLOR, C'245,158,11');
   }
   else
   {
      ObjectSetString(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_TEXT, "PLAY (Espace)");
      ObjectSetInteger(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_BGCOLOR, C'41,98,255');
      ObjectSetInteger(0, g_prefixeHUD + "BTN_PLAY", OBJPROP_BORDER_COLOR, C'70,120,255');
   }

   ObjectSetString(0, g_prefixeHUD + "BTN_PAUSA", OBJPROP_TEXT, g_pauseAutoActive ? "PauseAuto:ON" : "PauseAuto:OFF");
   ObjectSetInteger(0, g_prefixeHUD + "BTN_PAUSA", OBJPROP_BGCOLOR, g_pauseAutoActive ? C'21,128,61' : C'55,60,72');
   ObjectSetInteger(0, g_prefixeHUD + "BTN_PAUSA", OBJPROP_BORDER_COLOR, g_pauseAutoActive ? C'34,197,94' : C'85,92,110');

   ChartRedraw(0);
}

//+------------------------------------------------------------------+
//| Contrôle du Bar-Replay (Pas-à-pas, +HTF, Saut Signal, Recul)     |
//+------------------------------------------------------------------+

void AvancerBougies(int nbMaxPas, bool chercherSetupHTF, bool chercherTradeLTF)
{
   if(!g_modeReplayActif || g_totalLTF == 0) return;

   if(g_indexLTF >= g_totalLTF - 1)
   {
      if(g_enLecture) BasculerLectureAuto();
      g_statutTexte = "🏁 Fin de l'historique LTF atteinte.";
      MettreAJourHUD();
      return;
   }

   bool modeSautRapide = (chercherSetupHTF || chercherTradeLTF);
   if(modeSautRapide && g_enLecture) BasculerLectureAuto();

   int indexDepart = g_indexLTF;
   bool arretSurEvenement = false;

   for(int step = 0; step < nbMaxPas; step++)
   {
      if(g_indexLTF >= g_totalLTF - 1) break;
      g_indexLTF++;

      // Pendant un saut rapide, on ne fait pas le rendu graphique intermédiaire (ultra-rapide)
      bool dessinerMaintenant = (!modeSautRapide && step == nbMaxPas - 1);

      bool tradeFerme = GererPositionSimuleeSurBougie(g_ratesLTF[g_indexLTF]);
      bool nouveauHTF = EvaluerSetupMaitreHTF_Replay();
      bool tradeOuvert = ScannerEtSimulerSecondSetupLTF_Replay(dessinerMaintenant);

      if(chercherSetupHTF && nouveauHTF)
      {
         arretSurEvenement = true;
         break;
      }
      if(chercherTradeLTF && (tradeOuvert || tradeFerme))
      {
         arretSurEvenement = true;
         break;
      }
      if(!modeSautRapide && g_pauseAutoActive)
      {
         if((InpPauseAutoSurSetupHTF && nouveauHTF) || (InpPauseAutoSurTrade && (tradeOuvert || tradeFerme)))
         {
            if(g_enLecture) BasculerLectureAuto();
            arretSurEvenement = true;
            break;
         }
      }
   }

   int nbAjoutees = g_indexLTF - indexDepart;
   if(nbAjoutees > 0)
   {
      MqlRates lot[];
      ArrayResize(lot, nbAjoutees);
      for(int i = 0; i < nbAjoutees; i++) lot[i] = g_ratesLTF[indexDepart + 1 + i];
      CustomRatesUpdate(_Symbol, lot);
   }

   // Si on s'est arrêté en plein milieu ou en fin de saut rapide, on trace l'état complet actuel sur le graphique
   if(modeSautRapide || arretSurEvenement)
   {
      ScannerEtSimulerSecondSetupLTF_Replay(true);
   }

   if(modeSautRapide && !arretSurEvenement)
   {
      g_statutTexte = StringFormat("⏭ Aucun %s sur les %d prochaines bougies.",
                                   chercherSetupHTF ? "Setup HTF" : "Trade LTF", nbAjoutees);
   }
   else if(!arretSurEvenement && !modeSautRapide)
   {
      g_statutTexte = StringFormat("▶ +%d bougie(s) LTF affichée(s).", nbAjoutees);
   }

   ChartNavigate(0, CHART_END, 0);
   MettreAJourHUD();
}

void ReculerBougie()
{
   if(!g_modeReplayActif) return;

   if(g_pos.ouverte && g_indexLTF <= g_pos.indexEntreeLTF)
   {
      g_statutTexte = "⚠️ Impossible de reculer avant l'entrée du trade ouvert.";
      MettreAJourHUD();
      return;
   }

   int indexMin = MathMin(InpNbBougiesLTFInit, g_totalLTF - 1);
   if(g_indexLTF <= indexMin)
   {
      g_statutTexte = "⛔ Limite de retour atteinte (contexte initial).";
      MettreAJourHUD();
      return;
   }

   CustomRatesDelete(_Symbol, g_ratesLTF[g_indexLTF].time, DATE_FIN_MAX);
   g_indexLTF--;

   // Réévaluation propre à la bougie précédente
   EvaluerSetupMaitreHTF_Replay();
   ScannerEtSimulerSecondSetupLTF_Replay(true);

   ChartNavigate(0, CHART_END, 0);
   g_statutTexte = "◀ Retour d'1 bougie LTF.";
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
   g_statutTexte = StringFormat("⏱ Vitesse : %d ms/bougie.", g_vitesseMs);
   MettreAJourHUD();
}

//+------------------------------------------------------------------+
//| Événements Principaux MetaTrader 5                               |
//+------------------------------------------------------------------+

int OnInit()
{
   g_vitesseMs = MathMax(150, MathMin(4000, InpVitessePlayMs));
   g_capital   = InpCapitalInitial;
   ZeroMemory(g_setupMaitreHTFActif);
   ZeroMemory(g_pos);

   // 1️⃣ Bascule automatique vers REPLAY_SMC_<SYMBOLE>
   if(StringFind(_Symbol, "REPLAY_SMC_") != 0)
   {
      if(PeriodSeconds(_Period) >= PeriodSeconds(InpTimeframeMaitreHTF))
      {
         PrintFormat("⚠️ [ReplaySMC] Conseil : place cet EA sur un graphique LTF (M15 ou M30) inférieur au Maître HTF (%s) !",
                     ObtenirNomTF(InpTimeframeMaitreHTF));
      }

      string nomReplay = "REPLAY_SMC_" + _Symbol;
      if(!SymbolInfoInteger(nomReplay, SYMBOL_EXIST))
      {
         if(!CustomSymbolCreate(nomReplay, "TradeLogReplaySMC", _Symbol))
         {
            Alert("❌ Impossible de créer ", nomReplay, " (Erreur ", GetLastError(), ")");
            return INIT_FAILED;
         }
      }
      SymbolSelect(nomReplay, true);
      ChartSetSymbolPeriod(0, nomReplay, _Period);
      return INIT_SUCCEEDED;
   }

   // 2️⃣ Ici on est sur REPLAY_SMC_<SYMBOLE> : chargement LTF + HTF sources
   g_modeReplayActif = true;
   g_symboleSource   = StringSubstr(_Symbol, 11);
   SymbolSelect(g_symboleSource, true);

   g_pointSource  = SymbolInfoDouble(g_symboleSource, SYMBOL_POINT);
   g_digitsSource = (int)SymbolInfoInteger(g_symboleSource, SYMBOL_DIGITS);
   if(g_pointSource <= 0.0) g_pointSource = _Point;
   if(g_digitsSource <= 0)  g_digitsSource = _Digits;

   datetime debutLTF = InpDateDebut - (datetime)((long)PeriodSeconds(_Period) * (InpNbBougiesLTFInit + 60));
   datetime debutHTF = InpDateDebut - (datetime)((long)PeriodSeconds(InpTimeframeMaitreHTF) * 260);
   datetime finHist  = TimeCurrent() + PeriodSeconds(_Period);

   g_totalLTF = 0;
   for(int essai = 0; essai < 25; essai++)
   {
      g_totalLTF = CopyRates(g_symboleSource, _Period, debutLTF, finHist, g_ratesLTF);
      if(g_totalLTF > InpNbBougiesLTFInit) break;
      Sleep(150);
   }

   g_totalHTF = 0;
   for(int essai = 0; essai < 25; essai++)
   {
      g_totalHTF = CopyRates(g_symboleSource, InpTimeframeMaitreHTF, debutHTF, finHist, g_ratesHTF);
      if(g_totalHTF > 50) break;
      Sleep(150);
   }

   if(g_totalLTF <= InpNbBougiesLTFInit || g_totalHTF <= 50)
   {
      Alert("❌ Historique LTF ou HTF insuffisant pour ", g_symboleSource,
            ". Ouvre d'abord un graphique normal en ", ObtenirNomTF(_Period),
            " et ", ObtenirNomTF(InpTimeframeMaitreHTF), " pour charger les bougies.");
      return INIT_FAILED;
   }

   ArraySetAsSeries(g_ratesLTF, false);
   ArraySetAsSeries(g_ratesHTF, false);
   for(int i = 0; i < g_totalLTF; i++) if(g_ratesLTF[i].tick_volume < 1) g_ratesLTF[i].tick_volume = 1;
   for(int i = 0; i < g_totalHTF; i++) if(g_ratesHTF[i].tick_volume < 1) g_ratesHTF[i].tick_volume = 1;

   // 3️⃣ Point de départ exact à InpDateDebut
   g_indexLTF = MathMin(InpNbBougiesLTFInit, g_totalLTF - 1);
   for(int i = InpNbBougiesLTFInit; i < g_totalLTF; i++)
   {
      if(g_ratesLTF[i].time >= InpDateDebut)
      {
         g_indexLTF = i;
         break;
      }
   }

   MqlRates initRates[];
   int nbInit = g_indexLTF + 1;
   ArrayResize(initRates, nbInit);
   for(int i = 0; i < nbInit; i++) initRates[i] = g_ratesLTF[i];

   if(CustomRatesReplace(_Symbol, 0, DATE_FIN_MAX, initRates) < 0)
   {
      Alert("❌ Erreur CustomRatesReplace (", GetLastError(), ")");
      return INIT_FAILED;
   }

   AppliquerStyleTradingViewConfort();
   ChartNavigate(0, CHART_END, 0);
   ConstruireHUD();

   // Évaluation initiale à l'instant T0
   EvaluerSetupMaitreHTF_Replay();
   ScannerEtSimulerSecondSetupLTF_Replay(true);
   MettreAJourHUD();

   PrintFormat("✅ [ReplaySMC Fractal] Prêt sur %s (%s <- %s) | %d bougies LTF, %d bougies HTF.",
               g_symboleSource, ObtenirNomTF(_Period), ObtenirNomTF(InpTimeframeMaitreHTF), g_totalLTF, g_totalHTF);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   EventKillTimer();
   if(g_modeReplayActif)
   {
      ObjectsDeleteAll(0, g_prefixeHUD);
      ObjectsDeleteAll(0, g_prefixeVisuel);
      ChartRedraw(0);
   }
}

void OnTimer()
{
   if(g_enLecture)
   {
      AvancerBougies(1, false, false);
   }
}

void OnChartEvent(const int id, const long &lparam, const double &dparam, const string &sparam)
{
   if(!g_modeReplayActif) return;

   if(id == CHARTEVENT_OBJECT_CLICK)
   {
      if(sparam == g_prefixeHUD + "BTN_AV1")           AvancerBougies(1, false, false);
      else if(sparam == g_prefixeHUD + "BTN_AV5")      AvancerBougies(5, false, false);
      else if(sparam == g_prefixeHUD + "BTN_AVHTF")
      {
         int pasHTF = MathMax(1, PeriodSeconds(InpTimeframeMaitreHTF) / MathMax(60, PeriodSeconds(_Period)));
         AvancerBougies(pasHTF, false, false);
      }
      else if(sparam == g_prefixeHUD + "BTN_RECUL")    ReculerBougie();
      else if(sparam == g_prefixeHUD + "BTN_PLAY")     BasculerLectureAuto();
      else if(sparam == g_prefixeHUD + "BTN_LENT")     ChangerVitesse(200);
      else if(sparam == g_prefixeHUD + "BTN_VITE")     ChangerVitesse(-200);
      else if(sparam == g_prefixeHUD + "BTN_PAUSA")
      {
         g_pauseAutoActive = !g_pauseAutoActive;
         g_statutTexte = g_pauseAutoActive ? "⏸ Pause auto sur Setup/Trade activée." : "▶ Pause auto désactivée.";
         MettreAJourHUD();
      }
      else if(sparam == g_prefixeHUD + "BTN_ZOOM")
      {
         AppliquerStyleTradingViewConfort();
         ChartNavigate(0, CHART_END, 0);
         g_statutTexte = "🔍 Vue et zoom normal restaurés.";
         MettreAJourHUD();
      }
      else if(sparam == g_prefixeHUD + "BTN_NEXT_HTF")   AvancerBougies(1200, true, false);
      else if(sparam == g_prefixeHUD + "BTN_NEXT_TRADE") AvancerBougies(1200, false, true);

      if(ObjectFind(0, sparam) >= 0)
      {
         ObjectSetInteger(0, sparam, OBJPROP_STATE, false);
         ChartRedraw(0);
      }
   }

   if(id == CHARTEVENT_KEYDOWN)
   {
      if(lparam == 39)      AvancerBougies(1, false, false);     // Flèche Droite (+1)
      else if(lparam == 37) ReculerBougie();                       // Flèche Gauche (-1)
      else if(lparam == 32) BasculerLectureAuto();                 // Espace (Play/Pause)
      else if(lparam == 83) AvancerBougies(1200, true, false);     // S (Prochain Setup HTF)
      else if(lparam == 84) AvancerBougies(1200, false, true);     // T (Prochain Trade LTF)
      else if(lparam == 90)                                        // Z (Zoom OK)
      {
         AppliquerStyleTradingViewConfort();
         ChartNavigate(0, CHART_END, 0);
         g_statutTexte = "🔍 Vue et zoom normal restaurés.";
         MettreAJourHUD();
      }
   }
}
//+------------------------------------------------------------------+
