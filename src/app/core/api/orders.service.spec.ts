import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { environment } from '../../../environments/environment';
import { OrdersHttpService, OrdersService } from './orders.service';

const ID = 'f2000000-0000-4000-8000-000000000001';
const URL = `${environment.apiBaseUrl}/orders/${ID}`;

describe('OrdersHttpService', () => {
  let service: OrdersService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: OrdersService, useClass: OrdersHttpService },
      ],
    });
    service = TestBed.inject(OrdersService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('relit la commande avec `GET /orders/{id}`', () => {
    service.get(ID).subscribe();

    const requete = http.expectOne(URL);
    expect(requete.request.method).toBe('GET');
    requete.flush({});
  });

  it('échappe l’identifiant venu de l’URL', () => {
    service.get('../admin').subscribe();

    http.expectOne(`${environment.apiBaseUrl}/orders/..%2Fadmin`).flush({});
  });

  // Hors contrat : route proposée au back (voir `api.types.ts`).
  it('relance l’email sans corps : rien du client ne choisit le destinataire', () => {
    service.resendConfirmation(ID).subscribe();

    const requete = http.expectOne(`${URL}/confirmation-email`);
    expect(requete.request.method).toBe('POST');
    expect(requete.request.body).toBeNull();
    requete.flush({ channel: 'EMAIL', recipient: 'a@b.fr', status: 'pending', sentAt: null });
  });
});
