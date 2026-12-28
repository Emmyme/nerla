-- nerla:allow index: ended_calls is created empty in this migration, so the build locks nothing
-- nerla:allow foreign-key: ended_calls is created empty in this migration, so checking its keys scans nothing
CREATE TABLE "ended_calls" (
	"room_name" varchar(128) PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"ended_by" uuid,
	"ended_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ended_calls" ADD CONSTRAINT "ended_calls_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ended_calls" ADD CONSTRAINT "ended_calls_ended_by_users_id_fk" FOREIGN KEY ("ended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ended_calls_organization_id_idx" ON "ended_calls" USING btree ("organization_id");
