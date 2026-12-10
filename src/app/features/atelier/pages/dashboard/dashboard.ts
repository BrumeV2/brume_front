import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import type { Subscription } from 'rxjs';

import { toApiError, type ApiError } from '../../../../core/api/api-error';
import {
  DashboardService,
  PERIODES,
  PERIODE_PAR_DEFAUT,
  chiffresDe,
  indicateursDe,
  type JoursPeriode,
  type TableauDeBord,
} from '../../../../core/api/dashboard.service';
import { AuthStore } from '../../../../core/auth/auth.store';
import { AtelierNavStore } from '../../atelier-nav.store';
import { AtelierPastille } from '../../components/atelier-pastille/atelier-pastille';
import { DefinitionsIndicateurs } from '../../components/definitions-indicateurs/definitions-indicateurs';
import { IndicateurEtat } from '../../components/indicateur-etat/indicateur-etat';
import { IndicateurTuile } from '../../components/indicateur-tuile/indicateur-tuile';
import { ProduitCellule } from '../../components/produit-cellule/produit-cellule';
import { VentesBarres } from '../../components/ventes-barres/ventes-barres';
import {
  PASTILLE_STOCK,
  heure,
  jourEnToutesLettres,
  jourSansSemaine,
} from '../../atelier-presentation';

type Statut = 'chargement' | 'pret' | 'echec';

/**
 * Tableau de bord du back-office (US-079).
 *
 * Trois choses s'y jouent, dans cet ordre :
 *
 * 1. **L'accès.** `adminGuard` a déjà refusé la route à tout ce qui n'est pas
 *    un compte `ADMIN` ; aucun indicateur n'est demandé avant.
 * 2. **La période.** Elle vit dans l'URL (`?jours=`), comme les filtres du
 *    catalogue : un écran se partage par copier-coller et se retrouve au
 *    retour arrière. Elle est écrite en toutes lettres à côté du sélecteur.
 * 3. **Ce qu'on sait, et ce qu'on ne sait pas.** Chaque bloc affiche son
 *    indicateur, ou dit pourquoi il est vide ou indisponible. Rien n'est
 *    affiché à zéro faute de mesure.
 */
@Component({
  selector: 'app-atelier-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AtelierPastille,
    DefinitionsIndicateurs,
    IndicateurEtat,
    IndicateurTuile,
    ProduitCellule,
    VentesBarres,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
})
export class Dashboard {
  private readonly auth = inject(AuthStore);
  private readonly dashboard = inject(DashboardService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly navStore = inject(AtelierNavStore);
  private readonly router = inject(Router);
  private requete?: Subscription;

  /** Période portée par l'URL. Tout ce qui n'est pas proposé retombe au défaut. */
  readonly jours = input<string | undefined>();

  protected readonly periodes = PERIODES;
  protected readonly joursChoisis = computed<JoursPeriode>(() => {
    const demande = Number(this.jours());
    return (PERIODES as readonly number[]).includes(demande)
      ? (demande as JoursPeriode)
      : PERIODE_PAR_DEFAUT;
  });

  protected readonly tableau = signal<TableauDeBord | null>(null);
  protected readonly statut = signal<Statut>('chargement');
  protected readonly erreur = signal<ApiError | null>(null);

  protected readonly chiffres = computed(() => {
    const tableau = this.tableau();
    return tableau === null ? [] : chiffresDe(tableau);
  });

  /** Tous les indicateurs, pour le panneau « Définitions et actualisation ». */
  protected readonly definitions = computed(() => {
    const tableau = this.tableau();
    return tableau === null ? [] : indicateursDe(tableau);
  });

  protected readonly salutation = computed(() => {
    const prenom = this.auth.user()?.firstName?.trim() ?? '';
    return prenom === '' ? 'Bonjour.' : `Bonjour ${prenom}.`;
  });

  protected readonly aujourdhui = jourEnToutesLettres(new Date().toISOString());

  /** « Du 27 novembre au 10 décembre », la période affichée en clair. */
  protected readonly resumePeriode = computed(() => {
    const tableau = this.tableau();
    if (tableau === null) return '';
    const { debut, fin } = tableau.periode;
    return `Du ${jourSansSemaine(debut)} au ${jourSansSemaine(fin)}`;
  });

  protected readonly actualiseA = computed(() => {
    const tableau = this.tableau();
    return tableau === null ? null : heure(tableau.actualiseA);
  });

  protected readonly pastilleStock = PASTILLE_STOCK;

  /**
   * Vrai quand la source donne l'état du stock mais pas sa valeur : la colonne
   * « Stock » reste vide, et l'écran dit pourquoi plutôt que d'afficher 0.
   */
  protected readonly stockExactInconnu = computed(() => {
    const lignes = this.tableau()?.stockBas.valeur ?? [];
    return lignes.length > 0 && lignes.every((ligne) => ligne.stock === null);
  });

  constructor() {
    effect(() => this.charger(this.joursChoisis()));
    this.destroyRef.onDestroy(() => {
      this.requete?.unsubscribe();
      this.navStore.definir('produits-et-stock', null);
    });
  }

  /** Change la période en passant par l'URL : l'écran se recharge depuis elle. */
  protected choisirPeriode(jours: JoursPeriode): void {
    void this.router.navigate([], { queryParams: { jours }, queryParamsHandling: 'merge' });
  }

  protected relancer(): void {
    this.charger(this.joursChoisis());
  }

  private charger(jours: JoursPeriode): void {
    this.requete?.unsubscribe();
    this.statut.set('chargement');
    this.erreur.set(null);
    this.requete = this.dashboard
      .getDashboard(jours)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (tableau) => {
          this.tableau.set(tableau);
          this.statut.set('pret');
          const stock = tableau.stockBas;
          this.navStore.definir(
            'produits-et-stock',
            stock.etat === 'disponible' ? (stock.valeur?.length ?? null) : null,
          );
        },
        error: (erreur: unknown) => {
          this.tableau.set(null);
          this.erreur.set(toApiError(erreur));
          this.statut.set('echec');
        },
      });
  }
}
