ALTER TABLE "debt_payments" ADD COLUMN "depo_id" uuid;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD COLUMN "depo_id" uuid;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_depo_id_depos_id_fk" FOREIGN KEY ("depo_id") REFERENCES "public"."depos"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_depo_id_depos_id_fk" FOREIGN KEY ("depo_id") REFERENCES "public"."depos"("id") ON DELETE set null ON UPDATE no action;