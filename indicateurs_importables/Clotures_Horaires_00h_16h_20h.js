/**
 * ==============================================================================
 * INDICATEUR SCRIPTABLE AUTONOME : CLÔTURES HORAIRES (00h / 16h / 20h)
 *
 * 💡 UTILISATION DANS L'APP :
 * 1. Backtest → Indicateurs → Importer → sélectionnez ce fichier .js.
 * 2. Fonctionne sur M1, M5, M15, M30, H1, H2, H4 (désactivé automatiquement au-dessus de H4).
 *
 * Repère chaque bougie dont l'heure de CLÔTURE exacte est :
 * - 00h00 (Violet #a855f7)
 * - 16h00 (Cyan   #06b6d4)
 * - 20h00 (Ambre  #f59e0b)
 * ==============================================================================
 */
return {
  calculer: function (contexte) {
    const { bougies, parametres, timeframe } = contexte;
    if (!bougies || bougies.length === 0) {
      return { donnees: { totalDetectees: 0 }, primitives: { boites: [], lignes: [], labels: [] } };
    }

    const params = parametres || {};
    const activer00h = params.activer00h !== false;
    const activer16h = params.activer16h !== false;
    const activer20h = params.activer20h !== false;
    const decalageUtcHeures = Number.isFinite(Number(params.decalageUtcHeures))
      ? Number(params.decalageUtcHeures)
      : 0;

    // Conversion d'une UT texte en secondes (secours sur la médiane des écarts)
    function dureeDepuisTf(tfBrut) {
      const tf = String(tfBrut || '').trim().toUpperCase();
      if (tf === '1M') return tfBrut === '1M' ? 2592000 : 60;
      if (tf === 'M1') return 60;
      if (tf === 'M5' || tf === '5M') return 300;
      if (tf === 'M15' || tf === '15M') return 900;
      if (tf === 'M30' || tf === '30M') return 1800;
      if (tf === 'H1' || tf === '1H') return 3600;
      if (tf === 'H2' || tf === '2H') return 7200;
      if (tf === 'H4' || tf === '4H') return 14400;
      if (tf === 'D1' || tf === '1D') return 86400;
      if (tf === 'W1' || tf === '1W') return 604800;
      return 0;
    }

    function versSecondes(t) {
      if (typeof t === 'number' && Number.isFinite(t)) return t > 1e11 ? Math.floor(t / 1000) : Math.floor(t);
      const ms = Date.parse(String(t || ''));
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
    }

    let dureeSec = dureeDepuisTf(timeframe);
    if (dureeSec === 0) {
      const diffs = [];
      for (let i = 1; i < Math.min(bougies.length, 60); i++) {
        const d = versSecondes(bougies[i].time) - versSecondes(bougies[i - 1].time);
        if (d > 0 && d <= 86400) diffs.push(d);
      }
      diffs.sort((a, b) => a - b);
      dureeSec = diffs.length > 0 ? diffs[Math.floor(diffs.length / 2)] : 3600;
    }

    if (dureeSec > 14400) {
      return { donnees: { totalDetectees: 0 }, primitives: { boites: [], lignes: [], labels: [] } };
    }

    const styles = {
      0: { couleur: '#a855f7', fond: 'rgba(168, 85, 247, 0.22)' },
      16: { couleur: '#06b6d4', fond: 'rgba(6, 182, 212, 0.22)' },
      20: { couleur: '#f59e0b', fond: 'rgba(245, 158, 11, 0.24)' },
    };

    const decalageSec = Math.round(decalageUtcHeures * 3600);
    const boites = [];
    const labels = [];

    for (let i = 0; i < bougies.length; i++) {
      const b = bougies[i];
      const tOuv = versSecondes(b.time);
      if (tOuv <= 0) continue;

      const tClo = tOuv + dureeSec;
      const d = new Date((tClo + decalageSec) * 1000);
      const heure = d.getUTCHours();
      const minute = d.getUTCMinutes();
      if (minute !== 0) continue;

      if ((heure === 0 && !activer00h) || (heure === 16 && !activer16h) || (heure === 20 && !activer20h)) {
        continue;
      }
      if (!styles[heure]) continue;

      const labelHeure = (heure < 10 ? '0' : '') + heure + 'h';
      boites.push({
        id: 'cloture-' + heure + '-' + tOuv,
        prixHaut: b.high,
        prixBas: b.low,
        dateDebut: b.time,
        dateFin: b.time,
        couleurFond: styles[heure].fond,
        couleurBordure: styles[heure].couleur,
      });

      labels.push({
        id: 'lbl-cloture-' + heure + '-' + tOuv,
        prix: b.high,
        date: b.time,
        texte: labelHeure,
        couleur: '#ffffff',
        couleurFond: styles[heure].couleur,
        position: 'above',
      });
    }

    return {
      donnees: { totalDetectees: boites.length, dureeBougieSec: dureeSec, decalageUtcHeures },
      primitives: { boites, lignes: [], labels },
    };
  },
};
