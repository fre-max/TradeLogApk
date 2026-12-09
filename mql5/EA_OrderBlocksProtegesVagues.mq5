//+------------------------------------------------------------------+
//|                                EA_OrderBlocksProtegesVagues.mq5  |
//|                                              TradeLog Strategie  |
//|                                                                  |
//| Expert Advisor MT5 fidèle à la stratégie validée sur 78 ans :    |
//|  - Structure chronologique : CHoCH = Vague 1, 1er BOS = Vague 2  |
//|  - Order Block extrême + Sweep de liquidité + Hors zone Premium  |
//|  - Plan de Guerre auto-adaptatif selon l'UT :                    |
//|      * Maturation avant retour (18 bougies en H4, 24 en H1/D1)   |
//|      * Survie après contact (2 bougies en Swing, 0 en <= M15)    |
//|      * Anti-enlisement avant entrée (refuse 3/3 clôtures dedans) |
//|      * Coussin Stop Loss +10 % (SL placé à 110 % de l'OB)        |
//|      * Breakeven tardif à 65 % de l'objectif TP BOS              |
//|      * Sortie d'urgence si 6 bougies clôturent dans l'OB         |
//|      * Réduction du Stop Loss à -0.5R après 18 bougies           |
//+------------------------------------------------------------------+
#property copyright "TradeLog Strategie"
#property version   "2.30"
#property description "Order Blocks Protégés par Vague (Vague 2 + Plan de Guerre + Expiration Auto + Coussin SL 10 %)"

#include <Trade\Trade.mqh>

// ─── Énumérations des paramètres externes ──────────────────────────

enum ENUM_FILTRE_VAGUE
  {
   FILTRE_VAGUE_2       = 0, // Vague 2 uniquement (1er BOS - Recommandé)
   FILTRE_TOUTES        = 1, // Toutes les vagues (V1 + V2 + V3+)
   FILTRE_VAGUE_1       = 2, // Vague 1 uniquement (CHoCH)
   FILTRE_VAGUES_1_ET_2 = 3, // Vagues 1 et 2
   FILTRE_VAGUE_3_PLUS  = 4  // Vague 3 et suivantes
  };

enum ENUM_MODE_DELAI
  {
   MODE_DELAI_AUTO_UT = 0, // Automatique selon l'UT (M15=0..96b, H1=48..500b, H4=18..illim.)
   MODE_DELAI_MANUEL  = 1, // Délais fixes manuels
   MODE_DELAI_AUCUN   = 2  // Aucun délai ni expiration (0)
  };

enum ENUM_MODE_LOT
  {
   MODE_LOT_RISQUE_POURCENT = 0, // Risque en % du capital (Recommandé)
   MODE_LOT_FIXE            = 1  // Taille de lot fixe
  };

// ─── Paramètres configurables dans MT5 ─────────────────────────────

input group "=== 1. Structure et Détection des Order Blocks ==="
input ENUM_FILTRE_VAGUE InpFiltreVague            = FILTRE_VAGUE_2; // Vague de structure à trader
input int               InpLongueurSwing          = 8;              // Bougies à gauche/droite pour valider un pivot
input bool              InpExigerSweepLiquidite   = true;           // Exiger un balayage de liquidité avant l'OB
input int               InpReculSweepBougies      = 100;            // Recul max (bougies) pour chercher la liquidité
input bool              InpRejeterZonePremium     = true;           // Refuser les OB au-dessus de 50 % de la vague
input bool              InpExigerFVG              = false;          // Exiger un Fair Value Gap (FVG) après l'OB
input int               InpHistoriqueBougies      = 500;            // Nombre de bougies clôturées analysées

input group "=== 2. Avant le Trade (Maturation, Expiration, Survie, Anti-Enlisement) ==="
input ENUM_MODE_DELAI   InpModeDelai              = MODE_DELAI_AUTO_UT; // Adaptation des délais à l'UT
input int               InpDelaiMaturationManuel  = 18;                 // Maturation min manuelle (en bougies)
input int               InpDelaiExpirationManuel  = 0;                  // Expiration max manuelle d'un OB (0 = illimité)
input int               InpBougiesSurvie          = 2;                  // Bougies de survie après contact (0 = entrée directe)
input bool              InpRejeterEnlisementAvant = true;               // Refuser si le prix campe dans l'OB avant l'entrée
input int               InpMaxCloturesDansOBAvant = 2;                  // Clôtures max dans l'OB pendant la survie (2 refuse 3/3)
input double            InpRatioRRMinimum         = 2.0;                // Ratio Gain/Risque minimum exigé à l'entrée
input double            InpRatioRRMaximum         = 50.0;               // Plafond de sécurité sur le Ratio Gain/Risque

input group "=== 3. Pendant le Trade (Coussin SL + Gestion Tactique) ==="
input double            InpMargeStopLossPourcent  = 10.0;  // Coussin SL au-delà de l'OB en % (10 % = SL à 110 %)
input bool              InpActiverBreakeven65     = true;  // Passer le SL à zéro risque à 65 % du chemin vers le TP
input int               InpMaxCloturesEnlisement  = 6;     // Fermer si N bougies clôturent dans l'OB avant BE (0 = off)
input int               InpReduireSLMoitieBougies = 18;    // Remonter le SL à -0.5R après N bougies (0 = off)
input bool              InpSortirSurChochInverse  = false; // Fermer si un CHoCH inverse se confirme (optionnel)

input group "=== 4. Gestion du Capital et Exécution MT5 ==="
input ENUM_MODE_LOT     InpModeLot                = MODE_LOT_RISQUE_POURCENT; // Mode de calcul du lot
input double            InpRisquePourcent         = 1.0;                      // Risque par trade (% de la balance)
input double            InpLotFixe                = 0.10;                     // Taille de lot fixe (si mode Lot fixe)
input int               InpMaxPositionsSimultanees= 3;                        // Nombre max de trades ouverts en même temps
input int               InpSlippagePoints         = 20;                       // Tolérance de glissement (points)
input ulong             InpMagicNumber            = 20260802;                 // Numéro magique unique de l'EA
input bool              InpAfficherVisuels        = true;                     // Afficher les boîtes OB et infos sur le graphique

// ─── Structures de données simples ─────────────────────────────────

struct VagueStructure
  {
   bool     estCHoCH;
   int      direction;        // +1 Haussier, -1 Baissier
   int      numeroVague;      // 1 = CHoCH, 2 = 1er BOS, 3+ = suite
   int      indexOrigine;
   double   prixOrigine;
   int      indexNiveauCasse;
   double   prixCassure;
   int      indexCassure;
   datetime tempsCassure;
  };

struct OrderBlockCandidat
  {
   int      indexOB;
   datetime tempsOB;
   double   haut;
   double   bas;
   bool     aUnFVG;
  };

struct AttenteEntreeDirecte
  {
   datetime tempsOB;
   int      direction;
   double   prixEntreeCible;
   double   slInitial;
   double   tpInitial;
   double   borneBasZone;
   double   borneHautZone;
  };

struct SuiviPositionActive
  {
   ulong    ticket;
   datetime tempsOB;
   int      direction;
   double   prixEntree;
   double   slInitial;
   double   tpInitial;
   double   risqueInitial;
   double   borneBasZone;
   double   borneHautZone;
   double   prixBreakeven65;
   double   prixSlMoitie;
   int      cloturesDansOBCumulees;
   int      bougiesEcoulees;
   bool     estBreakeven;
   bool     estSlReduit;
  };

// ─── Variables globales simples ────────────────────────────────────

CTrade               g_trade;
datetime             g_dernierTempsBougie = 0;
datetime             g_obsDejaTraites[];
AttenteEntreeDirecte g_obsEnAttente[];
SuiviPositionActive  g_positionsSuivies[];

int                  g_delaiMaturationEffectif = 18;
int                  g_delaiExpirationEffectif = 0;
int                  g_bougiesSurvieEffectif   = 2;
int                  g_bougiesReductionSLEff   = 18;
int                  g_maxCloturesEnlisementEff= 6;

string               g_prefixeObjets = "OBV_";

// ─── Initialisation et nettoyage ───────────────────────────────────

int OnInit()
  {
   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);

   ResoudreDelaisSelonUT();

   Print("🚀 [EA OrderBlocksVagues v2.30] Initialisé sur ", _Symbol,
         " (", EnumToString(_Period), ") | Maturation=", g_delaiMaturationEffectif,
         "b | Expiration=", (g_delaiExpirationEffectif > 0 ? IntegerToString(g_delaiExpirationEffectif) + "b" : "Illim."),
         " | Survie=", g_bougiesSurvieEffectif,
         "b | Enlisement=", g_maxCloturesEnlisementEff,
         "b | SL -0.5R=", g_bougiesReductionSLEff,
         "b | Coussin SL=+", DoubleToString(InpMargeStopLossPourcent, 1), "%");

   return(INIT_SUCCEEDED);
  }

void OnDeinit(const int reason)
  {
   if(InpAfficherVisuels)
     {
      ObjectsDeleteAll(0, g_prefixeObjets);
      Comment("");
     }
  }

// ─── Résolution automatique des délais selon l'UT du graphique ─────

void ResoudreDelaisSelonUT()
  {
   int pasSecondes = PeriodSeconds(_Period);
   int survieBase = MathMax(0, InpBougiesSurvie);
   int reductionBase = MathMax(0, InpReduireSLMoitieBougies);
   int enlisementBase = MathMax(0, InpMaxCloturesEnlisement);

   if(InpModeDelai == MODE_DELAI_MANUEL)
     {
      g_delaiMaturationEffectif  = MathMax(0, InpDelaiMaturationManuel);
      g_delaiExpirationEffectif  = MathMax(0, InpDelaiExpirationManuel);
      g_bougiesSurvieEffectif    = survieBase;
      g_bougiesReductionSLEff    = reductionBase;
      g_maxCloturesEnlisementEff = enlisementBase;
      return;
     }

   if(InpModeDelai == MODE_DELAI_AUCUN)
     {
      g_delaiMaturationEffectif  = 0;
      g_delaiExpirationEffectif  = 0;
      g_bougiesSurvieEffectif    = survieBase;
      g_bougiesReductionSLEff    = reductionBase;
      g_maxCloturesEnlisementEff = enlisementBase;
      return;
     }

   // Mode automatique validé sur 78 années-paires :
   // <= M15 : 0..96b (24h) | M30/H1 : 48..500b (2j à 3 sem.) | H4 : 18b..illim. | >= D1 : 24b..illim.
   if(pasSecondes <= 900)
     {
      g_delaiMaturationEffectif  = 0;
      g_delaiExpirationEffectif  = 96;
      g_bougiesSurvieEffectif    = 0;
      g_bougiesReductionSLEff    = 0;
      g_maxCloturesEnlisementEff = 0;
     }
   else if(pasSecondes <= 3600)
     {
      g_delaiMaturationEffectif  = 48;
      g_delaiExpirationEffectif  = 500;
      g_bougiesSurvieEffectif    = survieBase;
      g_bougiesReductionSLEff    = reductionBase;
      g_maxCloturesEnlisementEff = enlisementBase;
     }
   else if(pasSecondes <= 14400)
     {
      g_delaiMaturationEffectif  = 18;
      g_delaiExpirationEffectif  = 0;
      g_bougiesSurvieEffectif    = survieBase;
      g_bougiesReductionSLEff    = reductionBase;
      g_maxCloturesEnlisementEff = enlisementBase;
     }
   else
     {
      g_delaiMaturationEffectif  = 24;
      g_delaiExpirationEffectif  = 0;
      g_bougiesSurvieEffectif    = survieBase;
      g_bougiesReductionSLEff    = reductionBase;
      g_maxCloturesEnlisementEff = enlisementBase;
     }
  }

// ─── Boucle principale exécutée à chaque tick ──────────────────────

void OnTick()
  {
   // 1️⃣ Toujours nettoyer les positions fermées et surveiller le Breakeven 65 % en temps réel
   NettoyerPositionsFermees();
   VerifierBreakevenSurTick();

   // 2️⃣ En mode entrée directe (survie = 0, ex: M15), surveiller la touche en direct sur le tick
   if(g_bougiesSurvieEffectif == 0 && ArraySize(g_obsEnAttente) > 0)
     {
      VerifierEntreesDirectesSurTick();
     }

   // 3️⃣ Détecter l'ouverture d'une nouvelle bougie pour analyser la bougie qui vient de clôturer
   datetime tempsBougieActuelle = iTime(_Symbol, _Period, 0);
   if(tempsBougieActuelle == 0 || tempsBougieActuelle == g_dernierTempsBougie)
      return;

   g_dernierTempsBougie = tempsBougieActuelle;
   TraiterNouvelleBougieCloturee();
  }

// ─── Analyse complète sur clôture de bougie (zéro fuite future) ────

void TraiterNouvelleBougieCloturee()
  {
   int nbDemande = MathMax(150, InpHistoriqueBougies) + 1;
   MqlRates bougies[];
   // ArraySetAsSeries = false : index 0 = plus ancienne, index total-2 = dernière clôturée
   ArraySetAsSeries(bougies, false);
   int total = CopyRates(_Symbol, _Period, 0, nbDemande, bougies);
   int longueurSwing = MathMax(2, MathMin(20, InpLongueurSwing));
   if(total < longueurSwing * 2 + 10)
      return;

   // On ne travaille QUE sur les bougies déjà clôturées (on exclut la bougie live total - 1)
   int nbCloturees = total - 1;
   int idxDerniereCloture = nbCloturees - 1;

   // 1️⃣ Détecter toutes les vagues CHoCH (V1) et BOS (V2, V3+)
   VagueStructure vagues[];
   int nbVagues = DetecterVaguesStructure(bougies, nbCloturees, longueurSwing, vagues);

   // Vérifier si un CHoCH vient de se confirmer exactement sur la bougie qui vient de clôturer
   int directionChochDerniereBougie = 0;
   for(int i = nbVagues - 1; i >= 0; i--)
     {
      if(vagues[i].indexCassure == idxDerniereCloture && vagues[i].estCHoCH)
        {
         directionChochDerniereBougie = vagues[i].direction;
         break;
        }
     }

   // 2️⃣ Gérer les positions déjà ouvertes à la clôture (enlisement 6b, CHoCH inverse, SL -0.5R)
   GererPositionsSurCloture(bougies[idxDerniereCloture], directionChochDerniereBougie);

   // 3️⃣ Réinitialiser la liste des OB en attente d'entrée directe (recalculée proprement)
   ArrayResize(g_obsEnAttente, 0);

   // 4️⃣ Scanner les vagues retenues pour détecter les nouveaux signaux d'entrée
   for(int i = 0; i < nbVagues; i++)
     {
      if(!CorrespondAuFiltreVague(vagues[i].numeroVague))
         continue;

      OrderBlockCandidat ob;
      if(!DetecterOBExtremeDansVague(bougies, nbCloturees, vagues[i], ob))
         continue;

      if(EstOBDejaTraite(ob.tempsOB))
         continue;

      if(InpExigerSweepLiquidite)
        {
         if(!VerifierSweepLiquiditeAvant(bougies, vagues[i], ob.indexOB, InpReculSweepBougies))
            continue;
        }

      EvaluerCandidatOBPourEntree(bougies, nbCloturees, vagues[i], ob);
     }

   // 5️⃣ Mettre à jour l'affichage visuel si activé
   if(InpAfficherVisuels)
     {
      AfficherInfosGraphique(nbVagues);
     }
  }

// ─── 1. Détection chronologique des vagues (CHoCH = V1, BOS = V2) ──

int DetecterVaguesStructure(const MqlRates &bougies[], int nbBougies, int L, VagueStructure &vagues[])
  {
   ArrayResize(vagues, 0);
   int nbVagues = 0;
   int tendance = 0;
   int numeroVague = 0;

   bool aSwingHigh = false, swingHighUtilise = false;
   int idxSwingHigh = -1;
   double prixSwingHigh = 0.0;

   bool aSwingLow = false, swingLowUtilise = false;
   int idxSwingLow = -1;
   double prixSwingLow = 0.0;

   for(int i = L * 2; i < nbBougies; i++)
     {
      // Confirmation stricte du pivot à (i - L) sans regarder après i
      int p = i - L;
      double basP = bougies[p].low;
      double hautP = bougies[p].high;
      bool estCreux = true;
      bool estSommet = true;

      for(int k = p - L; k <= p + L; k++)
        {
         if(k == p) continue;
         if(bougies[k].low <= basP) estCreux = false;
         if(bougies[k].high >= hautP) estSommet = false;
         if(!estCreux && !estSommet) break;
        }

      if(estSommet)
        {
         aSwingHigh = true;
         swingHighUtilise = false;
         idxSwingHigh = p;
         prixSwingHigh = hautP;
        }
      if(estCreux)
        {
         aSwingLow = true;
         swingLowUtilise = false;
         idxSwingLow = p;
         prixSwingLow = basP;
        }

      double cloture = bougies[i].close;

      // Cassure haussière en clôture au-dessus du dernier sommet intact
      if(aSwingHigh && !swingHighUtilise && cloture > prixSwingHigh)
        {
         int idxOrig = idxSwingHigh;
         double prixOrig = bougies[idxOrig].low;
         for(int k = idxSwingHigh; k < i; k++)
           {
            if(bougies[k].low < prixOrig)
              {
               prixOrig = bougies[k].low;
               idxOrig = k;
              }
           }

         bool estCHoCH = (tendance != 1);
         numeroVague = estCHoCH ? 1 : (numeroVague + 1);
         tendance = 1;

         ArrayResize(vagues, nbVagues + 1, 64);
         vagues[nbVagues].estCHoCH         = estCHoCH;
         vagues[nbVagues].direction        = 1;
         vagues[nbVagues].numeroVague      = numeroVague;
         vagues[nbVagues].indexOrigine     = idxOrig;
         vagues[nbVagues].prixOrigine      = prixOrig;
         vagues[nbVagues].indexNiveauCasse = idxSwingHigh;
         vagues[nbVagues].prixCassure      = prixSwingHigh;
         vagues[nbVagues].indexCassure     = i;
         vagues[nbVagues].tempsCassure     = bougies[i].time;
         nbVagues++;

         swingHighUtilise = true;
         if(!aSwingLow || idxOrig > idxSwingLow)
           {
            aSwingLow = true;
            swingLowUtilise = false;
            idxSwingLow = idxOrig;
            prixSwingLow = prixOrig;
           }
         continue;
        }

      // Cassure baissière en clôture sous le dernier creux intact
      if(aSwingLow && !swingLowUtilise && cloture < prixSwingLow)
        {
         int idxOrig = idxSwingLow;
         double prixOrig = bougies[idxOrig].high;
         for(int k = idxSwingLow; k < i; k++)
           {
            if(bougies[k].high > prixOrig)
              {
               prixOrig = bougies[k].high;
               idxOrig = k;
              }
           }

         bool estCHoCH = (tendance != -1);
         numeroVague = estCHoCH ? 1 : (numeroVague + 1);
         tendance = -1;

         ArrayResize(vagues, nbVagues + 1, 64);
         vagues[nbVagues].estCHoCH         = estCHoCH;
         vagues[nbVagues].direction        = -1;
         vagues[nbVagues].numeroVague      = numeroVague;
         vagues[nbVagues].indexOrigine     = idxOrig;
         vagues[nbVagues].prixOrigine      = prixOrig;
         vagues[nbVagues].indexNiveauCasse = idxSwingLow;
         vagues[nbVagues].prixCassure      = prixSwingLow;
         vagues[nbVagues].indexCassure     = i;
         vagues[nbVagues].tempsCassure     = bougies[i].time;
         nbVagues++;

         swingLowUtilise = true;
         if(!aSwingHigh || idxOrig > idxSwingHigh)
           {
            aSwingHigh = true;
            swingHighUtilise = false;
            idxSwingHigh = idxOrig;
            prixSwingHigh = prixOrig;
           }
        }
     }

   return nbVagues;
  }

// ─── 2. Détection de l'Order Block extrême dans la vague ───────────

bool DetecterOBExtremeDansVague(const MqlRates &bougies[], int nbBougies, const VagueStructure &vague, OrderBlockCandidat &ob)
  {
   bool estAchat = (vague.direction == 1);
   int debut = MathMax(0, vague.indexOrigine);
   int fin = MathMin(nbBougies - 2, vague.indexCassure - 1);
   if(debut > fin) return false;

   for(int j = debut; j <= fin; j++)
     {
      bool aB2 = (j + 2 < nbBougies);

      if(estAchat)
        {
         if(!(bougies[j].close < bougies[j].open)) continue;
         bool imp1 = (bougies[j + 1].close > bougies[j].high && bougies[j + 1].close > bougies[j + 1].open);
         bool imp2 = (aB2 && bougies[j + 2].close > bougies[j].high && bougies[j + 2].close > bougies[j + 2].open);
         if(!imp1 && !imp2) continue;

         bool fvg = (aB2 && bougies[j + 2].low > bougies[j].high);
         if(InpExigerFVG && !fvg) continue;

         ob.indexOB = j;
         ob.tempsOB = bougies[j].time;
         ob.haut    = bougies[j].high;
         ob.bas     = bougies[j].low;
         ob.aUnFVG  = fvg;
         return true;
        }
      else
        {
         if(!(bougies[j].close > bougies[j].open)) continue;
         bool imp1 = (bougies[j + 1].close < bougies[j].low && bougies[j + 1].close < bougies[j + 1].open);
         bool imp2 = (aB2 && bougies[j + 2].close < bougies[j].low && bougies[j + 2].close < bougies[j + 2].open);
         if(!imp1 && !imp2) continue;

         bool fvg = (aB2 && bougies[j + 2].high < bougies[j].low);
         if(InpExigerFVG && !fvg) continue;

         ob.indexOB = j;
         ob.tempsOB = bougies[j].time;
         ob.haut    = bougies[j].high;
         ob.bas     = bougies[j].low;
         ob.aUnFVG  = fvg;
         return true;
        }
     }

   // Fallback propre sur la bougie d'origine si aucune bougie opposée classique n'est trouvée
   if(!InpExigerFVG)
     {
      ob.indexOB = debut;
      ob.tempsOB = bougies[debut].time;
      ob.haut    = bougies[debut].high;
      ob.bas     = bougies[debut].low;
      ob.aUnFVG  = false;
      return true;
     }

   return false;
  }

// ─── 3. Vérification du Sweep de liquidité avant l'origine ─────────

bool VerifierSweepLiquiditeAvant(const MqlRates &bougies[], const VagueStructure &vague, int indexOB, int lookback)
  {
   bool estAchat = (vague.direction == 1);
   int sensSweep = 2;
   int debZoneSweep = MathMax(0, MathMin(vague.indexOrigine, indexOB) - 2);
   int finZoneSweep = MathMin(vague.indexCassure - 1, MathMax(vague.indexOrigine, indexOB) + 1);
   int debPivots = MathMax(sensSweep, debZoneSweep - lookback);
   int finPivots = debZoneSweep - sensSweep - 1;

   for(int p = finPivots; p >= debPivots; p--)
     {
      bool estPivot = true;
      double refPrix = estAchat ? bougies[p].low : bougies[p].high;

      for(int k = p - sensSweep; k <= p + sensSweep; k++)
        {
         if(k == p) continue;
         if(estAchat ? (bougies[k].low <= refPrix) : (bougies[k].high >= refPrix))
           {
            estPivot = false;
            break;
           }
        }
      if(!estPivot) continue;

      // Vérifie que le pivot était encore vierge avant la zone de balayage
      bool intactAvant = true;
      for(int k = p + 1; k < debZoneSweep; k++)
        {
         if(estAchat ? (bougies[k].low < refPrix) : (bougies[k].high > refPrix))
           {
            intactAvant = false;
            break;
           }
        }
      if(!intactAvant) continue;

      // Vérifie que l'origine ou l'OB a percé ce niveau de liquidité
      for(int k = debZoneSweep; k <= finZoneSweep; k++)
        {
         if(estAchat ? (bougies[k].low < refPrix) : (bougies[k].high > refPrix))
            return true;
        }
     }

   return false;
  }

// ─── 4. Évaluation du Plan de Guerre Avant Entrée sur un OB ────────

void EvaluerCandidatOBPourEntree(const MqlRates &bougies[], int nbCloturees, const VagueStructure &vague, const OrderBlockCandidat &ob)
  {
   bool estAchat = (vague.direction == 1);
   double hauteurOB = ob.haut - ob.bas;
   if(hauteurOB <= _Point) return;

   // Coussin Stop Loss (+10 % par défaut = SL placé à 110 % de l'OB)
   double coussinSL = (MathMax(0.0, InpMargeStopLossPourcent) / 100.0) * hauteurOB;
   double entreeZone = estAchat ? ob.haut : ob.bas;
   double slInitial  = estAchat ? (ob.bas - coussinSL) : (ob.haut + coussinSL);
   double borneBasZone  = MathMin(entreeZone, slInitial);
   double borneHautZone = MathMax(entreeZone, slInitial);

   // Objectif TP BOS : sommet/creux atteint entre la cassure et le retour sur l'OB
   double tpBOS = estAchat
                  ? MathMax(vague.prixCassure, bougies[vague.indexCassure].high)
                  : MathMin(vague.prixCassure, bougies[vague.indexCassure].low);

   bool estTouche = false;
   int indexTouche = -1;
   int idxDerniereCloture = nbCloturees - 1;

   for(int k = vague.indexCassure + 1; k <= idxDerniereCloture; k++)
     {
      // Si le Stop Loss (avec coussin) a été traversé, l'OB est invalidé définitivement
      if(estAchat ? (bougies[k].low <= slInitial) : (bougies[k].high >= slInitial))
        {
         MarquerOBTraite(ob.tempsOB);
         return;
        }

      if(!estTouche)
        {
         if(estAchat ? (bougies[k].low <= entreeZone) : (bougies[k].high >= entreeZone))
           {
            estTouche = true;
            indexTouche = k;
           }
         else
           {
            if(estAchat && bougies[k].high > tpBOS) tpBOS = bougies[k].high;
            if(!estAchat && bougies[k].low < tpBOS) tpBOS = bougies[k].low;
           }
        }
      else
        {
         // Après le contact, si le TP BOS a déjà été atteint avant notre entrée, le mouvement est passé
         if(estAchat ? (bougies[k].high >= tpBOS) : (bougies[k].low <= tpBOS))
           {
            MarquerOBTraite(ob.tempsOB);
            return;
           }
        }
     }

   // Vérification zone Fibonacci (Hors zone Premium < 50 %)
   if(InpRejeterZonePremium)
     {
      double profFibo = CalculerProfondeurFiboPourcent(estAchat, vague.prixOrigine, tpBOS, entreeZone);
      if(profFibo < 50.0)
         return;
     }

   // Cas A : OB pas encore touché
   if(!estTouche)
     {
      int ageDepuisBOS = idxDerniereCloture - vague.indexCassure + 1;
      if(g_delaiExpirationEffectif > 0 && ageDepuisBOS > g_delaiExpirationEffectif)
        {
         MarquerOBTraite(ob.tempsOB);
         return;
        }

      if(InpAfficherVisuels)
         TracerBoiteOB(ob, vague.direction, slInitial, tpBOS, bougies[idxDerniereCloture].time);

      // En mode survie = 0 (ex: M15), on met l'OB sous surveillance en direct sur chaque tick
      if(g_bougiesSurvieEffectif == 0)
        {
         if(ageDepuisBOS >= g_delaiMaturationEffectif)
           {
            int n = ArraySize(g_obsEnAttente);
            ArrayResize(g_obsEnAttente, n + 1, 16);
            g_obsEnAttente[n].tempsOB         = ob.tempsOB;
            g_obsEnAttente[n].direction       = vague.direction;
            g_obsEnAttente[n].prixEntreeCible = entreeZone;
            g_obsEnAttente[n].slInitial       = slInitial;
            g_obsEnAttente[n].tpInitial       = tpBOS;
            g_obsEnAttente[n].borneBasZone    = borneBasZone;
            g_obsEnAttente[n].borneHautZone   = borneHautZone;
           }
        }
      return;
     }

   // Cas B : OB déjà touché -> vérification de la fenêtre [maturation min .. expiration max]
   int dureeMaturation = indexTouche - vague.indexCassure;
   if(dureeMaturation < g_delaiMaturationEffectif ||
      (g_delaiExpirationEffectif > 0 && dureeMaturation > g_delaiExpirationEffectif))
     {
      MarquerOBTraite(ob.tempsOB);
      return;
     }

   // Si mode survie = 0 et déjà touché sur une bougie passée, trop tard pour entrer
   if(g_bougiesSurvieEffectif == 0)
     {
      MarquerOBTraite(ob.tempsOB);
      return;
     }

   // Si on est encore dans la fenêtre de survie, on attend la clôture de (indexTouche + survie)
   int indexEntreeAttendu = indexTouche + g_bougiesSurvieEffectif;
   if(idxDerniereCloture < indexEntreeAttendu)
     {
      if(InpAfficherVisuels)
         TracerBoiteOB(ob, vague.direction, slInitial, tpBOS, bougies[idxDerniereCloture].time);
      return;
     }

   // Si la fenêtre de survie est déjà dépassée depuis plus d'une bougie, on ne rentre pas en retard
   if(idxDerniereCloture > indexEntreeAttendu)
     {
      MarquerOBTraite(ob.tempsOB);
      return;
     }

   // ICI : la bougie (indexTouche + survie) VIENT TOUT JUSTE de clôturer -> décision d'entrée !
   int cloturesDansOBSurvie = 0;
   for(int k = indexTouche; k <= indexEntreeAttendu; k++)
     {
      if(bougies[k].close >= borneBasZone && bougies[k].close <= borneHautZone)
         cloturesDansOBSurvie++;
     }

   if(InpRejeterEnlisementAvant && cloturesDansOBSurvie > InpMaxCloturesDansOBAvant)
     {
      Print("🚫 [Anti-Enlisement Avant] OB ignoré (", cloturesDansOBSurvie,
            " clôtures dans la zone > max ", InpMaxCloturesDansOBAvant, ")");
      MarquerOBTraite(ob.tempsOB);
      return;
     }

   // Ouverture du trade au prix marché courant (Ask en achat, Bid en vente)
   if(OuvrirPosition(ob.tempsOB, vague.direction, slInitial, tpBOS, borneBasZone, borneHautZone, cloturesDansOBSurvie))
     {
      if(InpAfficherVisuels)
         TracerBoiteOB(ob, vague.direction, slInitial, tpBOS, bougies[idxDerniereCloture].time);
     }
   MarquerOBTraite(ob.tempsOB);
  }

// ─── Entrée directe sur tick (quand Survie = 0, ex: M15 auto) ──────

void VerifierEntreesDirectesSurTick()
  {
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(ask <= 0 || bid <= 0) return;

   for(int i = ArraySize(g_obsEnAttente) - 1; i >= 0; i--)
     {
      AttenteEntreeDirecte item = g_obsEnAttente[i];
      if(EstOBDejaTraite(item.tempsOB)) continue;

      bool estAchat = (item.direction == 1);
      bool slCasse  = estAchat ? (bid <= item.slInitial) : (ask >= item.slInitial);
      if(slCasse)
        {
         MarquerOBTraite(item.tempsOB);
         continue;
        }

      bool toucheZone = estAchat ? (ask <= item.prixEntreeCible) : (bid >= item.prixEntreeCible);
      if(toucheZone)
        {
         OuvrirPosition(item.tempsOB, item.direction, item.slInitial, item.tpInitial,
                        item.borneBasZone, item.borneHautZone, 0);
         MarquerOBTraite(item.tempsOB);
        }
     }
  }

// ─── Exécution de l'ordre et calcul de lot par % de risque ─────────

bool OuvrirPosition(datetime tempsOB, int direction, double slBrut, double tpBrut,
                    double borneBasZone, double borneHautZone, int cloturesInitiales)
  {
   if(CompterPositionsOuvertesEA() >= InpMaxPositionsSimultanees)
     {
      Print("⚠️ [Limite positions] Max ", InpMaxPositionsSimultanees, " atteint, signal ignoré.");
      return false;
     }

   bool estAchat = (direction == 1);
   double prixEntree = estAchat ? SymbolInfoDouble(_Symbol, SYMBOL_ASK) : SymbolInfoDouble(_Symbol, SYMBOL_BID);
   if(prixEntree <= 0) return false;

   double sl = NormalizeDouble(slBrut, _Digits);
   double tp = NormalizeDouble(tpBrut, _Digits);

   // Vérification géométrique et ratio Gain/Risque (R:R)
   double risque = estAchat ? (prixEntree - sl) : (sl - prixEntree);
   double gain   = estAchat ? (tp - prixEntree) : (prixEntree - tp);
   if(risque <= _Point || gain <= _Point) return false;

   double ratioRR = gain / risque;
   if(ratioRR < InpRatioRRMinimum || ratioRR > InpRatioRRMaximum)
     {
      Print("⚠️ [Filtre R:R] Signal écarté : R:R=", DoubleToString(ratioRR, 2),
            " hors plage [", DoubleToString(InpRatioRRMinimum, 1), "..", DoubleToString(InpRatioRRMaximum, 1), "]");
      return false;
     }

   // Vérification de la distance minimale imposée par le broker (Stops Level)
   double minDistance = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;
   if(risque <= minDistance || gain <= minDistance)
     {
      Print("⚠️ [Broker StopsLevel] Distance SL ou TP trop proche du prix actuel.");
      return false;
     }

   double lot = CalculerTailleLot(risque);
   if(lot <= 0.0) return false;

   string commentaire = "OBV2_RR" + DoubleToString(ratioRR, 1);
   bool ok = estAchat
             ? g_trade.Buy(lot, _Symbol, 0.0, sl, tp, commentaire)
             : g_trade.Sell(lot, _Symbol, 0.0, sl, tp, commentaire);

   if(!ok)
     {
      Print("❌ [Erreur Ordre] Échec ouverture : ", g_trade.ResultRetcodeDescription());
      return false;
     }

   ulong ticket = g_trade.ResultOrder();
   // Sécurité broker (Hedging / Netting) : s'assure d'enregistrer le vrai ticket de position MT5
   if(!PositionSelectByTicket(ticket))
     {
      ulong ticketTrouve = 0;
      long tempsMaxMsc = -1;
      for(int i = PositionsTotal() - 1; i >= 0; i--)
        {
         ulong t = PositionGetTicket(i);
         if(t == 0) continue;
         if(PositionGetString(POSITION_SYMBOL) == _Symbol &&
            (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
           {
            long tMsc = PositionGetInteger(POSITION_TIME_MSC);
            if(tMsc > tempsMaxMsc)
              {
               tempsMaxMsc = tMsc;
               ticketTrouve = t;
              }
           }
        }
      if(ticketTrouve > 0) ticket = ticketTrouve;
     }
   double prixExec = g_trade.ResultPrice();
   if(prixExec <= 0) prixExec = prixEntree;

   // Enregistrement de la position dans le suivi tactique Pendant la Guerre
   int n = ArraySize(g_positionsSuivies);
   ArrayResize(g_positionsSuivies, n + 1, 16);
   g_positionsSuivies[n].ticket                 = ticket;
   g_positionsSuivies[n].tempsOB                = tempsOB;
   g_positionsSuivies[n].direction              = direction;
   g_positionsSuivies[n].prixEntree             = prixExec;
   g_positionsSuivies[n].slInitial              = sl;
   g_positionsSuivies[n].tpInitial              = tp;
   g_positionsSuivies[n].risqueInitial          = MathAbs(prixExec - sl);
   g_positionsSuivies[n].borneBasZone           = borneBasZone;
   g_positionsSuivies[n].borneHautZone          = borneHautZone;
   g_positionsSuivies[n].prixBreakeven65        = estAchat
                                                  ? (prixExec + 0.65 * (tp - prixExec))
                                                  : (prixExec - 0.65 * (prixExec - tp));
   g_positionsSuivies[n].prixSlMoitie           = estAchat
                                                  ? (prixExec - 0.50 * MathAbs(prixExec - sl))
                                                  : (prixExec + 0.50 * MathAbs(prixExec - sl));
   g_positionsSuivies[n].cloturesDansOBCumulees = cloturesInitiales;
   g_positionsSuivies[n].bougiesEcoulees        = 0;
   g_positionsSuivies[n].estBreakeven           = false;
   g_positionsSuivies[n].estSlReduit            = false;

   Print("✅ [Trade Ouvert] ", (estAchat ? "ACHAT" : "VENTE"),
         " | Lot=", DoubleToString(lot, 2),
         " | Entrée=", DoubleToString(prixExec, _Digits),
         " | SL=", DoubleToString(sl, _Digits),
         " | TP=", DoubleToString(tp, _Digits),
         " | R:R=", DoubleToString(ratioRR, 2));
   return true;
  }

double CalculerTailleLot(double distanceSL)
  {
   double lotMin  = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MIN);
   double lotMax  = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_MAX);
   double lotStep = SymbolInfoDouble(_Symbol, SYMBOL_VOLUME_STEP);
   if(lotStep <= 0.0) lotStep = 0.01;

   double lotBrut = InpLotFixe;
   if(InpModeLot == MODE_LOT_RISQUE_POURCENT)
     {
      double balance   = AccountInfoDouble(ACCOUNT_BALANCE);
      double risqueEur = balance * (InpRisquePourcent / 100.0);
      double tickSize  = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_SIZE);
      double tickValue = SymbolInfoDouble(_Symbol, SYMBOL_TRADE_TICK_VALUE);

      if(tickSize <= 0.0 || tickValue <= 0.0 || distanceSL <= 0.0)
         return lotMin;

      double perteParLot = (distanceSL / tickSize) * tickValue;
      if(perteParLot <= 0.0) return lotMin;

      lotBrut = risqueEur / perteParLot;
     }

   double lotArrondi = MathFloor(lotBrut / lotStep) * lotStep;
   if(lotArrondi < lotMin) lotArrondi = lotMin;
   if(lotArrondi > lotMax) lotArrondi = lotMax;
   return NormalizeDouble(lotArrondi, 2);
  }

// ─── Gestion Pendant la Guerre : Breakeven 65 % sur tick ───────────

void VerifierBreakevenSurTick()
  {
   if(!InpActiverBreakeven65) return;

   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double minDistance = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;

   for(int i = 0; i < ArraySize(g_positionsSuivies); i++)
     {
      if(g_positionsSuivies[i].estBreakeven) continue;
      if(!PositionSelectByTicket(g_positionsSuivies[i].ticket)) continue;

      bool estAchat = (g_positionsSuivies[i].direction == 1);
      bool seuilAtteint = estAchat
                          ? (bid >= g_positionsSuivies[i].prixBreakeven65)
                          : (ask <= g_positionsSuivies[i].prixBreakeven65);

      if(!seuilAtteint) continue;

      double nouveauSL = NormalizeDouble(g_positionsSuivies[i].prixEntree, _Digits);
      double distanceOK = estAchat ? (bid - nouveauSL) : (nouveauSL - ask);
      if(distanceOK <= minDistance) continue;

      if(g_trade.PositionModify(g_positionsSuivies[i].ticket, nouveauSL, g_positionsSuivies[i].tpInitial))
        {
         g_positionsSuivies[i].estBreakeven = true;
         Print("🛡️ [Breakeven 65 %] Ticket #", g_positionsSuivies[i].ticket,
               " sécurisé à ", DoubleToString(nouveauSL, _Digits));
        }
     }
  }

// ─── Gestion Pendant la Guerre : Enlisement 6b, CHoCH, SL -0.5R ────

void GererPositionsSurCloture(const MqlRates &bougieCloturee, int directionChochDerniereBougie)
  {
   double bid = SymbolInfoDouble(_Symbol, SYMBOL_BID);
   double ask = SymbolInfoDouble(_Symbol, SYMBOL_ASK);
   double minDistance = (double)SymbolInfoInteger(_Symbol, SYMBOL_TRADE_STOPS_LEVEL) * _Point;

   for(int i = ArraySize(g_positionsSuivies) - 1; i >= 0; i--)
     {
      if(!PositionSelectByTicket(g_positionsSuivies[i].ticket)) continue;

      g_positionsSuivies[i].bougiesEcoulees++;
      bool estAchat = (g_positionsSuivies[i].direction == 1);

      // Compte les clôtures à l'intérieur de la zone OB (+ coussin)
      if(bougieCloturee.close >= g_positionsSuivies[i].borneBasZone &&
         bougieCloturee.close <= g_positionsSuivies[i].borneHautZone)
        {
         g_positionsSuivies[i].cloturesDansOBCumulees++;
        }

      // 1️⃣ Règle anti-enlisement Pendant la Guerre (défaut : 6 bougies H4 clôturées dans l'OB avant BE)
      if(g_maxCloturesEnlisementEff > 0 &&
         !g_positionsSuivies[i].estBreakeven &&
         g_positionsSuivies[i].cloturesDansOBCumulees >= g_maxCloturesEnlisementEff)
        {
         Print("⏱️ [Sortie Enlisement OB] Ticket #", g_positionsSuivies[i].ticket,
               " fermé après ", g_positionsSuivies[i].cloturesDansOBCumulees, " clôtures dans l'OB.");
         g_trade.PositionClose(g_positionsSuivies[i].ticket);
         continue;
        }

      // 2️⃣ Sortie optionnelle sur CHoCH inverse (désactivée par défaut)
      if(InpSortirSurChochInverse && directionChochDerniereBougie == -g_positionsSuivies[i].direction)
        {
         Print("🔄 [Sortie CHoCH Inverse] Ticket #", g_positionsSuivies[i].ticket, " fermé.");
         g_trade.PositionClose(g_positionsSuivies[i].ticket);
         continue;
        }

      // 3️⃣ Réduction du Stop Loss à -0.5R après N bougies sans Breakeven
      if(g_bougiesReductionSLEff > 0 &&
         !g_positionsSuivies[i].estBreakeven &&
         !g_positionsSuivies[i].estSlReduit &&
         g_positionsSuivies[i].bougiesEcoulees >= g_bougiesReductionSLEff)
        {
         double slMoitie = NormalizeDouble(g_positionsSuivies[i].prixSlMoitie, _Digits);
         bool clotureFavorable = estAchat
                                 ? (bougieCloturee.close > slMoitie)
                                 : (bougieCloturee.close < slMoitie);
         double distanceOK = estAchat ? (bid - slMoitie) : (slMoitie - ask);

         if(clotureFavorable && distanceOK > minDistance)
           {
            if(g_trade.PositionModify(g_positionsSuivies[i].ticket, slMoitie, g_positionsSuivies[i].tpInitial))
              {
               g_positionsSuivies[i].estSlReduit = true;
               Print("⚔️ [SL Réduit -0.5R] Ticket #", g_positionsSuivies[i].ticket,
                     " déplacé à ", DoubleToString(slMoitie, _Digits));
              }
           }
        }
     }
  }

// ─── Utilitaires simples ───────────────────────────────────────────

double CalculerProfondeurFiboPourcent(bool estAchat, double prixOrigine, double prixObjectif, double prixEntree)
  {
   double amplitude = estAchat ? (prixObjectif - prixOrigine) : (prixOrigine - prixObjectif);
   if(amplitude <= 1e-9) return 100.0;
   double pct = ((estAchat ? (prixObjectif - prixEntree) : (prixEntree - prixObjectif)) / amplitude) * 100.0;
   return MathMax(0.0, MathMin(100.0, pct));
  }

bool CorrespondAuFiltreVague(int numeroVague)
  {
   if(InpFiltreVague == FILTRE_VAGUE_2)       return (numeroVague == 2);
   if(InpFiltreVague == FILTRE_VAGUE_1)       return (numeroVague == 1);
   if(InpFiltreVague == FILTRE_VAGUES_1_ET_2) return (numeroVague == 1 || numeroVague == 2);
   if(InpFiltreVague == FILTRE_VAGUE_3_PLUS)  return (numeroVague >= 3);
   return true;
  }

bool EstOBDejaTraite(datetime tempsOB)
  {
   for(int i = ArraySize(g_obsDejaTraites) - 1; i >= 0; i--)
     {
      if(g_obsDejaTraites[i] == tempsOB) return true;
     }
   return false;
  }

void MarquerOBTraite(datetime tempsOB)
  {
   if(EstOBDejaTraite(tempsOB)) return;
   int n = ArraySize(g_obsDejaTraites);
   // Garde les 500 derniers OB en mémoire pour limiter la RAM sur de très longs backtests
   if(n >= 500)
     {
      for(int i = 1; i < n; i++) g_obsDejaTraites[i - 1] = g_obsDejaTraites[i];
      g_obsDejaTraites[n - 1] = tempsOB;
      return;
     }
   ArrayResize(g_obsDejaTraites, n + 1, 64);
   g_obsDejaTraites[n] = tempsOB;
  }

int CompterPositionsOuvertesEA()
  {
   int nb = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
     {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) == _Symbol &&
         (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
        {
         nb++;
        }
     }
   return nb;
  }

void NettoyerPositionsFermees()
  {
   for(int i = ArraySize(g_positionsSuivies) - 1; i >= 0; i--)
     {
      if(!PositionSelectByTicket(g_positionsSuivies[i].ticket))
        {
         int dernier = ArraySize(g_positionsSuivies) - 1;
         if(i != dernier)
            g_positionsSuivies[i] = g_positionsSuivies[dernier];
         ArrayResize(g_positionsSuivies, dernier);
        }
     }
  }

// ─── Affichage graphique (utile en backtest visuel MT5) ────────────

void TracerBoiteOB(const OrderBlockCandidat &ob, int direction, double slInitial, double tpBOS, datetime tempsFin)
  {
   string nomBox = g_prefixeObjets + "BOX_" + IntegerToString((long)ob.tempsOB);
   color couleur = (direction == 1) ? clrMediumSeaGreen : clrCrimson;

   if(ObjectFind(0, nomBox) < 0)
     {
      ObjectCreate(0, nomBox, OBJ_RECTANGLE, 0, ob.tempsOB, ob.haut, tempsFin, ob.bas);
      ObjectSetInteger(0, nomBox, OBJPROP_COLOR, couleur);
      ObjectSetInteger(0, nomBox, OBJPROP_FILL, true);
      ObjectSetInteger(0, nomBox, OBJPROP_BACK, true);
      ObjectSetInteger(0, nomBox, OBJPROP_STYLE, STYLE_SOLID);
     }
   else
     {
      ObjectSetInteger(0, nomBox, OBJPROP_TIME, 1, tempsFin);
     }

   // Ligne du Stop Loss avec coussin (+10 %)
   string nomSL = g_prefixeObjets + "SL_" + IntegerToString((long)ob.tempsOB);
   if(ObjectFind(0, nomSL) < 0)
     {
      ObjectCreate(0, nomSL, OBJ_TREND, 0, ob.tempsOB, slInitial, tempsFin, slInitial);
      ObjectSetInteger(0, nomSL, OBJPROP_COLOR, clrRed);
      ObjectSetInteger(0, nomSL, OBJPROP_STYLE, STYLE_DASH);
      ObjectSetInteger(0, nomSL, OBJPROP_RAY_RIGHT, false);
     }
   else
     {
      ObjectSetInteger(0, nomSL, OBJPROP_TIME, 1, tempsFin);
     }

   // Ligne de l'objectif TP BOS
   string nomTP = g_prefixeObjets + "TP_" + IntegerToString((long)ob.tempsOB);
   if(ObjectFind(0, nomTP) < 0)
     {
      ObjectCreate(0, nomTP, OBJ_TREND, 0, ob.tempsOB, tpBOS, tempsFin, tpBOS);
      ObjectSetInteger(0, nomTP, OBJPROP_COLOR, clrDodgerBlue);
      ObjectSetInteger(0, nomTP, OBJPROP_STYLE, STYLE_DOT);
      ObjectSetInteger(0, nomTP, OBJPROP_RAY_RIGHT, false);
     }
   else
     {
      ObjectSetInteger(0, nomTP, OBJPROP_TIME, 1, tempsFin);
      ObjectSetDouble(0, nomTP, OBJPROP_PRICE, 0, tpBOS);
      ObjectSetDouble(0, nomTP, OBJPROP_PRICE, 1, tpBOS);
     }
  }

void AfficherInfosGraphique(int nbVagues)
  {
   string texte = "=== EA Order Blocks Protégés par Vague (v2.30) ===\n";
   texte += "UT: " + EnumToString(_Period) +
            " | Fenêtre: " + IntegerToString(g_delaiMaturationEffectif) + ".." +
            (g_delaiExpirationEffectif > 0 ? IntegerToString(g_delaiExpirationEffectif) + "b" : "illim.") +
            " | Survie: " + IntegerToString(g_bougiesSurvieEffectif) + "b" +
            " | Coussin SL: +" + DoubleToString(InpMargeStopLossPourcent, 0) + "%\n";
   texte += "Vagues détectées: " + IntegerToString(nbVagues) +
            " | Positions ouvertes: " + IntegerToString(CompterPositionsOuvertesEA()) + "\n";

   for(int i = 0; i < ArraySize(g_positionsSuivies); i++)
     {
      texte += "  • Ticket #" + IntegerToString((long)g_positionsSuivies[i].ticket) +
               " | Bougies: " + IntegerToString(g_positionsSuivies[i].bougiesEcoulees) +
               " | Clôtures OB: " + IntegerToString(g_positionsSuivies[i].cloturesDansOBCumulees) +
               " | BE 65%: " + (g_positionsSuivies[i].estBreakeven ? "OUI" : "NON") + "\n";
     }
   Comment(texte);
  }
//+------------------------------------------------------------------+
