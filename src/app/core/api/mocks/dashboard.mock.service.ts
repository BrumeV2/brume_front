import { Injectable } from '@angular/core';
import type { Observable } from 'rxjs';

import {
  DashboardService,
  definitions,
  jourIso,
  mesure,
  periodeDe,
  type JoursPeriode,
  type PointVente,
  type TableauDeBord,
} from '../dashboard.service';

import {
  ABONNES_TEA_BOX,
  MEILLEURES_VENTES,
  MELANGES_TEAOMATIC,
  PANIER_MOYEN_CENTIMES,
  SERIE_VENTES,
  STOCK_BAS,
  TACHES,
} from './fixtures/dashboard.fixture';
import { mockOk } from './mock-delay';

const EUROS = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

/**
 * Tableau de bord simulé : l'écran complet de la maquette, tant que l'API n'a
 * pas de route d'agrégat.
 *
 * Tous les indicateurs y sont `disponible`, ce qui en fait la référence
 * visuelle. Les états `vide` et `indisponible` se voient avec la vraie API
 * (`useMocks: false`), qui ne sert aujourd'hui que le stock.
 */
@Injectable()
export class DashboardMockService extends DashboardService {
  override getDashboard(jours: JoursPeriode): Observable<TableauDeBord> {
    const periode = periodeDe(jours);
    const defs = definitions(jours);
    const actualiseA = new Date().toISOString();
    const points = this.points(jours);
    const ventes = points.reduce((total, point) => total + point.montantCents, 0);
    const precedent = this.totalPrecedent(jours);
    const commandes = Math.max(1, Math.round(ventes / PANIER_MOYEN_CENTIMES));
    const panierMoyen = Math.round(ventes / commandes);

    return mockOk({
      periode,
      actualiseA,
      ventes: mesure(
        defs.ventes,
        { valeur: ventes, format: 'euros', suffixe: null },
        {
          vide: false,
          actualiseA,
          precision: `${evolution(ventes, precedent)} vs période précédente`,
        },
      ),
      commandes: mesure(
        defs.commandes,
        { valeur: commandes, format: 'entier', suffixe: null },
        { vide: false, actualiseA, precision: `Panier moyen ${EUROS.format(panierMoyen / 100)}` },
      ),
      abonnes: mesure(
        defs.abonnes,
        { valeur: ABONNES_TEA_BOX.total, format: 'entier', suffixe: null },
        { vide: false, actualiseA, precision: `+${ABONNES_TEA_BOX.nouveauxCeMois} ce mois-ci` },
      ),
      teaomatic: mesure(
        defs.teaomatic,
        { valeur: MELANGES_TEAOMATIC.aPreparer, format: 'entier', suffixe: 'à préparer' },
        {
          vide: false,
          actualiseA,
          precision: `Délai promis : ${MELANGES_TEAOMATIC.delaiPromisHeures} h`,
        },
      ),
      ventesParJour: mesure(defs.ventesParJour, points, { vide: false, actualiseA }),
      aFaire: mesure(defs.aFaire, TACHES, { vide: false, actualiseA }),
      stockBas: mesure(defs.stockBas, STOCK_BAS, { vide: false, actualiseA }),
      meilleuresVentes: mesure(defs.meilleuresVentes, MEILLEURES_VENTES, {
        vide: false,
        actualiseA,
      }),
    } satisfies TableauDeBord);
  }

  /** Les `jours` derniers jours de la série, datés jusqu'à aujourd'hui. */
  private points(jours: JoursPeriode): readonly PointVente[] {
    const aujourdhui = new Date();
    return SERIE_VENTES.slice(SERIE_VENTES.length - jours).map((montantCents, index) => {
      const jour = new Date(aujourdhui);
      jour.setDate(jour.getDate() - (jours - 1 - index));
      return { jour: jourIso(jour), montantCents };
    });
  }

  /** Total de la fenêtre qui précède immédiatement, pour la comparaison affichée. */
  private totalPrecedent(jours: JoursPeriode): number {
    const fin = SERIE_VENTES.length - jours;
    return SERIE_VENTES.slice(Math.max(0, fin - jours), fin).reduce(
      (total, montant) => total + montant,
      0,
    );
  }
}

function evolution(courant: number, precedent: number): string {
  if (precedent === 0) return 'période précédente vide';
  const pourcentage = Math.round(((courant - precedent) / precedent) * 100);
  return `${pourcentage >= 0 ? '+' : '−'}${Math.abs(pourcentage)} %`;
}
