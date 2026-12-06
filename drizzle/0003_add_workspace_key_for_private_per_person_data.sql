ALTER TABLE subjects ADD COLUMN workspace_key TEXT NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE topics ADD COLUMN workspace_key TEXT NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN workspace_key TEXT NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE questions ADD COLUMN workspace_key TEXT NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE sessions ADD COLUMN workspace_key TEXT NOT NULL DEFAULT 'owner';
