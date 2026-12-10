import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';

import { AuthApiService, AuthHttpService } from './core/api/auth-api.service';
import { AuthMockService } from './core/api/mocks/auth.mock.service';
import { AdminProductsHttpService, AdminProductsService } from './core/api/admin-products.service';
import { CartHttpService, CartService } from './core/api/cart.service';
import { HomeService } from './core/api/home.service';
import { AdminProductsMockService } from './core/api/mocks/admin-products.mock.service';
import { CartMockService } from './core/api/mocks/cart.mock.service';
import { HomeMockService } from './core/api/mocks/home.mock.service';
import { IngredientsHttpService, IngredientsService } from './core/api/ingredients.service';
import { IngredientsMockService } from './core/api/mocks/ingredients.mock.service';
import { SessionHttpService, SessionService } from './core/api/session.service';
import { SessionMockService } from './core/api/mocks/session.mock.service';
import { ProductsHttpService, ProductsService } from './core/api/products.service';
import { UsersHttpService, UsersService } from './core/api/users.service';
import { ProductsMockService } from './core/api/mocks/products.mock.service';
import { UsersMockService } from './core/api/mocks/users.mock.service';
import { credentialsInterceptor } from './core/interceptors/credentials-interceptor';
import { animerLaNavigation } from './layout/page-transition';
import { environment } from '../environments/environment';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      // Chaque nouvelle page s'ouvre en haut ; le retour arrière retrouve la position.
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
      // Transitions entre les pages (API View Transitions), comme la maquette HTML.
      withViewTransitions({
        skipInitialTransition: true,
        onViewTransitionCreated: animerLaNavigation,
      }),
    ),
    provideHttpClient(withFetch(), withInterceptors([credentialsInterceptor])),
    { provide: AuthApiService, useClass: environment.useMocks ? AuthMockService : AuthHttpService },
    // Le choix entre données simulées et vraie API se fait ici, une seule fois.
    // Aucun composant ne sait laquelle des deux il reçoit.
    {
      provide: UsersService,
      useClass: environment.useMocks ? UsersMockService : UsersHttpService,
    },
    {
      provide: ProductsService,
      // Drapeau à part : le catalogue est la seule ressource que l'API sert
      // vraiment, donc il se branche sans attendre le panier ni les comptes.
      useClass: environment.useCatalogMocks ? ProductsMockService : ProductsHttpService,
    },
    // Même bascule que le catalogue : les UUID d'ingrédients choisis doivent
    // exister dans le catalogue interrogé, simulé ou réel.
    {
      provide: IngredientsService,
      useClass: environment.useCatalogMocks ? IngredientsMockService : IngredientsHttpService,
    },
    // US-080 : même bascule que le catalogue, pour que les ingrédients
    // proposés au formulaire existent là où le produit est créé.
    {
      provide: AdminProductsService,
      useClass: environment.useCatalogMocks ? AdminProductsMockService : AdminProductsHttpService,
    },
    {
      provide: CartService,
      useClass: environment.useMocks ? CartMockService : CartHttpService,
    },
    // Pas encore de route au contrat pour la vitrine de l'accueil : simulée dans tous les cas.
    { provide: HomeService, useClass: HomeMockService },
    {
      provide: SessionService,
      useClass: environment.useMocks ? SessionMockService : SessionHttpService,
    },
  ],
};
