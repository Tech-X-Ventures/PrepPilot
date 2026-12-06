CREATE TABLE `promo_subscribers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`workspace_key` text DEFAULT 'owner' NOT NULL,
	`email` text NOT NULL,
	`updates` integer DEFAULT 1 NOT NULL,
	`features` integer DEFAULT 1 NOT NULL,
	`tips` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'subscribed' NOT NULL,
	`created_at` integer NOT NULL
);
