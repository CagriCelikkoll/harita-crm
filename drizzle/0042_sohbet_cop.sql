ALTER TABLE `sohbetler` ADD `silindi_tarihi` integer;--> statement-breakpoint
DROP INDEX `sohbetler_kisi_numara_uq`;--> statement-breakpoint
CREATE UNIQUE INDEX `sohbetler_kisi_numara_uq` ON `sohbetler` (`tenant_id`,`baglanti_id`,`lead_id`) WHERE `silindi_tarihi` is null;
