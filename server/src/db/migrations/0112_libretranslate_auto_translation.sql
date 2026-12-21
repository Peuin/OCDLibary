CREATE TABLE "translation_auto_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"target_lang" varchar(10) DEFAULT 'vi' NOT NULL,
	"run_as_user_id" integer,
	"queue_limit" smallint DEFAULT 3 NOT NULL,
	"cursor_file_id" integer DEFAULT 0 NOT NULL,
	"enabled_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translation_auto_singleton" CHECK ("translation_auto_settings"."id" = 1),
	CONSTRAINT "translation_auto_queue_limit" CHECK ("translation_auto_settings"."queue_limit" between 1 and 50)
);
--> statement-breakpoint
ALTER TABLE "translation_providers" DROP CONSTRAINT "translation_provider_type";--> statement-breakpoint
DROP INDEX "translation_job_queue";--> statement-breakpoint
ALTER TABLE "book_translation_jobs" ADD COLUMN "origin" varchar(10) DEFAULT 'manual' NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_providers" ADD COLUMN "min_delay_ms" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_auto_settings" ADD CONSTRAINT "translation_auto_settings_run_as_user_id_users_id_fk" FOREIGN KEY ("run_as_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "translation_job_queue" ON "book_translation_jobs" USING btree ("status","origin","updated_at");--> statement-breakpoint
ALTER TABLE "book_translation_jobs" ADD CONSTRAINT "translation_job_origin" CHECK ("book_translation_jobs"."origin" in ('manual','auto'));--> statement-breakpoint
ALTER TABLE "translation_providers" ADD CONSTRAINT "translation_provider_delay" CHECK ("translation_providers"."min_delay_ms" between 0 and 60000);--> statement-breakpoint
ALTER TABLE "translation_providers" ADD CONSTRAINT "translation_provider_type" CHECK ("translation_providers"."type" in ('openai-compatible','libretranslate'));