#!/usr/bin/env node
// node scripts/seed-sigenstor-neo.mjs /path/to/private-apex-prices.json [--apply]
// Without --apply, validate and preview locally. Applying uses Firebase Admin ADC.
import { readFile } from 'node:fs/promises';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const BRAND = 'Sigenergy';
const APEX = 'https://apexpowersupplies.com/products/';
const NOT_HOMOLOGATED = 'De Belgische Synergrid-homologatie voor deze uitvoering is nog niet bevestigd.';
const FISCAL_NOTE = 'Laat bij een groenestroominstallatie met een omvormervermogen boven 10 kVA de btw-behandeling van de stroomlevering per dossier beoordelen.';

const controllers = [
  { version: '4.6 SP', sku: '11020059', power: 4.6, apparent: 5, maxPv: 13.8, backup: 9.2, efficiency: 97.9, european: '97,1%' },
  { version: '6.0 TP', sku: '11010311', power: 6, apparent: 6.6, maxPv: 18, backup: 12, efficiency: 99, european: '98,3%' },
  { version: '8.0 TP', sku: '11010313', power: 8, apparent: 8.8, maxPv: 24, backup: 16, efficiency: 99, european: '98,6%' },
  { version: '10.0 TP', sku: '11010314', power: 10, apparent: 11, maxPv: 30, backup: 20, efficiency: 99, european: '98,7%' },
  { version: '12.0 TP', sku: '11010315', power: 12, apparent: 13.2, maxPv: 30, backup: 24, efficiency: 99, european: '98,7%' },
].map(({ version, sku, power, apparent, maxPv, backup, efficiency, european }) => {
  const singlePhase = version.endsWith('SP');
  const slug = `sigenstor-neo-ec-${version.toLowerCase().replace(/[. ]/g, '-')}`;
  const homologation = singlePhase ? 'C10/26: GLV231-11-0005 (5.000 VA).' : NOT_HOMOLOGATED;
  return {
    slug,
    sku,
    category: 'omvormers',
    model: `SigenStor Neo EC ${version}`,
    description: [
      `${singlePhase ? 'Monofasige' : 'Driefasige'} hybride omvormer met ${power.toLocaleString('nl-BE')} kW nominaal AC-vermogen. Ondersteunt één tot zes SigenStor Neo BAT-modules.`,
      homologation,
      apparent > 10 ? FISCAL_NOTE : '',
    ].filter(Boolean).join(' '),
    isActive: singlePhase,
    gridCompatibility: [singlePhase ? '1x230' : '3x400+N'],
    gridCompatibilityEvidence: `Sigenergy SigenStor Neo EC: ${singlePhase ? '230 V monofasig' : '230/400 V, 3W+N+PE'}. ${homologation}`,
    specs: {
      inverterPowerKw: power,
      maxPvInputKw: maxPv,
      mpptCount: singlePhase ? 4 : 3,
      phases: singlePhase ? '1' : '3',
      efficiency,
      heightMm: 360,
      widthMm: 800,
      depthMm: singlePhase ? 235 : 240,
      ipRating: 'IP66',
      operatingTempMin: -40,
      operatingTempMax: 65,
      connectivity: 'WLAN, Ethernet, RS485, Bluetooth, Sub-1G, optionele Sigen CommMod',
      custom: {
        'Maximaal schijnbaar netvermogen': `${apparent.toLocaleString('nl-BE')} kVA`,
        'Back-uppiek (10 s, volgens systeemconfiguratie)': `${backup.toLocaleString('nl-BE')} kVA`,
        'MPPT-spanningsbereik': singlePhase ? '40–565 V' : '120–1.000 V',
        'Maximale ingangsstroom per MPPT': '22 A',
        'Europees rendement': european,
        'Gewicht volgens fabrikant': singlePhase ? '< 27 kg' : '< 30 kg',
      },
    },
  };
});

const products = [
  ...controllers,
  {
    slug: 'sigenstor-neo-bat-8-0',
    sku: '11130030',
    category: 'batterijen',
    model: 'SigenStor Neo BAT 8.0',
    description: 'Modulaire LiFePO4-batterij met 7,52 kWh bruikbare opslag. Combineer één tot zes modules met een SigenStor Neo-controller.',
    isActive: true,
    specs: {
      capacityKwh: 7.52,
      weightKg: 65,
      chemistry: 'LiFePO4',
      maxChargePowerW: 3800,
      maxDischargePowerW: 4800,
      peakPowerKw: 6,
      depthOfDischarge: 100,
      ipRating: 'IP66',
      operatingTempMin: -20,
      operatingTempMax: 55,
      heightMm: 295,
      widthMm: 800,
      depthMm: 235,
      custom: { Montage: 'Vloer of muur', 'Celcapaciteit': '392 Ah', 'Cycli (celtest bij 60% SOH)': '10.000' },
    },
  },
  ...[
    { version: 'Ground-Mounted', sku: '11170071', mount: 'vloer' },
    { version: 'Wall-Mounted', sku: '11170072', mount: 'muur' },
  ].map(({ version, sku, mount }) => ({
    slug: `sigenstor-neo-installation-kit-for-${version.toLowerCase()}`,
    sku,
    category: 'materiaal',
    model: `SigenStor Neo Installation Kit for ${version}`,
    description: `Montageset voor installatie van het SigenStor Neo-systeem op de ${mount}.`,
    isActive: true,
    specs: { custom: { Montage: mount } },
  })),
];

async function seedCatalog(db, preview) {
  const collection = db.collection('products');
  return db.runTransaction(async transaction => {
    const categories = await transaction.get(db.collection('productCategories'));
    const installed = await transaction.get(collection.where('brand', '==', BRAND));
    const existing = new Set(installed.docs.map(doc => doc.data().model?.trim().toLowerCase()));
    const created = [];
    const skipped = [];
    for (const { slug, category, ...product } of preview) {
      if (existing.has(product.model.toLowerCase())) {
        skipped.push(product.model);
        continue;
      }
      const matches = categories.docs.filter(doc => doc.data().slug === category);
      if (matches.length !== 1) throw new Error(`Expected one catalog category for ${category}, found ${matches.length}.`);
      const now = FieldValue.serverTimestamp();
      transaction.create(collection.doc(slug), {
        ...product,
        categoryId: matches[0].id,
        seedKey: slug,
        createdAt: now,
        updatedAt: now,
        createdBy: 'seed-sigenstor-neo',
        updatedBy: 'seed-sigenstor-neo',
      });
      created.push(product.model);
    }
    return { created, skipped };
  });
}

async function main() {
  const [pricesPath, ...flags] = process.argv.slice(2);
  if (!pricesPath || pricesPath.startsWith('-') || flags.length > 1 || flags.some(flag => flag !== '--apply')) {
    throw new Error('Usage: node scripts/seed-sigenstor-neo.mjs /path/to/private-apex-prices.json [--apply]');
  }
  const prices = JSON.parse(await readFile(pricesPath, 'utf8'));
  const preview = products.map(({ sku, slug, specs, ...product }) => {
    const purchasePrice = prices?.[sku];
    if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) {
      throw new Error(`Missing or invalid purchase price excluding VAT for Apex SKU ${sku}.`);
    }
    return {
      ...product,
      slug,
      brand: BRAND,
      purchasePrice,
      marginType: 'percent',
      marginValue: 30,
      discountType: 'percent',
      discountValue: 10,
      discountFromUnit: 2,
      specs: { ...specs, custom: { ...specs.custom, 'Apex artikelnummer': sku, 'Apex productpagina': APEX + slug } },
    };
  });
  if (!flags.includes('--apply')) {
    console.log(JSON.stringify({ mode: 'dry-run', products: preview }, null, 2));
    return;
  }
  const app = initializeApp({ projectId: 'smartpeak-projects' });
  try {
    console.log(JSON.stringify(await seedCatalog(getFirestore(app), preview), null, 2));
  } finally {
    await deleteApp(app);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
