import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';

import { AtelierNav } from '../../components/atelier-nav/atelier-nav';
import { AtelierNavStore } from '../../atelier-nav.store';

/**
 * Cadre commun des écrans du back-office : la barre latérale de la maquette,
 * et la place du contenu.
 *
 * Le menu et le pied de page de la boutique ne s'affichent pas ici
 * (`cadre: 'aucun'` sur la route) : l'Atelier est un autre outil, avec sa
 * propre navigation.
 */
@Component({
  selector: 'app-atelier-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AtelierNav, RouterOutlet],
  templateUrl: './atelier-shell.html',
  styleUrl: './atelier-shell.scss',
})
export class AtelierShell {
  protected readonly compteurs = inject(AtelierNavStore).compteurs;
}
