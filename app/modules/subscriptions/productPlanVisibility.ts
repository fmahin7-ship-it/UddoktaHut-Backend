import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../../db/client.ts";
import { products, subscriptions } from "../../db/schema/index.ts";
import { PRODUCT_STATUS } from "../../constants/productConstants.ts";
import { resolvePlanEntitlements } from "./entitlements.ts";

export type ProductVisibilityBreakdown = {
  total: number;
  active: number;
  inactive: number;
  hiddenByPlan: number;
  limit: number;
  remaining: number;
};

/**
 * Keep the newest `maxProducts` catalog rows visible to the plan.
 * Older rows get `hidden_by_plan = true`. Does not touch seller `status`.
 */
const applyProductPlanVisibility = async (
  storeId: number,
  maxProducts: number
) => {
  const limit = Math.max(0, Math.floor(maxProducts));

  const rows = await db
    .select({
      id: products.id,
      hidden_by_plan: products.hidden_by_plan,
    })
    .from(products)
    .where(eq(products.store_id, storeId))
    .orderBy(desc(products.createdAt), desc(products.id));

  const keepNeedsClear = rows
    .slice(0, limit)
    .filter((row) => row.hidden_by_plan)
    .map((row) => row.id);
  const hideNeedsSet = rows
    .slice(limit)
    .filter((row) => !row.hidden_by_plan)
    .map((row) => row.id);

  if (keepNeedsClear.length > 0) {
    await db
      .update(products)
      .set({ hidden_by_plan: false, updatedAt: new Date() })
      .where(
        and(
          eq(products.store_id, storeId),
          inArray(products.id, keepNeedsClear)
        )
      );
  }

  if (hideNeedsSet.length > 0) {
    await db
      .update(products)
      .set({ hidden_by_plan: true, updatedAt: new Date() })
      .where(
        and(eq(products.store_id, storeId), inArray(products.id, hideNeedsSet))
      );
  }
};

/** Load the store's current plan cap and sync `hidden_by_plan`. */
const syncProductPlanVisibilityForStore = async (storeId: number) => {
  const subscription = await db.query.subscriptions.findFirst({
    where: eq(subscriptions.store_id, storeId),
    with: { plan: true },
  });
  const entitlements = resolvePlanEntitlements(subscription?.plan ?? null);
  await applyProductPlanVisibility(storeId, entitlements.maxProducts);
};

const getProductVisibilityBreakdown = async (
  storeId: number,
  maxProducts: number
): Promise<ProductVisibilityBreakdown> => {
  const rows = await db
    .select({
      status: products.status,
      hidden_by_plan: products.hidden_by_plan,
    })
    .from(products)
    .where(eq(products.store_id, storeId));

  let active = 0;
  let inactive = 0;
  let hiddenByPlan = 0;
  for (const row of rows) {
    if (row.status === PRODUCT_STATUS.ACTIVE) active += 1;
    else if (row.status === PRODUCT_STATUS.INACTIVE) inactive += 1;
    if (row.hidden_by_plan) hiddenByPlan += 1;
  }

  const total = rows.length;
  return {
    total,
    active,
    inactive,
    hiddenByPlan,
    limit: maxProducts,
    remaining: Math.max(maxProducts - total, 0),
  };
};

export {
  applyProductPlanVisibility,
  getProductVisibilityBreakdown,
  syncProductPlanVisibilityForStore,
};
