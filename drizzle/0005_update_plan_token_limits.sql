-- Raise monthly AI token caps: Pro ~500 questions (2M), Business ~1,000 questions (4M).
UPDATE "plans" SET "ai_token_limit_monthly" = 2000000 WHERE "slug" = 'pro';
--> statement-breakpoint
UPDATE "plans" SET "ai_token_limit_monthly" = 4000000 WHERE "slug" = 'business';
