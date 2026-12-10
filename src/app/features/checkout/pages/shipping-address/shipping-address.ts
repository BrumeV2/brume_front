import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  signal,
  output,
  input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { toApiError, type ApiError } from '../../../../core/api/api-error';
import {
  ShippingAddressService,
  isCheckoutId,
  type ShippingAddressInput,
} from '../../../../core/api/shipping-address.service';
import { AuthStore } from '../../../../core/auth/auth.store';
import { CartStore } from '../../../../core/state/cart.store';
import { ShippingAddressStore } from '../../../../core/state/shipping-address.store';
import { UiField } from '../../../../shared/ui/ui-field/ui-field';
import { UiStaticField } from '../../../../shared/ui/ui-static-field/ui-static-field';
import { UiButton } from '../../../../shared/ui/ui-button/ui-button';

const FIELDS = [
  {
    key: 'firstName',
    label: 'Prénom',
    autocomplete: 'given-name',
    max: 100,
    required: 'votre prénom',
  },
  { key: 'lastName', label: 'Nom', autocomplete: 'family-name', max: 100, required: 'votre nom' },
  {
    key: 'line1',
    label: 'Adresse',
    autocomplete: 'address-line1',
    max: 200,
    required: 'votre adresse',
  },
  {
    key: 'line2',
    label: 'Complément d’adresse (facultatif)',
    autocomplete: 'address-line2',
    max: 200,
    required: null,
  },
  {
    key: 'postalCode',
    label: 'Code postal',
    autocomplete: 'postal-code',
    max: 20,
    required: 'votre code postal',
  },
  {
    key: 'city',
    label: 'Ville',
    autocomplete: 'address-level2',
    max: 100,
    required: 'votre ville',
  },
] as const;
type Field = (typeof FIELDS)[number]['key'] | 'country';
const textControl = (max: number, optional = false) =>
  new FormControl('', {
    nonNullable: true,
    validators: [
      Validators.maxLength(max),
      (c) => {
        const value = String(c.value).trim();
        if (!value) return optional ? null : { required: true };
        return /[\p{Cc}\p{Cf}]/u.test(value) ? { text: true } : null;
      },
    ],
  });

@Component({
  selector: 'app-shipping-address',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ReactiveFormsModule, UiField, UiButton, UiStaticField],
  templateUrl: './shipping-address.html',
  styleUrl: './shipping-address.scss',
})
export class ShippingAddress {
  readonly checkout = input<string>();
  readonly continued = output<void>();
  readonly editing = output<void>();
  private readonly api = inject(ShippingAddressService);
  private readonly auth = inject(AuthStore);
  private readonly cart = inject(CartStore);
  protected readonly state = inject(ShippingAddressStore);
  private readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private alive = true;
  private generation = 0;
  private context: string | null = null;
  protected readonly fields = FIELDS;
  protected readonly leaving = signal(false);
  protected readonly cartStatus = signal<'changed' | 'empty' | 'blocked' | null>(null);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly ready = signal(false);
  protected readonly error = signal<ApiError | null>(null);
  protected readonly next = signal(false);
  protected readonly suggestion = signal(false);
  protected readonly form = new FormGroup({
    ...(Object.fromEntries(
      FIELDS.map((field) => [field.key, textControl(field.max, field.required === null)]),
    ) as Record<(typeof FIELDS)[number]['key'], FormControl<string>>),
    country: new FormControl('FR', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^FR$/)],
    }),
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.alive = false;
      this.generation++;
    });
    this.form.controls.postalCode.addValidators(
      Validators.pattern(/^(?:0[1-9]|[1-8]\d|9[0-5]|97|98)\d{3}$/),
    );
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (!this.loading()) this.state.setDraft(this.form.getRawValue());
      this.error.set(null);
    });
    // Le store nettoie les données ; cette page quitte le checkout de l’ancien compte.
    let owner = this.auth.user()?.id;
    effect(() => {
      const current = this.auth.user()?.id;
      if (current === owner) return;
      owner = current;
      this.generation++;
      this.leaving.set(true);
      this.loading.set(false);
      this.busy.set(false);
      this.ready.set(false);
      this.restore(null);
      void this.router.navigate([current ? '/boutique' : '/connexion'], { replaceUrl: true });
      if (current) this.cart.openDrawer();
    });
    effect(() => {
      const requested = this.checkout();
      if (!this.leaving() && requested && requested !== this.context) {
        untracked(() => {
          this.state.scope(
            this.auth.user()?.id ?? null,
            isCheckoutId(requested) ? requested : null,
          );
          this.form.reset({}, { emitEvent: false });
          this.next.set(false);
          this.suggestion.set(false);
          void this.load(requested);
        });
      }
    });
    void this.load();
  }

  protected async load(
    requested = this.route.snapshot.queryParamMap.get('checkout'),
  ): Promise<void> {
    if (this.leaving()) return;
    const generation = ++this.generation;
    this.loading.set(true);
    this.busy.set(false);
    this.form.enable({ emitEvent: false });
    this.next.set(false);
    this.suggestion.set(false);
    this.ready.set(false);
    this.error.set(null);
    this.cartStatus.set(null);
    if (requested !== this.context) this.context = null;
    try {
      let id = requested;
      if (!id || !isCheckoutId(id)) {
        const result = await firstValueFrom(this.api.createContext());
        if (!this.current(generation)) return;
        if (result.status !== 'valid') {
          this.cartStatus.set(result.status);
          this.cart.reload();
          return;
        }
        id = result.id;
      }
      if (!this.current(generation)) return;
      this.context = id;
      this.state.scope(this.auth.user()?.id ?? null, id);
      // L'URL ne contient qu'un identifiant opaque, jamais l'adresse personnelle.
      await this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { checkout: id },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
      if (!this.current(generation)) return;
      const draft = this.state.draft();
      if (draft && this.state.saved()) {
        this.restore(draft);
        this.ready.set(true);
        return;
      }
      const response = await firstValueFrom(this.api.get(id));
      if (!this.current(generation)) return;
      this.state.setSaved(response);
      this.ready.set(true);
      this.restore(this.state.draft() ?? response.address);
    } catch (error) {
      if (this.current(generation)) {
        this.restore(this.context ? this.state.draft() : null);
        this.error.set(toApiError(error));
      }
    } finally {
      if (this.current(generation)) this.loading.set(false);
    }
  }

  private restore(address: ShippingAddressInput | null): void {
    this.form.reset({ country: 'FR', ...address }, { emitEvent: false });
  }

  protected fieldError(field: Field): string | null {
    const c = this.form.controls[field];
    if (!c.touched) return null;
    if (c.hasError('required'))
      return `Veuillez renseigner ${field === 'country' ? 'votre pays' : FIELDS.find((entry) => entry.key === field)!.required}.`;
    if (c.hasError('maxlength')) return 'Ce champ est trop long.';
    if (field === 'postalCode' && c.invalid) return 'Le code postal est invalide.';
    if (field === 'country' && c.invalid)
      return 'Cette destination n’est actuellement pas proposée.';
    if (c.invalid || this.error()?.fieldErrors[field]) return 'Veuillez vérifier ce champ.';
    return null;
  }

  protected message(): string {
    const error = this.error();
    if (!error) return '';
    const messages: Record<string, string> = {
      INVALID_ADDRESS:
        'Nous n’avons pas pu valider votre adresse. Veuillez vérifier les informations.',
      SHIPPING_ZONE_NOT_SERVED: 'Cette destination n’est actuellement pas desservie.',
      UNSUPPORTED_DESTINATION: 'Cette destination n’est actuellement pas desservie.',
      ADDRESS_VALIDATION_UNAVAILABLE:
        'La validation des adresses est momentanément indisponible. Veuillez réessayer.',
      SHIPPING_PROVIDER_UNAVAILABLE:
        'Le service de livraison est momentanément indisponible. Veuillez réessayer.',
      VALIDATION_ERROR: 'Veuillez vérifier les informations de votre adresse.',
    };
    if (error.statusCode === 401) return 'Votre session a expiré. Veuillez vous reconnecter.';
    if ([403, 404].includes(error.statusCode)) return 'Cette commande n’est pas accessible.';
    if (error.statusCode === 409)
      return 'Cette commande ne peut plus être modifiée. Veuillez confirmer de nouveau votre panier.';
    if (!this.context) return 'Nous n’avons pas pu vérifier votre panier. Veuillez réessayer.';
    return messages[error.code] ?? 'Nous n’avons pas pu valider votre adresse. Veuillez réessayer.';
  }

  protected async submit(): Promise<void> {
    if (this.busy() || this.loading() || !this.ready() || !this.context) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      queueMicrotask(() =>
        this.element.nativeElement.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    const generation = this.generation;
    const raw = this.form.getRawValue();
    const address: ShippingAddressInput = Object.fromEntries(
      Object.entries(raw).map(([k, v]) => [k, v.trim().replace(/\p{Zs}+/gu, ' ')]),
    ) as unknown as ShippingAddressInput;
    // Conserve une région déjà persistée, sans la demander pour la France.
    const region = this.state.saved()?.address?.region;
    if (region) address.region = region;
    this.busy.set(true);
    this.form.disable({ emitEvent: false });
    this.error.set(null);
    try {
      const response = await firstValueFrom(this.api.put(this.context, address));
      if (!this.current(generation)) return;
      this.state.setSaved(response);
      this.state.setDraft(null);
      const changed = Object.entries(address).some(
        ([k, v]) => (response.address?.[k as keyof ShippingAddressInput] ?? '') !== v,
      );
      this.suggestion.set(changed);
      this.next.set(!changed);
      if (!changed) {
        this.continued.emit();
        this.focusSummary();
      }
    } catch (error) {
      if (this.current(generation)) this.error.set(toApiError(error));
    } finally {
      if (this.current(generation)) {
        this.busy.set(false);
        this.form.enable({ emitEvent: false });
      }
    }
  }
  protected reviewCart(): void {
    this.cart.openDrawer();
  }

  protected edit(): void {
    this.editing.emit();
    this.next.set(false);
    this.suggestion.set(false);
    queueMicrotask(() => this.element.nativeElement.querySelector('input')?.focus());
  }
  protected accept(): void {
    this.suggestion.set(false);
    this.next.set(true);
    this.continued.emit();
    this.focusSummary();
  }
  private focusSummary(): void {
    setTimeout(() => {
      if (this.alive)
        this.element.nativeElement.querySelector<HTMLElement>('.adresse-confirmee')?.focus();
    });
  }
  private current(generation: number): boolean {
    return this.alive && generation === this.generation;
  }
}
