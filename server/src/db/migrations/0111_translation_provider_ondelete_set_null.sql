ALTER TABLE "translation_segments" DROP CONSTRAINT "translation_segments_provider_id_translation_providers_id_fk";
--> statement-breakpoint
ALTER TABLE "translation_segments" ALTER COLUMN "provider_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "translation_segments" ADD CONSTRAINT "translation_segments_provider_id_translation_providers_id_fk" FOREIGN KEY ("provider_id") REFERENCES "public"."translation_providers"("id") ON DELETE set null ON UPDATE no action;