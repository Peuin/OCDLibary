CREATE TABLE "book_translation_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"book_id" integer NOT NULL,
	"uploaded_by" integer,
	"language" varchar(35) NOT NULL,
	"label" varchar(160),
	"original_name" varchar(255) NOT NULL,
	"format" varchar(4) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"storage_key" varchar(80) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "book_translation_files_format_chk" CHECK ("book_translation_files"."format" in ('epub','pdf')),
	CONSTRAINT "book_translation_files_size_chk" CHECK ("book_translation_files"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "translation_file_gc" (
	"id" serial PRIMARY KEY NOT NULL,
	"storage_key" varchar(80) NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "book_translation_files" ADD CONSTRAINT "book_translation_files_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_translation_files" ADD CONSTRAINT "book_translation_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "book_translation_files_storage_key_uidx" ON "book_translation_files" USING btree ("storage_key");--> statement-breakpoint
CREATE UNIQUE INDEX "book_translation_files_book_sha256_uidx" ON "book_translation_files" USING btree ("book_id","sha256");--> statement-breakpoint
CREATE INDEX "book_translation_files_book_language_created_idx" ON "book_translation_files" USING btree ("book_id","language","created_at");--> statement-breakpoint
CREATE INDEX "translation_file_gc_available_idx" ON "translation_file_gc" USING btree ("available_at","id");--> statement-breakpoint
CREATE OR REPLACE FUNCTION enqueue_translation_file_gc() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO translation_file_gc (storage_key) VALUES (OLD.book_id::text || '/' || OLD.storage_key);
  RETURN OLD;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER book_translation_files_gc_after_delete AFTER DELETE ON book_translation_files FOR EACH ROW EXECUTE FUNCTION enqueue_translation_file_gc();
