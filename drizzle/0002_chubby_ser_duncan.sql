ALTER TYPE "public"."order_status" ADD VALUE 'shipped' BEFORE 'completed';--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "payment_method" SET DEFAULT 'midtrans_snap';--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "farmer_id" integer NOT NULL;--> statement-breakpoint
ALTER TABLE "order_items" ADD COLUMN "product_name" varchar(150) NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "shipping_cost" numeric(12, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "snap_token" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "redirect_url" text;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "transaction_id" varchar(150);--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "payment_type" varchar(50);--> statement-breakpoint
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_farmer_id_users_id_fk" FOREIGN KEY ("farmer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_unique" UNIQUE("order_id");