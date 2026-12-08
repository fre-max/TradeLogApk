import { describe, it, expect } from 'vitest';
import {
  executerSimulationOrchestrateurSMC,
  calculerTimelineVisuelleBotSMC,
  executerTournoiVariantesFractales,
} from '../simulateurOrchestrateurSMC';
import { useBotJournalStore } from '@/store/botJournalStore';
import type { Bougie } from '@/lib/chartDataHelper';

describe('🤖 Simulateur Batch du Chef d\'Orchestre SMC et Journal Dédié', () => {
  // Générateur simple de bougies synthétiques avec doji et mouvement
  const creerBougiesTest = (): Bougie[] => {
    const bougies: Bougie[] = [];
    let prix = 2000;

    for (let i = 0; i < 60; i++) {
      const open = prix;
      let close = prix + (i % 2 === 0 ? 2 : -2);
      let high = Math.max(open, close) + 3;
      let low = Math.min(open, close) - 3;

      // Création artificielle d'un doji à forte mèche basse (signal d'achat potentiel) à l'index 25
      if (i === 25) {
        close = open + 0.1;
        high = open + 1;
        low = open - 15; // Grande mèche basse
      }

      bougies.push({
        time: 1700000000 + i * 300,
        open,
        high,
        low,
        close,
        volume: 100,
      });

      prix = close;
    }

    return bougies;
  };

  it('gère correctement un historique vide ou trop court', () => {
    const rapport = executerSimulationOrchestrateurSMC([], { capitalInitial: 10000 });
    expect(rapport.totalTrades).toBe(0);
    expect(rapport.capitalFinal).toBe(10000);
    expect(rapport.winratePourcentage).toBe(0);
    expect(rapport.courbeEquity.length).toBe(1);
  });

  it('exécute la simulation SMC et retourne un rapport statistique cohérent', () => {
    const bougies = creerBougiesTest();
    const rapport = executerSimulationOrchestrateurSMC(bougies, {
      capitalInitial: 10000,
      risquePourcent: 1.0,
      parametresSMC: {
        palierTPVise: 'TP1',
        typeChevauchementUOP: 'PONDERE',
      },
    });

    expect(rapport.botId).toBe('bot-orchestrateur-smc');
    expect(rapport.capitalInitial).toBe(10000);
    expect(typeof rapport.winratePourcentage).toBe('number');
    expect(typeof rapport.profitFactor).toBe('number');
    expect(typeof rapport.maxDrawdownPourcentage).toBe('number');
    expect(Array.isArray(rapport.trades)).toBe(true);
    expect(Array.isArray(rapport.courbeEquity)).toBe(true);
  });

  it('enregistre et persiste la session de simulation dans le botJournalStore', () => {
    const store = useBotJournalStore.getState();
    store.effacerToutesLesSessions();

    const bougies = creerBougiesTest();
    const rapport = executerSimulationOrchestrateurSMC(bougies, {
      capitalInitial: 5000,
      risquePourcent: 2.0,
      paire: 'XAUUSD',
      timeframe: 'M5',
    });

    const session = store.enregistrerRapportSimulation(rapport, 'XAUUSD', 'M5');

    expect(session.id).toBeDefined();
    expect(session.botNom).toContain('Chef d\'Orchestre SMC');
    expect(session.capitalInitial).toBe(5000);

    const sessionsActuelles = useBotJournalStore.getState().sessions;
    expect(sessionsActuelles.length).toBe(1);
    expect(sessionsActuelles[0].id).toBe(session.id);

    // Test de suppression
    store.supprimerSession(session.id);
    expect(useBotJournalStore.getState().sessions.length).toBe(0);
  });

  it('exécute le Mode Fractal HTF ➔ LTF (Order Blocks Classiques SMC protégés + 2ème Setup LTF sans chevauchement visant le Grand TP HTF)', () => {
    // 1️⃣ Création de bougies HTF (H4) contenant un Setup Maître Achat confirmé
    const bougiesHTF: Bougie[] = [];
    for (let k = 0; k < 20; k++) {
      bougiesHTF.push({
        time: 1700000000 + k * 14400,
        open: 100,
        high: 103,
        low: 98,
        close: 101,
        volume: 100,
      });
    }
    // Doji HTF Achat aux bougies 20 et 21 (SL_HTF = 85.0, Entrée_HTF = 98.5, Amplitude = 14 -> BorneRange_HTF = 112.5)
    bougiesHTF.push({ time: 1700000000 + 20 * 14400, open: 99, high: 99, low: 85, close: 86, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 21 * 14400, open: 86, high: 99, low: 86, close: 98.5, volume: 100 });
    // 3 bougies de confirmation HTF (22, 23, 24)
    bougiesHTF.push({ time: 1700000000 + 22 * 14400, open: 98.5, high: 101, low: 95, close: 100, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 23 * 14400, open: 100, high: 102, low: 96, close: 101, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 24 * 14400, open: 101, high: 103, low: 98, close: 102, volume: 100 });

    // 2️⃣ Création de bougies LTF (M15) APRÈS la confirmation du Setup HTF (bougie 24), à l'intérieur de la plage protégée [85.0 .. 112.5]
    const tDepartLTF = 1700000000 + 24 * 14400;
    const bougiesLTF: Bougie[] = [];
    for (let j = 0; j < 15; j++) {
      bougiesLTF.push({
        time: tDepartLTF + j * 900,
        open: 95,
        high: 96,
        low: 94,
        close: 95,
        volume: 50,
      });
    }
    // Second Setup LTF (Doji Achat LTF avec un PETIT SL à 92.0 et confirmation à la 3ème bougie à 96.8 !)
    bougiesLTF.push({ time: tDepartLTF + 15 * 900, open: 95.0, high: 95.0, low: 92.0, close: 92.2, volume: 50 });
    bougiesLTF.push({ time: tDepartLTF + 16 * 900, open: 92.2, high: 95.0, low: 92.2, close: 94.8, volume: 50 });
    // 3 bougies de confirmation LTF (17, 18, 19) dans le range [92.0 .. 94.8 + 3.0 = 97.8]
    bougiesLTF.push({ time: tDepartLTF + 17 * 900, open: 94.8, high: 96.0, low: 93.5, close: 95.5, volume: 50 });
    bougiesLTF.push({ time: tDepartLTF + 18 * 900, open: 95.5, high: 96.5, low: 94.0, close: 96.0, volume: 50 });
    bougiesLTF.push({ time: tDepartLTF + 19 * 900, open: 96.0, high: 97.0, low: 95.0, close: 96.8, volume: 50 });
    // Bougie d'impulsion LTF qui va chercher le Grand TP du Setup HTF (> 125)
    bougiesLTF.push({ time: tDepartLTF + 20 * 900, open: 96.8, high: 135.0, low: 96.0, close: 132.0, volume: 50 });

    const rapportFractal = executerSimulationOrchestrateurSMC(bougiesLTF, {
      capitalInitial: 10000,
      risquePourcent: 1.0,
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeLTF: '15m',
        filtreZoneOB: 'TOUTE_LA_PLAGE',
        bougiesHTF,
        bougiesLTF,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });

    expect(rapportFractal.botId).toBe('bot-orchestrateur-smc-fractal');
    expect(rapportFractal.totalTrades).toBeGreaterThanOrEqual(1);
    const tradeFractal = rapportFractal.trades[0];
    // Petit SL du setup LTF (92.0) au lieu du gros SL HTF (85.0) et entrée réelle à la clôture de la 3ème bougie de confirmation (96.8) !
    expect(tradeFractal.stopLoss).toBe(92.0);
    expect(tradeFractal.prixEntree).toBe(96.8);
    expect(tradeFractal.resultat).toBe('win');
    expect(tradeFractal.commentaire).toContain('Fractal 4H➔15M');

    // Vérifie que la timeline visuelle (Testeur de Stratégie Visuel style MT5) génère bien les événements HTF et LTF
    const timelineVisuelle = calculerTimelineVisuelleBotSMC(bougiesLTF, {
      capitalInitial: 10000,
      risquePourcent: 1.0,
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeLTF: '15m',
        filtreZoneOB: 'TOUTE_LA_PLAGE',
        bougiesHTF,
        bougiesLTF,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(timelineVisuelle.setupsMaitresHTF.length).toBeGreaterThanOrEqual(1);
    expect(timelineVisuelle.rapport.trades.length).toBeGreaterThanOrEqual(1);
  });

  /**
   * Helper local pour générer un Setup Maître HTF (H4) Achat constant dans nos tests modulaires.
   * SL_HTF = 85.0, Clôture B2 (index 0 du Doji) = 98.5, BorneRange_HTF = 112.5, Grand TP > 120.
   */
  const creerBougiesHTFAchat = (): { bougiesHTF: Bougie[]; tConfHTF: number } => {
    const bougiesHTF: Bougie[] = [];
    for (let k = 0; k < 20; k++) {
      bougiesHTF.push({
        time: 1700000000 + k * 14400,
        open: 100,
        high: 103,
        low: 98,
        close: 101,
        volume: 100,
      });
    }
    // B1 (index -1 du Doji) puis B2 (index 0 du Doji : close = 98.5)
    bougiesHTF.push({ time: 1700000000 + 20 * 14400, open: 99, high: 99, low: 85, close: 86, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 21 * 14400, open: 86, high: 99, low: 86, close: 98.5, volume: 100 });
    // 3 bougies de confirmation HTF (22, 23, 24)
    bougiesHTF.push({ time: 1700000000 + 22 * 14400, open: 98.5, high: 101, low: 95, close: 100, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 23 * 14400, open: 100, high: 102, low: 96, close: 101, volume: 100 });
    bougiesHTF.push({ time: 1700000000 + 24 * 14400, open: 101, high: 103, low: 98, close: 102, volume: 100 });
    return { bougiesHTF, tConfHTF: 1700000000 + 24 * 14400 };
  };

  it('DIRECT_OB_CASCADE : applique la règle conservatrice sur OB #1 (-1R) puis gagne sur OB #2 au bord externe et remplit analyticsOrderBlocks', () => {
    const { bougiesHTF, tConfHTF } = creerBougiesHTFAchat();
    // Bougies OB en M15 : 2 Order Blocks haussiers formés AVANT tConfHTF, à l'intérieur de [85.0 .. 98.5]
    const tDojiHTF = 1700000000 + 21 * 14400; // Début de la fenêtre du Doji HTF
    const bougiesOB: Bougie[] = [
      // Padding neutre
      { time: tDojiHTF - 900 * 2, open: 94, high: 95, low: 93, close: 94, volume: 50 },
      { time: tDojiHTF - 900 * 1, open: 94, high: 95, low: 93, close: 94, volume: 50 },
      // OB #2 (profond, Dernier OB proche du SL_HTF=85) : rouge [87.0 .. 89.0] suivie d'impulsion verte > 89.0
      { time: tDojiHTF + 900 * 1, open: 88.8, high: 89.0, low: 87.0, close: 87.2, volume: 80 },
      { time: tDojiHTF + 900 * 2, open: 87.2, high: 94.0, low: 87.2, close: 93.5, volume: 120 },
      { time: tDojiHTF + 900 * 3, open: 93.5, high: 96.0, low: 93.0, close: 95.5, volume: 90 },
      // OB #1 (plus haut, proche du prix) : rouge [94.0 .. 96.0] suivie d'impulsion verte > 96.0 (avec FVG car bImp2.low 96.5 > 96.0)
      { time: tDojiHTF + 900 * 4, open: 95.8, high: 96.0, low: 94.0, close: 94.2, volume: 80 },
      { time: tDojiHTF + 900 * 5, open: 94.2, high: 97.5, low: 94.2, close: 97.2, volume: 110 },
      { time: tDojiHTF + 900 * 6, open: 97.2, high: 99.0, low: 96.5, close: 98.0, volume: 90 },
      // Consolidation avant tConfHTF (reste >= 97 sans toucher OB #1)
      { time: tConfHTF - 900, open: 98.0, high: 99.5, low: 97.5, close: 98.5, volume: 50 },
      { time: tConfHTF, open: 98.5, high: 99.5, low: 97.5, close: 98.5, volume: 50 },
      // APRÈS confirmation HTF :
      // Bougie +1 : traverse OB #1 [94..96] de bout en bout (open=98, low=93.5 < SL 94.0) -> règle conservatrice = LOSS (-1R) !
      { time: tConfHTF + 900 * 1, open: 98.0, high: 98.2, low: 93.5, close: 93.8, volume: 100 },
      // Bougie +2 : descend toucher le bord externe de OB #2 (prixHaut = 89.0) sans toucher SL 87.0 (low = 87.5) !
      { time: tConfHTF + 900 * 2, open: 93.8, high: 94.0, low: 87.5, close: 90.0, volume: 100 },
      // Bougie +3 : propulse vers le Grand TP HTF (> 135) !
      { time: tConfHTF + 900 * 3, open: 90.0, high: 140.0, low: 89.5, close: 138.0, volume: 200 },
    ];

    const rapport = executerSimulationOrchestrateurSMC(bougiesOB, {
      capitalInitial: 10000,
      risquePourcent: 1.0,
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeLTF: '15m',
        timeframeOB: '15m',
        modeEntreeFractal: 'DIRECT_OB_CASCADE',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        niveauEntreeOB: 'BORD_EXTERNE',
        porteeDetectionOB: 'AVANT_CONFIRMATION_HTF',
        bougiesHTF,
        bougiesLTF: bougiesOB,
        bougiesOB,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });

    expect(rapport.totalTrades).toBe(2);
    // Trade 1 sur OB #1 : entrée bord externe 96.0, SL 94.0, traversé en 1 bougie -> PERDANT conservateur
    expect(rapport.trades[0].prixEntree).toBe(96.0);
    expect(rapport.trades[0].stopLoss).toBe(94.0);
    expect(rapport.trades[0].resultat).toBe('loss');
    expect(rapport.trades[0].metaFractal?.rangOBDepuisPrix).toBe(1);
    expect(rapport.trades[0].metaFractal?.obAvecFVG).toBe(true);

    // Trade 2 en cascade sur OB #2 (Dernier OB) : entrée bord externe 89.0, SL 87.0 -> GAGNANT au Grand TP
    expect(rapport.trades[1].prixEntree).toBe(89.0);
    expect(rapport.trades[1].stopLoss).toBe(87.0);
    expect(rapport.trades[1].resultat).toBe('win');
    expect(rapport.trades[1].metaFractal?.rangOBDepuisPrix).toBe(2);
    expect(rapport.trades[1].metaFractal?.estDernierOB).toBe(true);

    // Analytics OB bien calculés
    expect(rapport.analyticsOrderBlocks).toBeDefined();
    const statOB1 = rapport.analyticsOrderBlocks?.parRangDepuisPrix.find((l) => l.cle === 'OB_1');
    const statOB2 = rapport.analyticsOrderBlocks?.parRangDepuisPrix.find((l) => l.cle === 'OB_2');
    expect(statOB1?.perdants).toBe(1);
    expect(statOB2?.gagnants).toBe(1);
    expect(rapport.analyticsOrderBlocks?.cascade.tauxReussiteApresEchecs).toBe(100);
  });

  it('DIRECT_DERNIER_OB et DIRECT_OB_RANG_MIN ignorent OB #1 et n’entrent que sur OB #2 (Dernier OB)', () => {
    const { bougiesHTF, tConfHTF } = creerBougiesHTFAchat();
    const tDojiHTF = 1700000000 + 21 * 14400;
    const bougiesOB: Bougie[] = [
      { time: tDojiHTF - 900 * 2, open: 94, high: 95, low: 93, close: 94, volume: 50 },
      { time: tDojiHTF - 900 * 1, open: 94, high: 95, low: 93, close: 94, volume: 50 },
      { time: tDojiHTF + 900 * 1, open: 88.8, high: 89.0, low: 87.0, close: 87.2, volume: 80 },
      { time: tDojiHTF + 900 * 2, open: 87.2, high: 94.0, low: 87.2, close: 93.5, volume: 120 },
      { time: tDojiHTF + 900 * 4, open: 95.8, high: 96.0, low: 94.0, close: 94.2, volume: 80 },
      { time: tDojiHTF + 900 * 5, open: 94.2, high: 97.5, low: 94.2, close: 97.2, volume: 110 },
      { time: tConfHTF, open: 98.0, high: 99.0, low: 97.5, close: 98.5, volume: 50 },
      // OB #1 perdant ignoré + OB #2 touché proprement puis Grand TP
      { time: tConfHTF + 900 * 1, open: 98.0, high: 98.2, low: 93.5, close: 93.8, volume: 100 },
      { time: tConfHTF + 900 * 2, open: 93.8, high: 94.0, low: 87.5, close: 90.0, volume: 100 },
      { time: tConfHTF + 900 * 3, open: 90.0, high: 140.0, low: 89.5, close: 138.0, volume: 200 },
    ];

    for (const mode of ['DIRECT_DERNIER_OB', 'DIRECT_OB_RANG_MIN'] as const) {
      const rapport = executerSimulationOrchestrateurSMC(bougiesOB, {
        capitalInitial: 10000,
        risquePourcent: 1.0,
        modeFractal: {
          actif: true,
          timeframeHTF: '4h',
          timeframeOB: '15m',
          modeEntreeFractal: mode,
          rangMinOB: 2,
          plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
          bougiesHTF,
          bougiesLTF: bougiesOB,
          bougiesOB,
        },
        parametresSMC: {
          activerFiltreTaille: false,
          exigerAutorouteUOP: false,
          activerFiltrePlageTP: false,
        },
      });

      expect(rapport.totalTrades).toBe(1);
      expect(rapport.trades[0].prixEntree).toBe(89.0);
      expect(rapport.trades[0].resultat).toBe('win');
      expect(rapport.trades[0].metaFractal?.rangOBDepuisPrix).toBe(2);
    }
  });

  it('plageRechercheHTF = SL_VERS_CLOTURE_B2 exclut un setup au-dessus de Close(B2_HTF) contrairement à PLAGE_RANGE_DOJI', () => {
    const { bougiesHTF, tConfHTF } = creerBougiesHTFAchat();
    // En H4 : SL_HTF = 85.0, Close(B2) = 98.5, BorneRange = 112.5.
    // On place un setup LTF entre 102.0 et 106.0 (DANS Range Doji 112.5, mais AU-DESSUS de Close(B2) 98.5 !)
    const bougiesLTF: Bougie[] = [];
    for (let j = 0; j < 15; j++) {
      bougiesLTF.push({
        time: tConfHTF + j * 900,
        open: 105,
        high: 106,
        low: 104,
        close: 105,
        volume: 50,
      });
    }
    bougiesLTF.push({ time: tConfHTF + 15 * 900, open: 105, high: 105, low: 101.0, close: 101.2, volume: 50 });
    bougiesLTF.push({ time: tConfHTF + 16 * 900, open: 101.2, high: 105, low: 101.2, close: 104.8, volume: 50 });
    bougiesLTF.push({ time: tConfHTF + 17 * 900, open: 104.8, high: 106, low: 103.5, close: 105.5, volume: 50 });
    bougiesLTF.push({ time: tConfHTF + 18 * 900, open: 105.5, high: 106.5, low: 104, close: 106.0, volume: 50 });
    bougiesLTF.push({ time: tConfHTF + 19 * 900, open: 106.0, high: 107.0, low: 105, close: 106.5, volume: 50 });
    bougiesLTF.push({ time: tConfHTF + 20 * 900, open: 106.5, high: 140.0, low: 106, close: 138.0, volume: 100 });

    const rapportRangeDoji = executerSimulationOrchestrateurSMC(bougiesLTF, {
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeConfirmation: '15m',
        modeEntreeFractal: 'CONFIRMATION_DOJI_LTF',
        plageRechercheHTF: 'PLAGE_RANGE_DOJI',
        bougiesHTF,
        bougiesLTF,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(rapportRangeDoji.totalTrades).toBe(1);

    const rapportClotureB2 = executerSimulationOrchestrateurSMC(bougiesLTF, {
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeConfirmation: '15m',
        modeEntreeFractal: 'CONFIRMATION_DOJI_LTF',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        bougiesHTF,
        bougiesLTF,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(rapportClotureB2.totalTrades).toBe(0);
  });

  it('porteeDetectionOB : distingue OB formés avant conf. HTF vs nouveaux OB formés après conf. HTF', () => {
    const { bougiesHTF, tConfHTF } = creerBougiesHTFAchat();
    // Aucun OB avant tConfHTF ; un OB [91..93] naît APRÈS tConfHTF (tConfHTF + 2..3), puis est retesté à tConfHTF + 5 !
    const bougiesOB: Bougie[] = [
      { time: tConfHTF - 900 * 2, open: 97, high: 98, low: 96, close: 97, volume: 50 },
      { time: tConfHTF - 900 * 1, open: 97, high: 98, low: 96, close: 97, volume: 50 },
      { time: tConfHTF, open: 97, high: 98, low: 96, close: 97, volume: 50 },
      // Nouvel OB formé APRÈS confirmation HTF :
      { time: tConfHTF + 900 * 1, open: 92.8, high: 93.0, low: 91.0, close: 91.2, volume: 90 },
      { time: tConfHTF + 900 * 2, open: 91.2, high: 95.5, low: 91.2, close: 95.0, volume: 120 },
      // Bougie +3 : ne touche pas l'OB
      { time: tConfHTF + 900 * 3, open: 95.0, high: 96.0, low: 94.0, close: 95.2, volume: 60 },
      // Bougie +4 : reteste le bord externe 93.0 (low 91.8 > SL 91.0) puis part au Grand TP HTF
      { time: tConfHTF + 900 * 4, open: 95.2, high: 95.3, low: 91.8, close: 93.5, volume: 100 },
      { time: tConfHTF + 900 * 5, open: 93.5, high: 140.0, low: 93.0, close: 138.0, volume: 180 },
    ];

    const rapportAvantSeulement = executerSimulationOrchestrateurSMC(bougiesOB, {
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeOB: '15m',
        modeEntreeFractal: 'DIRECT_OB_CASCADE',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        porteeDetectionOB: 'AVANT_CONFIRMATION_HTF',
        bougiesHTF,
        bougiesLTF: bougiesOB,
        bougiesOB,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(rapportAvantSeulement.totalTrades).toBe(0);

    const rapportAvantEtApres = executerSimulationOrchestrateurSMC(bougiesOB, {
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeOB: '15m',
        modeEntreeFractal: 'DIRECT_OB_CASCADE',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        porteeDetectionOB: 'AVANT_ET_APRES_CONFIRMATION_HTF',
        bougiesHTF,
        bougiesLTF: bougiesOB,
        bougiesOB,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(rapportAvantEtApres.totalTrades).toBe(1);
    expect(rapportAvantEtApres.trades[0].prixEntree).toBe(93.0);
    expect(rapportAvantEtApres.trades[0].resultat).toBe('win');
  });

  it('executerTournoiVariantesFractales compare les 6 variantes et combine UT OB (30m) + UT Confirmation (15m)', () => {
    const { bougiesHTF, tConfHTF } = creerBougiesHTFAchat();
    const tDojiHTF = 1700000000 + 21 * 14400;
    const bougiesOB30m: Bougie[] = [
      { time: tDojiHTF - 1800, open: 94, high: 95, low: 93, close: 94, volume: 50 },
      { time: tDojiHTF + 1800 * 1, open: 90.8, high: 91.0, low: 89.0, close: 89.2, volume: 80 },
      { time: tDojiHTF + 1800 * 2, open: 89.2, high: 96.0, low: 89.2, close: 95.5, volume: 120 },
      { time: tConfHTF, open: 96.0, high: 97.0, low: 95.5, close: 96.5, volume: 60 },
      { time: tConfHTF + 1800 * 1, open: 96.5, high: 96.8, low: 90.0, close: 92.0, volume: 100 },
      { time: tConfHTF + 1800 * 2, open: 92.0, high: 140.0, low: 91.5, close: 138.0, volume: 200 },
    ];

    const bougiesConf15m: Bougie[] = [];
    for (let j = 0; j < 15; j++) {
      bougiesConf15m.push({ time: tConfHTF + j * 900, open: 92, high: 93, low: 90.5, close: 92, volume: 50 });
    }
    bougiesConf15m.push({ time: tConfHTF + 15 * 900, open: 92, high: 92, low: 89.2, close: 89.5, volume: 50 });
    bougiesConf15m.push({ time: tConfHTF + 16 * 900, open: 89.5, high: 92, low: 89.5, close: 91.8, volume: 50 });
    bougiesConf15m.push({ time: tConfHTF + 17 * 900, open: 91.8, high: 93, low: 90.0, close: 92.5, volume: 50 });
    bougiesConf15m.push({ time: tConfHTF + 18 * 900, open: 92.5, high: 93.2, low: 90.5, close: 92.8, volume: 50 });
    bougiesConf15m.push({ time: tConfHTF + 19 * 900, open: 92.8, high: 93.5, low: 91.0, close: 93.0, volume: 50 });
    bougiesConf15m.push({ time: tConfHTF + 20 * 900, open: 93.0, high: 140.0, low: 92.5, close: 138.0, volume: 150 });

    const tournoi = executerTournoiVariantesFractales(bougiesConf15m, {
      capitalInitial: 10000,
      risquePourcent: 1.0,
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeOB: '30m',
        timeframeConfirmation: '15m',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        bougiesHTF,
        bougiesLTF: bougiesConf15m,
        bougiesOB: bougiesOB30m,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });

    expect(tournoi).toHaveLength(6);
    const ids = tournoi.map((t) => t.id);
    expect(ids).toContain('htf-pur');
    expect(ids).toContain('direct-ob-cascade');
    expect(ids).toContain('direct-ob-sans-1');
    expect(ids).toContain('direct-dernier-ob');
    expect(ids).toContain('conf-doji-plage');
    expect(ids).toContain('conf-doji-ob');

    // Vérifier aussi le mode Confirmation Doji 15m filtré par un OB 30m
    const rapportMixte = executerSimulationOrchestrateurSMC(bougiesConf15m, {
      modeFractal: {
        actif: true,
        timeframeHTF: '4h',
        timeframeOB: '30m',
        timeframeConfirmation: '15m',
        modeEntreeFractal: 'CONFIRMATION_DOJI_LTF',
        filtreZoneOB: 'TOUT_OB_PROTEGE',
        plageRechercheHTF: 'SL_VERS_CLOTURE_B2',
        bougiesHTF,
        bougiesLTF: bougiesConf15m,
        bougiesOB: bougiesOB30m,
      },
      parametresSMC: {
        activerFiltreTaille: false,
        exigerAutorouteUOP: false,
        activerFiltrePlageTP: false,
      },
    });
    expect(rapportMixte.totalTrades).toBe(1);
    expect(rapportMixte.trades[0].metaFractal?.timeframeOB).toBe('30m');
    expect(rapportMixte.trades[0].metaFractal?.timeframeConfirmation).toBe('15m');
    expect(rapportMixte.trades[0].metaFractal?.rangOBDepuisPrix).toBe(1);
  });
});
