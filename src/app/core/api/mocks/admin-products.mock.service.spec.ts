import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { AdminProductsService } from '../admin-products.service';
import { toApiError } from '../api-error';
import type { CreateProductApi } from '../catalogue-api.types';
import { AdminProductsMockService } from './admin-products.mock.service';
import { idIngredient } from './fixtures/ingredients.fixture';
import { MockSession } from './mock-session';
import { PRODUCTS_MOCK_OPTIONS } from './products.mock.service';

const COMPLET: CreateProductApi = {
  name: '  Assam Bergamote ',
  description: '',
  origin: 'Inde',
  typeTea: 'noir',
  howMuchCaffeine: 'high',
  moment: 'morning',
  ingredientIds: [idIngredient('Thé noir'), idIngredient('Huile essentielle de bergamote')],
  formats: [
    { sku: 'asb-tin-150', packaging: 'tin', quantity: 150, price: 2490 },
    { sku: 'ASB-BAG-100', packaging: 'bag', quantity: 100, price: 1290, stock: 12 },
  ],
};

describe('AdminProductsMockService (US-080)', () => {
  let service: AdminProductsMockService;

  const creer = (corps: CreateProductApi) => firstValueFrom(service.create(corps));
  const refus = async (corps: CreateProductApi) => {
    try {
      await creer(corps);
    } catch (erreur) {
      return toApiError(erreur);
    }
    throw new Error('refus attendu');
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: AdminProductsService, useClass: AdminProductsMockService },
        { provide: PRODUCTS_MOCK_OPTIONS, useValue: { delayMs: 0, failFirstSearches: 0 } },
      ],
    });
    service = TestBed.inject(AdminProductsService) as AdminProductsMockService;
  });

  // Validation n°1 : produit complet, brouillon par défaut.
  it('crée un produit complet en brouillon, normalisé comme le back', async () => {
    const produit = await creer(COMPLET);

    expect(produit).toMatchObject({
      name: 'Assam Bergamote',
      description: null,
      published: false,
      version: 1,
    });
    expect(produit.ingredients.map((i) => i.name)).toEqual([
      'Thé noir',
      'Huile essentielle de bergamote',
    ]);
    // Du moins cher au plus cher ; références en majuscules, stock à 0 par défaut.
    expect(produit.formats.map((f) => [f.sku, f.stock])).toEqual([
      ['ASB-BAG-100', 12],
      ['ASB-TIN-150', 0],
    ]);
  });

  it('crée un produit publié quand on le demande', async () => {
    expect((await creer({ ...COMPLET, published: true })).published).toBe(true);
  });

  // Validation n°2 : référence répétée, sans doublon ni produit partiel.
  it('refuse une référence déjà au catalogue, en désignant le format, sans rien écrire', async () => {
    const erreur = await refus({
      ...COMPLET,
      formats: [
        COMPLET.formats[1]!,
        { sku: 'MAT-50G', packaging: 'box', quantity: 50, price: 2400 },
      ],
    });

    expect(erreur).toMatchObject({ statusCode: 409, code: 'VALIDATION_ERROR' });
    expect(erreur.fieldErrors).toEqual({ 'formats.1.sku': ['unique'] });
    expect(service.crees).toHaveLength(0);
  });

  it('refuse de créer deux fois la même référence', async () => {
    await creer(COMPLET);
    const erreur = await refus({ ...COMPLET, name: 'Autre' });

    expect(erreur.fieldErrors).toEqual({
      'formats.0.sku': ['unique'],
      'formats.1.sku': ['unique'],
    });
    expect(service.crees).toHaveLength(1);
  });

  it('refuse des données invalides d’un bloc, sans produit partiel', async () => {
    const erreur = await refus({
      ...COMPLET,
      name: '   ',
      ingredientIds: [],
      formats: [
        { sku: 'x', packaging: 'bag', quantity: 0, price: 12.5 },
        { sku: 'OK-1', packaging: 'bag', quantity: 0, price: 100 },
      ],
    });

    expect(erreur).toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });
    expect(erreur.fieldErrors).toMatchObject({
      name: ['isNotEmpty'],
      ingredientIds: ['arrayNotEmpty'],
      'formats.0.sku': ['matches'],
      'formats.0.quantity': ['min'],
      'formats.0.price': ['isInt'],
      formats: ['uniquePackagingQuantity'],
    });
    expect(service.crees).toHaveLength(0);
  });

  it('refuse un ingrédient inconnu et un champ hors DTO', async () => {
    const inconnu = await refus({
      ...COMPLET,
      ingredientIds: ['d0000000-0000-4000-8000-0000000000ff'],
    });
    expect(inconnu.fieldErrors).toEqual({ ingredientIds: ['exists'] });

    const enTrop = await refus({ ...COMPLET, slug: 'assam' } as CreateProductApi);
    expect(enTrop.fieldErrors).toEqual({ slug: ['whitelistValidation'] });
  });

  it('répond 401 sans session', async () => {
    TestBed.inject(MockSession).close();

    expect((await refus(COMPLET)).code).toBe('UNAUTHENTICATED');
  });
});
