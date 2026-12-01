CREATE TABLE "book_content_chunks" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "book_content_chunks_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"book_file_id" integer NOT NULL,
	"book_id" integer NOT NULL,
	"library_id" integer NOT NULL,
	"seq" integer NOT NULL,
	"spine_index" integer,
	"char_offset" integer,
	"page_index" integer,
	"char_count" integer NOT NULL,
	"text" text NOT NULL,
	"tsv_fold" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', bookorbit_unaccent(lower(text)))) STORED,
	"tsv_exact" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', lower(text))) STORED,
	CONSTRAINT "bcc_file_seq_uq" UNIQUE("book_file_id","seq")
);
--> statement-breakpoint
CREATE TABLE "book_content_embeddings" (
	"chunk_id" bigint NOT NULL,
	"embedding" halfvec(384) NOT NULL,
	CONSTRAINT "book_content_embeddings_chunk_id_pk" PRIMARY KEY("chunk_id")
);
--> statement-breakpoint
CREATE TABLE "content_index_state" (
	"book_file_id" integer PRIMARY KEY NOT NULL,
	"book_id" integer NOT NULL,
	"library_id" integer NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"embed_status" varchar(20) DEFAULT 'pending' NOT NULL,
	"reason" varchar(20) DEFAULT 'event_import' NOT NULL,
	"file_hash" varchar(32),
	"extractor_version" smallint DEFAULT 1 NOT NULL,
	"embed_model" varchar(64),
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"embedded_count" integer DEFAULT 0 NOT NULL,
	"attempt_count" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "cis_status_chk" CHECK ("content_index_state"."status" in ('pending','processing','indexed','failed','unsupported','skipped')),
	CONSTRAINT "cis_embed_status_chk" CHECK ("content_index_state"."embed_status" in ('pending','processing','indexed','failed','skipped')),
	CONSTRAINT "cis_reason_chk" CHECK ("content_index_state"."reason" in ('event_import','scan','backfill','reindex','manual_retry'))
);
--> statement-breakpoint
ALTER TABLE "book_content_chunks" ADD CONSTRAINT "book_content_chunks_book_file_id_book_files_id_fk" FOREIGN KEY ("book_file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "book_content_embeddings" ADD CONSTRAINT "book_content_embeddings_chunk_id_book_content_chunks_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "public"."book_content_chunks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_index_state" ADD CONSTRAINT "content_index_state_book_file_id_book_files_id_fk" FOREIGN KEY ("book_file_id") REFERENCES "public"."book_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_index_state" ADD CONSTRAINT "content_index_state_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bcc_tsv_fold_gin" ON "book_content_chunks" USING gin ("tsv_fold");--> statement-breakpoint
CREATE INDEX "bcc_tsv_exact_gin" ON "book_content_chunks" USING gin ("tsv_exact");--> statement-breakpoint
CREATE INDEX "bcc_library_idx" ON "book_content_chunks" USING btree ("library_id");--> statement-breakpoint
CREATE INDEX "bce_hnsw" ON "book_content_embeddings" USING hnsw ("embedding" halfvec_cosine_ops) WITH (m=16,ef_construction=64);--> statement-breakpoint
CREATE INDEX "cis_status_idx" ON "content_index_state" USING btree ("status","updated_at");--> statement-breakpoint
CREATE INDEX "cis_embed_status_idx" ON "content_index_state" USING btree ("embed_status","updated_at") WHERE "content_index_state"."status" = 'indexed';