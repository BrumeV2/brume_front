import { ChangeDetectionStrategy, Component, ElementRef, viewChild } from '@angular/core';

/** Zone supérieure droite du menu, assez large pour inclure ses actions. */
const LARGEUR_COIN = 160;
const HAUTEUR_COIN = 96;

@Component({
  selector: 'app-gif-popup',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './gif-popup.html',
  styleUrl: './gif-popup.scss',
  host: {
    '(document:mousemove)': 'suivreCurseur($event)',
    '(document:mousedown)': 'suivreCurseur($event)',
    '(document:keydown)': 'surTouche($event)',
    '(document:mouseout)': 'surSortie($event)',
    '(window:blur)': 'oublierCurseur()',
    '(window:resize)': 'oublierCurseur()',
  },
})
export class GifPopup {
  private readonly popup = viewChild.required<ElementRef<HTMLDialogElement>>('popup');
  private curseurDansCoin = false;

  protected suivreCurseur(evenement: MouseEvent): void {
    this.curseurDansCoin =
      evenement.clientX >= window.innerWidth - LARGEUR_COIN &&
      evenement.clientX < window.innerWidth &&
      evenement.clientY >= 0 &&
      evenement.clientY < HAUTEUR_COIN;

    if ((evenement.ctrlKey || evenement.metaKey) && this.curseurDansCoin) this.ouvrir();
  }

  protected surTouche(evenement: KeyboardEvent): void {
    if (
      (evenement.key === 'Control' || evenement.key === 'Meta') &&
      !evenement.repeat &&
      this.curseurDansCoin
    ) {
      this.ouvrir();
    }
  }

  protected surSortie(evenement: MouseEvent): void {
    if (evenement.relatedTarget === null) this.oublierCurseur();
  }

  protected oublierCurseur(): void {
    this.curseurDansCoin = false;
  }

  private ouvrir(): void {
    const dialog = this.popup().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected fermer(): void {
    this.popup().nativeElement.close();
    this.oublierCurseur();
  }

  protected surClic(evenement: MouseEvent): void {
    if (evenement.target === this.popup().nativeElement) this.fermer();
  }
}
