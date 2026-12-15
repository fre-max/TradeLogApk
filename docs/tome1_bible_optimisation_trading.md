# La Bible de l'Optimisation en Trading Quantitatif

> **Objectif de ce guide :** servir de référence permanente avant toute modification d'une stratégie ou d'un bot.  
> En backtest, il est **très facile** de fabriquer une courbe qui monte à 45° sur le passé — et **très difficile** d'en obtenir une qui continue de gagner en réel. Ce document recense les **8 dérives mortelles** (illustrées par des exemples réels de nos propres études) et le **protocole rigoureux en 7 étapes** pour optimiser sans jamais se mentir.

---

## PARTIE 1 — Les 8 dérives mortelles de l'optimisation

---

### Dérive #1 — Le Piège de l'Ordre des Filtres *(Dépendance au chemin & Biais d'optimisation gloutonne)*

> **C'est l'intuition exacte que tu as eue.** En recherche quantitative et en apprentissage automatique (*Machine Learning*), ce phénomène porte trois noms complémentaires :
> 1. **Dépendance au chemin** (*Path Dependence* / *Order Sensitivity*),
> 2. **Biais de sélection gloutonne séquentielle** (*Greedy Sequential Selection Bias*),
> 3. **Interaction et masquage entre filtres** (*Feature Interaction* & *Confounding*).

#### Pourquoi c'est un piège redoutable (ton exemple chiffré)
Imagine une stratégie de base qui produit **500 trades** avec **30 % de taux de réussite** (`150 gagnants`, `350 perdants`).  
Tu testes deux filtres potentiels :
- **Filtre A (`MM 50`)** : retire `200` trades (`155 perdants`, mais aussi `45 gagnants` !).
- **Filtre B (ex : `Volume / Rejet`)** : retire seulement `50` trades (`50 perdants`, `0 gagnant` !), ou nettoie exactement les mêmes perdants que la `MM 50` **sans toucher aux bons trades**.

Si tu optimises **filtre par filtre dans le mauvais ordre** :

```mermaid
flowchart TD
    Base["Base brute : 500 trades (WR 30 %)"] --> Chemin1["Chemin 1 : Filtre A (MM50) d'abord"]
    Base --> Chemin2["Chemin 2 : Filtre B d'abord"]
    Chemin1 --> R1["Reste 300 trades (WR 35 %) — 45 bons trades déjà détruits !"]
    R1 --> R1b["Puis Filtre B : reste 200 trades (WR 38 %)"]
    Chemin2 --> R2["Reste 450 trades (WR 45 %) — presque tous les bons trades gardés !"]
    R2 --> R2b["On teste ensuite MM50 : inutile ou nuisible, on ne l'ajoute pas !"]
```

**Ce qui s'est passé :**
- En choisissant localement le premier filtre que tu as eu l'idée de tester (`MM 50`), tu as **déjà détruit de la matière utile** et réduit ton univers avant même que le Filtre B puisse s'exprimer.
- Tu t'es enfermé dans un **maximum local** (une solution médiocre à 2 filtres et 200 trades) au lieu d'atteindre le **maximum global** (une solution bien plus simple à 1 seul filtre et 450 trades !).
- En plus, si tu empiles 4 ou 5 filtres dans cet ordre séquentiel, **chaque filtre suivant est jugé sur un échantillon mutilé**, ce qui fausse totalement son utilité réelle.

#### Comment éviter totalement cette dérive
1. **Toujours faire d'abord un tableau univarié à plat** : tester chaque filtre **SEUL** sur la base brute (`500 trades`), jamais les uns après les autres au hasard. Pour chaque filtre, mesurer à la fois le **gain de qualité** (Facteur de profit / Espérance) **et le coût en nombre de trades** (rendement par trade sacrifié).
2. **Pratiquer l'élimination par retrait (*Leave-One-Out / Backward Elimination*)** : une fois qu'on a retenu 2 ou 3 filtres candidats ensemble, **on retire chaque filtre un par un** pour vérifier : *« Est-ce que la stratégie perd vraiment quelque chose si j'enlève la MM50 maintenant que le Filtre B est là ? »* Si non ➔ **on supprime la MM50**.
3. **Exiger des filtres orthogonaux (indépendants)** : ne jamais combiner deux filtres qui mesurent la même chose (ex: `EMA 200` + `EMA 50` + `ADX`), mais plutôt des dimensions réellement différentes (ex: **1 filtre Macro** + **1 déclencheur Timing prix** + **1 règle de gestion pendant le trade**).

---

### Dérive #2 — Le Sur-ajustement *(Overfitting)*

#### Le principe
À force d'ajouter des règles et d'ajuster des chiffres précis (`18 bougies`, `6 clôtures`, `2 bougies de survie`) pour corriger les pertes visibles sur son jeu de test, la stratégie finit par **mémoriser le bruit du passé** au lieu de capturer une vraie loi du marché.

#### Notre preuve réelle vécue ensemble
- `SMC Vague 2 v2.4.0` calibré sur `EURUSD`, `GBPUSD`, `USDJPY` : **`PF 3.33` (`+133.6R`)** sur ces 3 paires.
- Testé tel quel sur **14 nouvelles paires jamais vues** : **`PF 0.56` (`-135.3R`, 12 paires perdantes sur 14)** — alors que la base brute sans filtres empilés restait positive (`+152.3R` sur 3 023 trades).

#### Règle de défense
- **Plus une règle est simple et peu paramétrée, mieux elle survit dans le futur.**
- Maximum **2 à 3 filtres** au total. Si une règle nécessite un nombre magique précis (`17` marche, mais `14` et `20` s'effondrent), **c'est du sur-ajustement** : un vrai avantage forme un **plateau stable** autour du réglage.

---

### Dérive #3 — L'Érosion de l'échantillon *(Sample Size Erosion)*

#### Le principe
Passer de `500` trades à `300`, puis `120`, puis `35` trades donne souvent l'impression d'un « superbe Winrate » uniquement parce que **sur 35 trades, la variance statistique est énorme** (5 trades qui changent de camp font bouger le Winrate de 14 points !).

#### Règle de défense
- **Ne jamais valider un filtre qui laisse moins de `150 à 200` trades** sur la période de test (et idéalement `>= 300` trades en D1/H4 multi-paires).
- Toujours regarder le **Score de confiance (Z-score)** : à avantage égal, diviser le nombre de trades par 4 divise la certitude statistique par 2.

---

### Dérive #4 — L'Illusion du Grand Winrate Mécanique *(Asymétrie SL / TP)*

#### Le principe
On peut obtenir **80 % ou 90 % de Winrate en 5 secondes** sur n'importe quelle stratégie aléatoire : il suffit de placer le Stop Loss 4× ou 9× plus loin que le Take Profit !

#### Notre preuve réelle vécue ensemble
- `Connors RSI(2) + EMA 200` sur 17 paires (5 019 trades) affichait **71.9 % de Winrate** avec un Stop Loss médian de `180.5 pips` et un Take Profit médian de `71.1 pips`.
- Or la probabilité du **pur hasard** avec ce ratio est déjà de :
  $$\frac{180.5}{180.5 + 71.1} = 71.7\ \%$$
- Résultat réel : **Facteur de profit net = `1.01`** (zéro avantage global).

#### Règle de défense
- **Ne jamais juger un Winrate seul.** Toujours comparer le Winrate réel au **seuil exact du hasard** (`SL / (SL + TP)`), et juger ensemble : **Écart au hasard (`Δ WR`) + Facteur de profit net + Espérance nette en R**.

---

### Dérive #5 — L'Oubli des Frais Courtier *(Spread, Commission, Slippage, Swap)*

#### Le principe
Un backtest sans frais favorise mécaniquement les **petites unités de temps** et les **Stop Loss microscopiques**, qui explosent en réel dès que le spread est déduit.

#### Notre preuve réelle vécue ensemble
- Sur `M15` (Stop Loss médian `7 pips`), un spread normal de `1 pip` retire **`0.14R` à chaque trade** — assez pour effacer totalement une espérance brute de `+0.13R`.
- Sur `H4` (Stop Loss médian `47–85 pips`), le même `1 pip` ne coûte que **`0.01R` à `0.02R`**.

#### Règle de défense
- **Toujours inclure dès le premier test** un spread réaliste par paire (`1.0p` majeures, `1.5p–2.0p` croisées) — ce que notre application fait désormais automatiquement dans `brokerFees.ts`.

---

### Dérive #6 — La Fuite du Futur & les Données Sales *(Look-Ahead Bias & Bad Ticks)*

#### Le principe
Deux erreurs techniques silencieuses peuvent inventer des performances irréelles :
1. **Fuite du futur** : utiliser une information à la clôture du jour `J` pour entrer à l'ouverture du jour `J`, ou détecter un pivot avant que ses `N` bougies de droite soient clôturées.
2. **Prix aberrants dans l'historique** : une seule bougie corrompue (`EURUSD high = 1965` en 2001 dans HistData !) nous a brièvement fabriqué **`+2 700R` fantômes** sur un stop suiveur !

#### Règle de défense
- Vérifier systématiquement les résultats **par tranche de 5 ans** (un gain absurde concentré sur 1 période trahit immédiatement un bug ou une bougie corrompue).
- Pour tout signal macro quotidien, tester impérativement l'entrée à **l'ouverture du lendemain (`Open J+1`)** et même avec **1 jour de retard complet (`LAG +1j`)**.
- Quand une même bougie touche SL et TP, appliquer soit le **départage M1**, soit la **priorité stricte au Stop Loss**.

---

### Dérive #7 — Le Torturage de Données *(Data Snooping / Multiple Testing)*

#### Le principe
Si tu testes **100 combinaisons de paramètres** sur un marché totalement aléatoire, les lois de probabilité garantissent qu'environ **5 d'entre elles** afficheront un « avantage prouvé à 95 % (`Z > 1.96`) » **par pur hasard**. Si tu choisis la meilleure des 100 sans contrôle, tu viens de choisir le ticket de loto gagnant d'hier.

#### Règle de défense
- **Formuler une hypothèse économique AVANT de lancer le test** (*pourquoi cette règle a-t-elle un sens sur le marché ?*). Ne pas lancer une grille aveugle de 500 combinaisons d'indicateurs.
- **Validation Hors-Échantillon stricte (Out-of-Sample)** : garder un bloc d'années récentes (ex : **`2019–2025`**) ou un groupe de paires totalement séparé pour juger si l'idée survit vraiment hors de la zone de calibrage.

---

### Dérive #8 — L'Oubli du Risque Corrélé en Portefeuille

#### Le principe
Prendre `1 %` de risque sur `EURUSD`, `GBPUSD`, `AUDUSD`, `USDJPY`, `USDCAD` et `USDCHF` le même jour d'un choc Dollar **ne revient pas à risquer `1 %`** — cela revient à risquer **`6 %` sur un seul pari Dollar**.

#### Notre preuve réelle vécue ensemble
- Sur Bot 1, plafonner le budget à **`1.0R max` par événement macro** a divisé le Drawdown hors-échantillon (`2019–2025`) par **3** (de `55.9R` à **`18.3R`**) sans détruire le Facteur de profit.

---

## PARTIE 2 — Le Bon Chemin : Protocole d'Optimisation en 7 Étapes

Voici la **checklist obligatoire** à suivre pour toute optimisation (à commencer par **Bot 1**) :

```mermaid
flowchart LR
    E1["1. Hypothèse claire"] --> E2["2. Séparation Calibrage / OOS"]
    E2 --> E3["3. Groupes de paires homogènes"]
    E3 --> E4["4. Tests univariés à plat"]
    E4 --> E5["5. Retrait un par un (LOO)"]
    E5 --> E6["6. Test de plateau (±20 %)"]
    E6 --> E7["7. Examen final OOS + Frais"]
```

1. **Étape 1 — Une hypothèse logique avant le code** : expliquer en 1 phrase *pourquoi* la règle devrait fonctionner dans la vraie vie (ex : *« si le prix a vraiment sur-réagi le jour du choc US 2Y, la correction sera plus fiable »*).
2. **Étape 2 — Verrouiller le découpage temporel avant de toucher aux paramètres** :
   - **Calibrage (`2000–2018`)** pour comparer les idées.
   - **Hors-échantillon (`2019–2025`)** pour l'examen final. **Toute règle qui améliore `2000–2018` mais dégrade `2019–2025` est immédiatement rejetée.**
3. **Étape 3 — Séparer les univers qui n'obéissent pas aux mêmes lois** : ne jamais mélanger des actifs aux comportements opposés dans le même réglage (ex : **Groupe Majeures USD** vs **Groupe Risk-On / JPY**).
4. **Étape 4 — Tester chaque candidat SEUL sur la base brute (anti-piège d'ordre des filtres)** : classer tous les filtres « Préparation de la guerre » puis « Pendant la guerre » individuellement en regardant : `PF Net`, `Drawdown`, `Gain / DD`, `Nombre de trades conservés`.
5. **Étape 5 — Combinaison courte (max 2–3 règles orthogonales) + Test par retrait (*Leave-One-Out*)** : ne conserver chaque règle que si sa suppression dégrade clairement la performance sur **les deux périodes** (Calibrage ET Hors-échantillon).
6. **Étape 6 — Test de sensibilité (vérifier le plateau)** : faire varier chaque paramètre de `±20 %` (ex : Breakeven à `55 %`, `65 %`, `75 %`). Si seul `65 %` marche et que `55 %` et `75 %` s'écroulent ➔ **rejeter la règle**.
7. **Étape 7 — Audit complet réaliste** : spreads réels inclus, budget de risque par événement macro, courbe annuelle année par année, et simulation sur compte réel (`10 000 $`, `CAGR`, `Max Drawdown %`).

---

## PARTIE 3 — Feuille de route d'optimisation propre pour Bot 1

En appliquant strictement cette Bible (et ta très bonne idée de **scinder les 2 groupes de paires**), voici les candidats sains que nous allons tester **individuellement à plat** (sans piège d'ordre !) sur **Calibrage `2000–2018` vs Hors-Échantillon `2019–2025`** :

### Séparation en 2 Groupes Homogènes
- **Groupe 1 — Paires Majeures USD** (`EURUSD`, `GBPUSD`, `USDJPY`, `AUDUSD`, `USDCAD`, `USDCHF`) ➔ Moteurs `US 2Y Fade` + `Écart 2Y EUR-US`.
- **Groupe 2 — Paires Risk-On / Refuge** (`AUDJPY`, `EURJPY`, `GBPJPY`, `CADJPY`, `AUDUSD`, `NZDUSD`) ➔ Moteur `VIX Panique`.

### A. Préparation de la Guerre *(Avant d'entrer en position)*
| # | Hypothèse économique (POURQUOI) | Règle simple à tester séparément |
|---|---|---|
| **P1** | **Excès prix confirmé (Groupe 1)** : pour jouer un contre-pied après choc `US 2Y`, il faut que la paire ait réellement sur-réagi dans le sens du Dollar le jour du choc. | Exiger que la bougie D1 du jour du choc clôture dans le sens du choc `US 2Y` (amplitude `>= 0.5 × ATR`). |
| **P2** | **Régime VIX sain (Groupe 2)** : une panique naissante (`VIX` partant de bas `< 22`) crée un vrai débouclage ; une panique déjà extrême (`VIX > 35`) provoque des rebonds violents. | Tester un plafond sur le niveau initial du VIX (ex : `VIX veille < 25` ou `< 30`). |
| **P3** | **Fenêtre de fraîcheur Étage 2** : un choc macro perd de son énergie après 48–72 heures. | Comparer fenêtre de recherche H4 : `1 jour (6b)` vs `2 jours (12b)` vs `3 jours (18b)` vs `5 jours (30b)`. |
| **P4** | **Qualité du déclencheur SMC Étage 2** : comparer 3 entrées propres en H4. | `Mini-BOS 3b` (actuel) vs `Mini-BOS 2b` vs `Sweep + Réintégration H4` vs `Bougie d'avalement / forte clôture`. |
| **P5** | **Coussin Stop Loss H4** : éviter de se faire sortir par une simple mèche de bruit H4 avant le vrai départ. | Comparer coussin derrière le creux/sommet H4 : `0.15×ATR` vs `0.25×ATR` vs `0.50×ATR` vs `0.75×ATR`. |
| **P6** | **R:R minimum à l'entrée Étage 2** : ne pas entrer si le prix a déjà parcouru la moitié du trajet vers le TP D1 pendant le Mini-BOS. | Exiger un `R:R Net >= 1.5` ou `>= 2.0` au moment du déclenchement H4. |

### B. Pendant la Guerre *(Gestion tactique une fois en position)*
| # | Hypothèse économique (POURQUOI) | Règle simple à tester séparément |
|---|---|---|
| **G1** | **Breakeven tardif** : quand le trade a déjà fait une grande partie du trajet vers le Grand TP D1, empêcher un retournement de finir à `-1R`. | Remonter le SL au prix d'entrée une fois atteint `40 %`, `50 %` ou `65 %` du chemin vers le TP. |
| **G2** | **Prise partielle sécurisante** : encaisser la moitié du trade à mi-parcours (`1.0R` ou `1.5R`) pour lisser le Drawdown, et laisser courir l'autre moitié au Grand TP D1. | Clôturer `50 %` à `+1.5R` (+ BE sur le reste) vs `50 %` à `50 %` du trajet. |
| **G3** | **Stop suiveur structurel H4** : capturer les grosses vagues macro tout en verrouillant les gains progressivement. | Remonter le SL derrière le plus bas/haut des `6` ou `10` dernières bougies H4 une fois en gain `>= +1.0R`. |
| **G4** | **Sortie temps (Anti-enlisement macro)** : si la réaction macro n'a pas eu lieu après `N` jours, le catalyseur est mort. | Comparer durée max : `5 jours` vs `10 jours` vs `15 jours` vs `20 jours`. |
| **G5** | **Budget de risque par événement** *(déjà validé)* : éviter de risquer `6R` sur un seul jour de choc corrélé. | Plafonner à `1.0R` max réparti entre les paires déclenchées sur un même événement macro. |
