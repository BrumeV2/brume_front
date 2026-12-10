import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShippingMethod } from './shipping-method';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { CartStore } from '../../../../core/state/cart.store';
import { AuthStore } from '../../../../core/auth/auth.store';
import { UsersService } from '../../../../core/api/users.service';
import { mockUsers } from '../../../../core/api/mocks/fixtures/users.fixture';
import { credentialsInterceptor } from '../../../../core/interceptors/credentials-interceptor';
import type { ShippingOffer } from '../../../../core/api/shipping-method.service';

const ID = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'a0000000-0000-4000-8000-000000000002';
const base = (id = ID) => `/api/checkout/${id}`;
const COLISSIMO: ShippingOffer = {
  id: 'offer_colissimo',
  carrier: 'Colissimo',
  service: 'Domicile',
  amountCents: 590,
  currency: 'EUR',
  estimatedDays: 2,
  expiresAt: '2026-12-10T12:00:00Z',
};
const RELAIS: ShippingOffer = {
  ...COLISSIMO,
  id: 'offer_relais',
  carrier: 'Mondial Relay',
  service: 'Point relais',
  amountCents: 390,
  estimatedDays: null,
};
const method = (offer: ShippingOffer | null, id = ID) => ({
  checkoutContextId: id,
  offer,
  itemsTotalCents: 4800,
  shippingCents: offer?.amountCents ?? null,
  totalCents: 4800 + (offer?.amountCents ?? 0),
});
/** Réponse brume-api : offres valides et sélection confirmée dans le même corps. */
const state = (list: ShippingOffer[], chosen: ShippingOffer | null = null, id = ID) => ({
  checkoutContextId: id,
  status: list.length ? 'AVAILABLE' : 'NO_OFFERS',
  offers: list.map((o) => ({
    id: o.id,
    carrier: o.carrier,
    serviceCode: 'code',
    serviceName: o.service,
    amountCents: o.amountCents,
    currency: o.currency,
    estimatedDays: o.estimatedDays,
    durationTerms: null,
    expiresAt: o.expiresAt,
  })),
  selectedOfferId: chosen?.id ?? null,
  requiresSelection: !chosen,
  expiresAt: '2026-12-10T12:00:00Z',
  itemsTotalCents: 4800,
  shippingCents: chosen?.amountCents ?? null,
  totalCents: 4800 + (chosen?.amountCents ?? 0),
});
const error = (status: number, code: string) =>
  [
    { statusCode: status, code, message: 'interne' },
    { status, statusText: 'Error' },
  ] as const;

describe('Mode de livraison US-027 — composant et vraie couche HTTP', () => {
  let fixture: ComponentFixture<ShippingMethod>;
  let http: HttpTestingController;
  let store: ShippingAddressStore;
  const page = (): HTMLElement => fixture.nativeElement;
  const text = () => page().textContent!.replace(/\s+/g, ' ');
  const radios = () => [...page().querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const button = (label: string) =>
    [...page().querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent!.includes(label),
    )!;
  const stable = async () => {
    // Laisse les `await` du composant (Promise.all, firstValueFrom) se dérouler.
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const flushLoad = async (
    list: ShippingOffer[] = [COLISSIMO, RELAIS],
    chosen: ShippingOffer | null = null,
  ) => {
    http.expectOne({ method: 'GET', url: `${base()}/shipping-offers` }).flush(state(list, chosen));
    await stable();
  };
  const open = async (list?: ShippingOffer[], chosen?: ShippingOffer | null) => {
    fixture = TestBed.createComponent(ShippingMethod);
    fixture.componentRef.setInput('checkout', ID);
    fixture.detectChanges();
    if (list !== undefined || chosen !== undefined) await flushLoad(list, chosen);
  };
  const choose = async (index: number) => {
    radios()[index]!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-10T10:00:00Z'));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([credentialsInterceptor])),
        provideHttpClientTesting(),
        { provide: UsersService, useValue: {} },
        { provide: CartStore, useValue: { openDrawer: vi.fn() } },
      ],
    });
    TestBed.inject(AuthStore).setUser(mockUsers[0]!);
    store = TestBed.inject(ShippingAddressStore);
    store.scope(mockUsers[0]!.id, ID);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('affiche un chargement puis les offres réelles, sans délai fictif ni identifiant technique', async () => {
    await open();
    expect(text()).toContain('Recherche des modes de livraison');
    await flushLoad();
    expect(radios()).toHaveLength(2);
    expect(radios().every((r) => !r.checked)).toBe(true);
    expect(text()).toContain('Colissimo · Domicile');
    expect(text()).toContain('5,90 €');
    expect(text()).toContain('Livraison estimée en 2 jours ouvrés');
    expect(text()).toContain('Mondial Relay · Point relais');
    expect(text()).toContain('3,90 €');
    expect(text().match(/Livraison estimée/g)).toHaveLength(1);
    expect(text()).not.toContain('offer_');
    expect(page().querySelector('legend')?.textContent).toContain('Mode de livraison');
    expect(button('Continuer').disabled).toBe(true);
  });

  it('calcule les offres (POST) quand le serveur signale qu’elles sont absentes ou périmées', async () => {
    await open();
    http
      .expectOne({ method: 'GET', url: `${base()}/shipping-offers` })
      .flush({ ...state([]), status: 'REFRESH_REQUIRED' });
    await stable();
    http
      .expectOne({ method: 'POST', url: `${base()}/shipping-offers` })
      .flush(state([COLISSIMO, RELAIS]));
    await stable();
    expect(radios()).toHaveLength(2);
    expect(text()).toContain('Colissimo · Domicile');
  });

  it('affiche une offre unique sans la sélectionner automatiquement', async () => {
    await open([RELAIS]);
    expect(radios()).toHaveLength(1);
    expect(radios()[0]!.checked).toBe(false);
    expect(store.method()?.offer).toBeNull();
  });

  it('confirme une offre auprès du serveur avec son seul identifiant', async () => {
    await open([COLISSIMO, RELAIS]);
    const continued = vi.fn();
    fixture.componentInstance.continued.subscribe(continued);
    await choose(1);
    expect(text()).toContain('Confirmation…');
    expect(button('Continuer').disabled).toBe(true);
    const put = http.expectOne({ method: 'PUT', url: `${base()}/shipping-method` });
    expect(put.request.body).toEqual({ offerId: 'offer_relais' });
    expect(store.method()?.offer).toBeNull();
    put.flush(state([COLISSIMO, RELAIS], RELAIS));
    await stable();
    expect(store.method()).toMatchObject({ shippingCents: 390, totalCents: 5190 });
    expect(radios()[1]!.checked).toBe(true);
    expect(text()).toContain('Sélectionnée');
    button('Continuer').click();
    expect(continued).toHaveBeenCalledOnce();
  });

  it('garde le focus clavier pendant la confirmation et n’envoie qu’une requête à la fois', async () => {
    await open([COLISSIMO, RELAIS]);
    radios()[1]!.focus();
    await choose(1);
    // Une radio désactivée perdrait le focus : le clavier serait renvoyé en haut de page.
    expect(radios().some((r) => r.disabled)).toBe(false);
    expect(document.activeElement).toBe(radios()[1]);
    await choose(0);
    const first = http.expectOne({ method: 'PUT', url: `${base()}/shipping-method` });
    expect(first.request.body).toEqual({ offerId: 'offer_relais' });
    first.flush(state([COLISSIMO, RELAIS], RELAIS));
    await stable();
    // Le dernier choix part une fois la première réponse reçue.
    const second = http.expectOne({ method: 'PUT', url: `${base()}/shipping-method` });
    expect(second.request.body).toEqual({ offerId: 'offer_colissimo' });
    second.flush(state([COLISSIMO, RELAIS], COLISSIMO));
    await stable();
    expect(store.method()?.offer?.id).toBe('offer_colissimo');
    expect(radios()[0]!.checked).toBe(true);
  });

  it('change d’offre, et ne renvoie rien quand on recoche l’offre confirmée', async () => {
    await open([COLISSIMO, RELAIS], RELAIS);
    radios()[1]!.dispatchEvent(new Event('change'));
    http.expectNone(`${base()}/shipping-method`);
    await choose(0);
    http
      .expectOne({ method: 'PUT', url: `${base()}/shipping-method` })
      .flush(state([COLISSIMO, RELAIS], COLISSIMO));
    await stable();
    expect(store.method()?.totalCents).toBe(5390);
    expect(radios()[0]!.checked).toBe(true);
  });

  it('garde l’offre précédente si la confirmation échoue, et permet de réessayer', async () => {
    await open([COLISSIMO, RELAIS], RELAIS);
    await choose(0);
    http
      .expectOne(`${base()}/shipping-method`)
      .flush(...error(503, 'SHIPPING_PROVIDER_UNAVAILABLE'));
    await stable();
    expect(text()).toContain('momentanément indisponible');
    expect(store.method()?.offer?.id).toBe('offer_relais');
    expect(radios()[1]!.checked).toBe(true);
    expect(radios()[0]!.checked).toBe(false);
    expect(radios()[0]!.disabled).toBe(false);
  });

  it('restitue l’offre confirmée par le serveur au retour sur l’étape', async () => {
    await open([COLISSIMO, RELAIS], COLISSIMO);
    expect(radios()[0]!.checked).toBe(true);
    expect(store.method()?.totalCents).toBe(5390);
    expect(button('Continuer').disabled).toBe(false);
    expect(store.notice()).toBeNull();
  });

  it('signale le prix modifié à la confirmation', async () => {
    await open([COLISSIMO]);
    await choose(0);
    const repriced = { ...COLISSIMO, amountCents: 690 };
    // Le serveur renvoie la liste courante entière : elle remplace celle affichée.
    http.expectOne(`${base()}/shipping-method`).flush(state([repriced, RELAIS], repriced));
    await stable();
    expect(text()).toContain('Le prix de cette offre a changé');
    expect(text()).toContain('6,90 €');
    expect(radios()).toHaveLength(2);
    expect(text()).toContain('Mondial Relay');
  });

  it.each([
    ['une liste vide', () => http.expectOne(`${base()}/shipping-offers`).flush(state([]))],
    [
      'une destination non desservie',
      () =>
        http
          .expectOne(`${base()}/shipping-offers`)
          .flush(...error(422, 'SHIPPING_ZONE_NOT_SERVED')),
    ],
  ])('affiche un état vide explicite pour %s', async (_, respond) => {
    await open();
    respond();
    await stable();
    expect(text()).toContain('Aucun mode de livraison n’est disponible pour cette adresse');
    expect(text()).not.toContain('Recherche des modes');
    expect(radios()).toHaveLength(0);
    expect(button('Continuer').disabled).toBe(true);
  });

  it.each([
    ['fournisseur indisponible', error(503, 'SHIPPING_PROVIDER_UNAVAILABLE'), 'indisponible'],
    [
      'backend injoignable',
      [null, { status: 0, statusText: 'Unknown Error' }] as const,
      'Veuillez réessayer',
    ],
    ['session expirée', error(401, 'UNAUTHENTICATED'), 'session a expiré'],
    ['panier vide', error(409, 'CART_EMPTY'), 'panier est vide'],
    ['colis non calculable', error(422, 'SHIPPING_PARCEL_UNAVAILABLE'), 'ne peut pas encore'],
    ['contexte introuvable', error(404, 'NOT_FOUND'), 'n’est pas accessible'],
  ])('distingue une erreur (%s) de l’absence d’offre', async (_, response, message) => {
    await open();
    http.expectOne(`${base()}/shipping-offers`).flush(response[0], response[1]);
    await stable();
    expect(text()).toContain(message);
    expect(text()).not.toContain('Aucun mode de livraison');
    expect(text()).not.toContain('interne');
    expect(button('Continuer').disabled).toBe(true);
    button('Actualiser').click();
    await flushLoadRefresh();
    expect(radios()).toHaveLength(2);
  });
  const flushLoadRefresh = async () => {
    http
      .expectOne({ method: 'POST', url: `${base()}/shipping-offers` })
      .flush(state([COLISSIMO, RELAIS]));
    await stable();
  };

  // Parcours réel observé : GET 200 REFRESH_REQUIRED puis POST 503 (configuration d'expédition absente).
  it('affiche l’indisponibilité du calcul, puis l’efface quand l’actualisation réussit', async () => {
    await open();
    http.expectOne(`${base()}/shipping-offers`).flush({ ...state([]), status: 'REFRESH_REQUIRED' });
    await stable();
    http
      .expectOne({ method: 'POST', url: `${base()}/shipping-offers` })
      .flush(...error(503, 'SHIPPING_CONFIGURATION_INVALID'));
    await stable();
    expect(text()).toContain('La livraison est momentanément indisponible.');
    expect(text()).not.toContain('Aucun mode de livraison');
    expect(text()).not.toContain('interne');
    expect(button('Continuer').disabled).toBe(true);
    button('Actualiser').click();
    fixture.detectChanges();
    expect(button('Actualisation…').disabled).toBe(true);
    await flushLoadRefresh();
    expect(text()).not.toContain('momentanément indisponible');
    expect(radios()).toHaveLength(2);
  });

  it('rejette une réponse hors contrat sans rester en chargement', async () => {
    await open();
    http
      .expectOne(`${base()}/shipping-offers`)
      .flush(state([{ ...COLISSIMO, currency: 'USD' } as unknown as ShippingOffer]));
    await stable();
    expect(text()).not.toContain('Recherche des modes');
    expect(text()).toContain('Veuillez réessayer');
    expect(radios()).toHaveLength(0);
  });

  describe('expiration (horloge contrôlée)', () => {
    it('désactive une offre expirée avant sélection, sans appel réseau', async () => {
      await open([COLISSIMO, RELAIS]);
      expect(radios()[0]!.disabled).toBe(false);
      vi.setSystemTime(new Date('2026-12-10T12:00:01Z'));
      // L'expiration est revue au moment d'agir (pas de minuterie) : ici, la sélection.
      radios()[0]!.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(radios()[0]!.disabled).toBe(true);
      expect(text()).toContain('Offre expirée');
      radios()[0]!.dispatchEvent(new Event('change'));
      http.expectNone(`${base()}/shipping-method`);
    });

    it('ne bloque pas les offres quand l’horloge locale est en avance sur le serveur', async () => {
      vi.setSystemTime(new Date('2026-12-10T13:00:00Z'));
      await open([COLISSIMO, RELAIS]);
      expect(radios().some((r) => r.disabled)).toBe(false);
      expect(text()).not.toContain('Offre expirée');
      await choose(0);
      http.expectOne(`${base()}/shipping-method`).flush(state([COLISSIMO, RELAIS], COLISSIMO));
      await stable();
      expect(store.method()?.offer?.id).toBe('offer_colissimo');
      expect(button('Continuer').disabled).toBe(false);
    });

    it('retire une offre confirmée puis expirée et bloque la progression', async () => {
      await open([COLISSIMO, RELAIS], COLISSIMO);
      const continued = vi.fn();
      fixture.componentInstance.continued.subscribe(continued);
      vi.setSystemTime(new Date('2026-12-10T12:00:01Z'));
      button('Continuer').click();
      fixture.detectChanges();
      expect(continued).not.toHaveBeenCalled();
      expect(store.method()).toMatchObject({ offer: null, shippingCents: null, totalCents: 4800 });
      expect(text()).toContain('Cette offre de livraison a expiré');
      expect(button('Continuer').disabled).toBe(true);
      // Actualisation : nouvelle liste, aucune offre choisie à la place du client.
      button('Actualiser').click();
      http
        .expectOne({ method: 'POST', url: `${base()}/shipping-offers` })
        .flush(state([{ ...COLISSIMO, amountCents: 990, expiresAt: '2026-12-10T14:00:00Z' }]));
      await stable();
      expect(store.method()?.offer).toBeNull();
      expect(radios()[0]!.checked).toBe(false);
      expect(button('Continuer').disabled).toBe(true);
    });

    it('retire la sélection quand le serveur refuse une offre expirée', async () => {
      await open([COLISSIMO, RELAIS], RELAIS);
      await choose(0);
      http.expectOne(`${base()}/shipping-method`).flush(...error(410, 'SHIPPING_OFFER_EXPIRED'));
      await stable();
      expect(store.method()?.offer).toBeNull();
      expect(text()).toContain('Cette offre de livraison a expiré');
      expect(button('Continuer').disabled).toBe(true);
    });
  });

  describe('concurrence', () => {
    it('ignore les réponses d’un ancien contexte de commande', async () => {
      await open();
      const stale = http.expectOne(`${base()}/shipping-offers`);
      store.scope(mockUsers[0]!.id, OTHER);
      fixture.componentRef.setInput('checkout', OTHER);
      fixture.detectChanges();
      stale.flush(state([COLISSIMO], COLISSIMO));
      http.expectOne(`${base(OTHER)}/shipping-offers`).flush(state([RELAIS], null, OTHER));
      await stable();
      expect(text()).not.toContain('Colissimo');
      expect(store.method()?.offer).toBeNull();
    });

    it('n’applique pas une confirmation arrivée après un changement de compte', async () => {
      await open([COLISSIMO]);
      await choose(0);
      const put = http.expectOne(`${base()}/shipping-method`);
      TestBed.inject(AuthStore).setUser(mockUsers[1]!);
      TestBed.tick();
      put.flush(state([COLISSIMO], COLISSIMO));
      await stable();
      expect(store.method()).toBeNull();
      // Aucun appel vers le contexte de l'ancien compte.
      http.expectNone(() => true);
    });

    it('ignore une réponse arrivée après avoir quitté l’étape', async () => {
      await open();
      const pending = http.expectOne(`${base()}/shipping-offers`);
      fixture.destroy();
      pending.flush(state([COLISSIMO], COLISSIMO));
      await Promise.resolve();
      expect(store.method()).toBeNull();
    });
  });

  it('affiche le message d’adresse modifiée transmis par le store', async () => {
    store.setMethod(method(COLISSIMO));
    store.invalidateMethod('address');
    await open([RELAIS]);
    expect(text()).toContain('Votre adresse de livraison a été modifiée');
  });
});
