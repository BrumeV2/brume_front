import { Injectable, effect, inject, signal } from '@angular/core';
import { AuthStore } from '../auth/auth.store';
import type {
  ShippingAddressInput,
  ShippingAddressResponse,
} from '../api/shipping-address.service';

/** Brouillon privé en mémoire uniquement, séparé de la réponse confirmée du serveur. */
@Injectable({ providedIn: 'root' })
export class ShippingAddressStore {
  private readonly auth = inject(AuthStore);
  private owner: string | null = null;
  private context: string | null = null;
  private readonly draftSignal = signal<ShippingAddressInput | null>(null);
  private readonly savedSignal = signal<ShippingAddressResponse | null>(null);
  readonly draft = this.draftSignal.asReadonly();
  readonly saved = this.savedSignal.asReadonly();
  setDraft(address: ShippingAddressInput | null): void {
    this.draftSignal.set(address);
  }
  setSaved(response: ShippingAddressResponse): void {
    this.savedSignal.set(response);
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
    }
  }
}
