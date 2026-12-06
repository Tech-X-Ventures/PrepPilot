ALTER TABLE `tasks` ADD COLUMN `start_time` text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE `tasks` ADD COLUMN `end_time` text DEFAULT '' NOT NULL;
