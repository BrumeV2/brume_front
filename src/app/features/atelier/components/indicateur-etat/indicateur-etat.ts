import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { Indicateur } from '../../../../core/api/dashboard.service';

/**
 * Ce qui s'affiche à la place d'une valeur quand il n'y en a pas (US-079,
 * critère 3).
 *
 * Les deux cas sont écrits différemment, parce qu'ils ne disent pas la même
 * chose : « rien ne s'est passé » se constate, « on ne sait pas » s'explique.
 * Aucun des deux n'affiche de chiffre.
 */
@Component({
  selector: 'app-indicateur-etat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './indicateur-etat.html',
  styleUrl: './indicateur-etat.scss',
})
export class IndicateurEtat {
  readonly indicateur = input.required<Indicateur<unknown>>();
  /** Message du cas « vide », qui dépend de ce que l'indicateur compte. */
  readonly messageVide = input('Aucune activité sur cette période.');
}
