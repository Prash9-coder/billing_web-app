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

export function computeCartTotals(items, discountInput = 0) {
  const subtotal = roundCurrency(items.reduce((sum, item) => sum + item.lineTotal, 0));
  const safeDiscount = Math.max(0, Math.min(subtotal, roundCurrency(discountInput || 0)));
  const total = roundCurrency(Math.max(0, subtotal - safeDiscount));
  return { subtotal, discount: safeDiscount, total };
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

export function formatWhatsAppBillText(bill, settings) {
  const dateStr = new Date(bill.createdAt).toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  });
  const lines = [
    `*${settings.shopName || 'Kirana Store'}*`,
    ...(settings.shopAddress ? [settings.shopAddress] : []),
    `Bill: ${bill.billNumber} | ${dateStr}`,
    '------------------------'
  ];

  for (const item of bill.items) {
    lines.push(
      `${item.name} (${item.qty} ${item.unit} x ₹${item.unitPrice}) = ${formatRupees(item.lineTotal)}`
    );
  }

  lines.push('------------------------');
  if (bill.discount > 0) {
    lines.push(`Subtotal: ${formatRupees(bill.subtotal)}`);
    lines.push(`Discount: -${formatRupees(bill.discount)}`);
  }
  lines.push(`*Total: ${formatRupees(bill.total)}*`);
  lines.push(`Paid via: ${bill.paymentMode.toUpperCase()}`);

  if (bill.udhaarAmount > 0) {
    lines.push(`Udhaar Added: ${formatRupees(bill.udhaarAmount)}`);
  }
  lines.push('Thank you! Visit again.');
  return lines.join('\n');
}

export function formatWhatsAppKhataReminder(customer, settings) {
  return [
    `Namaste ${customer.name},`,
    `Friendly reminder from *${settings.shopName || 'Kirana Store'}*.`,
    `Pending Udhaar balance: *${formatRupees(customer.balance)}*`,
    ...(settings.upiId ? [`You can pay via UPI: ${settings.upiId}`] : []),
    'Thank you!'
  ].join('\n');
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
    'name,nameTe,barcode,category,price,costPrice,unit,stock,lowStockThreshold,isLoose,aliases';
  const rows = products
    .filter((p) => !p.deleted)
    .map((p) =>
      [
        p.name,
        p.nameTe ?? '',
        p.barcode ?? '',
        p.category,
        p.price,
        p.costPrice ?? '',
        p.unit,
        p.stock,
        p.lowStockThreshold,
        p.isLoose ? 'true' : 'false',
        p.aliases ?? ''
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
    const costRaw = Number(get('costprice'));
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
      costPrice: Number.isFinite(costRaw) && costRaw > 0 ? roundCurrency(costRaw) : undefined,
      unit,
      stock: roundStock(stock),
      lowStockThreshold: lowStock,
      isLoose,
      quickFavorite: isLoose,
      aliases: get('aliases') || undefined,
      updatedAt: now + i
    });
  }

  return parsed;
}
