import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';

// inject() n'est valable qu'avant le premier await : tout est résolu en tête.

/** Pages réservées aux clients connectés : sinon, direction la connexion. */
export const authGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await auth.currentUser()) ? true : router.createUrlTree(['/connexion']);
};

/** Connexion et inscription n'ont pas de sens pour un client déjà connecté. */
export const guestGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return (await auth.currentUser()) ? router.createUrlTree(['/compte']) : true;
};

/**
 * Back-office : rôle ADMIN exigé. Un client connecté est renvoyé vers son
 * compte plutôt que vers un formulaire que le back refuserait (403).
 *
 * Confort seulement : la vraie barrière est le `RolesGuard` du back.
 */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.currentUser();
  if (!user) return router.createUrlTree(['/connexion']);
  return user.role === 'ADMIN' ? true : router.createUrlTree(['/compte']);
};
