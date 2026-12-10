/**
 * Happiiz Bulk — Firestore Security Rules TDD Specification ("Dirty Dozen")
 *
 * Run against the Firebase Emulator Suite (`firebase emulators:exec`) with
 * `@firebase/rules-unit-testing` once Firebase CLI is configured locally.
 * Every assertion verifies that adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  actor: 'customer_soc_a' | 'customer_soc_b' | 'spoofed_unverified_admin' | 'unauthenticated';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
  enforcedByRule: string;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Privilege Escalation via Shadow Admin Field on User Create',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/users/cust_a',
    payload: {
      uid: 'cust_a',
      displayName: 'Mallory',
      email: 'mallory@example.com',
      phone: '9876543210',
      flatNumber: 'A-101',
      societyId: 'soc_prestige_lakeside',
      societyName: 'Prestige Lakeside Habitat',
      role: 'admin',
      isAdmin: true,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isValidUser() keys().hasOnly() rejects role and isAdmin',
  },
  {
    id: 2,
    name: 'Cross-User PII Snooping',
    actor: 'customer_soc_b',
    operation: 'get',
    path: '/users/cust_a',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'users allow get requires isOwner(userId) || isAdmin()',
  },
  {
    id: 3,
    name: 'Customer Product Price Tampering',
    actor: 'customer_soc_a',
    operation: 'update',
    path: '/products/prod_basmati_5kg',
    payload: { bulkPrice: 1 },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'products allow update requires isAdmin()',
  },
  {
    id: 4,
    name: 'Cross-Society Group Order Join Attempt',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/customerOrders/ord_cross_soc_01',
    payload: {
      orderId: 'ord_cross_soc_01',
      userId: 'cust_a',
      societyId: 'soc_dlf_cyber_greens',
      groupOrderId: 'grp_dlf_basmati',
      quantity: 1,
      unitPrice: 399,
      totalAmount: 399,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'customerOrders create verifies userDoc.societyId == incoming().societyId == groupOrder.societyId',
  },
  {
    id: 5,
    name: 'Client-Side Price Spoofing on Order Booking',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/customerOrders/ord_price_spoof_01',
    payload: {
      orderId: 'ord_price_spoof_01',
      userId: 'cust_a',
      societyId: 'soc_prestige_lakeside',
      groupOrderId: 'grp_prestige_basmati',
      quantity: 2,
      unitPrice: 10,
      totalAmount: 20,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'customerOrders create enforces incoming().unitPrice == groupOrder.bulkPrice && totalAmount == unitPrice * quantity',
  },
  {
    id: 6,
    name: 'Standalone Group Order Counter Manipulation',
    actor: 'customer_soc_a',
    operation: 'update',
    path: '/groupOrders/grp_prestige_basmati',
    payload: {
      currentOrders: 100,
      remainingOrders: 0,
      status: 'TARGET_REACHED',
      lastOrderId: 'ord_nonexistent',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'groupOrders update requires !exists(lastOrderId) && existsAfter(lastOrderId) with exact quantity delta match',
  },
  {
    id: 7,
    name: 'Exceeding Max Order Quantity or Campaign Capacity',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/customerOrders/ord_oversell_01',
    payload: {
      orderId: 'ord_oversell_01',
      userId: 'cust_a',
      societyId: 'soc_prestige_lakeside',
      groupOrderId: 'grp_prestige_basmati',
      quantity: 99,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'customerOrders create enforces quantity <= groupOrder.maxOrderQty and groupOrders enforces currentOrders <= maxCapacity',
  },
  {
    id: 8,
    name: 'Prematurely Marking COD Order as Paid / Collected',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/customerOrders/ord_cod_fake_paid',
    payload: {
      paymentMethod: 'COD',
      paymentStatus: 'COLLECTED',
      codCollectionStatus: 'COLLECTED',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'customerOrders create mandates paymentStatus == PENDING && codCollectionStatus == AWAITING_DELIVERY',
  },
  {
    id: 9,
    name: 'Customer Forging a Purchase Work Order',
    actor: 'customer_soc_a',
    operation: 'create',
    path: '/workOrders/WO_grp_prestige_basmati',
    payload: {
      workOrderId: 'WO_grp_prestige_basmati',
      status: 'PENDING',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'workOrders allow read, create, update, delete requires isAdmin()',
  },
  {
    id: 10,
    name: 'Cancelling an Order After Campaign Reached Target',
    actor: 'customer_soc_a',
    operation: 'update',
    path: '/customerOrders/ord_locked_01',
    payload: {
      orderStatus: 'CANCELLED',
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'customerOrders cancel action verifies parent groupOrder.status == ACTIVE and existing orderStatus == CONFIRMED',
  },
  {
    id: 11,
    name: 'Shadow Field Injection on Profile Update',
    actor: 'customer_soc_a',
    operation: 'update',
    path: '/users/cust_a',
    payload: {
      flatNumber: 'B-404',
      discountOverride: 95,
    },
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'users update affectedKeys().hasOnly() blocks unknown fields',
  },
  {
    id: 12,
    name: 'Email Spoofing With Unverified Email Token',
    actor: 'spoofed_unverified_admin',
    operation: 'list',
    path: '/workOrders',
    expectedResult: 'PERMISSION_DENIED',
    enforcedByRule: 'isAdmin() strictly requires request.auth.token.email_verified == true',
  },
];
