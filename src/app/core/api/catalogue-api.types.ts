/**
 * Formes du catalogue servies par l'API, extraites du contrat.
 *
 * Le catalogue a son propre jeu de schémas, `Catalogue*`, auquel
 * `GET /products` et `GET /products/{id}` renvoient. `ProductSummary` et
 * `ProductDetail`, qui cohabitent dans le même `openapi.yaml`, viennent du
 * cadrage initial et ne sont plus référencés par aucune route : les lire comme
 * le contrat du catalogue mène à décrire une API qui n'existe pas.
 *
 * Comme partout ailleurs, la source de vérité est `schema.d.ts`. Ces alias ne
 * sont là que pour nommer les formes de l'API côté traducteur, et les
 * distinguer du modèle de l'écran.
 */

import type { components } from './schema';

/** Niveaux de caféine de l'API, en minuscules. */
export type CaffeineApi = components['schemas']['CatalogueProductDetail']['howMuchCaffeine'];

/** Moments de l'API. `snack` est le « Goûter » de la maquette. */
export type MomentApi = components['schemas']['CatalogueProduct']['moment'];

/** Un produit tel que `GET /products` le renvoie. */
export type ProduitApi = components['schemas']['CatalogueProduct'];

/** Une page de catalogue : les produits et le total après filtrage. */
export type PageApi = components['schemas']['CataloguePage'];

/** Un format vendable, l'équivalent de la « variante » du cadrage initial. */
export type FormatApi = components['schemas']['CatalogueFormat'];

/** Un ingrédient tel que la fiche le détaille. */
export type IngredientApi = components['schemas']['CatalogueProductDetail']['ingredients'][number];

/** Une fiche telle que `GET /products/{id}` la renvoie. L'identifiant est un UUID. */
export type FicheApi = components['schemas']['CatalogueProductDetail'];

/** Conditionnement d'un format : boîte, sachet ou boîte métal. */
export type PackagingApi = FormatApi['packaging'];

/* ─────────────────────────────────────────────────────────────────────────
 * ÉCART AU CONTRAT — création de produit (US-080), au 10/12/2026.
 *
 * `openapi.yaml` décrit pour `POST /admin/products` le modèle cible
 * (`CreateProductRequest` : catégories, `type`, `vatRateBps`, variantes avec
 * `label`, `slug`). Le back implémente le modèle actuel, formats et
 * `typeTea` : voir `docs/PRODUCT-CREATION.md` de brume_back, qui documente
 * l'écart. Ces formes recopient `CreateProductDto` et `AdminProductDto`, à
 * remplacer par des alias quand le contrat les décrira.
 * ───────────────────────────────────────────────────────────────────────── */

/** Un format à créer. `sku` : unique dans tout le catalogue. */
export interface CreateFormatApi {
  sku: string;
  packaging: PackagingApi;
  /** Grammage, en grammes. */
  quantity: number;
  /** Prix TTC, en centimes. */
  price: number;
  stock?: number;
}

/** Corps de `POST /admin/products`. Aucun champ en plus : le back les refuse. */
export interface CreateProductApi {
  name: string;
  description?: string | null;
  origin?: string | null;
  typeTea?: string | null;
  /** Image en data URI base64. */
  image?: string | null;
  howMuchCaffeine: CaffeineApi;
  moment: MomentApi;
  /** `false` par défaut : brouillon, absent de toutes les routes publiques. */
  published?: boolean;
  ingredientIds: string[];
  formats: CreateFormatApi[];
}

/** Produit tel que le back-office le lit : brouillon compris, stock exact. */
export interface AdminProductApi {
  id: string;
  name: string;
  description: string | null;
  origin: string | null;
  typeTea: string | null;
  image: string | null;
  howMuchCaffeine: CaffeineApi;
  moment: MomentApi;
  published: boolean;
  version: number;
  ingredients: { id: string; name: string; type: IngredientApi['type'] }[];
  formats: (Required<CreateFormatApi> & { id: string })[];
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}
