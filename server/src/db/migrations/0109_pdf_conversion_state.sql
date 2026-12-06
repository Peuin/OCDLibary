CREATE TABLE "pdf_conversion_state" (
	"book_file_id" integer PRIMARY KEY NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"source_key" varchar(64) NOT NULL,
	"attempt_count" smallint DEFAULT 0 NOT NULL,
	"error_code" varchar(40),
	"last_error" text,
	"size_bytes" bigint,
	"requested_by_user_id" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pdf_conversion_status_chk" CHECK ("pdf_conversion_state"."status" in ('pending','processing','ready','failed'))
);
--> statement-breakpoint
ALTER TABLE "pdf_conversion_state" ADD CONSTRAINT "pdf_conversion_state_book_file_id_book_files_id_fk" FOREIGN KEY ("book_file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pdf_conversion_state" ADD CONSTRAINT "pdf_conversion_state_requested_by_user_id_users_id_fk" FOREIGN KEY ("requested_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pdf_conversion_status_idx" ON "pdf_conversion_state" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "pdf_conversion_requested_by_idx" ON "pdf_conversion_state" USING btree ("requested_by_user_id");