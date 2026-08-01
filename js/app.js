/* ==========================================================================
   AARADHYA INVENTORY TOOL - MAIN APPLICATION CONTROLLER
   ========================================================================== */

document.addEventListener('DOMContentLoaded', async () => {
  // Initialize Database
  await window.inventoryDB.init();

  // App State
  const state = {
    currentView: 'home',
    activeFlow: null, // 'ENTRY' or 'EXIT'
    selectedProduct: null, // Product object currently being modified
    stepperVal: 1,
    scannerMode: 'BARCODE'
  };

  /* ------------------- AUDIO & HAPTIC FEEDBACK ------------------- */
  function playSound(type) {
    try {
      const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);

      if (type === 'success') {
        osc.frequency.setValueAtTime(587.33, audioCtx.currentTime); // D5
        osc.frequency.setValueAtTime(880, audioCtx.currentTime + 0.1); // A5
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.25);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.25);
      } else if (type === 'beep') {
        osc.frequency.setValueAtTime(800, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.2, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.08);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.08);
      } else if (type === 'error') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.3, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.3);
      }
    } catch (e) {
      // Audio context audio not allowed without user gesture
    }

    if (navigator.vibrate) {
      navigator.vibrate(type === 'success' ? [40, 30, 60] : 40);
    }
  }

  function showToast(msg, icon = '✅') {
    const toast = document.getElementById('toast');
    if (!toast) return;
    toast.querySelector('.toast-icon').innerText = icon;
    toast.querySelector('.toast-msg').innerText = msg;
    toast.classList.add('show');
    setTimeout(() => {
      toast.classList.remove('show');
    }, 2800);
  }

  /* ------------------- NAVIGATION & VIEWS ------------------- */
  function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

    const targetView = document.getElementById(`view-${viewName}`);
    if (targetView) targetView.classList.add('active');

    const activeNav = document.querySelector(`.nav-item[data-view="${viewName}"]`);
    if (activeNav) activeNav.classList.add('active');

    // Trigger view-specific data refresh
    if (viewName === 'home') renderDashboardStats();
    if (viewName === 'products') renderProductsList();
    if (viewName === 'history') renderHistoryLogs();
  }

  // Nav Item Clicks
  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.addEventListener('click', () => {
      playSound('beep');
      switchView(btn.dataset.view);
    });
  });

  /* ------------------- DASHBOARD STATS ------------------- */
  async function renderDashboardStats() {
    const products = await window.inventoryDB.getAllProducts();
    const transactions = await window.inventoryDB.getAllTransactions();

    const totalStock = products.reduce((acc, p) => acc + (Number(p.quantity) || 0), 0);
    
    // Count today's transactions
    const todayStr = new Date().toDateString();
    const todayTx = transactions.filter(t => new Date(t.timestamp).toDateString() === todayStr);

    const todayEntry = todayTx.filter(t => t.type === 'ENTRY').reduce((acc, t) => acc + t.quantity, 0);
    const todayExit = todayTx.filter(t => t.type === 'EXIT').reduce((acc, t) => acc + t.quantity, 0);

    document.getElementById('stat-total-products').innerText = products.length;
    document.getElementById('stat-total-stock').innerText = totalStock;
    document.getElementById('stat-today-entry').innerText = `+${todayEntry}`;
    document.getElementById('stat-today-exit').innerText = `-${todayExit}`;
  }

  /* ------------------- STEPPER LOGIC ------------------- */
  function setStepperValue(val) {
    state.stepperVal = Math.max(1, parseInt(val) || 1);
    const stepperInput = document.getElementById('stepper-input');
    if (stepperInput) stepperInput.value = state.stepperVal;
  }

  document.getElementById('btn-stepper-minus')?.addEventListener('click', () => {
    playSound('beep');
    setStepperValue(state.stepperVal - 1);
  });

  document.getElementById('btn-stepper-plus')?.addEventListener('click', () => {
    playSound('beep');
    setStepperValue(state.stepperVal + 1);
  });

  document.getElementById('stepper-input')?.addEventListener('input', (e) => {
    setStepperValue(e.target.value);
  });

  /* ------------------- SCANNER WORKFLOW ------------------- */

  // 1. ENTRY BUTTON CLICK
  document.getElementById('btn-home-entry')?.addEventListener('click', () => {
    playSound('beep');
    state.activeFlow = 'ENTRY';
    openScannerFlow();
  });

  // 2. EXIT BUTTON CLICK
  document.getElementById('btn-home-exit')?.addEventListener('click', () => {
    playSound('beep');
    state.activeFlow = 'EXIT';
    openScannerFlow();
  });

  function openScannerFlow() {
    window.scannerManager.openScanner(state.activeFlow, handleScanResult);
  }

  // Scanner Close Button
  document.getElementById('btn-close-scanner')?.addEventListener('click', () => {
    playSound('beep');
    window.scannerManager.closeScanner();
  });

  // Manual Article Submit Button inside Scanner Modal
  document.getElementById('btn-submit-manual-code')?.addEventListener('click', () => {
    const input = document.getElementById('manual-article-input');
    if (input && input.value.trim()) {
      playSound('beep');
      window.scannerManager.triggerManualLookup(input.value.trim());
      input.value = '';
    }
  });

  // AI Vision Recognition Trigger inside Scanner Modal
  document.getElementById('btn-ai-scan-photo')?.addEventListener('click', async () => {
    playSound('beep');
    showToast('AI Scanning product...', '🤖');
    
    const snapshotBase64 = window.scannerManager.captureSnapshot();
    const knownProducts = await window.inventoryDB.getAllProducts();

    const aiResult = await window.aiVisionEngine.identifyProductImage(snapshotBase64, knownProducts);

    window.scannerManager.closeScanner();

    if (aiResult && aiResult.detected && aiResult.articleNo) {
      showToast(`AI Detected: ${aiResult.name}`, '✨');
      handleScanResult({ type: 'AI', articleNo: aiResult.articleNo });
    } else if (aiResult && !aiResult.detected) {
      // First-time product proposal by AI
      showFirstTimeProductForm(aiResult.suggestedArticleNo, aiResult.suggestedName, snapshotBase64);
    } else {
      showToast('Could not identify item automatically', '⚠️');
    }
  });

  /* ------------------- HANDLE SCAN RESULT ------------------- */
  async function handleScanResult(result) {
    const articleNo = result.articleNo;
    const product = await window.inventoryDB.getProductByArticle(articleNo);

    if (product) {
      // Existing product found -> Proceed to quantity confirmation screen
      showExistingProductFlow(product);
    } else {
      if (state.activeFlow === 'EXIT') {
        playSound('error');
        showToast(`Article #${articleNo} not found in inventory!`, '❌');
        switchView('home');
      } else {
        // ENTRY flow for new article -> Show Registration Form
        showFirstTimeProductForm(articleNo);
      }
    }
  }

  /* ------------------- EXISTING PRODUCT FLOW ------------------- */
  function showExistingProductFlow(product) {
    state.selectedProduct = product;
    setStepperValue(state.activeFlow === 'ENTRY' ? 50 : 1);

    document.getElementById('flow-title').innerText = state.activeFlow === 'ENTRY' ? '📥 Stock Entry' : '📤 Stock Exit';
    
    const badge = document.getElementById('flow-badge');
    badge.innerText = state.activeFlow === 'ENTRY' ? 'EXISTING PRODUCT - INCOMING' : 'EXISTING PRODUCT - OUTGOING';
    badge.className = `flow-header-badge ${state.activeFlow.toLowerCase()}`;

    // Fill Product Info
    document.getElementById('flow-prod-img').innerText = product.image || '📦';
    document.getElementById('flow-prod-name').innerText = product.name;
    document.getElementById('flow-prod-article').innerText = `Article: #${product.articleNo}`;
    document.getElementById('flow-prod-stock').innerText = product.quantity;

    // Configure Primary Action Button
    const saveBtn = document.getElementById('btn-flow-save');
    saveBtn.innerText = state.activeFlow === 'ENTRY' ? '💾 SAVE ENTRY' : '🔄 UPDATE EXIT';
    saveBtn.className = `btn-primary-action ${state.activeFlow === 'ENTRY' ? 'entry-save' : 'exit-save'}`;

    // Hide registration form, show existing product flow container
    document.getElementById('existing-product-box').classList.remove('hidden');
    document.getElementById('new-product-box').classList.add('hidden');

    switchView('flow');
  }

  /* ------------------- FIRST TIME PRODUCT REGISTRATION ------------------- */
  function showFirstTimeProductForm(articleNo = '', suggestedName = '', snapshot = '') {
    state.selectedProduct = null;
    state.activeFlow = 'ENTRY';
    setStepperValue(50);

    document.getElementById('flow-title').innerText = '📥 New Product Registration';
    const badge = document.getElementById('flow-badge');
    badge.innerText = 'FIRST TIME PRODUCT DETECTED';
    badge.className = 'flow-header-badge entry';

    // Prefill form
    document.getElementById('new-prod-article').value = articleNo || Math.floor(100000 + Math.random() * 900000);
    document.getElementById('new-prod-name').value = suggestedName || '';
    document.getElementById('new-prod-photo-preview').innerText = snapshot ? '📷' : '📦';

    document.getElementById('existing-product-box').classList.add('hidden');
    document.getElementById('new-product-box').classList.remove('hidden');

    switchView('flow');
  }

  /* ------------------- SAVE / UPDATE ACTION EXECUTOR ------------------- */

  // Save Existing Product Action
  document.getElementById('btn-flow-save')?.addEventListener('click', async () => {
    if (!state.selectedProduct) return;

    const deltaQty = state.activeFlow === 'ENTRY' ? state.stepperVal : -state.stepperVal;

    // Check exit stock limit warning
    if (state.activeFlow === 'EXIT' && state.stepperVal > state.selectedProduct.quantity) {
      playSound('error');
      if (!confirm(`Warning: Pieces going out (${state.stepperVal}) is higher than current stock (${state.selectedProduct.quantity}). Continue?`)) {
        return;
      }
    }

    try {
      const { product, previousStock, newStock } = await window.inventoryDB.updateStock(
        state.selectedProduct.id,
        deltaQty
      );

      // Record Audit Transaction
      await window.inventoryDB.recordTransaction({
        productId: product.id,
        productName: product.name,
        articleNo: product.articleNo,
        type: state.activeFlow,
        quantity: state.stepperVal,
        previousStock,
        newStock
      });

      playSound('success');
      showToast(
        state.activeFlow === 'ENTRY' 
          ? `+${state.stepperVal} ${product.name} saved! (New Stock: ${newStock})`
          : `-${state.stepperVal} ${product.name} updated! (Stock: ${newStock})`
      );

      switchView('home');
    } catch (err) {
      playSound('error');
      showToast('Error updating stock: ' + err.message, '❌');
    }
  });

  // Next Button -> Save & Immediate Next Scan
  document.getElementById('btn-flow-next')?.addEventListener('click', async () => {
    document.getElementById('btn-flow-save').click();
    setTimeout(() => {
      openScannerFlow();
    }, 400);
  });

  // Save New First-Time Product Action
  document.getElementById('btn-save-new-product')?.addEventListener('click', async () => {
    const nameInput = document.getElementById('new-prod-name');
    const articleInput = document.getElementById('new-prod-article');

    if (!nameInput.value.trim() || !articleInput.value.trim()) {
      playSound('error');
      showToast('Please enter Product Name and Article No', '⚠️');
      return;
    }

    const newProd = {
      articleNo: articleInput.value.trim(),
      name: nameInput.value.trim(),
      category: 'General',
      quantity: state.stepperVal,
      minStock: 10,
      image: '📦'
    };

    try {
      const savedProd = await window.inventoryDB.saveProduct(newProd);

      await window.inventoryDB.recordTransaction({
        productId: savedProd.id,
        productName: savedProd.name,
        articleNo: savedProd.articleNo,
        type: 'ENTRY',
        quantity: state.stepperVal,
        previousStock: 0,
        newStock: state.stepperVal
      });

      playSound('success');
      showToast(`Registered "${savedProd.name}" with initial stock ${state.stepperVal}!`);
      switchView('home');
    } catch (err) {
      playSound('error');
      showToast('Failed to save product: ' + err.message, '❌');
    }
  });

  /* ------------------- PRODUCTS CATALOG RENDERER ------------------- */
  async function renderProductsList(searchQuery = '') {
    const listEl = document.getElementById('products-list-container');
    if (!listEl) return;

    const products = await window.inventoryDB.getAllProducts();
    const query = searchQuery.toLowerCase().trim();

    const filtered = products.filter(p => 
      p.name.toLowerCase().includes(query) || 
      p.articleNo.toLowerCase().includes(query)
    );

    if (filtered.length === 0) {
      listEl.innerHTML = `
        <div class="text-center" style="padding: 40px 20px; color: var(--text-muted);">
          <div style="font-size: 42px; margin-bottom: 8px;">🔍</div>
          <p>No products found matching "${query}"</p>
        </div>
      `;
      return;
    }

    listEl.innerHTML = filtered.map(p => {
      let badgeClass = 'high';
      if (p.quantity <= 0) badgeClass = 'zero';
      else if (p.quantity <= (p.minStock || 10)) badgeClass = 'low';

      return `
        <div class="product-card-item">
          <div class="product-img-thumb">${p.image || '📦'}</div>
          <div class="flex-1">
            <div style="font-weight: 700; font-size: 1.05rem;">${p.name}</div>
            <div style="font-size: 0.8rem; color: var(--text-muted); font-family: monospace;">Article #${p.articleNo}</div>
          </div>
          <div class="text-center">
            <div class="stock-badge ${badgeClass}">Stock: ${p.quantity}</div>
          </div>
        </div>
      `;
    }).join('');
  }

  // Product Search Input Listener
  document.getElementById('search-products-input')?.addEventListener('input', (e) => {
    renderProductsList(e.target.value);
  });

  /* ------------------- HISTORY LOGS RENDERER ------------------- */
  async function renderHistoryLogs() {
    const container = document.getElementById('history-logs-container');
    if (!container) return;

    const transactions = await window.inventoryDB.getAllTransactions();

    if (transactions.length === 0) {
      container.innerHTML = `
        <div class="text-center" style="padding: 40px 20px; color: var(--text-muted);">
          <div style="font-size: 42px; margin-bottom: 8px;">📜</div>
          <p>No inventory history recorded yet.</p>
        </div>
      `;
      return;
    }

    // Group transactions by date
    const groups = {};
    transactions.forEach(t => {
      const dateStr = new Date(t.timestamp).toLocaleDateString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
      });
      if (!groups[dateStr]) groups[dateStr] = [];
      groups[dateStr].push(t);
    });

    let html = '';
    for (const [dateLabel, list] of Object.entries(groups)) {
      html += `
        <div class="history-date-group">
          <div class="history-date-title">${dateLabel}</div>
          ${list.map(t => {
            const isEntry = t.type === 'ENTRY';
            const sign = isEntry ? '+' : '-';
            const timeStr = new Date(t.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

            return `
              <div class="history-item">
                <div class="history-item-left">
                  <div class="history-badge-icon ${isEntry ? 'entry' : 'exit'}">
                    ${isEntry ? '📥' : '📤'}
                  </div>
                  <div>
                    <div style="font-weight: 700; font-size: 0.95rem;">${t.productName}</div>
                    <div class="history-time">Article #${t.articleNo} • ${timeStr}</div>
                  </div>
                </div>
                <div class="history-qty ${isEntry ? 'entry' : 'exit'}">
                  ${sign}${t.quantity}
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }

    container.innerHTML = html;
  }

  /* ------------------- SETTINGS & AI CONFIG ------------------- */
  document.getElementById('btn-open-settings')?.addEventListener('click', () => {
    playSound('beep');
    const modal = document.getElementById('settings-modal');
    document.getElementById('setting-gemini-key').value = window.aiVisionEngine.getApiKey();
    modal.classList.add('active');
  });

  document.getElementById('btn-close-settings')?.addEventListener('click', () => {
    document.getElementById('settings-modal').classList.remove('active');
  });

  document.getElementById('btn-save-settings')?.addEventListener('click', () => {
    const key = document.getElementById('setting-gemini-key').value;
    window.aiVisionEngine.setApiKey(key);
    playSound('success');
    showToast('Settings saved!');
    document.getElementById('settings-modal').classList.remove('active');
  });

  // Export Data to CSV
  document.getElementById('btn-export-csv')?.addEventListener('click', async () => {
    const transactions = await window.inventoryDB.getAllTransactions();
    let csv = 'ID,Date,Product,ArticleNo,Type,Quantity,PreviousStock,NewStock\n';
    transactions.forEach(t => {
      csv += `"${t.id}","${t.timestamp}","${t.productName}","${t.articleNo}","${t.type}",${t.quantity},${t.previousStock},${t.newStock}\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory_history_${Date.now()}.csv`;
    a.click();
    showToast('Exported CSV successfully!');
  });

  // Initial Load
  switchView('home');
});
