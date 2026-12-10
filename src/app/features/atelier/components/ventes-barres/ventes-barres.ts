import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { PointVente } from '../../../../core/api/dashboard.service';
import { jourCourt } from '../../atelier-presentation';

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/** Hauteur minimale d'une barre, pour qu'un jour à zéro reste visible. */
const HAUTEUR_MINIMALE = 2;

/**
 * Histogramme des ventes par jour, dessiné en CSS.
 *
 * Pas de bibliothèque de graphiques : quatorze rectangles proportionnels se
 * font en flex, et le même balisage se lit à la voix. La dernière barre —
 * aujourd'hui — est en accent, comme dans la maquette.
 */
@Component({
  selector: 'app-ventes-barres',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ventes-barres.html',
  styleUrl: './ventes-barres.scss',
})
export class VentesBarres {
  readonly points = input.required<readonly PointVente[]>();

  protected readonly barres = computed(() => {
    const points = this.points();
    const maximum = Math.max(...points.map((point) => point.montantCents), 1);
    return points.map((point, index) => ({
      jour: point.jour,
      hauteur: Math.max(HAUTEUR_MINIMALE, Math.round((point.montantCents / maximum) * 100)),
      dernier: index === points.length - 1,
      libelle: `${jourCourt(point.jour)} : ${EUROS.format(point.montantCents / 100)}`,
    }));
  });
}
