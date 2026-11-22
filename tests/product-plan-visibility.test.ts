import assert from "node:assert/strict";
import { test } from "node:test";
import bcrypt from "bcrypt";
import { eq } from "drizzle-orm";
import { db, pool } from "../app/db/client.ts";
import {
  plans,
  products,
  stores,
  subscriptions,
  users,
} from "../app/db/schema/index.ts";
import { PRODUCT_STATUS } from "../app/constants/productConstants.ts";
import {
  applyProductPlanVisibility,
  getProductVisibilityBreakdown,
} from "../app/modules/subscriptions/productPlanVisibility.ts";

const password = bcrypt.hashSync("Visibility123", 10);

const createStoreWithProducts = async ({
  planSlug,
  catalog,
}: {
  planSlug: string;
  catalog: Array<{ name: string; status: string; createdOffsetMs: number }>;
}) => {
  const plan = await db.query.plans.findFirst({
    where: eq(plans.slug, planSlug),
  });
  if (!plan) throw new Error(`Plan missing: ${planSlug}`);

  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const [user] = await db
    .insert(users)
    .values({
      email: `visibility-${stamp}@example.com`,
      name: "Visibility",
      password,
    })
    .returning();
  const [store] = await db
    .insert(stores)
    .values({
      user_id: user!.id,
      store_name: `visibility-${stamp}`,
      store_url: `visibility-${stamp}.uddoktahut.local`,
      store_type: "retail",
      country: "AU",
    })
    .returning();
  await db.insert(subscriptions).values({
    store_id: store!.id,
    plan_id: plan.id,
    status: "active",
    end_date: new Date(Date.now() + 30 * 86400000),
  });

  const base = Date.now();
  for (const item of catalog) {
    await db.insert(products).values({
      name: item.name,
      price: "10.00",
      stock: 5,
      status: item.status,
      category: "test",
      sku: `${item.name}-${stamp}`,
      user_id: user!.id,
      store_id: store!.id,
      createdAt: new Date(base + item.createdOffsetMs),
      updatedAt: new Date(base + item.createdOffsetMs),
    });
  }

  return { user: user!, store: store!, plan };
};

const cleanup = async (userId: number, storeId: number) => {
  await db.delete(products).where(eq(products.store_id, storeId));
  await db.delete(subscriptions).where(eq(subscriptions.store_id, storeId));
  await db.delete(stores).where(eq(stores.id, storeId));
  await db.delete(users).where(eq(users.id, userId));
};

test("downgrade hides oldest products without changing seller status", async () => {
  const owner = await createStoreWithProducts({
    planSlug: "pro",
    catalog: [
      {
        name: "oldest",
        status: PRODUCT_STATUS.ACTIVE,
        createdOffsetMs: 0,
      },
      {
        name: "mid",
        status: PRODUCT_STATUS.INACTIVE,
        createdOffsetMs: 1000,
      },
      {
        name: "newest",
        status: PRODUCT_STATUS.ACTIVE,
        createdOffsetMs: 2000,
      },
    ],
  });

  try {
    // Cap of 2 → keep newest + mid; hide oldest.
    await applyProductPlanVisibility(owner.store.id, 2);

    const rows = await db.query.products.findMany({
      where: eq(products.store_id, owner.store.id),
    });
    const byName = Object.fromEntries(rows.map((r) => [r.name, r]));

    assert.equal(byName.oldest!.hidden_by_plan, true);
    assert.equal(byName.oldest!.status, PRODUCT_STATUS.ACTIVE);
    assert.equal(byName.mid!.hidden_by_plan, false);
    assert.equal(byName.mid!.status, PRODUCT_STATUS.INACTIVE);
    assert.equal(byName.newest!.hidden_by_plan, false);
    assert.equal(byName.newest!.status, PRODUCT_STATUS.ACTIVE);

    const breakdown = await getProductVisibilityBreakdown(owner.store.id, 2);
    assert.equal(breakdown.total, 3);
    assert.equal(breakdown.active, 2);
    assert.equal(breakdown.inactive, 1);
    assert.equal(breakdown.hiddenByPlan, 1);
    assert.equal(breakdown.remaining, 0);
  } finally {
    await cleanup(owner.user.id, owner.store.id);
  }
});

test("raising the cap clears plan hides (upgrade path)", async () => {
  const owner = await createStoreWithProducts({
    planSlug: "basic",
    catalog: [
      {
        name: "a",
        status: PRODUCT_STATUS.ACTIVE,
        createdOffsetMs: 0,
      },
      {
        name: "b",
        status: PRODUCT_STATUS.ACTIVE,
        createdOffsetMs: 1000,
      },
      {
        name: "c",
        status: PRODUCT_STATUS.ACTIVE,
        createdOffsetMs: 2000,
      },
    ],
  });

  try {
    await applyProductPlanVisibility(owner.store.id, 1);
    let hidden = await db.query.products.findMany({
      where: eq(products.store_id, owner.store.id),
    });
    assert.equal(hidden.filter((p) => p.hidden_by_plan).length, 2);

    await applyProductPlanVisibility(owner.store.id, 700);
    hidden = await db.query.products.findMany({
      where: eq(products.store_id, owner.store.id),
    });
    assert.equal(hidden.every((p) => p.hidden_by_plan === false), true);
  } finally {
    await cleanup(owner.user.id, owner.store.id);
  }
});

test.after(async () => {
  await pool.end();
});
