import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { firstValueFrom, of, throwError, type Observable } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { Cart, UserProfile } from '../../../../core/api/api.types';
import { CartService } from '../../../../core/api/cart.service';
import { ShippingAddressService } from '../../../../core/api/shipping-address.service';
import { ShippingMethodService } from '../../../../core/api/shipping-method.service';
import { ProductsMockService } from '../../../../core/api/mocks/products.mock.service';
import { UsersMockService } from '../../../../core/api/mocks/users.mock.service';
import { ProductsService } from '../../../../core/api/products.service';
import { UsersService } from '../../../../core/api/users.service';
import { CartStore } from '../../../../core/state/cart.store';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { AuthStore } from '../../../../core/auth/auth.store';
import { provideCartForTests } from '../../../../core/state/cart.testing';
import { checkoutRoutes } from '../../checkout.routes';

@Component({ template: '' })
class Page {}

class Visiteur extends UsersService {
  override getMe(): Observable<UserProfile> {
    return throwError(() => new HttpErrorResponse({ status: 401 }));
  }
  override updateMe(): Observable<UserProfile> {
    return throwError(() => new HttpErrorResponse({ status: 401 }));
  }
}

describe('Checkout (US-025)', () => {
  let harness: RouterTestingHarness;

  const configurer = (users: typeof UsersService = UsersMockService): void => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(
          [
            { path: 'commande', children: checkoutRoutes },
            { path: 'connexion', component: Page },
          ],
          withComponentInputBinding(),
        ),
        provideCartForTests(),
        {
          provide: ShippingAddressService,
          useValue: {
            createContext: () => throwError(() => new Error('Backend absent de ce test US-025')),
          },
        },
        { provide: UsersService, useClass: users },
        { provide: ProductsService, useClass: ProductsMockService },
      ],
    });
  };

  const attendre = async (): Promise<void> => {
    await new Promise((resoudre) => setTimeout(resoudre, 900));
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const ouvrir = async (): Promise<HTMLElement> => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/commande');
    await attendre();
    return harness.routeNativeElement as HTMLElement;
  };

  const texte = (racine: HTMLElement, selecteur: string): string =>
    (racine.querySelector(selecteur)?.textContent ?? '').replace(/\s+/g, ' ').trim();

  const remplir = async (quantite = 2): Promise<void> => {
    const matcha = await firstValueFrom(
      TestBed.inject(ProductsService).getBySlug('matcha-ceremonie'),
    );
    const [boite] = matcha.variants;
    if (boite === undefined) throw new Error('format absent');
    await TestBed.inject(CartStore).add(matcha, boite, quantite);
  };

  describe('client connecté', () => {
    beforeEach(() => configurer());

    // Validation n°1 : panier valide.
    it('entre dans la commande avec un panier confirmé', async () => {
      await remplir();
      const page = await ouvrir();

      expect([...page.querySelectorAll('.etape__titre')].map((e) => e.textContent?.trim())).toEqual(
        ['01 Tes coordonnées', '02 Livraison', '03 Paiement'],
      );
      expect(texte(page, '.recap__ligne')).toContain('Matcha cérémonie');
      expect(texte(page, '.recap__ligne')).toContain('Boîte 50 g · ×2');
      expect(texte(page, '.recap__montants')).toContain('48');
      // US-024 : livraison et total encore inconnus, annoncés comme tels.
      expect(texte(page, '.recap__montants')).toContain('À sélectionner');
      expect(texte(page, '.recap__total')).toContain('Connu après le choix de la livraison');
    });

    it('affiche les frais confirmés et le total serveur, puis les retire si le panier change', async () => {
      await remplir();
      const page = await ouvrir();
      const livraison = TestBed.inject(ShippingAddressStore);
      const id = 'a0000000-0000-4000-8000-000000000001';
      livraison.scope(TestBed.inject(AuthStore).user()!.id, id);
      livraison.setMethod({
        checkoutContextId: id,
        offer: {
          id: 'offer_1',
          carrier: 'Colissimo',
          service: 'Domicile',
          amountCents: 590,
          currency: 'EUR',
          estimatedDays: 2,
          expiresAt: null,
        },
        itemsTotalCents: 4800,
        shippingCents: 590,
        totalCents: 5390,
      });
      harness.detectChanges();
      expect(texte(page, '.recap__montants')).toContain('5,90 €');
      expect(texte(page, '.recap__total')).toContain('53,90 €');

      await remplir(1);
      harness.detectChanges();
      expect(livraison.method()?.offer).toBeNull();
      expect(livraison.notice()).toBe('cart');
    });

    it('affiche les offres après l’adresse, les masque pendant sa modification', async () => {
      const id = 'a0000000-0000-4000-8000-000000000001';
      const address = {
        firstName: 'Camille',
        lastName: 'Durand',
        line1: '10 rue de la Paix',
        postalCode: '75002',
        city: 'Paris',
        country: 'FR',
      };
      const saved = (a: typeof address | null) => ({
        checkoutContextId: id,
        address: a,
        validationStatus: a ? ('local_only' as const) : null,
        warnings: [],
        updatedAt: a ? '2026-12-10T10:00:00Z' : null,
      });
      TestBed.overrideProvider(ShippingAddressService, {
        useValue: {
          createContext: () => of({ status: 'valid', id }),
          get: () => of(saved(null)),
          put: () => of(saved(address)),
        },
      });
      const load = vi.fn(() =>
        of({
          offers: [
            {
              id: 'offer_1',
              carrier: 'Colissimo',
              service: 'Domicile',
              amountCents: 590,
              currency: 'EUR' as const,
              estimatedDays: 2,
              expiresAt: null,
            },
          ],
          method: {
            checkoutContextId: id,
            offer: null,
            itemsTotalCents: 4800,
            shippingCents: null,
            totalCents: 4800,
          },
        }),
      );
      TestBed.overrideProvider(ShippingMethodService, { useValue: { load } });
      await remplir();
      const page = await ouvrir();
      expect(page.querySelector('app-shipping-method')).toBeNull();

      const champs = page.querySelectorAll<HTMLInputElement>('app-shipping-address input');
      [
        address.firstName,
        address.lastName,
        address.line1,
        '',
        address.postalCode,
        address.city,
      ].forEach((valeur, i) => {
        champs[i]!.value = valeur;
        champs[i]!.dispatchEvent(new Event('input'));
      });
      page
        .querySelector('app-shipping-address form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await attendre();
      expect(load).toHaveBeenCalledWith(id, false);
      expect(texte(page, 'app-shipping-method')).toContain('Colissimo · Domicile');

      [...page.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent?.includes('Modifier mon adresse'))!
        .click();
      harness.detectChanges();
      expect(page.querySelector('app-shipping-method')).toBeNull();
    });

    // Validation n°1 : panier vide.
    it('n’entre pas dans la commande avec un panier vide', async () => {
      const page = await ouvrir();

      expect(texte(page, '.bloc__titre')).toBe('Ton panier est vide.');
      expect(page.querySelector('.etapes')).toBeNull();
    });

    // Validation n°2 : prix modifié avant validation, puis nouvelle demande.
    it('présente un changement de prix et attend une nouvelle confirmation', async () => {
      await remplir(1);
      // La lecture initiale du panier doit être passée avant que le prix change.
      TestBed.tick();
      await new Promise((resoudre) => setTimeout(resoudre, 450));
      const service = TestBed.inject(CartService);
      const actuel = await firstValueFrom(service.get());
      const augmente: Cart = {
        ...actuel,
        items: actuel.items.map((item) => ({
          ...item,
          unitPriceCents: 2600,
          lineTotalCents: 2600,
        })),
        itemsTotalCents: 2600,
      };
      vi.spyOn(service, 'get').mockReturnValue(of(augmente));

      const page = await ouvrir();

      expect(texte(page, '.bloc__titre')).toBe('Ton panier a changé depuis son affichage.');
      expect(texte(page, '.ecarts')).toContain('est passé de 24');
      expect(page.querySelector('.etapes')).toBeNull();

      // L'API renvoie de nouveau le même panier : il est confirmé.
      page.querySelector<HTMLButtonElement>('.bloc__actions button')?.click();
      await attendre();

      expect(page.querySelector('.etapes')).not.toBeNull();
      expect(texte(page, '.recap__montants')).toContain('26');
    });
  });

  it('renvoie un visiteur vers la connexion (compte obligatoire, D-013)', async () => {
    configurer(Visiteur);
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/commande');

    expect(TestBed.inject(Router).url).toBe('/connexion');
  });
});
