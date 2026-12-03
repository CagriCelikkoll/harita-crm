ALTER TABLE `leads` ADD `silindi_tarihi` integer;--> statement-breakpoint
CREATE INDEX `leads_tenant_silindi_idx` ON `leads` (`tenant_id`,`silindi_tarihi`);--> statement-breakpoint
ALTER TABLE `ice_aktarmalar` ADD `atlanan` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE TABLE `ice_aktarma_degisiklikleri` (
	`id` text PRIMARY KEY NOT NULL,
	`tenant_id` text NOT NULL,
	`ice_aktarma_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`tur` text NOT NULL,
	`onceki` text,
	`yazilan` text,
	FOREIGN KEY (`tenant_id`) REFERENCES `tenants`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tenant_id`,`ice_aktarma_id`) REFERENCES `ice_aktarmalar`(`tenant_id`,`id`) ON UPDATE no action ON DELETE cascade
);--> statement-breakpoint
CREATE INDEX `ice_aktarma_degisiklikleri_parti_idx` ON `ice_aktarma_degisiklikleri` (`tenant_id`,`ice_aktarma_id`);