import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tresorerie } from './index';
import type { Movement } from '../balance';

function makeMovements(): Movement[] {
  return [
    {
      id: '2',
      type: 'sortie',
      amount: 2000,
      label: 'Achat mission #003',
      date: '2026-07-02T10:00:00.000Z',
    },
    {
      id: '1',
      type: 'entree',
      amount: 10000,
      label: 'Apport initial',
      date: '2026-07-01T10:00:00.000Z',
      proofImage: 'data:image/png;base64,AAAA',
    },
  ];
}

class FakeFileReader {
  onload: (() => void) | null = null;
  result: string | ArrayBuffer | null = null;

  readAsDataURL(): void {
    this.result = 'data:image/png;base64,ZZZZ';
    this.onload?.();
  }
}

describe('Tresorerie', () => {
  let root: HTMLElement;
  let movements: Movement[];

  beforeEach(() => {
    root = document.createElement('div');
    movements = makeMovements();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders the balance and the movement count', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    expect(root.querySelector('#treso-balance')?.textContent).toBe('8 000 F');
    expect(root.querySelector('#treso-balance-sub')?.textContent).toBe(
      '2 mouvements enregistrés'
    );
  });

  it('flags a negative balance', () => {
    const view = new Tresorerie(root);
    view.render({
      movements: [
        { id: '1', type: 'sortie', amount: 500, label: 'Achat', date: '' },
      ],
    });

    const balEl = root.querySelector<HTMLElement>('#treso-balance')!;
    expect(balEl.classList.contains('neg')).toBe(true);
  });

  it('shows an empty state when there are no movements', () => {
    const view = new Tresorerie(root);
    view.render({ movements: [] });

    expect(root.querySelector('#treso-list')?.textContent).toContain(
      'Aucun mouvement'
    );
  });

  it('renders each movement with its running balance and sign', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    const rows = root.querySelectorAll('.treso-row');
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector('.treso-amt')?.textContent).toBe('−2 000 F');
    expect(rows[0].querySelector('.treso-balance-after')?.textContent).toBe(
      'Solde après : 8 000 F'
    );
    expect(rows[1].querySelector('.treso-amt')?.textContent).toBe('+10 000 F');
  });

  it('shows a proof link only for movements with a photo', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    const rows = root.querySelectorAll('.treso-row');
    expect(rows[0].querySelector('.treso-proof-empty')).not.toBeNull();
    expect(rows[1].querySelector('.treso-proof-link')).not.toBeNull();
  });

  it('opens the ticket with the reason, amount, photo and a download link when clicking a movement with a photo', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    root.querySelector<HTMLElement>('[data-movement-view="1"]')!.click();

    expect(root.querySelector('#treso-viewer-overlay.show')).not.toBeNull();
    expect(root.querySelector('#treso-viewer-overlay h3')?.textContent).toBe(
      'Apport initial'
    );
    expect(
      root.querySelector('#treso-viewer-overlay .catalog-price')?.textContent
    ).toContain('+10 000 F');
    expect(
      root.querySelector<HTMLImageElement>('#treso-viewer-overlay img')?.src
    ).toContain('data:image/png');

    const downloadLink = root.querySelector<HTMLAnchorElement>(
      '#treso-viewer-download'
    )!;
    expect(downloadLink.getAttribute('href')).toContain('data:image/png');
    expect(downloadLink.getAttribute('download')).toBe('justificatif-1.png');

    root.querySelector<HTMLElement>('#treso-viewer-close')!.click();
    expect(root.querySelector('#treso-viewer-overlay')).toBeNull();
  });

  it('opens the ticket showing the reason but no photo/download when the movement has none', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    root.querySelector<HTMLElement>('[data-movement-view="2"]')!.click();

    expect(root.querySelector('#treso-viewer-overlay h3')?.textContent).toBe(
      'Achat mission #003'
    );
    expect(
      root.querySelector('#treso-viewer-overlay .catalog-price')?.textContent
    ).toContain('−2 000 F');
    expect(root.querySelector('#treso-viewer-overlay img')).toBeNull();
    expect(root.querySelector('#treso-viewer-overlay')?.textContent).toContain(
      'Aucun justificatif'
    );
    expect(root.querySelector('#treso-viewer-download')).toBeNull();
  });

  it('opens the sheet pre-set to "entrée" or "sortie" depending on which button was clicked', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    root.querySelector<HTMLElement>('#treso-new-sortie')!.click();

    expect(root.querySelector('#treso-sheet-overlay.show')).not.toBeNull();
    expect(root.querySelector('#treso-sheet-title')?.textContent).toBe(
      'Nouvelle sortie'
    );
    expect(
      root
        .querySelector('[data-treso-type="sortie"]')
        ?.classList.contains('active')
    ).toBe(true);
  });

  it('lets the user switch between entrée and sortie inside the sheet', () => {
    const view = new Tresorerie(root);
    view.render({ movements });

    root.querySelector<HTMLElement>('#treso-new-entree')!.click();
    root.querySelector<HTMLElement>('[data-treso-type="sortie"]')!.click();

    expect(root.querySelector('#treso-sheet-title')?.textContent).toBe(
      'Nouvelle sortie'
    );
    expect(
      root
        .querySelector('[data-treso-type="entree"]')
        ?.classList.contains('active')
    ).toBe(false);
  });

  it('requires a positive amount and a label before saving', () => {
    const onMovementCreate = vi.fn();
    const view = new Tresorerie(root);
    view.render({ movements, onMovementCreate });

    root.querySelector<HTMLElement>('#treso-new-entree')!.click();
    root.querySelector<HTMLElement>('#treso-sheet-confirm')!.click();

    expect(onMovementCreate).not.toHaveBeenCalled();
    expect(root.querySelector('#err-amount')?.textContent).toContain(
      'supérieur'
    );
    expect(root.querySelector('#err-label')?.textContent).toContain(
      'obligatoire'
    );
  });

  it('creates a new movement and updates the balance', () => {
    const onMovementCreate = vi.fn();
    const view = new Tresorerie(root);
    view.render({ movements, onMovementCreate });

    root.querySelector<HTMLElement>('#treso-new-entree')!.click();
    root.querySelector<HTMLInputElement>('#treso-amount')!.value = '3000';
    root.querySelector<HTMLInputElement>('#treso-label')!.value =
      'Vente comptant';
    root.querySelector<HTMLElement>('#treso-sheet-confirm')!.click();

    expect(root.querySelector('#treso-sheet-overlay')).toBeNull();
    expect(onMovementCreate).toHaveBeenCalledTimes(1);
    const created = onMovementCreate.mock.calls[0][0] as Movement;
    expect(created.type).toBe('entree');
    expect(created.amount).toBe(3000);
    expect(created.label).toBe('Vente comptant');

    expect(root.querySelector('#treso-balance')?.textContent).toBe('11 000 F');
    expect(root.querySelectorAll('.treso-row')).toHaveLength(3);
  });

  it('attaches the uploaded proof photo to the new movement', () => {
    vi.stubGlobal('FileReader', FakeFileReader);

    const onMovementCreate = vi.fn();
    const view = new Tresorerie(root);
    view.render({ movements, onMovementCreate });

    root.querySelector<HTMLElement>('#treso-new-sortie')!.click();

    const file = new File(['data'], 'recu.png', { type: 'image/png' });
    const input = root.querySelector<HTMLInputElement>('#treso-proof-file')!;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change', { bubbles: true }));

    expect(root.querySelector('#treso-proof-filename')?.textContent).toBe(
      'recu.png'
    );
    expect(
      root.querySelector<HTMLImageElement>('#treso-proof-preview')?.style
        .display
    ).toBe('block');

    root.querySelector<HTMLInputElement>('#treso-amount')!.value = '1500';
    root.querySelector<HTMLInputElement>('#treso-label')!.value = 'Fournitures';
    root.querySelector<HTMLElement>('#treso-sheet-confirm')!.click();

    const created = onMovementCreate.mock.calls[0][0] as Movement;
    expect(created.proofImage).toBe('data:image/png;base64,ZZZZ');
  });

  it('closes the sheet without creating a movement on "Annuler"', () => {
    const onMovementCreate = vi.fn();
    const view = new Tresorerie(root);
    view.render({ movements, onMovementCreate });

    root.querySelector<HTMLElement>('#treso-new-entree')!.click();
    root.querySelector<HTMLElement>('#treso-sheet-cancel')!.click();

    expect(root.querySelector('#treso-sheet-overlay')).toBeNull();
    expect(onMovementCreate).not.toHaveBeenCalled();
  });
});
