# DB-004 – Normalising stock and order lines: migration plan

Status: **plan only – nothing in the database or the code has been changed.** Needs the owner's approval of the decisions in section 8 before any code is written.

## 1. What is wrong today

| Data | Where | Problem |
|---|---|---|
| Per-colour stock | `products.stock` JSON `{ "<colour>": qty }` | Changing it means read JSON → change in the application → write the whole JSON back. Safe only because `stockService.deductStock` takes a row lock (`SELECT … FOR UPDATE`). No `CHECK (stock >= 0)` is possible. Cannot be summed or filtered in SQL ("what is low on stock?"). |
| Order lines | `orders.order_items` JSON array | Cannot be indexed. Best-sellers, "did this customer buy this product" (review eligibility) and "which order still shows this image" are done by scanning JSON (`JSON_CONTAINS`, `CAST(order_items AS CHAR) LIKE '%file%'`). A deleted product leaves a line with no way to see it in SQL. |

Facts from the development database (read-only query, `D:\krishna_audit_tmp\db004_facts.mjs`): 209 products, **all with exactly one colour** (209 stock entries), no negative stock, no numeric/odd-shaped stock, stock keys match the colour/image keys on all 209; 65 orders, 77 order lines, all readable, **3 lines point at products that no longer exist**, 0 lines without colour. The data is small and clean, so a backfill is cheap and low risk.

## 2. Target schema

```
product_variants
  id            INT PK AUTO_INCREMENT
  product_id    INT NOT NULL  → products.id  ON DELETE RESTRICT
  color_name    VARCHAR(100) NOT NULL        -- '' is not allowed; a product without colours uses its default colour name
  stock         INT UNSIGNED NOT NULL DEFAULT 0,  CHECK (stock >= 0)
  UNIQUE (product_id, color_name)            -- case-insensitive collation, matching resolveStockKey()
  created_at, updated_at

order_items
  id            BIGINT PK AUTO_INCREMENT
  order_id      INT NOT NULL  → orders.id    ON DELETE RESTRICT
  product_id    INT NULL      → products.id  ON DELETE SET NULL      -- the 3 orphan lines stay readable
  variant_id    INT NULL      → product_variants.id ON DELETE SET NULL
  name, code, color_name, image, variant_text   -- snapshot at purchase time (kept on purpose: prices/names change later)
  price         DECIMAL(10,2), quantity INT UNSIGNED, total DECIMAL(10,2)
  INDEX (order_id), INDEX (product_id, order_id)
```

Not normalised, deliberately: **shipping/billing addresses** (a snapshot of what the customer entered for that order – it must not change when the customer later edits their profile) and **coupon targeting** (small, read-only lists; no query pressure). The audit title lists them, but normalising them would add risk and no benefit.

## 3. Method: expand → backfill → dual write → switch → contract

Each step is its own migration/deploy and can be stopped or rolled back without data loss. No maintenance window is needed.

| Step | What | Behaviour change | Rollback |
|---|---|---|---|
| 0 | Backup (`scripts/backup.sh`) + rerun the facts script | none | – |
| 1 Expand | Migration `0006`: create `product_variants`, `order_items` (empty). | none | drop the two tables |
| 2 Backfill | Migration `0007` (repeatable, idempotent): one `product_variants` row per stock key; one `order_items` row per JSON line; prints every line it cannot map (orphan product → `product_id NULL`) and every stock/colour mismatch. | none | truncate the two tables |
| 3 Dual write | `stockService` (deduct/restore), product create/update, `createOrder`, payment initiation write **both** the JSON and the new tables in the same transaction. JSON stays the source of truth. A verification script compares both for every product/order. | none visible | switch the flag off |
| 4 Switch reads/writes | Stock moves to an atomic statement: `UPDATE product_variants SET stock = stock - :q WHERE id = :id AND stock >= :q` (1 affected row = success). The row lock and the JSON rewrite disappear. The API still returns `stock` as the same `{colour: qty}` object and `orderItems` as the same array, built from the tables, so **admin, shop and mobile app need no change**. | none visible | switch the flag back |
| 5 Consumers | Best-sellers (`adminController` ~92, ~605), review eligibility (`reviewController`), image-in-use scan (`productController` ~1432), invoice email → plain SQL joins/indexes on `order_items`. | faster, exact | per query |
| 6 Contract | After a quiet period (suggest 4 weeks of clean verification): stop writing the JSON columns; later drop them in a final migration with a down that rebuilds them. | – | down migration |

## 4. Code that changes (from a search of the repository)

Backend: `utils/stockService.js` (core), `utils/orderStock.js`, `utils/orderBuilder.js`, `utils/productValidation.js`, `utils/validators.js`, `models/Product.js` (+ new `ProductVariant`, `OrderItem`), `models/Order.js`, `controllers/productController.js`, `cartController.js`, `orderController.js`, `paymentController.js`, `adminOrderController.js`, `adminController.js`, `reviewController.js`, `services/emailService.js`.
Front-ends read `stock` in 4 files and `orderItems` in 8 files – unchanged as long as the API shapes stay (section 3, step 4).
Admin product editor sends `stock` as an object: the service turns it into variant rows (add colour, rename colour, remove colour – a colour used by order lines is never deleted, its `variant_id` link just stays).

## 5. Tests that will be written

Backfill idempotence (run twice = same rows), orphan lines, case-insensitive colour keys, concurrent deduction (two buyers, last unit: exactly one succeeds), `CHECK` refuses negative stock, dual-write consistency, API shape snapshot tests (old vs new response identical for all 209 products and 65 orders on the dev data, read-only), best-seller/review queries old-vs-new identical, migration up/down.

## 6. Effort and risk

About 3–4 working days including tests; medium risk, concentrated in step 3–4 (stock is money). The expand/backfill steps (1–2) are low risk. The two things that need care: colour rename/removal in the admin editor, and keeping the colour matching rule (exact, then case-insensitive) identical in SQL.

## 7. What this does NOT fix

Stock per warehouse/location, reservations for unpaid carts, and full product-variant attributes (size etc.) – the table is ready for them, but they are new features, not part of DB-004.

## 8. Decisions needed from the owner

1. **Approve the plan** (or tell me what to change) – nothing is built until then.
2. `order_items.product_id` when a product is hard-deleted: `SET NULL` (recommended; the 3 existing orphan lines show it happens) or block deletes?
3. How long to keep the old JSON columns after the switch (recommended: 4 weeks, then drop).
4. Confirm that addresses and coupon targeting stay as JSON (recommended).
5. Run steps 1–2 on the development database first and look at the backfill report together before step 3.
