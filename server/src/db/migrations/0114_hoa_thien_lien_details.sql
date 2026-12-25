ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "name" varchar(200) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "years" varchar(50) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "feast_day" varchar(100) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "biography" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "quote_title" varchar(120) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "quote" varchar(1000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "quote_source" varchar(120) DEFAULT '' NOT NULL;