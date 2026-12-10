import type { PackagingApi } from './catalogue-api.types';

/**
 * Règles de `POST /admin/products` (US-080), recopiées de `CreateProductDto`
 * côté back. Le formulaire les applique pour prévenir l'administrateur avant
 * l'envoi ; le back reste seul juge, et ses refus sont affichés tels quels.
 */
export const ADMIN_PRODUCT_RULES = {
  name: { max: 150 },
  description: { max: 2000 },
  origin: { max: 100 },
  typeTea: { max: 50 },
  ingredients: { min: 1, max: 50 },
  formats: { min: 1, max: 20 },
  /** Mise en majuscules par le back avant le contrôle. */
  sku: /^[A-Z0-9-]{2,40}$/,
  quantity: { min: 1, max: 100_000 },
  /** Centimes TTC. Plafond : entier 32 bits du back. */
  price: { min: 1, max: 2_147_483_647 },
  stock: { min: 0, max: 2_147_483_647 },
  /**
   * Règle du front seul : le back ne borne pas l'image, mais un data URI de
   * plusieurs mégaoctets alourdit chaque lecture du catalogue.
   */
  imageMaxBytes: 2 * 1024 * 1024,
} as const;

export const PACKAGINGS = ['bag', 'box', 'tin'] as const satisfies readonly PackagingApi[];

export const LIBELLES_PACKAGING: Readonly<Record<PackagingApi, string>> = {
  bag: 'Sachet',
  box: 'Boîte',
  tin: 'Boîte métal',
};
