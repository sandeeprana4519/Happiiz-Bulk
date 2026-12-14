import {
  EmailAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  updatePassword,
  updateProfile,
  verifyBeforeUpdateEmail,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isSuperAdminUid,
  OperationType,
} from '../lib/firebase';
import { resolveSiteSettings } from '../lib/defaultSiteSettings';
import {
  SCHEMA_LIMITS,
  type AdminProfile,
  type AppSetting,
  type Category,
  type Coupon,
  type CouponDiscountType,
  type CustomerAccountStatus,
  type CustomerOrder,
  type DietaryType,
  type GroupOrder,
  type Product,
  type ProductCategory,
  type ProductUnitType,
  type Society,
  type TransactionRecord,
  type UserProfile,
  type WorkOrder,
} from '../types/models';

function sanitizeString(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function makeSlugId(prefix: string, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 32);
  const rand = Math.random().toString(36).slice(2, 6);
  return `${prefix}_${slug || 'item'}_${rand}`;
}

export function generateIdempotencyKey(): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return `idem_${randomPart}`;
}

export async function checkIsAdminUser(firebaseUser: User | null): Promise<boolean> {
  if (!firebaseUser) return false;
  return isSuperAdminUid(firebaseUser.uid);
}

export async function ensureAdminProfile(firebaseUser: User): Promise<AdminProfile> {
  const path = `admins/${firebaseUser.uid}`;
  const adminRef = doc(db, 'admins', firebaseUser.uid);

  try {
    const existingSnap = await getDoc(adminRef);
    const displayName = sanitizeString(
      firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Operations Admin',
      SCHEMA_LIMITS.DISPLAY_NAME_MAX
    );
    const email = sanitizeString(firebaseUser.email || '', SCHEMA_LIMITS.EMAIL_MAX);

    if (existingSnap.exists()) {
      const data = existingSnap.data() as Partial<AdminProfile>;
      if (data.displayName && data.role === 'SUPER_ADMIN' && data.updatedAt) {
        if (email && data.email && data.email.toLowerCase() !== email.toLowerCase()) {
          await updateDoc(adminRef, {
            email,
            updatedAt: serverTimestamp(),
          });
          const refreshed = await getDoc(adminRef);
          return refreshed.data() as AdminProfile;
        }
        return data as AdminProfile;
      }
      // Upgrade legacy admin doc cleanly to SUPER_ADMIN
      await setDoc(adminRef, {
        uid: firebaseUser.uid,
        email,
        displayName: data.displayName || displayName,
        role: 'SUPER_ADMIN',
        createdAt: data.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const updatedSnap = await getDoc(adminRef);
      return updatedSnap.data() as AdminProfile;
    }

    await setDoc(adminRef, {
      uid: firebaseUser.uid,
      email,
      displayName,
      role: 'SUPER_ADMIN',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    const createdSnap = await getDoc(adminRef);
    return createdSnap.data() as AdminProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface InitialUserProfileDetails {
  displayName?: string;
  phone?: string;
  tower?: string;
  flatNumber?: string;
  societyId?: string;
  societyName?: string;
}

const inFlightUserProfiles = new Map<string, Promise<UserProfile>>();

async function resolveVerifiedSocietySelection(
  societyId: string,
  societyName: string
): Promise<{ societyId: string; societyName: string }> {
  const cleanId = sanitizeString(societyId || '', SCHEMA_LIMITS.ID_MAX);
  if (!cleanId) return { societyId: '', societyName: '' };
  try {
    const snap = await getDoc(doc(db, 'societies', cleanId));
    if (snap.exists()) {
      const soc = snap.data() as Partial<Society>;
      return {
        societyId: cleanId,
        societyName: sanitizeString(
          soc.name || societyName || '',
          SCHEMA_LIMITS.SOCIETY_NAME_MAX
        ),
      };
    }
  } catch {
    // Society doc does not exist or is inactive; fall back safely to empty
  }
  return { societyId: '', societyName: '' };
}

export async function ensureUserProfile(
  firebaseUser: User,
  initialDetails?: InitialUserProfileDetails
): Promise<UserProfile> {
  const existingFlight = inFlightUserProfiles.get(firebaseUser.uid);
  if (existingFlight) {
    return existingFlight;
  }

  const run = (async (): Promise<UserProfile> => {
    const path = `users/${firebaseUser.uid}`;
    const userRef = doc(db, 'users', firebaseUser.uid);

    try {
      const existingSnap = await getDoc(userRef);
      if (existingSnap.exists()) {
        return existingSnap.data() as UserProfile;
      }

      const displayName = sanitizeString(
        initialDetails?.displayName ||
          firebaseUser.displayName ||
          firebaseUser.email?.split('@')[0] ||
          'Resident',
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      );
      const email = sanitizeString(
        (firebaseUser.email || '').toLowerCase(),
        SCHEMA_LIMITS.EMAIL_MAX
      );
      const photoURL = sanitizeString(firebaseUser.photoURL || '', 500);
      const rawPhone = sanitizeString(initialDetails?.phone || '', SCHEMA_LIMITS.PHONE_MAX);
      const safePhone = SCHEMA_LIMITS.PHONE_PATTERN.test(rawPhone) ? rawPhone : '';
      const tower = sanitizeString(initialDetails?.tower || '', 40);
      const flatNumber = sanitizeString(
        initialDetails?.flatNumber || '',
        SCHEMA_LIMITS.FLAT_NUMBER_MAX
      );
      const verifiedSociety = await resolveVerifiedSocietySelection(
        initialDetails?.societyId || '',
        initialDetails?.societyName || ''
      );

      const payload = {
        uid: firebaseUser.uid,
        displayName,
        email,
        photoURL,
        phone: safePhone,
        tower,
        flatNumber,
        societyId: verifiedSociety.societyId,
        societyName: verifiedSociety.societyName,
        accountStatus: 'ACTIVE',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(userRef, payload);
      const createdSnap = await getDoc(userRef);
      return createdSnap.data() as UserProfile;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    }
  })();

  inFlightUserProfiles.set(firebaseUser.uid, run);
  try {
    return await run;
  } finally {
    inFlightUserProfiles.delete(firebaseUser.uid);
  }
}

export async function updateCustomerPhoneOnly(
  uid: string,
  phone: string
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPhone = sanitizeString(phone, SCHEMA_LIMITS.PHONE_MAX);
  if (!cleanPhone) {
    throw new Error('Please enter a valid mobile number.');
  }
  if (!SCHEMA_LIMITS.PHONE_PATTERN.test(cleanPhone)) {
    throw new Error('Mobile number can only contain digits, spaces, + or -.');
  }

  try {
    await updateDoc(doc(db, 'users', uid), {
      phone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCustomerPasswordSecure(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Please sign in to update your password.');
  }
  if (!currentPassword) {
    throw new Error('Please enter your current password.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }
  try {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await updatePassword(user, newPassword);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
      throw new Error('Current password is incorrect. Please check and try again.');
    }
    if (code === 'auth/weak-password') {
      throw new Error('New password must be at least 6 characters long.');
    }
    if (code === 'auth/requires-recent-login') {
      throw new Error('Please sign out and sign in again before updating your password.');
    }
    throw new Error(
      err instanceof Error ? err.message : 'Unable to update your password.'
    );
  }
}

export async function updateUserProfileDetails(
  uid: string,
  updates: {
    displayName: string;
    phone: string;
    flatNumber: string;
    societyId: string;
    societyName: string;
  }
): Promise<void> {
  const path = `users/${uid}`;
  const cleanPhone = sanitizeString(updates.phone, SCHEMA_LIMITS.PHONE_MAX);
  if (!SCHEMA_LIMITS.PHONE_PATTERN.test(cleanPhone)) {
    throw new Error('Phone number can only contain digits, spaces, + or -.');
  }

  const verifiedSociety = await resolveVerifiedSocietySelection(
    updates.societyId,
    updates.societyName
  );

  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: sanitizeString(
        updates.displayName || 'Resident',
        SCHEMA_LIMITS.DISPLAY_NAME_MAX
      ),
      phone: cleanPhone,
      flatNumber: sanitizeString(updates.flatNumber, SCHEMA_LIMITS.FLAT_NUMBER_MAX),
      societyId: verifiedSociety.societyId,
      societyName: verifiedSociety.societyName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function selectUserSociety(uid: string, society: Society): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      societyId: society.societyId,
      societyName: sanitizeString(society.name, SCHEMA_LIMITS.SOCIETY_NAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface PlaceOrderInput {
  userId: string;
  customerName: string;
  customerPhone: string;
  flatNumber: string;
  groupOrderId: string;
  quantity: number;
  couponCode?: string;
  idempotencyKey: string;
  isAdmin: boolean;
}

export interface PlaceOrderResult {
  orderId: string;
  transactionId: string;
  totalAmount: number;
  savingsAmount: number;
  discountAmount: number;
  deliveryCharge: number;
  couponCode: string;
  targetReached: boolean;
  workOrderId: string | null;
}

export function hasExplicitDeliveryCharge(
  value?: number | null
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    value <= 10000
  );
}

export function resolveDeliveryCharge(
  productDeliveryCharge?: number | null,
  societyDeliveryCharge?: number | null
): number {
  if (hasExplicitDeliveryCharge(productDeliveryCharge)) {
    return Math.min(10000, Math.round(productDeliveryCharge * 100) / 100);
  }
  if (hasExplicitDeliveryCharge(societyDeliveryCharge)) {
    return Math.min(10000, Math.round(societyDeliveryCharge * 100) / 100);
  }
  return 0;
}

export function calculateCouponDiscount(
  coupon: Coupon,
  subtotal: number,
  societyId: string
): { valid: boolean; discount: number; reason?: string } {
  if (!coupon.active) {
    return { valid: false, discount: 0, reason: 'This coupon is currently inactive.' };
  }
  if (coupon.societyId && coupon.societyId !== societyId) {
    return {
      valid: false,
      discount: 0,
      reason: 'This coupon is restricted to a different residential society.',
    };
  }
  if (coupon.expiryDate) {
    const today = new Date().toISOString().slice(0, 10);
    if (coupon.expiryDate < today) {
      return { valid: false, discount: 0, reason: 'This coupon has expired.' };
    }
  }
  if (coupon.usageLimit > 0 && coupon.usageCount >= coupon.usageLimit) {
    return { valid: false, discount: 0, reason: 'Coupon usage limit reached.' };
  }
  if (subtotal < coupon.minOrderAmount) {
    return {
      valid: false,
      discount: 0,
      reason: `Minimum order value for ${coupon.code} is ₹${coupon.minOrderAmount}.`,
    };
  }

  let rawDiscount = 0;
  if (coupon.discountType === 'FLAT') {
    rawDiscount = Math.floor(coupon.discountValue);
  } else {
    rawDiscount = Math.floor((subtotal * coupon.discountValue) / 100);
    if (coupon.maxDiscount > 0) {
      rawDiscount = Math.min(rawDiscount, Math.floor(coupon.maxDiscount));
    }
  }

  const finalDiscount = Math.min(rawDiscount, Math.max(0, Math.floor(subtotal - 1)));
  if (finalDiscount <= 0) {
    return { valid: false, discount: 0, reason: 'Coupon discount is not applicable on this amount.' };
  }
  return { valid: true, discount: finalDiscount };
}

export async function fetchActiveCouponByCode(code: string): Promise<Coupon | null> {
  const clean = code.trim().toUpperCase();
  if (!clean || !SCHEMA_LIMITS.COUPON_CODE_PATTERN.test(clean)) {
    return null;
  }
  try {
    const snap = await getDoc(doc(db, 'coupons', clean));
    if (!snap.exists()) return null;
    const data = snap.data() as Coupon;
    return data.active ? data : null;
  } catch {
    return null;
  }
}

export interface AtomicOrderValidationContext {
  activeUid: string;
  cleanQty: number;
  cleanName: string;
  cleanPhone: string;
  cleanFlat: string;
  idempotencyKey: string;
  groupOrderId: string;
  normalizedCouponCode: string;
  userProfile: UserProfile | null;
  campaign: GroupOrder | null;
  product: Product | null;
  society: Society | null;
  existingOrder: CustomerOrder | null;
  existingTransaction: TransactionRecord | null;
  couponData: Coupon | null;
}

export type AtomicOrderValidationOutcome =
  | {
      kind: 'EXISTING_ORDER';
      result: PlaceOrderResult;
    }
  | {
      kind: 'CREATE_ORDER';
      orderId: string;
      transactionId: string;
      orderDoc: Omit<CustomerOrder, 'createdAt' | 'updatedAt'>;
      transactionDoc: Omit<TransactionRecord, 'createdAt' | 'updatedAt'>;
      campaignUpdate: {
        currentOrders: number;
        remainingOrders: number;
        status: 'ACTIVE' | 'TARGET_REACHED';
        lastOrderId: string;
      };
      result: PlaceOrderResult;
    };

/**
 * Pure atomic booking validator & payload builder.
 * Enforces idempotency (customerOrders + transactions), strict society isolation,
 * active product/campaign checks, DB price/MRP/deliveryCharge parity, and exact totals.
 */
export function evaluateAtomicOrderBooking(
  ctx: AtomicOrderValidationContext
): AtomicOrderValidationOutcome {
  const orderId = `ord_${ctx.idempotencyKey}`;
  const transactionId = `txn_${ctx.idempotencyKey}`;

  // 1. Safe idempotency handling: NEVER overwrite existing customerOrders or transactions
  if (ctx.existingOrder) {
    if (ctx.existingOrder.userId !== ctx.activeUid) {
      throw new Error(
        'Duplicate booking attempt detected for an existing order key. Please refresh and try again.'
      );
    }
    return {
      kind: 'EXISTING_ORDER',
      result: {
        orderId: ctx.existingOrder.orderId,
        transactionId: ctx.existingOrder.transactionId,
        totalAmount: ctx.existingOrder.totalAmount,
        savingsAmount: ctx.existingOrder.savingsAmount,
        discountAmount: ctx.existingOrder.discountAmount || 0,
        deliveryCharge: ctx.existingOrder.deliveryCharge || 0,
        couponCode: ctx.existingOrder.couponCode || '',
        targetReached: ctx.campaign?.status === 'TARGET_REACHED',
        workOrderId: ctx.campaign?.workOrderId || null,
      },
    };
  }

  if (ctx.existingTransaction) {
    throw new Error(
      'Duplicate booking attempt detected: a transaction already exists for this order key. Please check My Orders.'
    );
  }

  // 2. Authoritative reference existence checks
  if (!ctx.userProfile) {
    throw new Error('User profile not found. Please sign in again.');
  }
  if (!ctx.campaign) {
    throw new Error('This group-buying campaign is no longer available.');
  }
  if (!ctx.product) {
    throw new Error('This product is no longer available in the catalog.');
  }
  if (!ctx.society || ctx.society.active !== true) {
    throw new Error('This residential society is currently inactive.');
  }

  const { userProfile, campaign, product, society } = ctx;

  // 3. Account access & strict society isolation across User, GroupOrder, and Product
  if (userProfile.accountStatus === 'BLOCKED') {
    throw new Error(
      'Your account has been restricted by Happiiz Bulk Admin. Please contact support.'
    );
  }
  const userSocietyId = (userProfile.societyId || '').trim();
  const campaignSocietyId = (campaign.societyId || '').trim();
  const productSocietyId = (product.societyId || '').trim();

  if (!userSocietyId) {
    throw new Error('Please select your residential society before joining a group deal.');
  }
  if (!campaignSocietyId || userSocietyId !== campaignSocietyId) {
    throw new Error(
      `Society mismatch: This campaign belongs to ${campaign.societyName}. Switch to your registered society to place an order.`
    );
  }
  if (campaign.productId !== product.productId) {
    throw new Error('Product reference mismatch for this group deal. Please refresh and try again.');
  }
  if (product.active !== true) {
    throw new Error('This product is currently unavailable or inactive.');
  }
  if (!productSocietyId || productSocietyId !== campaignSocietyId) {
    throw new Error(
      'Product society mismatch: This product does not belong to your registered society.'
    );
  }

  // 4. Campaign state & oversell protection
  if (campaign.status !== 'ACTIVE') {
    throw new Error('This campaign has already closed or reached its group target.');
  }
  const maxOrderQty = Math.floor(Number(campaign.maxOrderQty || 50));
  if (ctx.cleanQty > maxOrderQty) {
    throw new Error(`Maximum allowed per flat is ${maxOrderQty} units.`);
  }

  const currentOrders = Math.floor(Number(campaign.currentOrders || 0));
  const targetOrders = Math.floor(Number(campaign.targetOrders || 1));
  const maxCapacity = Math.floor(Number(campaign.maxCapacity || targetOrders));

  const nextCurrentOrders = currentOrders + ctx.cleanQty;
  if (nextCurrentOrders > maxCapacity) {
    const slotsLeft = Math.max(0, maxCapacity - currentOrders);
    throw new Error(
      slotsLeft > 0
        ? `Only ${slotsLeft} units left in this batch capacity. Please reduce your quantity.`
        : 'This batch has reached maximum capacity.'
    );
  }

  const nextRemaining = Math.max(0, targetOrders - nextCurrentOrders);
  const targetReached = nextCurrentOrders >= targetOrders;
  const nextStatus: 'ACTIVE' | 'TARGET_REACHED' = targetReached
    ? 'TARGET_REACHED'
    : 'ACTIVE';

  // 5. Authoritative DB pricing parity: Product <-> GroupOrder <-> Society deliveryCharge
  const productBulkPrice = Number(product.bulkPrice);
  const campaignBulkPrice = Number(campaign.bulkPrice);
  const productMrp = Number(product.mrp);
  const campaignMrp = Number(campaign.mrp);

  if (
    !Number.isFinite(productBulkPrice) ||
    !Number.isFinite(campaignBulkPrice) ||
    !Number.isFinite(productMrp) ||
    !Number.isFinite(campaignMrp) ||
    productBulkPrice <= 0 ||
    productMrp < productBulkPrice
  ) {
    throw new Error('Invalid product pricing detected. Please contact support.');
  }
  if (Math.abs(campaignBulkPrice - productBulkPrice) > 0.01) {
    throw new Error(
      'Product price mismatch detected. Please refresh the page to load the latest price.'
    );
  }
  if (Math.abs(campaignMrp - productMrp) > 0.01) {
    throw new Error(
      'Product MRP mismatch detected. Please refresh the page to load the latest price.'
    );
  }

  const expectedDeliveryCharge = resolveDeliveryCharge(
    product.deliveryCharge,
    society.deliveryCharge
  );

  // 6. Exact subtotal, optional coupon discount, totalAmount & savingsAmount calculations
  const unitPrice = Math.round(productBulkPrice * 100) / 100;
  const mrpUnitPrice = Math.round(productMrp * 100) / 100;
  const subtotal = Math.round(unitPrice * ctx.cleanQty * 100) / 100;
  let appliedCouponCode = '';
  let discountAmount = 0;

  if (ctx.normalizedCouponCode) {
    if (!ctx.couponData) {
      throw new Error(`Coupon "${ctx.normalizedCouponCode}" is invalid or no longer active.`);
    }
    const evalResult = calculateCouponDiscount(
      ctx.couponData,
      subtotal,
      campaignSocietyId
    );
    if (!evalResult.valid) {
      throw new Error(evalResult.reason || 'Coupon cannot be applied to this order.');
    }
    appliedCouponCode = ctx.couponData.code;
    discountAmount = Math.floor(evalResult.discount);
  }

  const deliveryCharge = expectedDeliveryCharge;
  const rawExpectedTotal = subtotal - discountAmount + deliveryCharge;
  const rawExpectedSavings = (mrpUnitPrice - unitPrice) * ctx.cleanQty + discountAmount;
  const totalAmount = Math.round(rawExpectedTotal * 100) / 100;
  const savingsAmount = Math.round(rawExpectedSavings * 100) / 100;

  if (
    !Number.isFinite(totalAmount) ||
    totalAmount <= 0 ||
    !Number.isFinite(savingsAmount) ||
    savingsAmount < 0 ||
    Math.abs(totalAmount - rawExpectedTotal) > 0.01 ||
    Math.abs(savingsAmount - rawExpectedSavings) > 0.01
  ) {
    throw new Error('Order total calculation validation failed. Please refresh and try again.');
  }

  const rawCampaignImg = (campaign.productImage || '').trim();
  const safeProductImage =
    rawCampaignImg &&
    rawCampaignImg.length <= 300000 &&
    (rawCampaignImg.startsWith('/') ||
      rawCampaignImg.startsWith('https://') ||
      rawCampaignImg.startsWith('http://') ||
      rawCampaignImg.startsWith('data:image/'))
      ? rawCampaignImg
      : '';

  const orderDoc: Omit<CustomerOrder, 'createdAt' | 'updatedAt'> = {
    orderId,
    idempotencyKey: ctx.idempotencyKey,
    userId: ctx.activeUid,
    customerName: ctx.cleanName,
    customerPhone: ctx.cleanPhone,
    flatNumber: ctx.cleanFlat,
    societyId: campaignSocietyId,
    societyName: sanitizeString(campaign.societyName || society.name || 'Society', 160) || 'Society',
    groupOrderId: ctx.groupOrderId,
    productId: product.productId,
    productName: sanitizeString(campaign.productName || product.name || 'Product', 160) || 'Product',
    productImage: safeProductImage,
    unit: sanitizeString(campaign.unit || product.unit || '1 Pack', 60) || '1 Pack',
    quantity: ctx.cleanQty,
    unitPrice,
    mrpUnitPrice,
    totalAmount,
    savingsAmount,
    couponCode: appliedCouponCode,
    discountAmount,
    deliveryCharge,
    paymentMethod: 'COD',
    paymentStatus: 'PENDING',
    codCollectionStatus: 'AWAITING_DELIVERY',
    orderStatus: 'CONFIRMED',
    transactionId,
  };

  const transactionDoc: Omit<TransactionRecord, 'createdAt' | 'updatedAt'> = {
    transactionId,
    orderId,
    userId: ctx.activeUid,
    societyId: campaignSocietyId,
    totalAmount,
    paymentMethod: 'COD',
    paymentStatus: 'PENDING',
    codCollectionStatus: 'AWAITING_DELIVERY',
    collectedBy: '',
  };

  return {
    kind: 'CREATE_ORDER',
    orderId,
    transactionId,
    orderDoc,
    transactionDoc,
    campaignUpdate: {
      currentOrders: nextCurrentOrders,
      remainingOrders: nextRemaining,
      status: nextStatus,
      lastOrderId: orderId,
    },
    result: {
      orderId,
      transactionId,
      totalAmount,
      savingsAmount,
      discountAmount,
      deliveryCharge,
      couponCode: appliedCouponCode,
      targetReached,
      workOrderId: null,
    },
  };
}

/**
 * Atomic, idempotent group-buying booking transaction.
 * - Reads authoritative user, campaign, product, society, existing order, and existing transaction inside the transaction
 * - Never trusts client-passed pricing or order counts
 * - Verifies customer's society matches campaign's society AND product's society
 * - Verifies product is active and price, MRP, deliveryCharge, totals, and savings match DB
 * - Returns existing order safely on idempotent retry without overwriting documents or double-incrementing counters
 * - Creates customerOrder + COD transaction + increments groupOrder atomically
 */
export async function placeGroupOrderTransaction(
  input: PlaceOrderInput
): Promise<PlaceOrderResult> {
  const cleanQty = Math.floor(Number(input.quantity));
  if (!Number.isInteger(cleanQty) || cleanQty < 1) {
    throw new Error('Please choose a valid quantity of at least 1.');
  }

  const cleanPhone = sanitizeString(input.customerPhone, SCHEMA_LIMITS.PHONE_MAX);
  if (cleanPhone.length < 6 || !SCHEMA_LIMITS.PHONE_REQUIRED_PATTERN.test(cleanPhone)) {
    throw new Error('Please enter a valid 10-digit mobile number for delivery confirmation.');
  }

  const cleanFlat = sanitizeString(input.flatNumber, SCHEMA_LIMITS.FLAT_NUMBER_MAX);
  if (!cleanFlat) {
    throw new Error('Please enter your tower & flat number for society doorstep drop.');
  }

  const cleanName = sanitizeString(input.customerName, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
  if (!cleanName) {
    throw new Error('Please enter your name for delivery verification.');
  }

  const cleanIdempotencyKey = sanitizeString(input.idempotencyKey || '', 100);
  if (
    cleanIdempotencyKey.length < 8 ||
    !SCHEMA_LIMITS.ID_PATTERN.test(cleanIdempotencyKey)
  ) {
    throw new Error('Invalid order reference key. Please refresh and try again.');
  }

  const activeUid = auth.currentUser?.uid || input.userId;
  if (!activeUid || activeUid !== input.userId) {
    throw new Error('Your login session has expired. Please sign in again to place your order.');
  }

  const orderId = `ord_${cleanIdempotencyKey}`;
  const transactionId = `txn_${cleanIdempotencyKey}`;

  const userRef = doc(db, 'users', activeUid);
  const campaignRef = doc(db, 'groupOrders', input.groupOrderId);
  const orderRef = doc(db, 'customerOrders', orderId);
  const txnRef = doc(db, 'transactions', transactionId);

  let result: PlaceOrderResult;
  let failingPath = `customerOrders/${orderId}`;

  try {
    result = await runTransaction(db, async (tx) => {
      const normalizedCouponCode = (input.couponCode || '').trim().toUpperCase();
      const couponRef =
        normalizedCouponCode && SCHEMA_LIMITS.COUPON_CODE_PATTERN.test(normalizedCouponCode)
          ? doc(db, 'coupons', normalizedCouponCode)
          : null;

      // 1. Read user profile, group campaign, existing customerOrder, existing transaction & optional coupon
      failingPath = `users/${activeUid} + groupOrders/${input.groupOrderId}`;
      const [userSnap, campaignSnap, existingOrderSnap, existingTxnSnap, couponSnap] =
        await Promise.all([
          tx.get(userRef),
          tx.get(campaignRef),
          tx.get(orderRef),
          tx.get(txnRef),
          couponRef ? tx.get(couponRef) : Promise.resolve(null),
        ]);

      const existingOrder = existingOrderSnap.exists()
        ? (existingOrderSnap.data() as CustomerOrder)
        : null;
      const existingTransaction = existingTxnSnap.exists()
        ? (existingTxnSnap.data() as TransactionRecord)
        : null;
      const userProfile = userSnap.exists()
        ? (userSnap.data() as UserProfile)
        : null;
      const campaign = campaignSnap.exists()
        ? (campaignSnap.data() as GroupOrder)
        : null;
      const couponData =
        couponSnap && couponSnap.exists() ? (couponSnap.data() as Coupon) : null;

      // Short-circuit duplicate idempotency check before extra reads
      if (existingOrder || existingTransaction) {
        const dupOutcome = evaluateAtomicOrderBooking({
          activeUid,
          cleanQty,
          cleanName,
          cleanPhone,
          cleanFlat,
          idempotencyKey: cleanIdempotencyKey,
          groupOrderId: input.groupOrderId,
          normalizedCouponCode,
          userProfile,
          campaign,
          product: null,
          society: null,
          existingOrder,
          existingTransaction,
          couponData,
        });
        if (dupOutcome.kind === 'EXISTING_ORDER') {
          return dupOutcome.result;
        }
      }

      // 2. Read authoritative product & society references BEFORE any transaction writes
      let product: Product | null = null;
      let society: Society | null = null;
      if (campaign?.productId && campaign?.societyId) {
        failingPath = `products/${campaign.productId} + societies/${campaign.societyId}`;
        const [productSnap, societySnap] = await Promise.all([
          tx.get(doc(db, 'products', campaign.productId)),
          tx.get(doc(db, 'societies', campaign.societyId)),
        ]);
        product = productSnap.exists() ? (productSnap.data() as Product) : null;
        society = societySnap.exists() ? (societySnap.data() as Society) : null;
      }

      // 3. Validate all references, society isolation, active flags, DB pricing & exact totals
      const outcome = evaluateAtomicOrderBooking({
        activeUid,
        cleanQty,
        cleanName,
        cleanPhone,
        cleanFlat,
        idempotencyKey: cleanIdempotencyKey,
        groupOrderId: input.groupOrderId,
        normalizedCouponCode,
        userProfile,
        campaign,
        product,
        society,
        existingOrder,
        existingTransaction,
        couponData,
      });

      if (outcome.kind === 'EXISTING_ORDER') {
        return outcome.result;
      }

      // 4. Atomic writes (create-only for customerOrders & transactions; atomic increment on groupOrders)
      failingPath = `customerOrders/${outcome.orderId}`;
      tx.set(orderRef, {
        ...outcome.orderDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      failingPath = `transactions/${outcome.transactionId}`;
      tx.set(txnRef, {
        ...outcome.transactionDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      failingPath = `groupOrders/${input.groupOrderId}`;
      tx.update(campaignRef, {
        ...outcome.campaignUpdate,
        updatedAt: serverTimestamp(),
      });

      return outcome.result;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Society mismatch') ||
        error.message.includes('Product society mismatch') ||
        error.message.includes('Product reference mismatch') ||
        error.message.includes('Product price mismatch') ||
        error.message.includes('Product MRP mismatch') ||
        error.message.includes('Delivery charge mismatch') ||
        error.message.includes('Invalid product pricing') ||
        error.message.includes('Order total calculation') ||
        error.message.includes('Duplicate booking attempt') ||
        error.message.includes('This product is') ||
        error.message.includes('residential society is currently inactive') ||
        error.message.includes('Maximum allowed') ||
        error.message.includes('This campaign') ||
        error.message.includes('Only ') ||
        error.message.includes('Coupon') ||
        error.message.includes('Minimum order') ||
        error.message.includes('restricted by Happiiz Bulk Admin') ||
        error.message.includes('select your residential society') ||
        error.message.includes('User profile not found') ||
        error.message.includes('login session has expired'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, failingPath);
  }

  // Customer delivery details are locked to their registered profile; no profile rewrite needed.

  // If campaign just reached target and operator is Admin, generate deterministic PENDING Work Order
  // (In Phase 2 / Blaze deployment, the Cloud Function onGroupOrderTargetReached handles this for all customers.)
  if (result.targetReached && input.isAdmin) {
    try {
      const workOrder = await generateWorkOrderForCampaign(input.groupOrderId);
      result.workOrderId = workOrder.workOrderId;
    } catch (err) {
      console.warn('Automatic Work Order notice:', err);
    }
  }

  return result;
}

/**
 * Atomic order cancellation respecting business rules:
 * Only allowed when order is CONFIRMED and parent group campaign is still ACTIVE.
 */
export async function cancelCustomerOrderTransaction(orderId: string): Promise<void> {
  const orderRef = doc(db, 'customerOrders', orderId);

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order not found.');
      }

      const order = orderSnap.data() as CustomerOrder;
      if (order.orderStatus !== 'CONFIRMED') {
        throw new Error('Only confirmed orders can be cancelled.');
      }

      const campaignRef = doc(db, 'groupOrders', order.groupOrderId);
      const txnRef = doc(db, 'transactions', order.transactionId);

      const [campaignSnap, txnSnap] = await Promise.all([
        tx.get(campaignRef),
        tx.get(txnRef),
      ]);

      if (!campaignSnap.exists()) {
        throw new Error('Linked group campaign not found.');
      }

      const campaign = campaignSnap.data() as GroupOrder;
      if (campaign.status !== 'ACTIVE') {
        throw new Error(
          'Cancellation window closed: this society campaign has already reached its target and locked for procurement.'
        );
      }

      const nextCurrent = Math.max(0, campaign.currentOrders - order.quantity);
      const nextRemaining = Math.max(0, campaign.targetOrders - nextCurrent);

      tx.update(orderRef, {
        orderStatus: 'CANCELLED',
        paymentStatus: 'VOIDED',
        codCollectionStatus: 'CANCELLED',
        updatedAt: serverTimestamp(),
      });

      tx.update(campaignRef, {
        currentOrders: nextCurrent,
        remainingOrders: nextRemaining,
        lastOrderId: order.orderId,
        updatedAt: serverTimestamp(),
      });

      if (txnSnap.exists()) {
        tx.update(txnRef, {
          paymentStatus: 'VOIDED',
          codCollectionStatus: 'CANCELLED',
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Cancellation window') ||
        error.message.includes('Only confirmed') ||
        error.message.includes('not found'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `customerOrders/${orderId}`);
  }
}

/**
 * Deterministic Purchase Work Order creation (Admin / Server-only enforced by Firestore Rules).
 * Uses Work Order ID `WO_${groupOrderId}` to guarantee zero duplicates.
 * Always initializes status to PENDING and locks vendor dispatch for Phase 2.
 */
export async function generateWorkOrderForCampaign(groupOrderId: string): Promise<WorkOrder> {
  const workOrderId = `WO_${groupOrderId}`;
  const campaignRef = doc(db, 'groupOrders', groupOrderId);
  const workOrderRef = doc(db, 'workOrders', workOrderId);

  try {
    return await runTransaction(db, async (tx) => {
      const [campaignSnap, existingWoSnap] = await Promise.all([
        tx.get(campaignRef),
        tx.get(workOrderRef),
      ]);

      if (!campaignSnap.exists()) {
        throw new Error('Group campaign not found.');
      }

      if (existingWoSnap.exists()) {
        return existingWoSnap.data() as WorkOrder;
      }

      const campaign = campaignSnap.data() as GroupOrder;
      if (campaign.currentOrders < campaign.targetOrders) {
        throw new Error(
          `Campaign has not reached its target yet (${campaign.currentOrders}/${campaign.targetOrders}).`
        );
      }

      const estimatedTotalValue = campaign.bulkPrice * campaign.currentOrders;

      const workOrderPayload = {
        workOrderId,
        groupOrderId: campaign.groupOrderId,
        societyId: campaign.societyId,
        societyName: campaign.societyName,
        productId: campaign.productId,
        productName: campaign.productName,
        unit: campaign.unit,
        totalQuantity: campaign.currentOrders,
        bulkUnitPrice: campaign.bulkPrice,
        estimatedTotalValue,
        status: 'PENDING' as const,
        vendorDispatchLocked: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(workOrderRef, workOrderPayload);
      tx.update(campaignRef, {
        status: 'TARGET_REACHED',
        remainingOrders: 0,
        workOrderId,
        updatedAt: serverTimestamp(),
      });

      return {
        ...workOrderPayload,
        createdAt: null,
        updatedAt: null,
      };
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('not reached its target')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `workOrders/${workOrderId}`);
  }
}

/**
 * Admin-only COD collection confirmation & delivery completion.
 * COD orders remain PENDING until explicit delivery & cash collection confirmation.
 */
export async function confirmCodCollectionAndDelivery(
  orderId: string,
  collectorName: string
): Promise<void> {
  const orderRef = doc(db, 'customerOrders', orderId);
  const deliveryId = `del_${orderId}`;
  const deliveryRef = doc(db, 'deliveryRecords', deliveryId);

  try {
    await runTransaction(db, async (tx) => {
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) {
        throw new Error('Order not found.');
      }
      const order = orderSnap.data() as CustomerOrder;
      if (order.orderStatus === 'CANCELLED') {
        throw new Error('Cannot confirm delivery on a cancelled order.');
      }

      const txnRef = doc(db, 'transactions', order.transactionId);
      const deliverySnap = await tx.get(deliveryRef);

      tx.update(orderRef, {
        orderStatus: 'DELIVERED',
        paymentStatus: 'COLLECTED',
        codCollectionStatus: 'COLLECTED',
        updatedAt: serverTimestamp(),
      });

      tx.update(txnRef, {
        paymentStatus: 'COLLECTED',
        codCollectionStatus: 'COLLECTED',
        collectedBy: sanitizeString(collectorName || 'Society Delivery Partner', 100),
        updatedAt: serverTimestamp(),
      });

      if (deliverySnap.exists()) {
        tx.update(deliveryRef, {
          deliveryStatus: 'DELIVERED',
          codCollected: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(deliveryRef, {
          deliveryId,
          orderId: order.orderId,
          groupOrderId: order.groupOrderId,
          userId: order.userId,
          societyId: order.societyId,
          flatNumber: order.flatNumber,
          scheduledSlot: 'Society Bulk Drop Completed',
          deliveryStatus: 'DELIVERED',
          codCollected: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `customerOrders/${orderId}`);
  }
}

/**
 * Admin-only order fulfillment status update (CONFIRMED -> PACKED -> OUT_FOR_DELIVERY).
 */
export async function updateCustomerOrderStatusAdmin(
  orderId: string,
  nextStatus: 'CONFIRMED' | 'PACKED' | 'OUT_FOR_DELIVERY'
): Promise<void> {
  const path = `customerOrders/${orderId}`;
  try {
    await updateDoc(doc(db, 'customerOrders', orderId), {
      orderStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Admin-only product price/stock update (demonstrates real-time catalog reflection).
 */
export async function updateProductAdmin(
  productId: string,
  updates: Pick<Product, 'bulkPrice' | 'availableStock' | 'active'>
): Promise<void> {
  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      bulkPrice: Number(updates.bulkPrice),
      availableStock: Math.floor(Number(updates.availableStock)),
      active: Boolean(updates.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// ADMIN PORTAL FULL CRUD: SITES / SOCIETIES, CUSTOMERS, PRODUCTS, COUPONS & CSV
// ============================================================================

export interface CreateSocietyInput {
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
  active: boolean;
}

/**
 * Generates the next sequential Society Code in the format HSC001, HSC002, ...
 */
export function getNextSocietyCode(
  existingSocieties: Array<Pick<Partial<Society>, 'societyCode'>>
): string {
  let maxNumber = 0;
  for (const soc of existingSocieties) {
    const code = (soc.societyCode || '').trim().toUpperCase();
    const match = /^HSC(\d+)$/.exec(code);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNumber) {
        maxNumber = parsed;
      }
    }
  }
  const nextNumber = maxNumber + 1;
  return `HSC${String(nextNumber).padStart(3, '0')}`;
}

/**
 * Builds a safe, clickable Google Maps link from either a pasted Maps URL,
 * latitude/longitude coordinates, or the society's full address.
 */
export function getSocietyGoogleMapsUrl(society: {
  mapLocationUrl?: string;
  name?: string;
  area?: string;
  city?: string;
  district?: string;
  state?: string;
  pincode?: string;
}): string {
  const raw = (society.mapLocationUrl || '').trim();
  if (raw) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      // Not a full URL — treat as coordinates or search address
      return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(raw)}`;
    }
  }

  const addressParts = [
    society.name,
    society.area,
    society.city,
    society.district,
    society.state,
    society.pincode,
  ]
    .map((part) => (part || '').trim())
    .filter(Boolean);

  if (addressParts.length === 0) {
    return 'https://www.google.com/maps';
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    addressParts.join(', ')
  )}`;
}

function sanitizeMapLocation(rawValue: string): string {
  const trimmed = sanitizeString(rawValue, SCHEMA_LIMITS.MAP_URL_MAX);
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) {
    throw new Error('Please enter a valid Google Maps link, coordinates, or address.');
  }
  return trimmed;
}

export async function createSocietyAdmin(
  input: CreateSocietyInput,
  autoLaunchProducts: Product[] = []
): Promise<Society> {
  const cleanName = sanitizeString(input.name, SCHEMA_LIMITS.SOCIETY_NAME_MAX);
  const cleanArea = sanitizeString(input.area, 100);
  const cleanCity = sanitizeString(input.city, 80);
  const cleanDistrict = sanitizeString(input.district, 80);
  const cleanState = sanitizeString(input.state, 80);
  const cleanPincode = input.pincode.trim();
  const cleanTowers = Math.floor(Number(input.totalTowers));
  const cleanUnits = Math.floor(Number(input.totalUnits));
  const cleanSchedule = sanitizeString(input.deliverySchedule, 120);
  const cleanMapUrl = sanitizeMapLocation(input.mapLocationUrl || '');

  if (cleanName.length < 2) throw new Error('Society name must be at least 2 characters.');
  if (cleanArea.length < 2) throw new Error('Area / Locality is required.');
  if (cleanCity.length < 2) throw new Error('City is required.');
  if (cleanDistrict.length < 2) throw new Error('District is required.');
  if (cleanState.length < 2) throw new Error('State is required.');
  if (!SCHEMA_LIMITS.PINCODE_PATTERN.test(cleanPincode)) {
    throw new Error('Pincode must be a valid 6-digit number (e.g. 560066).');
  }
  if (!Number.isInteger(cleanTowers) || cleanTowers < 1 || cleanTowers > 500) {
    throw new Error('Total towers must be between 1 and 500.');
  }
  if (!Number.isInteger(cleanUnits) || cleanUnits < 1 || cleanUnits > 50000) {
    throw new Error('Total flats / units must be between 1 and 50,000.');
  }
  if (cleanSchedule.length < 2) throw new Error('Delivery schedule is required.');

  // Generate sequential HSC### code using authoritative Firestore societies list
  let societyCode = 'HSC001';
  try {
    const existingSnap = await getDocs(collection(db, 'societies'));
    const existingDocs = existingSnap.docs.map(
      (d) => d.data() as Partial<Society>
    );
    societyCode = getNextSocietyCode(existingDocs);
  } catch {
    societyCode = 'HSC001';
  }

  const societyId = makeSlugId('soc', cleanName);
  const path = `societies/${societyId}`;

  try {
    await setDoc(doc(db, 'societies', societyId), {
      societyId,
      societyCode,
      name: cleanName,
      area: cleanArea,
      city: cleanCity,
      district: cleanDistrict,
      state: cleanState,
      pincode: cleanPincode,
      totalTowers: cleanTowers,
      totalUnits: cleanUnits,
      deliverySchedule: cleanSchedule,
      mapLocationUrl: cleanMapUrl,
      active: Boolean(input.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const createdSociety: Society = {
    societyId,
    societyCode,
    name: cleanName,
    area: cleanArea,
    city: cleanCity,
    district: cleanDistrict,
    state: cleanState,
    pincode: cleanPincode,
    totalTowers: cleanTowers,
    totalUnits: cleanUnits,
    deliverySchedule: cleanSchedule,
    mapLocationUrl: cleanMapUrl,
    active: Boolean(input.active),
    createdAt: null,
    updatedAt: null,
  };

  // Launch active group-buying campaigns only for unassigned legacy active products if requested
  if (input.active && autoLaunchProducts.length > 0) {
    for (const prod of autoLaunchProducts.filter(
      (p) => p.active && (!p.societyId || p.societyId === societyId)
    )) {
      try {
        await launchGroupCampaignAdmin(createdSociety, prod);
      } catch (err) {
        console.warn(`Skipped campaign auto-launch for ${prod.productId}:`, err);
      }
    }
  }

  return createdSociety;
}

export async function updateSocietyAdmin(
  societyId: string,
  updates: CreateSocietyInput,
  existingCode?: string
): Promise<void> {
  const cleanName = sanitizeString(updates.name, SCHEMA_LIMITS.SOCIETY_NAME_MAX);
  const cleanArea = sanitizeString(updates.area, 100);
  const cleanCity = sanitizeString(updates.city, 80);
  const cleanDistrict = sanitizeString(updates.district, 80);
  const cleanState = sanitizeString(updates.state, 80);
  const cleanPincode = updates.pincode.trim();
  const cleanTowers = Math.floor(Number(updates.totalTowers));
  const cleanUnits = Math.floor(Number(updates.totalUnits));
  const cleanSchedule = sanitizeString(updates.deliverySchedule, 120);
  const cleanMapUrl = sanitizeMapLocation(updates.mapLocationUrl || '');

  if (cleanName.length < 2) throw new Error('Society name must be at least 2 characters.');
  if (cleanArea.length < 2) throw new Error('Area / Locality is required.');
  if (cleanCity.length < 2) throw new Error('City is required.');
  if (cleanDistrict.length < 2) throw new Error('District is required.');
  if (cleanState.length < 2) throw new Error('State is required.');
  if (!SCHEMA_LIMITS.PINCODE_PATTERN.test(cleanPincode)) {
    throw new Error('Pincode must be a valid 6-digit number.');
  }
  if (!Number.isInteger(cleanTowers) || cleanTowers < 1 || cleanTowers > 500) {
    throw new Error('Total towers must be between 1 and 500.');
  }
  if (!Number.isInteger(cleanUnits) || cleanUnits < 1 || cleanUnits > 50000) {
    throw new Error('Total flats / units must be between 1 and 50,000.');
  }
  if (cleanSchedule.length < 2) throw new Error('Delivery schedule is required.');

  let finalSocietyCode = (existingCode || '').trim().toUpperCase();
  if (!SCHEMA_LIMITS.SOCIETY_CODE_PATTERN.test(finalSocietyCode)) {
    try {
      const existingSnap = await getDocs(collection(db, 'societies'));
      const existingDocs = existingSnap.docs.map(
        (d) => d.data() as Partial<Society>
      );
      finalSocietyCode = getNextSocietyCode(existingDocs);
    } catch {
      finalSocietyCode = 'HSC001';
    }
  }

  const path = `societies/${societyId}`;
  try {
    await updateDoc(doc(db, 'societies', societyId), {
      societyCode: finalSocietyCode,
      name: cleanName,
      area: cleanArea,
      city: cleanCity,
      district: cleanDistrict,
      state: cleanState,
      pincode: cleanPincode,
      totalTowers: cleanTowers,
      totalUnits: cleanUnits,
      deliverySchedule: cleanSchedule,
      mapLocationUrl: cleanMapUrl,
      offerBanner: deleteField(),
      active: Boolean(updates.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSocietyAdmin(societyId: string): Promise<void> {
  const path = `societies/${societyId}`;
  try {
    await deleteDoc(doc(db, 'societies', societyId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function formatProductUnit(
  packQuantity: number,
  unitType: ProductUnitType
): string {
  const cleanQty = Number.isFinite(packQuantity) && packQuantity > 0 ? packQuantity : 1;
  return `${cleanQty} ${unitType}`;
}

export function parseLegacyUnit(unitText?: string): {
  packQuantity: number;
  unitType: ProductUnitType;
} {
  const text = (unitText || '').trim();
  const numMatch = /(\d+(?:\.\d+)?)/.exec(text);
  const qty = numMatch ? Number.parseFloat(numMatch[1]) : 1;
  const lower = text.toLowerCase();
  let unitType: ProductUnitType = 'Pack';
  if (/\bkg\b|kilo/.test(lower)) unitType = 'kg';
  else if (/\bml\b/.test(lower)) unitType = 'ml';
  else if (/\bg\b|\bgm\b|\bgram/.test(lower)) unitType = 'g';
  else if (/\bl\b|\bltr\b|\blitre|\bliter/.test(lower)) unitType = 'L';
  else if (/\bqty\b|\bpc|\bpiece|\bunit/.test(lower)) unitType = 'Qty';
  else if (/\bpack\b|\bbox\b|\bcombo/.test(lower)) unitType = 'Pack';
  return {
    packQuantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
    unitType,
  };
}

/**
 * Compresses an image file uploaded from laptop, PC, or mobile into an optimized
 * JPEG data URL sized so up to 5 images comfortably fit inside a single Firestore document.
 */
export async function compressImageFileToDataUrl(
  file: File
): Promise<{ dataUrl: string; sizeKb: number }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPG, PNG, or WebP).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected image is too large (max 15 MB).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode image. Please try JPG or PNG.'));
    el.src = rawDataUrl;
  });

  const maxSide = 560;
  let width = img.naturalWidth || img.width || 560;
  let height = img.naturalHeight || img.height || 420;
  if (width > maxSide || height > maxSide) {
    const scale = maxSide / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas unavailable to process image.');
  }

  // White background so transparent PNGs convert cleanly to JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const qualities = [0.78, 0.66, 0.54, 0.44, 0.34];
  let bestDataUrl = '';
  for (const q of qualities) {
    const candidate = canvas.toDataURL('image/jpeg', q);
    bestDataUrl = candidate;
    if (candidate.length <= 95000) {
      break;
    }
  }

  if (bestDataUrl.length > 115000) {
    // Downscale once more for ultra-dense images so 5 images stay well under Firestore's 1 MB limit
    canvas.width = Math.max(1, Math.round(width * 0.7));
    canvas.height = Math.max(1, Math.round(height * 0.7));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    bestDataUrl = canvas.toDataURL('image/jpeg', 0.52);
  }

  if (bestDataUrl.length > SCHEMA_LIMITS.IMAGE_URL_MAX) {
    throw new Error('Image could not be compressed small enough. Please choose a smaller photo.');
  }

  const approxBytes = Math.round((bestDataUrl.length * 3) / 4);
  return {
    dataUrl: bestDataUrl,
    sizeKb: Math.max(1, Math.round(approxBytes / 1024)),
  };
}

function validateImageSource(raw: string): string {
  const clean = raw.trim();
  if (!clean || clean.length > SCHEMA_LIMITS.IMAGE_URL_MAX) {
    throw new Error('Please upload a product photo from your device.');
  }
  const allowed =
    clean.startsWith('/') ||
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('data:image/jpeg;base64,') ||
    clean.startsWith('data:image/png;base64,') ||
    clean.startsWith('data:image/webp;base64,');
  if (!allowed) {
    throw new Error('Unsupported image format. Please upload a JPG, PNG, or WebP photo.');
  }
  return clean;
}

function validateImageList(rawImages: string[]): string[] {
  const cleaned = rawImages
    .map((img) => img.trim())
    .filter(Boolean)
    .slice(0, SCHEMA_LIMITS.MAX_PRODUCT_IMAGES)
    .map(validateImageSource);

  if (cleaned.length < 1) {
    throw new Error('Please upload at least 1 product photo from your device (max 5).');
  }
  return cleaned;
}

export async function launchGroupCampaignAdmin(
  society: Society,
  product: Product
): Promise<void> {
  const groupOrderId = `grp_${society.societyId.replace(/^soc_/, '').slice(0, 40)}_${product.productId.replace(/^prod_/, '').slice(0, 40)}`;
  const path = `groupOrders/${groupOrderId}`;
  const target = Math.max(5, Math.floor(product.minGroupTarget));
  const deliveryDateLabel =
    sanitizeString(society.deliverySchedule.split(',')[0] || 'Weekly Society Drop', 60) +
    ' · Gate Drop';

  try {
    await setDoc(doc(db, 'groupOrders', groupOrderId), {
      groupOrderId,
      societyId: society.societyId,
      societyName: sanitizeString(society.name, SCHEMA_LIMITS.SOCIETY_NAME_MAX),
      productId: product.productId,
      productName: sanitizeString(product.name, SCHEMA_LIMITS.PRODUCT_NAME_MAX),
      productImage: validateImageSource(product.imageUrl),
      shortDescription: sanitizeString(
        product.shortDescription || product.description || '',
        SCHEMA_LIMITS.SHORT_DESCRIPTION_MAX
      ),
      dietaryType: product.dietaryType || 'VEG',
      category: sanitizeString(product.category, 60),
      unit: sanitizeString(product.unit, SCHEMA_LIMITS.UNIT_MAX),
      mrp: Number(product.mrp),
      bulkPrice: Number(product.bulkPrice),
      deliveryCharge: resolveDeliveryCharge(
        product.deliveryCharge,
        society.deliveryCharge
      ),
      targetOrders: target,
      currentOrders: 0,
      remainingOrders: target,
      maxOrderQty: Math.max(1, Math.min(50, Math.floor(product.maxOrderQty))),
      maxCapacity: target + 25,
      status: 'ACTIVE',
      deliveryDateLabel: sanitizeString(deliveryDateLabel, 80),
      lastOrderId: '',
      workOrderId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface CreateProductInput {
  name: string;
  imageUrl?: string;
  imageUrls: string[];
  barcode?: string;
  shortDescription: string;
  description?: string;
  category: ProductCategory;
  dietaryType: DietaryType;
  unitType: ProductUnitType;
  packQuantity: number;
  mrp: number;
  bulkPrice: number;
  minGroupTarget: number;
  maxOrderQty?: number;
  availableStock: number;
  deliveryCharge?: number | null;
  societyId: string;
  societyName?: string;
  active: boolean;
}

export async function createProductAdmin(
  input: CreateProductInput,
  availableSocieties: Society[] = []
): Promise<Product> {
  const cleanName = sanitizeString(input.name, SCHEMA_LIMITS.PRODUCT_NAME_MAX);
  const rawImages =
    input.imageUrls && input.imageUrls.length > 0
      ? input.imageUrls
      : input.imageUrl
      ? [input.imageUrl]
      : [];
  const cleanImages = validateImageList(rawImages);
  const cleanImage = cleanImages[0];
  const cleanBarcode = sanitizeString(input.barcode || '', SCHEMA_LIMITS.BARCODE_MAX);
  const cleanCategory = sanitizeString(input.category, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
  const cleanShortDesc = sanitizeString(
    input.shortDescription,
    SCHEMA_LIMITS.SHORT_DESCRIPTION_MAX
  );
  const cleanDesc = sanitizeString(
    input.description?.trim() ? input.description : cleanShortDesc,
    SCHEMA_LIMITS.DESCRIPTION_MAX
  );
  const cleanSocietyId = sanitizeString(input.societyId || '', SCHEMA_LIMITS.ID_MAX);
  const targetSociety = availableSocieties.find(
    (s) => s.societyId === cleanSocietyId
  );
  const cleanSocietyName = sanitizeString(
    targetSociety?.name || input.societyName || '',
    SCHEMA_LIMITS.SOCIETY_NAME_MAX
  );
  const packQuantity = Number(input.packQuantity);
  const unitType = input.unitType;
  const dietaryType: DietaryType = input.dietaryType === 'NON_VEG' ? 'NON_VEG' : 'VEG';
  const mrp = Number(input.mrp);
  const bulkPrice = Number(input.bulkPrice);
  const minGroupTarget = Math.floor(Number(input.minGroupTarget));
  const maxOrderQty = 50;
  const availableStock = Math.floor(Number(input.availableStock));

  if (cleanName.length < 2) throw new Error('Product name must be at least 2 characters.');
  if (!cleanSocietyId) {
    throw new Error('Please select which society this product is listed for.');
  }
  if (cleanCategory.length < 2) throw new Error('Please select or create a valid category.');
  if (cleanShortDesc.length < 2) {
    throw new Error('Short description is required (at least 2 characters).');
  }
  if (!Number.isFinite(packQuantity) || packQuantity <= 0 || packQuantity > 10000) {
    throw new Error('Pack weight / size must be between 0.1 and 10,000.');
  }
  if (!Number.isFinite(mrp) || mrp <= 0 || mrp > 100000) {
    throw new Error('Market price (MRP) must be between ₹1 and ₹1,00,000.');
  }
  if (!Number.isFinite(bulkPrice) || bulkPrice <= 0 || bulkPrice > mrp) {
    throw new Error(`Our bulk price must be between ₹1 and Market Price (₹${mrp}).`);
  }
  if (!Number.isInteger(minGroupTarget) || minGroupTarget < 5 || minGroupTarget > 10000) {
    throw new Error('Minimum group target must be between 5 and 10,000 orders.');
  }
  if (!Number.isInteger(availableStock) || availableStock < 0 || availableStock > 100000) {
    throw new Error('Available bulk stock must be between 0 and 1,00,000.');
  }

  const formattedUnit = sanitizeString(
    formatProductUnit(packQuantity, unitType),
    SCHEMA_LIMITS.UNIT_MAX
  );
  const productId = makeSlugId('prod', cleanName);
  const path = `products/${productId}`;

  const cleanDeliveryCharge =
    typeof input.deliveryCharge === 'number' &&
    Number.isFinite(input.deliveryCharge) &&
    input.deliveryCharge >= 0
      ? Math.min(10000, Math.round(input.deliveryCharge * 100) / 100)
      : undefined;

  const productDocData: Record<string, unknown> = {
    productId,
    name: cleanName,
    imageUrl: cleanImage,
    imageUrls: cleanImages,
    barcode: cleanBarcode,
    shortDescription: cleanShortDesc,
    description: cleanDesc,
    category: cleanCategory,
    dietaryType,
    unitType,
    packQuantity,
    mrp,
    bulkPrice,
    minGroupTarget,
    maxOrderQty,
    availableStock,
    unit: formattedUnit,
    societyId: cleanSocietyId,
    societyName: cleanSocietyName,
    active: Boolean(input.active),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanDeliveryCharge !== undefined) {
    productDocData.deliveryCharge = cleanDeliveryCharge;
  }

  try {
    await setDoc(doc(db, 'products', productId), productDocData);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  const createdProduct: Product = {
    productId,
    name: cleanName,
    imageUrl: cleanImage,
    imageUrls: cleanImages,
    barcode: cleanBarcode,
    shortDescription: cleanShortDesc,
    description: cleanDesc,
    category: cleanCategory,
    dietaryType,
    unitType,
    packQuantity,
    mrp,
    bulkPrice,
    minGroupTarget,
    maxOrderQty,
    availableStock,
    ...(cleanDeliveryCharge !== undefined
      ? { deliveryCharge: cleanDeliveryCharge }
      : {}),
    unit: formattedUnit,
    societyId: cleanSocietyId,
    societyName: cleanSocietyName,
    active: Boolean(input.active),
    createdAt: null,
    updatedAt: null,
  };

  // Launch the active group-buying campaign strictly for the selected target society only
  if (input.active && targetSociety) {
    try {
      await launchGroupCampaignAdmin(targetSociety, createdProduct);
    } catch (err) {
      console.warn(`Could not launch campaign for ${targetSociety.societyId}:`, err);
    }
  }

  return createdProduct;
}

export async function updateProductFullAdmin(
  productId: string,
  updates: CreateProductInput,
  availableSocieties: Society[] = [],
  existingCampaigns: GroupOrder[] = []
): Promise<void> {
  const cleanName = sanitizeString(updates.name, SCHEMA_LIMITS.PRODUCT_NAME_MAX);
  const rawImages =
    updates.imageUrls && updates.imageUrls.length > 0
      ? updates.imageUrls
      : updates.imageUrl
      ? [updates.imageUrl]
      : [];
  const cleanImages = validateImageList(rawImages);
  const cleanImage = cleanImages[0];
  const cleanBarcode = sanitizeString(updates.barcode || '', SCHEMA_LIMITS.BARCODE_MAX);
  const cleanCategory = sanitizeString(updates.category, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
  const cleanShortDesc = sanitizeString(
    updates.shortDescription,
    SCHEMA_LIMITS.SHORT_DESCRIPTION_MAX
  );
  const cleanDesc = sanitizeString(
    updates.description?.trim() ? updates.description : cleanShortDesc,
    SCHEMA_LIMITS.DESCRIPTION_MAX
  );
  const cleanSocietyId = sanitizeString(updates.societyId || '', SCHEMA_LIMITS.ID_MAX);
  const targetSociety = availableSocieties.find(
    (s) => s.societyId === cleanSocietyId
  );
  const cleanSocietyName = sanitizeString(
    targetSociety?.name || updates.societyName || '',
    SCHEMA_LIMITS.SOCIETY_NAME_MAX
  );
  const packQuantity = Number(updates.packQuantity);
  const unitType = updates.unitType;
  const dietaryType: DietaryType = updates.dietaryType === 'NON_VEG' ? 'NON_VEG' : 'VEG';
  const mrp = Number(updates.mrp);
  const bulkPrice = Number(updates.bulkPrice);
  const minGroupTarget = Math.floor(Number(updates.minGroupTarget));
  const maxOrderQty = 50;
  const availableStock = Math.floor(Number(updates.availableStock));

  if (cleanName.length < 2) throw new Error('Product name must be at least 2 characters.');
  if (!cleanSocietyId) {
    throw new Error('Please select which society this product is listed for.');
  }
  if (cleanCategory.length < 2) throw new Error('Please select or create a valid category.');
  if (cleanShortDesc.length < 2) {
    throw new Error('Short description is required (at least 2 characters).');
  }
  if (!Number.isFinite(packQuantity) || packQuantity <= 0 || packQuantity > 10000) {
    throw new Error('Pack weight / size must be between 0.1 and 10,000.');
  }
  if (!Number.isFinite(mrp) || mrp <= 0 || mrp > 100000) {
    throw new Error('Market price (MRP) must be between ₹1 and ₹1,00,000.');
  }
  if (!Number.isFinite(bulkPrice) || bulkPrice <= 0 || bulkPrice > mrp) {
    throw new Error(`Bulk price must be between ₹1 and MRP (₹${mrp}).`);
  }
  if (!Number.isInteger(minGroupTarget) || minGroupTarget < 5 || minGroupTarget > 10000) {
    throw new Error('Minimum group target must be between 5 and 10,000.');
  }

  const formattedUnit = sanitizeString(
    formatProductUnit(packQuantity, unitType),
    SCHEMA_LIMITS.UNIT_MAX
  );
  const path = `products/${productId}`;
  const productUpdatePayload: Record<string, unknown> = {
    name: cleanName,
    imageUrl: cleanImage,
    imageUrls: cleanImages,
    barcode: cleanBarcode,
    shortDescription: cleanShortDesc,
    description: cleanDesc,
    category: cleanCategory,
    dietaryType,
    unitType,
    packQuantity,
    mrp,
    bulkPrice,
    minGroupTarget,
    maxOrderQty,
    availableStock: Math.max(0, availableStock),
    unit: formattedUnit,
    societyId: cleanSocietyId,
    societyName: cleanSocietyName,
    active: Boolean(updates.active),
    updatedAt: serverTimestamp(),
  };

  if (updates.deliveryCharge === null) {
    productUpdatePayload.deliveryCharge = deleteField();
  } else if (hasExplicitDeliveryCharge(updates.deliveryCharge)) {
    productUpdatePayload.deliveryCharge = Math.min(
      10000,
      Math.round(updates.deliveryCharge * 100) / 100
    );
  }

  let effectiveProductDeliveryCharge: number | null | undefined = updates.deliveryCharge;
  if (effectiveProductDeliveryCharge === undefined) {
    try {
      const existingProdSnap = await getDoc(doc(db, 'products', productId));
      if (existingProdSnap.exists()) {
        const existingProd = existingProdSnap.data() as Partial<Product>;
        effectiveProductDeliveryCharge = existingProd.deliveryCharge;
      }
    } catch {
      effectiveProductDeliveryCharge = undefined;
    }
  }

  try {
    await updateDoc(doc(db, 'products', productId), productUpdatePayload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // Keep groupOrders synchronized strictly with the product's assigned society
  if (cleanSocietyId && (availableSocieties.length > 0 || existingCampaigns.length > 0)) {
    const productCampaigns = existingCampaigns.filter(
      (c) => c.productId === productId
    );

    // 1. Cancel any campaigns belonging to other societies so this product never appears there
    for (const otherCamp of productCampaigns) {
      if (otherCamp.societyId !== cleanSocietyId && otherCamp.status !== 'CANCELLED') {
        try {
          await updateDoc(doc(db, 'groupOrders', otherCamp.groupOrderId), {
            status: 'CANCELLED',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          console.warn(
            `Could not cancel old society campaign ${otherCamp.groupOrderId}:`,
            err
          );
        }
      }
    }

    // 2. Sync or launch campaign for the assigned society
    const targetCamp = productCampaigns.find(
      (c) => c.societyId === cleanSocietyId
    );
    if (targetCamp) {
      const nextTarget = Math.max(5, minGroupTarget);
      const nextMaxCapacity = Math.max(
        targetCamp.maxCapacity,
        nextTarget + 25,
        targetCamp.currentOrders
      );
      const nextRemaining = Math.max(0, nextTarget - targetCamp.currentOrders);
      const nextStatus =
        updates.active && targetCamp.status === 'CANCELLED'
          ? nextRemaining === 0
            ? 'TARGET_REACHED'
            : 'ACTIVE'
          : targetCamp.status;

      const resolvedCampaignFee = resolveDeliveryCharge(
        effectiveProductDeliveryCharge,
        targetSociety?.deliveryCharge
      );

      try {
        await updateDoc(doc(db, 'groupOrders', targetCamp.groupOrderId), {
          societyName: cleanSocietyName || targetCamp.societyName,
          productName: cleanName,
          productImage: cleanImage,
          shortDescription: cleanShortDesc,
          dietaryType,
          category: cleanCategory,
          unit: formattedUnit,
          mrp,
          bulkPrice,
          deliveryCharge: resolvedCampaignFee,
          targetOrders: nextTarget,
          remainingOrders: nextRemaining,
          maxCapacity: nextMaxCapacity,
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.warn(
          `Could not sync campaign ${targetCamp.groupOrderId}:`,
          err
        );
      }
    } else if (targetSociety && updates.active) {
      try {
        await launchGroupCampaignAdmin(targetSociety, {
          productId,
          name: cleanName,
          imageUrl: cleanImage,
          imageUrls: cleanImages,
          barcode: cleanBarcode,
          shortDescription: cleanShortDesc,
          description: cleanDesc,
          category: cleanCategory,
          dietaryType,
          unitType,
          packQuantity,
          mrp,
          bulkPrice,
          minGroupTarget,
          maxOrderQty,
          availableStock: Math.max(0, availableStock),
          ...(hasExplicitDeliveryCharge(effectiveProductDeliveryCharge)
            ? { deliveryCharge: effectiveProductDeliveryCharge }
            : {}),
          unit: formattedUnit,
          societyId: cleanSocietyId,
          societyName: cleanSocietyName,
          active: true,
          createdAt: null,
          updatedAt: null,
        });
      } catch (err) {
        console.warn(
          `Could not launch campaign for ${targetSociety.societyId}:`,
          err
        );
      }
    }
  }
}

export async function quickUpdateProductPricingAdmin(
  productId: string,
  updates: {
    mrp: number;
    bulkPrice: number;
    availableStock: number;
    minGroupTarget: number;
  },
  existingCampaigns: GroupOrder[] = []
): Promise<void> {
  const mrp = Math.round(Number(updates.mrp) * 100) / 100;
  const bulkPrice = Math.round(Number(updates.bulkPrice) * 100) / 100;
  const availableStock = Math.floor(Number(updates.availableStock));
  const minGroupTarget = Math.floor(Number(updates.minGroupTarget));

  if (!Number.isFinite(mrp) || mrp <= 0 || mrp > 100000) {
    throw new Error('Market price (MRP) must be between ₹1 and ₹1,00,000.');
  }
  if (!Number.isFinite(bulkPrice) || bulkPrice <= 0 || bulkPrice > mrp) {
    throw new Error(`Bulk price must be between ₹1 and MRP (₹${mrp}).`);
  }
  if (!Number.isInteger(availableStock) || availableStock < 0 || availableStock > 100000) {
    throw new Error('Available stock must be between 0 and 1,00,000.');
  }
  if (!Number.isInteger(minGroupTarget) || minGroupTarget < 5 || minGroupTarget > 10000) {
    throw new Error('Min group target must be between 5 and 10,000.');
  }

  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      mrp,
      bulkPrice,
      availableStock,
      minGroupTarget,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  // Sync live pricing & target on this product's active/running group campaigns
  const relatedCampaigns = existingCampaigns.filter(
    (c) => c.productId === productId && c.status !== 'CANCELLED'
  );
  for (const camp of relatedCampaigns) {
    const nextMaxCapacity = Math.max(
      camp.maxCapacity,
      minGroupTarget + 25,
      camp.currentOrders
    );
    const nextRemaining = Math.max(0, minGroupTarget - camp.currentOrders);
    try {
      await updateDoc(doc(db, 'groupOrders', camp.groupOrderId), {
        mrp,
        bulkPrice,
        targetOrders: minGroupTarget,
        remainingOrders: nextRemaining,
        maxCapacity: nextMaxCapacity,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      console.warn(
        `Could not sync quick pricing for campaign ${camp.groupOrderId}:`,
        err
      );
    }
  }
}

export async function deleteProductAdmin(productId: string): Promise<void> {
  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCategoryAdmin(
  name: string,
  active = true
): Promise<Category> {
  const cleanName = sanitizeString(name, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
  if (cleanName.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }

  const categoryId = makeSlugId('cat', cleanName);
  const path = `categories/${categoryId}`;
  try {
    await setDoc(doc(db, 'categories', categoryId), {
      categoryId,
      name: cleanName,
      active: Boolean(active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    categoryId,
    name: cleanName,
    active: Boolean(active),
    createdAt: null,
    updatedAt: null,
  };
}

export async function updateCategoryAdmin(
  categoryId: string,
  updates: { name: string; active: boolean }
): Promise<void> {
  const cleanName = sanitizeString(updates.name, SCHEMA_LIMITS.CATEGORY_NAME_MAX);
  if (cleanName.length < 2) {
    throw new Error('Category name must be at least 2 characters.');
  }

  const path = `categories/${categoryId}`;
  try {
    await updateDoc(doc(db, 'categories', categoryId), {
      name: cleanName,
      active: Boolean(updates.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCategoryAdmin(categoryId: string): Promise<void> {
  const path = `categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateCustomerAdmin(
  uid: string,
  updates: {
    displayName: string;
    phone: string;
    flatNumber: string;
    societyId: string;
    societyName: string;
  }
): Promise<void> {
  const cleanPhone = sanitizeString(updates.phone, SCHEMA_LIMITS.PHONE_MAX);
  if (!SCHEMA_LIMITS.PHONE_PATTERN.test(cleanPhone)) {
    throw new Error('Phone number can only contain digits, spaces, + or -.');
  }
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: sanitizeString(updates.displayName || 'Resident', SCHEMA_LIMITS.DISPLAY_NAME_MAX),
      phone: cleanPhone,
      flatNumber: sanitizeString(updates.flatNumber, SCHEMA_LIMITS.FLAT_NUMBER_MAX),
      societyId: sanitizeString(updates.societyId, SCHEMA_LIMITS.ID_MAX),
      societyName: sanitizeString(updates.societyName, SCHEMA_LIMITS.SOCIETY_NAME_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCustomerStatusAdmin(
  uid: string,
  accountStatus: CustomerAccountStatus
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      accountStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCustomerAdmin(uid: string): Promise<void> {
  const path = `users/${uid}`;
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function sendCustomerPasswordResetAdmin(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) throw new Error('Customer email address is missing.');
  await sendPasswordResetEmail(auth, cleanEmail);
}

export interface SaveCouponInput {
  code: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minOrderAmount: number;
  maxDiscount: number;
  usageLimit: number;
  societyId: string;
  active: boolean;
  expiryDate: string;
}

export async function createCouponAdmin(input: SaveCouponInput): Promise<void> {
  const code = input.code.trim().toUpperCase();
  if (!SCHEMA_LIMITS.COUPON_CODE_PATTERN.test(code)) {
    throw new Error(
      'Coupon code must be 3–32 characters using only A-Z, 0-9, underscore (_) or hyphen (-).'
    );
  }

  const discountValue = Number(input.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error('Discount value must be greater than 0.');
  }
  if (input.discountType === 'PERCENT' && discountValue > 90) {
    throw new Error('Percentage discount cannot exceed 90%.');
  }
  if (input.discountType === 'FLAT' && discountValue > 50000) {
    throw new Error('Flat discount cannot exceed ₹50,000.');
  }

  const path = `coupons/${code}`;
  try {
    await setDoc(doc(db, 'coupons', code), {
      couponId: code,
      code,
      description: sanitizeString(input.description, 200),
      discountType: input.discountType,
      discountValue,
      minOrderAmount: Math.max(0, Number(input.minOrderAmount) || 0),
      maxDiscount: Math.max(0, Number(input.maxDiscount) || 0),
      usageCount: 0,
      usageLimit: Math.max(0, Math.floor(Number(input.usageLimit) || 0)),
      societyId: sanitizeString(input.societyId, SCHEMA_LIMITS.ID_MAX),
      active: Boolean(input.active),
      expiryDate: sanitizeString(input.expiryDate, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateCouponAdmin(
  couponId: string,
  updates: Omit<SaveCouponInput, 'code'>
): Promise<void> {
  const discountValue = Number(updates.discountValue);
  if (!Number.isFinite(discountValue) || discountValue <= 0) {
    throw new Error('Discount value must be greater than 0.');
  }
  if (updates.discountType === 'PERCENT' && discountValue > 90) {
    throw new Error('Percentage discount cannot exceed 90%.');
  }

  const path = `coupons/${couponId}`;
  try {
    await updateDoc(doc(db, 'coupons', couponId), {
      description: sanitizeString(updates.description, 200),
      discountType: updates.discountType,
      discountValue,
      minOrderAmount: Math.max(0, Number(updates.minOrderAmount) || 0),
      maxDiscount: Math.max(0, Number(updates.maxDiscount) || 0),
      usageLimit: Math.max(0, Math.floor(Number(updates.usageLimit) || 0)),
      societyId: sanitizeString(updates.societyId, SCHEMA_LIMITS.ID_MAX),
      active: Boolean(updates.active),
      expiryDate: sanitizeString(updates.expiryDate, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCouponAdmin(couponId: string): Promise<void> {
  const path = `coupons/${couponId}`;
  try {
    await deleteDoc(doc(db, 'coupons', couponId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Protect against spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function downloadPaymentsReportCsv(
  orders: CustomerOrder[],
  transactions: TransactionRecord[]
): void {
  const txnByOrder = new Map<string, TransactionRecord>();
  for (const t of transactions) {
    txnByOrder.set(t.orderId, t);
  }

  const headers = [
    'Order ID',
    'Date',
    'Society',
    'Customer Name',
    'Flat Number',
    'Phone',
    'Product',
    'Qty',
    'Bulk Unit Price (INR)',
    'Coupon Code',
    'Coupon Discount (INR)',
    'Final Amount (INR)',
    'Customer Savings (INR)',
    'Payment Method',
    'Payment Status',
    'COD Collection Status',
    'Order Status',
    'Collected By',
  ];

  const rows = orders.map((order) => {
    const txn = txnByOrder.get(order.orderId);
    const createdStr = order.createdAt
      ? order.createdAt.toDate().toISOString().replace('T', ' ').slice(0, 19)
      : '';
    return [
      order.orderId,
      createdStr,
      order.societyName,
      order.customerName,
      order.flatNumber,
      order.customerPhone,
      `${order.productName} (${order.unit})`,
      order.quantity,
      order.unitPrice,
      order.couponCode || '',
      order.discountAmount || 0,
      order.totalAmount,
      order.savingsAmount,
      order.paymentMethod,
      order.paymentStatus,
      order.codCollectionStatus,
      order.orderStatus,
      txn?.collectedBy || '',
    ].map(escapeCsvCell);
  });

  const collectedTotal = orders
    .filter((o) => o.paymentStatus === 'COLLECTED')
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingTotal = orders
    .filter((o) => o.paymentStatus === 'PENDING' && o.orderStatus !== 'CANCELLED')
    .reduce((sum, o) => sum + o.totalAmount, 0);

  rows.push([]);
  rows.push(['SUMMARY', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
  rows.push([
    'Total Collected Earnings (INR)',
    collectedTotal,
    'Pending COD Receivables (INR)',
    pendingTotal,
    'Total Orders',
    orders.length,
  ].map(escapeCsvCell));

  const csvContent =
    '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((r) => r.join(','))].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `happiiz-bulk-payments-${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ============================================================================
// ADMIN SITE SETTINGS, LEGAL PAGES & ADMIN ACCOUNT / CREDENTIALS MANAGEMENT
// ============================================================================

export interface SaveSiteSettingsInput {
  brandName?: string;
  tagline?: string;
  supportPhone?: string;
  whatsappNumber?: string;
  supportEmail?: string;
  officeAddress?: string;
  codEnabled?: boolean;
  freeDeliveryThreshold?: number;
  cancellationCutoffNote?: string;
  phase?: string;
  privacyPolicy?: string;
  termsAndConditions?: string;
}

export async function saveSiteSettingsAdmin(
  input: SaveSiteSettingsInput,
  currentSetting: AppSetting | null
): Promise<void> {
  const resolved = resolveSiteSettings(currentSetting);

  const brandName = sanitizeString(
    input.brandName !== undefined ? input.brandName : resolved.brandName,
    80
  );
  const tagline = sanitizeString(
    input.tagline !== undefined ? input.tagline : resolved.tagline,
    160
  );
  const supportPhone = sanitizeString(
    input.supportPhone !== undefined ? input.supportPhone : resolved.supportPhone,
    30
  );
  const whatsappNumber = sanitizeString(
    input.whatsappNumber !== undefined
      ? input.whatsappNumber
      : resolved.whatsappNumber,
    30
  );
  const supportEmail = sanitizeString(
    input.supportEmail !== undefined ? input.supportEmail : resolved.supportEmail,
    160
  );
  const officeAddress = sanitizeString(
    input.officeAddress !== undefined
      ? input.officeAddress
      : resolved.officeAddress,
    300
  );
  const codEnabled =
    typeof input.codEnabled === 'boolean'
      ? input.codEnabled
      : resolved.codEnabled;
  const freeDeliveryThreshold = Number(
    input.freeDeliveryThreshold !== undefined
      ? input.freeDeliveryThreshold
      : resolved.freeDeliveryThreshold
  );
  const cancellationCutoffNote = sanitizeString(
    input.cancellationCutoffNote !== undefined
      ? input.cancellationCutoffNote
      : resolved.cancellationCutoffNote,
    240
  );
  const phase = sanitizeString(
    input.phase !== undefined ? input.phase : resolved.phase,
    40
  );
  const privacyPolicy = (
    input.privacyPolicy !== undefined
      ? input.privacyPolicy
      : resolved.privacyPolicy
  )
    .trim()
    .slice(0, 15000);
  const termsAndConditions = (
    input.termsAndConditions !== undefined
      ? input.termsAndConditions
      : resolved.termsAndConditions
  )
    .trim()
    .slice(0, 15000);

  if (brandName.length < 2) {
    throw new Error('Site / Brand name must be at least 2 characters.');
  }
  if (
    !Number.isFinite(freeDeliveryThreshold) ||
    freeDeliveryThreshold < 0 ||
    freeDeliveryThreshold > 50000
  ) {
    throw new Error('Free delivery threshold must be between ₹0 and ₹50,000.');
  }
  if (supportEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
    throw new Error('Please enter a valid contact email address.');
  }

  const path = 'appSettings/platform';
  try {
    await setDoc(doc(db, 'appSettings', 'platform'), {
      settingId: 'platform',
      brandName,
      tagline,
      codEnabled,
      freeDeliveryThreshold,
      cancellationCutoffNote,
      supportPhone,
      whatsappNumber,
      supportEmail,
      officeAddress,
      privacyPolicy,
      termsAndConditions,
      phase,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateAdminProfileDetails(
  uid: string,
  updates: { displayName: string; phone: string }
): Promise<void> {
  const cleanName = sanitizeString(updates.displayName, SCHEMA_LIMITS.DISPLAY_NAME_MAX);
  const cleanPhone = sanitizeString(updates.phone, 30);

  if (cleanName.length < 1) {
    throw new Error('Admin name cannot be empty.');
  }
  if (cleanPhone && !SCHEMA_LIMITS.PHONE_PATTERN.test(cleanPhone)) {
    throw new Error('Admin mobile number can only contain digits, +, -, and spaces.');
  }

  const path = `admins/${uid}`;
  try {
    await updateDoc(doc(db, 'admins', uid), {
      displayName: cleanName,
      phone: cleanPhone,
      updatedAt: serverTimestamp(),
    });
    if (auth.currentUser && auth.currentUser.uid === uid) {
      await updateProfile(auth.currentUser, { displayName: cleanName });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapAdminAuthError(err: unknown, fallback: string): Error {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return new Error('Current password is incorrect. Please check and try again.');
    case 'auth/weak-password':
      return new Error('New password must be at least 6 characters long.');
    case 'auth/requires-recent-login':
      return new Error(
        'For security, please sign out and sign in again (or use "Send Password Reset Email") before updating credentials.'
      );
    case 'auth/email-already-in-use':
      return new Error('This email address is already linked to another account.');
    case 'auth/invalid-email':
      return new Error('Please enter a valid email address.');
    case 'auth/operation-not-allowed':
      return new Error(
        'Email & Password sign-in needs to be enabled in Firebase Console → Authentication → Sign-in method.'
      );
    case 'auth/provider-already-linked':
      return new Error(
        'Password login is already enabled. Enter your current password to change it.'
      );
    default:
      return new Error(err instanceof Error ? err.message : fallback);
  }
}

export async function updateAdminPasswordSecure(
  currentPassword: string,
  newPassword: string
): Promise<{ mode: 'updated' | 'linked' }> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in as Admin to update your password.');
  }
  if (newPassword.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }

  const hasPasswordProvider = user.providerData.some(
    (p) => p.providerId === 'password'
  );

  try {
    if (hasPasswordProvider) {
      if (!currentPassword) {
        throw new Error('Please enter your current password to verify your identity.');
      }
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      return { mode: 'updated' };
    } else {
      const cred = EmailAuthProvider.credential(user.email, newPassword);
      await linkWithCredential(user, cred);
      return { mode: 'linked' };
    }
  } catch (err) {
    throw mapAdminAuthError(err, 'Unable to update Admin password.');
  }
}

export async function updateAdminEmailSecure(
  currentPassword: string,
  newEmail: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('You must be signed in as Admin to update your login email.');
  }
  const cleanEmail = newEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid new email address.');
  }
  if (cleanEmail === user.email.toLowerCase()) {
    throw new Error('The new email address is the same as your current Admin email.');
  }

  const hasPasswordProvider = user.providerData.some(
    (p) => p.providerId === 'password'
  );
  if (!hasPasswordProvider) {
    throw new Error(
      'First set a password below (or sign in with Email & Password) before changing your Admin Login Email ID.'
    );
  }
  if (!currentPassword) {
    throw new Error('Please enter your current password to change your Admin Login Email ID.');
  }

  try {
    const cred = EmailAuthProvider.credential(user.email, currentPassword);
    await reauthenticateWithCredential(user, cred);
    await verifyBeforeUpdateEmail(user, cleanEmail);
  } catch (err) {
    throw mapAdminAuthError(err, 'Unable to send email update verification.');
  }
}

export async function sendAdminPasswordResetEmail(email: string): Promise<void> {
  const cleanEmail = email.trim();
  if (!cleanEmail) {
    throw new Error('No Admin email address found for password reset.');
  }
  try {
    await sendPasswordResetEmail(auth, cleanEmail);
  } catch (err) {
    throw mapAdminAuthError(err, 'Unable to send password reset email.');
  }
}

export async function updateSocietyDeliveryChargeAdmin(
  societyId: string,
  deliveryCharge: number | null,
  products: Product[],
  campaigns: GroupOrder[]
): Promise<number> {
  let cleanFee: number | null = null;
  if (deliveryCharge !== null) {
    const rounded = Math.round(Number(deliveryCharge) * 100) / 100;
    if (!Number.isFinite(rounded) || rounded < 0 || rounded > 10000) {
      throw new Error('Delivery charge must be between ₹0 and ₹10,000.');
    }
    cleanFee = rounded;
  }

  const path = `societies/${societyId}`;
  try {
    await updateDoc(doc(db, 'societies', societyId), {
      deliveryCharge: cleanFee === null ? deleteField() : cleanFee,
      updatedAt: serverTimestamp(),
    });

    const productMap = new Map(products.map((p) => [p.productId, p]));
    const affectedCampaigns = campaigns.filter((c) => c.societyId === societyId);
    for (const camp of affectedCampaigns) {
      const prod = productMap.get(camp.productId);
      const effectiveFee = resolveDeliveryCharge(prod?.deliveryCharge, cleanFee);
      await updateDoc(doc(db, 'groupOrders', camp.groupOrderId), {
        deliveryCharge: effectiveFee,
        updatedAt: serverTimestamp(),
      });
    }
    return affectedCampaigns.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProductDeliveryChargeAdmin(
  productId: string,
  deliveryCharge: number | null,
  societies: Society[],
  campaigns: GroupOrder[]
): Promise<number> {
  let cleanFee: number | null = null;
  if (deliveryCharge !== null) {
    const rounded = Math.round(Number(deliveryCharge) * 100) / 100;
    if (!Number.isFinite(rounded) || rounded < 0 || rounded > 10000) {
      throw new Error('Delivery charge must be between ₹0 and ₹10,000.');
    }
    cleanFee = rounded;
  }

  const path = `products/${productId}`;
  try {
    await updateDoc(doc(db, 'products', productId), {
      deliveryCharge: cleanFee === null ? deleteField() : cleanFee,
      updatedAt: serverTimestamp(),
    });

    const societyMap = new Map(societies.map((s) => [s.societyId, s]));
    const affectedCampaigns = campaigns.filter((c) => c.productId === productId);
    for (const camp of affectedCampaigns) {
      const soc = societyMap.get(camp.societyId);
      const effectiveFee = resolveDeliveryCharge(cleanFee, soc?.deliveryCharge);
      await updateDoc(doc(db, 'groupOrders', camp.groupOrderId), {
        deliveryCharge: effectiveFee,
        updatedAt: serverTimestamp(),
      });
    }
    return affectedCampaigns.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

