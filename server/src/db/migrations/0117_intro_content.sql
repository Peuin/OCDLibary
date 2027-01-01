CREATE TABLE "intro_community" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"page_id" smallint DEFAULT 1 NOT NULL,
	"position" integer NOT NULL,
	"kind" varchar(16) NOT NULL,
	"name" varchar(200) NOT NULL,
	"tag" varchar(160) NOT NULL,
	"place" varchar(300) NOT NULL,
	"body" text NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "intro_community_position_chk" CHECK ("intro_community"."position" >= 0),
	CONSTRAINT "intro_community_kind_chk" CHECK ("intro_community"."kind" in ('nu', 'nam', 'dong-ba')),
	CONSTRAINT "intro_community_page_position_uq" UNIQUE ("page_id","position") DEFERRABLE INITIALLY DEFERRED
);
--> statement-breakpoint
CREATE TABLE "intro_media" (
	"id" uuid PRIMARY KEY NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"sha256" varchar(64) NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "intro_media_dimensions_chk" CHECK ("intro_media"."width" > 0 and "intro_media"."height" > 0 and "intro_media"."bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "intro_media_ref" (
	"page_id" smallint DEFAULT 1 NOT NULL,
	"section" varchar(16) NOT NULL,
	"slot" varchar(80) NOT NULL,
	"media_id" uuid NOT NULL,
	"alt" varchar(250) NOT NULL,
	CONSTRAINT "intro_media_ref_page_id_section_slot_pk" PRIMARY KEY("page_id","section","slot")
);
--> statement-breakpoint
CREATE TABLE "intro_page" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"sections" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" integer,
	CONSTRAINT "intro_page_singleton_chk" CHECK ("intro_page"."id" = 1),
	CONSTRAINT "intro_page_revision_chk" CHECK ("intro_page"."revision" >= 0)
);
--> statement-breakpoint
ALTER TABLE "intro_community" ADD CONSTRAINT "intro_community_page_id_intro_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."intro_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intro_media" ADD CONSTRAINT "intro_media_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intro_media_ref" ADD CONSTRAINT "intro_media_ref_page_id_intro_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."intro_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intro_media_ref" ADD CONSTRAINT "intro_media_ref_media_id_intro_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."intro_media"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intro_page" ADD CONSTRAINT "intro_page_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "intro_community_kind_position_idx" ON "intro_community" USING btree ("page_id","kind","position");--> statement-breakpoint
CREATE INDEX "intro_media_created_at_idx" ON "intro_media" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "intro_media_ref_media_idx" ON "intro_media_ref" USING btree ("media_id");
