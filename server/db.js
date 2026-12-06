import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function normalizeShopCode(raw) {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 24) || 'KIRANA-101';
}

export class KiranaSyncStore {
  constructor(dbPath) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.initSchema();
  }

  initSchema() {
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS products (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_products_shop_updated ON products (shop_code, updated_at);

      CREATE TABLE IF NOT EXISTS bills (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_bills_shop_updated ON bills (shop_code, updated_at);

      CREATE TABLE IF NOT EXISTS customers (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_customers_shop_updated ON customers (shop_code, updated_at);

      CREATE TABLE IF NOT EXISTS khata_payments (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_khata_shop_created ON khata_payments (shop_code, created_at);

      CREATE TABLE IF NOT EXISTS pending_payments (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_pending_shop_updated ON pending_payments (shop_code, updated_at);

      CREATE TABLE IF NOT EXISTS expenses (
        shop_code TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, id)
      );
      CREATE INDEX IF NOT EXISTS idx_expenses_shop_updated ON expenses (shop_code, updated_at);

      CREATE TABLE IF NOT EXISTS shop_settings (
        shop_code TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS applied_mutations (
        shop_code TEXT NOT NULL,
        mutation_id TEXT NOT NULL,
        applied_at INTEGER NOT NULL,
        PRIMARY KEY (shop_code, mutation_id)
      );
    `);
  }

  close() {
    this.db.close();
  }

  getBundle(rawShopCode, since = 0) {
    const shopCode = normalizeShopCode(rawShopCode);
    const serverTime = Date.now();

    const products = this.db
      .prepare('SELECT data FROM products WHERE shop_code = ? AND updated_at >= ? ORDER BY updated_at ASC')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const bills = this.db
      .prepare('SELECT data FROM bills WHERE shop_code = ? AND updated_at >= ? ORDER BY created_at DESC LIMIT 1000')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const customers = this.db
      .prepare('SELECT data FROM customers WHERE shop_code = ? AND updated_at >= ? ORDER BY updated_at ASC')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const khataPayments = this.db
      .prepare('SELECT data FROM khata_payments WHERE shop_code = ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1000')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const pendingPayments = this.db
      .prepare('SELECT data FROM pending_payments WHERE shop_code = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 200')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const expenses = this.db
      .prepare('SELECT data FROM expenses WHERE shop_code = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 500')
      .all(shopCode, since)
      .map((r) => JSON.parse(r.data));

    const settingsRow = this.db
      .prepare('SELECT data, updated_at FROM shop_settings WHERE shop_code = ?')
      .get(shopCode);

    let settings = null;
    if (settingsRow && settingsRow.updated_at >= since) {
      settings = JSON.parse(settingsRow.data);
    }

    return {
      serverTime,
      products,
      bills,
      customers,
      khataPayments,
      pendingPayments,
      expenses,
      settings
    };
  }

  applyMutations(rawShopCode, mutations) {
    const shopCode = normalizeShopCode(rawShopCode);
    const serverTime = Date.now();
    const ackIds = [];

    const changedProducts = new Map();
    const changedBills = new Map();
    const changedCustomers = new Map();
    const changedPayments = new Map();
    const changedPendingPayments = new Map();
    const changedExpenses = new Map();
    let changedSettings = null;

    const checkMutation = this.db.prepare(
      'SELECT 1 FROM applied_mutations WHERE shop_code = ? AND mutation_id = ?'
    );
    const markMutation = this.db.prepare(
      'INSERT OR IGNORE INTO applied_mutations (shop_code, mutation_id, applied_at) VALUES (?, ?, ?)'
    );

    const getProduct = this.db.prepare('SELECT data, updated_at FROM products WHERE shop_code = ? AND id = ?');
    const upsertProduct = this.db.prepare(`
      INSERT INTO products (shop_code, id, data, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(shop_code, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    const getBill = this.db.prepare('SELECT data FROM bills WHERE shop_code = ? AND id = ?');
    const upsertBill = this.db.prepare(`
      INSERT INTO bills (shop_code, id, data, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(shop_code, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    const getCustomer = this.db.prepare('SELECT data, updated_at FROM customers WHERE shop_code = ? AND id = ?');
    const upsertCustomer = this.db.prepare(`
      INSERT INTO customers (shop_code, id, data, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(shop_code, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    const getPayment = this.db.prepare('SELECT 1 FROM khata_payments WHERE shop_code = ? AND id = ?');
    const insertPayment = this.db.prepare(
      'INSERT OR IGNORE INTO khata_payments (shop_code, id, data, created_at) VALUES (?, ?, ?, ?)'
    );

    const getPendingPayment = this.db.prepare(
      'SELECT data, updated_at FROM pending_payments WHERE shop_code = ? AND id = ?'
    );
    const upsertPendingPayment = this.db.prepare(`
      INSERT INTO pending_payments (shop_code, id, data, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(shop_code, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    const getExpense = this.db.prepare('SELECT data, updated_at FROM expenses WHERE shop_code = ? AND id = ?');
    const upsertExpense = this.db.prepare(`
      INSERT INTO expenses (shop_code, id, data, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(shop_code, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    const getSettings = this.db.prepare('SELECT data, updated_at FROM shop_settings WHERE shop_code = ?');
    const upsertSettings = this.db.prepare(`
      INSERT INTO shop_settings (shop_code, data, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(shop_code) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at
    `);

    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const mut of mutations) {
        if (!mut || !mut.id || !mut.entityType) continue;
        const already = checkMutation.get(shopCode, mut.id);
        if (already) {
          ackIds.push(mut.id);
          continue;
        }

        if (mut.entityType === 'product') {
          const incoming = mut.payload;
          const existingRow = getProduct.get(shopCode, incoming.id);
          if (!existingRow || incoming.updatedAt >= existingRow.updated_at) {
            const normalized = { ...incoming, updatedAt: Math.max(incoming.updatedAt, serverTime) };
            upsertProduct.run(shopCode, normalized.id, JSON.stringify(normalized), normalized.updatedAt);
            changedProducts.set(normalized.id, normalized);
          }
        } else if (mut.entityType === 'bill') {
          const incoming = mut.payload;
          const existingRow = getBill.get(shopCode, incoming.id);
          const existingBill = existingRow ? JSON.parse(existingRow.data) : null;

          if (!existingBill) {
            const saved = { ...incoming, updatedAt: Math.max(incoming.updatedAt, serverTime) };
            upsertBill.run(shopCode, saved.id, JSON.stringify(saved), saved.createdAt, saved.updatedAt);
            changedBills.set(saved.id, saved);

            if (saved.status === 'completed') {
              for (const item of saved.items) {
                if (!item.productId || item.productId.startsWith('misc-')) continue;
                const pRow = getProduct.get(shopCode, item.productId);
                if (pRow) {
                  const prod = JSON.parse(pRow.data);
                  const nextStock = Math.max(0, Number((prod.stock - item.qty).toFixed(3)));
                  const updatedProd = {
                    ...prod,
                    stock: nextStock,
                    updatedAt: Math.max(prod.updatedAt + 1, serverTime)
                  };
                  upsertProduct.run(shopCode, updatedProd.id, JSON.stringify(updatedProd), updatedProd.updatedAt);
                  changedProducts.set(updatedProd.id, updatedProd);
                }
              }

              if (saved.udhaarAmount > 0 && saved.customerId) {
                const cRow = getCustomer.get(shopCode, saved.customerId);
                if (cRow) {
                  const cust = JSON.parse(cRow.data);
                  const updatedCust = {
                    ...cust,
                    balance: Number((cust.balance + saved.udhaarAmount).toFixed(2)),
                    updatedAt: Math.max(cust.updatedAt + 1, serverTime)
                  };
                  upsertCustomer.run(shopCode, updatedCust.id, JSON.stringify(updatedCust), updatedCust.updatedAt);
                  changedCustomers.set(updatedCust.id, updatedCust);
                }
              }
            }
          } else if (existingBill.status === 'completed' && incoming.status === 'voided') {
            const voided = {
              ...existingBill,
              status: 'voided',
              updatedAt: Math.max(incoming.updatedAt, serverTime)
            };
            upsertBill.run(shopCode, voided.id, JSON.stringify(voided), voided.createdAt, voided.updatedAt);
            changedBills.set(voided.id, voided);

            for (const item of voided.items) {
              if (!item.productId || item.productId.startsWith('misc-')) continue;
              const pRow = getProduct.get(shopCode, item.productId);
              if (pRow) {
                const prod = JSON.parse(pRow.data);
                const updatedProd = {
                  ...prod,
                  stock: Number((prod.stock + item.qty).toFixed(3)),
                  updatedAt: Math.max(prod.updatedAt + 1, serverTime)
                };
                upsertProduct.run(shopCode, updatedProd.id, JSON.stringify(updatedProd), updatedProd.updatedAt);
                changedProducts.set(updatedProd.id, updatedProd);
              }
            }

            if (voided.udhaarAmount > 0 && voided.customerId) {
              const cRow = getCustomer.get(shopCode, voided.customerId);
              if (cRow) {
                const cust = JSON.parse(cRow.data);
                const updatedCust = {
                  ...cust,
                  balance: Math.max(0, Number((cust.balance - voided.udhaarAmount).toFixed(2))),
                  updatedAt: Math.max(cust.updatedAt + 1, serverTime)
                };
                upsertCustomer.run(shopCode, updatedCust.id, JSON.stringify(updatedCust), updatedCust.updatedAt);
                changedCustomers.set(updatedCust.id, updatedCust);
              }
            }
          }
        } else if (mut.entityType === 'customer') {
          const incoming = mut.payload;
          const existingRow = getCustomer.get(shopCode, incoming.id);
          if (!existingRow) {
            const saved = { ...incoming, updatedAt: Math.max(incoming.updatedAt, serverTime) };
            upsertCustomer.run(shopCode, saved.id, JSON.stringify(saved), saved.updatedAt);
            changedCustomers.set(saved.id, saved);
          } else if (incoming.updatedAt >= existingRow.updated_at) {
            const existingCust = JSON.parse(existingRow.data);
            const merged = {
              ...existingCust,
              name: incoming.name,
              phone: incoming.phone,
              notes: incoming.notes,
              deleted: incoming.deleted,
              updatedAt: Math.max(incoming.updatedAt, serverTime)
            };
            upsertCustomer.run(shopCode, merged.id, JSON.stringify(merged), merged.updatedAt);
            changedCustomers.set(merged.id, merged);
          }
        } else if (mut.entityType === 'khata_payment') {
          const incoming = mut.payload;
          const exists = getPayment.get(shopCode, incoming.id);
          if (!exists) {
            insertPayment.run(shopCode, incoming.id, JSON.stringify(incoming), incoming.createdAt);
            changedPayments.set(incoming.id, incoming);
            const cRow = getCustomer.get(shopCode, incoming.customerId);
            if (cRow) {
              const cust = JSON.parse(cRow.data);
              const updatedCust = {
                ...cust,
                balance: Math.max(0, Number((cust.balance - incoming.amount).toFixed(2))),
                updatedAt: Math.max(cust.updatedAt + 1, serverTime)
              };
              upsertCustomer.run(shopCode, updatedCust.id, JSON.stringify(updatedCust), updatedCust.updatedAt);
              changedCustomers.set(updatedCust.id, updatedCust);
            }
          }
        } else if (mut.entityType === 'pending_payment') {
          const incoming = mut.payload;
          const existingRow = getPendingPayment.get(shopCode, incoming.id);
          if (!existingRow || incoming.updatedAt >= existingRow.updated_at) {
            const normalized = {
              ...incoming,
              updatedAt: Math.max(incoming.updatedAt, serverTime)
            };
            upsertPendingPayment.run(
              shopCode,
              normalized.id,
              JSON.stringify(normalized),
              normalized.updatedAt
            );
            changedPendingPayments.set(normalized.id, normalized);
          }
        } else if (mut.entityType === 'expense') {
          const incoming = mut.payload;
          const existingRow = getExpense.get(shopCode, incoming.id);
          if (!existingRow || incoming.updatedAt >= existingRow.updated_at) {
            const normalized = {
              ...incoming,
              updatedAt: Math.max(incoming.updatedAt, serverTime)
            };
            upsertExpense.run(shopCode, normalized.id, JSON.stringify(normalized), normalized.updatedAt);
            changedExpenses.set(normalized.id, normalized);
          }
        } else if (mut.entityType === 'settings') {
          const incoming = mut.payload;
          const incomingUpdated = incoming.updatedAt ?? serverTime;
          const existingRow = getSettings.get(shopCode);
          if (!existingRow || incomingUpdated >= existingRow.updated_at) {
            const profile = {
              shopName: incoming.shopName,
              shopNameTe: incoming.shopNameTe,
              ownerPhone: incoming.ownerPhone,
              shopAddress: incoming.shopAddress,
              upiId: incoming.upiId,
              upiPayeeName: incoming.upiPayeeName,
              ownerPin: incoming.ownerPin ?? '',
              updatedAt: Math.max(incomingUpdated, serverTime)
            };
            upsertSettings.run(shopCode, JSON.stringify(profile), profile.updatedAt);
            changedSettings = profile;
          }
        }

        markMutation.run(shopCode, mut.id, serverTime);
        ackIds.push(mut.id);
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }

    return {
      ok: true,
      serverTime,
      ackIds,
      changed: {
        products: Array.from(changedProducts.values()),
        bills: Array.from(changedBills.values()),
        customers: Array.from(changedCustomers.values()),
        khataPayments: Array.from(changedPayments.values()),
        pendingPayments: Array.from(changedPendingPayments.values()),
        expenses: Array.from(changedExpenses.values()),
        settings: changedSettings
      }
    };
  }
}
