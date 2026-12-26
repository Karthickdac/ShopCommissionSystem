CREATE TABLE "whatsapp_socket_leases" (
	"shop_id" integer PRIMARY KEY NOT NULL,
	"owner" text,
	"generation" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp,
	"state" text DEFAULT 'disconnected' NOT NULL,
	"status_encrypted" text,
	"conflict_until" timestamp,
	"updated_at" timestamp DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE "whatsapp_socket_leases" ADD CONSTRAINT "whatsapp_socket_leases_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE no action ON UPDATE no action;
