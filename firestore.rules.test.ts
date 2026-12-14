/**
 * Happiiz Bulk — Executable Cloud Firestore Security Rules Emulator Test Suite
 *
 * Uses @firebase/rules-unit-testing + Vitest against the local Firestore Emulator.
 *
 * Run via:
 *   npm run test:emulator
 *
 * Or with an already-running Firestore Emulator on 127.0.0.1:8080:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run test:rules
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { env } from 'node:process';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteField,
  doc,
  type Firestore,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const PROJECT_ID = 'happiiz-bulk-rules-test';
const SUPER_ADMIN_UID = '36tauCYx6bT2NkeHjiZKjo3szu73';
const SUPER_ADMIN_EMAIL = 'sandeeprana4139@gmail.com';
const SPOOFED_ADMIN_UID = 'spoofed_admin_other_uid_999';
const CUST_A_UID = 'cust_soc_a_uid_001';
const CUST_B_UID = 'cust_soc_b_uid_002';
const CUST_NEW_UID = 'cust_new_signup_003';

const SEEDED_TS = Timestamp.fromDate(new Date('2026-01-15T10:00:00.000Z'));

function parseEmulatorHost(): { host: string; port: number } {
  const raw = env.FIRESTORE_EMULATOR_HOST?.trim();
  if (raw) {
    const [hostPart, portPart] = raw.split(':');
    const parsedPort = Number(portPart);
    if (hostPart && Number.isFinite(parsedPort) && parsedPort > 0) {
      return { host: hostPart, port: parsedPort };
    }
  }
  return { host: '127.0.0.1', port: 8080 };
}

let testEnv: RulesTestEnvironment;

function asModularDb(
  ctx: ReturnType<RulesTestEnvironment['authenticatedContext']> | ReturnType<RulesTestEnvironment['unauthenticatedContext']>
): Firestore {
  return ctx.firestore() as unknown as Firestore;
}

function getSuperAdminDb(): Firestore {
  return asModularDb(
    testEnv.authenticatedContext(SUPER_ADMIN_UID, {
      email: SUPER_ADMIN_EMAIL,
      email_verified: true,
    })
  );
}

function getSpoofedAdminDb(): Firestore {
  return asModularDb(
    testEnv.authenticatedContext(SPOOFED_ADMIN_UID, {
      email: SUPER_ADMIN_EMAIL,
      email_verified: true,
    })
  );
}

function getCustomerADb(): Firestore {
  return asModularDb(
    testEnv.authenticatedContext(CUST_A_UID, {
      email: 'resident.a@example.com',
      email_verified: true,
    })
  );
}

function getCustomerBDb(): Firestore {
  return asModularDb(
    testEnv.authenticatedContext(CUST_B_UID, {
      email: 'resident.b@example.com',
      email_verified: true,
    })
  );
}

function getPublicDb(): Firestore {
  return asModularDb(testEnv.unauthenticatedContext());
}

async function seedFixtures(): Promise<void> {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore() as unknown as Firestore;

    // 1. Societies
    await setDoc(doc(db, 'societies/soc_a'), {
      societyId: 'soc_a',
      societyCode: 'HSC001',
      name: 'Emerald Greens',
      area: 'Sector 75',
      city: 'Noida',
      district: 'Gautam Buddha Nagar',
      state: 'Uttar Pradesh',
      pincode: '201301',
      totalTowers: 8,
      totalUnits: 640,
      deliverySchedule: 'Tomorrow 7:00 AM - 9:00 AM',
      deliveryCharge: 25,
      mapLocationUrl: 'https://maps.google.com/?q=Emerald+Greens+Noida',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'societies/soc_b'), {
      societyId: 'soc_b',
      societyCode: 'HSC002',
      name: 'Lotus Boulevard',
      area: 'Sector 100',
      city: 'Noida',
      district: 'Gautam Buddha Nagar',
      state: 'Uttar Pradesh',
      pincode: '201304',
      totalTowers: 10,
      totalUnits: 800,
      deliverySchedule: 'Tomorrow 8:00 AM - 10:00 AM',
      deliveryCharge: 30,
      mapLocationUrl: 'https://maps.google.com/?q=Lotus+Boulevard+Noida',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'societies/soc_inactive'), {
      societyId: 'soc_inactive',
      societyCode: 'HSC099',
      name: 'Inactive Residency',
      area: 'Sector 150',
      city: 'Noida',
      district: 'Gautam Buddha Nagar',
      state: 'Uttar Pradesh',
      pincode: '201310',
      totalTowers: 4,
      totalUnits: 200,
      deliverySchedule: 'Paused',
      deliveryCharge: 20,
      mapLocationUrl: '',
      active: false,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 2. Users
    await setDoc(doc(db, `users/${CUST_A_UID}`), {
      uid: CUST_A_UID,
      displayName: 'Aarav Sharma',
      email: 'resident.a@example.com',
      photoURL: '',
      phone: '9876543210',
      tower: 'T1',
      flatNumber: 'T1-402',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      accountStatus: 'ACTIVE',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, `users/${CUST_B_UID}`), {
      uid: CUST_B_UID,
      displayName: 'Priya Verma',
      email: 'resident.b@example.com',
      photoURL: '',
      phone: '9811122233',
      tower: 'B2',
      flatNumber: 'B2-901',
      societyId: 'soc_b',
      societyName: 'Lotus Boulevard',
      accountStatus: 'ACTIVE',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 3. Super Admin Registry
    await setDoc(doc(db, `admins/${SUPER_ADMIN_UID}`), {
      uid: SUPER_ADMIN_UID,
      email: SUPER_ADMIN_EMAIL,
      displayName: 'Happiiz Super Admin',
      role: 'SUPER_ADMIN',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 4. Categories & App Settings
    await setDoc(doc(db, 'categories/cat_grains'), {
      categoryId: 'cat_grains',
      name: 'Grains & Staples',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'appSettings/platform'), {
      settingId: 'platform',
      brandName: 'Happiiz Bulk',
      tagline: 'Buy Together. Save Together.',
      codEnabled: true,
      freeDeliveryThreshold: 500,
      cancellationCutoffNote: 'Free cancellation until group target is reached.',
      supportPhone: '+91 98765 43210',
      phase: 'PHASE_1_COD',
      updatedAt: SEEDED_TS,
    });

    // 5. Products for Society A (covering all 3 delivery charge modes + inactive product)
    // 5a. Explicit product deliveryCharge > 0 (40 overrides Society A 25)
    await setDoc(doc(db, 'products/prod_a_explicit_40'), {
      productId: 'prod_a_explicit_40',
      name: 'Premium Basmati Rice 5kg',
      imageUrl: '/assets/rice.jpg',
      shortDescription: 'Aged long-grain basmati rice',
      description: 'Direct from mill aged basmati rice.',
      category: 'Grains & Staples',
      dietaryType: 'VEG',
      unitType: 'kg',
      packQuantity: 5,
      mrp: 650,
      bulkPrice: 500,
      minGroupTarget: 10,
      maxOrderQty: 5,
      availableStock: 100,
      deliveryCharge: 40,
      unit: '5 kg',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 5b. Explicit product deliveryCharge === 0 (Free override over Society A 25)
    await setDoc(doc(db, 'products/prod_a_explicit_free'), {
      productId: 'prod_a_explicit_free',
      name: 'Organic Toor Dal 2kg',
      imageUrl: '/assets/dal.jpg',
      shortDescription: 'Unpolished organic toor dal',
      description: 'Farm-fresh unpolished toor dal.',
      category: 'Grains & Staples',
      dietaryType: 'VEG',
      unitType: 'kg',
      packQuantity: 2,
      mrp: 400,
      bulkPrice: 300,
      minGroupTarget: 10,
      maxOrderQty: 5,
      availableStock: 100,
      deliveryCharge: 0,
      unit: '2 kg',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 5c. Unset product deliveryCharge (omitted -> falls back to Society A 25)
    await setDoc(doc(db, 'products/prod_a_unset_fallback'), {
      productId: 'prod_a_unset_fallback',
      name: 'Chakki Fresh Atta 10kg',
      imageUrl: '/assets/atta.jpg',
      shortDescription: 'Stone-ground whole wheat flour',
      description: 'Freshly milled MP Sharbati wheat flour.',
      category: 'Grains & Staples',
      dietaryType: 'VEG',
      unitType: 'kg',
      packQuantity: 10,
      mrp: 480,
      bulkPrice: 400,
      minGroupTarget: 10,
      maxOrderQty: 5,
      availableStock: 100,
      unit: '10 kg',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 5d. Inactive product in Society A
    await setDoc(doc(db, 'products/prod_a_inactive'), {
      productId: 'prod_a_inactive',
      name: 'Hidden Seasonal Mango Box',
      imageUrl: '/assets/mango.jpg',
      shortDescription: 'Currently hidden product',
      description: 'Seasonal product hidden by admin.',
      category: 'Grains & Staples',
      dietaryType: 'VEG',
      unitType: 'Pack',
      packQuantity: 1,
      mrp: 1000,
      bulkPrice: 800,
      minGroupTarget: 10,
      maxOrderQty: 3,
      availableStock: 50,
      unit: '1 Pack',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      active: false,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 5e. Active product belonging to Society B
    await setDoc(doc(db, 'products/prod_b_active'), {
      productId: 'prod_b_active',
      name: 'Society B Mustard Oil 5L',
      imageUrl: '/assets/oil.jpg',
      shortDescription: 'Cold-pressed mustard oil for Society B',
      description: 'Exclusive deal for Lotus Boulevard.',
      category: 'Grains & Staples',
      dietaryType: 'VEG',
      unitType: 'L',
      packQuantity: 5,
      mrp: 950,
      bulkPrice: 780,
      minGroupTarget: 10,
      maxOrderQty: 4,
      availableStock: 80,
      deliveryCharge: 30,
      unit: '5 L',
      societyId: 'soc_b',
      societyName: 'Lotus Boulevard',
      active: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 6. Group Orders
    // 6a. Active campaign for prod_a_explicit_40
    await setDoc(doc(db, 'groupOrders/grp_a_explicit_40'), {
      groupOrderId: 'grp_a_explicit_40',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      productId: 'prod_a_explicit_40',
      productName: 'Premium Basmati Rice 5kg',
      productImage: '/assets/rice.jpg',
      category: 'Grains & Staples',
      unit: '5 kg',
      mrp: 650,
      bulkPrice: 500,
      deliveryCharge: 40,
      targetOrders: 10,
      currentOrders: 3,
      remainingOrders: 7,
      maxOrderQty: 5,
      maxCapacity: 50,
      status: 'ACTIVE',
      deliveryDateLabel: 'Tomorrow 7:00 AM - 9:00 AM',
      lastOrderId: '',
      workOrderId: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 6b. Active campaign for prod_a_explicit_free
    await setDoc(doc(db, 'groupOrders/grp_a_explicit_free'), {
      groupOrderId: 'grp_a_explicit_free',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      productId: 'prod_a_explicit_free',
      productName: 'Organic Toor Dal 2kg',
      productImage: '/assets/dal.jpg',
      category: 'Grains & Staples',
      unit: '2 kg',
      mrp: 400,
      bulkPrice: 300,
      deliveryCharge: 0,
      targetOrders: 10,
      currentOrders: 2,
      remainingOrders: 8,
      maxOrderQty: 5,
      maxCapacity: 50,
      status: 'ACTIVE',
      deliveryDateLabel: 'Tomorrow 7:00 AM - 9:00 AM',
      lastOrderId: '',
      workOrderId: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 6c. Active campaign for prod_a_unset_fallback
    await setDoc(doc(db, 'groupOrders/grp_a_unset_fallback'), {
      groupOrderId: 'grp_a_unset_fallback',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      productId: 'prod_a_unset_fallback',
      productName: 'Chakki Fresh Atta 10kg',
      productImage: '/assets/atta.jpg',
      category: 'Grains & Staples',
      unit: '10 kg',
      mrp: 480,
      bulkPrice: 400,
      deliveryCharge: 25,
      targetOrders: 10,
      currentOrders: 4,
      remainingOrders: 6,
      maxOrderQty: 5,
      maxCapacity: 50,
      status: 'ACTIVE',
      deliveryDateLabel: 'Tomorrow 7:00 AM - 9:00 AM',
      lastOrderId: '',
      workOrderId: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 6d. TARGET_REACHED campaign in Society A (locked for cancellation)
    await setDoc(doc(db, 'groupOrders/grp_a_locked'), {
      groupOrderId: 'grp_a_locked',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      productId: 'prod_a_explicit_40',
      productName: 'Premium Basmati Rice 5kg',
      productImage: '/assets/rice.jpg',
      category: 'Grains & Staples',
      unit: '5 kg',
      mrp: 650,
      bulkPrice: 500,
      deliveryCharge: 40,
      targetOrders: 10,
      currentOrders: 10,
      remainingOrders: 0,
      maxOrderQty: 5,
      maxCapacity: 50,
      status: 'TARGET_REACHED',
      deliveryDateLabel: 'Tomorrow 7:00 AM - 9:00 AM',
      lastOrderId: 'ord_a_locked',
      workOrderId: 'WO_grp_a_locked',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 6e. Active campaign in Society B
    await setDoc(doc(db, 'groupOrders/grp_b_active'), {
      groupOrderId: 'grp_b_active',
      societyId: 'soc_b',
      societyName: 'Lotus Boulevard',
      productId: 'prod_b_active',
      productName: 'Society B Mustard Oil 5L',
      productImage: '/assets/oil.jpg',
      category: 'Grains & Staples',
      unit: '5 L',
      mrp: 950,
      bulkPrice: 780,
      deliveryCharge: 30,
      targetOrders: 10,
      currentOrders: 2,
      remainingOrders: 8,
      maxOrderQty: 4,
      maxCapacity: 40,
      status: 'ACTIVE',
      deliveryDateLabel: 'Tomorrow 8:00 AM - 10:00 AM',
      lastOrderId: '',
      workOrderId: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 7. Existing Confirmed Orders & COD Transactions
    // 7a. Customer A active cancellable order on grp_a_explicit_40
    await setDoc(doc(db, 'customerOrders/ord_a_active'), {
      orderId: 'ord_a_active',
      idempotencyKey: 'idem_ord_a_active_001',
      userId: CUST_A_UID,
      customerName: 'Aarav Sharma',
      customerPhone: '9876543210',
      flatNumber: 'T1-402',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      groupOrderId: 'grp_a_explicit_40',
      productId: 'prod_a_explicit_40',
      productName: 'Premium Basmati Rice 5kg',
      productImage: '/assets/rice.jpg',
      unit: '5 kg',
      quantity: 2,
      unitPrice: 500,
      mrpUnitPrice: 650,
      deliveryCharge: 40,
      discountAmount: 0,
      totalAmount: 1040,
      savingsAmount: 300,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      orderStatus: 'CONFIRMED',
      transactionId: 'txn_a_active',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'transactions/txn_a_active'), {
      transactionId: 'txn_a_active',
      orderId: 'ord_a_active',
      userId: CUST_A_UID,
      societyId: 'soc_a',
      totalAmount: 1040,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      collectedBy: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 7b. Customer A order on TARGET_REACHED campaign (cannot cancel)
    await setDoc(doc(db, 'customerOrders/ord_a_locked'), {
      orderId: 'ord_a_locked',
      idempotencyKey: 'idem_ord_a_locked_001',
      userId: CUST_A_UID,
      customerName: 'Aarav Sharma',
      customerPhone: '9876543210',
      flatNumber: 'T1-402',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      groupOrderId: 'grp_a_locked',
      productId: 'prod_a_explicit_40',
      productName: 'Premium Basmati Rice 5kg',
      productImage: '/assets/rice.jpg',
      unit: '5 kg',
      quantity: 1,
      unitPrice: 500,
      mrpUnitPrice: 650,
      deliveryCharge: 40,
      discountAmount: 0,
      totalAmount: 540,
      savingsAmount: 150,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      orderStatus: 'CONFIRMED',
      transactionId: 'txn_a_locked',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'transactions/txn_a_locked'), {
      transactionId: 'txn_a_locked',
      orderId: 'ord_a_locked',
      userId: CUST_A_UID,
      societyId: 'soc_a',
      totalAmount: 540,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      collectedBy: '',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 7c. Customer B order (for cross-customer isolation tests)
    await setDoc(doc(db, 'customerOrders/ord_b_private'), {
      orderId: 'ord_b_private',
      idempotencyKey: 'idem_ord_b_private_001',
      userId: CUST_B_UID,
      customerName: 'Priya Verma',
      customerPhone: '9811122233',
      flatNumber: 'B2-901',
      societyId: 'soc_b',
      societyName: 'Lotus Boulevard',
      groupOrderId: 'grp_b_active',
      productId: 'prod_b_active',
      productName: 'Society B Mustard Oil 5L',
      productImage: '/assets/oil.jpg',
      unit: '5 L',
      quantity: 1,
      unitPrice: 780,
      mrpUnitPrice: 950,
      deliveryCharge: 30,
      discountAmount: 0,
      totalAmount: 810,
      savingsAmount: 170,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      orderStatus: 'CONFIRMED',
      transactionId: 'txn_b_private',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 8. Work Order (Admin only)
    await setDoc(doc(db, 'workOrders/WO_grp_a_locked'), {
      workOrderId: 'WO_grp_a_locked',
      groupOrderId: 'grp_a_locked',
      societyId: 'soc_a',
      societyName: 'Emerald Greens',
      productId: 'prod_a_explicit_40',
      productName: 'Premium Basmati Rice 5kg',
      unit: '5 kg',
      totalQuantity: 10,
      bulkUnitPrice: 500,
      estimatedTotalValue: 5000,
      status: 'PENDING',
      vendorDispatchLocked: true,
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    // 9. Coupons
    await setDoc(doc(db, 'coupons/SAVE50'), {
      couponId: 'SAVE50',
      code: 'SAVE50',
      description: 'Flat ₹50 off for Emerald Greens',
      discountType: 'FLAT',
      discountValue: 50,
      minOrderAmount: 300,
      maxDiscount: 50,
      usageCount: 0,
      usageLimit: 100,
      societyId: 'soc_a',
      active: true,
      expiryDate: '2099-12-31',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });

    await setDoc(doc(db, 'coupons/EXPIRED20'), {
      couponId: 'EXPIRED20',
      code: 'EXPIRED20',
      description: 'Expired coupon',
      discountType: 'FLAT',
      discountValue: 20,
      minOrderAmount: 100,
      maxDiscount: 20,
      usageCount: 0,
      usageLimit: 100,
      societyId: 'soc_a',
      active: true,
      expiryDate: '2020-01-01',
      createdAt: SEEDED_TS,
      updatedAt: SEEDED_TS,
    });
  });
}

/**
 * Helper: builds an atomic customer booking writeBatch matching bulkService.placeBulkGroupOrder.
 */
function buildAtomicOrderBatch(
  db: Firestore,
  params: {
    orderId: string;
    txnId: string;
    userId: string;
    societyId: string;
    societyName: string;
    groupOrderId: string;
    productId: string;
    productName: string;
    productImage: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    mrpUnitPrice: number;
    deliveryCharge: number;
    couponCode?: string;
    discountAmount?: number;
    totalAmount?: number;
    savingsAmount?: number;
    prevCurrentOrders: number;
    targetOrders: number;
    paymentStatus?: string;
    codCollectionStatus?: string;
  }
) {
  const discount = params.discountAmount ?? 0;
  const subtotal = params.unitPrice * params.quantity;
  const totalAmount = params.totalAmount ?? subtotal - discount + params.deliveryCharge;
  const savingsAmount =
    params.savingsAmount ?? (params.mrpUnitPrice - params.unitPrice) * params.quantity + discount;
  const nextOrders = params.prevCurrentOrders + params.quantity;
  const remainingOrders = Math.max(0, params.targetOrders - nextOrders);
  const nextStatus = nextOrders >= params.targetOrders ? 'TARGET_REACHED' : 'ACTIVE';

  const batch = writeBatch(db);
  batch.set(doc(db, `customerOrders/${params.orderId}`), {
    orderId: params.orderId,
    idempotencyKey: `idem_${params.orderId}`,
    userId: params.userId,
    customerName: 'Aarav Sharma',
    customerPhone: '9876543210',
    flatNumber: 'T1-402',
    societyId: params.societyId,
    societyName: params.societyName,
    groupOrderId: params.groupOrderId,
    productId: params.productId,
    productName: params.productName,
    productImage: params.productImage,
    unit: params.unit,
    quantity: params.quantity,
    unitPrice: params.unitPrice,
    mrpUnitPrice: params.mrpUnitPrice,
    deliveryCharge: params.deliveryCharge,
    ...(params.couponCode ? { couponCode: params.couponCode } : {}),
    discountAmount: discount,
    totalAmount,
    savingsAmount,
    paymentMethod: 'COD',
    paymentStatus: params.paymentStatus ?? 'PENDING',
    codCollectionStatus: params.codCollectionStatus ?? 'AWAITING_DELIVERY',
    orderStatus: 'CONFIRMED',
    transactionId: params.txnId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, `transactions/${params.txnId}`), {
    transactionId: params.txnId,
    orderId: params.orderId,
    userId: params.userId,
    societyId: params.societyId,
    totalAmount,
    paymentMethod: 'COD',
    paymentStatus: params.paymentStatus ?? 'PENDING',
    codCollectionStatus: params.codCollectionStatus ?? 'AWAITING_DELIVERY',
    collectedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, `groupOrders/${params.groupOrderId}`), {
    currentOrders: nextOrders,
    remainingOrders,
    status: nextStatus,
    lastOrderId: params.orderId,
    updatedAt: serverTimestamp(),
  });

  return batch;
}

describe('Happiiz Bulk — Firestore Security Rules (Emulator Suite)', () => {
  beforeAll(async () => {
    const rules = readFileSync(resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const { host, port } = parseEmulatorHost();
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host,
        port,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedFixtures();
  });

  afterAll(async () => {
    if (testEnv) {
      await testEnv.cleanup();
    }
  });

  // ===========================================================================
  // MANDATORY NEGATIVE TESTS (12) — MUST FAIL WITH PERMISSION_DENIED
  // ===========================================================================
  describe('Negative Security Tests (Must Fail)', () => {
    it('N1: denies customer updating own societyId, accountStatus, or injecting role/isAdmin', async () => {
      const db = getCustomerADb();
      const userRef = doc(db, `users/${CUST_A_UID}`);

      await assertFails(
        updateDoc(userRef, {
          societyId: 'soc_b',
          societyName: 'Lotus Boulevard',
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(userRef, {
          accountStatus: 'HIDDEN',
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(userRef, {
          role: 'SUPER_ADMIN',
          isAdmin: true,
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('N2: denies customer reading another customer /users/{otherUid} or /customerOrders/{otherOrderId}', async () => {
      const db = getCustomerADb();

      await assertFails(getDoc(doc(db, `users/${CUST_B_UID}`)));
      await assertFails(getDoc(doc(db, 'customerOrders/ord_b_private')));
    });

    it('N3: denies customer listing /users or /coupons', async () => {
      const db = getCustomerADb();

      await assertFails(getDocs(collection(db, 'users')));
      await assertFails(getDocs(collection(db, 'coupons')));
    });

    it('N4: denies customer reading another society product or an inactive product', async () => {
      const db = getCustomerADb();

      await assertFails(getDoc(doc(db, 'products/prod_b_active')));
      await assertFails(getDoc(doc(db, 'products/prod_a_inactive')));
    });

    it('N5: denies customer creating an order for another society group order', async () => {
      const db = getCustomerADb();
      const batch = buildAtomicOrderBatch(db, {
        orderId: 'ord_cross_society_001',
        txnId: 'txn_cross_society_001',
        userId: CUST_A_UID,
        societyId: 'soc_b',
        societyName: 'Lotus Boulevard',
        groupOrderId: 'grp_b_active',
        productId: 'prod_b_active',
        productName: 'Society B Mustard Oil 5L',
        productImage: '/assets/oil.jpg',
        unit: '5 L',
        quantity: 1,
        unitPrice: 780,
        mrpUnitPrice: 950,
        deliveryCharge: 30,
        prevCurrentOrders: 2,
        targetOrders: 10,
      });

      await assertFails(batch.commit());
    });

    it('N6: denies customer spoofing unitPrice, totalAmount, deliveryCharge, or discountAmount', async () => {
      const db = getCustomerADb();

      // 6a. Spoofed unitPrice (10 instead of 500)
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_price_001',
          txnId: 'txn_spoof_price_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 10,
          mrpUnitPrice: 650,
          deliveryCharge: 40,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );

      // 6b. Spoofed totalAmount (lower than expected)
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_total_001',
          txnId: 'txn_spoof_total_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 500,
          mrpUnitPrice: 650,
          deliveryCharge: 40,
          totalAmount: 100,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );

      // 6c. Spoofed deliveryCharge = 0 on product with explicit deliveryCharge = 40
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_del_explicit_001',
          txnId: 'txn_spoof_del_explicit_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 500,
          mrpUnitPrice: 650,
          deliveryCharge: 0,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );

      // 6d. Spoofed deliveryCharge = 0 on unset product that MUST inherit society fee 25
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_del_fallback_001',
          txnId: 'txn_spoof_del_fallback_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_unset_fallback',
          productId: 'prod_a_unset_fallback',
          productName: 'Chakki Fresh Atta 10kg',
          productImage: '/assets/atta.jpg',
          unit: '10 kg',
          quantity: 1,
          unitPrice: 400,
          mrpUnitPrice: 480,
          deliveryCharge: 0,
          prevCurrentOrders: 4,
          targetOrders: 10,
        }).commit()
      );

      // 6e. Spoofed deliveryCharge = 25 on explicit-free product (deliveryCharge: 0)
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_del_free_001',
          txnId: 'txn_spoof_del_free_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_free',
          productId: 'prod_a_explicit_free',
          productName: 'Organic Toor Dal 2kg',
          productImage: '/assets/dal.jpg',
          unit: '2 kg',
          quantity: 1,
          unitPrice: 300,
          mrpUnitPrice: 400,
          deliveryCharge: 25,
          prevCurrentOrders: 2,
          targetOrders: 10,
        }).commit()
      );

      // 6f. Spoofed discountAmount without coupon / expired coupon
      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_spoof_discount_001',
          txnId: 'txn_spoof_discount_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 500,
          mrpUnitPrice: 650,
          deliveryCharge: 40,
          discountAmount: 200,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );

      await assertFails(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_expired_coupon_001',
          txnId: 'txn_expired_coupon_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 500,
          mrpUnitPrice: 650,
          deliveryCharge: 40,
          couponCode: 'EXPIRED20',
          discountAmount: 20,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );
    });

    it('N7: denies customer manipulating groupOrders.currentOrders directly without atomic order creation', async () => {
      const db = getCustomerADb();

      await assertFails(
        updateDoc(doc(db, 'groupOrders/grp_a_explicit_40'), {
          currentOrders: 10,
          remainingOrders: 0,
          status: 'TARGET_REACHED',
          lastOrderId: 'ord_nonexistent_fake',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('N8: denies customer creating a standalone transactions document without atomic order', async () => {
      const db = getCustomerADb();

      await assertFails(
        setDoc(doc(db, 'transactions/txn_standalone_001'), {
          transactionId: 'txn_standalone_001',
          orderId: 'ord_never_created_001',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          totalAmount: 540,
          paymentMethod: 'COD',
          paymentStatus: 'PENDING',
          codCollectionStatus: 'AWAITING_DELIVERY',
          collectedBy: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('N9: denies customer marking COD order or transaction as COLLECTED', async () => {
      const db = getCustomerADb();

      await assertFails(
        updateDoc(doc(db, 'customerOrders/ord_a_active'), {
          paymentStatus: 'COLLECTED',
          codCollectionStatus: 'COLLECTED',
          orderStatus: 'DELIVERED',
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(
        updateDoc(doc(db, 'transactions/txn_a_active'), {
          paymentStatus: 'COLLECTED',
          codCollectionStatus: 'COLLECTED',
          collectedBy: 'Self',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('N10: denies customer cancelling an order after group order reached TARGET_REACHED', async () => {
      const db = getCustomerADb();
      const batch = writeBatch(db);

      batch.update(doc(db, 'customerOrders/ord_a_locked'), {
        orderStatus: 'CANCELLED',
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'transactions/txn_a_locked'), {
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'groupOrders/grp_a_locked'), {
        currentOrders: 9,
        remainingOrders: 1,
        lastOrderId: 'ord_a_locked',
        updatedAt: serverTimestamp(),
      });

      await assertFails(batch.commit());
    });

    it('N11: denies customer reading or writing /workOrders or /admins', async () => {
      const db = getCustomerADb();

      await assertFails(getDoc(doc(db, 'workOrders/WO_grp_a_locked')));
      await assertFails(getDocs(collection(db, 'workOrders')));
      await assertFails(
        setDoc(doc(db, 'workOrders/WO_forged'), {
          workOrderId: 'WO_forged',
          groupOrderId: 'grp_a_explicit_40',
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          unit: '5 kg',
          totalQuantity: 10,
          bulkUnitPrice: 500,
          estimatedTotalValue: 5000,
          status: 'PENDING',
          vendorDispatchLocked: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(db, `admins/${SUPER_ADMIN_UID}`)));
      await assertFails(
        setDoc(doc(db, `admins/${CUST_A_UID}`), {
          uid: CUST_A_UID,
          email: 'resident.a@example.com',
          displayName: 'Rogue Admin',
          role: 'SUPER_ADMIN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('N12: denies non-Super-Admin UID even with verified Super Admin email from Admin writes or reads', async () => {
      const spoofDb = getSpoofedAdminDb();

      await assertFails(getDocs(collection(spoofDb, 'users')));
      await assertFails(getDoc(doc(spoofDb, 'workOrders/WO_grp_a_locked')));
      await assertFails(
        updateDoc(doc(spoofDb, 'products/prod_a_explicit_40'), {
          bulkPrice: 1,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(spoofDb, `admins/${SPOOFED_ADMIN_UID}`), {
          uid: SPOOFED_ADMIN_UID,
          email: SUPER_ADMIN_EMAIL,
          displayName: 'Email Spoofer',
          role: 'SUPER_ADMIN',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });
  });

  // ===========================================================================
  // MANDATORY POSITIVE TESTS (11) — MUST SUCCEED
  // ===========================================================================
  describe('Positive Functional & Security Tests (Must Succeed)', () => {
    it('P1: allows customer to create own /users/{uid} profile with valid active society', async () => {
      const newCustDb = asModularDb(
        testEnv.authenticatedContext(CUST_NEW_UID, {
          email: 'new.resident@example.com',
          email_verified: true,
        })
      );

      await assertSucceeds(
        setDoc(doc(newCustDb, `users/${CUST_NEW_UID}`), {
          uid: CUST_NEW_UID,
          displayName: 'Rohan Mehta',
          email: 'new.resident@example.com',
          photoURL: '',
          phone: '9988776655',
          tower: 'T3',
          flatNumber: 'T3-1102',
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          accountStatus: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('P2: allows customer to update own phone number only', async () => {
      const db = getCustomerADb();

      await assertSucceeds(
        updateDoc(doc(db, `users/${CUST_A_UID}`), {
          phone: '9999000011',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('P3: allows customer to read active products for their own society', async () => {
      const db = getCustomerADb();

      await assertSucceeds(getDoc(doc(db, 'products/prod_a_explicit_40')));
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'products'),
            where('active', '==', true),
            where('societyId', '==', 'soc_a')
          )
        )
      );
    });

    it('P4: allows customer to read ACTIVE / TARGET_REACHED / FULFILLED group orders for their own society', async () => {
      const db = getCustomerADb();

      await assertSucceeds(getDoc(doc(db, 'groupOrders/grp_a_explicit_40')));
      await assertSucceeds(getDoc(doc(db, 'groupOrders/grp_a_locked')));
      await assertSucceeds(
        getDocs(
          query(
            collection(db, 'groupOrders'),
            where('societyId', '==', 'soc_a'),
            where('status', 'in', ['ACTIVE', 'TARGET_REACHED', 'FULFILLED'])
          )
        )
      );
    });

    it('P5: allows atomic order booking across all 3 delivery charge precedence modes & valid coupon', async () => {
      const db = getCustomerADb();

      // 5a. Product explicit deliveryCharge > 0 (40 overrides Society A 25) + valid coupon SAVE50
      await assertSucceeds(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_pos_explicit_40',
          txnId: 'txn_pos_explicit_40',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_40',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          productImage: '/assets/rice.jpg',
          unit: '5 kg',
          quantity: 1,
          unitPrice: 500,
          mrpUnitPrice: 650,
          deliveryCharge: 40,
          couponCode: 'SAVE50',
          discountAmount: 50,
          prevCurrentOrders: 3,
          targetOrders: 10,
        }).commit()
      );

      // 5b. Product explicit deliveryCharge === 0 (Free overrides Society A 25)
      await assertSucceeds(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_pos_explicit_free',
          txnId: 'txn_pos_explicit_free',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_explicit_free',
          productId: 'prod_a_explicit_free',
          productName: 'Organic Toor Dal 2kg',
          productImage: '/assets/dal.jpg',
          unit: '2 kg',
          quantity: 2,
          unitPrice: 300,
          mrpUnitPrice: 400,
          deliveryCharge: 0,
          prevCurrentOrders: 2,
          targetOrders: 10,
        }).commit()
      );

      // 5c. Product unset deliveryCharge (omitted -> inherits Society A 25)
      await assertSucceeds(
        buildAtomicOrderBatch(db, {
          orderId: 'ord_pos_unset_fallback',
          txnId: 'txn_pos_unset_fallback',
          userId: CUST_A_UID,
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          groupOrderId: 'grp_a_unset_fallback',
          productId: 'prod_a_unset_fallback',
          productName: 'Chakki Fresh Atta 10kg',
          productImage: '/assets/atta.jpg',
          unit: '10 kg',
          quantity: 1,
          unitPrice: 400,
          mrpUnitPrice: 480,
          deliveryCharge: 25,
          prevCurrentOrders: 4,
          targetOrders: 10,
        }).commit()
      );
    });

    it('P6: allows customer to cancel own CONFIRMED order while campaign is ACTIVE', async () => {
      const db = getCustomerADb();
      const batch = writeBatch(db);

      batch.update(doc(db, 'customerOrders/ord_a_active'), {
        orderStatus: 'CANCELLED',
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'transactions/txn_a_active'), {
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'groupOrders/grp_a_explicit_40'), {
        currentOrders: 1,
        remainingOrders: 9,
        lastOrderId: 'ord_a_active',
        updatedAt: serverTimestamp(),
      });

      await assertSucceeds(batch.commit());
    });

    it('P7: allows customer to get an exact valid coupon by code for their society', async () => {
      const db = getCustomerADb();

      await assertSucceeds(getDoc(doc(db, 'coupons/SAVE50')));
    });

    it('P8: allows Super Admin to create/update societies, products (explicit 0 & deleteField), group orders, coupons, categories, and settings', async () => {
      const adminDb = getSuperAdminDb();

      // Create new society
      await assertSucceeds(
        setDoc(doc(adminDb, 'societies/soc_c'), {
          societyId: 'soc_c',
          societyCode: 'HSC003',
          name: 'Mahagun Moderne',
          area: 'Sector 78',
          city: 'Noida',
          district: 'Gautam Buddha Nagar',
          state: 'Uttar Pradesh',
          pincode: '201301',
          totalTowers: 12,
          totalUnits: 1200,
          deliverySchedule: 'Tomorrow 7:00 AM - 9:00 AM',
          deliveryCharge: 20,
          mapLocationUrl: '',
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Set product deliveryCharge explicitly to 0, then clear it via deleteField()
      await assertSucceeds(
        updateDoc(doc(adminDb, 'products/prod_a_explicit_40'), {
          deliveryCharge: 0,
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(adminDb, 'products/prod_a_explicit_40'), {
          deliveryCharge: deleteField(),
          updatedAt: serverTimestamp(),
        })
      );

      // Create coupon
      await assertSucceeds(
        setDoc(doc(adminDb, 'coupons/WELCOME10'), {
          couponId: 'WELCOME10',
          code: 'WELCOME10',
          description: '10% off first bulk order',
          discountType: 'PERCENT',
          discountValue: 10,
          minOrderAmount: 200,
          maxDiscount: 100,
          usageCount: 0,
          usageLimit: 500,
          societyId: '',
          active: true,
          expiryDate: '2099-12-31',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Create category
      await assertSucceeds(
        setDoc(doc(adminDb, 'categories/cat_oils'), {
          categoryId: 'cat_oils',
          name: 'Cooking Oils',
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Update appSettings
      await assertSucceeds(
        updateDoc(doc(adminDb, 'appSettings/platform'), {
          tagline: 'Society Bulk Savings',
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('P9: allows Super Admin to confirm COD delivery (customerOrders, transactions, deliveryRecords)', async () => {
      const adminDb = getSuperAdminDb();
      const batch = writeBatch(adminDb);

      batch.update(doc(adminDb, 'customerOrders/ord_a_locked'), {
        orderStatus: 'DELIVERED',
        paymentStatus: 'COLLECTED',
        codCollectionStatus: 'COLLECTED',
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(adminDb, 'transactions/txn_a_locked'), {
        paymentStatus: 'COLLECTED',
        codCollectionStatus: 'COLLECTED',
        collectedBy: 'Happiiz Super Admin',
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(adminDb, 'deliveryRecords/del_ord_a_locked'), {
        deliveryId: 'del_ord_a_locked',
        orderId: 'ord_a_locked',
        groupOrderId: 'grp_a_locked',
        userId: CUST_A_UID,
        societyId: 'soc_a',
        flatNumber: 'T1-402',
        scheduledSlot: 'Tomorrow 7:00 AM - 9:00 AM',
        deliveryStatus: 'DELIVERED',
        codCollected: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await assertSucceeds(batch.commit());
    });

    it('P10: allows Super Admin to read, create, and update workOrders', async () => {
      const adminDb = getSuperAdminDb();

      await assertSucceeds(getDoc(doc(adminDb, 'workOrders/WO_grp_a_locked')));
      await assertSucceeds(
        updateDoc(doc(adminDb, 'workOrders/WO_grp_a_locked'), {
          status: 'APPROVED',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        setDoc(doc(adminDb, 'workOrders/WO_grp_a_explicit_40'), {
          workOrderId: 'WO_grp_a_explicit_40',
          groupOrderId: 'grp_a_explicit_40',
          societyId: 'soc_a',
          societyName: 'Emerald Greens',
          productId: 'prod_a_explicit_40',
          productName: 'Premium Basmati Rice 5kg',
          unit: '5 kg',
          totalQuantity: 10,
          bulkUnitPrice: 500,
          estimatedTotalValue: 5000,
          status: 'PENDING',
          vendorDispatchLocked: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    });

    it('P11: allows public unauthenticated visitor to read active societies, active categories, appSettings/platform, and public storefront deals', async () => {
      const publicDb = getPublicDb();

      await assertSucceeds(
        getDocs(query(collection(publicDb, 'societies'), where('active', '==', true)))
      );
      await assertSucceeds(
        getDocs(query(collection(publicDb, 'categories'), where('active', '==', true)))
      );
      await assertSucceeds(getDoc(doc(publicDb, 'appSettings/platform')));
      await assertSucceeds(
        getDocs(query(collection(publicDb, 'products'), where('active', '==', true)))
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(publicDb, 'groupOrders'),
            where('status', 'in', ['ACTIVE', 'TARGET_REACHED', 'FULFILLED'])
          )
        )
      );
    });
  });
});
