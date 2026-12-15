# Tome 3 — Bible du Money Management Adaptatif (Position Sizing Dynamique & Equity Curve Trading)

> [!IMPORTANT]
> **Pourquoi cette Bible existe :** Deux traders utilisant **exactement les mêmes signaux d'entrée et de sortie** peuvent obtenir l'un une croissance régulière, l'autre un compte cramé.
> Le **Money Management Adaptatif** ne modifie jamais les signaux du bot : il ajuste **la taille du risque engagé sur le prochain trade** en fonction des statistiques réelles de la stratégie et de l'état courant de ta courbe de capital.

---

## 1. La Métrique Reine du Money Management : le **Ratio Calmar**

Quand tu compares deux méthodes de Money Management, ne regarde jamais le **profit final seul** (il suffit de risquer 5 % par trade au lieu de 1 % pour quintupler le profit… tout en explosant le Drawdown !).

Le vrai juge de paix est le **Ratio Calmar** :
$$\text{Calmar} = \frac{\text{Rendement Annuel Composé (CAGR)}}{\text{Max Drawdown (\%)}}$$

- **Plus le Ratio Calmar est élevé**, plus ta courbe est « propre » et régulière.
- Un meilleur Calmar te permet ensuite de **monter ton risque de base** (ex. de `1.0 %` à `1.5 %`) pour gagner **plus d'argent à Drawdown égal** !

---

## 2. Les 5 Outils Fondamentaux (Expliqués Simplement)

### Outil 1 — Le **Critère de Kelly** *(La limite de vitesse mathématique)*
Le Critère de Kelly calcule le pourcentage théorique $f^*$ de ton capital à risquer par trade pour maximiser la croissance à long terme, à partir de ton **Win-Rate (`p`)** et de ton **R:R moyen réalisé (`b`)** :
$$f^* = p - \frac{1 - p}{b}$$

- **Exemple réel sur Bot 1 v2.4** (`p = 43.2 %` par événement, `b = 1.97`) :
  $$f^* = 0.432 - \frac{0.568}{1.97} \approx 14.3\ \%$$
- **Comment l'utiliser en pratique (Règle des Fractions de Kelly) :**
  - **Full Kelly (`100 %` de $f^*$ = `14.3 %`)** : ❌ **Interdit en trading réel.** La moindre série de 7–9 pertes (qui arrive sur 26 ans !) détruit le compte.
  - **Half-Kelly (`50 %` de $f^*$ = `7.1 %`)** : encore trop volatil psychologiquement.
  - **Quarter-Kelly (`25 %` de $f^*$ = `3.5 %`)** : c'est le **plafond absolu de sécurité** des pros.
  - **Zone de confort idéale (`1.0 %` à `2.0 %`)** : largement sous le Quarter-Kelly ➔ croissance composée solide et risque de ruine quasi nul.

---

### Outil 2 — Le **Drawdown Scaling** *(🏆 #1 sur 26 ans : `-33 %` de Drawdown)*
Le **Drawdown Scaling** consiste à réduire automatiquement ton risque dès que ton capital recule depuis son dernier sommet historique (*High-Water Mark*), puis à revenir à 100 % dès que tu remontes.

```mermaid
flowchart TD
    A["Calcul du recul depuis le sommet de capital (Drawdown %)"] --> B{"Drawdown < 5 % ?"}
    B -->|"Oui (Zone Verte)"| C["Risque = 100 % du risque de base (×1.0)"]
    B -->|"Non"| D{"Drawdown entre 5 % et 10 % ?"}
    D -->|"Oui (Zone Orange)"| E["Risque réduit à 60 % (×0.6)"]
    D -->|"Non (>= 10 %, Zone Rouge)"| F["Mode Protection : Risque réduit à 40 % (×0.4)"]
```

- **Preuve sur Bot 1 v2.4 (26 ans · `$10 000` composés) :**
  - Risque fixe `1.0 %` : Max DD **`22.1 %`**, Calmar **`0.23`** (`CAL 0.22 / OOS 0.47`).
  - **Drawdown Scaling** : Max DD **`14.8 %`** (**`-33 %` de recul !**), Calmar **`0.30`** (**`CAL 0.28 / OOS 0.55`**).

---

### Outil 3 — La **Réduction après Série de Pertes** *(🥈 #2 · Meilleur Calmar OOS `0.61`)*
Sur de nombreuses stratégies (dont Bot 1 v2.4), les pertes ne tombent pas toujours isolément : **`2` à `3+` pertes consécutives** signalent souvent un **régime macro temporairement défavorable** (sur Bot 1 v2.4, le Win-Rate passe de `43.2 %` en moyenne à **`36.5 %–37.5 %`** après `2L` / `3L+`, en CAL comme en OOS).

- **Règle simple validée :**
  - `0` perte récente ➔ `×1.0` du risque de base
  - `1` perte ➔ `×0.8`
  - `2` pertes consécutives ➔ `×0.6`
  - `3+` pertes consécutives ➔ `×0.5`
  - **1er trade gagnant** ➔ retour immédiat à `×1.0` !
- **Preuve sur Bot 1 v2.4 :** réduit le Max DD OOS de `13.1 %` à **`9.5 %`** et propulse le Calmar OOS de `0.47` à **`0.61`**.

---

### Outil 4 — L'**Equity Curve Trading (`SMA` sur la Courbe d'Équité)**
On trace une moyenne mobile (ex. `SMA(12)` des 12 derniers trades) directement sur la courbe de performance du bot :
- Courbe **au-dessus** de sa `SMA(12)` ➔ le bot est en phase avec le marché ➔ risque `100 %`.
- Courbe **en dessous** de sa `SMA(12)` ➔ le bot est en contre-phase ➔ risque réduit à `50 %` (ne **jamais** couper à `0 %`, sinon tu ne sais plus quand la courbe repasse au-dessus !).

---

### Outil 5 — L'**Anti-Martingale** *(Appuyer sur les séries gagnantes)*
Augmenter légèrement le risque après un gain (`×1.25` après `1W`, `×1.5` après `2W+`, retour `×1.0` dès la 1re perte).
- **Effet sur Bot 1 v2.4 :** augmente le profit final (`\$43 866` vs `\$36 917`), au prix d'un Drawdown légèrement plus haut (`24.5 %` vs `22.1 %`). Utile uniquement pour les profils dynamiques.

---

## 3. Les 2 Pièges Mortels à Éviter Absolument

> [!CAUTION]
> **Piège n°1 — La Martingale (doubler la mise après une perte) :**
> Doubler son lot après chaque perte finit **toujours** par une ruine mathématique. Sur 26 ans, même un excellent bot comme Bot 1 v2.4 connaît une série de **`9` pertes consécutives** : une Martingale à `1 %` de départ te demanderait de risquer **`256 %`** de ton compte sur le 9e trade !

> [!WARNING]
> **Piège n°2 — Le Sophisme du Joueur (*Gambler's Fallacy*) :**
> Croire que *« j'ai gagné 2 trades d'affilée, donc le prochain va forcément perdre, je réduis ma mise »* est **faux** sur Bot 1 v2.4 : après `1W` et `2W+`, le Win-Rate OOS reste à **`45.2 %–45.5 %`** ! Réduire son risque après un gain **dégrade** le Ratio Calmar OOS (`0.42` vs `0.47`).

---

## 4. Comment Vérifier si tes Séries sont du Hasard ou un Vrai Signal ?

Avant d'inventer une règle sur les séries `W/L` d'un nouveau bot, applique toujours **2 tests statistiques simples** (disponibles dans [etude_statistique_series_money_management_bot1.mjs](file:///C:/Users/kiemd/.gemini/antigravity/brain/64a94a0f-894a-4c25-a349-6fbfd733b176/scratch/etude_statistique_series_money_management_bot1.mjs)) :
1. **Test de Wald-Wolfowitz (*Runs Test*) :** calcule le `Z-score` du nombre de séries.
   - `|Z| < 1.96` ➔ résultats globalement indépendants (hasard normal).
   - `Z < -1.96` ➔ fort regroupement en séries (*clustering* de régimes).
   - `Z > +1.96` ➔ alternance anormale `W/L/W/L`.
2. **Table de Markov (CAL vs OOS) :** vérifie toujours les probabilités conditionnelles (`Après 1W`, `2W+`, `1L`, `2L`, `3L+`) **séparément en CAL et en OOS** avant d'activer une règle de sizing.

---

## 5. Checklist Money Management avant Mise en Réel

- [ ] Ai-je calculé le **Quarter-Kelly** de ma stratégie et vérifié que mon risque de base est bien en dessous ?
- [ ] Mon risque est-il toujours calculé en **% du capital** via la distance exacte du SL (jamais en lots fixes aveugles) ?
- [ ] Ai-je activé le **Drawdown Scaling** (`DD >= 5 % ➔ ×0.6`, `DD >= 10 % ➔ ×0.4`) ou la **Réduction après pertes** ?
- [ ] Ai-je vérifié que mon modèle améliore le **Ratio Calmar** à la fois en **CAL** et en **OOS** ?
- [ ] Zéro Martingale, zéro réduction après gain ?
