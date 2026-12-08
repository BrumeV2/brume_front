import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { GifPopup } from './gif-popup';

describe('GifPopup', () => {
  let fixture: ComponentFixture<GifPopup>;
  const dialogue = (): HTMLDialogElement => fixture.nativeElement.querySelector('dialog');

  function deplacer(ctrlKey = false, clientX = window.innerWidth - 1, clientY = 1): void {
    document.dispatchEvent(new MouseEvent('mousemove', { clientX, clientY, ctrlKey }));
    fixture.detectChanges();
  }

  function controle(repeat = false): void {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control', ctrlKey: true, repeat }));
    fixture.detectChanges();
  }

  beforeAll(() => {
    // jsdom ne gère pas encore l'ouverture modale native.
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close ??= function () {
      this.removeAttribute('open');
      this.dispatchEvent(new Event('close'));
    };
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [GifPopup] });
    fixture = TestBed.createComponent(GifPopup);
    fixture.detectChanges();
  });

  it('ouvre le GIF quand Ctrl est maintenu en entrant dans le coin supérieur droit', () => {
    expect(dialogue().open).toBe(false);
    expect(dialogue().querySelector('img')).toBeNull();

    deplacer(true);

    expect(dialogue().open).toBe(true);
    expect(dialogue().querySelector('img')?.getAttribute('src')).toBe(
      'images/gifs/IbkHyqryMIDxaahoU3Eh.gif',
    );
  });

  it('ouvre aussi la popup si Ctrl est pressé après avoir placé le curseur dans le coin', () => {
    deplacer();
    controle();
    expect(dialogue().open).toBe(true);
  });

  it('ouvre la popup avec Cmd maintenu en entrant dans le coin sur Mac', () => {
    document.dispatchEvent(
      new MouseEvent('mousemove', {
        clientX: window.innerWidth - 1,
        clientY: 1,
        metaKey: true,
      }),
    );
    fixture.detectChanges();
    expect(dialogue().open).toBe(true);
  });

  it('ouvre aussi la popup si Cmd est pressé avec le curseur déjà dans le coin', () => {
    deplacer();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }));
    fixture.detectChanges();
    expect(dialogue().open).toBe(true);
  });

  it('reste fermée si Cmd est pressé avec le curseur ailleurs', () => {
    deplacer(false, 100, 100);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', metaKey: true }));
    fixture.detectChanges();
    expect(dialogue().open).toBe(false);
  });

  it('reste fermée au simple survol du coin, sans Ctrl', () => {
    deplacer();
    expect(dialogue().open).toBe(false);
  });

  it('reste fermée avec Ctrl lorsque le curseur est ailleurs', () => {
    controle();
    deplacer(true, window.innerWidth - 161, 1);
    controle();
    deplacer(true, window.innerWidth - 1, 97);
    controle();
    expect(dialogue().open).toBe(false);
  });

  it('déclenche aussi depuis les actions du menu, à distance du bord exact', () => {
    deplacer(true, window.innerWidth - 120, 60);
    expect(dialogue().open).toBe(true);
  });

  it('ouvre au Ctrl + clic dans le coin même sans mouvement préalable', () => {
    document.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: window.innerWidth - 100,
        clientY: 40,
        ctrlKey: true,
      }),
    );
    fixture.detectChanges();
    expect(dialogue().open).toBe(true);
  });

  it('se referme au clic extérieur mais reste ouverte au clic sur le GIF', () => {
    deplacer(true);
    dialogue().querySelector('img')!.click();
    expect(dialogue().open).toBe(true);

    dialogue().click();
    fixture.detectChanges();
    expect(dialogue().open).toBe(false);
    expect(dialogue().querySelector('img')).toBeNull();

    controle(true);
    expect(dialogue().open).toBe(false);
    deplacer(true);
    expect(dialogue().open).toBe(true);
  });

  it('oublie la position du curseur après une perte de focus ou une sortie de la fenêtre', () => {
    deplacer();
    window.dispatchEvent(new Event('blur'));
    controle();
    expect(dialogue().open).toBe(false);

    deplacer();
    document.dispatchEvent(new MouseEvent('mouseout', { relatedTarget: null }));
    controle();
    expect(dialogue().open).toBe(false);
  });
});
