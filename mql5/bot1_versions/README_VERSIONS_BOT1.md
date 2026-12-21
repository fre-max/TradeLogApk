# Versions de Bot 1 — Macro-Fractal (MT5)

Ce dossier regroupe les versions successives validées sur **26 ans (`2000–2025`, CAL vs OOS)** pour te permettre de comparer ou revenir en arrière à tout moment.

| Version | Fichier MT5 | Filtres actifs par défaut | Money Management | Numéro Magique |
|---|---|---|---|---:|
| **v2.2** | `EA_Bot1_MacroFractal_v22_Baseline.ex5` | Biais Macro + `Exclure Aligné BOS 2+ D1` | Risque fixe `1.0 %` | `220101` |
| **v2.3** | `EA_Bot1_MacroFractal_v23_AutorouteFVG.ex5` | v2.2 + **Autoroute `<= 1 FVG`** | Risque fixe `1.0 %` | `230101` |
| **v2.4** | `EA_Bot1_MacroFractal_v24_MicroW_DDScaling.ex5` | v2.3 + **Wyckoff `Micro-W H1`** | **Drawdown Scaling** | `240101` |
| **v2.5 Carpet** | `EA_Bot1_MacroFractal_v25_Carpet.ex5` | v2.4 + **Ligne Départ 3B H1** + **Carpet `FVG D1` / `Swing H4 > 48h`** (`15 %–30 %`) | **Drawdown Scaling** | `250101` |
| **v2.6 (Archivée Référence)** | `EA_Bot1_MacroFractal_v26_Carpet_Propulseur_G.ex5` | v2.5 Carpet (`15 %`) + **Propulseur G (`3R`, `+0.5 %`, `DD < 5 %`)** + **Hors Rollover `21h–23h UTC`** (validée 26 ans réel + FTMO Swing `97.6 %`) | **DD Scaling + Propulseur G** | `250101` |
