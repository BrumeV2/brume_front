import { Injectable, inject } from '@angular/core';
import { type Observable, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import type { Availability, CatalogPage, CatalogProduct } from './api.types';
import { CATALOG_RULES } from './catalog-rules';
import { toApiError } from './api-error';
import { ProductsService } from './products.service';

/* ─────────────────────────────────────────────────────────────────────────
 * HORS CONTRAT — `openapi.yaml` (brume_back, `develop` au 10/12/2026) n'a
 * aucune route de tableau de bord : ni `/admin/dashboard`, ni agrégat, ni
 * compteur. Les seules routes `admin` écrites sont `admin/products`
 * (création, lecture et modification d'un produit) et `admin/mails` ; la
 * liste `GET /admin/products` et les routes `admin/orders` sont au contrat
 * mais pas encore implémentées.
 *
 * Ce fichier décrit donc ce dont l'écran a besoin, et `DashboardHttpService`
 * ne sert que ce que l'API sait vraiment répondre aujourd'hui — le reste est
 * marqué `indisponible`, avec son motif. Rien n'est ramené à zéro : zéro
 * vente et « on ne sait pas » ne sont pas la même information (US-079,
 * critère 3). Le contrat proposé au back est dans
 * `docs/BACK-OFFICE-TABLEAU-DE-BORD.md`.
 * ───────────────────────────────────────────────────────────────────────── */

/** Périodes proposées par le sélecteur, en jours. */
export const PERIODES = [7, 14, 30] as const;
export type JoursPeriode = (typeof PERIODES)[number];

/** Période par défaut : celle de la maquette. */
export const PERIODE_PAR_DEFAUT: JoursPeriode = 14;

/** Fenêtre observée, bornes comprises, affichée en toutes lettres sur l'écran. */
export interface Periode {
  readonly jours: JoursPeriode;
  /** Premier jour compté, au format `AAAA-MM-JJ`. */
  readonly debut: string;
  /** Dernier jour compté (aujourd'hui), au format `AAAA-MM-JJ`. */
  readonly fin: string;
}

/**
 * État d'un indicateur. Les trois cas sont distincts à l'écran :
 *
 * - `disponible` : la source a répondu et il y a quelque chose à montrer ;
 * - `vide` : la source a répondu, et la période ne contient aucune activité ;
 * - `indisponible` : la source n'a pas répondu, ou n'existe pas encore. La
 *   valeur reste `null` — surtout pas `0`, qui se lirait comme une mesure.
 */
export type EtatIndicateur = 'disponible' | 'vide' | 'indisponible';

/** Ce qu'un indicateur mesure, indépendamment de sa valeur du jour. */
export interface DefinitionIndicateur {
  /** Nom affiché, sans la période : « Ventes », « Stock bas ». */
  readonly libelle: string;
  /** Ce que l'indicateur compte exactement, en une phrase. */
  readonly definition: string;
  /** Unité de la valeur. `null` quand l'indicateur n'est pas un nombre. */
  readonly unite: string | null;
  /** L'indicateur porte sur la période choisie, et l'affiche à côté de son nom. */
  readonly surPeriode: boolean;
}

/** Un indicateur et tout ce qui permet de le lire sans se tromper. */
export interface Indicateur<T> extends DefinitionIndicateur {
  readonly etat: EtatIndicateur;
  /** `null` dès que l'état n'est pas `disponible`. */
  readonly valeur: T | null;
  /** Comparaison ou précision sous la valeur : « +18 % vs période précédente ». */
  readonly precision: string | null;
  /** Instant de la mesure (ISO). `null` quand il n'y a pas eu de mesure. */
  readonly actualiseA: string | null;
  /** Pourquoi l'indicateur est indisponible. `null` dans les autres cas. */
  readonly motif: string | null;
  /**
   * Ce que la mesure ne voit pas, quand la source a une limite connue.
   *
   * Affichée avec la valeur **et** avec l'état vide : une liste vide est
   * justement le moment où un angle mort trompe le plus.
   */
  readonly reserve: string | null;
}

/** Valeur chiffrée d'une tuile, telle que l'écran doit l'écrire. */
export interface Chiffre {
  /** Valeur brute, dans l'unité de l'indicateur (centimes pour un montant). */
  readonly valeur: number;
  readonly format: 'euros' | 'entier';
  /** Mot qui suit le nombre quand la maquette en montre un : « à préparer ». */
  readonly suffixe: string | null;
}

/** Un jour de l'histogramme des ventes. */
export interface PointVente {
  /** Jour mesuré, au format `AAAA-MM-JJ`. */
  readonly jour: string;
  readonly montantCents: number;
}

/** Tons de pastille repris de la maquette du back-office. */
export type TonPastille = 'attente' | 'info' | 'accent' | 'alerte' | 'neutre';

/** Une ligne de la liste « À faire ». */
export interface Tache {
  readonly id: string;
  readonly titre: string;
  readonly detail: string | null;
  readonly pastille: string;
  readonly ton: TonPastille;
  /** Lien interne vers l'écran qui traite la tâche. `null` : pas encore d'écran. */
  readonly lien: string | null;
}

/** Une ligne du tableau « Stock bas ». */
export interface LigneStock {
  readonly id: string;
  readonly nom: string;
  /** Deuxième ligne de la cellule produit : « Thé · Uji, Japon ». */
  readonly detail: string | null;
  readonly image: string | null;
  /** Stock exact. `null` quand la source ne le donne pas : la case reste vide. */
  readonly stock: number | null;
  readonly etat: Availability;
}

/** Une ligne du tableau « Meilleures ventes ». */
export interface LigneVente {
  readonly id: string;
  readonly nom: string;
  readonly detail: string | null;
  readonly image: string | null;
  readonly quantite: number;
}

/** Tout ce que l'écran affiche, indicateur par indicateur. */
export interface TableauDeBord {
  readonly periode: Periode;
  /** Instant de l'appel, affiché en haut de l'écran. */
  readonly actualiseA: string;
  readonly ventes: Indicateur<Chiffre>;
  readonly commandes: Indicateur<Chiffre>;
  readonly abonnes: Indicateur<Chiffre>;
  readonly teaomatic: Indicateur<Chiffre>;
  readonly ventesParJour: Indicateur<readonly PointVente[]>;
  readonly aFaire: Indicateur<readonly Tache[]>;
  readonly stockBas: Indicateur<readonly LigneStock[]>;
  readonly meilleuresVentes: Indicateur<readonly LigneVente[]>;
}

/** Les quatre tuiles chiffrées, dans l'ordre de la maquette. */
export function chiffresDe(tableau: TableauDeBord): readonly Indicateur<Chiffre>[] {
  return [tableau.ventes, tableau.commandes, tableau.abonnes, tableau.teaomatic];
}

/** Tous les indicateurs, pour le panneau des définitions. */
export function indicateursDe(tableau: TableauDeBord): readonly Indicateur<unknown>[] {
  return [
    ...chiffresDe(tableau),
    tableau.ventesParJour,
    tableau.aFaire,
    tableau.stockBas,
    tableau.meilleuresVentes,
  ];
}

/**
 * Définitions des indicateurs, au même endroit pour les deux implémentations.
 *
 * Ce sont elles que l'écran montre dans « Définitions et actualisation » :
 * une valeur affichée sans sa définition n'est pas lisible (US-079, critère 2).
 */
export function definitions(jours: JoursPeriode): Readonly<{
  ventes: DefinitionIndicateur;
  commandes: DefinitionIndicateur;
  abonnes: DefinitionIndicateur;
  teaomatic: DefinitionIndicateur;
  ventesParJour: DefinitionIndicateur;
  aFaire: DefinitionIndicateur;
  stockBas: DefinitionIndicateur;
  meilleuresVentes: DefinitionIndicateur;
}> {
  return {
    ventes: {
      libelle: 'Ventes',
      definition: `Somme TTC des commandes payées sur les ${jours} derniers jours. Les commandes annulées et les montants remboursés en sont retirés.`,
      unite: 'euros TTC',
      surPeriode: true,
    },
    commandes: {
      libelle: 'Commandes',
      definition: `Commandes payées sur les ${jours} derniers jours, annulations exclues. Un remboursement partiel n'en retire pas la commande.`,
      unite: 'commandes',
      surPeriode: true,
    },
    abonnes: {
      libelle: 'Abonnés TEA-BOX',
      definition:
        "Abonnements TEA-BOX actifs au dernier jour de la période. C'est un état à une date, pas un cumul.",
      unite: 'abonnés',
      surPeriode: false,
    },
    teaomatic: {
      libelle: 'Mélanges TeaOMatic',
      definition:
        'Mélanges TeaOMatic commandés et pas encore préparés, quelle que soit leur date de commande.',
      unite: 'mélanges',
      surPeriode: false,
    },
    ventesParJour: {
      libelle: 'Ventes par jour',
      definition:
        'Montant TTC encaissé chaque jour de la période, selon la même règle que la tuile « Ventes ».',
      unite: 'euros TTC',
      surPeriode: true,
    },
    aFaire: {
      libelle: 'À faire',
      definition:
        "Commandes et préparations en attente d'une action de l'équipe, les plus anciennes d'abord.",
      unite: null,
      surPeriode: false,
    },
    stockBas: {
      libelle: 'Stock bas',
      definition:
        'Produits publiés en rupture ou à cinq unités ou moins, les plus urgents en premier. Les seuils sont ceux du back : rupture à 0, stock bas de 1 à 5.',
      unite: 'produits',
      surPeriode: false,
    },
    meilleuresVentes: {
      libelle: 'Meilleures ventes',
      definition: `Produits les plus vendus sur les ${jours} derniers jours, en unités commandées.`,
      unite: 'unités',
      surPeriode: true,
    },
  };
}

/**
 * Tableau de bord du back-office (US-079).
 *
 * Classe abstraite servant de jeton d'injection, comme `ProductsService` :
 * `app.config.ts` fournit l'implémentation HTTP ou l'implémentation simulée,
 * et l'écran ne sait pas laquelle il reçoit.
 */
@Injectable()
export abstract class DashboardService {
  abstract getDashboard(jours: JoursPeriode): Observable<TableauDeBord>;
}

/**
 * Ce que « Stock bas » rate tant qu'il est calculé depuis `GET /products`.
 *
 * Le back agrège la disponibilité au produit en gardant le format le mieux
 * approvisionné (`productAvailability`) : un thé dont le sachet de 50 g est à
 * 0 mais dont la boîte de 100 g est pleine ressort `IN_STOCK`, donc invisible
 * ici. Sur les données de test du back, la plupart des formats à réapprovi-
 * sionner sont dans ce cas.
 *
 * La liste par format est demandée au back dans
 * `docs/BACK-OFFICE-TABLEAU-DE-BORD.md`.
 */
export const RESERVE_STOCK_PAR_PRODUIT =
  "Compté par produit, pas par format : le catalogue annonce un produit en stock dès qu'un seul de ses formats l'est. Un format isolé en rupture n'apparaît pas, et le stock exact n'est pas servi.";

/** Motif commun : la route n'existe pas encore. */
export const SANS_ROUTE =
  "Aucune route d'agrégat au contrat : le back ne sert pas encore cet indicateur.";

/** Indicateur sans valeur, avec la raison. */
export function indisponible<T>(definition: DefinitionIndicateur, motif: string): Indicateur<T> {
  return {
    ...definition,
    etat: 'indisponible',
    valeur: null,
    precision: null,
    actualiseA: null,
    motif,
    reserve: null,
  };
}

/** Indicateur mesuré : `vide` quand la mesure ne contient rien. */
export function mesure<T>(
  definition: DefinitionIndicateur,
  valeur: T,
  options: {
    readonly vide: boolean;
    readonly actualiseA: string;
    readonly precision?: string;
    readonly reserve?: string;
  },
): Indicateur<T> {
  return {
    ...definition,
    etat: options.vide ? 'vide' : 'disponible',
    valeur: options.vide ? null : valeur,
    precision: options.vide ? null : (options.precision ?? null),
    actualiseA: options.actualiseA,
    motif: null,
    // La précision commente la valeur et disparaît avec elle ; la réserve
    // décrit la mesure, donc elle reste même quand il n'y a rien à montrer.
    reserve: options.reserve ?? null,
  };
}

/** `AAAA-MM-JJ` dans le fuseau du navigateur, sans passer par UTC. */
export function jourIso(date: Date): string {
  const mois = `${date.getMonth() + 1}`.padStart(2, '0');
  const jour = `${date.getDate()}`.padStart(2, '0');
  return `${date.getFullYear()}-${mois}-${jour}`;
}

/** Fenêtre de `jours` jours finissant aujourd'hui, bornes comprises. */
export function periodeDe(jours: JoursPeriode, maintenant = new Date()): Periode {
  const debut = new Date(maintenant);
  debut.setDate(debut.getDate() - (jours - 1));
  return { jours, debut: jourIso(debut), fin: jourIso(maintenant) };
}

/** Seuils du back : `LOW_STOCK` vaut 1 à 5, `OUT_OF_STOCK` 0, `UNKNOWN` stock illisible. */
const ETATS_A_SURVEILLER: readonly Availability[] = ['OUT_OF_STOCK', 'LOW_STOCK', 'UNKNOWN'];

/** Du plus urgent au moins urgent, pour trier le tableau. */
const URGENCE: Readonly<Record<Availability, number>> = {
  OUT_OF_STOCK: 0,
  LOW_STOCK: 1,
  UNKNOWN: 2,
  IN_STOCK: 3,
};

@Injectable()
export class DashboardHttpService extends DashboardService {
  private readonly produits = inject(ProductsService);

  override getDashboard(jours: JoursPeriode): Observable<TableauDeBord> {
    const periode = periodeDe(jours);
    const defs = definitions(jours);
    return this.catalogue().pipe(
      map((produits) => this.assembler(periode, defs, this.stockBas(defs.stockBas, produits))),
      catchError((erreur: unknown) =>
        of(
          this.assembler(
            periode,
            defs,
            indisponible(
              defs.stockBas,
              `Le catalogue n'a pas répondu : ${toApiError(erreur).message}`,
            ),
          ),
        ),
      ),
    );
  }

  /**
   * Tout le catalogue publié, en autant d'appels que de pages.
   *
   * `GET /products` ne filtre pas sur la disponibilité et ne renvoie aucun
   * total par état : la seule façon de connaître les produits en tension est
   * de lire le catalogue entier, comme le fait déjà la recherche par nom.
   */
  private catalogue(): Observable<readonly CatalogProduct[]> {
    const limit = CATALOG_RULES.limit.max;
    return this.produits.list({ page: 1, limit }).pipe(
      switchMap((premiere: CatalogPage) => {
        const pages = Math.max(1, premiere.meta.totalPages);
        if (pages === 1) return of([premiere]);
        const suivantes = Array.from({ length: pages - 1 }, (_, index) =>
          this.produits.list({ page: index + 2, limit }),
        );
        return forkJoin(suivantes).pipe(map((reste) => [premiere, ...reste]));
      }),
      map((pages) => pages.flatMap((page) => page.data)),
    );
  }

  /** Produits en rupture ou en stock bas, les plus urgents d'abord. */
  private stockBas(
    definition: DefinitionIndicateur,
    produits: readonly CatalogProduct[],
  ): Indicateur<readonly LigneStock[]> {
    const lignes = produits
      .filter((produit) => ETATS_A_SURVEILLER.includes(produit.availability))
      .sort(
        (a, b) =>
          URGENCE[a.availability] - URGENCE[b.availability] || a.name.localeCompare(b.name, 'fr'),
      )
      .map((produit): LigneStock => ({
        id: produit.id,
        nom: produit.name,
        detail: produit.origin,
        image: produit.image?.url ?? null,
        // `GET /products` ne sert que l'état de disponibilité, jamais le
        // stock exact. Laisser `null` plutôt qu'écrire 0 (US-079, critère 3).
        stock: null,
        etat: produit.availability,
      }));

    return mesure(definition, lignes, {
      vide: lignes.length === 0,
      actualiseA: new Date().toISOString(),
      reserve: RESERVE_STOCK_PAR_PRODUIT,
    });
  }

  /** Une seule source branchée : le reste est annoncé comme manquant. */
  private assembler(
    periode: Periode,
    defs: ReturnType<typeof definitions>,
    stockBas: Indicateur<readonly LigneStock[]>,
  ): TableauDeBord {
    return {
      periode,
      actualiseA: new Date().toISOString(),
      ventes: indisponible(defs.ventes, SANS_ROUTE),
      commandes: indisponible(defs.commandes, SANS_ROUTE),
      abonnes: indisponible(defs.abonnes, SANS_ROUTE),
      teaomatic: indisponible(defs.teaomatic, SANS_ROUTE),
      ventesParJour: indisponible(defs.ventesParJour, SANS_ROUTE),
      aFaire: indisponible(defs.aFaire, SANS_ROUTE),
      stockBas,
      meilleuresVentes: indisponible(defs.meilleuresVentes, SANS_ROUTE),
    };
  }
}
