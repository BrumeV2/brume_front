import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { AdminProductsHttpService, AdminProductsService } from './admin-products.service';
import type { CreateProductApi } from './catalogue-api.types';

describe('AdminProductsHttpService', () => {
  let service: AdminProductsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AdminProductsService, useClass: AdminProductsHttpService },
      ],
    });
    service = TestBed.inject(AdminProductsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('envoie le corps tel quel à `POST /admin/products`', () => {
    const corps: CreateProductApi = {
      name: 'Assam Bergamote',
      howMuchCaffeine: 'high',
      moment: 'morning',
      published: false,
      ingredientIds: ['d0000000-0000-4000-8000-000000000002'],
      formats: [{ sku: 'ASB-BAG-100', packaging: 'bag', quantity: 100, price: 1290, stock: 12 }],
    };
    service.create(corps).subscribe();

    const requete = http.expectOne(`${environment.apiBaseUrl}/admin/products`);
    expect(requete.request.method).toBe('POST');
    expect(requete.request.body).toEqual(corps);
    requete.flush({});
  });
});
