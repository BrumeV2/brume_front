import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { toApiError, type ApiError } from '../../../../core/api/api-error';
import {
  ShippingMethodService,
  type ShippingMethodResponse,
  type ShippingOffer,
} from '../../../../core/api/shipping-method.service';
import { AuthStore } from '../../../../core/auth/auth.store';
import { CartStore } from '../../../../core/state/cart.store';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { PricePipe } from '../../../../shared/pipes/price-pipe';
import { UiButton } from '../../../../shared/ui/ui-button/ui-button';

/**
 * Expirée selon l'horloge locale, seulement si l'offre était encore valide pour elle à la réception :
 * le serveur ne renvoie que des offres valides, une horloge en avance ne doit donc pas tout bloquer.
 */
const expired = (offer: ShippingOffer, now: number, receivedAt: number): boolean => {
  const end = offer.expiresAt === null ? Infinity : Date.parse(offer.expiresAt);
  return end <= now && end > receivedAt;
};

const NOTICES = {
  address:
    'Votre adresse de livraison a été modifiée. Veuillez sélectionner un nouveau mode de livraison.',
  cart: 'Votre panier a été modifié. Les frais de livraison doivent être recalculés.',
  expired: 'Cette offre de livraison a expiré. Veuillez sélectionner une nouvelle offre.',
  invalid: 'Votre mode de livraison n’est plus disponible. Veuillez en sélectionner un nouveau.',
} as const;
const ERRORS: Record<string, string> = {
  SHIPPING_ADDRESS_REQUIRED: 'Veuillez d’abord enregistrer votre adresse de livraison.',
  SHIPPING_PROVIDER_UNAVAILABLE:
    'Le service de livraison est momentanément indisponible. Veuillez réessayer.',
  SHIPPING_CONFIGURATION_INVALID: 'La livraison est momentanément indisponible.',
  CART_CHANGED: NOTICES.cart,
  CART_EMPTY: 'Votre panier est vide : ajoutez un produit pour commander.',
  SHIPPING_PARCEL_UNAVAILABLE:
    'Un article de votre panier ne peut pas encore être expédié. Contactez-nous pour commander.',
  RATE_LIMITED: 'Veuillez patienter quelques secondes avant de réessayer.',
};
/** Destination non desservie : état vide, distinct d'une panne du transporteur. */
const NO_OFFER = ['SHIPPING_ZONE_NOT_SERVED'];
/** L'offre choisie n'est plus acceptée : la sélection confirmée tombe avec elle. */
const OFFER_GONE: Record<string, 'expired' | 'invalid'> = {
  SHIPPING_OFFER_EXPIRED: 'expired',
  SHIPPING_OFFER_INVALID: 'invalid',
  SHIPPING_CONTEXT_CHANGED: 'invalid',
};

/** Choix du mode de livraison (US-027) : le serveur fixe offres, prix, validité et total. */
@Component({
  selector: 'app-shipping-method',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PricePipe, UiButton],
  templateUrl: './shipping-method.html',
  styleUrl: './shipping-method.scss',
})
export class ShippingMethod {
  readonly checkout = input.required<string>();
  readonly continued = output<void>();
  private readonly api = inject(ShippingMethodService);
  private readonly auth = inject(AuthStore);
  protected readonly cart = inject(CartStore);
  protected readonly state = inject(ShippingAddressStore);
  protected readonly notices = NOTICES;
  protected readonly offers = signal<readonly ShippingOffer[] | null>(null);
  protected readonly phase = signal<'loading' | 'refreshing' | 'confirming' | 'ready'>('loading');
  /** Offre cochée en attente du serveur ; la sélection confirmée vit dans le store. */
  protected readonly pending = signal<string | null>(null);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly priceChanged = signal(false);
  protected readonly now = signal(Date.now());
  private receivedAt = 0;
  /** Dernier choix fait pendant une confirmation : envoyé ensuite, sans requêtes simultanées. */
  private queued: ShippingOffer | null = null;
  private generation = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.generation++);
    // Changement de compte : réponses en vol ignorées, sans recharger (la page d'adresse redirige).
    effect(() => {
      this.auth.user();
      untracked(() => this.generation++);
    });
    effect(() => {
      this.checkout();
      untracked(() => void this.load());
    });
  }

  protected async load(refresh = false): Promise<void> {
    const generation = ++this.generation;
    const id = this.checkout();
    this.phase.set(refresh ? 'refreshing' : 'loading');
    this.pending.set(null);
    this.queued = null;
    this.error.set(null);
    this.priceChanged.set(false);
    try {
      const { offers, method } = await firstValueFrom(this.api.load(id, refresh));
      if (generation !== this.generation) return;
      const had = this.state.method()?.offer;
      this.apply(offers, method);
      if (had && !method.offer && !this.state.notice()) this.state.invalidateMethod('invalid');
      this.tick();
    } catch (error) {
      if (generation === this.generation) this.fail(error, true);
    } finally {
      if (generation === this.generation) this.phase.set('ready');
    }
  }

  protected async select(offer: ShippingOffer): Promise<void> {
    if (this.phase() === 'confirming') {
      this.queued = offer;
      return;
    }
    if (this.phase() !== 'ready' || offer.id === this.state.method()?.offer?.id) return;
    this.tick();
    if (this.expired(offer)) return;
    const generation = this.generation;
    this.pending.set(offer.id);
    this.phase.set('confirming');
    this.error.set(null);
    this.priceChanged.set(false);
    try {
      const { offers, method } = await firstValueFrom(this.api.select(this.checkout(), offer.id));
      if (generation !== this.generation) return;
      if (method.offer?.id !== offer.id) throw new Error('Invalid API response');
      this.apply(offers, method);
      this.priceChanged.set(method.offer.amountCents !== offer.amountCents);
    } catch (error) {
      if (generation === this.generation) this.fail(error, false);
    } finally {
      if (generation === this.generation) {
        this.pending.set(null);
        this.phase.set('ready');
        const next = this.queued;
        this.queued = null;
        if (next) void this.select(next);
      }
    }
  }

  protected continue(): void {
    this.tick();
    if (this.phase() === 'ready' && this.state.method()?.offer) this.continued.emit();
  }

  protected expired(offer: ShippingOffer): boolean {
    return expired(offer, this.now(), this.receivedAt);
  }

  protected cartError(): boolean {
    return ['CART_CHANGED', 'CART_EMPTY'].includes(this.error()?.code ?? '');
  }

  protected message(): string {
    const error = this.error();
    if (!error) return '';
    if (error.statusCode === 401) return 'Votre session a expiré. Veuillez vous reconnecter.';
    if ([403, 404].includes(error.statusCode)) return 'Cette commande n’est pas accessible.';
    const known = ERRORS[error.code];
    if (known) return known;
    if (error.statusCode === 409)
      return 'Cette commande ne peut plus être modifiée. Veuillez confirmer de nouveau votre panier.';
    return 'Nous n’avons pas pu joindre le service de livraison. Veuillez réessayer.';
  }

  /** Vérifie l'expiration au moment d'agir, sans minuterie : le serveur tranche de toute façon. */
  private tick(): void {
    const now = Date.now();
    this.now.set(now);
    const offer = this.state.method()?.offer;
    if (offer && this.expired(offer)) this.state.invalidateMethod('expired');
  }

  private apply(offers: readonly ShippingOffer[], method: ShippingMethodResponse): void {
    this.receivedAt = Date.now();
    this.offers.set(offers);
    this.state.setMethod(method);
  }

  private fail(raw: unknown, loading: boolean): void {
    const error = toApiError(raw);
    if (loading && NO_OFFER.includes(error.code)) {
      this.offers.set([]);
      return;
    }
    const gone = OFFER_GONE[error.code];
    if (gone) return this.state.invalidateMethod(gone);
    if (loading) this.offers.set(null);
    this.error.set(error);
  }
}
