import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ShippingAddressService } from './shipping-address.service';
import { toApiError } from './api-error';

const ID = 'a0000000-0000-4000-8000-000000000001';

describe('ShippingAddressService — validation du contexte', () => {
  let api: ShippingAddressService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ShippingAddressService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('ne retourne un contexte valide qu’après confirmation du backend', async () => {
    const result = firstValueFrom(api.createContext());
    const request = http.expectOne('/api/cart/validate');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({});
    request.flush({ status: 'valid', valid: true, checkoutContextId: ID });
    expect(await result).toEqual({ status: 'valid', id: ID });
  });

  it.each(['changed', 'empty', 'blocked'])(
    'conserve le statut métier %s reçu en HTTP 200',
    async (status) => {
      const result = firstValueFrom(api.createContext());
      http.expectOne('/api/cart/validate').flush({ status, valid: false, checkoutContextId: ID });
      expect(await result).toEqual({ status });
    },
  );

  it.each([
    null,
    {},
    { status: 'changed', valid: true },
    { status: 'valid', valid: false },
    { status: 'valid', valid: true, checkoutContextId: 'invalid' },
  ])('rejette une réponse incohérente : %j', async (body) => {
    const result = expect(firstValueFrom(api.createContext())).rejects.toThrow(
      'Invalid cart validation response',
    );
    http.expectOne('/api/cart/validate').flush(body);
    await result;
  });

  it('conserve l’erreur réseau pour le mécanisme de diagnostic existant', async () => {
    const result = firstValueFrom(api.createContext()).catch(toApiError);
    http.expectOne('/api/cart/validate').error(new ProgressEvent('error'));
    expect(await result).toMatchObject({ statusCode: 0, code: 'UNKNOWN', fieldErrors: {} });
  });
});
