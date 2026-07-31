import { fmt } from '../constants';
import {
  computeBalance,
  withRunningBalances,
  type Movement,
  type MovementType,
} from '../balance';
import type { TresorerieChatContext, TresorerieChatMessage } from '../ai';

export interface TresorerieOptions {
  movements: Movement[];
  onMovementCreate?: (movement: Movement) => void;
  /** IA conversationnelle ou repli local par mot-clé — reçoit l'historique complet (dernier message = la question en cours). */
  askTresorerieAi?: (history: TresorerieChatMessage[], context: TresorerieChatContext) => Promise<string>;
}

type RequiredField = 'amount' | 'label';

/** Échappe le texte libre (saisie utilisateur, réponse IA) avant injection dans innerHTML — évite toute casse XSS. */
function escapeHtml(text: string): string {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

/** Rend le markdown minimal (gras **texte**) des réponses IA — échappe d'abord tout le texte, donc sans risque XSS. */
function renderChatMarkdown(text: string): string {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

const CUSTOM_STYLES_ID = 'tresorerie-custom-styles';

function injectCustomStyles(): void {
  if (document.getElementById(CUSTOM_STYLES_ID)) return;
  const style = document.createElement('style');
  style.id = CUSTOM_STYLES_ID;
  style.textContent = `
    .treso-toolbar { display: flex; justify-content: flex-end; margin-bottom: 10px; }
    .treso-body { display: flex; gap: 16px; align-items: flex-start; }
    /* Le panneau IA réutilise .client-sidebar : largeur 400px, fond papier, transition du design system. */
    .treso-ai-chat-wrap { display: flex; flex-direction: column; max-height: calc(100vh - 64px); }
    .treso-ai-messages { flex: 1 1 auto; min-height: 60px; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 4px 0; }
    .treso-ai-msg { padding: 8px 11px; border-radius: 11px; font-size: 12.5px; line-height: 1.45; white-space: pre-wrap; max-width: 92%; }
    .treso-ai-msg-user { align-self: flex-end; background: var(--clay-bright); color: #fff; }
    .treso-ai-msg-assistant { align-self: flex-start; background: var(--paper-deep); color: var(--ink); }
    .treso-ai-loading { display: flex; gap: 4px; align-items: center; padding: 10px 14px; }
    .treso-ai-loading span { width: 5px; height: 5px; border-radius: 50%; background: var(--ink-muted); animation: tresoAiBounce 1s infinite ease-in-out; }
    .treso-ai-loading span:nth-child(2) { animation-delay: .15s; }
    .treso-ai-loading span:nth-child(3) { animation-delay: .3s; }
    @keyframes tresoAiBounce { 0%, 80%, to { opacity: .3; transform: scale(.8); } 40% { opacity: 1; transform: scale(1); } }
    .treso-ai-error { margin: 0 0 8px; padding: 8px 10px; border-radius: 9px; background: #b23a3324; color: var(--rust); font-size: 11.5px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .treso-ai-retry-btn { border: none; background: var(--rust); color: #fff; border-radius: 7px; padding: 4px 9px; font-size: 11px; cursor: pointer; flex-shrink: 0; }
    .treso-ai-input-row { display: flex; gap: 8px; padding-top: 10px; border-top: 1px solid var(--paper-line); flex-shrink: 0; }
    .treso-ai-input-row textarea { flex: 1; resize: none; border: 1.5px solid var(--paper-line); border-radius: 9px; padding: 7px 9px; font-family: inherit; font-size: 12px; color: var(--ink); }
    .treso-ai-input-row button { flex-shrink: 0; }
  `;
  document.head.appendChild(style);
}

export class Tresorerie {
  private readonly el: HTMLElement;
  private movements: Movement[] = [];
  private onMovementCreate?: (movement: Movement) => void;
  private askTresorerieAi?: (history: TresorerieChatMessage[], context: TresorerieChatContext) => Promise<string>;
  private aiPanelOpen = false;
  private aiMessages: TresorerieChatMessage[] = [];
  private aiLoading = false;
  private aiError: string | null = null;
  private eventsBound = false;

  private draftType: MovementType = 'entree';
  private draftProof: string | null = null;

  constructor(el: HTMLElement) {
    this.el = el;
  }

  render(options: TresorerieOptions): void {
    injectCustomStyles();

    this.movements = options.movements;
    this.onMovementCreate = options.onMovementCreate;
    this.askTresorerieAi = options.askTresorerieAi;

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
        <div class="treso-toolbar">
          <button class="btn-cancel" id="treso-ai-toggle" type="button">🤖 Assistant IA</button>
        </div>
        <div class="treso-body">
          <div style="flex:1; min-width:0;">
            <div class="treso-list" id="treso-list"></div>
          </div>
          <aside class="client-sidebar" id="treso-ai-panel-mount"></aside>
        </div>
        <div id="treso-sheet-mount"></div>
        <div id="treso-viewer-mount"></div>
      </div>
    `;

    this.renderBalance();
    this.renderList();
    this.renderAiPanel();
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

  private renderAiPanel(): void {
    const mount = this.el.querySelector<HTMLElement>('#treso-ai-panel-mount');
    if (!mount) return;

    if (!this.aiPanelOpen) {
      mount.innerHTML = '';
      return;
    }

    const messagesHtml =
      this.aiMessages.length === 0
        ? '<div class="no-results"><span class="mark">Pose une question, ex : "quel est le solde ?"</span></div>'
        : this.aiMessages.map((m) => `<div class="treso-ai-msg treso-ai-msg-${m.role}">${renderChatMarkdown(m.content)}</div>`).join('');

    mount.innerHTML = `
      <div class="treso-ai-chat-wrap">
        <div class="cs-head">
          <div class="avatar">🤖</div>
          <div class="cs-head-info"><h3 class="cs-name">Assistant Trésorerie</h3></div>
          <button type="button" class="cs-close-btn" id="treso-ai-reset" aria-label="Effacer la conversation" title="Effacer la conversation">🗑</button>
          <button type="button" class="cs-close-btn" id="treso-ai-close" aria-label="Fermer">✕</button>
        </div>
        <div class="treso-ai-messages" id="treso-ai-messages">
          ${messagesHtml}
          ${this.aiLoading ? '<div class="treso-ai-msg treso-ai-msg-assistant treso-ai-loading"><span></span><span></span><span></span></div>' : ''}
        </div>
        ${
          this.aiError
            ? `<div class="treso-ai-error">${escapeHtml(this.aiError)}<button type="button" id="treso-ai-retry" class="treso-ai-retry-btn">Réessayer</button></div>`
            : ''
        }
        <div class="treso-ai-input-row">
          <textarea id="treso-ai-input" rows="2" placeholder="Ex : quel est le solde ?" ${this.aiLoading ? 'disabled' : ''}></textarea>
          <button type="button" id="treso-ai-send" class="btn-confirm" ${this.aiLoading ? 'disabled' : ''}>Envoyer</button>
        </div>
      </div>
    `;

    const list = mount.querySelector<HTMLElement>('#treso-ai-messages');
    if (list) list.scrollTop = list.scrollHeight;
  }

  private toggleAiPanel(): void {
    this.aiPanelOpen = !this.aiPanelOpen;
    this.renderAiPanel();
  }

  private closeAiPanel(): void {
    this.aiPanelOpen = false;
    this.renderAiPanel();
  }

  private resetAiConversation(): void {
    this.aiMessages = [];
    this.aiError = null;
    this.renderAiPanel();
  }

  private async sendAiMessage(text: string): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed || this.aiLoading) return;

    if (!this.askTresorerieAi) {
      this.aiError = 'Assistant IA non disponible.';
      this.renderAiPanel();
      return;
    }

    this.aiMessages.push({ role: 'user', content: trimmed });
    const input = this.el.querySelector<HTMLTextAreaElement>('#treso-ai-input');
    if (input) input.value = '';
    await this.runAiRequest();
  }

  private async retryAiMessage(): Promise<void> {
    if (this.aiLoading) return;
    await this.runAiRequest();
  }

  private async runAiRequest(): Promise<void> {
    if (!this.askTresorerieAi) return;

    this.aiError = null;
    this.aiLoading = true;
    this.renderAiPanel();

    try {
      const answer = await this.askTresorerieAi([...this.aiMessages], { movements: this.movements });
      this.aiMessages.push({ role: 'assistant', content: answer });
    } catch {
      this.aiError = "La réponse de l'assistant a échoué — réessaie.";
    } finally {
      this.aiLoading = false;
      this.renderAiPanel();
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

      if (target.closest('#treso-ai-toggle')) {
        this.toggleAiPanel();
        return;
      }

      if (target.closest('#treso-ai-close')) {
        this.closeAiPanel();
        return;
      }

      if (target.closest('#treso-ai-reset')) {
        this.resetAiConversation();
        return;
      }

      if (target.closest('#treso-ai-send')) {
        const input = this.el.querySelector<HTMLTextAreaElement>('#treso-ai-input');
        void this.sendAiMessage(input?.value ?? '');
        return;
      }

      if (target.closest('#treso-ai-retry')) {
        void this.retryAiMessage();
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

    this.el.addEventListener('keydown', (e) => {
      const target = e.target as HTMLElement;
      if (target.id === 'treso-ai-input' && e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        void this.sendAiMessage((target as HTMLTextAreaElement).value);
      }
    });
  }
}
