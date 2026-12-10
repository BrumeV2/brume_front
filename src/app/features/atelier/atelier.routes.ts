import { Routes } from '@angular/router';

import { adminGuard } from '../../core/auth/auth.guards';

import { AtelierNavStore } from './atelier-nav.store';

/**
 * Back-office (« Atelier » dans la maquette).
 *
 * `adminGuard` est posé sur la route parente : il couvre donc tous les écrans
 * à venir, et aucun indicateur n'est demandé avant que le rôle soit connu
 * (US-079, critère 4). Le cadre de la boutique — menu et pied de page — ne
 * s'affiche pas ici : l'Atelier a sa propre barre latérale.
 */
export const atelierRoutes: Routes = [
  {
    path: '',
    canActivate: [adminGuard],
    providers: [AtelierNavStore],
    data: { enTete: false, piedDePage: false },
    loadComponent: () => import('./layout/atelier-shell/atelier-shell').then((m) => m.AtelierShell),
    children: [
      {
        path: '',
        title: 'Tableau de bord — Atelier Brume',
        loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.Dashboard),
      },
    ],
  },
];
