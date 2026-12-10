import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { ADMIN_PRODUCT_RULES, PACKAGINGS } from '../admin-product-rules';
import { AdminProductsService } from '../admin-products.service';
import type { AdminProductApi, CreateProductApi } from '../catalogue-api.types';

import { INGREDIENTS_FIXTURE } from './fixtures/ingredients.fixture';
import { MOCK_CUSTOMER_ID } from './fixtures/users.fixture';
import { VARIANTS_FIXTURE } from './fixtures/variants.fixture';
import { mockFail, mockOk } from './mock-delay';
import { MockSession } from './mock-session';
import { PRODUCTS_MOCK_OPTIONS } from './products.mock.service';

const PATH = '/api/admin/products';
const CHAMPS = new Set([
  'name',
  'description',
  'origin',
  'typeTea',
  'image',
  'howMuchCaffeine',
  'moment',
  'published',
  'ingredientIds',
  'formats',
]);
const CHAMPS_FORMAT = new Set(['sku', 'packaging', 'quantity', 'price', 'stock']);
const CAFEINES = ['none', 'low', 'medium', 'high'];
const MOMENTS = ['morning', 'noon', 'snack', 'evening'];

interface Contrainte {
  // L'index est exigé par le type `details` du contrat.
  [key: string]: unknown;
  field: string;
  constraints: string[];
}

const R = ADMIN_PRODUCT_RULES;

/**
 * Implémentation simulée de `POST /admin/products`.
 *
 * Elle reprend les garanties de `docs/PRODUCT-CREATION.md` du back :
 * - **atomicité** : tout est contrôlé avant d'écrire, si bien qu'un refus ne
 *   laisse jamais de produit partiel ;
 * - **unicité** des références dans tout le catalogue, fixtures comprises :
 *   `409 VALIDATION_ERROR` sur `formats.{index}.sku` ;
 * - **brouillon par défaut**, et champs inconnus refusés comme le
 *   `ValidationPipe` (`forbidNonWhitelisted`).
 *
 * Le rôle ADMIN n'y est pas contrôlé : en préproduction la session vient de
 * la vraie API, pas de `MockSession`. La page est gardée par `adminGuard`, et
 * le back applique son `RolesGuard`.
 *
 * Les produits créés vivent en mémoire et n'apparaissent pas dans le
 * catalogue simulé, qui lit ses fixtures.
 */
@Injectable()
export class AdminProductsMockService extends AdminProductsService {
  private readonly session = inject(MockSession);
  private readonly delayMs = inject(PRODUCTS_MOCK_OPTIONS).delayMs;
  private readonly produits: AdminProductApi[] = [];
  private suivant = 1;

  /** Produits créés depuis le démarrage. Pour les tests. */
  get crees(): readonly AdminProductApi[] {
    return this.produits;
  }

  override create(body: CreateProductApi): Observable<AdminProductApi> {
    if (!this.session.isOpen) {
      return mockFail(
        401,
        'UNAUTHENTICATED',
        'Authentification requise.',
        undefined,
        PATH,
        this.delayMs,
      );
    }

    const erreurs = valider(body);
    if (erreurs.length > 0) {
      return mockFail(400, 'VALIDATION_ERROR', 'Données invalides.', erreurs, PATH, this.delayMs);
    }

    const formats = body.formats.map((format) => ({
      ...format,
      sku: format.sku.trim().toUpperCase(),
      stock: format.stock ?? 0,
    }));
    const pris = new Set([
      ...VARIANTS_FIXTURE.map((variante) => variante.sku),
      ...this.produits.flatMap((produit) => produit.formats.map((format) => format.sku)),
    ]);
    const doublons = formats
      .map((format, index) => ({ format, index }))
      .filter(({ format }) => pris.has(format.sku))
      .map(({ index }) => ({ field: `formats.${index}.sku`, constraints: ['unique'] }));
    if (doublons.length > 0) {
      return mockFail(
        409,
        'VALIDATION_ERROR',
        'Référence de format déjà utilisée.',
        doublons,
        PATH,
        this.delayMs,
      );
    }

    const maintenant = new Date().toISOString();
    const n = this.suivant++;
    const produit: AdminProductApi = {
      id: `c0000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      name: body.name.trim(),
      description: texte(body.description),
      origin: texte(body.origin),
      typeTea: texte(body.typeTea),
      image: texte(body.image),
      howMuchCaffeine: body.howMuchCaffeine,
      moment: body.moment,
      published: body.published ?? false,
      version: 1,
      ingredients: body.ingredientIds.map((id) => {
        const ingredient = INGREDIENTS_FIXTURE.find((i) => i.id === id.toLowerCase());
        return { id: id.toLowerCase(), name: ingredient?.name ?? '', type: ingredient?.type ?? '' };
      }),
      formats: formats
        .map((format, index) => ({
          id: `c1000000-0000-4000-8000-${String(n * 100 + index).padStart(12, '0')}`,
          ...format,
        }))
        .sort((a, b) => a.price - b.price || a.quantity - b.quantity),
      createdById: this.session.userId ?? MOCK_CUSTOMER_ID,
      createdAt: maintenant,
      updatedAt: maintenant,
    };
    this.produits.push(produit);
    return mockOk(structuredClone(produit), this.delayMs);
  }
}

/** Texte facultatif : espaces de bord retirés, chaîne vide enregistrée comme `null`. */
function texte(valeur: string | null | undefined): string | null {
  const net = valeur?.trim() ?? '';
  return net === '' ? null : net;
}

function entier(valeur: unknown, min: number, max: number): string | null {
  if (typeof valeur !== 'number' || !Number.isInteger(valeur)) return 'isInt';
  if (valeur < min) return 'min';
  if (valeur > max) return 'max';
  return null;
}

/** Les contrôles de `CreateProductDto`, dans le même vocabulaire de contraintes. */
function valider(body: CreateProductApi): Contrainte[] {
  const erreurs: Contrainte[] = [];
  const refuser = (field: string, constraint: string): void => {
    erreurs.push({ field, constraints: [constraint] });
  };

  for (const cle of Object.keys(body)) {
    if (!CHAMPS.has(cle)) refuser(cle, 'whitelistValidation');
  }

  const nom = typeof body.name === 'string' ? body.name.trim() : '';
  if (nom === '') refuser('name', 'isNotEmpty');
  else if (nom.length > R.name.max) refuser('name', 'maxLength');

  const bornes = { description: R.description.max, origin: R.origin.max, typeTea: R.typeTea.max };
  for (const [champ, max] of Object.entries(bornes)) {
    const valeur = body[champ as keyof typeof bornes];
    if (valeur !== undefined && valeur !== null && typeof valeur !== 'string')
      refuser(champ, 'isString');
    else if ((texte(valeur) ?? '').length > max) refuser(champ, 'maxLength');
  }

  if (!CAFEINES.includes(body.howMuchCaffeine)) refuser('howMuchCaffeine', 'isEnum');
  if (!MOMENTS.includes(body.moment)) refuser('moment', 'isEnum');
  if (body.published !== undefined && typeof body.published !== 'boolean') {
    refuser('published', 'isBoolean');
  }

  const ids = Array.isArray(body.ingredientIds)
    ? body.ingredientIds.map((id) => id.toLowerCase())
    : null;
  if (ids === null || ids.length < R.ingredients.min) refuser('ingredientIds', 'arrayNotEmpty');
  else if (ids.length > R.ingredients.max) refuser('ingredientIds', 'arrayMaxSize');
  else if (new Set(ids).size !== ids.length) refuser('ingredientIds', 'arrayUnique');
  else if (ids.some((id) => !INGREDIENTS_FIXTURE.some((i) => i.id === id))) {
    refuser('ingredientIds', 'exists');
  }

  const formats = Array.isArray(body.formats) ? body.formats : null;
  if (formats === null || formats.length < R.formats.min) {
    refuser('formats', 'arrayNotEmpty');
    return erreurs;
  }
  if (formats.length > R.formats.max) refuser('formats', 'arrayMaxSize');

  formats.forEach((format, index) => {
    const champ = (nomChamp: string): string => `formats.${index}.${nomChamp}`;
    for (const cle of Object.keys(format)) {
      if (!CHAMPS_FORMAT.has(cle)) refuser(champ(cle), 'whitelistValidation');
    }
    const sku = typeof format.sku === 'string' ? format.sku.trim().toUpperCase() : '';
    if (!R.sku.test(sku)) refuser(champ('sku'), 'matches');
    if (!PACKAGINGS.includes(format.packaging)) refuser(champ('packaging'), 'isEnum');
    const quantite = entier(format.quantity, R.quantity.min, R.quantity.max);
    if (quantite) refuser(champ('quantity'), quantite);
    const prix = entier(format.price, R.price.min, R.price.max);
    if (prix) refuser(champ('price'), prix);
    if (format.stock !== undefined) {
      const stock = entier(format.stock, R.stock.min, R.stock.max);
      if (stock) refuser(champ('stock'), stock);
    }
  });

  const skus = formats.map((format) => String(format.sku).trim().toUpperCase());
  if (new Set(skus).size !== skus.length) refuser('formats', 'uniqueSku');
  const couples = formats.map((format) => `${format.packaging}:${format.quantity}`);
  if (new Set(couples).size !== couples.length) refuser('formats', 'uniquePackagingQuantity');

  return erreurs;
}
