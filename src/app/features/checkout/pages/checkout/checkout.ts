import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  input,
  untracked,
} from '@angular/core';

import { CartStore } from '../../../../core/state/cart.store';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { PricePipe } from '../../../../shared/pipes/price-pipe';
import { UiButton } from '../../../../shared/ui/ui-button/ui-button';
import { ShippingAddress } from '../shipping-address/shipping-address';
import { ShippingMethod } from '../shipping-method/shipping-method';

/** Les trois étapes de la maquette « Commande ». */
const ETAPES = [
  { numero: '01', titre: 'Tes coordonnées' },
  { numero: '02', titre: 'Livraison' },
  { numero: '03', titre: 'Paiement' },
] as const;

/**
 * Entrée dans la commande (US-025).
 *
 * À l'arrivée, le panier est relu sur l'API : on n'entre dans les étapes de
 * commande qu'avec un panier confirmé. Sinon, la page présente les écarts et
 * propose de corriger le panier puis de le confirmer de nouveau. Un panier
 * modifié pendant que la page est ouverte (depuis le tiroir) repasse aussi par
 * une confirmation.
 *
 * L'adresse de livraison (US-026) puis le mode de livraison (US-027) sont enregistrés dans le
 * contexte backend. Frais de port et total TTC viennent de la sélection confirmée par le serveur ;
 * le paiement reste annoncé.
 */
@Component({
  selector: 'app-checkout',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PricePipe, UiButton, ShippingAddress, ShippingMethod],
  templateUrl: './checkout.html',
  styleUrl: './checkout.scss',
})
export class Checkout {
  readonly checkout = input<string>();
  protected readonly panier = inject(CartStore);
  protected readonly etapes = ETAPES;
  protected readonly verification = signal(true);
  protected readonly etapeActive = signal('02');
  protected readonly livraison = inject(ShippingAddressStore);
  protected readonly adresseValidee = signal(false);

  protected readonly validation = this.panier.validation;

  /** Écarts à montrer : changements à reconfirmer, ou problèmes à corriger. */
  protected readonly ecarts = computed(() => {
    const validation = this.validation();
    return validation?.status === 'changed' || validation?.status === 'blocked' ? validation : null;
  });

  constructor() {
    // Panier modifié : l'ancien tarif sort du total et l'étape 02 est à refaire.
    effect(() => {
      if (this.validation()?.status === 'valid') return;
      untracked(() => {
        this.livraison.invalidateMethod('cart');
        this.adresseValidee.set(false);
        this.etapeActive.set('02');
      });
    });
    void this.confirmer();
  }

  protected async confirmer(): Promise<void> {
    this.verification.set(true);
    try {
      await this.panier.validate();
    } finally {
      this.verification.set(false);
    }
  }

  protected revoirPanier(): void {
    this.panier.openDrawer();
  }
}
