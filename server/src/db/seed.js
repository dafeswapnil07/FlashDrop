import { config } from '../config/index.js';
import { hashPassword } from '../utils/crypto.js';

function makeProductSvg(title, subtitle, accentA, accentB) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${accentA}"/>
        <stop offset="100%" stop-color="${accentB}"/>
      </linearGradient>
    </defs>
    <rect width="640" height="420" rx="24" fill="url(#g)"/>
    <circle cx="520" cy="90" r="110" fill="rgba(255,255,255,0.08)"/>
    <circle cx="110" cy="340" r="130" fill="rgba(255,255,255,0.06)"/>
    <rect x="44" y="44" width="132" height="32" rx="16" fill="rgba(255,255,255,0.16)"/>
    <text x="110" y="65" text-anchor="middle" font-family="system-ui,sans-serif" font-size="13" font-weight="700" fill="#ffffff">${subtitle}</text>
    <text x="48" y="235" font-family="system-ui,sans-serif" font-size="34" font-weight="800" fill="#ffffff">${title}</text>
    <text x="48" y="275" font-family="system-ui,sans-serif" font-size="16" fill="rgba(255,255,255,0.82)">FlashDrop Verified Hardware</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function buildSeedData() {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();

  const users = [
    {
      id: 'usr-admin-1',
      name: 'FlashDrop Admin',
      email: config.adminEmail.toLowerCase(),
      passwordHash: hashPassword(config.adminPassword),
      role: 'admin',
      createdAt: nowIso,
    },
    {
      id: 'usr-cust-1',
      name: 'Aarav Kulkarni',
      email: 'aarav@flashdrop.io',
      passwordHash: hashPassword('Customer@123'),
      role: 'customer',
      createdAt: nowIso,
    },
    {
      id: 'usr-cust-2',
      name: 'Priya Nair',
      email: 'priya@flashdrop.io',
      passwordHash: hashPassword('Customer@123'),
      role: 'customer',
      createdAt: nowIso,
    },
  ];

  const products = [
    {
      id: 'prod-novapro-x1',
      name: 'NovaPro X1 5G Flagship',
      description:
        '120Hz LTPO AMOLED smartphone with Snapdragon 8-series silicon, 256GB UFS 4.0 storage, and 80W fast charging.',
      price: 59999,
      image: makeProductSvg('NovaPro X1 5G', 'SMARTPHONE', '#0f172a', '#2563eb'),
      stock: 25,
      reservedStock: 0,
      soldStock: 0,
      category: 'Smartphones',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-pulsepods-anc',
      name: 'PulsePods Studio ANC',
      description:
        'Lossless wireless over-ear headphones featuring adaptive -45dB noise cancellation and 48-hour battery life.',
      price: 14999,
      image: makeProductSvg('PulsePods Studio', 'AUDIO', '#1e1b4b', '#7c3aed'),
      stock: 12,
      reservedStock: 0,
      soldStock: 0,
      category: 'Audio',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-zenbook-air14',
      name: 'AeroBook Pro 14 OLED',
      description:
        'Ultralight aluminum developer laptop with 32GB unified memory, 1TB NVMe SSD, and 2.8K 120Hz OLED display.',
      price: 109999,
      image: makeProductSvg('AeroBook Pro 14', 'LAPTOP', '#064e3b', '#0d9488'),
      stock: 8,
      reservedStock: 0,
      soldStock: 0,
      category: 'Laptops',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-chronowatch-s3',
      name: 'ChronoWatch S3 Titanium',
      description:
        'Sapphire-glass fitness & ECG smartwatch with dual-band GPS and 10-day battery endurance.',
      price: 22999,
      image: makeProductSvg('ChronoWatch S3', 'WEARABLE', '#451a03', '#d97706'),
      stock: 4,
      reservedStock: 0,
      soldStock: 0,
      category: 'Wearables',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-vortex-mech',
      name: 'VortexMech 75% Keyboard',
      description:
        'Gasket-mounted hot-swappable mechanical keyboard with CNC aluminum chassis and tri-mode wireless.',
      price: 9499,
      image: makeProductSvg('VortexMech 75%', 'PERIPHERAL', '#3f1d38', '#db2777'),
      stock: 30,
      reservedStock: 0,
      soldStock: 0,
      category: 'Accessories',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-titan-gpu-dock',
      name: 'TitanDock Thunderbolt 4 Hub',
      description:
        '14-in-1 desktop workstation dock with dual 4K60 display support, 2.5GbE Ethernet, and 100W PD.',
      price: 12999,
      image: makeProductSvg('TitanDock TB4', 'ACCESSORY', '#1e293b', '#475569'),
      stock: 18,
      reservedStock: 0,
      soldStock: 0,
      category: 'Accessories',
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const flashSales = [
    {
      id: 'fs-novapro-drop',
      productId: 'prod-novapro-x1',
      salePrice: 44999,
      startTime: new Date(now - 10 * 60 * 1000).toISOString(),
      endTime: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
      saleStock: 25,
      soldCount: 0,
      status: 'active',
    },
    {
      id: 'fs-pulsepods-drop',
      productId: 'prod-pulsepods-anc',
      salePrice: 8999,
      startTime: new Date(now - 5 * 60 * 1000).toISOString(),
      endTime: new Date(now + 90 * 60 * 1000).toISOString(),
      saleStock: 12,
      soldCount: 0,
      status: 'active',
    },
    {
      id: 'fs-vortex-upcoming',
      productId: 'prod-vortex-mech',
      salePrice: 6499,
      startTime: new Date(now + 3 * 60 * 60 * 1000).toISOString(),
      endTime: new Date(now + 6 * 60 * 60 * 1000).toISOString(),
      saleStock: 20,
      soldCount: 0,
      status: 'scheduled',
    },
  ];

  const inventoryLogs = products.map((p, idx) => ({
    id: `log-seed-${idx + 1}`,
    productId: p.id,
    operation: 'INITIAL_SEED',
    quantity: p.stock,
    previousStock: 0,
    newStock: p.stock,
    referenceId: 'seed',
    createdAt: nowIso,
  }));

  return { users, products, flashSales, inventoryLogs };
}
