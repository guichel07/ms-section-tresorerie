import { fmt } from '../constants';
import {
  computeBalance,
  withRunningBalances,
  type Movement,
  type MovementType,
} from '../balance';

export interface TresorerieOptions {
  movements: Movement[];
  onMovementCreate?: (movement: Movement) => void;
}

type RequiredField = 'amount' | 'label';

export class Tresorerie {
  private readonly el: HTMLElement;
  private movements: Movement[] = [];
  private onMovementCreate?: (movement: Movement) => void;
  private eventsBound = false;

  private draftType: MovementType = 'entree';
  private draftProof: string | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  render(options: TresorerieOptions): void {
    this.movements = options.movements;
    this.onMovementCreate = options.onMovementCreate;

    this.el.innerHTML = `
      <div class="section-view" id="section-tresorerie">
        <div class="catalog-head">
          <h2>État de Trésorerie</h2>
          <div class="sub">Solde en liquidité, mouvements et justificatifs</div>
        </div>
        <div class="treso-balance-card">
          <div>
            <div class="lab">Solde disponible</div>
            <div class="amt" id="treso-balance">0 F</div>
            <div class="sub" id="treso-balance-sub">0 mouvement enregistré</div>
          </div>
        </div>
        <div class="treso-quick-actions">
          <button class="btn-entree" id="treso-new-entree">↓ Nouvelle entrée</button>
          <button class="btn-sortie" id="treso-new-sortie">↑ Nouvelle sortie</button>
        </div>
        <div class="treso-list" id="treso-list"></div>
        <div id="treso-sheet-mount"></div>
        <div id="treso-viewer-mount"></div>
      </div>
    `;

    this.renderBalance();
    this.renderList();
    this.bindEvents();
  }

  private renderBalance(): void {
    const balance = computeBalance(this.movements);
    const balEl = this.el.querySelector<HTMLElement>('#treso-balance');
    const subEl = this.el.querySelector<HTMLElement>('#treso-balance-sub');

    if (balEl) {
      balEl.textContent = fmt(balance);
      balEl.classList.toggle('neg', balance < 0);
    }
    if (subEl) {
      const count = this.movements.length;
      subEl.textContent = `${count} mouvement${count > 1 ? 's' : ''} enregistré${count > 1 ? 's' : ''}`;
    }
  }

  private renderList(): void {
    const list = this.el.querySelector<HTMLElement>('#treso-list');
    if (!list) return;

    if (this.movements.length === 0) {
      list.innerHTML = `<div class="empty-state"><span class="mark">Aucun mouvement</span>Enregistre une entrée ou une sortie pour démarrer le suivi</div>`;
      return;
    }

    const withRunning = withRunningBalances(this.movements);

    list.innerHTML = withRunning
      .map((mv) => {
        const when = this.formatWhen(mv.date);

        return `
          <div class="treso-row ${mv.type}" data-movement-view="${mv.id}" style="cursor:pointer;">
            <div class="treso-ic">${mv.type === 'entree' ? '↓' : '↑'}</div>
            <div class="treso-info">
              <div class="treso-label">${mv.label}</div>
              <div class="treso-when">${when}</div>
              <div class="treso-balance-after">Solde après : ${fmt(mv.runningBalance)}</div>
            </div>
            <div style="text-align:right;">
              <div class="treso-amt">${mv.type === 'entree' ? '+' : '−'}${fmt(mv.amount)}</div>
            </div>
            ${
              mv.proofImage
                ? `<div class="treso-proof-link"><img src="${mv.proofImage}"></div>`
                : `<div class="treso-proof-empty">—</div>`
            }
          </div>
        `;
      })
      .join('');
  }

  private openSheet(type: MovementType): void {
    const mount = this.el.querySelector<HTMLElement>('#treso-sheet-mount');
    if (!mount) return;

    this.draftType = type;
    this.draftProof = null;

    mount.innerHTML = `
      <div class="overlay show" id="treso-sheet-overlay">
        <div class="sheet">
          <div class="sheet-handle"></div>
          <h3 id="treso-sheet-title">${type === 'entree' ? 'Nouvelle entrée' : 'Nouvelle sortie'}</h3>
          <div class="catalog-price" style="margin-bottom:14px;">Chaque mouvement met à jour le solde immédiatement</div>

          <div class="treso-type-toggle" id="treso-type-toggle">
            <div class="chip ${type === 'entree' ? 'active' : ''}" data-treso-type="entree">↓ Entrée</div>
            <div class="chip ${type === 'sortie' ? 'active' : ''}" data-treso-type="sortie">↑ Sortie</div>
          </div>

          <div class="field" id="field-amount">
            <label>Montant</label>
            <input type="number" id="treso-amount" placeholder="0" min="0">
            <div class="field-msg" id="err-amount" style="display:none; font-size:9px; color:var(--rust); font-weight:600; margin-top:4px;"></div>
          </div>
          <div class="field" id="field-label">
            <label>Motif / libellé</label>
            <input type="text" id="treso-label" placeholder="Ex : Vente au comptant, achat mission #003…">
            <div class="field-msg" id="err-label" style="display:none; font-size:9px; color:var(--rust); font-weight:600; margin-top:4px;"></div>
          </div>
          <div class="field" style="margin-bottom:6px;">
            <label>Justificatif (photo ou scan du reçu, optionnel)</label>
            <label class="icon-svg-upload" style="margin-top:2px;">
              📎 Ajouter une photo / un scan
              <input type="file" accept="image/*" id="treso-proof-file" style="display:none;">
            </label>
            <div class="icon-svg-filename" id="treso-proof-filename"></div>
            <img id="treso-proof-preview" class="treso-proof-preview" style="display:none;">
          </div>

          <div class="sheet-actions" style="margin-top:8px;">
            <button class="btn-cancel" id="treso-sheet-cancel">Annuler</button>
            <button class="btn-confirm" id="treso-sheet-confirm">Enregistrer</button>
          </div>
        </div>
      </div>
    `;
  }

  private closeSheet(): void {
    const mount = this.el.querySelector<HTMLElement>('#treso-sheet-mount');
    if (mount) mount.innerHTML = '';
  }

  private setDraftType(mount: HTMLElement, type: MovementType): void {
    this.draftType = type;
    mount
      .querySelectorAll<HTMLElement>('[data-treso-type]')
      .forEach((chip) =>
        chip.classList.toggle('active', chip.dataset.tresoType === type)
      );
    const title = mount.querySelector<HTMLElement>('#treso-sheet-title');
    if (title) {
      title.textContent =
        type === 'entree' ? 'Nouvelle entrée' : 'Nouvelle sortie';
    }
  }

  private handleProofFile(mount: HTMLElement, file: File | undefined): void {
    const filenameEl = mount.querySelector<HTMLElement>(
      '#treso-proof-filename'
    );
    const previewEl = mount.querySelector<HTMLImageElement>(
      '#treso-proof-preview'
    );

    if (!file) {
      this.draftProof = null;
      if (filenameEl) filenameEl.textContent = '';
      if (previewEl) previewEl.style.display = 'none';
      return;
    }

    if (filenameEl) filenameEl.textContent = file.name;

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : null;
      this.draftProof = result;
      if (previewEl && result) {
        previewEl.src = result;
        previewEl.style.display = 'block';
      }
    };
    reader.readAsDataURL(file);
  }

  private openProofViewer(id: string): void {
    const mount = this.el.querySelector<HTMLElement>('#treso-viewer-mount');
    const movement = this.movements.find((m) => m.id === id);
    if (!mount || !movement) return;

    const sign = movement.type === 'entree' ? '+' : '−';
    const photoOrEmpty = movement.proofImage
      ? `<img src="${movement.proofImage}" style="width:100%; border-radius:12px;">`
      : `<div class="empty-state"><span class="mark">Aucun justificatif</span>Aucune photo n'a été jointe à ce mouvement</div>`;
    const downloadLink = movement.proofImage
      ? `<a class="btn-confirm" id="treso-viewer-download" href="${movement.proofImage}" download="justificatif-${movement.id}.png" style="text-align:center; text-decoration:none;">Télécharger</a>`
      : '';

    mount.innerHTML = `
      <div class="overlay show" id="treso-viewer-overlay">
        <div class="sheet">
          <div class="sheet-handle"></div>
          <h3>${movement.label}</h3>
          <div class="catalog-price" style="margin-bottom:14px;">${sign}${fmt(movement.amount)} · ${this.formatWhen(movement.date)}</div>
          ${photoOrEmpty}
          <div class="sheet-actions" style="margin-top:14px;">
            <button class="btn-cancel" id="treso-viewer-close">Fermer</button>
            ${downloadLink}
          </div>
        </div>
      </div>
    `;
  }

  private formatWhen(date: string): string {
    return (
      new Date(date).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }) +
      ' · ' +
      new Date(date).toLocaleTimeString('fr-FR', {
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  }

  private closeProofViewer(): void {
    const mount = this.el.querySelector<HTMLElement>('#treso-viewer-mount');
    if (mount) mount.innerHTML = '';
  }

  private setFieldError(
    mount: HTMLElement,
    field: RequiredField,
    message: string
  ): void {
    const wrap = mount.querySelector<HTMLElement>(`#field-${field}`);
    const msg = mount.querySelector<HTMLElement>(`#err-${field}`);
    if (wrap) wrap.style.borderColor = 'var(--rust)';
    if (msg) {
      msg.textContent = message;
      msg.style.display = 'block';
    }
  }

  private clearFieldError(mount: HTMLElement, field: RequiredField): void {
    const wrap = mount.querySelector<HTMLElement>(`#field-${field}`);
    const msg = mount.querySelector<HTMLElement>(`#err-${field}`);
    if (wrap) wrap.style.borderColor = '';
    if (msg) {
      msg.textContent = '';
      msg.style.display = 'none';
    }
  }

  private saveMovement(mount: HTMLElement): void {
    const amount =
      Number(mount.querySelector<HTMLInputElement>('#treso-amount')?.value) ||
      0;
    const label =
      mount.querySelector<HTMLInputElement>('#treso-label')?.value.trim() ?? '';

    let hasError = false;

    if (amount <= 0) {
      this.setFieldError(mount, 'amount', 'Le montant doit être supérieur à 0');
      hasError = true;
    } else {
      this.clearFieldError(mount, 'amount');
    }

    if (!label) {
      this.setFieldError(mount, 'label', 'Le motif est obligatoire');
      hasError = true;
    } else {
      this.clearFieldError(mount, 'label');
    }

    if (hasError) return;

    const movement: Movement = {
      id: `mv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type: this.draftType,
      amount,
      label,
      date: new Date().toISOString(),
      proofImage: this.draftProof ?? undefined,
    };

    this.movements = [movement, ...this.movements];
    this.closeSheet();
    this.renderBalance();
    this.renderList();
    this.onMovementCreate?.(movement);
  }

  private bindEvents(): void {
    if (this.eventsBound) return;
    this.eventsBound = true;

    // Délégation d'événements : un seul listener posé une fois sur le point de montage.
    this.el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      if (target.closest('#treso-new-entree')) {
        this.openSheet('entree');
        return;
      }

      if (target.closest('#treso-new-sortie')) {
        this.openSheet('sortie');
        return;
      }

      const sheetMount =
        this.el.querySelector<HTMLElement>('#treso-sheet-mount');

      if (target.closest('#treso-sheet-cancel')) {
        this.closeSheet();
        return;
      }

      if (target.closest('#treso-sheet-confirm')) {
        if (sheetMount) this.saveMovement(sheetMount);
        return;
      }

      if (target.id === 'treso-sheet-overlay') {
        this.closeSheet();
        return;
      }

      const typeChip = target.closest<HTMLElement>('[data-treso-type]');
      if (typeChip && sheetMount) {
        const type = typeChip.dataset.tresoType as MovementType;
        this.setDraftType(sheetMount, type);
        return;
      }

      const movementRow = target.closest<HTMLElement>('[data-movement-view]');
      if (movementRow) {
        const id = movementRow.dataset.movementView;
        if (id) this.openProofViewer(id);
        return;
      }

      if (target.closest('#treso-viewer-close')) {
        this.closeProofViewer();
        return;
      }

      if (target.id === 'treso-viewer-overlay') {
        this.closeProofViewer();
      }
    });

    this.el.addEventListener('input', (e) => {
      const target = e.target as HTMLInputElement;
      const mount = this.el.querySelector<HTMLElement>('#treso-sheet-mount');
      if (!mount) return;

      if (target.id === 'treso-amount') {
        this.clearFieldError(mount, 'amount');
      } else if (target.id === 'treso-label') {
        this.clearFieldError(mount, 'label');
      }
    });

    this.el.addEventListener('change', (e) => {
      const target = e.target as HTMLInputElement;
      if (target.id !== 'treso-proof-file') return;
      const mount = this.el.querySelector<HTMLElement>('#treso-sheet-mount');
      if (mount) this.handleProofFile(mount, target.files?.[0]);
    });
  }
}
