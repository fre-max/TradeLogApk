# Tome 2 — Bible de l'Architecture en 3 Fronts (Avant-Guerre · Pendant la Guerre · Après-Guerre)

> [!IMPORTANT]
> **Philosophie centrale :** Une stratégie de trading qui échoue est presque toujours une stratégie où **tout est mélangé**. Quand on modifie en même temps la direction, l'entrée, le Stop Loss, le Break-Even et la taille de lot, il devient impossible de savoir ce qui fait vraiment gagner ou perdre de l'argent.
> Diviser un système en **3 Fronts hermétiques** permet de bâtir, tester et valider chaque étage **un par un**, sans jamais masquer une faiblesse d'entrée derrière un bricolage de sortie.

---

## 1. Vue d'ensemble de l'Architecture en 3 Fronts

```mermaid
flowchart LR
    F1["🛡️ FRONT 1 : AVANT-GUERRE\n1. Biais HTF (Haut WR)\n2. Contexte & Overmitigation\n3. Déclencheur LTF & SL"] -->|"Uniquement si Front 1 validé\nen CAL + OOS"| F2["⚔️ FRONT 2 : PENDANT LA GUERRE\n1. Objectif TP (Fixe / Structurel)\n2. Break-Even & Partiels\n3. Sortie Temps Max"]
    F2 -->|"Uniquement après exécution\nréelle ou backtest complet"| F3["🔬 FRONT 3 : APRÈS-GUERRE\n1. Autopsie Perdants / Gagnants\n2. Surveillance de dérive (Live)\n3. Money Management Adaptatif"]
    F3 -.->|"Retours chiffrés\n(sans sur-ajuster)"| F1
```

> [!CAUTION]
> **La Règle d'Or de l'Isolation des Fronts :**
> **Ne JAMAIS passer au Front 2 (*Pendant la Guerre*) tant que le Front 1 (*Avant-Guerre*) n'est pas rentable tout seul** avec un TP fixe simple et un SL fixe simple.
> Si une entrée ne gagne pas avec un TP/SL basique, aucun Break-Even ni trailing stop ne la sauvera sur le long terme.

---

## 2. 🛡️ Front 1 — Avant-Guerre (La Préparation & le Tir)

L'Avant-Guerre décide **SI** on entre, **DANS QUEL SENS**, **QUAND** et **OÙ** on place le Stop Loss. Il se découpe en **3 sous-étages fractals** :

### Sous-étage 1A — La Boussole Directionnelle (*Étage 1 HTF · Haut Win-Rate*)
- **Objectif :** obtenir un avantage statistique sur la **direction** (sans chercher encore un gros R:R).
- **Exemples validés :**
  - Flux macroéconomique / obligataire (`US2Y_FADE`, `EURUS_2Y`, `VIX_PANIC` dans Bot 1).
  - Filtre de maturité de tendance HTF (`Exclure Aligné BOS 2+ D1` : ne pas acheter une tendance D1 déjà essoufflée).
  - Excès statistique D1 (`Connors RSI(2) < 10 + EMA 200` dans Bot 2).
- **Piège à éviter :** utiliser un déclencheur LTF *à la place* d'une boussole HTF. Comme prouvé sur 26 ans, `Micro-W H1 + BOS H4` sans boussole tombe à `PF 0.96` en OOS.

### Sous-étage 1B — Le Terrain & l'Autoroute (*Contexte de Liquidité*)
- **Objectif :** vérifier que la route entre le prix d'entrée et le TP n'est pas bloquée par des murs de liquidité.
- **Outils validés :**
  - **Autoroute FVG (`<= 1` ou `0` FVG opposé non comblé)** : booste le Win-Rate et le Profit Factor sur `6/6` paires en OOS.
  - **Sur-Chevauchement / Overmitigation (`UOP`)** : indique la **vitesse** attendue du sprint (`37h` vs `96h` sur un couloir vierge).

### Sous-étage 1C — Le Déclencheur de Maturité & le Placement du SL (*Étage 2 LTF*)
- **Objectif :** affiner le point d'entrée et réduire la taille du SL **tout en conservant le Win-Rate** (ce qui fait monter le R:R mécaniquement).
- **Leçon majeure sur le LTF :**
  - ❌ Descendre trop bas (`M15` pur) avec des SL minuscules (`< 15–20 pips`) se fait détruire par les spreads nocturnes/rollover (`17h EST`) et les chasses aux stops (*Judas Swing* à l'ouverture de Londres).
  - ✅ Utiliser le LTF (`H1`) **comme filtre de maturité sous le signal HTF (`1er BOS H4`)** — ex. **Wyckoff Secondary Test (`Micro-W H1`)** — fait bondir Bot 1 à **`WR 38.4 %` (`OOS 37.7 %`), `PF 1.50`, `+136.7R`** sans sacrifier le R:R (`2.37`).

---

## 3. ⚔️ Front 2 — Pendant la Guerre (La Gestion Active)

Une fois la position ouverte, l'Avant-Guerre est terminé. Le Front 2 gère **uniquement** la survie et la récolte du trade :

| Levier Pendant la Guerre | Rôle réel | Danger si mal utilisé |
|---|---|---|
| **Take Profit Fixe (`2.5R`)** | Verrouille un profil simple, lisible et robuste aux régimes | Peut couper une tendance exceptionnelle trop tôt |
| **Take Profit Structurel (`TP D1`)** | Capte les gros mouvements (`R:R 4+`) | Fait chuter le Win-Rate (`38 % ➔ 22 %`) et allonge les trades |
| **Break-Even (`BE` à `+1.0R` / `+1.5R`)** | Protège psychologiquement contre les retournements | Souvent **contre-productif** sur Forex : les pullbacks normaux sortent à `0R` des trades qui finissaient au TP |
| **Prise Partielle (`50 %` à `+1.0R`)** | Lisse la courbe d'équité et réduit la variance | Réduit le gain net total si le trade avait une forte espérance vers `2.5R` |
| **Sortie Temps Max (`20j` G1 / `10j` VIX)** | Libère le capital des trades « zombies » qui stagnent | Doit correspondre au rythme naturel du moteur (rapide sur VIX, plus lent sur US2Y) |

> [!TIP]
> **Règle de validation du Front 2 :** toute règle de gestion active (BE, partiel, trailing) doit être testée **sur le Front 1 figé** et prouver en **CAL + OOS** qu'elle améliore soit le **Ratio Calmar (`CAGR / Max DD`)**, soit le **Gain Net à Drawdown égal**.

---

## 4. 🔬 Front 3 — Après-Guerre (L'Autopsie & l'Évolution)

Le Front 3 se déroule **à froid**, une fois les trades clôturés (en backtest ou en réel) :

1. **Autopsie des Perdants avant les Gagnants :**
   - Chercher ce que les trades perdants ont en commun (ex. : `Aligné BOS 2+ D1`, `>= 2 FVG obstacles`, ou absence de `Micro-W H1`), plutôt que de sur-optimiser les quelques plus gros gagnants.
2. **Séparation en Groupes Homogènes :**
   - Ne jamais forcer des actifs de natures différentes dans les mêmes règles (ex. : `Groupe 1 Majeures USD` ≠ `Groupe 2 Panique VIX JPY`).
3. **Surveillance de Dérive en Réel (*Live Monitoring*) :**
   - Comparer régulièrement le **Win-Rate réel** et le **Spread moyen réel** aux chiffres de référence OOS.
   - Si le Drawdown dépasse les bornes attendues, c'est le **Money Management Adaptatif (Tome 3)** qui réduit automatiquement la voilure — **pas** un changement de règles paniqué au milieu d'une mauvaise semaine.

---

## 5. Checklist de Construction d'un Bot (Architecture 3 Fronts)

- [ ] **Front 1A :** Ma boussole HTF a-t-elle un vrai avantage directionnel en CAL + OOS (supérieur au hasard) ?
- [ ] **Front 1B :** Ai-je vérifié la qualité du couloir (`<= 1 FVG` / Overmitigation) sans regarder le futur ?
- [ ] **Front 1C :** Mon SL médian est-il largement supérieur au spread courtier (`Coût spread < 0.05R`) ?
- [ ] **Front 1 Validé ?** Le bot est-il déjà rentable avec un TP/SL fixe simple **avant** d'ajouter le Front 2 ?
- [ ] **Front 2 :** Chaque règle de gestion active (BE, partiel, temps max) a-t-elle passé CAL + OOS + Spread ×2 ?
- [ ] **Front 3 :** Ai-je couplé mon bot à un Money Management Adaptatif (Tome 3) pour encaisser les mauvais régimes ?
