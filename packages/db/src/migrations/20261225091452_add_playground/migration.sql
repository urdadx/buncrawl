CREATE TABLE `playground_jobs` (
	`job_id` text PRIMARY KEY,
	`visitor` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_playground_jobs_job_id_jobs_id_fk` FOREIGN KEY (`job_id`) REFERENCES `jobs`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `playground_usage` (
	`key` text NOT NULL,
	`window_start` integer NOT NULL,
	`used` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT `playground_usage_pk` PRIMARY KEY(`key`, `window_start`)
);
--> statement-breakpoint
CREATE INDEX `playground_jobs_created_at_idx` ON `playground_jobs` (`created_at`);--> statement-breakpoint
CREATE INDEX `playground_usage_expires_at_idx` ON `playground_usage` (`expires_at`);