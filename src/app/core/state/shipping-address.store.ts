import { Injectable, effect, inject, signal } from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import type {
  ShippingAddressInput,
  ShippingAddressResponse,
} from '../api/shipping-address.service';
import type { ShippingMethodResponse } from '../api/shipping-method.service';

/** Pourquoi le mode de livraison confirmé a été retiré : le client doit en choisir un nouveau. */
export type ShippingNotice = 'address' | 'cart' | 'expired' | 'invalid';

const ADDRESS_KEYS = [
  'firstName',
  'lastName',
  'line1',
  'line2',
  'postalCode',
  'city',
  'country',
  'region',
] as const;

/**
 * Contexte de commande en mémoire uniquement (jamais de stockage navigateur) : brouillon et adresse
 * confirmée (US-026), mode de livraison confirmé par le serveur (US-027).
 */
@Injectable({ providedIn: 'root' })
export class ShippingAddressStore {
  private readonly auth = inject(AuthStore);
  private owner: string | null = null;
  private context: string | null = null;
  private readonly draftSignal = signal<ShippingAddressInput | null>(null);
  private readonly savedSignal = signal<ShippingAddressResponse | null>(null);
  private readonly methodSignal = signal<ShippingMethodResponse | null>(null);
  private readonly noticeSignal = signal<ShippingNotice | null>(null);
  readonly draft = this.draftSignal.asReadonly();
  readonly saved = this.savedSignal.asReadonly();
  readonly method = this.methodSignal.asReadonly();
  readonly notice = this.noticeSignal.asReadonly();
  setDraft(address: ShippingAddressInput | null): void {
    this.draftSignal.set(address);
  }
  setSaved(response: ShippingAddressResponse): void {
    const before = this.savedSignal()?.address;
    const after = response.address;
    if (before && ADDRESS_KEYS.some((k) => (before[k] ?? '') !== (after?.[k] ?? '')))
      this.invalidateMethod('address');
    this.savedSignal.set(response);
  }
  /** Ignore une réponse d'un autre contexte : elle ne peut pas modifier le total affiché. */
  setMethod(response: ShippingMethodResponse): void {
    if (response.checkoutContextId !== this.context) return;
    this.methodSignal.set(response);
    if (response.offer) this.noticeSignal.set(null);
  }
  invalidateMethod(reason: ShippingNotice): void {
    // Adresse ou panier modifiés : rien à signaler si aucune offre n'était confirmée.
    if (!this.methodSignal()?.offer && reason !== 'expired' && reason !== 'invalid') return;
    this.methodSignal.update(
      (m) => m && { ...m, offer: null, shippingCents: null, totalCents: m.itemsTotalCents },
    );
    this.noticeSignal.set(reason);
  }
  constructor() {
    effect(() => this.scope(this.auth.user()?.id ?? null, this.context));
  }
  scope(owner: string | null, context: string | null): void {
    if (owner !== this.owner || context !== this.context) {
      this.owner = owner;
      this.context = context;
      this.draftSignal.set(null);
      this.savedSignal.set(null);
      this.methodSignal.set(null);
      this.noticeSignal.set(null);
    }
  }
}
