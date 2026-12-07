CREATE TABLE "book_translation_jobs" (
	"id" serial PRIMARY KEY NOT NULL,
	"book_file_id" integer NOT NULL,
	"target_lang" varchar(10) NOT NULL,
	"provider_id" integer,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"source_key" varchar(64) NOT NULL,
	"total_segments" integer,
	"done_segments" integer DEFAULT 0 NOT NULL,
	"attempt_count" smallint DEFAULT 0 NOT NULL,
	"error_code" varchar(40),
	"last_error" text,
	"size_bytes" bigint,
	"requested_by_user_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translation_job_state" CHECK ("book_translation_jobs"."status" in ('pending','processing','ready','failed','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "translation_providers" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(100) NOT NULL,
	"type" varchar(30) DEFAULT 'openai-compatible' NOT NULL,
	"base_url" varchar(500) NOT NULL,
	"api_key" varchar(500),
	"model" varchar(200) NOT NULL,
	"is_default" boolean DEFAULT false NOT NULL,
	"max_concurrency" smallint DEFAULT 2 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "translation_provider_type" CHECK ("translation_providers"."type" = 'openai-compatible'),
	CONSTRAINT "translation_concurrency" CHECK ("translation_providers"."max_concurrency" between 1 and 8)
);
--> statement-breakpoint
CREATE TABLE "translation_segments" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"source_hash" varchar(64) NOT NULL,
	"source_lang" varchar(10),
	"target_lang" varchar(10) NOT NULL,
	"provider_id" integer NOT NULL,
	"model" varchar(200) NOT NULL,
	"translated_text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "translation_user_preferences" (
	"user_id" integer PRIMARY KEY NOT NULL,
	"target_lang" varchar(10) DEFAULT 'vi' NOT NULL,
	"layout" varchar(20) DEFAULT 'split' NOT NULL,
	"sync_scroll" boolean DEFAULT true NOT NULL,
	CONSTRAINT "translation_layout" CHECK ("translation_user_preferences"."layout" in ('split','tabs','interleaved'))
);
--> statement-breakpoint
ALTER TABLE "book_translation_jobs" ADD CONSTRAINT "book_translation_jobs_book_file_id_book_files_id_fk" FOREIGN KEY ("book_file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_translation_jobs" ADD CONSTRAINT "book_translation_jobs_provider_id_translation_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."translation_providers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_translation_jobs" ADD CONSTRAINT "book_translation_jobs_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_segments" ADD CONSTRAINT "translation_segments_provider_id_translation_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."translation_providers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "translation_user_preferences" ADD CONSTRAINT "translation_user_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "translation_job_language" ON "book_translation_jobs" USING btree ("book_file_id","target_lang");--> statement-breakpoint
CREATE INDEX "translation_job_queue" ON "book_translation_jobs" USING btree ("status","updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "translation_single_default" ON "translation_providers" USING btree ("is_default") WHERE "translation_providers"."is_default";--> statement-breakpoint
CREATE UNIQUE INDEX "translation_segments_cache" ON "translation_segments" USING btree ("source_hash","target_lang","provider_id","model");