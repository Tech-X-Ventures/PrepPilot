CREATE TABLE `daily_quiz_attempts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_key` text DEFAULT 'owner' NOT NULL,
	`date` text NOT NULL,
	`total` integer NOT NULL,
	`correct` integer NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pyq_papers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_key` text DEFAULT 'owner' NOT NULL,
	`subject_id` integer NOT NULL,
	`title` text NOT NULL,
	`year` text DEFAULT '' NOT NULL,
	`kind` text DEFAULT 'link' NOT NULL,
	`link` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`subject_id`) REFERENCES `subjects`(`id`) ON UPDATE no action ON DELETE no action
);
