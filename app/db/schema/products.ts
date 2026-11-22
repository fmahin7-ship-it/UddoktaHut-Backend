import {
  boolean,
  integer,
  numeric,
  pgTable,
  serial,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { stores } from "./stores.ts";
import { users } from "./users.ts";

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: varchar("name").notNull(),
  image: varchar("image"),
  /** Returned as string by node-pg; do not `+` these — coerce with Number/Decimal. Prefer integer minor units later. */
  price: numeric("price", { precision: 12, scale: 2 }).notNull(),
  stock: integer("stock").notNull(),
  /** Seller choice: for sale or paused. Not used for plan caps. */
  status: varchar("status").notNull(),
  /**
   * Plan catalog cap. Independent of `status`.
   * True = over the plan's max_products (newest stay false).
   */
  hidden_by_plan: boolean("hidden_by_plan").notNull().default(false),
  category: varchar("category").notNull(),
  sku: varchar("sku").notNull(),
  user_id: integer("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  store_id: integer("store_id")
    .notNull()
    .references(() => stores.id, { onDelete: "cascade" }),
  createdAt: timestamp("createdAt", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updatedAt", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
