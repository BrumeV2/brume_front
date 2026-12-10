import type { LigneStock, LigneVente, Tache } from '../../dashboard.service';

/**
 * Chiffres de la maquette Figma (page « Back office », écran « Tableau de
 * bord »). Les quatorze dernières valeurs de la série sont celles des barres
 * dessinées par Matis : la période de 14 jours redonne donc exactement
 * l'écran de la maquette, et les autres périodes restent cohérentes.
 */

/** Hauteurs des barres de la maquette, en pixels, du plus ancien au plus récent. */
const BARRES_MAQUETTE = [68, 64, 86, 79, 101, 116, 108, 97, 90, 121, 134, 115, 125, 145] as const;

/** Total affiché par la tuile « Ventes · 14 jours » de la maquette, en centimes. */
export const VENTES_14_JOURS_CENTIMES = 877_800;

/** Panier moyen de la maquette, en centimes. */
export const PANIER_MOYEN_CENTIMES = 6_840;

/** Hausse annoncée par la tuile « Ventes » de la maquette. */
const HAUSSE_MAQUETTE = 1.18;

/**
 * Soixante jours de ventes, pour que toute période proposée — et la période
 * précédente à laquelle on la compare — tombe dans la série.
 *
 * Les 46 premiers jours viennent d'un générateur simple et déterministe : une
 * donnée simulée doit être la même à chaque ouverture, sinon les captures
 * d'écran et les tests ne veulent plus rien dire.
 */
function serieComplete(): readonly number[] {
  const parPixel = VENTES_14_JOURS_CENTIMES / BARRES_MAQUETTE.reduce((a, b) => a + b, 0);
  const anciennes: number[] = [];
  let graine = 7;
  for (let index = 0; index < 60 - BARRES_MAQUETTE.length; index++) {
    graine = (graine * 1103515245 + 12345) % 2147483648;
    // 55 à 125 px, la plage des barres de la maquette, sans sa fin en hausse.
    anciennes.push(Math.round((55 + (graine % 70)) * parPixel));
  }

  // Les quatorze jours qui précèdent la maquette sont ajustés pour que la
  // comparaison affichée soit exactement celle qu'a dessinée Matis.
  const quinzaine = anciennes.slice(-BARRES_MAQUETTE.length);
  const cible = Math.round(VENTES_14_JOURS_CENTIMES / HAUSSE_MAQUETTE);
  const facteur = cible / quinzaine.reduce((a, b) => a + b, 0);
  const ajustee = quinzaine.map((montant) => Math.round(montant * facteur));
  ajustee[ajustee.length - 1] += cible - ajustee.reduce((a, b) => a + b, 0);

  return [
    ...anciennes.slice(0, anciennes.length - BARRES_MAQUETTE.length),
    ...ajustee,
    ...BARRES_MAQUETTE.map((pixels) => Math.round(pixels * parPixel)),
  ];
}

export const SERIE_VENTES = serieComplete();

/** Abonnés TEA-BOX de la maquette, à la date du jour. */
export const ABONNES_TEA_BOX = { total: 148, nouveauxCeMois: 11 } as const;

/** Mélanges TeaOMatic en attente de préparation. */
export const MELANGES_TEAOMATIC = { aPreparer: 3, delaiPromisHeures: 72 } as const;

export const TACHES: readonly Tache[] = [
  {
    id: 'commande-1058',
    titre: 'Commande #1058 · Camille Martin',
    detail: '27 oct. · 10:42 · Colissimo',
    pastille: 'À préparer',
    ton: 'attente',
    lien: null,
  },
  {
    id: 'commande-1057',
    titre: 'Commande #1057 · Inès Petit',
    detail: '27 oct. · 09:15 · Colissimo',
    pastille: 'À préparer',
    ton: 'attente',
    lien: null,
  },
  {
    id: 'teaomatic-pesee',
    titre: '2 mélanges TeaOMatic à peser',
    detail: '1 à goûter avant envoi',
    pastille: 'TeaOMatic',
    ton: 'info',
    lien: null,
  },
  {
    id: 'box-novembre',
    titre: 'Composer la box de novembre',
    detail: 'Expédition le 5 nov. · 92 abonnés',
    pastille: 'Dans 9 jours',
    ton: 'attente',
    lien: null,
  },
  {
    id: 'bataille-demi-finales',
    titre: 'Clôturer le vote des demi-finales',
    detail: 'Le 13 · 61 % ont voté',
    pastille: 'Bataille',
    ton: 'accent',
    lien: null,
  },
];

export const STOCK_BAS: readonly LigneStock[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    nom: 'Kukicha',
    detail: 'Thé · 50 g',
    image: null,
    stock: 0,
    etat: 'OUT_OF_STOCK',
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    nom: 'Oolong au chanvre',
    detail: 'CBD · 30 g',
    image: null,
    stock: 2,
    etat: 'LOW_STOCK',
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    nom: 'Da Hong Pao',
    detail: 'Thé · 50 g',
    image: null,
    stock: 3,
    etat: 'LOW_STOCK',
  },
];

export const MEILLEURES_VENTES: readonly LigneVente[] = [
  {
    id: '44444444-4444-4444-8444-444444444444',
    nom: 'Matcha cérémonie',
    detail: 'Vert',
    image: null,
    quantite: 64,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    nom: 'Espresso maison',
    detail: 'Espresso',
    image: null,
    quantite: 52,
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    nom: 'Brésil Cerrado',
    detail: 'Espresso',
    image: null,
    quantite: 48,
  },
];
