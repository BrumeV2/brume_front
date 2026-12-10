import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it } from 'vitest';

import type { UserProfile } from '../../../../core/api/api.types';
import { DashboardHttpService, DashboardService } from '../../../../core/api/dashboard.service';
import { DashboardMockService } from '../../../../core/api/mocks/dashboard.mock.service';
import { ProductsMockService } from '../../../../core/api/mocks/products.mock.service';
import { UsersMockService } from '../../../../core/api/mocks/users.mock.service';
import { ProductsService } from '../../../../core/api/products.service';
import { UsersService } from '../../../../core/api/users.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { AuthStore } from '../../../../core/auth/auth.store';
import { atelierRoutes } from '../../atelier.routes';

@Component({
  selector: 'app-ailleurs',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<p>ailleurs</p>',
})
class Ailleurs {}

const ADMIN = {
  id: 'a',
  userId: 'a',
  email: 'matis@brume.test',
  firstName: 'Matis',
  lastName: 'Durand',
  phone: null,
  address: null,
  postalCode: null,
  city: null,
  loyaltyPoints: 0,
  doNewsletter: false,
  role: 'ADMIN',
  status: 'ACTIVE',
  emailVerifiedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
} satisfies UserProfile;

const CLIENT = { ...ADMIN, role: 'CUSTOMER' } satisfies UserProfile;

/** Session connue d'avance : la garde n'a rien à aller chercher. */
function preparer(user: UserProfile | null, dashboard: 'maquette' | 'api'): void {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'atelier', children: atelierRoutes },
          { path: 'connexion', component: Ailleurs },
          { path: 'compte', component: Ailleurs },
        ],
        withComponentInputBinding(),
      ),
      { provide: AuthService, useValue: { currentUser: () => Promise.resolve(user) } },
      { provide: UsersService, useClass: UsersMockService },
      { provide: ProductsService, useClass: ProductsMockService },
      {
        provide: DashboardService,
        useClass: dashboard === 'maquette' ? DashboardMockService : DashboardHttpService,
      },
    ],
  });
  // En vrai, `adminGuard` passe par `AuthService.currentUser()`, qui remplit le
  // store au passage. La session étant simulée ici, on le remplit à la main.
  if (user !== null) TestBed.inject(AuthStore).setUser(user);
}

async function ouvrir(url: string): Promise<HTMLElement> {
  const harness = await RouterTestingHarness.create(url);
  // Les implémentations simulées répondent après un délai : on le laisse passer.
  await new Promise((suite) => setTimeout(suite, 500));
  harness.detectChanges();
  return harness.routeNativeElement as HTMLElement;
}

describe("Tableau de bord de l'Atelier", () => {
  describe('accès (critère 4)', () => {
    it('refuse la route à un compte client et le renvoie à son compte', async () => {
      preparer(CLIENT, 'maquette');
      await RouterTestingHarness.create('/atelier');

      expect(TestBed.inject(Router).url).toBe('/compte');
    });

    it('envoie un visiteur vers la connexion', async () => {
      preparer(null, 'maquette');
      await RouterTestingHarness.create('/atelier');

      expect(TestBed.inject(Router).url).toBe('/connexion');
    });

    it('laisse entrer un administrateur', async () => {
      preparer(ADMIN, 'maquette');
      const page = await ouvrir('/atelier');

      expect(TestBed.inject(Router).url).toBe('/atelier');
      expect(page.querySelector('h1')?.textContent).toContain('Bonjour Matis.');
    });
  });

  describe('période (critère 1)', () => {
    beforeEach(() => preparer(ADMIN, 'maquette'));

    it('affiche la période demandée, en toutes lettres', async () => {
      const page = await ouvrir('/atelier?jours=30');

      const actif = page.querySelector('.selecteur__choix--actif');
      expect(actif?.textContent?.trim()).toBe('30 jours');
      expect(page.querySelector('.entete__fenetre')?.textContent).toContain('Du ');
    });

    it('retombe sur la période par défaut quand l’URL propose n’importe quoi', async () => {
      const page = await ouvrir('/atelier?jours=99');

      expect(page.querySelector('.selecteur__choix--actif')?.textContent?.trim()).toBe('14 jours');
    });

    it('porte la période sur les indicateurs qui en dépendent, et pas sur les autres', async () => {
      const page = await ouvrir('/atelier?jours=7');
      const surtitres = [...page.querySelectorAll('.tuile__surtitre')].map((n) => n.textContent);

      expect(surtitres[0]).toContain('7 jours');
      expect(surtitres[2]).toContain('Abonnés TEA-BOX');
      expect(surtitres[2]).not.toContain('jours');
    });
  });

  describe('états des indicateurs (critères 2 et 3)', () => {
    it('montre les chiffres de la maquette quand tout est servi', async () => {
      preparer(ADMIN, 'maquette');
      const page = await ouvrir('/atelier');

      expect(page.querySelectorAll('.tuile__valeur')).toHaveLength(4);
      // L'espace des milliers est une espace fine insécable : on compare les chiffres.
      expect(page.querySelector('.tuile__valeur')?.textContent?.replace(/\s/g, '')).toContain(
        '8778',
      );
      expect(page.querySelector('.tuile__absente')).toBeNull();
    });

    it('dit « indisponible » au lieu d’afficher zéro quand la source manque', async () => {
      preparer(ADMIN, 'api');
      const page = await ouvrir('/atelier');

      const absentes = page.querySelectorAll('.tuile__absente');
      expect(absentes).toHaveLength(4);
      expect(page.textContent).toContain('Indisponible');
      for (const valeur of page.querySelectorAll('.tuile__valeur')) {
        expect(valeur.textContent?.trim()).not.toBe('0');
      }
    });

    it('explique chaque indicateur et dit quand il a été actualisé', async () => {
      preparer(ADMIN, 'maquette');
      const page = await ouvrir('/atelier');

      expect(page.querySelectorAll('.definition__nom')).toHaveLength(8);
      expect(page.querySelector('.definition__maj')?.textContent).toContain('Actualisé à');
    });
  });
});
