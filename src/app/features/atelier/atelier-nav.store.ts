import { Injectable, signal } from '@angular/core';

/**
 * Compteurs affichés dans la barre latérale du back-office.
 *
 * L'écran affiché est le seul à savoir ce qu'il a compté : il le dépose ici,
 * la barre le lit. Un compteur absent ne s'affiche pas — un back-office qui
 * montre « 0 » doit avoir vraiment compté zéro.
 *
 * Fourni par la route `/atelier` : il disparaît en quittant le back-office.
 */
@Injectable()
export class AtelierNavStore {
  private readonly etat = signal<Readonly<Partial<Record<string, number>>>>({});

  readonly compteurs = this.etat.asReadonly();

  /** `null` retire le compteur de l'entrée. */
  definir(id: string, valeur: number | null): void {
    this.etat.update((compteurs) => {
      const suite = { ...compteurs };
      if (valeur === null) delete suite[id];
      else suite[id] = valeur;
      return suite;
    });
  }
}
