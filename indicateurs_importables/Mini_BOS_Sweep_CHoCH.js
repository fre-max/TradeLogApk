/**
 * ==============================================================================
 * INDICATEUR SCRIPTABLE AUTONOME : MINI-BOS APRÈS SWEEP (CHoCH H1 MTF)
 * Version 1.1.0 — 100 % autonome & compatible import direct sur smartphone APK
 *
 * Rôle :
 *  1. Repère les pivots de liquidité vierges (Creux SSL et Sommets BSL) sur le graphique (ex: H4).
 *  2. Dès qu'un Sweep BSL ou SSL est détecté, bascule automatiquement en H1 (reconstruit depuis M1)
 *     pour chercher le premier Mini-BOS / CHoCH de retournement.
 *  3. Projette la ligne de Sweep (pointillés ambre), la zone de Sweep et le niveau exact du CHoCH H1
 *     directement sur ton graphique H4, avec badge de violence en ATR (🔥).
 * ==============================================================================
 */
return {
  calculer: function (contexte) {
    const { bougies, parametres, donneesM1, timeframe } = contexte;
    if (!bougies || bougies.length < 20) {
      return { donnees: { signaux: [] }, primitives: { boites: [], lignes: [], labels: [] } };
    }

    // Si le moteur natif est disponible dans l'application, on l'appelle directement avec donneesM1
    if (typeof calculerMiniBosSweepChoch === 'function') {
      const res = calculerMiniBosSweepChoch(bougies, {
        ...(parametres || {}),
        donneesM1: donneesM1,
        chartTimeframe: timeframe,
      });
      return {
        donnees: res,
        primitives: res.primitives,
        typeSpecial: 'mini-bos-sweep-choch'
      };
    }

    // ── Mode autonome de secours (si importé sur une ancienne version APK) ──
    const params = parametres || {};
    const timeframeChochDemande = String(params.timeframeChoch || 'H1').trim().toUpperCase();
    const profondeurLiq = Math.max(2, Math.round(Number(params.profondeurLiquidite ?? 5)));
    const maxBougiesSweepHTF = Math.max(1, Math.round(Number(params.maxBougiesSweep ?? 5)));
    const exigerReintegration = Boolean(params.exigerReintegrationSweep);
    const profondeurMicro = Math.max(1, Math.round(Number(params.profondeurMicroStructure ?? 2)));
    const delaiMaxChoch = Math.max(2, Math.round(Number(params.delaiMaxMiniBos ?? 24)));
    const ratioCorpsMinATR = Math.max(0, Number(params.ratioCorpsMinATR ?? 0));
    const ratioCorpsRangeMin = Math.max(0, Number(params.ratioCorpsRangeMin ?? 0));
    const seuilBadgeViolentATR = Math.max(0.5, Number(params.seuilBadgeViolentATR ?? 1.2));
    const activerAchat = params.activerAchat !== false;
    const activerVente = params.activerVente !== false;
    const maxLookback = Math.min(bougies.length, Math.max(50, Math.round(Number(params.maxLookbackBars ?? 1000))));
    const afficherLigneLiquidite = params.afficherLigneLiquidite !== false;
    const afficherZoneSweep = params.afficherZoneSweep !== false;
    const afficherLabelDetaille = params.afficherLabelDetaille !== false;

    function toSec(t) {
      if (typeof t === 'number') return t > 1e12 ? Math.floor(t / 1000) : t;
      const ms = Date.parse(String(t));
      return Number.isNaN(ms) ? 0 : Math.floor(ms / 1000);
    }

    function tfSec(tf) {
      const n = String(tf || '4H').trim().toUpperCase();
      const map = { '1M': 60, M1: 60, '5M': 300, M5: 300, '15M': 900, M15: 900, '30M': 1800, M30: 1800, '1H': 3600, H1: 3600, '4H': 14400, H4: 14400, '1D': 86400, D1: 86400 };
      return map[n] || 14400;
    }

    const tempsGraphSec = bougies.map(function (b) { return toSec(b.time); });
    const chartSec = tfSec(timeframe);
    const chochSec = tfSec(timeframeChochDemande);

    // Reconstruction H1/LTF autonome depuis donneesM1 si disponible
    let modeMTF = false;
    let bougiesChoch = bougies;
    let tempsChochSec = tempsGraphSec;
    let labelTF = timeframe ? String(timeframe).toUpperCase() : 'ACTUEL';

    if (timeframeChochDemande !== 'ACTUEL' && Array.isArray(donneesM1) && donneesM1.length >= 60 && chartSec > chochSec) {
      const idxDebG = Math.max(0, bougies.length - maxLookback);
      const tDeb = Math.max(0, tempsGraphSec[idxDebG] - 72 * 3600);
      const tFin = tempsGraphSec[tempsGraphSec.length - 1] + Math.max(0, chartSec - 60);
      const buckets = new Map();
      for (let i = 0; i < donneesM1.length; i++) {
        const ts = toSec(donneesM1[i].time);
        if (ts < tDeb) continue;
        if (ts > tFin) break;
        const slot = Math.floor(ts / chochSec) * chochSec;
        const m = donneesM1[i];
        const ex = buckets.get(slot);
        if (!ex) buckets.set(slot, { time: slot, open: m.open, high: m.high, low: m.low, close: m.close });
        else {
          if (m.high > ex.high) ex.high = m.high;
          if (m.low < ex.low) ex.low = m.low;
          ex.close = m.close;
        }
      }
      const agg = Array.from(buckets.values()).sort(function (a, b) { return a.time - b.time; });
      if (agg.length >= 20) {
        modeMTF = true;
        bougiesChoch = agg;
        tempsChochSec = agg.map(function (b) { return b.time; });
        labelTF = timeframeChochDemande;
      }
    }

    const ratioTF = modeMTF ? Math.max(1, Math.round(chartSec / chochSec)) : 1;
    const maxBougiesSweepChoch = maxBougiesSweepHTF * ratioTF;

    // ATR 14 sur le timeframe du CHoCH
    const atr = new Array(bougiesChoch.length).fill(0);
    for (let i = 0; i < bougiesChoch.length; i++) {
      const b = bougiesChoch[i];
      if (i === 0) atr[0] = Math.max(0.00001, b.high - b.low);
      else {
        const pc = bougiesChoch[i - 1].close;
        const tr = Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
        atr[i] = i < 14 ? (atr[i - 1] * i + tr) / (i + 1) : (atr[i - 1] * 13 + tr) / 14;
      }
    }

    function estSommet(arr, idx, prof) {
      if (idx - prof < 0 || idx + prof >= arr.length) return false;
      const h = arr[idx].high;
      for (let k = 1; k <= prof; k++) if (arr[idx - k].high > h || arr[idx + k].high >= h) return false;
      return true;
    }
    function estCreux(arr, idx, prof) {
      if (idx - prof < 0 || idx + prof >= arr.length) return false;
      const l = arr[idx].low;
      for (let k = 1; k <= prof; k++) if (arr[idx - k].low < l || arr[idx + k].low <= l) return false;
      return true;
    }
    function projeter(tsSec) {
      let g = 0, d = tempsGraphSec.length - 1, res = 0;
      while (g <= d) {
        const m = (g + d) >>> 1;
        if (tempsGraphSec[m] <= tsSec) { res = m; g = m + 1; } else d = m - 1;
      }
      return { index: res, time: bougies[res].time };
    }
    function premierApres(tsSec) {
      let g = 0, d = tempsChochSec.length - 1, res = tempsChochSec.length;
      while (g <= d) {
        const m = (g + d) >>> 1;
        if (tempsChochSec[m] >= tsSec) { res = m; d = m - 1; } else g = m + 1;
      }
      return res;
    }
    function trouverMicro(idxSweep, dir, tempsDebLiqSec) {
      const bBasse = Math.max(profondeurMicro, idxSweep - 48);
      const bHaute = Math.min(idxSweep - 1, bougiesChoch.length - 1 - profondeurMicro);
      for (let p = bHaute; p >= bBasse; p--) {
        if (tempsChochSec[p] < tempsDebLiqSec) break;
        if (dir === 'ACHAT') {
          let ok = true, hR = bougiesChoch[p].high;
          for (let k = 1; k <= profondeurMicro; k++) if (p - k < 0 || p + k > idxSweep || bougiesChoch[p - k].high > hR || bougiesChoch[p + k].high >= hR) { ok = false; break; }
          if (ok && hR > bougiesChoch[idxSweep].low) return { index: p, prix: hR };
        } else {
          let ok = true, lR = bougiesChoch[p].low;
          for (let k = 1; k <= profondeurMicro; k++) if (p - k < 0 || p + k > idxSweep || bougiesChoch[p - k].low < lR || bougiesChoch[p + k].low <= lR) { ok = false; break; }
          if (ok && lR < bougiesChoch[idxSweep].high) return { index: p, prix: lR };
        }
      }
      const dSec = Math.max(bBasse, idxSweep - Math.max(3, profondeurMicro + 2));
      if (dSec >= idxSweep) return null;
      let mI = dSec, mP = dir === 'ACHAT' ? bougiesChoch[dSec].high : bougiesChoch[dSec].low;
      for (let p = dSec + 1; p < idxSweep; p++) {
        if (dir === 'ACHAT' && bougiesChoch[p].high > mP) { mP = bougiesChoch[p].high; mI = p; }
        else if (dir === 'VENTE' && bougiesChoch[p].low < mP) { mP = bougiesChoch[p].low; mI = p; }
      }
      return { index: mI, prix: mP };
    }

    // Étape A : Sweeps HTF
    const indexDebut = Math.max(profondeurLiq * 2, bougies.length - maxLookback);
    const ssl = [], bsl = [], sweeps = [];
    for (let i = indexDebut; i < bougies.length; i++) {
      const b = bougies[i];
      const idxP = i - profondeurLiq;
      if (idxP >= profondeurLiq) {
        if (estCreux(bougies, idxP, profondeurLiq)) { ssl.push({ type: 'SSL', prix: bougies[idxP].low, index: idxP, temps: bougies[idxP].time, tempsSec: tempsGraphSec[idxP], estBalaye: false }); if (ssl.length > 40) ssl.shift(); }
        if (estSommet(bougies, idxP, profondeurLiq)) { bsl.push({ type: 'BSL', prix: bougies[idxP].high, index: idxP, temps: bougies[idxP].time, tempsSec: tempsGraphSec[idxP], estBalaye: false }); if (bsl.length > 40) bsl.shift(); }
      }
      if (activerAchat) {
        let sB = null;
        for (let k = ssl.length - 1; k >= 0; k--) if (!ssl[k].estBalaye && b.low < ssl[k].prix) { ssl[k].estBalaye = true; if (!sB || ssl[k].prix < sB.prix) sB = ssl[k]; }
        if (sB) sweeps.push({ direction: 'ACHAT', pivotLiq: sB, indexHTF: i, tempsSec: tempsGraphSec[i] });
      }
      if (activerVente) {
        let bB = null;
        for (let k = bsl.length - 1; k >= 0; k--) if (!bsl[k].estBalaye && b.high > bsl[k].prix) { bsl[k].estBalaye = true; if (!bB || bsl[k].prix > bB.prix) bB = bsl[k]; }
        if (bB) sweeps.push({ direction: 'VENTE', pivotLiq: bB, indexHTF: i, tempsSec: tempsGraphSec[i] });
      }
    }

    // Étape B : CHoCH en H1/LTF
    const signaux = [];
    const deja = new Set();
    for (const evt of sweeps) {
      const estAchat = evt.direction === 'ACHAT';
      const nivPrix = evt.pivotLiq.prix;
      const idxDep = modeMTF ? premierApres(evt.tempsSec) : evt.indexHTF;
      if (idxDep >= bougiesChoch.length) continue;

      let idxSw = -1;
      const finB = Math.min(bougiesChoch.length - 1, idxDep + ratioTF + 1);
      for (let j = idxDep; j <= finB; j++) {
        if (estAchat ? bougiesChoch[j].low < nivPrix : bougiesChoch[j].high > nivPrix) { idxSw = j; break; }
      }
      if (idxSw === -1) idxSw = idxDep;

      const micro = trouverMicro(idxSw, evt.direction, evt.pivotLiq.tempsSec);
      if (!micro) continue;
      let mIdx = micro.index, mPrix = micro.prix, idxExt = idxSw;
      let pExt = estAchat ? bougiesChoch[idxSw].low : bougiesChoch[idxSw].high;
      let nbHors = 0, aReint = false;

      const lim = Math.min(bougiesChoch.length - 1, idxSw + delaiMaxChoch);
      for (let j = idxSw; j <= lim; j++) {
        const bj = bougiesChoch[j];
        if (estAchat) { if (bj.low < pExt) { pExt = bj.low; idxExt = j; } if (bj.low < nivPrix) nbHors++; if (bj.close > nivPrix) aReint = true; }
        else { if (bj.high > pExt) { pExt = bj.high; idxExt = j; } if (bj.high > nivPrix) nbHors++; if (bj.close < nivPrix) aReint = true; }
        if (nbHors > maxBougiesSweepChoch) break;

        const candM = j - profondeurMicro;
        if (candM > mIdx && candM < j) {
          if (estAchat && estSommet(bougiesChoch, candM, profondeurMicro) && bougiesChoch[candM].high < mPrix) { mIdx = candM; mPrix = bougiesChoch[candM].high; }
          else if (!estAchat && estCreux(bougiesChoch, candM, profondeurMicro) && bougiesChoch[candM].low > mPrix) { mIdx = candM; mPrix = bougiesChoch[candM].low; }
        }

        if ((estAchat ? bj.close > mPrix : bj.close < mPrix) && (!exigerReintegration || aReint)) {
          const corps = Math.abs(bj.close - bj.open);
          const range = Math.max(0.00001, bj.high - bj.low);
          const viol = Number((corps / Math.max(0.00001, atr[j])).toFixed(2));
          const net = Number((corps / range).toFixed(2));
          if (viol >= ratioCorpsMinATR && net >= ratioCorpsRangeMin) {
            const pSw = modeMTF ? projeter(tempsChochSec[idxExt]) : { index: idxExt, time: bougies[idxExt].time };
            const pMi = modeMTF ? projeter(tempsChochSec[mIdx]) : { index: mIdx, time: bougies[mIdx].time };
            const pSi = modeMTF ? projeter(tempsChochSec[j]) : { index: j, time: bougies[j].time };
            const cle = evt.direction + '-' + pSi.index + '-' + Math.round(mPrix * 100000);
            if (!deja.has(cle)) {
              deja.add(cle);
              signaux.push({
                id: 'choch-' + (estAchat ? 'buy' : 'sell') + '-' + pSi.index + '-' + j,
                direction: evt.direction, timeframeChoch: labelTF,
                tempsPivotLiquidite: evt.pivotLiq.temps, niveauLiquidite: nivPrix,
                tempsSweep: pSw.time, prixExtremeSweep: pExt,
                tempsMicroPivot: pMi.time, niveauMiniBos: mPrix,
                indexSignal: pSi.index, tempsSignal: pSi.time, prixEntree: bj.close,
                violenceATR: viol, netteteCorps: net, estViolent: viol >= seuilBadgeViolentATR && net >= 0.6
              });
            }
          }
          break;
        }
      }
    }

    const boites = [], lignes = [], labels = [];
    const tagTF = modeMTF ? (' ' + labelTF) : '';
    for (const sig of signaux) {
      const estAchat = sig.direction === 'ACHAT';
      const coul = estAchat ? '#10b981' : '#ef4444';
      if (afficherLigneLiquidite) {
        lignes.push({ id: sig.id + '-liq', prix: sig.niveauLiquidite, dateDebut: sig.tempsPivotLiquidite, dateFin: sig.tempsSweep, couleur: '#f59e0b', epaisseur: 1.5, style: 'dashed', label: estAchat ? '💰 SSL Sweep' : '💰 BSL Sweep' });
      }
      if (afficherZoneSweep) {
        boites.push({ id: sig.id + '-zone', prixHaut: Math.max(sig.niveauLiquidite, sig.prixExtremeSweep), prixBas: Math.min(sig.niveauLiquidite, sig.prixExtremeSweep), dateDebut: sig.tempsSweep, dateFin: sig.tempsSignal, couleurFond: 'rgba(245, 158, 11, 0.14)', couleurBordure: 'rgba(245, 158, 11, 0.55)' });
      }
      lignes.push({ id: sig.id + '-bos', prix: sig.niveauMiniBos, dateDebut: sig.tempsMicroPivot, dateFin: sig.tempsSignal, couleur: coul, epaisseur: sig.estViolent ? 2.6 : 1.8, style: 'solid', label: (sig.estViolent ? '🔥 CHoCH' : '⚡ CHoCH') + tagTF });
      const bgSig = bougies[sig.indexSignal];
      const icone = estAchat ? (sig.estViolent ? '🔥⬆️' : '⬆️') : (sig.estViolent ? '🔥⬇️' : '⬇️');
      labels.push({
        id: sig.id + '-lbl', prix: estAchat ? bgSig.low : bgSig.high, date: sig.tempsSignal,
        texte: afficherLabelDetaille ? (icone + ' CHoCH' + tagTF + ' (' + sig.violenceATR + 'x ATR)') : (icone + ' CHoCH' + tagTF),
        couleur: coul, couleurFond: estAchat ? 'rgba(16, 185, 129, 0.18)' : 'rgba(239, 68, 68, 0.18)',
        position: estAchat ? 'below' : 'above'
      });
    }

    return {
      donnees: { signaux: signaux, timeframeChochEffectif: labelTF },
      primitives: { boites: boites, lignes: lignes, labels: labels },
      typeSpecial: 'mini-bos-sweep-choch'
    };
  }
};
