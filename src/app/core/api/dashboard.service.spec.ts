import { TestBed } from '@angular/core/testing';
import { Observable, firstValueFrom, of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import type {
  Availability,
  CatalogPage,
  CatalogProduct,
  CatalogProductDetail,
  CatalogQuery,
  Category,
  FormatAvailability,
} from './api.types';
import {
  DashboardHttpService,
  DashboardService,
  PERIODES,
  RESERVE_STOCK_PAR_PRODUIT,
  SANS_ROUTE,
  chiffresDe,
  indicateursDe,
  periodeDe,
} from './dashboard.service';
import { ProductsService } from './products.service';

function produit(nom: string, availability: Availability): CatalogProduct {
  return {
    id: `id-${nom}`,
    slug: `id-${nom}`,
    name: nom,
    type: null,
    shortDescription: null,
    category: null,
    image: null,
    fromPriceCents: 1200,
    availability,
    ageRestricted: false,
    moment: null,
    caffeine: null,
    origin: 'Japon',
    tastingNotes: null,
    badge: null,
    averageRating: null,
    ratingCount: 0,
  };
}

/** Catalogue simulé : autant de pages que demandé, ou une erreur. */
class CatalogueDeTest extends ProductsService {
  constructor(
    private readonly pages: readonly (readonly CatalogProduct[])[],
    private readonly echoue = false,
  ) {
    super();
  }

  readonly appels: CatalogQuery[] = [];

  override list(query: CatalogQuery): Observable<CatalogPage> {
    this.appels.push(query);
    if (this.echoue) {
      return throwError(() => new Error('réseau coupé'));
    }
    const page = this.pages[(query.page ?? 1) - 1] ?? [];
    return of({
      data: [...page],
      meta: {
        page: query.page ?? 1,
        limit: query.limit ?? 100,
        total: this.pages.flat().length,
        totalPages: this.pages.length,
      },
    });
  }

  override categories(): Observable<Category[]> {
    return of([]);
  }

  override getBySlug(): Observable<CatalogProductDetail> {
    throw new Error('non utilisé');
  }

  override checkAvailability(): Observable<FormatAvailability> {
    throw new Error('non utilisé');
  }
}

function service(catalogue: CatalogueDeTest): DashboardService {
  TestBed.configureTestingModule({
    providers: [
      { provide: ProductsService, useValue: catalogue },
      { provide: DashboardService, useClass: DashboardHttpService },
    ],
  });
  return TestBed.inject(DashboardService);
}

describe('periodeDe', () => {
  it('compte la période bornes comprises, en finissant aujourd’hui', () => {
    const periode = periodeDe(14, new Date(2026, 11, 10));
    expect(periode).toEqual({ jours: 14, debut: '2026-11-27', fin: '2026-12-10' });
  });

  it('couvre les trois périodes proposées', () => {
    for (const jours of PERIODES) {
      const periode = periodeDe(jours, new Date(2026, 11, 10));
      const debut = new Date(`${periode.debut}T00:00:00`);
      const fin = new Date(`${periode.fin}T00:00:00`);
      const ecart = Math.round((fin.getTime() - debut.getTime()) / 86_400_000);
      expect(ecart).toBe(jours - 1);
    }
  });
});

describe('DashboardHttpService', () => {
  let catalogue: CatalogueDeTest;

  beforeEach(() => {
    catalogue = new CatalogueDeTest([
      [
        produit('Sencha', 'IN_STOCK'),
        produit('Kukicha', 'OUT_OF_STOCK'),
        produit('Da Hong Pao', 'LOW_STOCK'),
      ],
      [produit('Oolong', 'LOW_STOCK'), produit('Matcha', 'UNKNOWN')],
    ]);
  });

  it('bâtit « Stock bas » depuis le catalogue, les plus urgents en premier', async () => {
    const tableau = await firstValueFrom(service(catalogue).getDashboard(14));

    expect(tableau.stockBas.etat).toBe('disponible');
    expect(tableau.stockBas.valeur?.map((ligne) => ligne.nom)).toEqual([
      'Kukicha',
      'Da Hong Pao',
      'Oolong',
      'Matcha',
    ]);
  });

  it('lit toutes les pages du catalogue', async () => {
    await firstValueFrom(service(catalogue).getDashboard(14));

    expect(catalogue.appels.map((appel) => appel.page)).toEqual([1, 2]);
  });

  it('laisse le stock exact vide : le catalogue ne le sert pas', async () => {
    const tableau = await firstValueFrom(service(catalogue).getDashboard(14));

    // Surtout pas 0 : un stock inconnu n'est pas une rupture.
    expect(tableau.stockBas.valeur?.every((ligne) => ligne.stock === null)).toBe(true);
  });

  it('distingue « rien à signaler » de « pas de mesure »', async () => {
    const calme = new CatalogueDeTest([[produit('Sencha', 'IN_STOCK')]]);
    const tableau = await firstValueFrom(service(calme).getDashboard(14));

    expect(tableau.stockBas.etat).toBe('vide');
    expect(tableau.stockBas.valeur).toBeNull();
    expect(tableau.stockBas.motif).toBeNull();
    expect(tableau.stockBas.actualiseA).not.toBeNull();
  });

  it('porte sa réserve même quand la liste est vide', async () => {
    const calme = new CatalogueDeTest([[produit('Sencha', 'IN_STOCK')]]);
    const tableau = await firstValueFrom(service(calme).getDashboard(14));

    // Une liste vide est le moment où l'angle mort trompe le plus : l'équipe
    // lirait « rien à réapprovisionner » alors qu'un format peut être à 0.
    expect(tableau.stockBas.etat).toBe('vide');
    expect(tableau.stockBas.reserve).toBe(RESERVE_STOCK_PAR_PRODUIT);
  });

  it('ne voit pas un format en rupture sous un produit en stock', async () => {
    // Le back garde le format le mieux approvisionné : sachet à 0 + boîte
    // pleine donne `IN_STOCK`. Le produit est donc absent, et c'est la
    // réserve — pas la liste — qui le dit à l'équipe.
    const trompeur = new CatalogueDeTest([[produit('Earl Grey', 'IN_STOCK')]]);
    const tableau = await firstValueFrom(service(trompeur).getDashboard(14));

    expect(tableau.stockBas.valeur).toBeNull();
    expect(tableau.stockBas.reserve).toContain('par produit, pas par format');
  });

  it('annonce l’indicateur comme indisponible quand le catalogue échoue', async () => {
    const enPanne = new CatalogueDeTest([], true);
    const tableau = await firstValueFrom(service(enPanne).getDashboard(14));

    expect(tableau.stockBas.etat).toBe('indisponible');
    expect(tableau.stockBas.valeur).toBeNull();
    expect(tableau.stockBas.motif).toContain("Le catalogue n'a pas répondu");
    expect(tableau.stockBas.actualiseA).toBeNull();
    // Rien n'a été mesuré : il n'y a pas de mesure à nuancer.
    expect(tableau.stockBas.reserve).toBeNull();
  });

  it('n’invente aucun chiffre pour les indicateurs sans route', async () => {
    const tableau = await firstValueFrom(service(catalogue).getDashboard(14));

    for (const indicateur of chiffresDe(tableau)) {
      expect(indicateur.etat).toBe('indisponible');
      expect(indicateur.valeur).toBeNull();
      expect(indicateur.motif).toBe(SANS_ROUTE);
    }
  });

  it('donne à chaque indicateur un libellé, une définition et un état', async () => {
    const tableau = await firstValueFrom(service(catalogue).getDashboard(30));

    expect(indicateursDe(tableau)).toHaveLength(8);
    for (const indicateur of indicateursDe(tableau)) {
      expect(indicateur.libelle).not.toBe('');
      expect(indicateur.definition).not.toBe('');
      expect(['disponible', 'vide', 'indisponible']).toContain(indicateur.etat);
      // Une valeur n'existe que si l'indicateur est disponible.
      expect(indicateur.valeur === null).toBe(indicateur.etat !== 'disponible');
    }
  });

  it('écrit la période choisie dans les définitions qui en dépendent', async () => {
    const tableau = await firstValueFrom(service(catalogue).getDashboard(30));

    expect(tableau.periode.jours).toBe(30);
    expect(tableau.ventes.definition).toContain('30 derniers jours');
    expect(tableau.ventes.surPeriode).toBe(true);
    // Les abonnés sont un état à une date : la période n'y change rien.
    expect(tableau.abonnes.surPeriode).toBe(false);
  });
});
