DROP INDEX "htl_user_hash_uidx";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "folder" varchar(20) DEFAULT 'hoa-thien-lien' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "htl_user_folder_hash_uidx" ON "hoa_thien_lien_images" USING btree ("user_id","folder","file_hash");--> statement-breakpoint
CREATE INDEX "htl_folder_id_idx" ON "hoa_thien_lien_images" USING btree ("folder","id");--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD CONSTRAINT "hoa_thien_lien_images_folder_chk" CHECK ("hoa_thien_lien_images"."folder" in ('hoa-thien-lien', 'hinh-anh'));