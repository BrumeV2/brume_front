import { Injectable, InjectionToken, inject } from '@angular/core';
import type { Observable } from 'rxjs';

import type { Order, OrderConfirmation, OrderNotification } from '../api.types';
import { OrdersService } from '../orders.service';

import { ORDERS_FIXTURE, type MockOrder } from './fixtures/orders.fixture';
import { mockUsers } from './fixtures/users.fixture';
import { MOCK_DELAY_MS, mockFail, mockOk } from './mock-delay';
import { MockSession } from './mock-session';

const PATH = '/api/orders';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface OrdersMockOptions {
  readonly delayMs: number;
  /** Commandes de départ. Par défaut, celles de la démonstration. */
  readonly commandes: readonly MockOrder[];
}

export const ORDERS_MOCK_OPTIONS = new InjectionToken<OrdersMockOptions>('ORDERS_MOCK_OPTIONS', {
  factory: () => ({ delayMs: MOCK_DELAY_MS, commandes: ORDERS_FIXTURE }),
});

/** Ce que le back sait d'une commande, et qui avance à chaque lecture. */
interface Etat {
  readonly userId: string;
  order: Order;
  notification: OrderNotification | null;
  lecturesAvantPaiement: number | null;
  echecsRestants: number;
  /** Emails réellement partis : jamais plus d'un, quoi que fasse le client. */
  envois: number;
}

/**
 * Implémentation simulée de `/orders/{id}` et de la relance d'email.
 *
 * Elle imite ce qui se passe **hors** du front, et que l'écran ne peut que
 * constater en relisant la commande :
 * - le webhook de paiement fait passer la commande à `PAID` quelques lectures
 *   après le retour de Stripe, et met l'email de confirmation en file ;
 * - le worker d'emails l'envoie à la lecture suivante, ou échoue ;
 * - la relance remet **le même** envoi en file (`order.confirmed:{id}`) : ni
 *   un double clic ni une seconde relance ne produisent un second email.
 *
 * L'état vit en mémoire : recharger la page rejoue la démonstration.
 */
@Injectable()
export class OrdersMockService extends OrdersService {
  private readonly session = inject(MockSession);
  private readonly options = inject(ORDERS_MOCK_OPTIONS);
  private readonly etats = new Map<string, Etat>(
    this.options.commandes.map((commande) => [
      commande.order.id,
      {
        userId: commande.userId,
        order: structuredClone(commande.order),
        notification: commande.notification === null ? null : { ...commande.notification },
        lecturesAvantPaiement: commande.payeeApresLectures ?? null,
        echecsRestants: commande.echecsEnvoi ?? 0,
        envois: commande.notification?.status === 'sent' ? 1 : 0,
      },
    ]),
  );

  override get(id: string): Observable<OrderConfirmation> {
    const refus = this.refus(id);
    if (refus !== null) return refus;

    const etat = this.etats.get(id) as Etat;
    this.avancer(etat);
    return mockOk(
      { ...structuredClone(etat.order), notification: copie(etat.notification) },
      this.options.delayMs,
    );
  }

  override resendConfirmation(id: string): Observable<OrderNotification> {
    const refus = this.refus(id, `${PATH}/${id}/confirmation-email`);
    if (refus !== null) return refus;

    const etat = this.etats.get(id) as Etat;
    const notification = etat.notification;
    if (notification === null) {
      return this.echec(409, 'CONFLICT', 'Aucun email à relancer : la commande n’est pas payée.');
    }
    // Comme `POST /admin/mails/{id}/retry` : seul un échec certain se relance.
    // Un envoi parti, en cours ou incertain ne repart pas, sans quoi le client
    // recevrait deux fois la même confirmation.
    if (notification.status !== 'failed' && notification.status !== 'retry') {
      return this.echec(409, 'MAIL_RETRY_NOT_ALLOWED', 'Cet email ne peut pas être relancé.');
    }

    etat.notification = { ...notification, status: 'pending' };
    return mockOk({ ...etat.notification }, this.options.delayMs);
  }

  /** Emails de confirmation réellement partis pour une commande. Pour les tests. */
  envoisEffectues(id: string): number {
    return this.etats.get(id)?.envois ?? 0;
  }

  /** Ce que le webhook et le worker d'emails ont fait depuis la dernière lecture. */
  private avancer(etat: Etat): void {
    if (etat.order.status === 'PENDING_PAYMENT' && etat.lecturesAvantPaiement !== null) {
      etat.lecturesAvantPaiement -= 1;
      if (etat.lecturesAvantPaiement <= 0) {
        etat.lecturesAvantPaiement = null;
        etat.order = {
          ...etat.order,
          status: 'PAID',
          paidAt: new Date().toISOString(),
          reservationExpiresAt: null,
        };
        etat.notification = {
          channel: 'EMAIL',
          recipient: this.destinataire(etat),
          status: 'pending',
          sentAt: null,
        };
      }
      return;
    }

    const notification = etat.notification;
    if (notification?.status === 'pending' || notification?.status === 'retry') {
      if (etat.echecsRestants > 0) {
        etat.echecsRestants -= 1;
        etat.notification = { ...notification, status: 'failed' };
      } else {
        etat.envois += 1;
        etat.notification = { ...notification, status: 'sent', sentAt: new Date().toISOString() };
      }
    }
  }

  /** L'email part à l'adresse du compte, comme `enqueueOrderConfirmation`. */
  private destinataire(etat: Etat): string {
    return mockUsers.find((user) => user.id === etat.userId)?.email ?? '';
  }

  /** Session, format de l'identifiant puis propriété, dans l'ordre du back. */
  private refus(id: string, path = `${PATH}/${id}`): Observable<never> | null {
    const userId = this.session.userId;
    if (userId === null) {
      return this.echec(401, 'UNAUTHENTICATED', 'Authentification requise.', path);
    }
    if (!UUID.test(id)) {
      return mockFail(
        400,
        'VALIDATION_ERROR',
        'Identifiant de commande invalide.',
        [{ field: 'id', constraints: ['isUuid'] }],
        path,
        this.options.delayMs,
      );
    }
    // La commande d'un autre client n'existe pas, pour lui.
    if (this.etats.get(id)?.userId !== userId) {
      return this.echec(404, 'NOT_FOUND', 'Commande introuvable.', path);
    }
    return null;
  }

  private echec(
    status: number,
    code: Parameters<typeof mockFail>[1],
    message: string,
    path = PATH,
  ): Observable<never> {
    return mockFail(status, code, message, undefined, path, this.options.delayMs);
  }
}

function copie(notification: OrderNotification | null): OrderNotification | null {
  return notification === null ? null : { ...notification };
}
