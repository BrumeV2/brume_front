import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  EMPTY,
  type Observable,
  Subject,
  catchError,
  combineLatest,
  defer,
  exhaustMap,
  finalize,
  startWith,
  switchMap,
  take,
  takeWhile,
  tap,
  timer,
} from 'rxjs';

import { type ApiError, toApiError } from '../../../../core/api/api-error';
import type {
  Mail,
  OrderConfirmation,
  OrderNotification,
  OrderStatus,
} from '../../../../core/api/api.types';
import { OrdersService } from '../../../../core/api/orders.service';
import { PricePipe } from '../../../../shared/pipes/price-pipe';
import { UiButton } from '../../../../shared/ui/ui-button/ui-button';

/** Rythme de relecture tant que le paiement ou l'email n'est pas confirmé. */
export interface SuiviConfirmation {
  readonly intervalleMs: number;
  /** Lectures au plus, première comprise : au-delà, le client actualise lui-même. */
  readonly lecturesMax: number;
}

/** Une trentaine de secondes : le webhook Stripe arrive d'ordinaire en quelques-unes. */
export const SUIVI_CONFIRMATION = new InjectionToken<SuiviConfirmation>('SUIVI_CONFIRMATION', {
  factory: () => ({ intervalleMs: 2000, lecturesMax: 15 }),
});

const STATUTS: Readonly<Record<OrderStatus, string>> = {
  PENDING_PAYMENT: 'Paiement en attente de confirmation',
  PAID: 'Payée',
  PREPARING: 'En préparation',
  SHIPPED: 'Expédiée',
  DELIVERED: 'Livrée',
  CANCELLED: 'Annulée',
};

const ANNULATIONS: Readonly<Record<string, string>> = {
  PAYMENT_EXPIRED: 'Le paiement n’a pas abouti avant la fin de la réservation de tes articles.',
  CUSTOMER: 'Tu as annulé cette commande.',
  ADMIN: 'Notre équipe a annulé cette commande.',
};

/** États d'envoi qui vont encore changer sans que le client fasse rien. */
const ENVOIS_EN_COURS: readonly Mail['status'][] = ['pending', 'sending', 'retry'];

/**
 * Ce que l'écran dit de l'email de confirmation.
 *
 * - `a-venir` : rien ne part avant le paiement confirmé ;
 * - `inconnu` : l'API ne dit pas où en est l'envoi (champ hors contrat) ;
 * - `echec` : seul cas où le client peut relancer.
 */
export type EtatEnvoi =
  'a-venir' | 'en-cours' | 'envoye' | 'echec' | 'incertain' | 'annule' | 'inconnu';

function etatEnvoi(commande: OrderConfirmation): EtatEnvoi | null {
  if (commande.status === 'PENDING_PAYMENT') return 'a-venir';
  const notification = commande.notification;
  if (commande.status === 'CANCELLED' && !notification) return null;
  if (notification === undefined) return 'inconnu';
  if (notification === null) return 'en-cours';
  switch (notification.status) {
    case 'sent':
      return 'envoye';
    case 'failed':
      return 'echec';
    case 'uncertain':
      return 'incertain';
    case 'cancelled':
      return 'annule';
    default:
      return 'en-cours';
  }
}

/** Faut-il relire la commande : paiement ou email pas encore tranché. */
function aSuivre(commande: OrderConfirmation): boolean {
  if (commande.status === 'PENDING_PAYMENT') return true;
  const statut = commande.notification?.status;
  return (
    commande.status !== 'CANCELLED' && statut !== undefined && ENVOIS_EN_COURS.includes(statut)
  );
}

const DATE = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'long',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});

const POURCENTAGE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/**
 * Confirmation de commande (US-030).
 *
 * Page de retour du paiement et lien de l'email : elle ne déclenche rien,
 * elle relit la commande. Son statut ne change que par webhook côté back,
 * donc tant qu'il est `PENDING_PAYMENT` — ou que l'email est encore en file —
 * la page relit à intervalle court, puis rend la main au client.
 *
 * Le seul geste proposé est la relance d'un email en échec, qui relance le
 * même envoi : un double clic ou une seconde visite ne produisent jamais
 * deux emails.
 */
@Component({
  selector: 'app-order-confirmation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PricePipe, UiButton],
  templateUrl: './order-confirmation.html',
  styleUrl: './order-confirmation.scss',
})
export class OrderConfirmationPage {
  /** Identifiant de la commande, depuis l'URL. */
  readonly id = input.required<string>();

  private readonly orders = inject(OrdersService);
  private readonly suivi = inject(SUIVI_CONFIRMATION);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actualisation = new Subject<void>();

  protected readonly commande = signal<OrderConfirmation | null>(null);
  protected readonly erreur = signal<ApiError | null>(null);
  /** Suivi arrêté alors que le paiement ou l'email n'est pas encore confirmé. */
  protected readonly suiviInterrompu = signal(false);
  protected readonly relance = signal(false);
  protected readonly erreurRelance = signal<ApiError | null>(null);

  protected readonly statut = computed(() => {
    const commande = this.commande();
    return commande === null ? '' : STATUTS[commande.status];
  });

  protected readonly envoi = computed(() => {
    const commande = this.commande();
    return commande === null ? null : etatEnvoi(commande);
  });

  protected readonly destinataire = computed(
    () => this.commande()?.notification?.recipient ?? null,
  );

  protected readonly motifAnnulation = computed(() => {
    const motif = this.commande()?.cancellationReason;
    return motif ? (ANNULATIONS[motif] ?? null) : null;
  });

  constructor() {
    combineLatest([toObservable(this.id), this.actualisation.pipe(startWith(undefined))])
      .pipe(
        switchMap(([id]) => this.suivre(id)),
        takeUntilDestroyed(),
      )
      .subscribe();
  }

  protected actualiser(): void {
    this.actualisation.next();
  }

  /** Relance de l'email en échec. Ignorée tant qu'une relance est en cours. */
  protected renvoyer(): void {
    const commande = this.commande();
    if (commande === null || this.relance()) return;

    this.relance.set(true);
    this.erreurRelance.set(null);
    this.orders
      .resendConfirmation(commande.id)
      .pipe(
        finalize(() => this.relance.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (notification) => {
          this.poserNotification(notification);
          // L'envoi repart en file : on suit jusqu'à ce qu'il soit tranché.
          this.actualiser();
        },
        error: (erreur: unknown) => {
          const apiError = toApiError(erreur);
          this.erreurRelance.set(apiError);
          // Déjà relancé ou parti entre-temps : l'état affiché est périmé.
          if (apiError.code === 'MAIL_RETRY_NOT_ALLOWED') this.actualiser();
        },
      });
  }

  protected date(iso: string | null | undefined): string {
    return iso ? DATE.format(new Date(iso)) : '';
  }

  /** Taux en points de base vers « 5,5 % ». Formatage seul, aucun calcul de montant. */
  protected taux(rateBps: number): string {
    return `${POURCENTAGE.format(rateBps / 100)} %`;
  }

  private poserNotification(notification: OrderNotification): void {
    this.commande.update((commande) => (commande === null ? null : { ...commande, notification }));
  }

  private suivre(id: string): Observable<OrderConfirmation> {
    return defer(() => {
      // Une autre commande : rien de la précédente ne doit rester affiché.
      if (this.commande()?.id !== id) this.commande.set(null);
      this.erreur.set(null);
      this.suiviInterrompu.set(false);
      const { intervalleMs, lecturesMax } = this.suivi;

      return timer(0, intervalleMs).pipe(
        take(lecturesMax),
        // Une lecture lente n'en chevauche jamais une autre.
        exhaustMap(() => this.orders.get(id)),
        tap((commande) => this.commande.set(commande)),
        takeWhile(aSuivre, true),
        tap({
          complete: () => {
            const commande = this.commande();
            this.suiviInterrompu.set(commande !== null && aSuivre(commande));
          },
        }),
        catchError((erreur: unknown) => {
          this.erreur.set(toApiError(erreur));
          return EMPTY;
        }),
      );
    });
  }
}
