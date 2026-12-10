import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ShippingAddressInput, ShippingAddressResponse } from './api.types';
export type { ShippingAddressInput, ShippingAddressResponse } from './api.types';

export type CheckoutContextResult =
  { status: 'valid'; id: string } | { status: 'changed' | 'empty' | 'blocked' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isCheckoutId = (id: string): boolean => UUID.test(id);

function readResponse(value: unknown, id: string, saved: boolean): ShippingAddressResponse {
  if (!value || typeof value !== 'object') throw new Error('Invalid API response');
  const r = value as ShippingAddressResponse;
  const a = r.address;
  if (
    r.checkoutContextId !== id ||
    ![null, 'shippo_verified', 'local_only'].includes(r.validationStatus) ||
    !Array.isArray(r.warnings) ||
    r.warnings.some((w) => w !== 'ADDRESS_VALIDATION_UNAVAILABLE') ||
    !(
      r.updatedAt === null ||
      (typeof r.updatedAt === 'string' && Number.isFinite(Date.parse(r.updatedAt)))
    ) ||
    (saved && (!a || !r.validationStatus || !r.updatedAt)) ||
    (a !== null &&
      (!a ||
        typeof a !== 'object' ||
        ['firstName', 'lastName', 'line1', 'postalCode', 'city', 'country'].some(
          (key) =>
            typeof a[key as keyof ShippingAddressInput] !== 'string' ||
            !a[key as keyof ShippingAddressInput]?.trim(),
        ) ||
        ['line2', 'region'].some(
          (key) =>
            a[key as keyof ShippingAddressInput] !== undefined &&
            typeof a[key as keyof ShippingAddressInput] !== 'string',
        )))
  )
    throw new Error('Invalid API response');
  return r;
}

/** Toujours brume-api, même en mode catalogue simulé. Auth/CSRF : intercepteur existant. */
@Injectable({ providedIn: 'root' })
export class ShippingAddressService {
  private readonly http = inject(HttpClient);
  createContext(): Observable<CheckoutContextResult> {
    return this.http.post<unknown>(`${environment.apiBaseUrl}/cart/validate`, {}).pipe(
      map((value): CheckoutContextResult => {
        const r = value as { status?: string; valid?: boolean; checkoutContextId?: string } | null;
        if (r?.valid === false && ['changed', 'empty', 'blocked'].includes(r.status ?? '')) {
          return { status: r.status as 'changed' | 'empty' | 'blocked' };
        }
        if (
          r?.status !== 'valid' ||
          r.valid !== true ||
          !r.checkoutContextId ||
          !isCheckoutId(r.checkoutContextId)
        ) {
          throw new Error('Invalid cart validation response');
        }
        return { status: 'valid', id: r.checkoutContextId };
      }),
    );
  }
  get(id: string): Observable<ShippingAddressResponse> {
    return this.http.get<unknown>(this.url(id)).pipe(map((r) => readResponse(r, id, false)));
  }
  put(id: string, address: ShippingAddressInput): Observable<ShippingAddressResponse> {
    const { firstName, lastName, line1, line2, postalCode, city, country, region } = address;
    return this.http
      .put<unknown>(this.url(id), {
        firstName,
        lastName,
        line1,
        postalCode,
        city,
        country,
        ...(line2 ? { line2 } : {}),
        ...(region ? { region } : {}),
      })
      .pipe(map((r) => readResponse(r, id, true)));
  }
  private url(id: string): string {
    if (!isCheckoutId(id)) throw new Error('Invalid checkout context');
    return `${environment.apiBaseUrl}/checkout/${encodeURIComponent(id)}/shipping-address`;
  }
}
