import { Routes } from '@angular/router';

import { authGuard } from '../../core/auth/auth.guards';

// D-013 : un compte est obligatoire pour commander.
export const checkoutRoutes: Routes = [
  {
    path: '',
    title: 'Commande — Brume',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/checkout/checkout').then((m) => m.Checkout),
  },
  {
    // Retour de paiement (`/commande/{id}?session_id=…`, docs/API.md du back) et
    // lien de l'email de confirmation (US-030), qui pointe vers
    // `/compte/commandes/{id}` et arrive ici par redirection (account.routes.ts).
    path: ':id',
    title: 'Ta commande — Brume',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./pages/order-confirmation/order-confirmation').then((m) => m.OrderConfirmationPage),
  },
];
