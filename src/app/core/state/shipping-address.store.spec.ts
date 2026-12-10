import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AuthStore } from '../auth/auth.store';
import { UsersService } from '../api/users.service';
import { mockUsers } from '../api/mocks/fixtures/users.fixture';
import type { ShippingAddressResponse } from '../api/api.types';
import { ShippingAddressStore } from './shipping-address.store';

const ID = 'a0000000-0000-4000-8000-000000000001';
const ADDRESS = {
  firstName: 'Élodie',
  lastName: 'Martin',
  line1: '10 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  country: 'FR',
};
const SAVED: ShippingAddressResponse = {
  checkoutContextId: ID,
  address: ADDRESS,
  validationStatus: 'local_only',
  warnings: ['ADDRESS_VALIDATION_UNAVAILABLE'],
  updatedAt: '2026-12-10T10:00:00Z',
};

describe('ShippingAddressStore — isolation des données personnelles', () => {
  let store: ShippingAddressStore;
  let auth: AuthStore;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [{ provide: UsersService, useValue: {} }] });
    auth = TestBed.inject(AuthStore);
    auth.setUser(mockUsers[0]!);
    store = TestBed.inject(ShippingAddressStore);
    store.scope(mockUsers[0]!.id, ID);
    store.setSaved(SAVED);
    store.setDraft({ ...ADDRESS, city: 'Lyon' });
    TestBed.tick();
  });

  it('conserve séparément le brouillon et l’adresse confirmée pour le même contexte', () => {
    store.scope(mockUsers[0]!.id, ID);
    expect(store.draft()?.city).toBe('Lyon');
    expect(store.saved()?.address?.city).toBe('Paris');
  });
  it.each(['logout', 'switch'])(
    'efface les deux instantanés au changement de session : %s',
    (action) => {
      if (action === 'logout') auth.clear();
      else auth.setUser(mockUsers[1]!);
      TestBed.tick();
      expect(store.draft()).toBeNull();
      expect(store.saved()).toBeNull();
    },
  );
  it('efface les deux instantanés au changement de contexte de commande', () => {
    store.scope(mockUsers[0]!.id, 'a0000000-0000-4000-8000-000000000002');
    expect(store.draft()).toBeNull();
    expect(store.saved()).toBeNull();
  });

  describe('mode de livraison US-027', () => {
    const METHOD = {
      checkoutContextId: ID,
      offer: {
        id: 'offer_1',
        carrier: 'Colissimo',
        service: 'Domicile',
        amountCents: 590,
        currency: 'EUR' as const,
        estimatedDays: 2,
        expiresAt: null,
      },
      itemsTotalCents: 4800,
      shippingCents: 590,
      totalCents: 5390,
    };
    beforeEach(() => store.setMethod(METHOD));

    it('conserve l’offre quand l’adresse renvoyée est identique', () => {
      store.setSaved({ ...SAVED, updatedAt: '2026-12-10T11:00:00Z' });
      expect(store.method()).toEqual(METHOD);
      expect(store.notice()).toBeNull();
    });
    it('retire l’offre et ses frais quand l’adresse change', () => {
      store.setSaved({ ...SAVED, address: { ...ADDRESS, city: 'Lyon' } });
      expect(store.method()).toMatchObject({ offer: null, shippingCents: null, totalCents: 4800 });
      expect(store.notice()).toBe('address');
    });
    it('ignore une sélection d’un autre contexte de commande', () => {
      store.setMethod({ ...METHOD, checkoutContextId: 'a0000000-0000-4000-8000-000000000002' });
      expect(store.method()).toEqual(METHOD);
    });
    it('ne signale rien au panier modifié sans offre confirmée', () => {
      store.invalidateMethod('cart');
      store.invalidateMethod('cart');
      expect(store.notice()).toBe('cart');
      store.scope(mockUsers[0]!.id, 'a0000000-0000-4000-8000-000000000002');
      store.invalidateMethod('cart');
      expect(store.notice()).toBeNull();
    });
    it('oublie l’offre au changement de compte', () => {
      auth.setUser(mockUsers[1]!);
      TestBed.tick();
      expect(store.method()).toBeNull();
    });
  });
});
