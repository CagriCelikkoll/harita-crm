ALTER TABLE `ileti_ayarlari` ADD `dusuk_kalite_saat_siniri` integer DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE `ileti_ayarlari` SET `dusuk_kalite_saat_siniri` = 0;
