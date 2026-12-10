import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { TonPastille } from '../../../../core/api/dashboard.service';

/**
 * Pastille d'état du back-office (« Pastille — À préparer » dans la maquette).
 *
 * Plus petite que `app-ui-chip`, qui sert aux filtres de la boutique : ici
 * c'est une étiquette qui se lit, pas un bouton qui se clique.
 */
@Component({
  selector: 'app-atelier-pastille',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './atelier-pastille.html',
  styleUrl: './atelier-pastille.scss',
})
export class AtelierPastille {
  readonly libelle = input.required<string>();
  readonly ton = input<TonPastille>('neutre');
}
