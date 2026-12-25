CREATE TABLE "hoa_thien_lien_images" (
	"id" serial PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"original_file_name" varchar(500) NOT NULL,
	"stored_file_name" varchar(100) NOT NULL,
	"format" varchar(10) NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"file_size" integer NOT NULL,
	"file_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hoa_thien_lien_images_format_chk" CHECK ("hoa_thien_lien_images"."format" in ('jpeg', 'png', 'webp', 'gif'))
);
--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD CONSTRAINT "hoa_thien_lien_images_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "htl_user_hash_uidx" ON "hoa_thien_lien_images" USING btree ("user_id","file_hash");--> statement-breakpoint
CREATE INDEX "htl_user_id_idx" ON "hoa_thien_lien_images" USING btree ("user_id","id");