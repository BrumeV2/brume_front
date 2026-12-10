import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, finalize, of } from 'rxjs';

import {
  ADMIN_PRODUCT_RULES as R,
  LIBELLES_PACKAGING,
  PACKAGINGS,
} from '../../../../core/api/admin-product-rules';
import { AdminProductsService } from '../../../../core/api/admin-products.service';
import { type ApiError, toApiError } from '../../../../core/api/api-error';
import type { IngredientListItem } from '../../../../core/api/api.types';
import type {
  AdminProductApi,
  CaffeineApi,
  CreateProductApi,
  MomentApi,
  PackagingApi,
} from '../../../../core/api/catalogue-api.types';
import { IngredientsService } from '../../../../core/api/ingredients.service';
import { PricePipe } from '../../../../shared/pipes/price-pipe';
import { UiButton } from '../../../../shared/ui/ui-button/ui-button';

const CAFEINES: readonly { valeur: CaffeineApi; libelle: string }[] = [
  { valeur: 'none', libelle: 'Sans caféine' },
  { valeur: 'low', libelle: 'Faible' },
  { valeur: 'medium', libelle: 'Moyenne' },
  { valeur: 'high', libelle: 'Élevée' },
];

const MOMENTS: readonly { valeur: MomentApi; libelle: string }[] = [
  { valeur: 'morning', libelle: 'Matin' },
  { valeur: 'noon', libelle: 'Midi' },
  { valeur: 'snack', libelle: 'Goûter' },
  { valeur: 'evening', libelle: 'Soir' },
];

/** « 12,90 » ou « 12.9 » ou « 12 » : euros, deux décimales au plus. */
const PRIX = /^\d{1,8}([.,]\d{1,2})?$/;
const ENTIER = /^\d{1,10}$/;

type FormatForm = FormGroup<{
  sku: FormControl<string>;
  packaging: FormControl<PackagingApi>;
  quantity: FormControl<string>;
  price: FormControl<string>;
  stock: FormControl<string>;
}>;

/** Champ texte obligatoire : des espaces seuls ne comptent pas. */
function rempli(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() === '' ? { required: true } : null;
}

function longueur(max: number) {
  return (control: AbstractControl<string>): ValidationErrors | null =>
    control.value.trim().length > max ? { maxlength: { max } } : null;
}

function reference(control: AbstractControl<string>): ValidationErrors | null {
  const sku = control.value.trim().toUpperCase();
  if (sku === '') return { required: true };
  return R.sku.test(sku) ? null : { sku: true };
}

function entierEntre(min: number, max: number, facultatif = false) {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    const brut = control.value.trim();
    if (brut === '') return facultatif ? null : { required: true };
    if (!ENTIER.test(brut)) return { entier: true };
    const n = Number(brut);
    return n < min ? { min: { min } } : n > max ? { max: { max } } : null;
  };
}

function prix(control: AbstractControl<string>): ValidationErrors | null {
  const brut = control.value.trim();
  if (brut === '') return { required: true };
  if (!PRIX.test(brut)) return { prix: true };
  return enCentimes(brut) < R.price.min ? { min: { min: R.price.min } } : null;
}

/** Saisie en euros vers les centimes de l'API. Conversion de saisie, pas un calcul de prix. */
function enCentimes(euros: string): number {
  const [entiers = '0', decimales = ''] = euros.trim().replace(',', '.').split('.');
  return Number(entiers) * 100 + Number(decimales.padEnd(2, '0'));
}

/** Références et couples conditionnement + grammage distincts, comme le back l'exige. */
function formatsDistincts(control: AbstractControl): ValidationErrors | null {
  const formats = (control as FormArray<FormatForm>).getRawValue();
  const skus = formats.map((f) => f.sku.trim().toUpperCase()).filter((sku) => sku !== '');
  const couples = formats
    .filter((f) => f.quantity.trim() !== '')
    .map((f) => `${f.packaging}:${Number(f.quantity)}`);
  const erreurs: ValidationErrors = {};
  if (new Set(skus).size !== skus.length) erreurs['uniqueSku'] = true;
  if (new Set(couples).size !== couples.length) erreurs['uniquePackagingQuantity'] = true;
  return Object.keys(erreurs).length === 0 ? null : erreurs;
}

function nombreIngredients(control: AbstractControl<string[]>): ValidationErrors | null {
  const n = control.value.length;
  if (n < R.ingredients.min) return { required: true };
  return n > R.ingredients.max ? { max: { max: R.ingredients.max } } : null;
}

function nouveauFormat(): FormatForm {
  return new FormGroup({
    sku: new FormControl('', { nonNullable: true, validators: reference }),
    packaging: new FormControl<PackagingApi>('bag', { nonNullable: true }),
    quantity: new FormControl('', {
      nonNullable: true,
      validators: entierEntre(R.quantity.min, R.quantity.max),
    }),
    price: new FormControl('', { nonNullable: true, validators: prix }),
    stock: new FormControl('0', {
      nonNullable: true,
      validators: entierEntre(R.stock.min, R.stock.max, true),
    }),
  });
}

/** Messages d'erreur des contraintes, côté front comme côté back. */
function message(erreurs: ValidationErrors | null | undefined): string | null {
  if (!erreurs) return null;
  if (erreurs['required'] || erreurs['isNotEmpty']) return 'Champ obligatoire.';
  if (erreurs['maxlength'] || erreurs['maxLength']) return 'Trop long.';
  if (erreurs['sku'] || erreurs['matches']) {
    return 'De 2 à 40 caractères : lettres, chiffres et tirets.';
  }
  if (erreurs['unique']) return 'Cette référence est déjà utilisée dans le catalogue.';
  if (erreurs['prix']) return 'Un montant en euros, par exemple 12,90.';
  if (erreurs['entier'] || erreurs['isInt']) return 'Un nombre entier.';
  if (erreurs['min']) return 'Valeur trop petite.';
  if (erreurs['max']) return 'Valeur trop grande.';
  if (erreurs['exists']) return 'Un ingrédient choisi n’existe plus. Recharge la page.';
  return 'Valeur refusée.';
}

/**
 * Création d'un produit par un administrateur (US-080).
 *
 * Le formulaire suit le modèle que le back implémente (formats, `typeTea`),
 * pas le modèle cible du contrat : voir `catalogue-api.types.ts`.
 *
 * Garanties côté écran, en plus de celles du back :
 * - un seul envoi à la fois : un double clic ne crée pas deux produits ;
 * - rien ne part tant qu'une règle connue n'est pas respectée ;
 * - un refus du back laisse le formulaire tel quel, erreurs en regard des
 *   champs, et rappelle qu'aucun produit n'a été créé (création atomique).
 */
@Component({
  selector: 'app-product-create',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PricePipe, ReactiveFormsModule, RouterLink, UiButton],
  templateUrl: './product-create.html',
  styleUrl: './product-create.scss',
})
export class ProductCreate {
  private readonly adminProducts = inject(AdminProductsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resume = viewChild<ElementRef<HTMLElement>>('resume');

  protected readonly cafeines = CAFEINES;
  protected readonly moments = MOMENTS;
  protected readonly packagings = PACKAGINGS;
  protected readonly libellesPackaging = LIBELLES_PACKAGING;
  protected readonly regles = R;

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [rempli, longueur(R.name.max)] }),
    description: new FormControl('', {
      nonNullable: true,
      validators: longueur(R.description.max),
    }),
    origin: new FormControl('', { nonNullable: true, validators: longueur(R.origin.max) }),
    typeTea: new FormControl('', { nonNullable: true, validators: longueur(R.typeTea.max) }),
    howMuchCaffeine: new FormControl<CaffeineApi | ''>('', {
      nonNullable: true,
      validators: Validators.required,
    }),
    moment: new FormControl<MomentApi | ''>('', {
      nonNullable: true,
      validators: Validators.required,
    }),
    published: new FormControl(false, { nonNullable: true }),
    ingredientIds: new FormControl<string[]>([], {
      nonNullable: true,
      validators: nombreIngredients,
    }),
    formats: new FormArray<FormatForm>([nouveauFormat()], formatsDistincts),
  });

  protected readonly referentiel = toSignal(
    inject(IngredientsService)
      .all()
      .pipe(catchError(() => of(null))),
    { initialValue: undefined },
  );
  protected readonly filtreIngredients = signal('');
  private readonly choisis = toSignal(this.form.controls.ingredientIds.valueChanges, {
    initialValue: [] as string[],
  });

  protected readonly ingredientsProposes = computed(() => {
    const filtre = sansAccents(this.filtreIngredients().trim());
    const liste = this.referentiel() ?? [];
    return filtre === ''
      ? liste
      : liste.filter((i) =>
          [i.name, ...i.aliases].some((nom) => sansAccents(nom).includes(filtre)),
        );
  });

  protected readonly ingredientsChoisis = computed(() => {
    const ids = this.choisis();
    return (this.referentiel() ?? []).filter((i) => ids.includes(i.id));
  });

  protected readonly image = signal<string | null>(null);
  protected readonly erreurImage = signal<string | null>(null);

  protected readonly soumis = signal(false);
  protected readonly envoi = signal(false);
  protected readonly erreur = signal<ApiError | null>(null);
  private readonly erreursServeur = signal<Readonly<Record<string, readonly string[]>>>({});
  protected readonly cree = signal<AdminProductApi | null>(null);

  constructor() {
    // Une erreur du back porte sur ce qui a été envoyé : toute retouche la rend caduque.
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (Object.keys(this.erreursServeur()).length > 0) this.erreursServeur.set({});
    });
  }

  protected get formats(): FormArray<FormatForm> {
    return this.form.controls.formats;
  }

  /** Message à afficher pour un champ, ou `null`. `chemin` : celui du back (`formats.0.sku`). */
  protected erreurDe(control: AbstractControl, chemin: string): string | null {
    const serveur = this.erreursServeur()[chemin];
    if (serveur?.length) {
      return message(Object.fromEntries(serveur.map((contrainte) => [contrainte, true])));
    }
    return control.invalid && (control.touched || this.soumis()) ? message(control.errors) : null;
  }

  protected erreurFormats(): string | null {
    const serveur = this.erreursServeur()['formats'] ?? [];
    const erreurs = {
      ...this.formats.errors,
      ...Object.fromEntries(serveur.map((c) => [c, true])),
    };
    if (!this.soumis() && serveur.length === 0) return null;
    const messages = [
      erreurs['uniqueSku'] ? 'Deux formats ont la même référence.' : null,
      erreurs['uniquePackagingQuantity']
        ? 'Deux formats ont le même conditionnement et le même grammage.'
        : null,
    ].filter((m) => m !== null);
    return messages.length === 0 ? null : messages.join(' ');
  }

  protected ajouterFormat(): void {
    if (this.formats.length < R.formats.max) this.formats.push(nouveauFormat());
  }

  protected retirerFormat(index: number): void {
    if (this.formats.length > R.formats.min) this.formats.removeAt(index);
  }

  protected basculerIngredient(ingredient: IngredientListItem): void {
    const control = this.form.controls.ingredientIds;
    const ids = control.value;
    control.setValue(
      ids.includes(ingredient.id)
        ? ids.filter((id) => id !== ingredient.id)
        : [...ids, ingredient.id],
    );
    control.markAsTouched();
  }

  protected estChoisi(id: string): boolean {
    return this.choisis().includes(id);
  }

  protected choisirImage(evenement: Event): void {
    const fichier = (evenement.target as HTMLInputElement).files?.[0];
    this.erreurImage.set(null);
    if (!fichier) {
      this.image.set(null);
      return;
    }
    if (!fichier.type.startsWith('image/')) {
      this.image.set(null);
      this.erreurImage.set('Ce fichier n’est pas une image.');
      return;
    }
    if (fichier.size > R.imageMaxBytes) {
      this.image.set(null);
      this.erreurImage.set('Image trop lourde : 2 Mo au plus.');
      return;
    }
    const lecteur = new FileReader();
    lecteur.onload = () =>
      this.image.set(typeof lecteur.result === 'string' ? lecteur.result : null);
    lecteur.readAsDataURL(fichier);
  }

  protected creer(): void {
    if (this.envoi()) return;
    this.soumis.set(true);
    this.erreur.set(null);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.erreurImage() !== null) {
      this.resume()?.nativeElement.focus();
      return;
    }

    this.envoi.set(true);
    this.adminProducts
      .create(this.corps())
      .pipe(
        finalize(() => this.envoi.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (produit) => this.cree.set(produit),
        error: (erreur: unknown) => {
          const apiError = toApiError(erreur);
          this.erreur.set(apiError);
          this.erreursServeur.set(apiError.fieldErrors);
          // Après la mise à jour de la vue, pour que le résumé existe.
          queueMicrotask(() => this.resume()?.nativeElement.focus());
        },
      });
  }

  /** Repart d'un formulaire vide, après une création réussie. */
  protected recommencer(): void {
    this.form.reset();
    this.formats.clear();
    this.formats.push(nouveauFormat());
    this.image.set(null);
    this.filtreIngredients.set('');
    this.soumis.set(false);
    this.erreur.set(null);
    this.cree.set(null);
  }

  protected libelleErreur(erreur: ApiError): string {
    switch (erreur.code) {
      case 'VALIDATION_ERROR':
        return 'Corrige les champs signalés, puis enregistre de nouveau.';
      case 'FORBIDDEN':
        return 'Ton compte n’a pas les droits d’administration.';
      case 'UNAUTHENTICATED':
        return 'Ta session a expiré. Reconnecte-toi.';
      case 'CSRF_INVALID':
        return 'La requête n’a pas pu être vérifiée. Recharge la page.';
      default:
        return erreur.message;
    }
  }

  /** Corps exact de `CreateProductApi` : aucun champ de plus, le back les refuse. */
  private corps(): CreateProductApi {
    const v = this.form.getRawValue();
    return {
      name: v.name.trim(),
      description: v.description.trim() || null,
      origin: v.origin.trim() || null,
      typeTea: v.typeTea.trim() || null,
      image: this.image(),
      howMuchCaffeine: v.howMuchCaffeine as CaffeineApi,
      moment: v.moment as MomentApi,
      published: v.published,
      ingredientIds: v.ingredientIds,
      formats: v.formats.map((f) => ({
        sku: f.sku.trim().toUpperCase(),
        packaging: f.packaging,
        quantity: Number(f.quantity),
        price: enCentimes(f.price),
        stock: f.stock.trim() === '' ? 0 : Number(f.stock),
      })),
    };
  }
}

function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
