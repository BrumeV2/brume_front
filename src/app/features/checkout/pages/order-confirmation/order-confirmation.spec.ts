import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of, throwError } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { OrderConfirmation } from '../../../../core/api/api.types';
import {
  COMMANDES_DEMO,
  ORDERS_FIXTURE,
  type MockOrder,
} from '../../../../core/api/mocks/fixtures/orders.fixture';
import {
  ORDERS_MOCK_OPTIONS,
  OrdersMockService,
} from '../../../../core/api/mocks/orders.mock.service';
import { SessionMockService } from '../../../../core/api/mocks/session.mock.service';
import { UsersMockService } from '../../../../core/api/mocks/users.mock.service';
import { OrdersService } from '../../../../core/api/orders.service';
import { SessionService } from '../../../../core/api/session.service';
import { UsersService } from '../../../../core/api/users.service';
import { checkoutRoutes } from '../../checkout.routes';
import { accountRoutes } from '../../../account/account.routes';
import { SUIVI_CONFIRMATION } from './order-confirmation';

const EN_ATTENTE = ORDERS_FIXTURE[1] as MockOrder;

/** Payée à la première relecture, mais le premier envoi d'email échoue. */
const ECHEC_ENVOI: MockOrder = {
  ...EN_ATTENTE,
  order: {
    ...EN_ATTENTE.order,
    id: 'f2000000-0000-4000-8000-000000000099',
    number: 'BR-2026-000099',
  },
  payeeApresLectures: 1,
  echecsEnvoi: 1,
};

/** Paiement jamais confirmé pendant le suivi. */
const BLOQUEE: MockOrder = {
  ...EN_ATTENTE,
  order: { ...EN_ATTENTE.order, id: 'f2000000-0000-4000-8000-000000000098' },
  payeeApresLectures: 100,
};

describe('Confirmation de commande (US-030)', () => {
  let harness: RouterTestingHarness;

  const configurer = ({ lecturesMax = 10, intervalleMs = 5 } = {}): void => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'commande', children: checkoutRoutes },
            { path: 'compte', children: accountRoutes },
          ],
          withComponentInputBinding(),
        ),
        { provide: UsersService, useClass: UsersMockService },
        { provide: SessionService, useClass: SessionMockService },
        { provide: OrdersService, useClass: OrdersMockService },
        {
          provide: ORDERS_MOCK_OPTIONS,
          useValue: { delayMs: 0, commandes: [...ORDERS_FIXTURE, ECHEC_ENVOI, BLOQUEE] },
        },
        { provide: SUIVI_CONFIRMATION, useValue: { intervalleMs, lecturesMax } },
      ],
    });
  };

  /** Laisse passer quelques relectures, puis met la page à jour. */
  const attendre = async (ms = 60): Promise<void> => {
    await new Promise((resoudre) => setTimeout(resoudre, ms));
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const ouvrir = async (id: string): Promise<HTMLElement> => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/commande/${id}`);
    await attendre();
    return harness.routeNativeElement as HTMLElement;
  };

  const texte = (racine: HTMLElement, selecteur: string): string =>
    (racine.querySelector(selecteur)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const bouton = (racine: HTMLElement, libelle: string): HTMLButtonElement | undefined =>
    [...racine.querySelectorAll('button')].find((b) => b.textContent?.includes(libelle));

  describe('avec les commandes simulées', () => {
    beforeEach(() => configurer());

    it('affiche la référence, l’état réel et le canal retenu', async () => {
      const page = await ouvrir(COMMANDES_DEMO.PAYEE);

      expect(texte(page, 'h1')).toBe('Merci, ta commande est confirmée.');
      expect(texte(page, '.reference')).toBe('BR-2026-000001');
      expect(texte(page, '.etat')).toBe('Payée');
      expect(texte(page, '.notification')).toContain('Confirmation par email');
      expect(texte(page, '.notification')).toContain('Email envoyé à camille.martin@example.com');
    });

    it('donne accès au détail : lignes, montants de l’API, TVA et adresse', async () => {
      const page = await ouvrir(COMMANDES_DEMO.PAYEE);
      const detail = page.querySelector('details');

      expect(texte(page, 'summary')).toBe('Voir le détail de la commande');
      expect(texte(page, '.lignes')).toContain('Earl Grey Impérial');
      expect(texte(page, '.lignes')).toContain('100 g · 12,90 € × 2');
      expect(texte(page, '.montants__total')).toContain('46,60 €');
      expect(texte(page, '.montants')).toContain('Livraison · Livraison à domicile');
      expect(texte(page, '.montants')).toContain('dont TVA 5,5 %');
      expect(texte(page, 'address')).toContain('12 rue des Lilas 69003 Lyon');
      expect(detail?.open).toBe(false);
    });

    // Validation n°1 : en attente, puis payée.
    it('suit une commande en attente jusqu’au paiement, puis l’envoi de l’email', async () => {
      TestBed.resetTestingModule();
      // Relectures espacées : l'état d'attente doit rester visible un instant.
      configurer({ intervalleMs: 150 });
      const page = await ouvrir(COMMANDES_DEMO.EN_ATTENTE);

      expect(texte(page, 'h1')).toBe('Ta commande est enregistrée.');
      expect(texte(page, '.etat')).toBe('Paiement en attente de confirmation');
      expect(texte(page, '.notification')).toContain('dès que le paiement sera confirmé');

      await attendre(400);

      expect(texte(page, 'h1')).toBe('Merci, ta commande est confirmée.');
      expect(texte(page, '.etat')).toBe('Payée');
      expect(texte(page, '.notification')).toContain('Email envoyé à camille.martin@example.com');
      const service = TestBed.inject(OrdersService) as OrdersMockService;
      expect(service.envoisEffectues(COMMANDES_DEMO.EN_ATTENTE)).toBe(1);
    });

    // Validation n°2 : l'envoi échoue, la relance repart sans doublon.
    it('relance un email en échec une seule fois, même sur un double clic', async () => {
      const service = TestBed.inject(OrdersService) as OrdersMockService;
      const relance = vi.spyOn(service, 'resendConfirmation');
      const page = await ouvrir(ECHEC_ENVOI.order.id);

      expect(texte(page, '.etat')).toBe('Payée');
      expect(texte(page, '.notification')).toContain('n’a pas pu être envoyé');
      expect(texte(page, '.notification')).toContain('Ta commande est bien enregistrée.');
      expect(service.envoisEffectues(ECHEC_ENVOI.order.id)).toBe(0);

      const renvoyer = bouton(page, 'Renvoyer l’email');
      renvoyer?.click();
      renvoyer?.click();
      await attendre();

      expect(relance).toHaveBeenCalledTimes(1);
      expect(texte(page, '.notification')).toContain('Email envoyé à camille.martin@example.com');
      expect(bouton(page, 'Renvoyer l’email')).toBeUndefined();
      expect(service.envoisEffectues(ECHEC_ENVOI.order.id)).toBe(1);
    });

    it('n’offre aucune relance pour une commande annulée, et dit pourquoi', async () => {
      const page = await ouvrir(COMMANDES_DEMO.ANNULEE);

      expect(texte(page, 'h1')).toBe('Cette commande est annulée.');
      expect(texte(page, '.etat')).toBe('Annulée');
      expect(texte(page, '.message')).toContain('n’a pas abouti avant la fin de la réservation');
      expect(page.querySelector('.notification')).toBeNull();
    });

    it('annonce une commande introuvable, y compris celle d’un autre client', async () => {
      const page = await ouvrir('f2000000-0000-4000-8000-0000000000ff');

      expect(texte(page, 'h1')).toBe('Commande introuvable.');
      expect(texte(page, '[role=alert]')).toContain('n’est pas rattachée à ton compte');
    });
  });

  it('rend la main au client quand le paiement tarde, sans relire indéfiniment', async () => {
    configurer({ lecturesMax: 3 });
    const service = TestBed.inject(OrdersService);
    const lecture = vi.spyOn(service, 'get');
    const page = await ouvrir(BLOQUEE.order.id);
    // La dernière réponse doit être arrivée : le suivi s'arrête après elle.
    await attendre(150);

    // « Au plus » : une lecture lente fait sauter la suivante (exhaustMap).
    const lectures = lecture.mock.calls.length;
    expect(lectures).toBeGreaterThan(0);
    expect(lectures).toBeLessThanOrEqual(3);
    expect(texte(page, '.bloc')).toContain('Ton paiement n’est pas encore confirmé');
    expect(texte(page, '.message')).not.toContain('se met à jour toute seule');

    bouton(page, 'Actualiser')?.click();
    await attendre(200);

    expect(lecture.mock.calls.length).toBeGreaterThan(lectures);
  });

  it('ne promet plus de mise à jour quand une relecture échoue', async () => {
    configurer();
    const enAttente: OrderConfirmation = { ...EN_ATTENTE.order, notification: null };
    vi.spyOn(TestBed.inject(OrdersService), 'get')
      .mockReturnValueOnce(of(enAttente))
      .mockReturnValue(throwError(() => new Error('réseau')));
    const page = await ouvrir(COMMANDES_DEMO.EN_ATTENTE);

    expect(texte(page, '.etat')).toBe('Paiement en attente de confirmation');
    expect(texte(page, '[role=alert]')).toContain('Impossible d’actualiser ta commande');
    expect(page.querySelector('.message')).toBeNull();
  });

  it('ne propose rien sur l’email d’une commande annulée, même en échec', async () => {
    configurer();
    const annuleeEchec: OrderConfirmation = {
      ...(ORDERS_FIXTURE[2] as MockOrder).order,
      status: 'CANCELLED',
      cancellationReason: 'ADMIN',
      notification: {
        channel: 'EMAIL',
        recipient: 'camille.martin@example.com',
        status: 'failed',
        sentAt: null,
      },
    };
    vi.spyOn(TestBed.inject(OrdersService), 'get').mockReturnValue(of(annuleeEchec));
    const page = await ouvrir(COMMANDES_DEMO.ENVOI_ECHOUE);

    expect(texte(page, 'h1')).toBe('Cette commande est annulée.');
    expect(page.querySelector('.notification')).toBeNull();
    expect(bouton(page, 'Renvoyer l’email')).toBeUndefined();
  });

  it('continue de relire une commande payée dont l’envoi n’a pas encore démarré', async () => {
    configurer({ lecturesMax: 3 });
    const sansEnvoi: OrderConfirmation = {
      ...(ORDERS_FIXTURE[0] as MockOrder).order,
      notification: null,
    };
    const lecture = vi.spyOn(TestBed.inject(OrdersService), 'get').mockReturnValue(of(sansEnvoi));
    const page = await ouvrir(COMMANDES_DEMO.PAYEE);
    await attendre(150);

    expect(lecture.mock.calls.length).toBeGreaterThan(1);
    expect(texte(page, '.notification')).toContain('Envoi en cours');
    expect(texte(page, '.bloc')).toContain('prend plus de temps que prévu');
    expect(bouton(page, 'Actualiser')).toBeDefined();
  });

  it('accueille le lien de l’email (/compte/commandes/{id}) sur la page de commande', async () => {
    configurer();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/compte/commandes/${COMMANDES_DEMO.PAYEE}`);
    await attendre();
    const page = harness.routeNativeElement as HTMLElement;

    expect(TestBed.inject(Router).url).toBe(`/commande/${COMMANDES_DEMO.PAYEE}`);
    expect(texte(page, '.reference')).toBe('BR-2026-000001');
  });

  it('reste honnête quand l’API ne dit rien de l’envoi (champ hors contrat)', async () => {
    configurer();
    const sansNotification: OrderConfirmation = { ...(ORDERS_FIXTURE[0] as MockOrder).order };
    vi.spyOn(TestBed.inject(OrdersService), 'get').mockReturnValue(of(sansNotification));
    const page = await ouvrir(COMMANDES_DEMO.PAYEE);

    expect(texte(page, '.notification')).toContain('envoyé à l’adresse de ton compte');
    expect(bouton(page, 'Renvoyer l’email')).toBeUndefined();
  });
});
