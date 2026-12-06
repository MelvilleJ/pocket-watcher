DROP INDEX "mailbox_connections_user_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "mailbox_connections_user_email_idx" ON "mailbox_connections" USING btree ("user_id","email");--> statement-breakpoint
CREATE INDEX "mailbox_connections_user_idx" ON "mailbox_connections" USING btree ("user_id");