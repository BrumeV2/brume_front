import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { map, of, switchMap, timeout, type Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { isCheckoutId } from './shipping-address.service';

export interface ShippingOffer {
  readonly id: string;
  readonly carrier: string;
  readonly service: string;
  readonly amountCents: number;
  readonly currency: 'EUR';
  /** Délai annoncé par le transporteur, en jours ouvrés. `null` : non communiqué. */
  readonly estimatedDays: number | null;
  readonly expiresAt: string | null;
}
export interface ShippingMethodResponse {
  readonly checkoutContextId: string;
  readonly offer: ShippingOffer | null;
  /** Montants confirmés par le serveur : le front ne recalcule jamais le total. */
  readonly itemsTotalCents: number;
  readonly shippingCents: number | null;
  readonly totalCents: number;
}

const TIMEOUT_MS = 20_000;
const cents = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const text = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';

/** Offre telle que brume-api la renvoie (`ShippingOffer` du contrat OpenAPI). */
function readOffer(value: unknown): ShippingOffer {
  const o = value as Record<string, unknown> | null;
  if (
    !o ||
    !text(o['id']) ||
    !text(o['carrier']) ||
    !text(o['serviceName']) ||
    !cents(o['amountCents']) ||
    o['currency'] !== 'EUR' ||
    !(o['estimatedDays'] === null || cents(o['estimatedDays'])) ||
    !(text(o['expiresAt']) && Number.isFinite(Date.parse(o['expiresAt'])))
  )
    throw new Error('Invalid API response');
  // Champs recopiés un à un : aucune donnée brute du transporteur ne reste en mémoire.
  return {
    id: o['id'],
    carrier: o['carrier'],
    service: o['serviceName'],
    amountCents: o['amountCents'],
    currency: 'EUR',
    // 0 jour n'a pas de sens pour le client : traité comme « non communiqué ».
    estimatedDays: o['estimatedDays'] || null,
    expiresAt: o['expiresAt'],
  };
}

export interface ShippingState {
  readonly offers: ShippingOffer[];
  readonly method: ShippingMethodResponse;
}

/** Une réponse brume-api porte à la fois les offres valides et la sélection confirmée. */
function readState(value: unknown, id: string): ShippingState {
  const r = value as Record<string, unknown> | null;
  if (
    !r ||
    r['checkoutContextId'] !== id ||
    !Array.isArray(r['offers']) ||
    !(r['selectedOfferId'] === null || text(r['selectedOfferId'])) ||
    !cents(r['itemsTotalCents']) ||
    !cents(r['totalCents']) ||
    !(r['shippingCents'] === null || cents(r['shippingCents'])) ||
    (r['selectedOfferId'] === null) !== (r['shippingCents'] === null)
  )
    throw new Error('Invalid API response');
  const offers = r['offers'].map(readOffer);
  const offer =
    r['selectedOfferId'] === null ? null : offers.find((o) => o.id === r['selectedOfferId']);
  if (offer === undefined) throw new Error('Invalid API response');
  return {
    offers,
    method: {
      checkoutContextId: id,
      offer,
      itemsTotalCents: r['itemsTotalCents'],
      shippingCents: r['shippingCents'] as number | null,
      totalCents: r['totalCents'],
    },
  };
}

/** Offres de livraison US-027 : toujours brume-api, jamais Shippo depuis le navigateur. */
@Injectable({ providedIn: 'root' })
export class ShippingMethodService {
  private readonly http = inject(HttpClient);
  /**
   * Offres et sélection courantes. Le GET n'appelle jamais le transporteur ; s'il signale
   * des offres absentes ou périmées, le POST (idempotent côté serveur) les recalcule.
   */
  load(id: string, refresh = false): Observable<ShippingState> {
    const url = `${this.url(id)}/shipping-offers`;
    const compute = () => this.http.post<unknown>(url, {});
    return (
      refresh
        ? compute()
        : this.http
            .get<unknown>(url)
            .pipe(
              switchMap((r) =>
                (r as { status?: unknown } | null)?.status === 'REFRESH_REQUIRED'
                  ? compute()
                  : of(r),
              ),
            )
    ).pipe(
      timeout(TIMEOUT_MS),
      map((r) => readState(r, id)),
    );
  }
  /** Seul l'identifiant de l'offre part : le prix est relu par le serveur. */
  select(id: string, offerId: string): Observable<ShippingState> {
    return this.http.put<unknown>(`${this.url(id)}/shipping-method`, { offerId }).pipe(
      timeout(TIMEOUT_MS),
      map((r) => readState(r, id)),
    );
  }
  private url(id: string): string {
    if (!isCheckoutId(id)) throw new Error('Invalid checkout context');
    return `${environment.apiBaseUrl}/checkout/${encodeURIComponent(id)}`;
  }
}
