import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { Indicateur } from '../../../../core/api/dashboard.service';
import { heure } from '../../atelier-presentation';

/**
 * « Définitions et actualisation » : ce que chaque indicateur compte, dans
 * quelle unité, et quand il a été mesuré (US-079, critère 2).
 *
 * Replié par défaut : la maquette ne le montre pas, mais un chiffre dont on
 * ignore la définition ne se compare à rien.
 */
@Component({
  selector: 'app-definitions-indicateurs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './definitions-indicateurs.html',
  styleUrl: './definitions-indicateurs.scss',
})
export class DefinitionsIndicateurs {
  readonly indicateurs = input.required<readonly Indicateur<unknown>[]>();

  protected readonly lignes = computed(() =>
    this.indicateurs().map((indicateur) => ({
      ...indicateur,
      actualiseLe: indicateur.actualiseA === null ? null : heure(indicateur.actualiseA),
    })),
  );
}
