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
 * Back-office : rôle `ADMIN` exigé (US-079, critère 4).
 *
 * Le rôle vient de `GET /users/me`, que le back remplit depuis la session —
 * le front ne décide rien. Un client connecté repart vers son compte sans
 * qu'aucun indicateur n'ait été demandé ; un visiteur passe par la connexion.
 * Les routes `admin/*` de l'API appliquent la même règle de leur côté
 * (`RolesGuard`, 403 `FORBIDDEN`) : la garde évite l'écran, elle ne le protège
 * pas à elle seule.
 */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const user = await auth.currentUser();
  if (user === null) return router.createUrlTree(['/connexion']);
  return user.role === 'ADMIN' ? true : router.createUrlTree(['/compte']);
};
