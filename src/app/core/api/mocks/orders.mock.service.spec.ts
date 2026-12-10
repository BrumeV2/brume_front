import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';

import { toApiError } from '../api-error';
import { OrdersService } from '../orders.service';
import { COMMANDES_DEMO, ORDERS_FIXTURE, type MockOrder } from './fixtures/orders.fixture';
import { MOCK_ADMIN_ID } from './fixtures/users.fixture';
import { MockSession } from './mock-session';
import { ORDERS_MOCK_OPTIONS, OrdersMockService } from './orders.mock.service';

/** Commande payée dont le premier envoi d'email échouera. */
const ECHEC_AU_PAIEMENT: MockOrder = {
  ...(ORDERS_FIXTURE[1] as MockOrder),
  order: { ...(ORDERS_FIXTURE[1] as MockOrder).order, id: 'f2000000-0000-4000-8000-000000000099' },
  payeeApresLectures: 1,
  echecsEnvoi: 1,
};

describe('OrdersMockService (US-030)', () => {
  let service: OrdersMockService;

  const lire = (id: string) => firstValueFrom(service.get(id));
  const relancer = (id: string) => firstValueFrom(service.resendConfirmation(id));
  const refus = async (promesse: Promise<unknown>) => {
    try {
      await promesse;
    } catch (erreur) {
      return toApiError(erreur);
    }
    throw new Error('refus attendu');
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        { provide: OrdersService, useClass: OrdersMockService },
        {
          provide: ORDERS_MOCK_OPTIONS,
          useValue: { delayMs: 0, commandes: [...ORDERS_FIXTURE, ECHEC_AU_PAIEMENT] },
        },
      ],
    });
    service = TestBed.inject(OrdersService) as OrdersMockService;
  });

  it('renvoie une commande payée avec sa référence et son email parti', async () => {
    const commande = await lire(COMMANDES_DEMO.PAYEE);

    expect(commande).toMatchObject({ number: 'BR-2026-000001', status: 'PAID' });
    expect(commande.notification).toMatchObject({
      channel: 'EMAIL',
      recipient: 'camille.martin@example.com',
      status: 'sent',
    });
  });

  // Validation n°1 : en attente, puis payée par le webhook.
  it('passe une commande en attente à `PAID`, puis envoie l’email une seule fois', async () => {
    const premiere = await lire(COMMANDES_DEMO.EN_ATTENTE);
    expect(premiere.status).toBe('PENDING_PAYMENT');
    expect(premiere.notification).toBeNull();

    const payee = await lire(COMMANDES_DEMO.EN_ATTENTE);
    expect(payee).toMatchObject({ status: 'PAID', reservationExpiresAt: null });
    expect(payee.paidAt).not.toBeNull();
    expect(payee.notification?.status).toBe('pending');

    expect((await lire(COMMANDES_DEMO.EN_ATTENTE)).notification?.status).toBe('sent');
    await lire(COMMANDES_DEMO.EN_ATTENTE);
    expect(service.envoisEffectues(COMMANDES_DEMO.EN_ATTENTE)).toBe(1);
  });

  // Validation n°2 : l'envoi échoue, la relance repart sans doublon.
  it('relance le même envoi après un échec, sans second email', async () => {
    const id = ECHEC_AU_PAIEMENT.order.id;
    await lire(id); // payée, email en file
    expect((await lire(id)).notification?.status).toBe('failed');
    expect(service.envoisEffectues(id)).toBe(0);

    expect((await relancer(id)).status).toBe('pending');
    // Second clic avant que l'envoi soit tranché : refusé, rien ne repart.
    expect((await refus(relancer(id))).code).toBe('MAIL_RETRY_NOT_ALLOWED');

    expect((await lire(id)).notification?.status).toBe('sent');
    // Et une fois parti, il ne se relance plus.
    expect((await refus(relancer(id))).code).toBe('MAIL_RETRY_NOT_ALLOWED');
    expect(service.envoisEffectues(id)).toBe(1);
  });

  it('relance la commande de démonstration dont l’email a échoué', async () => {
    expect((await relancer(COMMANDES_DEMO.ENVOI_ECHOUE)).status).toBe('pending');
    expect((await lire(COMMANDES_DEMO.ENVOI_ECHOUE)).notification?.status).toBe('sent');
    expect(service.envoisEffectues(COMMANDES_DEMO.ENVOI_ECHOUE)).toBe(1);
  });

  it('n’a rien à relancer tant que la commande n’est pas payée', async () => {
    const erreur = await refus(relancer(COMMANDES_DEMO.EN_ATTENTE));

    expect(erreur).toMatchObject({ statusCode: 409, code: 'CONFLICT' });
  });

  it('répond 404 sur la commande d’un autre client, sans révéler qu’elle existe', async () => {
    TestBed.inject(MockSession).openAs(MOCK_ADMIN_ID);

    expect((await refus(lire(COMMANDES_DEMO.PAYEE))).code).toBe('NOT_FOUND');
    expect((await refus(relancer(COMMANDES_DEMO.ENVOI_ECHOUE))).code).toBe('NOT_FOUND');
  });

  it('répond 404 sur une commande inconnue et 400 sur un identifiant mal formé', async () => {
    expect((await refus(lire('f2000000-0000-4000-8000-0000000000ff'))).code).toBe('NOT_FOUND');
    expect((await refus(lire('pas-un-uuid'))).fieldErrors).toEqual({ id: ['isUuid'] });
  });

  it('répond 401 sans session', async () => {
    TestBed.inject(MockSession).close();

    expect((await refus(lire(COMMANDES_DEMO.PAYEE))).code).toBe('UNAUTHENTICATED');
  });
});
