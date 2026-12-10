import type { Availability } from '../../core/api/api.types';
import type { Chiffre, TonPastille } from '../../core/api/dashboard.service';

/** Mise en forme partagée par les écrans du back-office. */

const EUROS_RONDS = new Intl.NumberFormat('fr-FR', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
});
const ENTIERS = new Intl.NumberFormat('fr-FR');
const JOUR_LONG = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const JOUR_SANS_SEMAINE = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const JOUR_COURT = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});
const HEURE = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** « 8 778 € » ou « 128 », selon le format déclaré par l'indicateur. */
export function ecrireChiffre(chiffre: Chiffre): string {
  const nombre =
    chiffre.format === 'euros'
      ? EUROS_RONDS.format(chiffre.valeur / 100)
      : ENTIERS.format(chiffre.valeur);
  return chiffre.suffixe === null ? nombre : `${nombre} ${chiffre.suffixe}`;
}

/** « lundi 27 octobre » à partir d'un jour `AAAA-MM-JJ` ou d'une date ISO. */
export function jourEnToutesLettres(iso: string): string {
  return JOUR_LONG.format(dateDe(iso));
}

/** « 27 novembre », pour les bornes de la période. */
export function jourSansSemaine(iso: string): string {
  return JOUR_SANS_SEMAINE.format(dateDe(iso));
}

/** « mar. 27 nov. », pour l'infobulle d'une barre. */
export function jourCourt(iso: string): string {
  return JOUR_COURT.format(dateDe(iso));
}

/** « 10:42 », l'heure d'actualisation. */
export function heure(iso: string): string {
  return HEURE.format(new Date(iso));
}

/**
 * Un jour nu (`2026-12-10`) est lu comme une date locale, pas comme UTC :
 * `new Date('2026-12-10')` reculerait d'un jour à l'ouest de Greenwich.
 */
function dateDe(iso: string): Date {
  const jourNu = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (jourNu === null) return new Date(iso);
  return new Date(Number(jourNu[1]), Number(jourNu[2]) - 1, Number(jourNu[3]));
}

/** Pastille d'état de stock, telle que la maquette la nomme et la colore. */
export const PASTILLE_STOCK: Readonly<
  Record<Availability, { readonly libelle: string; readonly ton: TonPastille }>
> = {
  OUT_OF_STOCK: { libelle: 'Rupture', ton: 'alerte' },
  LOW_STOCK: { libelle: 'Bas', ton: 'attente' },
  UNKNOWN: { libelle: 'Stock inconnu', ton: 'neutre' },
  IN_STOCK: { libelle: 'En stock', ton: 'accent' },
};
