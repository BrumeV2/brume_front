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
});
