import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { AuthStore } from '../../../../core/auth/auth.store';

/** Une entrée de la barre latérale. `lien` à `null` : écran pas encore écrit. */
export interface LienAtelier {
  readonly id: string;
  readonly libelle: string;
  readonly lien: string | null;
}

export interface SectionAtelier {
  readonly titre: string;
  readonly liens: readonly LienAtelier[];
}

/**
 * Barre latérale du back-office, commune aux cinq écrans de la maquette.
 *
 * Seul « Tableau de bord » est écrit (US-079) : les autres entrées sont
 * affichées sans lien plutôt que retirées, parce que la barre dit aussi ce
 * que l'Atelier contiendra. Chaque écran qui arrive remplace son `lien: null`.
 */
export const SECTIONS_ATELIER: readonly SectionAtelier[] = [
  {
    titre: "Aujourd'hui",
    liens: [
      { id: 'tableau-de-bord', libelle: 'Tableau de bord', lien: '/atelier' },
      { id: 'commandes', libelle: 'Commandes', lien: null },
      { id: 'parcours', libelle: 'Parcours et abandons', lien: null },
    ],
  },
  {
    titre: 'Catalogue',
    liens: [{ id: 'produits-et-stock', libelle: 'Produits et stock', lien: null }],
  },
  {
    titre: 'Services',
    liens: [
      { id: 'tea-box', libelle: 'TEA-BOX', lien: null },
      { id: 'teaomatic', libelle: 'TeaOMatic', lien: null },
      { id: 'bataille', libelle: 'Bataille des Mélanges', lien: null },
    ],
  },
  {
    titre: 'Relation client',
    liens: [
      { id: 'clients', libelle: 'Clients', lien: null },
      { id: 'promos', libelle: 'Promos et cartes cadeaux', lien: null },
    ],
  },
];

@Component({
  selector: 'app-atelier-nav',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './atelier-nav.html',
  styleUrl: './atelier-nav.scss',
})
export class AtelierNav {
  private readonly auth = inject(AuthStore);

  /**
   * Compteurs à droite des entrées, par identifiant de lien.
   *
   * Une entrée absente n'affiche aucun compteur : un back-office ne montre un
   * « 0 » que s'il l'a vraiment compté.
   */
  readonly compteurs = input<Readonly<Partial<Record<string, number>>>>({});

  protected readonly sections = SECTIONS_ATELIER;

  protected readonly signature = computed(() => {
    const user = this.auth.user();
    if (user === null) return null;
    const nom = this.auth.fullName();
    return `${nom === '' ? user.email : nom} · ${user.role.toLowerCase()}`;
  });
}
