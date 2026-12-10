import { Routes } from '@angular/router';

import { adminGuard } from '../../core/auth/auth.guards';

// Back-office : chaque page exige le rôle ADMIN.
export const adminRoutes: Routes = [
  {
    path: 'produits/nouveau',
    title: 'Nouveau produit — Brume',
    canActivate: [adminGuard],
    loadComponent: () =>
      import('./pages/product-create/product-create').then((m) => m.ProductCreate),
  },
];
