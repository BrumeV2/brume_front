import type { Order, OrderNotification } from '../../api.types';
import { MOCK_CUSTOMER_ID, mockUsers } from './users.fixture';

/**
 * Commandes de démonstration de l'écran de confirmation (US-030).
 *
 * Une par cas que la story demande de vérifier, toutes au compte de test :
 * - `PAYEE` : payée, email parti ;
 * - `EN_ATTENTE` : retour de paiement avant le webhook, payée deux lectures
 *   plus tard, comme quand Stripe confirme après la redirection ;
 * - `ENVOI_ECHOUE` : payée, mais l'email a échoué et peut être relancé ;
 * - `ANNULEE` : réservation expirée sans paiement.
 *
 * Montants et TVA reprennent l'exemple `Order` du contrat : le front ne les
 * calcule pas, il les affiche.
 */
export const COMMANDES_DEMO = {
  PAYEE: 'f2000000-0000-4000-8000-000000000001',
  EN_ATTENTE: 'f2000000-0000-4000-8000-000000000002',
  ENVOI_ECHOUE: 'f2000000-0000-4000-8000-000000000003',
  ANNULEE: 'f2000000-0000-4000-8000-000000000004',
} as const;

/** Une commande simulée, et ce que le back ferait d'elle au fil des lectures. */
export interface MockOrder {
  readonly userId: string;
  readonly order: Order;
  readonly notification: OrderNotification | null;
  /** Lectures avant que le webhook de paiement ne la passe à `PAID`. */
  readonly payeeApresLectures?: number;
  /** Envois qui échoueront avant qu'un ne parte. */
  readonly echecsEnvoi?: number;
}

const EMAIL = mockUsers.find((user) => user.id === MOCK_CUSTOMER_ID)?.email ?? '';

const BASE: Omit<Order, 'id' | 'number' | 'status' | 'createdAt'> = {
  currency: 'EUR',
  items: [
    {
      id: 'f2100000-0000-4000-8000-000000000001',
      sku: 'EG-100G',
      productName: 'Earl Grey Impérial',
      variantLabel: '100 g',
      productType: 'TEA',
      unitPriceCents: 1290,
      vatRateBps: 550,
      quantity: 2,
      lineTotalCents: 2580,
      imageUrl: null,
      components: null,
    },
    {
      id: 'f2100000-0000-4000-8000-000000000002',
      sku: 'CBD-AMN-3G',
      productName: 'Fleurs CBD Amnesia',
      variantLabel: '3 g',
      productType: 'CBD',
      unitPriceCents: 1490,
      vatRateBps: 2000,
      quantity: 1,
      lineTotalCents: 1490,
      imageUrl: null,
      components: null,
    },
  ],
  itemsTotalCents: 4070,
  discountCents: 0,
  shippingCents: 590,
  totalCents: 4660,
  vatBreakdown: [
    { rateBps: 550, baseCents: 2816, vatCents: 155, totalCents: 2971 },
    { rateBps: 2000, baseCents: 1407, vatCents: 282, totalCents: 1689 },
  ],
  shippingAddress: {
    firstName: 'Camille',
    lastName: 'Martin',
    line1: '12 rue des Lilas',
    line2: null,
    postalCode: '69003',
    city: 'Lyon',
    country: 'FR',
    phone: '0612345678',
  },
  shippingMethod: { code: 'HOME', name: 'Livraison à domicile' },
  reservationExpiresAt: null,
  paidAt: null,
  cancelledAt: null,
  cancellationReason: null,
  refundedCents: 0,
  shipment: null,
};

const CREEE_LE = '2026-12-10T09:30:00.000Z';
const PAYEE_LE = '2026-12-10T09:32:10.000Z';

export const ORDERS_FIXTURE: readonly MockOrder[] = [
  {
    userId: MOCK_CUSTOMER_ID,
    order: {
      ...BASE,
      id: COMMANDES_DEMO.PAYEE,
      number: 'BR-2026-000001',
      status: 'PAID',
      paidAt: PAYEE_LE,
      createdAt: CREEE_LE,
    },
    notification: { channel: 'EMAIL', recipient: EMAIL, status: 'sent', sentAt: PAYEE_LE },
  },
  {
    userId: MOCK_CUSTOMER_ID,
    order: {
      ...BASE,
      id: COMMANDES_DEMO.EN_ATTENTE,
      number: 'BR-2026-000002',
      status: 'PENDING_PAYMENT',
      reservationExpiresAt: '2026-12-10T10:00:00.000Z',
      createdAt: CREEE_LE,
    },
    // L'email ne part qu'au paiement confirmé : rien à annoncer avant.
    notification: null,
    payeeApresLectures: 2,
  },
  {
    userId: MOCK_CUSTOMER_ID,
    order: {
      ...BASE,
      id: COMMANDES_DEMO.ENVOI_ECHOUE,
      number: 'BR-2026-000003',
      status: 'PAID',
      paidAt: PAYEE_LE,
      createdAt: CREEE_LE,
    },
    notification: { channel: 'EMAIL', recipient: EMAIL, status: 'failed', sentAt: null },
  },
  {
    userId: MOCK_CUSTOMER_ID,
    order: {
      ...BASE,
      id: COMMANDES_DEMO.ANNULEE,
      number: 'BR-2026-000004',
      status: 'CANCELLED',
      cancelledAt: '2026-12-10T10:00:00.000Z',
      cancellationReason: 'PAYMENT_EXPIRED',
      createdAt: CREEE_LE,
    },
    notification: null,
  },
];
