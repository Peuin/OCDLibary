ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "title" varchar(200) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "description" varchar(3000) DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" ADD COLUMN "date" varchar(200);--> statement-breakpoint
UPDATE "hoa_thien_lien_images" SET
  "title" = btrim("name"),
  "description" = concat_ws(
    E'\n\n',
    nullif(btrim("biography"), ''),
    nullif(
      concat_ws(
        E'\n',
        nullif(btrim("quote_title"), ''),
        nullif(btrim("quote"), ''),
        nullif(btrim("quote_source"), '')
      ),
      ''
    )
  ),
  "date" = nullif(
    concat_ws(' · ', nullif(btrim("feast_day"), ''), nullif(btrim("years"), '')),
    ''
  )
WHERE "title" = '' AND "description" = '' AND "date" IS NULL;--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "name";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "years";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "feast_day";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "biography";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "quote_title";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "quote";--> statement-breakpoint
ALTER TABLE "hoa_thien_lien_images" DROP COLUMN "quote_source";