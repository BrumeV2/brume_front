import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { Chiffre, Indicateur, Periode } from '../../../../core/api/dashboard.service';
import { ecrireChiffre } from '../../atelier-presentation';
import { IndicateurEtat } from '../indicateur-etat/indicateur-etat';

/**
 * Une des quatre tuiles chiffrées du haut de l'écran.
 *
 * Le surtitre porte la période quand l'indicateur en dépend — « VENTES · 14
 * JOURS » — et ne la porte pas quand c'est un état à une date, comme les
 * abonnés TEA-BOX : afficher une période là où elle ne joue pas ferait croire
 * à un cumul (US-079, critère 1).
 */
@Component({
  selector: 'app-indicateur-tuile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IndicateurEtat],
  templateUrl: './indicateur-tuile.html',
  styleUrl: './indicateur-tuile.scss',
})
export class IndicateurTuile {
  readonly indicateur = input.required<Indicateur<Chiffre>>();
  readonly periode = input.required<Periode>();

  protected readonly surtitre = computed(() => {
    const indicateur = this.indicateur();
    return indicateur.surPeriode
      ? `${indicateur.libelle} · ${this.periode().jours} jours`
      : indicateur.libelle;
  });

  protected readonly valeur = computed(() => {
    const chiffre = this.indicateur().valeur;
    return chiffre === null ? null : ecrireChiffre(chiffre);
  });

  /** Une hausse se lit en vert, une baisse en rouge, le reste en gris. */
  protected readonly tonPrecision = computed(() => {
    const precision = this.indicateur().precision ?? '';
    if (precision.startsWith('+')) return 'hausse';
    if (precision.startsWith('−') || precision.startsWith('-')) return 'baisse';
    return 'neutre';
  });
}
