# Tome 4 — Bible du Pilotage de Portefeuille & Stratégie « Carpet » (Gestion des Reliquats & Carpet Fractal)

> [!IMPORTANT]
> **Place de ce Tome dans la collection :**
> - **Tome 1** : Comment tester sans se mentir (anti-suroptimisation).
> - **Tome 2** : Comment construire **1 trade** (Avant / Pendant / Après-Guerre).
> - **Tome 3** : Comment calculer la taille du **prochain trade** (Kelly, Drawdown Scaling).
> - **Tome 4 (ce document)** : Comment piloter un **portefeuille de reliquats vivants (*le Carpet*)** au-dessus des trades individuels, et comment le coupler à la **fractalité du marché (`LTF ➔ Grand TP HTF`)**.

---

## 1. Principe Fondamental de la Stratégie « Carpet »

Dans un trading classique, atteindre le *Take Profit* (TP) clôture `100 %` de la position : on encaisse son gain, mais on se prive des tendances exceptionnelles tout en restant exposé de plein fouet aux pertes suivantes.

La stratégie **Carpet** (« Tapis ») transforme chaque trade gagnant en **réserve active à risque nul** :

1. **Prise de profit majoritaire au TP1 :** **`85 %` à `90 %`** de la position est clôturée au TP principal pour sécuriser le cash réel.
2. **Création d'un reliquat (*Runner*) :** les **`10 %` à `15 %`** restants restent ouverts sans TP court.
3. **Sécurisation immédiate :** le Stop Loss du reliquat passe au **Break-Even (+ frais)** ou en **Trailing Stop positif** ➔ risque résiduel sur le capital de poche = **`0 %`**.
4. **Constitution du « Tapis » :** les reliquats s'accumulent en arrière-plan pour former un **Pool Carpet**, utilisé soit comme **Bouclier** (absorber un futur SL), soit comme **Propulseur** (financer un nouveau trade ou capter un Grand TP HTF).

```mermaid
flowchart TD
    A["Entrée en Position (100 % du lot)"] --> B["Atteinte du TP1 Principal"]
    B -->|"85 % – 90 % clôturés"| C["💵 Gain Cash Sécurisé (Capital Réel)"]
    B -->|"10 % – 15 % conservés\nSL au Break-Even / Trailing"| D["🧶 Intégration au Pool CARPET"]
    D --> E["🛡️ Mode Bouclier\nAbsorbe un futur SL\n(Variantes A, B, E, F, G)"]
    D --> F["🚀 Mode Propulseur\nFinance un setup ou vise Grand TP HTF\n(Variantes C, E, F, G & Carpet Fractal)"]
```

---

## 2. Le « Carpet Fractal » (`LTF ➔ Grand TP HTF`) : L'Effet Multiplicateur

C'est la combinaison la plus puissante entre ta vision fractale du marché et le Carpet.

### Le Mécanisme Mathématique
1. **En HTF (`H4 / D1 / W1`) :** tu disposes d'une boussole directionnelle à **haut Win-Rate** qui donne une cible lointaine (*Grand TP HTF*, par exemple `+200 pips`), mais dont le SL HTF serait large (`150 pips` ➔ R:R modeste de `1.3`).
2. **En LTF (`M5 / M15 / M30 / H1`) :** tu exécutes une stratégie **viable de façon autonome** dans le sens du biais HTF, avec un **petit SL** (ex. `15 pips`) et un TP1 court (`+30 pips` = `2R`).
3. **La magie de la taille de lot LTF :**
   - Pour un même risque de `\$100` (`1 %` d'un compte de `\$10 000`) :
     - Un trade D1 (SL `150 pips`) prend **`0.067 lot`**.
     - Un trade LTF (SL `15 pips`) prend **`0.67 lot`** (**10× plus gros** !).
   - Quand le trade LTF touche son TP1 (`+30 pips`), tu encaisses `90 %` (`+\$180` en cash) et tu laisses **`10 %` en Carpet (`0.067 lot`)** au Break-Even en visant le **Grand TP HTF (`+200 pips`)**.
   - **Résultat :** ces seuls `10 %` gratuits pèsent **exactement le même volume qu'un trade D1 entier (`0.067 lot`)**, avec **`0 \$` de risque**, et s'ils atteignent le Grand TP HTF (`+200 pips`), ils rapportent **`+\$133` (`+1.33R`) supplémentaires** !
   - Bonus opérationnel : comme le lot LTF est `5×` à `10×` plus grand, les `10 %` du Carpet dépassent facilement le **lot minimal courtier (`0.01 lot`)** même sur un petit capital.

```mermaid
flowchart LR
    H["🧭 Boussole HTF (D1 / W1)\nHaut Win-Rate · Grand TP à +200 pips"] --> L["🎯 Entrée LTF (M15 / H1)\nSL court 15 pips -> Gros lot (0.67 lot)"]
    L --> T1["TP1 LTF (+30 pips = 2R)\nClôture 90 % -> +1.8R en cash"]
    T1 --> R["🧶 Carpet 10 % (0.067 lot = 1 trade D1 complet !)\nRisque 0 % (SL au BE) -> Vise Grand TP HTF (+200 pips)"]
```

> [!WARNING]
> **La Loi du MAE (*Maximum Adverse Excursion*) — Condition n°1 du Carpet Fractal :**
> Un haut Win-Rate HTF ne suffit **pas** pour descendre en LTF (`M5 / M15 / H1`). Il faut un **faible MAE** (le recul maximal contre l'entrée avant d'aller au TP) :
> - **Haut WR + Fort MAE** *(ex. retournement Macro D1 qui respire de `50–80 pips` avant de partir)* ➔ les petits SL LTF sautent avant le départ (`PF <= 1.10`). Ce profil fonctionne en **H4** (`Bot 1 v2.4`, `G/DD 7.57`).
> - **Haut WR + Faible MAE** *(positions qui partent en **sprint direct** sans revenir au point d'entrée)* ➔ **profil idéal pour le Carpet Fractal LTF**, car les reliquats `10–15 %` au Break-Even ne se font pas sortir et filent vers le Grand TP HTF.
>
> **Autres conditions :**
> 1. La stratégie LTF doit être **déjà rentable ou neutre sur son TP1** (après spreads réels, notamment hors rollover `17h EST`).
> 2. Le **coût d'opportunité** des `10 %` qui reviennent au Break-Even doit être inférieur aux gains cumulés des *Runners* qui atteignent le TP HTF (toujours vérifier en backtest CAL + OOS selon le Tome 1).

---

## 3. Architecture & Paramètres Clés

| Paramètre | Description | Valeurs Recommandées |
|---|---|---|
| **Ratio de rétention ($R_{\text{carpet}}$)** | Part de la position initiale conservée après le TP1 | `10 %` à `15 %` |
| **Protection ($SL_{\text{carpet}}$)** | Sécurisation immédiate dès le TP1 | Break-Even (+ frais) ou Trailing ATR |
| **Unité de suivi** | Agrégation des reliquats | Par actif, par famille corrélée ou Pool global |
| **Cible du Reliquat** | Objectif du *Runner* | Sans TP fixe (Trailing) ou **Grand TP HTF** |

---

## 4. Les 7 Variantes Opérationnelles (A à G)

### Variantes Pures (A à D)
- **Variante A — Carpet par Corrélation (*Bouclier Chirurgical*) :** une perte sur une paire (ex. `EURUSD`) est compensée en priorité par un reliquat de la même famille (`GBPUSD`), laissant courir les actifs décorrélés (`XAUUSD`, `JPY`).
- **Variante B — Trailing Carpet Global (*Distributeur de Dividendes*) :** dès que le profit latent cumulé du Pool atteint `+2 %` ou `+3 %` du capital, on encaisse `50 %` de chaque reliquat.
- **Variante C — Réinvestissement en Cascade (*Propulseur*) :** les profits latents d'un super-reliquat servent de budget de risque pour un nouveau setup validé, sans toucher au capital initial.
- **Variante D — Dashboard d'Équity Lissée (*Contrôle Analytique*) :** compare la courbe brute (trades fermés) et la courbe lissée (incluant le Pool Carpet et les pertes absorbées).

### Variantes Hybrides : Bouclier + Propulseur (E à G)
- **Variante E — Double Poche (`50 % / 50 %`) :** moitié des profits du Carpet en *Bouclier*, moitié en *Propulseur* (en Drawdown, `100 %` bascule vers le Bouclier).
- **Variante F — Smart-Regime :** `80 %` Propulseur / `20 %` Bouclier en série gagnante ; `20 %` Propulseur / `80 %` Bouclier en série perdante ou range.
- **🏆 Variante G — Soupape de Surpression (*Cascade de Sécurité — Recommandée*) :**
  1. **Phase 1 (Remplissage) :** `100 %` des profits du Carpet remplissent la **Poche Bouclier** jusqu'à un matelas cible (ex. `5` Stop Loss consécutifs).
  2. **Phase 2 (Surpression) :** une fois le matelas plein, tout excédent bascule automatiquement vers la **Poche Propulseur**.

---

## 5. Les 4 Garde-Fous Obligatoires

1. **Plafond de Swap / Funding :** clôturer d'office tout reliquat stagnant dont les frais *overnight* cumulés dépassent `15 %–20 %` de son profit latent.
2. **Limite d'exposition simultanée :** borner le nombre de reliquats ouverts en même temps sur un même actif (protection contre le *slippage* des gaps de week-end et annonces violentes).
3. **Interdiction de compensation émotionnelle :** le Carpet ne compense **que** les pertes conformes au plan de trading — jamais le *revenge trading* ni les entrées hors stratégie.
4. **Règle du lot minimal courtier (`0.01 lot`) :** s'assurer que `10 %–15 %` du lot initial reste `>= 0.01 lot` (soit un lot initial `>= 0.10` ; naturellement facilité par le **Carpet Fractal LTF**).
