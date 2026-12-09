/**
 * Module central de calcul des frais de courtier (spread + commission).
 *
 * Pourquoi ce module existe :
 * Sur les petites unités de temps (ex: M15 avec un Stop Loss médian de 7 pips),
 * un spread réel de 1 pip retire 0.14R à chaque trade — assez pour effacer
 * complètement une espérance brute de +0.13R.
 * En H4 (Stop Loss médian de 47 pips), le même spread de 1 pip ne retire que 0.02R.
 *
 * Ce module permet de mesurer partout dans l'application (Replay manuel, Bot Studio
 * et indicateur Order Blocks) le coût réel en R, le R:R net après frais, et d'alerter
 * le trader dès que les frais deviennent dangereux par rapport à la taille du Stop Loss.
 */

export type NiveauAlerteFrais = 'OK' | 'ATTENTION' | 'DANGER';

export interface ParametresImpactFrais {
  prixEntree: number;
  stopLoss: number;
  takeProfit?: number;
  direction: 'long' | 'short';
  paire?: string;
  spreadPips: number;
  commissionPips?: number;
}

export interface ResultatImpactFrais {
  taillePip: number;
  tailleStopLossPips: number;
  fraisTotalPips: number;
  coutFraisPrix: number;
  coutFraisEnR: number;
  rrBrut: number;
  rrNet: number;
  niveauAlerte: NiveauAlerteFrais;
  messageAlerte: string;
}

export interface DiagnosticFraisStrategie {
  esperanceBruteR: number;
  esperanceNetteR: number;
  coutMoyenFraisEnR: number;
  stopLossMedianPips: number;
  fraisTotalPips: number;
  partEsperanceMangeePct: number;
  niveau: NiveauAlerteFrais;
  message: string;
}

/**
 * Détermine la taille d'un pip selon le nom de la paire ou l'ordre de grandeur du prix.
 *
 * Exemple :
 * obtenirTaillePip('EURUSD')       // 0.0001
 * obtenirTaillePip('USDJPY')       // 0.01
 * obtenirTaillePip('XAUUSD')       // 0.1
 * obtenirTaillePip(undefined, 150) // 0.01 (déduit automatiquement d'un prix type Yen)
 */
export function obtenirTaillePip(paire?: string, prixReference?: number): number {
  const symbole = (paire || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  if (symbole) {
    if (symbole.includes('JPY')) return 0.01;
    if (symbole.includes('XAU') || symbole.includes('GOLD')) return 0.1;
    if (symbole.includes('XAG') || symbole.includes('SILVER')) return 0.01;
    if (
      symbole.includes('US30') ||
      symbole.includes('NAS100') ||
      symbole.includes('SPX') ||
      symbole.includes('NDX') ||
      symbole.includes('DAX') ||
      symbole.includes('GER') ||
      symbole.includes('BTC') ||
      symbole.includes('ETH')
    ) {
      return 1.0;
    }
    return 0.0001;
  }

  // Repli si aucune paire n'est connue : estimation simple à partir du niveau de prix
  if (typeof prixReference === 'number' && Number.isFinite(prixReference)) {
    const prixAbsolu = Math.abs(prixReference);
    if (prixAbsolu >= 500) return 0.1;
    if (prixAbsolu >= 20) return 0.01;
  }

  return 0.0001;
}

/**
 * Retourne un spread réaliste par défaut (en pips) selon la paire tradée.
 *
 * Exemple :
 * obtenirSpreadDefautPips('EURUSD') // 1.0
 * obtenirSpreadDefautPips('XAUUSD') // 2.5
 */
export function obtenirSpreadDefautPips(paire?: string): number {
  const symbole = (paire || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!symbole) return 1.0;

  if (symbole.includes('XAU') || symbole.includes('GOLD')) return 2.5;
  if (
    symbole.includes('EURUSD') ||
    symbole.includes('USDJPY') ||
    symbole.includes('GBPUSD') ||
    symbole.includes('USDCHF') ||
    symbole.includes('AUDUSD') ||
    symbole.includes('USDCAD')
  ) {
    return 1.0;
  }

  return 1.5;
}

/**
 * Calcule l'impact exact des frais courtier (spread + commission) sur une position donnée.
 *
 * Exemple :
 * const impact = calculerImpactFraisCourtier({
 *   prixEntree: 1.1000,
 *   stopLoss: 1.0993,
 *   takeProfit: 1.1021,
 *   direction: 'long',
 *   paire: 'EURUSD',
 *   spreadPips: 1.0,
 * });
 * console.log(impact.tailleStopLossPips); // 7
 * console.log(impact.coutFraisEnR);       // 0.143 (soit ~0.14R mangés par le spread)
 * console.log(impact.niveauAlerte);       // 'DANGER'
 */
export function calculerImpactFraisCourtier(
  params: ParametresImpactFrais
): ResultatImpactFrais {
  // 1️⃣ Détermination de la taille du pip et des frais cumulés en pips
  const taillePip = obtenirTaillePip(params.paire, params.prixEntree);
  const spreadPropre = Math.max(0, Number(params.spreadPips) || 0);
  const commissionPropre = Math.max(0, Number(params.commissionPips) || 0);
  const fraisTotalPips = Number((spreadPropre + commissionPropre).toFixed(2));
  const coutFraisPrix = fraisTotalPips * taillePip;

  // 2️⃣ Calcul de la taille du Stop Loss (en prix et en pips)
  const distanceStopLossPrix = Math.abs(params.prixEntree - params.stopLoss);
  const tailleStopLossPips =
    taillePip > 0 ? Number((distanceStopLossPrix / taillePip).toFixed(1)) : 0;

  // 3️⃣ Coût réel des frais exprimé en fraction de R (1R = distance entrée <-> Stop Loss)
  const coutFraisEnR =
    distanceStopLossPrix > 1e-9 && coutFraisPrix > 0
      ? Number((coutFraisPrix / distanceStopLossPrix).toFixed(3))
      : 0;

  // 4️⃣ Calcul du R:R brut et du R:R net après déduction des frais
  let rrBrut = 0;
  if (typeof params.takeProfit === 'number' && distanceStopLossPrix > 1e-9) {
    const gainDirectionnel =
      params.direction === 'long'
        ? params.takeProfit - params.prixEntree
        : params.prixEntree - params.takeProfit;
    rrBrut = Number((Math.max(0, gainDirectionnel) / distanceStopLossPrix).toFixed(2));
  }
  const rrNet = Number(Math.max(0, rrBrut - coutFraisEnR).toFixed(2));

  // 5️⃣ Évaluation du niveau de risque lié au spread sur ce Stop Loss
  let niveauAlerte: NiveauAlerteFrais = 'OK';
  let messageAlerte =
    fraisTotalPips <= 0
      ? 'Simulation sans frais courtier.'
      : `Impact faible : ${fraisTotalPips} pip(s) sur un Stop Loss de ${tailleStopLossPips} pips ne retirent que ${coutFraisEnR.toFixed(2)}R.`;

  if (fraisTotalPips > 0 && coutFraisEnR >= 0.12) {
    niveauAlerte = 'DANGER';
    messageAlerte = `Stop Loss trop serré (${tailleStopLossPips} pips) : ${fraisTotalPips} pip(s) de frais retirent ${coutFraisEnR.toFixed(2)}R par trade ! Ce niveau de frais peut effacer la rentabilité.`;
  } else if (fraisTotalPips > 0 && coutFraisEnR >= 0.06) {
    niveauAlerte = 'ATTENTION';
    messageAlerte = `Frais sensibles : ${fraisTotalPips} pip(s) sur un Stop Loss de ${tailleStopLossPips} pips consomment ${coutFraisEnR.toFixed(2)}R par trade.`;
  }

  return {
    taillePip,
    tailleStopLossPips,
    fraisTotalPips,
    coutFraisPrix,
    coutFraisEnR,
    rrBrut,
    rrNet,
    niveauAlerte,
    messageAlerte,
  };
}

/**
 * Déduit le coût des frais courtier (exprimé en R) d'un résultat de trade en R.
 *
 * Exemple :
 * calculerResultatRNetApresFrais(3.0, 0.02)  // 2.98
 * calculerResultatRNetApresFrais(-1.0, 0.14) // -1.14
 */
export function calculerResultatRNetApresFrais(
  resultatRBrut: number,
  coutFraisEnR: number
): number {
  const frais = Math.max(0, Number(coutFraisEnR) || 0);
  return Number((resultatRBrut - frais).toFixed(3));
}

/**
 * Calcule la médiane d'une série de nombres (utile pour le Stop Loss médian en pips).
 *
 * Exemple :
 * calculerMediane([5, 7, 47]) // 7
 */
export function calculerMediane(valeurs: number[]): number {
  const propres = valeurs
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (propres.length === 0) return 0;

  const milieu = Math.floor(propres.length / 2);
  if (propres.length % 2 === 1) {
    return Number(propres[milieu].toFixed(1));
  }
  return Number(((propres[milieu - 1] + propres[milieu]) / 2).toFixed(1));
}

/**
 * Évalue si les frais de courtier menacent la rentabilité globale d'une stratégie backtestée.
 * Reprend directement le principe découvert en M15 (SL 7 pips -> 0.14R mangés, espérance effacée)
 * comparé au H4 (SL 47 pips -> 0.02R mangés, rentabilité intacte).
 *
 * Exemple :
 * const diag = evaluerAlerteFraisStrategie({
 *   esperanceBruteR: 0.13,
 *   coutMoyenFraisEnR: 0.14,
 *   stopLossMedianPips: 7,
 *   fraisTotalPips: 1,
 *   totalTrades: 3147,
 * });
 * console.log(diag.niveau); // 'DANGER'
 */
export function evaluerAlerteFraisStrategie(params: {
  esperanceBruteR: number;
  coutMoyenFraisEnR: number;
  stopLossMedianPips: number;
  fraisTotalPips: number;
  totalTrades: number;
}): DiagnosticFraisStrategie {
  const esperanceBruteR = Number((params.esperanceBruteR || 0).toFixed(3));
  const coutMoyenFraisEnR = Math.max(0, Number((params.coutMoyenFraisEnR || 0).toFixed(3)));
  const esperanceNetteR = Number((esperanceBruteR - coutMoyenFraisEnR).toFixed(3));
  const stopLossMedianPips = Number((params.stopLossMedianPips || 0).toFixed(1));
  const fraisTotalPips = Math.max(0, Number((params.fraisTotalPips || 0).toFixed(2)));

  const partEsperanceMangeePct =
    esperanceBruteR > 0
      ? Number(Math.min(999, (coutMoyenFraisEnR / esperanceBruteR) * 100).toFixed(1))
      : 0;

  if (fraisTotalPips <= 0 || params.totalTrades <= 0) {
    return {
      esperanceBruteR,
      esperanceNetteR,
      coutMoyenFraisEnR,
      stopLossMedianPips,
      fraisTotalPips,
      partEsperanceMangeePct: 0,
      niveau: 'OK',
      message:
        fraisTotalPips <= 0
          ? 'Aucun frais de courtier appliqué (spread et commission à 0 pip).'
          : 'Aucun trade clôturé pour évaluer les frais.',
    };
  }

  // Cas critique : les frais retournent une stratégie gagnante en perdante ou coûtent >= 0.12R / trade
  if (
    (esperanceBruteR > 0 && esperanceNetteR <= 0) ||
    coutMoyenFraisEnR >= 0.12 ||
    (esperanceBruteR > 0 && partEsperanceMangeePct >= 50)
  ) {
    const raison =
      esperanceBruteR > 0 && esperanceNetteR <= 0
        ? `Les frais effacent totalement l'espérance (+${esperanceBruteR.toFixed(2)}R brut ➔ ${esperanceNetteR.toFixed(2)}R net) !`
        : `Les frais consomment en moyenne ${coutMoyenFraisEnR.toFixed(2)}R par trade${esperanceBruteR > 0 ? ` (${partEsperanceMangeePct}% de l'espérance brute)` : ''}.`;

    return {
      esperanceBruteR,
      esperanceNetteR,
      coutMoyenFraisEnR,
      stopLossMedianPips,
      fraisTotalPips,
      partEsperanceMangeePct,
      niveau: 'DANGER',
      message: `Alerte frais courtier : avec un Stop Loss médian de ${stopLossMedianPips} pips et ${fraisTotalPips} pip(s) de frais, ${raison} Privilégiez une unité de temps plus haute ou un Stop Loss plus large.`,
    };
  }

  // Cas intermédiaire : frais notables mais pas mortels
  if (coutMoyenFraisEnR >= 0.06 || (esperanceBruteR > 0 && partEsperanceMangeePct >= 25)) {
    return {
      esperanceBruteR,
      esperanceNetteR,
      coutMoyenFraisEnR,
      stopLossMedianPips,
      fraisTotalPips,
      partEsperanceMangeePct,
      niveau: 'ATTENTION',
      message: `Frais courtier modérés : Stop Loss médian de ${stopLossMedianPips} pips, coût moyen de ${coutMoyenFraisEnR.toFixed(2)}R par trade (${fraisTotalPips} pip(s)). Espérance nette : ${esperanceNetteR >= 0 ? '+' : ''}${esperanceNetteR.toFixed(2)}R.`,
    };
  }

  // Cas sain (type H4)
  return {
    esperanceBruteR,
    esperanceNetteR,
    coutMoyenFraisEnR,
    stopLossMedianPips,
    fraisTotalPips,
    partEsperanceMangeePct,
    niveau: 'OK',
    message: `Frais courtier maîtrisés : Stop Loss médian de ${stopLossMedianPips} pips, coût moyen de seulement ${coutMoyenFraisEnR.toFixed(2)}R par trade (${fraisTotalPips} pip(s)). La rentabilité reste intacte.`,
  };
}
