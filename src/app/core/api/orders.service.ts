import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import type { OrderConfirmation, OrderNotification } from './api.types';

/**
 * Commandes du client connecté (US-030).
 *
 * Classe abstraite servant de jeton d'injection : `app.config.ts` fournit
 * `OrdersHttpService` ou `OrdersMockService`.
 *
 * Comme le panier, une commande est celle du titulaire du cookie de session :
 * celle d'un autre client répond `404`, jamais `403`, pour ne pas révéler
 * qu'elle existe.
 */
@Injectable()
export abstract class OrdersService {
  /**
   * `GET /orders/{id}` — commande et statut réel, tel que les webhooks de
   * paiement l'ont fixé. Le front ne fait que relire : il ne fait jamais
   * passer une commande à `PAID` lui-même.
   */
  abstract get(id: string): Observable<OrderConfirmation>;

  /**
   * Relance l'email de confirmation après un échec d'envoi. **Hors contrat**
   * (voir `api.types.ts`).
   *
   * Relance le même envoi : rejouer la demande ne crée jamais un second
   * email. Refus possibles : `NOT_FOUND` (404), `MAIL_RETRY_NOT_ALLOWED`
   * (409, envoi déjà parti, en cours ou incertain), `CONFLICT` (409, rien à
   * relancer : commande pas encore payée).
   */
  abstract resendConfirmation(id: string): Observable<OrderNotification>;
}

/** Implémentation réelle. Cookies et en-tête CSRF sont ajoutés par `credentialsInterceptor`. */
@Injectable()
export class OrdersHttpService extends OrdersService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}/orders`;

  override get(id: string): Observable<OrderConfirmation> {
    return this.http.get<OrderConfirmation>(`${this.baseUrl}/${encodeURIComponent(id)}`);
  }

  override resendConfirmation(id: string): Observable<OrderNotification> {
    return this.http.post<OrderNotification>(
      `${this.baseUrl}/${encodeURIComponent(id)}/confirmation-email`,
      null,
    );
  }
}
