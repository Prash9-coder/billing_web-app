import Dexie from 'dexie';
import { STARTER_PRODUCTS } from '../data/starterCatalog.js';
import { generateId, generateShopCode, roundCurrency, roundStock } from '../utils/billing.js';

class KiranaDatabase extends Dexie {
  constructor() {
    super('kiranabill_pos_v1');
    this.version(1).stores({
      products: 'id, barcode, name, category, isLoose, updatedAt',
      bills: 'id, billNumber, createdAt, status, customerId',
      heldBills: 'id, createdAt',
      customers: 'id, name, phone, updatedAt',
      khataPayments: 'id, customerId, createdAt',
      settings: 'id',
      outbox: 'id, entityType, createdAt'
    });
    this.version(2).stores({
      products: 'id, barcode, name, category, isLoose, updatedAt',
      bills: 'id, billNumber, createdAt, status, customerId',
      heldBills: 'id, createdAt',
      pendingPayments: 'id, status, createdAt, updatedAt',
      customers: 'id, name, phone, updatedAt',
      khataPayments: 'id, customerId, createdAt',
      settings: 'id',
      outbox: 'id, entityType, createdAt'
    });
    this.version(3).stores({
      products: 'id, barcode, name, category, isLoose, expiryDate, updatedAt',
      bills: 'id, billNumber, createdAt, status, customerId',
      heldBills: 'id, createdAt',
      pendingPayments: 'id, status, createdAt, updatedAt',
      customers: 'id, name, phone, updatedAt',
      khataPayments: 'id, customerId, createdAt',
      expenses: 'id, category, paymentMode, createdAt, updatedAt',
      gallaClosings: 'id, dateKey, createdAt',
      settings: 'id',
      outbox: 'id, entityType, createdAt'
    });
  }
}

export const db = new KiranaDatabase();

function makeMutation(entityType, entityId, payload) {
  return {
    id: generateId('mut'),
    entityType,
    entityId,
    payload,
    createdAt: Date.now()
  };
}

export async function ensureShopSettings() {
  let existing = await db.settings.get('default');
  const params = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const urlShop = params?.get('shop')?.trim().toUpperCase();
  const urlServer = params?.get('server')?.trim();

  if (!existing) {
    existing = {
      id: 'default',
      shopName: 'Kalyani Kirana & General Store',
      shopNameTe: 'కళ్యాణి కిరాణా & జనరల్ స్టోర్',
      ownerPhone: '',
      shopAddress: '',
      upiId: '',
      upiPayeeName: 'Kalyani Kirana & General Store',
      language: 'en',
      deviceId: generateId('dev'),
      deviceName: urlShop ? 'Counter 2' : 'Counter 1',
      syncMode: 'builtin',
      shopCode: urlShop || generateShopCode(),
      serverUrl: urlServer || '',
      beepEnabled: true,
      voiceConfirmEnabled: true,
      ownerPin: '',
      staffMode: false,
      openingCash: 0,
      whatsappMode: 'link',
      whatsappPhoneNumberId: '',
      whatsappToken: '',
      whatsappTemplateName: '',
      whatsappWebhookUrl: '',
      whatsappTemplateStyle: 'detailed',
      lastSyncedAt: 0
    };
    await db.settings.put(existing);
  } else {
    let changed = false;
    const defaults = {
      voiceConfirmEnabled: true,
      ownerPin: '',
      staffMode: false,
      openingCash: 0,
      whatsappMode: 'link',
      whatsappPhoneNumberId: '',
      whatsappToken: '',
      whatsappTemplateName: '',
      whatsappWebhookUrl: '',
      whatsappTemplateStyle: 'detailed'
    };
    for (const [k, v] of Object.entries(defaults)) {
      if (existing[k] === undefined) {
        existing = { ...existing, [k]: v };
        changed = true;
      }
    }
    if (existing.shopName === 'Sri Lakshmi Kirana Store') {
      existing = {
        ...existing,
        shopName: 'Kalyani Kirana & General Store',
        shopNameTe: 'కళ్యాణి కిరాణా & జనరల్ స్టోర్',
        upiPayeeName:
          existing.upiPayeeName === 'Sri Lakshmi Kirana Store'
            ? 'Kalyani Kirana & General Store'
            : existing.upiPayeeName
      };
      changed = true;
    }
    if (urlShop && urlShop !== existing.shopCode) {
      existing = {
        ...existing,
        shopCode: urlShop,
        serverUrl: urlServer ?? existing.serverUrl,
        lastSyncedAt: 0
      };
      changed = true;
    }
    if (changed) {
      await saveSettingsLocal(existing, true);
    }
  }

  return existing;
}

export async function loadStarterCatalog(enqueueSync = true) {
  const existingCount = await db.products.count();
  const now = Date.now();
  const productsToPut = STARTER_PRODUCTS.map((p, idx) => ({
    ...p,
    updatedAt: now + idx
  }));

  if (existingCount > 0 && !enqueueSync) {
    return 0;
  }

  await db.transaction('rw', db.products, db.outbox, async () => {
    for (const prod of productsToPut) {
      const current = await db.products.get(prod.id);
      if (!current) {
        await db.products.put(prod);
        if (enqueueSync) {
          await db.outbox.put(makeMutation('product', prod.id, prod));
        }
      }
    }
  });
  return productsToPut.length;
}

export async function saveProductLocal(product) {
  const normalized = {
    ...product,
    price: roundCurrency(product.price),
    costPrice: product.costPrice !== undefined ? roundCurrency(product.costPrice) : undefined,
    stock: roundStock(product.stock),
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.products, db.outbox, async () => {
    await db.products.put(normalized);
    await db.outbox.put(makeMutation('product', normalized.id, normalized));
  });
}

export async function bulkImportProductsLocal(products) {
  const now = Date.now();
  await db.transaction('rw', db.products, db.outbox, async () => {
    for (let i = 0; i < products.length; i += 1) {
      const p = { ...products[i], updatedAt: now + i };
      await db.products.put(p);
      await db.outbox.put(makeMutation('product', p.id, p));
    }
  });
}

export async function deleteProductLocal(productId) {
  const existing = await db.products.get(productId);
  if (!existing) return;
  const tombstoned = {
    ...existing,
    deleted: true,
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.products, db.outbox, async () => {
    await db.products.put(tombstoned);
    await db.outbox.put(makeMutation('product', tombstoned.id, tombstoned));
  });
}

export async function completeBillLocal(bill) {
  await db.transaction('rw', db.bills, db.products, db.customers, db.outbox, async () => {
    await db.bills.put(bill);

    for (const item of bill.items) {
      if (!item.productId || item.productId.startsWith('misc-')) continue;
      const prod = await db.products.get(item.productId);
      if (prod) {
        await db.products.put({
          ...prod,
          stock: Math.max(0, roundStock(prod.stock - item.qty)),
          updatedAt: bill.createdAt
        });
      }
    }

    if (bill.udhaarAmount > 0 && bill.customerId) {
      const cust = await db.customers.get(bill.customerId);
      if (cust) {
        await db.customers.put({
          ...cust,
          balance: roundCurrency(cust.balance + bill.udhaarAmount),
          updatedAt: bill.createdAt
        });
      }
    }

    await db.outbox.put(makeMutation('bill', bill.id, bill));
  });
}

export async function voidBillLocal(billId) {
  await db.transaction('rw', db.bills, db.products, db.customers, db.outbox, async () => {
    const existing = await db.bills.get(billId);
    if (!existing || existing.status === 'voided') return;
    const now = Date.now();
    const voided = {
      ...existing,
      status: 'voided',
      updatedAt: now
    };
    await db.bills.put(voided);

    for (const item of voided.items) {
      if (!item.productId || item.productId.startsWith('misc-')) continue;
      const prod = await db.products.get(item.productId);
      if (prod) {
        await db.products.put({
          ...prod,
          stock: roundStock(prod.stock + item.qty),
          updatedAt: now
        });
      }
    }

    if (voided.udhaarAmount > 0 && voided.customerId) {
      const cust = await db.customers.get(voided.customerId);
      if (cust) {
        await db.customers.put({
          ...cust,
          balance: Math.max(0, roundCurrency(cust.balance - voided.udhaarAmount)),
          updatedAt: now
        });
      }
    }

    await db.outbox.put(makeMutation('bill', voided.id, voided));
  });
}

export async function saveCustomerLocal(customer) {
  const normalized = {
    ...customer,
    balance: roundCurrency(customer.balance),
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.customers, db.outbox, async () => {
    await db.customers.put(normalized);
    await db.outbox.put(makeMutation('customer', normalized.id, normalized));
  });
}

export async function recordKhataPaymentLocal(payment) {
  await db.transaction('rw', db.khataPayments, db.customers, db.outbox, async () => {
    await db.khataPayments.put(payment);
    const cust = await db.customers.get(payment.customerId);
    if (cust) {
      await db.customers.put({
        ...cust,
        balance: Math.max(0, roundCurrency(cust.balance - payment.amount)),
        updatedAt: payment.createdAt
      });
    }
    await db.outbox.put(makeMutation('khata_payment', payment.id, payment));
  });
}

export async function saveSettingsLocal(settings, pushProfile = true) {
  await db.transaction('rw', db.settings, db.outbox, async () => {
    await db.settings.put(settings);
    if (pushProfile) {
      await db.outbox.put(
        makeMutation('settings', 'default', {
          ...settings,
          updatedAt: Date.now()
        })
      );
    }
  });
}

export async function savePendingPaymentLocal(pending) {
  const normalized = {
    ...pending,
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.pendingPayments, db.outbox, async () => {
    await db.pendingPayments.put(normalized);
    await db.outbox.put(makeMutation('pending_payment', normalized.id, normalized));
  });
}

export async function markPendingPaymentPaidLocal(pending, bill) {
  const paidPending = {
    ...pending,
    status: 'paid',
    updatedAt: bill.createdAt
  };
  await db.transaction('rw', [db.pendingPayments, db.bills, db.products, db.customers, db.outbox], async () => {
    await db.pendingPayments.put(paidPending);
    await db.outbox.put(makeMutation('pending_payment', paidPending.id, paidPending));

    await db.bills.put(bill);
    for (const item of bill.items) {
      if (!item.productId || item.productId.startsWith('misc-')) continue;
      const prod = await db.products.get(item.productId);
      if (prod) {
        await db.products.put({
          ...prod,
          stock: Math.max(0, roundStock(prod.stock - item.qty)),
          updatedAt: bill.createdAt
        });
      }
    }
    await db.outbox.put(makeMutation('bill', bill.id, bill));
  });
}

export async function cancelPendingPaymentLocal(pending) {
  const cancelled = {
    ...pending,
    status: 'cancelled',
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.pendingPayments, db.outbox, async () => {
    await db.pendingPayments.put(cancelled);
    await db.outbox.put(makeMutation('pending_payment', cancelled.id, cancelled));
  });
}

export async function saveExpenseLocal(expense) {
  const normalized = {
    ...expense,
    amount: roundCurrency(expense.amount),
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.expenses, db.outbox, async () => {
    await db.expenses.put(normalized);
    await db.outbox.put(makeMutation('expense', normalized.id, normalized));
  });
}

export async function deleteExpenseLocal(expenseId) {
  const existing = await db.expenses.get(expenseId);
  if (!existing) return;
  const tombstoned = {
    ...existing,
    deleted: true,
    updatedAt: Date.now()
  };
  await db.transaction('rw', db.expenses, db.outbox, async () => {
    await db.expenses.put(tombstoned);
    await db.outbox.put(makeMutation('expense', tombstoned.id, tombstoned));
  });
}

export async function saveGallaClosingLocal(closing) {
  await db.gallaClosings.put(closing);
}

export async function exportFullBackupJson() {
  const [products, bills, customers, khataPayments, expenses, gallaClosings, settings] =
    await Promise.all([
      db.products.toArray(),
      db.bills.toArray(),
      db.customers.toArray(),
      db.khataPayments.toArray(),
      db.expenses.toArray(),
      db.gallaClosings.toArray(),
      db.settings.get('default')
    ]);
  return JSON.stringify(
    {
      version: 2,
      exportedAt: Date.now(),
      products,
      bills,
      customers,
      khataPayments,
      expenses,
      gallaClosings,
      settings
    },
    null,
    2
  );
}

export async function restoreFullBackupJson(jsonText) {
  const parsed = JSON.parse(jsonText);
  await db.transaction(
    'rw',
    [db.products, db.bills, db.customers, db.khataPayments, db.expenses, db.gallaClosings],
    async () => {
      if (Array.isArray(parsed.products)) await db.products.bulkPut(parsed.products);
      if (Array.isArray(parsed.bills)) await db.bills.bulkPut(parsed.bills);
      if (Array.isArray(parsed.customers)) await db.customers.bulkPut(parsed.customers);
      if (Array.isArray(parsed.khataPayments)) await db.khataPayments.bulkPut(parsed.khataPayments);
      if (Array.isArray(parsed.expenses)) await db.expenses.bulkPut(parsed.expenses);
      if (Array.isArray(parsed.gallaClosings)) await db.gallaClosings.bulkPut(parsed.gallaClosings);
    }
  );
}
