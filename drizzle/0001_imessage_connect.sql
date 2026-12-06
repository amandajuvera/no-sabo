ALTER TABLE "conversations" ADD COLUMN "chat_ids" text[];--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "last_row_id" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "auto_sync" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "conversations" ADD COLUMN "last_synced_at" timestamp with time zone;