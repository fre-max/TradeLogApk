# 📘 Guide d'Automatisation MT5 : Studio Bar-Replay & Captures IA

Ce guide explique comment utiliser le **Studio Backtest Bar-Replay (`StudioBacktestIA`)** dans MetaTrader 5 pour backtester manuellement bougie par bougie et collecter des captures 640×640 **100 % identiques au futur robot temps réel**, avec le style **TradingView Dark**.

---

## 🎯 Méthode Recommandée : Studio Backtest Bar-Replay Complet (`StudioBacktestIA`)

### 1. Lancement en 1 glisser-déposer
1. Ouvrez un graphique sur MetaTrader 5 avec la paire et le timeframe de votre choix (ex: **`EURUSD` en `H4`** ou **`GBPUSD` en `H1`**).
2. Ouvrez le **Navigateur** (`Ctrl + N`) → déroulez **Experts Advisors** (Conseillers Experts).
3. Glissez-déposez **`StudioBacktestIA`** sur le graphique.
4. Réglez si besoin la date de départ (`InpDateDebut`, ex: `2023.01.01`), le capital initial (`10000`) et le risque (`1%`), puis cliquez sur **OK**.
5. Le graphique bascule tout seul sur un graphique virtuel **`REPLAY_EURUSD`** en style **TradingView** avec le tableau de bord en haut à gauche.

### 2. Commandes, Simulation de Positions & Raccourcis Clavier
| Action | Bouton | Raccourci Clavier |
| :--- | :--- | :--- |
| **Choisir Capture Seule ou SL/TP** | **`Mode: CAPTURE` / `SL/TP ON`** | — |
| **Revenir au dernier setup capturé** | **`|< Dernier Setup`** | — |
| **Restaurer la vue et zoom normal** | **`Zoom OK (Z)`** | Touche **`Z`** |
| **Figer / Libérer le zoom (3)** | **`Zoom: FIGE` / `LIBRE`** | — |
| Avancer d'1 bougie | **`+1 >`** | Flèche Droite **`→`** |
| Reculer d'1 bougie | **`< -1`** | Flèche Gauche **`←`** |
| Avancer vite de 5 bougies | **`+5 >>`** | — |
| Lecture / Pause automatique | **`PLAY / PAUSE`** | **`Espace`** |
| Ralentir / Accélérer le Play | **`- Lent` / `+ Vite`** | — |
| **Capturer (et ouvrir BUY si SL/TP ON)** | **`BUY (Haut/B)`** | Flèche Haut **`↑`** ou **`B`** |
| **Capturer (et ouvrir SELL si SL/TP ON)** | **`SELL (Bas/S)`** | Flèche Bas **`↓`** ou **`S`** |
| Capturer un faux setup (piège) | **`FAUX (N)`** | Touche **`N`** |
| Passer le SL au Break-Even | **`BE (E)`** | Touche **`E`** |
| Fermer la position au prix actuel | **`Fermer (X)`** | Touche **`X`** |
| Annuler le trade sans compter de perte | **`Annuler`** | — |

- **Ajustement SL / TP à la souris** : dès que vous cliquez sur `BUY (B)` ou `SELL (S)`, la capture IA 640×640 pure est prise **avant** le tracé des lignes, puis les lignes **SL** (rouge) et **TP** (verte) apparaissent. Vous pouvez les glisser directement à la souris pour ajuster votre R:R !
- **Détection automatique WIN / LOSS / BE** : lorsque vous avancez les bougies (`→`, `+5`, `Play`), le studio détecte automatiquement si votre SL ou TP est touché, met en pause et met à jour votre **Capital**, **Winrate** et **Net R**.

### 3. Où retrouver vos captures et votre journal de trades ?
Ouvrez dans MT5 : **Fichier → Ouvrir le dossier des données → `MQL5\Files\dataset_replay_ia\`** :
- `buy_setup\` : vos setups d'achat capturés avant l'entrée.
- `sell_setup\` : vos setups de vente capturés avant l'entrée.
- `no_setup\` : les faux setups / pièges à éviter pour l'IA.
- `dataset_bougies_80.jsonl` : **les 80 bougies OHLC exactes** enregistrées automatiquement à chaque capture (format universel compatible avec TradeLog pour entraîner l'IA MiniROCKET / LightGBM).
- `journal_captures.csv` : liste datée de toutes vos captures IA.
- `journal_trades.csv` & `journal_trades.jsonl` : historique complet de tous vos trades simulés (entrée, SL, TP, sortie, R, $, image associée).
- **Reprise automatique** : vous pouvez fermer MT5 quand vous voulez ; au prochain lancement sur la même paire et le même timeframe, le studio reprend exactement à la dernière bougie avec votre capital et vos statistiques !

---

## 🛠️ Méthode Alternative : Captures depuis l'Historique JSON TradeLog

### Étape 1 — Préparer le compte et les données dans MT5
1. **Connectez-vous sur `MetaQuotes-Demo` dans MetaTrader 5** (important : ce serveur possède l'historique complet 2000–2026 sur `EURUSD` / `GBPUSD`, contrairement à la plupart des comptes démo prop-firm qui s'arrêtent à 2023).
2. *(Optionnel pour télécharger tout l'historique GBPUSD/EURUSD)* : ouvrez un graphique `GBPUSD` en `H1` / `H4` et appuyez sur la touche `Début` (`Home`) ou faites défiler vers le passé si des années anciennes manquent.
3. Si vous voulez exporter vos trades les plus récents depuis TradeLog :
   - Ouvrez TradeLog → **Paramètres** → **🤖 Exporter JSON MT5**.
   - Copiez le fichier `trades_mt5_dataset_....json` dans le dossier `MQL5\Files\` de MT5 (*Fichier → Ouvrir le dossier des données → MQL5 → Files*).
   - *(Note : un fichier `trades_mt5_dataset_2026-09-23 (2).json` avec 159 trades est déjà présent dans votre dossier `MQL5\Files\`, et le générateur prend automatiquement le plus récent !)*

---

### Étape 2 — Créer le Template Style TradingView
1. Dans MetaTrader 5, ouvrez le **Navigateur** (`Ctrl + N`) → déroulez **Scripts**.
2. Glissez-déposez **`ConfigurateurTemplateMT5`** sur n'importe quel graphique et cliquez sur **OK**.
3. Deux templates sont créés instantanément :
   - **`TradingView_IA.tpl`** : fond sombre `#131722`, bougies `#26a69a` / `#ef5350`, 0 grille, 0 volume, 0 indicateur, 0 axe texte, 0 marge droite (utilisé pour l'entraînement **et** plus tard en temps réel).
   - **`TradingView_Confort.tpl`** : le même style TradingView avec les échelles prix/dates et la marge à droite pour vos propres graphiques d'analyse.

---

### Étape 3 — Lancer la Génération Automatique des Captures
1. Toujours dans **Navigateur (`Ctrl + N`) → Scripts**, glissez-déposez **`GenerateurCapturesMT5`** sur un graphique.
2. Vérifiez les réglages par défaut (déjà optimisés pour vous) :
   - `InpNomFichierJSON` : laissé vide → détecte automatiquement le JSON le plus récent.
   - `InpTimeframeMinimum` : `H1` (`PERIOD_H1`) → ignore les petits timeframes (`M15`, `M5`...). Passez-le à `M30` si vous voulez inclure `M30`.
   - `InpInclureTousResultats` : `true` → capture **toutes** les positions (`win`, `loss`, `missed`, etc.).
   - `InpNbNegatifsParTrade` : `2` → génère automatiquement des exemples négatifs (`no_setup`) avec le même template.
3. Cliquez sur **OK** et laissez MetaTrader travailler (ne fermez pas MT5 pendant les quelques secondes/minutes de capture).

---

### Étape 4 — Vérifier et Trier vos Images
Une fois la fenêtre de confirmation affichée, ouvrez `Fichier → Ouvrir le dossier des données → MQL5\Files\dataset_ia_a_trier\` :

1. **`verification_cadrage\`** *(à regarder en premier)* :
   - Contient 5 images avec un fin trait vertical bleu sur la bougie d'entrée.
   - Vérifiez que cette bougie est bien **tout à droite** et qu'aucune bougie du futur n'apparaît après elle.
2. **`buy_setup\`** : toutes vos positions d'achat capturées (`WIN` et `LOSS`). Supprimez simplement les images dont vous ne voulez pas pour l'IA.
3. **`sell_setup\`** : toutes vos positions de vente capturées. Supprimez celles à écarter.
4. **`no_setup\`** : les exemples négatifs (« pas de setup ») générés automatiquement. Si par hasard l'un d'eux ressemble à votre setup, supprimez-le.
5. **`rapport_captures.txt`** : indique exactement combien d'images ont été capturées et si certains trades anciens ont été ignorés faute d'historique sur le serveur.

Une fois votre tri terminé, dites-le moi et nous passerons à l'entraînement de l'IA !
