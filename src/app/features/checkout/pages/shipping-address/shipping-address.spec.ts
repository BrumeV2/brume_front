import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ShippingAddress } from './shipping-address';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { CartStore } from '../../../../core/state/cart.store';
import { AuthStore } from '../../../../core/auth/auth.store';
import { UsersService } from '../../../../core/api/users.service';
import { mockUsers } from '../../../../core/api/mocks/fixtures/users.fixture';
import { credentialsInterceptor } from '../../../../core/interceptors/credentials-interceptor';
import type { ShippingAddressInput } from '../../../../core/api/shipping-address.service';

const ID = 'a0000000-0000-4000-8000-000000000001';
const OTHER = 'a0000000-0000-4000-8000-000000000002';
const URL = `/api/checkout/${ID}/shipping-address`;
const ADDRESS: ShippingAddressInput = {
  firstName: 'Élodie',
  lastName: 'D’Angelo-Martin',
  line1: '10 rue de la Paix',
  postalCode: '75002',
  city: 'Paris',
  country: 'FR',
};
const response = (address: ShippingAddressInput | null = ADDRESS, id = ID) => ({
  checkoutContextId: id,
  address,
  validationStatus: address ? 'local_only' : null,
  warnings: address ? ['ADDRESS_VALIDATION_UNAVAILABLE'] : [],
  updatedAt: address ? '2026-12-10T10:00:00Z' : null,
});

describe('Adresse de livraison US-026 — composant et vraie couche HTTP', () => {
  let fixture: ComponentFixture<ShippingAddress>;
  let http: HttpTestingController;
  let query: string | null;
  const navigate = vi.fn().mockResolvedValue(true);
  const stable = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const page = (): HTMLElement => fixture.nativeElement;
  const inputs = () => [...page().querySelectorAll<HTMLInputElement>('input')];
  const fill = (address = ADDRESS) => {
    inputs().forEach((input, i) => {
      input.value = [
        address.firstName,
        address.lastName,
        address.line1,
        address.line2 ?? '',
        address.postalCode,
        address.city,
      ][i]!;
      input.dispatchEvent(new Event('input'));
    });
    fixture.detectChanges();
  };
  const submit = () => {
    page()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };
  const open = async (address: ShippingAddressInput | null = null) => {
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    if (query) await stable();
    if (!query) {
      const request = http.expectOne('/api/cart/validate');
      expect(request.request.method).toBe('POST');
      request.flush({ status: 'valid', valid: true, checkoutContextId: ID });
      await stable();
    }
    const url = query === OTHER ? `/api/checkout/${OTHER}/shipping-address` : URL;
    const requests = http.match(url);
    if (requests.length) {
      expect(requests).toHaveLength(1);
      requests[0]!.flush(response(address, query === OTHER ? OTHER : ID));
    } else {
      expect(TestBed.inject(ShippingAddressStore).draft()).not.toBeNull();
    }
    await stable();
  };
  beforeEach(() => {
    query = null;
    navigate.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([credentialsInterceptor])),
        provideHttpClientTesting(),
        { provide: UsersService, useValue: {} },
        { provide: CartStore, useValue: { openDrawer: vi.fn(), reload: vi.fn() } },
        { provide: Router, useValue: { navigate, url: '/commande' } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              get queryParamMap() {
                return convertToParamMap(query ? { checkout: query } : {});
              },
            },
          },
        },
      ],
    });
    TestBed.inject(AuthStore).setUser(mockUsers[0]!);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('affiche des champs accessibles, sans erreur prématurée et sans téléphone', async () => {
    await open();
    expect(inputs()).toHaveLength(6);
    expect(page().querySelector('[role="alert"]')).toBeNull();
    for (const input of inputs()) {
      expect(page().querySelector(`label[for="${input.id}"]`)).not.toBeNull();
      expect(input.autocomplete).toMatch(/^shipping /);
      expect(input.tabIndex).toBe(0);
    }
    expect(page().textContent).toContain('France');
  });
  it('enregistre les accents et apostrophes, ne continue qu’après confirmation, puis permet une modification', async () => {
    await open();
    fill();
    submit();
    submit();
    const request = http.expectOne(URL);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual(ADDRESS);
    expect(request.request.withCredentials).toBe(true);
    expect(request.request.headers.get('X-CSRF-Protection')).toBe('1');
    expect(page().textContent).not.toContain('Adresse enregistrée');
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    request.flush(response());
    await stable();
    expect(page().textContent).toContain('Adresse enregistrée');
    expect(page().textContent).toContain('L’existence postale n’a pas pu être vérifiée');
    expect(TestBed.inject(ShippingAddressStore).draft()).toBeNull();
    page().querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    expect(inputs()[0]!.value).toBe('Élodie');
    fill({ ...ADDRESS, city: 'Lyon', postalCode: '69002' });
    submit();
    const update = http.expectOne(URL);
    expect(update.request.body.city).toBe('Lyon');
    update.flush(response({ ...ADDRESS, city: 'Lyon', postalCode: '69002' }));
    await stable();
  });
  it.each([
    ['firstName', '   ', 'prénom'],
    ['lastName', '', 'nom'],
    ['line1', '', 'adresse'],
    ['postalCode', 'ABCDE', 'code postal'],
    ['postalCode', '00000', 'code postal'],
    ['city', '', 'ville'],
    ['firstName', 'x'.repeat(101), 'trop long'],
    ['line1', 'x'.repeat(201), 'trop long'],
  ])('refuse %s invalide et associe l’erreur au champ', async (field, value, message) => {
    await open();
    fill({ ...ADDRESS, [field]: value });
    submit();
    await stable();
    const invalid = page().querySelector<HTMLInputElement>('[aria-invalid="true"]')!;
    expect(invalid).not.toBeNull();
    expect(
      page()
        .querySelector(`#${invalid.getAttribute('aria-describedby')}`)
        ?.textContent?.toLowerCase(),
    ).toContain(message);
    expect(document.activeElement).toBe(invalid);
    http.expectNone((r) => r.method === 'PUT');
  });
  it('refuse un pays invalide provenant d’une réponse persistée', async () => {
    await open({ ...ADDRESS, country: 'XX' });
    submit();
    expect(page().textContent).toContain('Cette destination n’est actuellement pas proposée');
    http.expectNone((r) => r.method === 'PUT');
  });
  it.each([
    [422, 'INVALID_ADDRESS', 'vérifier les informations'],
    [422, 'SHIPPING_ZONE_NOT_SERVED', 'pas desservie'],
    [503, 'ADDRESS_VALIDATION_UNAVAILABLE', 'momentanément indisponible'],
    [503, 'SHIPPING_PROVIDER_UNAVAILABLE', 'momentanément indisponible'],
    [503, 'SERVICE_UNAVAILABLE', 'Veuillez réessayer'],
    [403, 'FORBIDDEN', 'pas accessible'],
    [404, 'NOT_FOUND', 'pas accessible'],
    [409, 'CHECKOUT_NOT_EDITABLE', 'ne peut plus être modifiée'],
  ])('conserve saisie et ancienne adresse pour %s %s', async (status, code, message) => {
    await open(ADDRESS);
    fill({ ...ADDRESS, city: 'Lyon' });
    submit();
    http
      .expectOne(URL)
      .flush(
        { code, message: 'STACK TRACE SECRÈTE', statusCode: status },
        { status, statusText: 'Error' },
      );
    await stable();
    expect(inputs()[5]!.value).toBe('Lyon');
    expect(page().textContent).toContain(message);
    expect(page().textContent).not.toContain('STACK TRACE');
    expect(page().querySelector('.adresse-confirmee')).toBeNull();
    expect(TestBed.inject(ShippingAddressStore).saved()?.address?.city).toBe('Paris');
  });
  it('traduit les erreurs de champs backend sans exposer de message technique', async () => {
    await open();
    fill();
    submit();
    http.expectOne(URL).flush(
      {
        code: 'VALIDATION_ERROR',
        message: 'private',
        details: [{ field: 'line1', constraints: ['private'] }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await stable();
    expect(page().querySelector('[aria-invalid="true"]')).not.toBeNull();
    expect(page().textContent).toContain('Veuillez vérifier ce champ');
    expect(page().textContent).not.toContain('private');
  });
  it('permet une nouvelle tentative après erreur réseau', async () => {
    await open();
    fill();
    submit();
    http.expectOne(URL).error(new ProgressEvent('error'));
    await stable();
    expect(inputs()[0]!.value).toBe('Élodie');
    submit();
    http.expectOne(URL).flush(response());
    await stable();
    expect(page().textContent).toContain('Adresse enregistrée');
  });
  it.each([null, {}, { ...response(), address: null }, response(ADDRESS, OTHER)])(
    'bloque une réponse PUT invalide : %j',
    async (body) => {
      await open();
      fill();
      submit();
      http.expectOne(URL).flush(body);
      await stable();
      expect(inputs()[0]!.value).toBe('Élodie');
      expect(page().querySelector('.adresse-confirmee')).toBeNull();
      expect(TestBed.inject(ShippingAddressStore).saved()?.address).toBeNull();
    },
  );
  it('restaure le brouillon en revenant sur la page, puis l’adresse backend après perte de la mémoire', async () => {
    await open(ADDRESS);
    fill({ ...ADDRESS, city: 'Lyon' });
    fixture.destroy();
    query = ID;
    await open(ADDRESS);
    expect(inputs()[5]!.value).toBe('Lyon');
    fixture.destroy();
    TestBed.inject(ShippingAddressStore).setDraft(null);
    await open(ADDRESS);
    expect(inputs()[5]!.value).toBe('Paris');
    expect(inputs()[0]!.value).toBe('Élodie');
  });
  it('ne réutilise pas un brouillon d’un autre contexte', async () => {
    await open();
    fill();
    fixture.destroy();
    query = OTHER;
    await open();
    expect(inputs()[0]!.value).toBe('');
  });
  it.each(['logout', 'switch'])(
    'efface les données et quitte le checkout pendant un enregistrement : %s',
    async (action) => {
      await open();
      fill();
      submit();
      const pending = http.expectOne(URL);
      if (action === 'logout') TestBed.inject(AuthStore).clear();
      else TestBed.inject(AuthStore).setUser(mockUsers[1]!);
      await stable();
      pending.flush(response());
      await stable();
      expect(TestBed.inject(ShippingAddressStore).draft()).toBeNull();
      expect(TestBed.inject(ShippingAddressStore).saved()).toBeNull();
      expect(page().textContent).not.toContain('Élodie');
      expect(page().textContent).not.toContain('Chargement de ton adresse');
      expect(navigate).toHaveBeenCalledWith([action === 'logout' ? '/connexion' : '/boutique'], {
        replaceUrl: true,
      });
      expect(TestBed.inject(CartStore).openDrawer).toHaveBeenCalledTimes(
        action === 'switch' ? 1 : 0,
      );
    },
  );
  it('applique l’expiration de session via l’intercepteur existant', async () => {
    await open();
    fill();
    submit();
    http
      .expectOne(URL)
      .flush(
        { code: 'UNAUTHENTICATED', message: 'expired' },
        { status: 401, statusText: 'Unauthorized' },
      );
    await stable();
    expect(navigate).toHaveBeenCalledWith(
      ['/connexion'],
      expect.objectContaining({ queryParams: { session: 'expired' } }),
    );
  });
  it('bloque l’enregistrement si le GET échoue et permet de recharger', async () => {
    query = ID;
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    await stable();
    http.expectOne(URL).flush({}, { status: 503, statusText: 'Unavailable' });
    await stable();
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    page().querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    http.expectOne(URL).flush(response());
    await stable();
    expect(inputs()[0]!.value).toBe('Élodie');
  });
  it('demande confirmation si le serveur renvoie une adresse différente', async () => {
    await open();
    fill();
    submit();
    http.expectOne(URL).flush(response({ ...ADDRESS, line1: '12 rue de la Paix' }));
    await stable();
    expect(page().textContent).toContain('adresse différente');
    expect(page().textContent).not.toContain('Tu peux passer à la suite');
    page().querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    expect(page().textContent).toContain('Tu peux passer à la suite');
  });

  it.each([null, {}, { valid: true, status: 'valid', checkoutContextId: 'invalid' }])(
    'bloque un contexte non confirmé : %j',
    async (body) => {
      fixture = TestBed.createComponent(ShippingAddress);
      fixture.detectChanges();
      http.expectOne('/api/cart/validate').flush(body);
      await stable();
      expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
      http.expectNone(URL);
    },
  );

  it.each([
    ['changed', 'Veuillez confirmer de nouveau votre panier.'],
    ['empty', 'Ton panier est vide'],
    ['blocked', 'Ton panier doit être corrigé'],
  ])('présente le refus du panier %s sans erreur d’adresse', async (status, message) => {
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    http.expectOne('/api/cart/validate').flush({ valid: false, status });
    await stable();
    expect(page().textContent).toContain(message);
    expect(TestBed.inject(CartStore).reload).toHaveBeenCalledOnce();
    expect(page().textContent).not.toContain('valider votre adresse');
    expect(page().querySelector('[aria-invalid="true"]')).toBeNull();
    expect(page().querySelector('form')).toBeNull();
    http.expectNone(URL);
    if (status === 'empty') {
      page().querySelector<HTMLButtonElement>('button')!.click();
      await stable();
      expect(navigate).toHaveBeenCalledWith(['/boutique']);
    } else {
      if (status === 'blocked') {
        page().querySelector<HTMLButtonElement>('button')!.click();
        await stable();
        expect(TestBed.inject(CartStore).openDrawer).toHaveBeenCalledOnce();
      }
      const buttons = page().querySelectorAll<HTMLButtonElement>('button');
      buttons[buttons.length - 1]!.click();
      await stable();
      http
        .expectOne('/api/cart/validate')
        .flush({ valid: true, status: 'valid', checkoutContextId: ID });
      await stable();
      http.expectOne(URL).flush(response(null));
      await stable();
      fill();
      submit();
      http.expectOne(URL).flush(response());
      await stable();
      expect(page().textContent).toContain('Adresse enregistrée');
    }
  });

  it('présente une erreur réseau de validation du panier et permet de réessayer', async () => {
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    http.expectOne('/api/cart/validate').error(new ProgressEvent('error'));
    await stable();
    expect(page().textContent).toContain('Nous n’avons pas pu vérifier votre panier');
    expect(page().textContent).not.toContain('valider votre adresse');
    page().querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    http
      .expectOne('/api/cart/validate')
      .flush({ valid: true, status: 'valid', checkoutContextId: ID });
    await stable();
    http.expectOne(URL).flush(response(null));
    await stable();
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('préserve le brouillon du même contexte pendant une reconfirmation du panier', async () => {
    await open(ADDRESS);
    fill({ ...ADDRESS, city: 'Lyon' });
    fixture.destroy();
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    http
      .expectOne('/api/cart/validate')
      .flush({ valid: false, status: 'changed', checkoutContextId: ID });
    await stable();
    page().querySelector<HTMLButtonElement>('button')!.click();
    await stable();
    http
      .expectOne('/api/cart/validate')
      .flush({ valid: true, status: 'valid', checkoutContextId: ID });
    await stable();
    http.expectNone(URL);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(page().querySelector('form'), page().textContent ?? '').not.toBeNull();
    });
    expect(inputs()[5]!.value).toBe('Lyon');
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });

  it('ne charge pas une réponse GET inexploitable', async () => {
    query = ID;
    fixture = TestBed.createComponent(ShippingAddress);
    fixture.detectChanges();
    await stable();
    http.expectOne(URL).flush({ checkoutContextId: ID, address: { firstName: 123 } });
    await stable();
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
    expect(TestBed.inject(ShippingAddressStore).saved()).toBeNull();
  });

  it('isole le nouveau contexte reçu pendant un PUT et ignore l’ancienne réponse', async () => {
    await open();
    fill();
    submit();
    const old = http.expectOne(URL);
    fixture.componentRef.setInput('checkout', OTHER);
    await stable();
    http.expectOne(`/api/checkout/${OTHER}/shipping-address`).flush(response(null, OTHER));
    await stable();
    old.flush(response());
    await stable();
    expect(inputs()[0]!.value).toBe('');
    expect(TestBed.inject(ShippingAddressStore).saved()?.checkoutContextId).toBe(OTHER);
    expect(TestBed.inject(ShippingAddressStore).draft()).toBeNull();
    expect(page().querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
  });
});
