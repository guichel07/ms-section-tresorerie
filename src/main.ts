      <div class="section-view" id="section-tresorerie" hidden>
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
          <button class="btn-entree" onclick="openTresoSheet('entree')">↓ Nouvelle entrée</button>
          <button class="btn-sortie" onclick="openTresoSheet('sortie')">↑ Nouvelle sortie</button>
        </div>
        <div class="treso-list" id="treso-list"></div>
      </div>
      function openTresoSheet(type){
        draftTresoType = type;
        draftTresoProof = null;
        document.getElementById('treso-amount').value = '';
        document.getElementById('treso-label').value = '';
        document.getElementById('treso-proof-filename').textContent = '';
        document.getElementById('treso-proof-preview').style.display = 'none';
        setTresoType(type);
        document.getElementById('treso-overlay').classList.add('show');
      }
            function renderTresorerie(){
              const balance = computeTresoBalance();
              const balEl = document.getElementById('treso-balance');
              balEl.textContent = fmt(balance);
              balEl.classList.toggle('neg', balance < 0);
              document.getElementById('treso-balance-sub').textContent =
                `${MOVEMENTS.length} mouvement${MOVEMENTS.length > 1 ? 's' : ''} enregistré${MOVEMENTS.length > 1 ? 's' : ''}`;

              const list = document.getElementById('treso-list');
              if (MOVEMENTS.length === 0){
                list.innerHTML = `<div class="empty-state"><span class="mark">Aucun mouvement</span>Enregistre une entrée ou une sortie pour démarrer le suivi</div>`;
                return;
              }
              // Le solde affiché sur chaque ligne est le solde cumulé réel à cet instant :
              // on reconstruit le cumul en partant du mouvement le plus ancien.
              let running = 0;
              const withRunning = [...MOVEMENTS].slice().reverse().map(mv => {
                running += mv.type === 'entree' ? mv.amount : -mv.amount;
                return { ...mv, runningBalance: running };
              }).reverse();

              list.innerHTML = withRunning.map(mv => {
                const when = new Date(mv.date).toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'numeric' }) +
                             ' · ' + new Date(mv.date).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
                return `
                  <div class="treso-row ${mv.type}">
                    <div class="treso-ic">${mv.type === 'entree' ? '↓' : '↑'}</div>
                    <div class="treso-info">
                      <div class="treso-label">${mv.label}</div>
                      <div class="treso-when">${when}</div>
                      <div class="treso-balance-after">Solde après : ${fmt(mv.runningBalance)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div class="treso-amt">${mv.type === 'entree' ? '+' : '−'}${fmt(mv.amount)}</div>
                    </div>
                    ${mv.proofImage
                      ? `<div class="treso-proof-link" onclick="openTresoProofViewer('${mv.id}')"><img src="${mv.proofImage}"></div>`
                      : `<div class="treso-proof-empty">—</div>`}
                  </div>`;
              }).join('');
            }
            function renderTresorerie(){
              const balance = computeTresoBalance();
              const balEl = document.getElementById('treso-balance');
              balEl.textContent = fmt(balance);
              balEl.classList.toggle('neg', balance < 0);
              document.getElementById('treso-balance-sub').textContent =
                `${MOVEMENTS.length} mouvement${MOVEMENTS.length > 1 ? 's' : ''} enregistré${MOVEMENTS.length > 1 ? 's' : ''}`;

              const list = document.getElementById('treso-list');
              if (MOVEMENTS.length === 0){
                list.innerHTML = `<div class="empty-state"><span class="mark">Aucun mouvement</span>Enregistre une entrée ou une sortie pour démarrer le suivi</div>`;
                return;
              }
              // Le solde affiché sur chaque ligne est le solde cumulé réel à cet instant :
              // on reconstruit le cumul en partant du mouvement le plus ancien.
              let running = 0;
              const withRunning = [...MOVEMENTS].slice().reverse().map(mv => {
                running += mv.type === 'entree' ? mv.amount : -mv.amount;
                return { ...mv, runningBalance: running };
              }).reverse();

              list.innerHTML = withRunning.map(mv => {
                const when = new Date(mv.date).toLocaleDateString('fr-FR', { day:'2-digit', month:'2-digit', year:'numeric' }) +
                             ' · ' + new Date(mv.date).toLocaleTimeString('fr-FR', { hour:'2-digit', minute:'2-digit' });
                return `
                  <div class="treso-row ${mv.type}">
                    <div class="treso-ic">${mv.type === 'entree' ? '↓' : '↑'}</div>
                    <div class="treso-info">
                      <div class="treso-label">${mv.label}</div>
                      <div class="treso-when">${when}</div>
                      <div class="treso-balance-after">Solde après : ${fmt(mv.runningBalance)}</div>
                    </div>
                    <div style="text-align:right;">
                      <div class="treso-amt">${mv.type === 'entree' ? '+' : '−'}${fmt(mv.amount)}</div>
                    </div>
                    ${mv.proofImage
                      ? `<div class="treso-proof-link" onclick="openTresoProofViewer('${mv.id}')"><img src="${mv.proofImage}"></div>`
                      : `<div class="treso-proof-empty">—</div>`}
                  </div>`;
              }).join('');
            }
            <!-- ============================= SHEET NOUVEAU MOUVEMENT DE TRÉSORERIE ============================= -->
            <div class="overlay" id="treso-overlay">
              <div class="sheet">
                <div class="sheet-handle"></div>
                <h3 id="treso-sheet-title">Nouvelle entrée</h3>
                <div class="catalog-price" style="margin-bottom:14px;">Chaque mouvement met à jour le solde immédiatement</div>

                <div class="treso-type-toggle" id="treso-type-toggle">
                  <div class="chip active" id="treso-chip-entree" onclick="setTresoType('entree')">↓ Entrée</div>
                  <div class="chip" id="treso-chip-sortie" onclick="setTresoType('sortie')">↑ Sortie</div>
                </div>

                <div class="field"><label>Montant</label><input type="number" id="treso-amount" placeholder="0" min="0"></div>
                <div class="field"><label>Motif / libellé</label><input type="text" id="treso-label" placeholder="Ex : Vente au comptant, achat mission #003…"></div>
                <div class="field" style="margin-bottom:6px;">
                  <label>Justificatif (photo ou scan du reçu, optionnel)</label>
                  <label class="icon-svg-upload" style="margin-top:2px;">
                    📎 Ajouter une photo / un scan
                    <input type="file" accept="image/*" id="treso-proof-file" style="display:none;" onchange="onTresoProofSelected(event)">
                  </label>
                  <div class="icon-svg-filename" id="treso-proof-filename"></div>
                  <img id="treso-proof-preview" class="treso-proof-preview" style="display:none;">
                </div>

                <div class="sheet-actions" style="margin-top:8px;">
                  <button class="btn-cancel" onclick="closeTresoSheet()">Annuler</button>
                  <button class="btn-confirm" onclick="saveMovement()">Enregistrer</button>
                </div>
              </div>
            </div>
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
                      <button class="btn-entree" onclick="openTresoSheet('entree')">↓ Nouvelle entrée</button>
                      <button class="btn-sortie" onclick="openTresoSheet('sortie')">↑ Nouvelle sortie</button>
                    </div>
                    <div class="treso-list" id="treso-list"><div class="empty-state"><span class="mark">Aucun mouvement</span>Enregistre une entrée ou une sortie pour démarrer le suivi</div></div>
                  </div>
