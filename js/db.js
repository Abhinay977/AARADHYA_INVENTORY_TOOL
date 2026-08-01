/* ==========================================================================
   AARADHYA INVENTORY TOOL - INDEXEDDB DATABASE MANAGER
   ========================================================================== */

const DB_NAME = 'AaradhyaInventoryDB';
const DB_VERSION = 1;

class InventoryDB {
  constructor() {
    this.db = null;
    this.isReady = false;
  }

  async init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;

        // Products Store
        if (!db.objectStoreNames.contains('products')) {
          const productStore = db.createObjectStore('products', { keyPath: 'id' });
          productStore.createIndex('articleNo', 'articleNo', { unique: true });
          productStore.createIndex('name', 'name', { unique: false });
        }

        // Transactions Audit Store
        if (!db.objectStoreNames.contains('transactions')) {
          const transStore = db.createObjectStore('transactions', { keyPath: 'id' });
          transStore.createIndex('productId', 'productId', { unique: false });
          transStore.createIndex('type', 'type', { unique: false });
          transStore.createIndex('timestamp', 'timestamp', { unique: false });
        }
      };

      request.onsuccess = async (event) => {
        this.db = event.target.result;
        this.isReady = true;
        await this.seedInitialDemoData();
        resolve(this);
      };

      request.onerror = (event) => {
        console.error('IndexedDB Error:', event.target.error);
        // Fallback flag if IndexedDB fails
        this.isReady = false;
        resolve(this);
      };
    });
  }

  // Pre-seed demo inventory items for instant shopkeeper demo
  async seedInitialDemoData() {
    const existing = await this.getAllProducts();
    if (existing.length === 0) {
      const demoProducts = [
        {
          id: 'prod_1',
          articleNo: '548967',
          name: 'Reynolds Trimax Pen',
          category: 'Stationery',
          quantity: 100,
          minStock: 10,
          image: '🖊️',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        {
          id: 'prod_2',
          articleNo: '896321',
          name: 'Classmate Notebook (A4)',
          category: 'Stationery',
          quantity: 45,
          minStock: 15,
          image: '📓',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        {
          id: 'prod_3',
          articleNo: '741258',
          name: 'Camel Acrylic Color Set',
          category: 'Art Supplies',
          quantity: 30,
          minStock: 5,
          image: '🎨',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        },
        {
          id: 'prod_4',
          articleNo: '963852',
          name: 'Faber-Castell Highlighters',
          category: 'Stationery',
          quantity: 85,
          minStock: 20,
          image: '🖍️',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        }
      ];

      for (const p of demoProducts) {
        await this.saveProduct(p);
      }

      // Initial transactions
      const demoTrans = [
        {
          id: 'tx_1',
          productId: 'prod_1',
          productName: 'Reynolds Trimax Pen',
          articleNo: '548967',
          type: 'ENTRY',
          quantity: 100,
          previousStock: 0,
          newStock: 100,
          timestamp: new Date(Date.now() - 3600000 * 4).toISOString()
        },
        {
          id: 'tx_2',
          productId: 'prod_2',
          productName: 'Classmate Notebook (A4)',
          articleNo: '896321',
          type: 'ENTRY',
          quantity: 45,
          previousStock: 0,
          newStock: 45,
          timestamp: new Date(Date.now() - 3600000 * 2).toISOString()
        }
      ];

      for (const t of demoTrans) {
        await this.recordTransaction(t);
      }
    }
  }

  /* ------------------- PRODUCTS API ------------------- */

  async getAllProducts() {
    if (!this.db) return this.fallbackGetProducts();
    return new Promise((resolve) => {
      const tx = this.db.transaction('products', 'readonly');
      const store = tx.objectStore('products');
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  }

  async getProductByArticle(articleNo) {
    if (!articleNo) return null;
    const cleanArticle = String(articleNo).trim();
    if (!this.db) return this.fallbackGetByArticle(cleanArticle);
    
    return new Promise((resolve) => {
      const tx = this.db.transaction('products', 'readonly');
      const store = tx.objectStore('products');
      const index = store.index('articleNo');
      const req = index.get(cleanArticle);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async getProductById(id) {
    if (!this.db) return null;
    return new Promise((resolve) => {
      const tx = this.db.transaction('products', 'readonly');
      const store = tx.objectStore('products');
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async saveProduct(product) {
    if (!product.id) {
      product.id = 'prod_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    }
    product.updatedAt = new Date().toISOString();
    if (!product.createdAt) product.createdAt = product.updatedAt;

    if (!this.db) return this.fallbackSaveProduct(product);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('products', 'readwrite');
      const store = tx.objectStore('products');
      const req = store.put(product);
      req.onsuccess = () => resolve(product);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async updateStock(productId, deltaQuantity) {
    const product = await this.getProductById(productId);
    if (!product) throw new Error('Product not found');

    const previousStock = Number(product.quantity) || 0;
    const newStock = Math.max(0, previousStock + deltaQuantity);
    product.quantity = newStock;
    product.updatedAt = new Date().toISOString();

    await this.saveProduct(product);

    return { product, previousStock, newStock };
  }

  async deleteProduct(productId) {
    if (!this.db) return;
    return new Promise((resolve) => {
      const tx = this.db.transaction('products', 'readwrite');
      const store = tx.objectStore('products');
      store.delete(productId);
      tx.oncomplete = () => resolve(true);
    });
  }

  /* ------------------- TRANSACTIONS API ------------------- */

  async recordTransaction(transaction) {
    if (!transaction.id) {
      transaction.id = 'tx_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5);
    }
    if (!transaction.timestamp) {
      transaction.timestamp = new Date().toISOString();
    }

    if (!this.db) return this.fallbackRecordTransaction(transaction);

    return new Promise((resolve, reject) => {
      const tx = this.db.transaction('transactions', 'readwrite');
      const store = tx.objectStore('transactions');
      const req = store.add(transaction);
      req.onsuccess = () => resolve(transaction);
      req.onerror = (e) => reject(e.target.error);
    });
  }

  async getAllTransactions() {
    if (!this.db) return this.fallbackGetTransactions();
    return new Promise((resolve) => {
      const tx = this.db.transaction('transactions', 'readonly');
      const store = tx.objectStore('transactions');
      const req = store.getAll();
      req.onsuccess = () => {
        const list = req.result || [];
        // Sort descending by timestamp
        list.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        resolve(list);
      };
      req.onerror = () => resolve([]);
    });
  }

  /* ------------------- LOCALSTORAGE FALLBACKS ------------------- */

  fallbackGetProducts() {
    const data = localStorage.getItem('aaradhya_products');
    return data ? JSON.parse(data) : [];
  }

  fallbackSaveProduct(product) {
    const list = this.fallbackGetProducts();
    const idx = list.findIndex(p => p.id === product.id || p.articleNo === product.articleNo);
    if (idx >= 0) list[idx] = product;
    else list.push(product);
    localStorage.setItem('aaradhya_products', JSON.stringify(list));
    return product;
  }

  fallbackGetByArticle(articleNo) {
    const list = this.fallbackGetProducts();
    return list.find(p => p.articleNo === articleNo) || null;
  }

  fallbackGetTransactions() {
    const data = localStorage.getItem('aaradhya_transactions');
    return data ? JSON.parse(data) : [];
  }

  fallbackRecordTransaction(tx) {
    const list = this.fallbackGetTransactions();
    list.unshift(tx);
    localStorage.setItem('aaradhya_transactions', JSON.stringify(list));
    return tx;
  }
}

// Global Singleton Instance
window.inventoryDB = new InventoryDB();
