# Happiiz Bulk — Security Specification

## 1. Single Super Admin Identity Policy

- **Strict UID-Only Authorization**: Exactly ONE Super Admin account is authorized across Cloud Firestore Rules (`firestore.rules`), Frontend Admin detection (`src/lib/firebase.ts`, `src/context/AuthContext.tsx`, `src/services/bulkService.ts`), and Cloud Functions (`functions/src/index.ts`).
- **Authorized Super Admin UID**: `36tauCYx6bT2NkeHjiZKjo3szu73`
- **No Email-Only Escalation**: An account with a matching email address (even with `email_verified: true`) or an arbitrary document in `/admins/{uid}` does **not** receive Admin permissions unless `request.auth.uid == '36tauCYx6bT2NkeHjiZKjo3szu73'`.
- **No Extra Admin Roles**: Only `role == 'SUPER_ADMIN'` is permitted in `/admins/36tauCYx6bT2NkeHjiZKjo3szu73`. Customers never hold admin or role fields on `/users/{uid}`.

## 2. Authoritative Delivery Charge Resolution

Consistent across `firestore.rules`, `src/services/bulkService.ts`, UI checkout/cards/admin panels, and `functions/src/index.ts`:

1. **Product Explicit Charge (`>= 0`)** takes highest priority — including an explicit `deliveryCharge: 0` (Free Delivery Override over a society fee).
2. **Unset Product Charge** (field omitted via `deleteField()` or `null`) falls back to the assigned **Society `deliveryCharge`** (`>= 0`).
3. **Default Fallback**: If neither Product nor Society defines a numeric `deliveryCharge`, the effective charge is `0`.
4. **Booking Enforcement**: On `customerOrders/{orderId}` creation, Firestore Rules compute `resolveExpectedDeliveryCharge(product, society)` and verify that `incoming.deliveryCharge` matches it (within `±0.01`), `totalAmount == (unitPrice * quantity) - discountAmount + deliveryCharge`, and the coupled `transactions/{transactionId}.totalAmount` matches `customerOrders.totalAmount`.

## 3. Core Enforced Security Invariants (All 12 Collections)

1. **Default-Deny Safety Net**: Unknown collections and unauthorized paths return `PERMISSION_DENIED`.
2. **Customer PII Isolation (`/users/{uid}`)**:
   - Signed-in customers may `get` only their own `/users/{uid}` profile; `list` is Super Admin only.
   - Profile creation requires `uid == request.auth.uid`, `email.lower() == request.auth.token.email.lower()`, `accountStatus` omitted or `'ACTIVE'`, valid active society (or empty string), and `createdAt == updatedAt == request.time`.
   - Profile updates by a non-blocked customer may mutate **only** `['phone', 'updatedAt']` (`societyId`, `email`, `accountStatus`, `uid`, `createdAt`, and shadow fields are locked).
   - No password or admin/role fields exist or are permitted by `isValidUser` (`hasOnly`).
3. **Societies (`/societies/{societyId}`)**:
   - Public visitors and signed-in customers may read only `active == true` societies (or `resource == null` on `get`); Super Admin has full read/write/delete access. `societyCode` is immutable once set.
4. **Products (`/products/{productId}`)**:
   - Every product requires a valid `societyId` referencing an existing society.
   - Unauthenticated visitors browsing the public storefront may read `active == true` products; signed-in customers may read **only** `active == true` products where `product.societyId == users/{uid}.societyId`.
   - Only Super Admin may create, update, or delete products.
5. **Group Orders (`/groupOrders/{groupOrderId}`)**:
   - Public visitors may read `ACTIVE`, `TARGET_REACHED`, and `FULFILLED` campaigns; signed-in customers may read **only** campaigns in those statuses belonging to their registered `societyId`. `CANCELLED` campaigns are Super Admin only.
   - Customers cannot arbitrarily edit `currentOrders`, `remainingOrders`, or `status`. Atomic counter updates are allowed **only** when coupled in the same Firestore transaction with creating (`!exists(orderPath)` + `getAfter(orderPath)`) or cancelling (`get(orderPath)` + `getAfter(orderPath)`) the customer's own verified `customerOrders/{orderId}`.
   - Oversell protection enforces `currentOrders <= maxCapacity` and `quantity <= maxOrderQty`.
6. **Customer Orders (`/customerOrders/{orderId}`)**:
   - Customers may `get`/`list` only their own orders (`userId == request.auth.uid`).
   - Order creation requires: non-blocked customer profile, customer's `societyId` matching active society, active product belonging to that society, `ACTIVE` campaign for that society & product, `unitPrice == campaign.bulkPrice == product.bulkPrice`, `mrpUnitPrice == campaign.mrp == product.mrp`, `deliveryCharge == resolveExpectedDeliveryCharge(product, society)`, valid coupon rules (active, society match, non-expired `YYYY-MM-DD >= currentUtcDateString()`, `subtotal >= minOrderAmount`, `usageLimit == 0 || usageCount < usageLimit`, bounded integer discount), `paymentMethod == 'COD'`, `paymentStatus == 'PENDING'`, `codCollectionStatus == 'AWAITING_DELIVERY'`, `orderStatus == 'CONFIRMED'`, and atomic creation of a matching `transactions/{transactionId}` (`!exists(txnPath)` + `getAfter(txnPath)`) plus matching `groupOrders` increment.
   - Customer cancellation is allowed **only** when `orderStatus == 'CONFIRMED'`, `paymentStatus == 'PENDING'`, `codCollectionStatus == 'AWAITING_DELIVERY'`, and the parent `groupOrder.status == 'ACTIVE'`, mutating only `['orderStatus', 'paymentStatus', 'codCollectionStatus', 'updatedAt']` to `CANCELLED` / `VOIDED` / `CANCELLED`, atomically decrementing `groupOrders.currentOrders` and voiding `transactions/{transactionId}`.
   - Terminal states (`TARGET_REACHED`, `FULFILLED`, `DELIVERED`, `CANCELLED`) block customer mutations.
7. **COD Transactions (`/transactions/{transactionId}`)**:
   - Customers read only their own transactions.
   - Customer creation is locked to initial COD state (`PENDING` / `AWAITING_DELIVERY` / `collectedBy == ''`) and atomically bound to a newly created `customerOrders/{orderId}` (`!exists(orderPath)` + `getAfter(orderPath)`).
   - Customers may never mark a transaction `COLLECTED` or mutate `totalAmount`; customer updates are limited to voiding during an atomic order cancellation.
8. **Work Orders (`/workOrders/{workOrderId}`)**: Strictly Super Admin only (`get`, `list`, `create`, `update`, `delete`).
9. **Delivery Records (`/deliveryRecords/{deliveryId}`)**: Customers may `get`/`list` only their own records (`userId == request.auth.uid`); all writes are Super Admin only.
10. **Coupons (`/coupons/{couponId}`)**: No public or customer `list`. Signed-in customers may `get` an exact coupon code only if `active == true` and (`societyId == ''` or matches customer's society). All writes are Super Admin only.
11. **Categories (`/categories/{categoryId}`) & App Settings (`/appSettings/{settingId}`)**: Public/customers may read active categories and `appSettings/platform`; all writes are Super Admin only.
12. **Admin Registry (`/admins/{adminId}`)**: Only the exact Super Admin UID (`36tauCYx6bT2NkeHjiZKjo3szu73`) may read or write `/admins/36tauCYx6bT2NkeHjiZKjo3szu73` with `role == 'SUPER_ADMIN'`. Deletes are always denied.

## 4. Known Boundaries & Server-Side Responsibilities

- Client-side customer checkout writes `customerOrders`, `transactions`, and `groupOrders` in one atomic Firestore transaction validated by `firestore.rules`.
- Because `products`, `coupons`, and `workOrders` are strictly Admin-write collections, stock deduction (`products.availableStock`), coupon redemption counter increment (`coupons.usageCount`), and automated `workOrders` creation on `TARGET_REACHED` are executed by Super Admin operations or server-side Cloud Functions (`onGroupOrderTargetReached` / Admin SDK) rather than untrusted customer clients.

## 5. Verification Matrix (Firestore Emulator Test Suite — `firestore.rules.test.ts`)

### Mandatory Negative Tests (Must Fail with `PERMISSION_DENIED`)
1. Customer updating own `societyId`, `accountStatus`, or injecting `role` / `isAdmin`
2. Customer reading another customer's `/users/{otherUid}` or `/customerOrders/{otherOrderId}`
3. Customer listing `/users` or `/coupons`
4. Customer reading another society's product or inactive product
5. Customer creating order for another society's group order
6. Customer spoofing `unitPrice`, `totalAmount`, `deliveryCharge` (including spoofing `0` when society/product fee applies, or spoofing society fee when product explicit `0` overrides), or `discountAmount`
7. Customer manipulating `groupOrders.currentOrders` directly without atomic order creation
8. Customer creating standalone `transactions` document without atomic order
9. Customer marking COD `customerOrder` or `transaction` as `COLLECTED`
10. Customer cancelling order after group order reached `TARGET_REACHED`
11. Customer reading or writing `/workOrders` or `/admins`
12. Non-Super-Admin UID with verified Admin email (`sandeeprana4139@gmail.com`, `email_verified: true`) attempting Admin writes

### Mandatory Positive Tests (Must Succeed)
1. Customer creating own `/users/{uid}` profile with valid active society
2. Customer updating own `phone` only
3. Customer reading active products for their own society
4. Customer reading `ACTIVE` / `TARGET_REACHED` / `FULFILLED` group orders for their own society
5. Customer booking order atomically (`customerOrders` + `transactions` + `groupOrders`) with:
   - Product explicit `deliveryCharge > 0` overriding society fee
   - Product explicit `deliveryCharge === 0` overriding society fee
   - Unset product `deliveryCharge` falling back to society fee
6. Customer cancelling own `CONFIRMED` order while campaign is `ACTIVE`
7. Customer getting an exact valid coupon by code for their society
8. Super Admin (`uid == '36tauCYx6bT2NkeHjiZKjo3szu73'`) creating/updating societies, products (including clearing `deliveryCharge` via `deleteField()` and setting explicit `0`), group orders, coupons, categories, and settings
9. Super Admin confirming delivery (`customerOrders`, `transactions`, `deliveryRecords`)
10. Super Admin managing `workOrders`
11. Public unauthenticated visitor reading active societies, active categories, `appSettings/platform`, and public active storefront products/group orders
