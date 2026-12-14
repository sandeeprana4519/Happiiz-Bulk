import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { DietaryType, ProductCategory, ProductUnitType } from '../types/models';

export const ASSET_IMAGES = {
  hero: '/src/assets/images/hero_grocery_harvest_1796383018534.jpg',
  basmatiRice: '/src/assets/images/product_basmati_rice_1796383019064.jpg',
  chakkiAtta: '/src/assets/images/product_chakki_atta_1796383019748.jpg',
  groundnutOil: '/src/assets/images/product_cold_pressed_oil_1796383019558.jpg',
  toorDal: '/src/assets/images/product_toor_dal_1796383021129.jpg',
  cowGhee: '/src/assets/images/product_cow_ghee_1796383021665.jpg',
} as const;

export interface SeedSocietyInput {
  societyId: string;
  societyCode: string;
  name: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pincode: string;
  totalTowers: number;
  totalUnits: number;
  deliverySchedule: string;
  mapLocationUrl: string;
}

export const INITIAL_SOCIETIES: SeedSocietyInput[] = [
  {
    societyId: 'soc_prestige_lakeside',
    societyCode: 'HSC001',
    name: 'Prestige Lakeside Habitat',
    area: 'Whitefield',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    pincode: '560066',
    totalTowers: 24,
    totalUnits: 3426,
    deliverySchedule: 'Every Wednesday & Saturday, 7:00 AM – 11:00 AM',
    mapLocationUrl: 'https://www.google.com/maps/search/?api=1&query=Prestige+Lakeside+Habitat+Whitefield+Bengaluru+560066',
  },
  {
    societyId: 'soc_dlf_cyber_greens',
    societyCode: 'HSC002',
    name: 'DLF Cyber Greens',
    area: 'DLF Phase 3',
    city: 'Gurugram',
    district: 'Gurugram',
    state: 'Haryana',
    pincode: '122002',
    totalTowers: 12,
    totalUnits: 1850,
    deliverySchedule: 'Every Thursday & Sunday, 8:00 AM – 12:00 PM',
    mapLocationUrl: 'https://www.google.com/maps/search/?api=1&query=DLF+Cyber+Greens+Phase+3+Gurugram+122002',
  },
  {
    societyId: 'soc_hiranandani_powai',
    societyCode: 'HSC003',
    name: 'Hiranandani Gardens',
    area: 'Powai',
    city: 'Mumbai',
    district: 'Mumbai Suburban',
    state: 'Maharashtra',
    pincode: '400076',
    totalTowers: 28,
    totalUnits: 4200,
    deliverySchedule: 'Every Tuesday & Saturday, 7:30 AM – 11:30 AM',
    mapLocationUrl: 'https://www.google.com/maps/search/?api=1&query=Hiranandani+Gardens+Powai+Mumbai+400076',
  },
  {
    societyId: 'soc_sobha_dream_acres',
    societyCode: 'HSC004',
    name: 'Sobha Dream Acres',
    area: 'Panathur',
    city: 'Bengaluru',
    district: 'Bengaluru Urban',
    state: 'Karnataka',
    pincode: '560087',
    totalTowers: 36,
    totalUnits: 6500,
    deliverySchedule: 'Every Friday & Sunday, 7:00 AM – 11:00 AM',
    mapLocationUrl: 'https://www.google.com/maps/search/?api=1&query=Sobha+Dream+Acres+Panathur+Bengaluru+560087',
  },
];

export interface SeedProductInput {
  productId: string;
  name: string;
  imageUrl: string;
  shortDescription: string;
  description: string;
  category: ProductCategory;
  dietaryType: DietaryType;
  unitType: ProductUnitType;
  packQuantity: number;
  mrp: number;
  bulkPrice: number;
  minGroupTarget: number;
  maxOrderQty: number;
  availableStock: number;
  unit: string;
}

export const INITIAL_PRODUCTS: SeedProductInput[] = [
  {
    productId: 'prod_basmati_rice_5kg',
    name: 'Premium Basmati Rice',
    imageUrl: ASSET_IMAGES.basmatiRice,
    shortDescription: '18-month aged Himalayan extra-long grain aromatic basmati',
    description:
      'Extra-long grain Himalayan foothills basmati aged 18 months for delicate aroma, slender cooked grains, and non-sticky texture.',
    category: 'Rice & Grains',
    dietaryType: 'VEG',
    unitType: 'kg',
    packQuantity: 5,
    mrp: 500,
    bulkPrice: 399,
    minGroupTarget: 100,
    maxOrderQty: 5,
    availableStock: 600,
    unit: '5 kg',
  },
  {
    productId: 'prod_sharbati_atta_10kg',
    name: 'MP Sharbati Chakki Atta',
    imageUrl: ASSET_IMAGES.chakkiAtta,
    shortDescription: 'Fresh stone-ground Sehore whole wheat milled within 48 hrs',
    description:
      'Cold stone-ground Sehore Sharbati whole wheat milled within 48 hours of society dispatch for soft, naturally sweet rotis.',
    category: 'Atta & Flours',
    dietaryType: 'VEG',
    unitType: 'kg',
    packQuantity: 10,
    mrp: 540,
    bulkPrice: 435,
    minGroupTarget: 50,
    maxOrderQty: 4,
    availableStock: 450,
    unit: '10 kg',
  },
  {
    productId: 'prod_groundnut_oil_5l',
    name: 'Wood-Pressed Groundnut Oil',
    imageUrl: ASSET_IMAGES.groundnutOil,
    shortDescription: 'Single-filtered Saurashtra kacchi ghani oil, zero refining',
    description:
      'Single-filtered Saurashtra peanut oil extracted slowly in traditional wooden ghani presses with zero chemical refining.',
    category: 'Cold-Pressed Oils',
    dietaryType: 'VEG',
    unitType: 'L',
    packQuantity: 5,
    mrp: 1180,
    bulkPrice: 925,
    minGroupTarget: 60,
    maxOrderQty: 3,
    availableStock: 320,
    unit: '5 L',
  },
  {
    productId: 'prod_unpolished_toor_dal_5kg',
    name: 'Unpolished Farm Toor Dal',
    imageUrl: ASSET_IMAGES.toorDal,
    shortDescription: 'Protein-rich Latur split pigeon peas, zero oil polish',
    description:
      'Protein-rich Latur split pigeon peas cleaned without artificial colour, oil polish, or marble powder.',
    category: 'Pulses & Lentils',
    dietaryType: 'VEG',
    unitType: 'kg',
    packQuantity: 5,
    mrp: 860,
    bulkPrice: 689,
    minGroupTarget: 80,
    maxOrderQty: 4,
    availableStock: 500,
    unit: '5 kg',
  },
  {
    productId: 'prod_a2_bilona_ghee_1l',
    name: 'Vedic A2 Bilona Cow Ghee',
    imageUrl: ASSET_IMAGES.cowGhee,
    shortDescription: 'Small-batch hand-churned Gir cow curd ghee, rich danedar',
    description:
      'Small-batch hand-churned curd ghee from free-grazing Gir cows with rich danedar texture and slow-simmered nutty aroma.',
    category: 'Dairy & Ghee',
    dietaryType: 'VEG',
    unitType: 'L',
    packQuantity: 1,
    mrp: 1450,
    bulkPrice: 1149,
    minGroupTarget: 40,
    maxOrderQty: 3,
    availableStock: 240,
    unit: '1 L',
  },
  {
    productId: 'prod_family_pantry_bundle',
    name: 'Monthly Society Pantry Box',
    imageUrl: ASSET_IMAGES.hero,
    shortDescription: 'Combo of aged Basmati, cold-pressed oil, toor dal & almonds',
    description:
      'Curated monthly essentials pack featuring 2 KG aged Basmati, 1 L cold-pressed oil, 1 KG unpolished toor dal, and 500g raw almonds.',
    category: 'Pantry Essentials',
    dietaryType: 'VEG',
    unitType: 'Pack',
    packQuantity: 1,
    mrp: 1290,
    bulkPrice: 999,
    minGroupTarget: 50,
    maxOrderQty: 3,
    availableStock: 300,
    unit: '1 Pack',
  },
];

interface CampaignPreset {
  productId: string;
  currentOrders: number;
  targetOrders: number;
  deliveryDateLabel: string;
}

const SOCIETY_CAMPAIGN_PRESETS: Record<string, CampaignPreset[]> = {
  soc_prestige_lakeside: [
    { productId: 'prod_basmati_rice_5kg', currentOrders: 65, targetOrders: 100, deliveryDateLabel: 'Sat · 7:00 AM Gate Drop' },
    { productId: 'prod_sharbati_atta_10kg', currentOrders: 48, targetOrders: 50, deliveryDateLabel: 'Wed · 7:00 AM Mill Fresh' },
    { productId: 'prod_groundnut_oil_5l', currentOrders: 37, targetOrders: 60, deliveryDateLabel: 'Sat · 7:00 AM Gate Drop' },
    { productId: 'prod_unpolished_toor_dal_5kg', currentOrders: 54, targetOrders: 80, deliveryDateLabel: 'Sat · 7:00 AM Gate Drop' },
    { productId: 'prod_a2_bilona_ghee_1l', currentOrders: 29, targetOrders: 40, deliveryDateLabel: 'Wed · 7:00 AM Cold Batch' },
    { productId: 'prod_family_pantry_bundle', currentOrders: 31, targetOrders: 50, deliveryDateLabel: 'Sat · 7:00 AM Gate Drop' },
  ],
  soc_dlf_cyber_greens: [
    { productId: 'prod_basmati_rice_5kg', currentOrders: 72, targetOrders: 100, deliveryDateLabel: 'Sun · 8:00 AM Gate-2' },
    { productId: 'prod_sharbati_atta_10kg', currentOrders: 47, targetOrders: 50, deliveryDateLabel: 'Thu · 8:00 AM Mill Fresh' },
    { productId: 'prod_groundnut_oil_5l', currentOrders: 41, targetOrders: 60, deliveryDateLabel: 'Sun · 8:00 AM Gate-2' },
    { productId: 'prod_unpolished_toor_dal_5kg', currentOrders: 60, targetOrders: 80, deliveryDateLabel: 'Sun · 8:00 AM Gate-2' },
    { productId: 'prod_a2_bilona_ghee_1l', currentOrders: 34, targetOrders: 40, deliveryDateLabel: 'Thu · 8:00 AM Gate-2' },
    { productId: 'prod_family_pantry_bundle', currentOrders: 26, targetOrders: 50, deliveryDateLabel: 'Sun · 8:00 AM Gate-2' },
  ],
  soc_hiranandani_powai: [
    { productId: 'prod_basmati_rice_5kg', currentOrders: 81, targetOrders: 100, deliveryDateLabel: 'Sat · 7:30 AM Tower Drop' },
    { productId: 'prod_sharbati_atta_10kg', currentOrders: 48, targetOrders: 50, deliveryDateLabel: 'Tue · 7:30 AM Mill Fresh' },
    { productId: 'prod_groundnut_oil_5l', currentOrders: 44, targetOrders: 60, deliveryDateLabel: 'Sat · 7:30 AM Tower Drop' },
    { productId: 'prod_unpolished_toor_dal_5kg', currentOrders: 52, targetOrders: 80, deliveryDateLabel: 'Sat · 7:30 AM Tower Drop' },
    { productId: 'prod_a2_bilona_ghee_1l', currentOrders: 28, targetOrders: 40, deliveryDateLabel: 'Tue · 7:30 AM Cold Batch' },
    { productId: 'prod_family_pantry_bundle', currentOrders: 35, targetOrders: 50, deliveryDateLabel: 'Sat · 7:30 AM Tower Drop' },
  ],
  soc_sobha_dream_acres: [
    { productId: 'prod_basmati_rice_5kg', currentOrders: 65, targetOrders: 100, deliveryDateLabel: 'Sun · 7:00 AM Wing Drop' },
    { productId: 'prod_sharbati_atta_10kg', currentOrders: 49, targetOrders: 50, deliveryDateLabel: 'Fri · 7:00 AM Mill Fresh' },
    { productId: 'prod_groundnut_oil_5l', currentOrders: 39, targetOrders: 60, deliveryDateLabel: 'Sun · 7:00 AM Wing Drop' },
    { productId: 'prod_unpolished_toor_dal_5kg', currentOrders: 63, targetOrders: 80, deliveryDateLabel: 'Sun · 7:00 AM Wing Drop' },
    { productId: 'prod_a2_bilona_ghee_1l', currentOrders: 33, targetOrders: 40, deliveryDateLabel: 'Fri · 7:00 AM Cold Batch' },
    { productId: 'prod_family_pantry_bundle', currentOrders: 40, targetOrders: 50, deliveryDateLabel: 'Sun · 7:00 AM Wing Drop' },
  ],
};

export const STUDIO_IMAGE_PRESETS: { label: string; url: string }[] = [
  { label: 'Basmati Rice Sack', url: ASSET_IMAGES.basmatiRice },
  { label: 'Chakki Atta Bag', url: ASSET_IMAGES.chakkiAtta },
  { label: 'Cold-Pressed Oil Tin', url: ASSET_IMAGES.groundnutOil },
  { label: 'Farm Toor Dal Pack', url: ASSET_IMAGES.toorDal },
  { label: 'A2 Bilona Cow Ghee', url: ASSET_IMAGES.cowGhee },
  { label: 'Society Pantry Bundle', url: ASSET_IMAGES.hero },
];

export async function seedInitialFirestoreData(): Promise<void> {
  // 1. Platform settings
  try {
    await setDoc(doc(db, 'appSettings', 'platform'), {
      settingId: 'platform',
      brandName: 'Happiiz Bulk',
      tagline: 'Buy Together. Save Together.',
      codEnabled: true,
      freeDeliveryThreshold: 0,
      cancellationCutoffNote:
        'Free cancellation anytime while your group deal is still collecting orders. Once a campaign reaches its target, procurement locks for vendor dispatch.',
      supportPhone: '+91 80 4719 2240',
      whatsappNumber: '+91 98450 11240',
      supportEmail: 'support@happiizbulk.in',
      officeAddress:
        'Happiiz Bulk Distribution Hub, Whitefield Main Road, Bengaluru, Karnataka 560066',
      phase: 'Phase 1 · Community Group Buying',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appSettings/platform');
  }

  // 2. Societies
  for (const soc of INITIAL_SOCIETIES) {
    try {
      await setDoc(doc(db, 'societies', soc.societyId), {
        ...soc,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `societies/${soc.societyId}`);
    }
  }

  // 3 & 4. Society-scoped Products and Group Orders
  const productMap = new Map<string, SeedProductInput>();
  for (const prod of INITIAL_PRODUCTS) {
    productMap.set(prod.productId, prod);
  }

  for (const soc of INITIAL_SOCIETIES) {
    const socSlug = soc.societyId.replace('soc_', '');
    const presets = SOCIETY_CAMPAIGN_PRESETS[soc.societyId] || [];
    for (const preset of presets) {
      const product = productMap.get(preset.productId);
      if (!product) continue;

      const prodSlug = product.productId.replace('prod_', '');
      const scopedProductId = `prod_${socSlug}_${prodSlug}`;
      const groupOrderId = `grp_${socSlug}_${prodSlug}`;
      const remainingOrders = Math.max(0, preset.targetOrders - preset.currentOrders);

      try {
        await setDoc(doc(db, 'products', scopedProductId), {
          ...product,
          productId: scopedProductId,
          imageUrls: [product.imageUrl],
          barcode: '',
          maxOrderQty: 50,
          societyId: soc.societyId,
          societyName: soc.name,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `products/${scopedProductId}`);
      }

      try {
        await setDoc(doc(db, 'groupOrders', groupOrderId), {
          groupOrderId,
          societyId: soc.societyId,
          societyName: soc.name,
          productId: scopedProductId,
          productName: product.name,
          productImage: product.imageUrl,
          shortDescription: product.shortDescription,
          dietaryType: product.dietaryType,
          category: product.category,
          unit: product.unit,
          mrp: product.mrp,
          bulkPrice: product.bulkPrice,
          targetOrders: preset.targetOrders,
          currentOrders: preset.currentOrders,
          remainingOrders,
          maxOrderQty: 50,
          maxCapacity: preset.targetOrders + 25,
          status: remainingOrders === 0 ? 'TARGET_REACHED' : 'ACTIVE',
          deliveryDateLabel: preset.deliveryDateLabel,
          lastOrderId: '',
          workOrderId: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `groupOrders/${groupOrderId}`);
      }
    }
  }
}
