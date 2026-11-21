import { z } from "zod";

const auCardPlan = z.enum(["basic", "pro", "business"], {
  errorMap: () => ({
    message: "Only Basic, Pro, or Business can be selected.",
  }),
});

const checkoutSchema = z.object({
  plan: auCardPlan,
});

const confirmCheckoutSchema = z.object({
  sessionId: z
    .string()
    .trim()
    .min(1, "sessionId is required")
    .regex(/^cs_/, "sessionId must be a Stripe Checkout session id"),
});

const changePlanSchema = z.object({
  plan: auCardPlan,
});

export { changePlanSchema, checkoutSchema, confirmCheckoutSchema };
