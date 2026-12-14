import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onDocumentUpdated } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();

const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-4ed460ab-3948-4c56-9863-0e49deebf109';
const db = getFirestore(DATABASE_ID);

const SUPER_ADMIN_UID = '36tauCYx6bT2NkeHjiZKjo3szu73';
const ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;
const PHONE_PATTERN = /^[0-9+\-\s]{6,20}$/;

function hasExplicitDeliveryCharge(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 10000
  );
}

function resolveDeliveryCharge(
  productDeliveryCharge: unknown,
  societyDeliveryCharge: unknown
): number {
  if (hasExplicitDeliveryCharge(productDeliveryCharge)) {
    return Math.min(10000, Math.round(productDeliveryCharge * 100) / 100);
  }
  if (hasExplicitDeliveryCharge(societyDeliveryCharge)) {
    return Math.min(10000, Math.round(societyDeliveryCharge * 100) / 100);
  }
  return 0;
}

function assertAuthenticated(auth: { uid: string; token?: { email?: string; email_verified?: boolean } } | undefined) {
  if (!auth || !auth.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  return auth;
}

function assertAdmin(auth: { uid: string; token?: { email?: string; email_verified?: boolean } } | undefined) {
  const caller = assertAuthenticated(auth);
  if (caller.uid !== SUPER_ADMIN_UID) {
    throw new HttpsError('permission-denied', 'Authorized Super Admin UID required.');
  }
  return caller;
}

/**
 * 1. placeGroupOrder
 * Server-authoritative, idempotent group-buying booking with Firestore transactions,
 * society isolation, price & deliveryCharge calculation, oversell protection,
 * COD ledger creation, and automatic PENDING Purchase Work Order foundation when target is reached.
 */
export const placeGroupOrder = onCall({ region: 'asia-south1' }, async (request) => {
  const auth = assertAuthenticated(request.auth);
  if (auth.uid === SUPER_ADMIN_UID) {
    throw new HttpsError('permission-denied', 'Super Admin cannot place customer orders.');
  }
  const data = (request.data || {}) as Record<string, unknown>;

  const groupOrderId = typeof data.groupOrderId === 'string' ? data.groupOrderId.trim() : '';
  const idempotencyKey = typeof data.idempotencyKey === 'string' ? data.idempotencyKey.trim() : '';
  const customerName = typeof data.customerName === 'string' ? data.customerName.trim().slice(0, 100) : '';
  const customerPhone = typeof data.customerPhone === 'string' ? data.customerPhone.trim().slice(0, 20) : '';
  const flatNumber = typeof data.flatNumber === 'string' ? data.flatNumber.trim().slice(0, 40) : '';
  const quantity = Math.floor(Number(data.quantity));

  if (!ID_PATTERN.test(groupOrderId)) {
    throw new HttpsError('invalid-argument', 'Invalid groupOrderId.');
  }
  if (!ID_PATTERN.test(idempotencyKey) || idempotencyKey.length < 8) {
    throw new HttpsError('invalid-argument', 'Invalid idempotencyKey.');
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new HttpsError('invalid-argument', 'Quantity must be a positive integer.');
  }
  if (!customerName || !flatNumber || !PHONE_PATTERN.test(customerPhone)) {
    throw new HttpsError('invalid-argument', 'Valid customerName, flatNumber, and customerPhone are required.');
  }

  const orderId = `ord_${idempotencyKey}`;
  const transactionId = `txn_${idempotencyKey}`;
  const workOrderId = `WO_${groupOrderId}`;

  const userRef = db.doc(`users/${auth.uid}`);
  const campaignRef = db.doc(`groupOrders/${groupOrderId}`);
  const orderRef = db.doc(`customerOrders/${orderId}`);
  const txnRef = db.doc(`transactions/${transactionId}`);
  const workOrderRef = db.doc(`workOrders/${workOrderId}`);

  return db.runTransaction(async (tx) => {
    // Idempotency replay check
    const existingOrderSnap = await tx.get(orderRef);
    if (existingOrderSnap.exists) {
      const existing = existingOrderSnap.data()!;
      if (existing.userId !== auth.uid) {
        throw new HttpsError('permission-denied', 'Duplicate order key belongs to another account.');
      }
      return {
        orderId: existing.orderId,
        transactionId: existing.transactionId,
        deliveryCharge: existing.deliveryCharge ?? 0,
        totalAmount: existing.totalAmount,
        savingsAmount: existing.savingsAmount,
        idempotentReplay: true,
      };
    }

    const [userSnap, campaignSnap, existingWoSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(campaignRef),
      tx.get(workOrderRef),
    ]);

    if (!userSnap.exists) {
      throw new HttpsError('failed-precondition', 'User profile not found.');
    }
    if (!campaignSnap.exists) {
      throw new HttpsError('not-found', 'Group campaign not found.');
    }

    const userDoc = userSnap.data()!;
    if (userDoc.accountStatus === 'BLOCKED') {
      throw new HttpsError('permission-denied', 'Customer account is blocked.');
    }
    const campaign = campaignSnap.data()!;
    const productRef = db.doc(`products/${campaign.productId}`);
    const societyRef = db.doc(`societies/${campaign.societyId}`);
    const [productSnap, societySnap] = await Promise.all([
      tx.get(productRef),
      tx.get(societyRef),
    ]);

    if (!productSnap.exists || !productSnap.data()?.active) {
      throw new HttpsError('failed-precondition', 'Product is currently inactive.');
    }
    if (!societySnap.exists || !societySnap.data()?.active) {
      throw new HttpsError('failed-precondition', 'Residential society is currently inactive.');
    }
    const product = productSnap.data()!;
    const society = societySnap.data()!;

    // Society isolation across user, campaign, and product
    if (!userDoc.societyId || userDoc.societyId !== campaign.societyId) {
      throw new HttpsError('permission-denied', 'Cannot join a group campaign outside your registered society.');
    }
    if (!product.societyId || product.societyId !== campaign.societyId) {
      throw new HttpsError('permission-denied', 'Product does not belong to the campaign society.');
    }

    if (campaign.status !== 'ACTIVE') {
      throw new HttpsError('failed-precondition', 'Group campaign is no longer active.');
    }

    if (quantity > campaign.maxOrderQty) {
      throw new HttpsError('invalid-argument', `Max quantity per flat is ${campaign.maxOrderQty}.`);
    }

    if (product.availableStock < quantity) {
      throw new HttpsError('resource-exhausted', 'Insufficient product stock.');
    }

    const nextOrders = campaign.currentOrders + quantity;
    if (nextOrders > campaign.maxCapacity) {
      throw new HttpsError('resource-exhausted', 'Group campaign capacity exceeded.');
    }

    // Authoritative server-side pricing & deliveryCharge precedence (Product explicit >=0 > Society >=0 > 0)
    const unitPrice = Math.round(Number(product.bulkPrice) * 100) / 100;
    const mrpUnitPrice = Math.round(Number(product.mrp) * 100) / 100;
    const deliveryCharge = resolveDeliveryCharge(product.deliveryCharge, society.deliveryCharge);
    const totalAmount = Math.round((unitPrice * quantity + deliveryCharge) * 100) / 100;
    const savingsAmount = Math.round((mrpUnitPrice - unitPrice) * quantity * 100) / 100;
    const remainingOrders = Math.max(0, campaign.targetOrders - nextOrders);
    const targetReached = nextOrders >= campaign.targetOrders;
    const nextStatus = targetReached ? 'TARGET_REACHED' : 'ACTIVE';

    tx.set(orderRef, {
      orderId,
      idempotencyKey,
      userId: auth.uid,
      customerName,
      customerPhone,
      flatNumber,
      societyId: campaign.societyId,
      societyName: campaign.societyName,
      groupOrderId,
      productId: campaign.productId,
      productName: campaign.productName,
      productImage: campaign.productImage,
      unit: campaign.unit,
      quantity,
      unitPrice,
      mrpUnitPrice,
      deliveryCharge,
      discountAmount: 0,
      couponCode: '',
      totalAmount,
      savingsAmount,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      orderStatus: 'CONFIRMED',
      transactionId,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(txnRef, {
      transactionId,
      orderId,
      userId: auth.uid,
      societyId: campaign.societyId,
      totalAmount,
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      codCollectionStatus: 'AWAITING_DELIVERY',
      collectedBy: '',
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(productRef, {
      availableStock: product.availableStock - quantity,
      updatedAt: FieldValue.serverTimestamp(),
    });

    let createdWorkOrderId = campaign.workOrderId || '';
    if (targetReached && !existingWoSnap.exists) {
      createdWorkOrderId = workOrderId;
      tx.set(workOrderRef, {
        workOrderId,
        groupOrderId,
        societyId: campaign.societyId,
        societyName: campaign.societyName,
        productId: campaign.productId,
        productName: campaign.productName,
        unit: campaign.unit,
        totalQuantity: nextOrders,
        bulkUnitPrice: unitPrice,
        estimatedTotalValue: unitPrice * nextOrders,
        status: 'PENDING',
        vendorDispatchLocked: true, // Phase 2 vendor automation locked
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(campaignRef, {
      currentOrders: nextOrders,
      remainingOrders,
      status: nextStatus,
      lastOrderId: orderId,
      workOrderId: createdWorkOrderId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      orderId,
      transactionId,
      deliveryCharge,
      totalAmount,
      savingsAmount,
      targetReached,
      workOrderId: createdWorkOrderId || null,
      idempotentReplay: false,
    };
  });
});

/**
 * 2. cancelCustomerOrder
 * Server-validated cancellation only while campaign is ACTIVE and order is CONFIRMED.
 */
export const cancelCustomerOrder = onCall({ region: 'asia-south1' }, async (request) => {
  const auth = assertAuthenticated(request.auth);
  const orderId = typeof request.data?.orderId === 'string' ? request.data.orderId.trim() : '';

  if (!ID_PATTERN.test(orderId)) {
    throw new HttpsError('invalid-argument', 'Invalid orderId.');
  }

  const orderRef = db.doc(`customerOrders/${orderId}`);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data()!;
    if (order.userId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Cannot cancel another customer order.');
    }
    if (order.orderStatus !== 'CONFIRMED') {
      throw new HttpsError('failed-precondition', 'Only confirmed orders can be cancelled.');
    }

    const campaignRef = db.doc(`groupOrders/${order.groupOrderId}`);
    const txnRef = db.doc(`transactions/${order.transactionId}`);
    const [campaignSnap, txnSnap] = await Promise.all([tx.get(campaignRef), tx.get(txnRef)]);

    if (!campaignSnap.exists || campaignSnap.data()!.status !== 'ACTIVE') {
      throw new HttpsError('failed-precondition', 'Cancellation closed after target completion.');
    }

    const campaign = campaignSnap.data()!;
    const nextOrders = Math.max(0, campaign.currentOrders - order.quantity);
    const nextRemaining = Math.max(0, campaign.targetOrders - nextOrders);

    tx.update(orderRef, {
      orderStatus: 'CANCELLED',
      paymentStatus: 'VOIDED',
      codCollectionStatus: 'CANCELLED',
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(campaignRef, {
      currentOrders: nextOrders,
      remainingOrders: nextRemaining,
      lastOrderId: orderId,
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (txnSnap.exists) {
      tx.update(txnRef, {
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    return { orderId, status: 'CANCELLED' };
  });
});

/**
 * 3. onGroupOrderTargetReached
 * Server-side Firestore trigger guaranteeing duplicate-proof PENDING Work Order generation
 * whenever any group campaign transitions to TARGET_REACHED.
 */
export const onGroupOrderTargetReached = onDocumentUpdated(
  {
    document: 'groupOrders/{groupOrderId}',
    database: DATABASE_ID,
    region: 'asia-south1',
  },
  async (event) => {
    const after = event.data?.after?.data();
    if (!after) return;
    if (after.status !== 'TARGET_REACHED' || after.currentOrders < after.targetOrders) return;

    const groupOrderId = event.params.groupOrderId;
    const workOrderId = `WO_${groupOrderId}`;
    const workOrderRef = db.doc(`workOrders/${workOrderId}`);
    const campaignRef = db.doc(`groupOrders/${groupOrderId}`);

    await db.runTransaction(async (tx) => {
      const existingWo = await tx.get(workOrderRef);
      if (existingWo.exists) return;

      tx.set(workOrderRef, {
        workOrderId,
        groupOrderId,
        societyId: after.societyId,
        societyName: after.societyName,
        productId: after.productId,
        productName: after.productName,
        unit: after.unit,
        totalQuantity: after.currentOrders,
        bulkUnitPrice: after.bulkPrice,
        estimatedTotalValue: after.bulkPrice * after.currentOrders,
        status: 'PENDING',
        vendorDispatchLocked: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.update(campaignRef, {
        workOrderId,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  }
);

/**
 * 4. confirmCodDelivery
 * Admin-only callable to confirm doorstep delivery & COD cash collection.
 */
export const confirmCodDelivery = onCall({ region: 'asia-south1' }, async (request) => {
  const admin = assertAdmin(request.auth);
  const orderId = typeof request.data?.orderId === 'string' ? request.data.orderId.trim() : '';
  const collectorName =
    typeof request.data?.collectorName === 'string'
      ? request.data.collectorName.trim().slice(0, 100)
      : admin.token?.email || 'Operations Admin';

  if (!ID_PATTERN.test(orderId)) {
    throw new HttpsError('invalid-argument', 'Invalid orderId.');
  }

  const orderRef = db.doc(`customerOrders/${orderId}`);
  const deliveryId = `del_${orderId}`;
  const deliveryRef = db.doc(`deliveryRecords/${deliveryId}`);

  return db.runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef);
    if (!orderSnap.exists) {
      throw new HttpsError('not-found', 'Order not found.');
    }
    const order = orderSnap.data()!;
    if (order.orderStatus === 'CANCELLED') {
      throw new HttpsError('failed-precondition', 'Cannot deliver a cancelled order.');
    }

    const txnRef = db.doc(`transactions/${order.transactionId}`);

    tx.update(orderRef, {
      orderStatus: 'DELIVERED',
      paymentStatus: 'COLLECTED',
      codCollectionStatus: 'COLLECTED',
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.update(txnRef, {
      paymentStatus: 'COLLECTED',
      codCollectionStatus: 'COLLECTED',
      collectedBy: collectorName,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(
      deliveryRef,
      {
        deliveryId,
        orderId,
        groupOrderId: order.groupOrderId,
        userId: order.userId,
        societyId: order.societyId,
        flatNumber: order.flatNumber,
        scheduledSlot: 'Society Bulk Drop Completed',
        deliveryStatus: 'DELIVERED',
        codCollected: true,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return { orderId, deliveryId, paymentStatus: 'COLLECTED' };
  });
});
