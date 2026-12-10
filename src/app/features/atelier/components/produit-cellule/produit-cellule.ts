import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Cellule « produit » des tableaux du back-office : la photo, le nom, et la
 * ligne de détail dessous.
 *
 * Sans photo, le rectangle de la maquette reste en place : une ligne de
 * tableau garde la même hauteur, qu'il y ait une image ou non.
 */
@Component({
  selector: 'app-produit-cellule',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './produit-cellule.html',
  styleUrl: './produit-cellule.scss',
})
export class ProduitCellule {
  readonly nom = input.required<string>();
  readonly detail = input<string | null>(null);
  readonly image = input<string | null>(null);
}
