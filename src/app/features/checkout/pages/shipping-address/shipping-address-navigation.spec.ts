import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShippingAddress } from './shipping-address';
import { AuthStore } from '../../../../core/auth/auth.store';
import { CartStore } from '../../../../core/state/cart.store';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { UsersService } from '../../../../core/api/users.service';
import { mockUsers } from '../../../../core/api/mocks/fixtures/users.fixture';

@Component({ template: 'Page de sortie du checkout' })
class Destination {}

const ID = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'a0000000-0000-4000-8000-000000000002';
const ADDRESS = {
  firstName: 'Élodie',
  lastName: 'Martin',
  line1: '10 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  country: 'FR',
};
const response = (id = ID, address: typeof ADDRESS | null = ADDRESS) => ({
  checkoutContextId: id,
  address,
  validationStatus: address ? 'local_only' : null,
  warnings: address ? ['ADDRESS_VALIDATION_UNAVAILABLE'] : [],
  updatedAt: address ? '2026-12-10T10:00:00Z' : null,
});

describe('ShippingAddress — navigation réelle lors d’un changement de compte', () => {
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let auth: AuthStore;
  const drawer = vi.fn();
  const stable = async () => {
    await harness.fixture.whenStable();
    harness.detectChanges();
  };
  beforeEach(async () => {
    drawer.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'commande', component: ShippingAddress },
          { path: 'connexion', component: Destination },
          { path: 'boutique', component: Destination },
        ]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UsersService, useValue: {} },
        { provide: CartStore, useValue: { openDrawer: drawer } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthStore);
    auth.setUser(mockUsers[0]!);
    harness = await RouterTestingHarness.create();
  });
  afterEach(() => http.verify());

  it.each(['logout', 'switch'])(
    'redirige effectivement pendant un GET, ignore la réponse tardive, puis permet une nouvelle commande : %s',
    async (action) => {
      await harness.navigateByUrl(`/commande?checkout=${ID}`);
      await stable();
      const pending = http.expectOne(`/api/checkout/${ID}/shipping-address`);
      if (action === 'logout') auth.clear();
      else auth.setUser(mockUsers[1]!);
      // Sans attendre les effets : reproduit une réponse arrivée à la frontière du changement de compte.
      pending.flush(response());
      await stable();
      expect(TestBed.inject(Router).url).toBe(action === 'logout' ? '/connexion' : '/boutique');
      expect(harness.routeNativeElement?.textContent).not.toContain('Chargement');
      expect(harness.routeNativeElement?.textContent).not.toContain('Élodie');
      expect(TestBed.inject(ShippingAddressStore).saved()).toBeNull();
      expect(TestBed.inject(ShippingAddressStore).draft()).toBeNull();
      expect(drawer).toHaveBeenCalledTimes(action === 'switch' ? 1 : 0);

      auth.setUser(mockUsers[1]!);
      await harness.navigateByUrl('/commande');
      await stable();
      http
        .expectOne('/api/cart/validate')
        .flush({ valid: true, status: 'valid', checkoutContextId: OTHER });
      await stable();
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await stable();
      http.expectOne(`/api/checkout/${OTHER}/shipping-address`).flush(response(OTHER, null));
      await stable();
      expect(TestBed.inject(Router).url).toBe(`/commande?checkout=${OTHER}`);
      const fields = harness.routeNativeElement!.querySelectorAll('input');
      expect(fields[0]!.value).toBe('');
      ['Camille', 'Durand', '10 rue de la Paix', '', '75002', 'Paris'].forEach((value, i) => {
        fields[i]!.value = value;
        fields[i]!.dispatchEvent(new Event('input'));
      });
      harness
        .routeNativeElement!.querySelector('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await stable();
      const save = http.expectOne(`/api/checkout/${OTHER}/shipping-address`);
      expect(save.request.body.firstName).toBe('Camille');
      save.flush(response(OTHER, { ...ADDRESS, firstName: 'Camille', lastName: 'Durand' }));
      await stable();
      expect(harness.routeNativeElement?.textContent).toContain('Adresse enregistrée');
      expect(harness.routeNativeElement?.textContent).not.toContain('Élodie');
    },
  );

  it('ne redirige pas pendant l’initialisation normale ni lors d’une mise à jour du profil du même compte', async () => {
    await harness.navigateByUrl(`/commande?checkout=${ID}`);
    await stable();
    http.expectOne(`/api/checkout/${ID}/shipping-address`).flush(response());
    await stable();
    auth.setUser({ ...mockUsers[0]!, firstName: 'Profil mis à jour' });
    await stable();
    expect(TestBed.inject(Router).url).toBe(`/commande?checkout=${ID}`);
    expect(harness.routeNativeElement?.querySelector('input')?.value).toBe('Élodie');
    expect(drawer).not.toHaveBeenCalled();
  });
});
