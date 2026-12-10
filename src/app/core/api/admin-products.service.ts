import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import type { AdminProductApi, CreateProductApi } from './catalogue-api.types';

/**
 * Catalogue côté back-office (US-080), réservé au rôle ADMIN.
 *
 * Classe abstraite servant de jeton d'injection : `app.config.ts` fournit
 * `AdminProductsHttpService` ou `AdminProductsMockService`, sur le même
 * drapeau que le catalogue public, pour que les ingrédients choisis existent
 * dans le référentiel interrogé.
 */
@Injectable()
export abstract class AdminProductsService {
  /**
   * `POST /admin/products` — création atomique : produit, formats et
   * ingrédients ensemble ou pas du tout. Brouillon sauf `published: true`.
   *
   * Refus possibles : `VALIDATION_ERROR` (400, champ invalide ou ingrédient
   * introuvable ; 409, référence déjà utilisée, `details[].field` =
   * `formats.{index}.sku`), `UNAUTHENTICATED` (401), `FORBIDDEN` (403).
   */
  abstract create(body: CreateProductApi): Observable<AdminProductApi>;
}

/** Implémentation réelle. Cookies et en-tête CSRF sont ajoutés par `credentialsInterceptor`. */
@Injectable()
export class AdminProductsHttpService extends AdminProductsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/admin/products`;

  override create(body: CreateProductApi): Observable<AdminProductApi> {
    return this.http.post<AdminProductApi>(this.baseUrl, body);
  }
}
