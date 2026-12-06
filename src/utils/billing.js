export function roundCurrency(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundStock(value) {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

export function formatRupees(amount) {
  const rounded = roundCurrency(amount);
  return Number.isInteger(rounded) ? `₹${rounded}` : `₹${rounded.toFixed(2)}`;
}

export function generateId(prefix) {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function generateShopCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `KR-${num}`;
}

export function generateBillNumber(deviceName) {
  const tag =
    deviceName
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 3) || 'POS';
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const sec = String(now.getSeconds()).padStart(2, '0');
  return `${tag}-${hh}${mm}${sec}`;
}

export function computeLinePricing(product, qty) {
  const safeQty = Math.max(0, Number(qty) || 0);
  const price = Math.max(0, Number(product.price) || 0);
  const packQty = Number(product.packQty) || 0;
  const packPrice = Number(product.packPrice) || 0;

  let lineTotal = roundCurrency(safeQty * price);
  let packDealApplied = false;

  if (packQty > 1 && packPrice > 0 && safeQty >= packQty) {
    const packs = Math.floor((safeQty + 1e-9) / packQty);
    const rem = roundStock(safeQty - packs * packQty);
    const bundleTotal = roundCurrency(packs * packPrice + rem * price);
    if (bundleTotal < lineTotal) {
      lineTotal = bundleTotal;
      packDealApplied = true;
    }
  }

  const mrpUnit = product.mrp && product.mrp > price ? Number(product.mrp) : price;
  const mrpTotal = roundCurrency(Math.max(lineTotal, safeQty * mrpUnit));
  const savings = roundCurrency(Math.max(0, mrpTotal - lineTotal));

  return { lineTotal, mrpTotal, savings, packDealApplied };
}

export function computeCartTotals(items, discountInput = 0) {
  const subtotal = roundCurrency(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const safeDiscount = Math.max(0, Math.min(subtotal, roundCurrency(discountInput || 0)));
  const total = roundCurrency(Math.max(0, subtotal - safeDiscount));
  const itemSavings = roundCurrency(items.reduce((sum, item) => sum + (item.savings || 0), 0));
  const totalSavings = roundCurrency(itemSavings + safeDiscount);
  return { subtotal, discount: safeDiscount, total, totalSavings };
}

export function calculateChange(total, cashReceived) {
  if (cashReceived <= total) return 0;
  return roundCurrency(cashReceived - total);
}

export function buildUpiPaymentUri({ upiId, payeeName, amount, billNumber }) {
  const pa = upiId.trim();
  if (!pa) return '';
  const pn = payeeName.trim() || 'Kirana Shop';
  const am = roundCurrency(Math.max(0, amount)).toFixed(2);
  const tn = `Bill ${billNumber}`;
  const query = new URLSearchParams({
    pa,
    pn,
    am,
    cu: 'INR',
    tn
  });
  return `upi://pay?${query.toString()}`;
}

export function getExpiryStatus(expiryDateStr, nowMs = Date.now()) {
  if (!expiryDateStr || typeof expiryDateStr !== 'string') return null;
  const parsed = Date.parse(`${expiryDateStr.trim()}T23:59:59`);
  if (!Number.isFinite(parsed)) return null;
  const todayStart = new Date(nowMs);
  todayStart.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((parsed - todayStart.getTime()) / (1000 * 60 * 60 * 24)) - 1;
  if (diffDays <= 0) return { status: 'expired', daysLeft: diffDays };
  if (diffDays <= 5) return { status: 'soon', daysLeft: diffDays };
  return { status: 'ok', daysLeft: diffDays };
}

export function parseVoiceItemQuery(transcript, products) {
  const raw = (transcript || '').trim().toLowerCase();
  if (!raw) return { qty: 1, product: null, queryText: '' };

  let normalized = raw
    .replace(/\bhalf\b|\bara\b/g, '0.5')
    .replace(/\bquarter\b|\bpavu\b/g, '0.25')
    .replace(/\bone\b|\boka\b/g, '1')
    .replace(/\btwo\b|\brendu\b/g, '2')
    .replace(/\bthree\b|\bmoodu\b/g, '3')
    .replace(/\bfive\b|\baidu\b/g, '5');

  let qty = 1;
  let spokenUnit = null;

  const qtyUnitMatch = normalized.match(
    /^(\d+(?:\.\d+)?)\s*(kg|kilo|kilos|g|gm|gms|gram|grams|l|ltr|liter|litre|ml|pkt|packet|packets|pc|pcs)?\b\s*(.*)$/i
  );
  if (qtyUnitMatch) {
    const parsedNum = Number(qtyUnitMatch[1]);
    if (Number.isFinite(parsedNum) && parsedNum > 0) {
      qty = parsedNum;
      spokenUnit = qtyUnitMatch[2]?.toLowerCase() || null;
      normalized = (qtyUnitMatch[3] || '').trim();
    }
  }

  const queryText = normalized.trim();
  if (!queryText) return { qty, product: null, queryText: raw };

  const tokens = queryText.split(/\s+/).filter(Boolean);
  let best = null;
  let bestScore = 0;

  for (const prod of products) {
    if (prod.deleted) continue;
    const hay = `${prod.name} ${prod.nameTe ?? ''} ${prod.aliases ?? ''} ${prod.category}`.toLowerCase();
    let score = 0;
    if (hay.includes(queryText)) score += 10;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 3;
    }
    if (score > bestScore) {
      bestScore = score;
      best = prod;
    }
  }

  if (best && spokenUnit) {
    if ((spokenUnit === 'g' || spokenUnit === 'gm' || spokenUnit === 'gms' || spokenUnit === 'gram' || spokenUnit === 'grams') && best.unit === 'kg') {
      qty = roundStock(qty / 1000);
    } else if (spokenUnit === 'ml' && best.unit === 'L') {
      qty = roundStock(qty / 1000);
    }
  }

  return { qty, product: bestScore >= 3 ? best : null, queryText };
}

export const WHATSAPP_TEMPLATE_STYLES = [
  { id: 'detailed', label: 'Detailed E-Receipt (Recommended)' },
  { id: 'bilingual', label: 'Telugu + English Receipt (తెలుగు + EN)' },
  { id: 'compact', label: 'Short / Compact Receipt' }
];

export function formatWhatsAppBillText(bill, settings, extra = {}) {
  const style = settings?.whatsappTemplateStyle || 'detailed';
  const dateStr = new Date(bill.createdAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
  const shopName = settings?.shopName || 'Kalyani Kirana & General Store';
  const shopNameTe = settings?.shopNameTe || 'కళ్యాణి కిరాణా & జనరల్ స్టోర్';
  const customerLine = bill.customerName
    ? `${bill.customerName}${bill.customerPhone ? ` (${bill.customerPhone})` : ''}`
    : bill.customerPhone || '';

  if (style === 'compact') {
    const lines = [
      `*${shopName}*`,
      `Bill *#${bill.billNumber}* | ${dateStr}`,
      ...(customerLine ? [`Customer: *${customerLine}*`] : []),
      '------------------------',
      ...bill.items.map(
        (item, idx) =>
          `${idx + 1}. ${item.name} (${item.qty} ${item.unit}) = *${formatRupees(item.lineTotal)}*`
      ),
      '------------------------',
      ...(bill.discount > 0 ? [`Discount: -${formatRupees(bill.discount)}`] : []),
      `*TOTAL: ${formatRupees(bill.total)}* (${bill.paymentMode.toUpperCase()})`,
      ...(bill.udhaarAmount > 0 && extra?.newCustomerBalance !== undefined
        ? [`Total Pending Khata: *${formatRupees(extra.newCustomerBalance)}*`]
        : []),
      ...((bill.totalSavings || 0) > 0
        ? [`*You Saved: ${formatRupees(bill.totalSavings)}*`]
        : []),
      ...(bill.note ? [`Note: ${bill.note}`] : []),
      'Thank you! Visit again.'
    ];
    return lines.join('\n');
  }

  if (style === 'bilingual') {
    const lines = [
      `*${shopName}*`,
      `*${shopNameTe}*`,
      ...(settings?.shopAddress ? [`Address: ${settings.shopAddress}`] : []),
      ...(settings?.ownerPhone ? [`Phone: ${settings.ownerPhone}`] : []),
      '------------------------',
      `*బిల్లు / E-BILL: #${bill.billNumber}*`,
      `Date: ${dateStr}`,
      ...(customerLine ? [`కస్టమర్ / Customer: *${customerLine}*`] : []),
      '------------------------',
      '*సరుకుల వివరాలు / ITEMS*',
      ...bill.items.map(
        (item, idx) =>
          `${idx + 1}. ${item.nameTe ? `${item.nameTe} (${item.name})` : item.name}\n   ${item.qty} ${item.unit} x ${formatRupees(item.unitPrice)} = *${formatRupees(item.lineTotal)}*`
      ),
      '------------------------',
      ...(bill.discount > 0
        ? [
            `Subtotal: ${formatRupees(bill.subtotal)}`,
            `Discount: -${formatRupees(bill.discount)}`
          ]
        : []),
      ...((bill.totalSavings || 0) > 0
        ? [`*మీ ఆదా / You Saved: ${formatRupees(bill.totalSavings)}*`]
        : []),
      `*మొత్తం / GRAND TOTAL: ${formatRupees(bill.total)}*`,
      `చెల్లింపు / Paid via: *${bill.paymentMode.toUpperCase()}*`,
      ...(bill.udhaarAmount > 0
        ? [`అప్పు / Udhaar Added: *${formatRupees(bill.udhaarAmount)}*`]
        : []),
      ...(bill.udhaarAmount > 0 && extra?.previousBalance !== undefined
        ? [`పాత అప్పు / Previous Khata: ${formatRupees(extra.previousBalance)}`]
        : []),
      ...(bill.udhaarAmount > 0 && extra?.newCustomerBalance !== undefined
        ? [`మొత్తం బాకీ / Total Pending Khata: *${formatRupees(extra.newCustomerBalance)}*`]
        : []),
      ...(bill.note ? [`Note: ${bill.note}`] : []),
      '------------------------',
      '*ధన్యవాదాలు! మళ్ళీ విచ్చేయండి.*',
      `_${shopName}_`
    ];
    return lines.join('\n');
  }

  // Default: Detailed E-Receipt (pure clean characters — zero broken emojis or dots)
  const lines = [
    `*${shopName.toUpperCase()}*`,
    ...(settings?.shopAddress ? [`Address: ${settings.shopAddress}`] : []),
    ...(settings?.ownerPhone ? [`Phone: ${settings.ownerPhone}`] : []),
    '------------------------',
    '*DIGITAL BILL RECEIPT*',
    `Bill No: *#${bill.billNumber}*`,
    `Date: ${dateStr}`,
    ...(customerLine ? [`Customer: *${customerLine}*`] : []),
    '------------------------',
    '*ITEMS PURCHASED*',
    ...bill.items.map(
      (item, idx) =>
        `${idx + 1}. ${item.name}\n   ${item.qty} ${item.unit} x ${formatRupees(item.unitPrice)} = *${formatRupees(item.lineTotal)}*`
    ),
    '------------------------',
    ...(bill.discount > 0
      ? [
          `Subtotal: ${formatRupees(bill.subtotal)}`,
          `Discount: -${formatRupees(bill.discount)}`
        ]
      : []),
    ...((bill.totalSavings || 0) > 0
      ? [`*YOU SAVED: ${formatRupees(bill.totalSavings)}*`]
      : []),
    `*GRAND TOTAL: ${formatRupees(bill.total)}*`,
    `Payment: *${bill.paymentMode.toUpperCase()}*`,
    ...(bill.paymentMode === 'split'
      ? [`(Cash ${formatRupees(bill.cashPaid)} + UPI ${formatRupees(bill.upiPaid)})`]
      : []),
    ...(bill.udhaarAmount > 0 ? [`Udhaar Added: *${formatRupees(bill.udhaarAmount)}*`] : []),
    ...(bill.udhaarAmount > 0 && extra?.previousBalance !== undefined
      ? [`Previous Khata: ${formatRupees(extra.previousBalance)}`]
      : []),
    ...(bill.udhaarAmount > 0 && extra?.newCustomerBalance !== undefined
      ? [`Total Pending Khata Balance: *${formatRupees(extra.newCustomerBalance)}*`]
      : []),
    ...(bill.note ? [`Note: ${bill.note}`] : []),
    ...(bill.udhaarAmount > 0 && settings?.upiId
      ? [`Pay via UPI: ${settings.upiId}`]
      : []),
    '------------------------',
    '_Thank you for shopping with us!_',
    `_Visit again - ${shopName}_`
  ];
  return lines.join('\n');
}

function formatWaDateTime(ts) {
  return new Date(ts || Date.now()).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  });
}

export function formatWhatsAppKhataReminder(
  customer,
  settings = {},
  customerBills = [],
  customerPayments = []
) {
  const shopName = settings?.shopName || 'Kirana Store';
  const udhaarBills = [...(customerBills || [])]
    .filter((b) => (b.udhaarAmount || 0) > 0 || b.paymentMode === 'udhaar')
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const payments = [...(customerPayments || [])].sort(
    (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
  );

  const lines = [
    `*${shopName}*`,
    '*KHATA STATEMENT & REMINDER*',
    `Customer: *${customer.name}*${customer.phone ? ` (${customer.phone})` : ''}`,
    `Date: ${formatWaDateTime(Date.now())}`
  ];

  if (udhaarBills.length > 0) {
    lines.push('------------------------');
    lines.push('*KHATA BILLS & ITEMS TAKEN*');
    const recentBills = udhaarBills.slice(0, 8);
    recentBills.forEach((bill, bIdx) => {
      const billAmt = bill.udhaarAmount > 0 ? bill.udhaarAmount : bill.total;
      lines.push(
        `${bIdx + 1}. *${formatWaDateTime(bill.createdAt)}* (${bill.billNumber || 'Khata'})`
      );
      (bill.items || []).forEach((item, iIdx) => {
        lines.push(
          `   ${iIdx + 1}) ${item.name}: ${item.qty} ${item.unit || 'pcs'} x ${formatRupees(item.unitPrice)} = ${formatRupees(item.lineTotal)}`
        );
      });
      if (bill.note) {
        lines.push(`   Note: ${bill.note}`);
      }
      if (bill.paymentMode === 'split') {
        lines.push(
          `   Bill Total: ${formatRupees(bill.total)} | Udhaar: *${formatRupees(billAmt)}*`
        );
      } else {
        lines.push(`   Bill Total: *${formatRupees(bill.total || billAmt)}*`);
      }
    });
    if (udhaarBills.length > 8) {
      lines.push(`(+ ${udhaarBills.length - 8} older Khata bills)`);
    }
  }

  if (payments.length > 0) {
    lines.push('------------------------');
    lines.push('*RECENT PAYMENTS RECEIVED*');
    payments.slice(0, 5).forEach((p, idx) => {
      lines.push(
        `${idx + 1}. ${formatWaDateTime(p.createdAt)} (${(p.mode || 'cash').toUpperCase()}) - Paid *${formatRupees(p.amount)}*`
      );
    });
  }

  lines.push('------------------------');
  if (udhaarBills.length > 0) {
    const totalBilled = udhaarBills.reduce(
      (sum, b) => sum + (b.udhaarAmount || b.total || 0),
      0
    );
    lines.push(`Total Khata Bills: ${formatRupees(totalBilled)}`);
  }
  if (payments.length > 0) {
    const totalPaid = payments.reduce((sum, p) => sum + (p.amount || 0), 0);
    lines.push(`Total Payments Received: ${formatRupees(totalPaid)}`);
  }
  lines.push(`*TOTAL PENDING KHATA: ${formatRupees(customer.balance)}*`);
  if (settings?.upiId) {
    lines.push(`Pay via UPI: ${settings.upiId}`);
  }
  lines.push('------------------------');
  lines.push('Thank you!');
  lines.push(`_${shopName}_`);

  return lines.join('\n');
}

export function formatWhatsAppKhataPaymentReceipt(
  customer,
  payment,
  remainingBalance,
  settings = {}
) {
  const shopName = settings?.shopName || 'Kirana Store';
  const lines = [
    `*${shopName}*`,
    '*KHATA PAYMENT RECEIPT*',
    `Customer: *${customer.name}*${customer.phone ? ` (${customer.phone})` : ''}`,
    `Date: ${formatWaDateTime(payment.createdAt)}`,
    '------------------------',
    `Amount Paid: *${formatRupees(payment.amount)}*`,
    `Payment Mode: *${(payment.mode || 'cash').toUpperCase()}*`,
    ...(payment.note ? [`Note: ${payment.note}`] : []),
    `Remaining Khata Balance: *${formatRupees(remainingBalance)}*`,
    ...(remainingBalance > 0 && settings?.upiId
      ? [`UPI ID for remaining balance: ${settings.upiId}`]
      : []),
    '------------------------',
    'Thank you for your payment!',
    `_${shopName}_`
  ];
  return lines.join('\n');
}

export function getRushPeriod(timestamp) {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 13) return 'morning';
  if (hour >= 13 && hour < 16) return 'afternoon';
  if (hour >= 16 && hour < 23) return 'evening';
  return 'night';
}

export function isSameDay(tsA, tsB) {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

const VALID_UNITS = ['pcs', 'kg', 'g', 'L', 'ml', 'pkt'];

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function productsToCsv(products) {
  const header =
    'name,nameTe,barcode,category,price,mrp,costPrice,packQty,packPrice,unit,stock,lowStockThreshold,expiryDate,isLoose,aliases';
  const rows = products
    .filter((p) => !p.deleted)
    .map((p) =>
      [
        p.name,
        p.nameTe ?? '',
        p.barcode ?? '',
        p.category,
        p.price,
        p.mrp ?? '',
        p.costPrice ?? '',
        p.packQty ?? '',
        p.packPrice ?? '',
        p.unit,
        p.stock,
        p.lowStockThreshold,
        p.expiryDate ?? '',
        p.isLoose ? 'true' : 'false',
        p.aliases ?? ''
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  return [header, ...rows].join('\n');
}

export function billsToCsv(bills) {
  const header =
    'billNumber,date,deviceName,status,paymentMode,subtotal,discount,total,cashPaid,upiPaid,udhaarAmount,totalSavings,customerName,items';
  const rows = bills.map((b) =>
    [
      b.billNumber,
      new Date(b.createdAt).toISOString(),
      b.deviceName,
      b.status,
      b.paymentMode,
      b.subtotal,
      b.discount,
      b.total,
      b.cashPaid,
      b.upiPaid,
      b.udhaarAmount,
      b.totalSavings ?? 0,
      b.customerName ?? '',
      b.items.map((i) => `${i.name} x${i.qty}`).join(' | ')
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  return [header, ...rows].join('\n');
}

function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseProductsCsv(csvText) {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const now = Date.now();
  const parsed = [];

  for (let i = 1; i < lines.length; i += 1) {
    const cells = splitCsvLine(lines[i]);
    const get = (col) => {
      const idx = headers.indexOf(col.toLowerCase());
      return idx >= 0 ? (cells[idx] ?? '').trim() : '';
    };
    const name = get('name');
    if (!name) continue;
    const rawUnit = get('unit');
    const unit = VALID_UNITS.includes(rawUnit) ? rawUnit : 'pcs';
    const price = Number(get('price')) || 0;
    const mrpRaw = Number(get('mrp'));
    const costRaw = Number(get('costprice'));
    const packQtyRaw = Number(get('packqty'));
    const packPriceRaw = Number(get('packprice'));
    const stock = Number(get('stock')) || 0;
    const lowStock = Number(get('lowstockthreshold')) || 5;
    const isLooseVal = get('isloose').toLowerCase();
    const isLoose = isLooseVal === 'true' || isLooseVal === '1' || isLooseVal === 'yes';

    parsed.push({
      id: generateId('prod'),
      name,
      nameTe: get('namete') || undefined,
      barcode: get('barcode') || undefined,
      category: get('category') || 'General',
      price: roundCurrency(price),
      mrp: Number.isFinite(mrpRaw) && mrpRaw > 0 ? roundCurrency(mrpRaw) : undefined,
      costPrice: Number.isFinite(costRaw) && costRaw > 0 ? roundCurrency(costRaw) : undefined,
      packQty: Number.isFinite(packQtyRaw) && packQtyRaw > 1 ? packQtyRaw : undefined,
      packPrice: Number.isFinite(packPriceRaw) && packPriceRaw > 0 ? roundCurrency(packPriceRaw) : undefined,
      unit,
      stock: roundStock(stock),
      lowStockThreshold: lowStock,
      expiryDate: get('expirydate') || undefined,
      isLoose,
      quickFavorite: isLoose,
      aliases: get('aliases') || undefined,
      updatedAt: now + i
    });
  }

  return parsed;
}
