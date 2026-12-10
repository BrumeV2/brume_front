import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AdminProductsService } from '../../../../core/api/admin-products.service';
import { IngredientsService } from '../../../../core/api/ingredients.service';
import { AdminProductsMockService } from '../../../../core/api/mocks/admin-products.mock.service';
import { MOCK_ADMIN_ID } from '../../../../core/api/mocks/fixtures/users.fixture';
import { IngredientsMockService } from '../../../../core/api/mocks/ingredients.mock.service';
import { MockSession } from '../../../../core/api/mocks/mock-session';
import { PRODUCTS_MOCK_OPTIONS } from '../../../../core/api/mocks/products.mock.service';
import { SessionMockService } from '../../../../core/api/mocks/session.mock.service';
import { UsersMockService } from '../../../../core/api/mocks/users.mock.service';
import { SessionService } from '../../../../core/api/session.service';
import { UsersService } from '../../../../core/api/users.service';
import { BROWSER_STORAGE, InMemoryStorage } from '../../../../core/storage/browser-storage';
import { adminRoutes } from '../../admin.routes';

@Component({ template: '' })
class Page {}

describe('Création de produit (US-080)', () => {
  let harness: RouterTestingHarness;
  let page: HTMLElement;

  const configurer = (): void => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin', children: adminRoutes },
          { path: 'compte', component: Page },
          { path: 'connexion', component: Page },
          { path: 'boutique/:slug', component: Page },
        ]),
        { provide: UsersService, useClass: UsersMockService },
        { provide: SessionService, useClass: SessionMockService },
        { provide: BROWSER_STORAGE, useFactory: () => new InMemoryStorage() },
        { provide: IngredientsService, useClass: IngredientsMockService },
        { provide: AdminProductsService, useClass: AdminProductsMockService },
        { provide: PRODUCTS_MOCK_OPTIONS, useValue: { delayMs: 0, failFirstSearches: 0 } },
      ],
    });
  };

  const attendre = async (): Promise<void> => {
    await new Promise((resoudre) => setTimeout(resoudre, 30));
    await harness.fixture.whenStable();
    harness.detectChanges();
  };

  const ouvrir = async (): Promise<void> => {
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/produits/nouveau');
    await attendre();
    page = harness.routeNativeElement as HTMLElement;
  };

  const texte = (selecteur: string): string =>
    [...page.querySelectorAll(selecteur)]
      .map((e) => e.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

  const saisir = (selecteur: string, valeur: string): void => {
    const champ = page.querySelector<HTMLInputElement | HTMLSelectElement>(selecteur);
    if (!champ) throw new Error(`champ absent : ${selecteur}`);
    champ.value = valeur;
    champ.dispatchEvent(new Event(champ instanceof HTMLSelectElement ? 'change' : 'input'));
  };

  const cocher = (nom: string): void => {
    const libelle = [...page.querySelectorAll('.ingredients label')].find((l) =>
      l.textContent?.includes(nom),
    );
    libelle?.querySelector('input')?.click();
  };

  const remplir = (sku = 'ASB-BAG-100'): void => {
    saisir('#nom', 'Assam Bergamote');
    saisir('#origine', 'Inde');
    saisir('#cafeine', 'high');
    saisir('#moment', 'morning');
    cocher('Thé noir');
    cocher('bergamote');
    saisir('#sku-0', sku);
    saisir('#grammage-0', '100');
    saisir('#prix-0', '12,90');
    saisir('#stock-0', '12');
  };

  const envoyer = async (): Promise<void> => {
    page.querySelector<HTMLButtonElement>('button[type=submit]')?.click();
    await attendre();
  };

  const mock = (): AdminProductsMockService =>
    TestBed.inject(AdminProductsService) as AdminProductsMockService;

  describe('administrateur connecté', () => {
    beforeEach(async () => {
      configurer();
      TestBed.inject(MockSession).openAs(MOCK_ADMIN_ID);
      await ouvrir();
    });

    // Validation n°1 : produit complet créé en brouillon.
    it('crée un produit complet en brouillon, invisible dans la boutique', async () => {
      remplir();
      await envoyer();

      expect(texte('.confirmation h2')).toBe('« Assam Bergamote » est créé.');
      expect(texte('.confirmation')).toContain('Brouillon : il n’apparaît nulle part');
      expect(texte('.confirmation__formats')).toContain('ASB-BAG-100 · Sachet 100 g · 12,90 €');
      expect(page.querySelector('a[href^="/boutique/"]')).toBeNull();
      expect(mock().crees[0]).toMatchObject({
        published: false,
        formats: [{ sku: 'ASB-BAG-100', price: 1290, quantity: 100, stock: 12 }],
      });
    });

    // Validation n°1 : état publiable choisi à la création.
    it('crée un produit publié, avec un lien vers sa fiche', async () => {
      remplir();
      page.querySelectorAll<HTMLInputElement>('input[type=radio]')[1]?.click();
      harness.detectChanges();
      expect(texte('button[type=submit]')).toContain('Créer et publier');

      await envoyer();

      expect(texte('.confirmation')).toContain('Publié : il est visible dans la boutique');
      const lien = page.querySelector<HTMLAnchorElement>('a[href^="/boutique/"]');
      expect(lien?.getAttribute('href')).toBe(`/boutique/${mock().crees[0]?.id}`);
    });

    // Validation n°2 : référence répétée.
    it('signale une référence déjà utilisée sur le bon format, sans rien créer', async () => {
      remplir('mat-50g');
      await envoyer();

      expect(texte('.resume')).toContain('Le produit n’a pas été créé.');
      expect(texte('.format .champ__erreur')).toContain('déjà utilisée dans le catalogue');
      expect(page.querySelector('#sku-0')?.getAttribute('aria-invalid')).toBe('true');
      expect(mock().crees).toHaveLength(0);

      // Corrigée, la même saisie aboutit : le formulaire n'a rien perdu.
      saisir('#sku-0', 'ASB-BAG-100');
      await envoyer();
      expect(texte('.confirmation h2')).toBe('« Assam Bergamote » est créé.');
      expect(mock().crees).toHaveLength(1);
    });

    // Validation n°2 : données invalides, rien ne part.
    it('n’envoie rien tant que le formulaire est invalide', async () => {
      const creation = vi.spyOn(mock(), 'create');
      saisir('#nom', '   ');
      saisir('#sku-0', 'a b');
      saisir('#prix-0', '12,999');
      await envoyer();

      expect(creation).not.toHaveBeenCalled();
      expect(texte('.resume')).toContain('Certains champs sont à corriger.');
      expect(texte('.champ__erreur')).toContain('Champ obligatoire.');
      expect(texte('.champ__erreur')).toContain('Choisis au moins un ingrédient.');
      expect(texte('.champ__erreur')).toContain('lettres, chiffres et tirets');
      expect(texte('.champ__erreur')).toContain('Un montant en euros');
    });

    it('refuse deux formats identiques avant l’envoi', async () => {
      remplir();
      page.querySelector<HTMLButtonElement>('.formulaire .lien:last-of-type')?.click();
      harness.detectChanges();
      saisir('#sku-1', 'ASB-BAG-100');
      saisir('#grammage-1', '100');
      saisir('#prix-1', '15');
      await envoyer();

      expect(texte('.champ__erreur')).toContain('Deux formats ont la même référence.');
      expect(texte('.champ__erreur')).toContain('même conditionnement et le même grammage');
      expect(mock().crees).toHaveLength(0);
    });

    it('ne crée qu’un produit sur un double clic', async () => {
      const creation = vi.spyOn(mock(), 'create');
      remplir();
      const bouton = page.querySelector<HTMLButtonElement>('button[type=submit]');
      bouton?.click();
      bouton?.click();
      await attendre();

      expect(creation).toHaveBeenCalledTimes(1);
      expect(mock().crees).toHaveLength(1);
    });

    it('repart d’un formulaire vide après une création', async () => {
      remplir();
      await envoyer();
      [...page.querySelectorAll('button')].find((b) => b.textContent?.includes('autre'))?.click();
      await attendre();

      expect(page.querySelector<HTMLInputElement>('#nom')?.value).toBe('');
      expect(page.querySelectorAll('.format')).toHaveLength(1);
    });
  });

  it('renvoie un client sans rôle ADMIN vers son compte', async () => {
    configurer();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/produits/nouveau');

    expect(TestBed.inject(Router).url).toBe('/compte');
  });

  it('renvoie un visiteur vers la connexion', async () => {
    configurer();
    TestBed.inject(MockSession).close();
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/admin/produits/nouveau');

    expect(TestBed.inject(Router).url).toBe('/connexion');
  });
});
