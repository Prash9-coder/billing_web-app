import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createKiranaServer } from '../server/index.js';
import {
  applyMutationsToShopSnapshot,
  createEmptyShopSnapshot,
  detectVercelBackendConfig,
  extractBundleSince,
  handleVercelHealth,
  handleVercelSyncPull,
  handleVercelSyncPush
} from '../server/vercelSyncStore.js';
import { dispatchWhatsAppPayload } from '../server/whatsappHandler.js';
import {
  billsToCsv,
  buildUpiPaymentUri,
  calculateChange,
  computeCartTotals,
  computeLinePricing,
  formatWhatsAppBillText,
  formatWhatsAppKhataPaymentReceipt,
  formatWhatsAppKhataReminder,
  getExpiryStatus,
  parseProductsCsv,
  parseVoiceItemQuery,
  productsToCsv
} from '../src/utils/billing.js';
import {
  normalizeSpokenForField,
  parseSpokenDigits,
  parseSpokenNumber
} from '../src/utils/voice.js';
import {
  resolveBilingualProductNames,
  translateEnglishToTelugu,
  translateTeluguToEnglish
} from '../src/utils/bilingualNames.js';

test('billing math, UPI URI, WhatsApp text, and CSV round-trip', () => {
  const totals = computeCartTotals(
    [
      {
        lineId: 'l1',
        productId: 'p1',
        name: 'Sona Rice',
        unitPrice: 58,
        qty: 2.5,
        unit: 'kg',
        lineTotal: 145
      },
      {
        lineId: 'l2',
        productId: 'p2',
        name: 'Parle-G',
        unitPrice: 10,
        qty: 3,
        unit: 'pkt',
        lineTotal: 30
      }
    ],
    5
  );
  assert.equal(totals.subtotal, 175);
  assert.equal(totals.discount, 5);
  assert.equal(totals.total, 170);
  assert.equal(calculateChange(170, 200), 30);
  assert.equal(calculateChange(170, 100), 0);

  const upi = buildUpiPaymentUri({
    upiId: 'kirana@ybl',
    payeeName: 'Kalyani Kirana & General Store',
    amount: 170,
    billNumber: 'KB-101'
  });
  assert.ok(upi.startsWith('upi://pay?'));
  assert.ok(upi.includes('pa=kirana%40ybl'));
  assert.ok(upi.includes('am=170.00'));
  assert.ok(upi.includes('cu=INR'));

  const sampleProduct = {
    id: 'prod-1',
    name: 'Toor Dal',
    nameTe: 'కంది పప్పు',
    barcode: '8901234567890',
    category: 'Grains & Pulses',
    price: 155,
    costPrice: 138,
    unit: 'kg',
    stock: 25,
    lowStockThreshold: 5,
    isLoose: true,
    aliases: 'pappu,dal',
    updatedAt: 1000
  };
  const csv = productsToCsv([sampleProduct]);
  const parsed = parseProductsCsv(csv);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].name, 'Toor Dal');
  assert.equal(parsed[0].price, 155);
  assert.equal(parsed[0].unit, 'kg');
  assert.equal(parsed[0].isLoose, true);

  const settings = {
    id: 'default',
    shopName: 'Kalyani Kirana & General Store',
    ownerPhone: '9999999999',
    shopAddress: 'Main Road',
    upiId: 'kirana@ybl',
    upiPayeeName: 'Kalyani Kirana & General Store',
    language: 'en',
    deviceId: 'd1',
    deviceName: 'Counter 1',
    syncMode: 'builtin',
    shopCode: 'KR-101',
    serverUrl: '',
    beepEnabled: true,
    lastSyncedAt: 0
  };
  const bill = {
    id: 'b1',
    billNumber: 'C1-1001',
    deviceId: 'd1',
    deviceName: 'Counter 1',
    items: [
      {
        lineId: 'l1',
        productId: 'prod-1',
        name: 'Toor Dal',
        unitPrice: 155,
        qty: 1,
        unit: 'kg',
        lineTotal: 155
      }
    ],
    subtotal: 155,
    discount: 0,
    total: 155,
    totalSavings: 12,
    paymentMode: 'upi',
    cashPaid: 0,
    upiPaid: 155,
    udhaarAmount: 0,
    changeReturned: 0,
    customerName: 'Ramesh Garu',
    customerPhone: '9848012345',
    status: 'completed',
    createdAt: Date.now(),
    updatedAt: Date.now()
  };
  const waDetailed = formatWhatsAppBillText(bill, { ...settings, whatsappTemplateStyle: 'detailed' });
  assert.ok(waDetailed.includes('KALYANI KIRANA & GENERAL STORE'));
  assert.ok(waDetailed.includes('Ramesh Garu'));
  assert.ok(waDetailed.includes('YOU SAVED: ₹12'));
  assert.ok(waDetailed.includes('Toor Dal'));
  assert.ok(waDetailed.includes('₹155'));
  assert.ok(!waDetailed.includes('•'));

  const waBilingual = formatWhatsAppBillText(bill, { ...settings, whatsappTemplateStyle: 'bilingual' });
  assert.ok(waBilingual.includes('కస్టమర్'));
  assert.ok(waBilingual.includes('Ramesh Garu'));
  assert.ok(!waBilingual.includes('•'));

  const waCompact = formatWhatsAppBillText(bill, { ...settings, whatsappTemplateStyle: 'compact' });
  assert.ok(waCompact.includes('TOTAL: ₹155'));
  assert.ok(!waCompact.includes('•'));
});

test('2-device live sync, atomic stock deduction, void restore, and khata balance', async () => {
  const srv = createKiranaServer({ dbPath: ':memory:', serveStatic: false });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', () => resolve()));

  try {
    const addr = srv.httpServer.address();
    assert.ok(addr && typeof addr !== 'string');
    const baseUrl = `http://127.0.0.1:${addr.port}`;
    const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

    const ws2 = new WebSocket(wsUrl);
    const receivedUpdates = [];

    await new Promise((resolve, reject) => {
      ws2.once('open', () => {
        ws2.send(JSON.stringify({ type: 'subscribe', shopCode: 'KR-9090', deviceId: 'dev-2' }));
      });
      ws2.on('message', (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === 'subscribed') resolve();
        if (msg.type === 'sync_update') receivedUpdates.push(msg);
      });
      ws2.once('error', reject);
    });

    const prod = {
      id: 'prod-oil',
      name: 'Sunflower Oil 1L',
      category: 'Cooking Oil',
      price: 145,
      unit: 'pkt',
      stock: 20,
      lowStockThreshold: 5,
      isLoose: false,
      updatedAt: 1000
    };
    const cust = {
      id: 'cust-ramesh',
      name: 'Ramesh',
      phone: '9876543210',
      balance: 0,
      updatedAt: 1000
    };

    const push1 = await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-1',
        mutations: [
          { id: 'm1', entityType: 'product', entityId: prod.id, payload: prod, createdAt: 1000 },
          { id: 'm2', entityType: 'customer', entityId: cust.id, payload: cust, createdAt: 1000 }
        ]
      })
    });
    assert.equal(push1.status, 200);

    const bill1 = {
      id: 'bill-d1',
      billNumber: 'D1-01',
      deviceId: 'dev-1',
      deviceName: 'Counter 1',
      items: [
        {
          lineId: 'li1',
          productId: 'prod-oil',
          name: 'Sunflower Oil 1L',
          unitPrice: 145,
          qty: 2,
          unit: 'pkt',
          lineTotal: 290
        }
      ],
      subtotal: 290,
      discount: 0,
      total: 290,
      paymentMode: 'udhaar',
      cashPaid: 0,
      upiPaid: 0,
      udhaarAmount: 290,
      changeReturned: 0,
      customerId: 'cust-ramesh',
      customerName: 'Ramesh',
      status: 'completed',
      createdAt: 2000,
      updatedAt: 2000
    };
    const bill2 = {
      id: 'bill-d2',
      billNumber: 'D2-01',
      deviceId: 'dev-2',
      deviceName: 'Counter 2',
      items: [
        {
          lineId: 'li2',
          productId: 'prod-oil',
          name: 'Sunflower Oil 1L',
          unitPrice: 145,
          qty: 3,
          unit: 'pkt',
          lineTotal: 435
        }
      ],
      subtotal: 435,
      discount: 0,
      total: 435,
      paymentMode: 'cash',
      cashPaid: 435,
      upiPaid: 0,
      udhaarAmount: 0,
      changeReturned: 0,
      status: 'completed',
      createdAt: 2100,
      updatedAt: 2100
    };

    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-1',
        mutations: [{ id: 'm3', entityType: 'bill', entityId: bill1.id, payload: bill1, createdAt: 2000 }]
      })
    });
    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-1',
        mutations: [{ id: 'm3', entityType: 'bill', entityId: bill1.id, payload: bill1, createdAt: 2000 }]
      })
    });
    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-2',
        mutations: [{ id: 'm4', entityType: 'bill', entityId: bill2.id, payload: bill2, createdAt: 2100 }]
      })
    });

    await new Promise((r) => setTimeout(r, 50));
    assert.ok(receivedUpdates.some((u) => u.changed?.bills?.some((b) => b.id === 'bill-d1')));

    const snapRes1 = await fetch(`${baseUrl}/api/sync/KR-9090?since=0`);
    const snap1 = await snapRes1.json();
    assert.equal(snap1.products.find((p) => p.id === 'prod-oil')?.stock, 15);
    assert.equal(snap1.customers.find((c) => c.id === 'cust-ramesh')?.balance, 290);

    const pay = {
      id: 'kpay-1',
      customerId: 'cust-ramesh',
      amount: 100,
      mode: 'upi',
      deviceId: 'dev-2',
      createdAt: 3000
    };
    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-2',
        mutations: [
          { id: 'm5', entityType: 'khata_payment', entityId: pay.id, payload: pay, createdAt: 3000 },
          {
            id: 'm6',
            entityType: 'bill',
            entityId: bill2.id,
            payload: { ...bill2, status: 'voided', updatedAt: 3100 },
            createdAt: 3100
          }
        ]
      })
    });

    const snapRes2 = await fetch(`${baseUrl}/api/sync/KR-9090?since=0`);
    const snap2 = await snapRes2.json();
    assert.equal(snap2.products.find((p) => p.id === 'prod-oil')?.stock, 18);
    assert.equal(snap2.customers.find((c) => c.id === 'cust-ramesh')?.balance, 190);

    const pending = {
      id: 'pend-1',
      billNumber: 'D1-99',
      deviceId: 'dev-1',
      deviceName: 'Counter 1',
      items: [
        {
          lineId: 'li3',
          productId: 'prod-oil',
          name: 'Sunflower Oil 1L',
          unitPrice: 145,
          qty: 1,
          unit: 'pkt',
          lineTotal: 145
        }
      ],
      subtotal: 145,
      discount: 0,
      total: 145,
      paymentMode: 'upi',
      cashPaid: 0,
      upiAmount: 145,
      upiIdSnapshot: 'kalyani@ybl',
      status: 'waiting',
      createdAt: 3200,
      updatedAt: 3200
    };

    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-1',
        mutations: [{ id: 'm7', entityType: 'pending_payment', entityId: pending.id, payload: pending, createdAt: 3200 }]
      })
    });

    const snapRes3 = await fetch(`${baseUrl}/api/sync/KR-9090?since=0`);
    const snap3 = await snapRes3.json();
    assert.equal(snap3.pendingPayments.find((p) => p.id === 'pend-1')?.status, 'waiting');
    assert.equal(snap3.products.find((p) => p.id === 'prod-oil')?.stock, 18);

    // Device 1 logs a shop expense; verify sync returns it
    const exp = {
      id: 'exp-1',
      title: 'Milk Van',
      category: 'Milk / Dairy Van',
      amount: 950,
      paymentMode: 'cash',
      deviceId: 'dev-1',
      deviceName: 'Counter 1',
      createdAt: 3300,
      updatedAt: 3300
    };
    await fetch(`${baseUrl}/api/sync/KR-9090/push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        deviceId: 'dev-1',
        mutations: [{ id: 'm8', entityType: 'expense', entityId: exp.id, payload: exp, createdAt: 3300 }]
      })
    });
    const snapRes4 = await fetch(`${baseUrl}/api/sync/KR-9090?since=0`);
    const snap4 = await snapRes4.json();
    assert.equal(snap4.expenses.find((e) => e.id === 'exp-1')?.amount, 950);

    ws2.close();
  } finally {
    await srv.close();
  }
});

test('MRP savings, bundle pack deals, expiry status, voice query parser, and WhatsApp validation', async () => {
  const eggs = {
    id: 'prod-eggs',
    name: 'Farm Eggs',
    aliases: 'gudlu,eggs',
    price: 7,
    mrp: 8,
    packQty: 30,
    packPrice: 195,
    unit: 'pcs'
  };
  const pricing = computeLinePricing(eggs, 32);
  // 1 tray (30 = 195) + 2 loose (14) = 209; MRP = 32 * 8 = 256 -> savings 47
  assert.equal(pricing.lineTotal, 209);
  assert.equal(pricing.savings, 47);
  assert.equal(pricing.packDealApplied, true);

  const now = Date.UTC(2026, 11, 6, 10, 0, 0);
  assert.equal(getExpiryStatus('2026-12-05', now)?.status, 'expired');
  assert.equal(getExpiryStatus('2026-12-09', now)?.status, 'soon');
  assert.equal(getExpiryStatus('2026-12-25', now)?.status, 'ok');

  const catalog = [
    { id: 'rice', name: 'Sona Masoori Rice', aliases: 'biyyam,rice', unit: 'kg', price: 58 },
    { id: 'dal', name: 'Toor Dal', aliases: 'pappu,dal', unit: 'kg', price: 155 }
  ];
  const voice1 = parseVoiceItemQuery('2 kg sona rice', catalog);
  assert.equal(voice1.product?.id, 'rice');
  assert.equal(voice1.qty, 2);

  const voice2 = parseVoiceItemQuery('500g pappu', catalog);
  assert.equal(voice2.product?.id, 'dal');
  assert.equal(voice2.qty, 0.5);

  const csvOut = billsToCsv([
    {
      billNumber: 'C1-100',
      createdAt: now,
      deviceName: 'Counter 1',
      status: 'completed',
      paymentMode: 'cash',
      subtotal: 209,
      discount: 0,
      total: 209,
      cashPaid: 209,
      upiPaid: 0,
      udhaarAmount: 0,
      totalSavings: 47,
      items: [{ name: 'Farm Eggs', qty: 32 }]
    }
  ]);
  assert.ok(csvOut.includes('C1-100'));
  assert.ok(csvOut.includes('Farm Eggs x32'));

  const missingPhone = await dispatchWhatsAppPayload({ mode: 'meta', phone: '', message: 'hi' });
  assert.equal(missingPhone.status, 400);
  const missingCreds = await dispatchWhatsAppPayload({
    mode: 'meta',
    phone: '9876543210',
    message: 'Bill ₹100'
  });
  assert.equal(missingCreds.status, 400);
});

test('Khata WhatsApp itemized bill, full statement reminder, and payment receipt', () => {
  const settings = {
    shopName: 'Kalyani Kirana & General Store',
    upiId: 'kalyani@upi',
    whatsappTemplateStyle: 'detailed'
  };
  const customer = {
    id: 'cust-1',
    name: 'Ramesh',
    phone: '9876543210',
    balance: 350
  };
  const bill = {
    billNumber: 'KH-101',
    createdAt: Date.UTC(2026, 11, 6, 10, 30, 0),
    customerName: 'Ramesh',
    customerPhone: '9876543210',
    items: [
      { name: 'Toor Dal', qty: 1.5, unit: 'kg', unitPrice: 150, lineTotal: 225 },
      { name: 'Milk', qty: 2, unit: 'pcs', unitPrice: 30, lineTotal: 60 }
    ],
    subtotal: 285,
    discount: 0,
    total: 285,
    totalSavings: 0,
    paymentMode: 'udhaar',
    cashPaid: 0,
    upiPaid: 0,
    udhaarAmount: 285,
    note: 'Evening delivery'
  };

  const billText = formatWhatsAppBillText(bill, settings, {
    previousBalance: 65,
    newCustomerBalance: 350
  });
  assert.ok(billText.includes('Previous Khata: ₹65'));
  assert.ok(billText.includes('Total Pending Khata Balance: *₹350*'));
  assert.ok(billText.includes('Note: Evening delivery'));
  assert.ok(billText.includes('Pay via UPI: kalyani@upi'));
  assert.ok(!billText.includes('•'));
  assert.ok(!/\p{Extended_Pictographic}/u.test(billText));

  const bilingualText = formatWhatsAppBillText(
    bill,
    { ...settings, whatsappTemplateStyle: 'bilingual' },
    { previousBalance: 65, newCustomerBalance: 350 }
  );
  assert.ok(bilingualText.includes('మొత్తం బాకీ / Total Pending Khata: *₹350*'));
  assert.ok(!bilingualText.includes('•'));

  const payments = [
    {
      id: 'kpay-1',
      customerId: 'cust-1',
      amount: 100,
      mode: 'upi',
      createdAt: Date.UTC(2026, 11, 6, 11, 0, 0)
    }
  ];
  const statement = formatWhatsAppKhataReminder(customer, settings, [bill], payments);
  assert.ok(statement.includes('*KHATA STATEMENT & REMINDER*'));
  assert.ok(statement.includes('KH-101'));
  assert.ok(statement.includes('Toor Dal: 1.5 kg x ₹150 = ₹225'));
  assert.ok(statement.includes('Bill Total: *₹285*'));
  assert.ok(statement.includes('(UPI) - Paid *₹100*'));
  assert.ok(statement.includes('*TOTAL PENDING KHATA: ₹350*'));
  assert.ok(statement.includes('Pay via UPI: kalyani@upi'));
  assert.ok(!statement.includes('•'));
  assert.ok(!/\p{Extended_Pictographic}/u.test(statement));

  const payReceipt = formatWhatsAppKhataPaymentReceipt(customer, payments[0], 250, settings);
  assert.ok(payReceipt.includes('*KHATA PAYMENT RECEIPT*'));
  assert.ok(payReceipt.includes('Amount Paid: *₹100*'));
  assert.ok(payReceipt.includes('Remaining Khata Balance: *₹250*'));
  assert.ok(payReceipt.includes('UPI ID for remaining balance: kalyani@upi'));
  assert.ok(!payReceipt.includes('•'));
  assert.ok(!/\p{Extended_Pictographic}/u.test(payReceipt));
});

test('Voice field normalizers parse spoken product titles, numbers, digits, aliases, and UPI IDs', () => {
  assert.equal(normalizeSpokenForField('good day cashew 100g', 'title'), 'Good Day Cashew 100g');
  assert.equal(normalizeSpokenForField('sona masoori rice 2 kg', 'title'), 'Sona Masoori Rice 2 kg');
  assert.equal(normalizeSpokenForField('బిస్కెట్', 'telugu'), 'బిస్కెట్');

  assert.equal(parseSpokenNumber('twenty five rupees'), '25');
  assert.equal(parseSpokenNumber('two fifty'), '250');
  assert.equal(parseSpokenNumber('one hundred and twenty'), '120');
  assert.equal(parseSpokenNumber('two point five'), '2.5');
  assert.equal(parseSpokenNumber('half'), '0.5');
  assert.equal(parseSpokenNumber('₹195 only'), '195');

  assert.equal(parseSpokenDigits('nine eight seven six 543210'), '9876543210');
  assert.equal(parseSpokenDigits('890 1058 851 124'), '8901058851124');

  assert.equal(normalizeSpokenForField('9848012345 at ybl', 'upi'), '9848012345@ybl');
  assert.equal(
    normalizeSpokenForField('chawal comma rice', 'aliases', 'biyyam'),
    'biyyam, chawal, rice'
  );
});

test('Bilingual EN <-> Telugu mapper fills both product names from either language', () => {
  const fromEn = resolveBilingualProductNames('Good Day Cashew 100g');
  assert.equal(fromEn.nameEn, 'Good Day Cashew 100g');
  assert.equal(fromEn.nameTe, 'గుడ్ డే జీడిపప్పు 100g');

  const fromTe = resolveBilingualProductNames('కంది పప్పు');
  assert.equal(fromTe.nameEn, 'Toor Dal (Kandi Pappu)');
  assert.equal(fromTe.nameTe, 'కంది పప్పు');

  const fromTeMix = resolveBilingualProductNames('గుడ్ డే బిస్కెట్');
  assert.equal(fromTeMix.nameEn, 'Good Day Biscuit');
  assert.equal(fromTeMix.nameTe, 'గుడ్ డే బిస్కెట్');

  const fromRomanTe = resolveBilingualProductNames('biyyam');
  assert.equal(fromRomanTe.nameEn, 'Rice (Biyyam)');
  assert.equal(fromRomanTe.nameTe, 'బియ్యం');

  // Phonetic fallback for unknown words in either script
  const unknownEn = translateEnglishToTelugu('Kalyani Gold');
  assert.ok(/[\u0C00-\u0C7F]/.test(unknownEn));
  const unknownTe = translateTeluguToEnglish('కల్యాణి');
  assert.equal(unknownTe, 'Kalyani');
});

test('Vercel serverless sync store handles offline timestamps, LWW product sync, stock, and missing DB guidance', async () => {
  assert.equal(detectVercelBackendConfig({}).kind, 'none');
  assert.equal(
    detectVercelBackendConfig({ UPSTASH_REDIS_REST_URL: 'https://r.upstash.io', UPSTASH_REDIS_REST_TOKEN: 'tok' }).kind,
    'kv'
  );
  assert.equal(
    detectVercelBackendConfig({ SUPABASE_URL: 'https://abc.supabase.co', SUPABASE_ANON_KEY: 'key' }).kind,
    'supabase'
  );

  const healthNone = await handleVercelHealth({});
  assert.equal(healthNone.json.ok, false);
  assert.equal(healthNone.json.needsDatabase, true);
  const pushNone = await handleVercelSyncPush('KR-100', { mutations: [] }, {});
  assert.equal(pushNone.status, 503);
  assert.equal(pushNone.json.needsDatabase, true);
  const pullNone = await handleVercelSyncPull('KR-100', 0, {});
  assert.equal(pullNone.status, 503);

  // Device 1 creates product while offline at t=1000, pushes at t=5000; Device 2 pulls at since=4500
  const empty = createEmptyShopSnapshot();
  const { snapshot: snap1, response: res1 } = applyMutationsToShopSnapshot(
    empty,
    [
      {
        id: 'mut-prod-1',
        entityType: 'product',
        entityId: 'p-goodday',
        payload: { id: 'p-goodday', name: 'Good Day 100g', price: 25, stock: 20, unit: 'pkt', updatedAt: 1000 }
      },
      {
        id: 'mut-cust-1',
        entityType: 'customer',
        entityId: 'c-1',
        payload: { id: 'c-1', name: 'Suresh', phone: '9876543210', balance: 0, updatedAt: 1000 }
      }
    ],
    5000
  );
  assert.deepEqual(res1.ackIds, ['mut-prod-1', 'mut-cust-1']);

  const pullDev2 = extractBundleSince(snap1, 4500, 5100);
  assert.equal(pullDev2.products.length, 1);
  assert.equal(pullDev2.products[0].name, 'Good Day 100g');
  assert.equal(pullDev2.products[0].updatedAt, 5000);

  // Device 2 sells 2 Good Day on Udhaar at t=6000; Device 1 pulls updated stock (18) & customer balance (50)
  const { snapshot: snap2 } = applyMutationsToShopSnapshot(
    snap1,
    [
      {
        id: 'mut-bill-1',
        entityType: 'bill',
        entityId: 'b-1',
        payload: {
          id: 'b-1',
          billNumber: 'C2-101',
          items: [{ productId: 'p-goodday', name: 'Good Day 100g', qty: 2, unitPrice: 25, lineTotal: 50 }],
          total: 50,
          udhaarAmount: 50,
          customerId: 'c-1',
          status: 'completed',
          createdAt: 6000,
          updatedAt: 6000
        }
      }
    ],
    6000
  );
  const pullDev1 = extractBundleSince(snap2, 5500, 6100);
  assert.equal(pullDev1.products.find((p) => p.id === 'p-goodday')?.stock, 18);
  assert.equal(pullDev1.customers.find((c) => c.id === 'c-1')?.balance, 50);
});
