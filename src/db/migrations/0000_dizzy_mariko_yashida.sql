CREATE TABLE `posts` (
	`id` text PRIMARY KEY NOT NULL,
	`source` text NOT NULL,
	`external_id` text NOT NULL,
	`url` text NOT NULL,
	`author_handle` text NOT NULL,
	`author_name` text,
	`text` text NOT NULL,
	`alt_text` text NOT NULL,
	`media_type` text NOT NULL,
	`thumbnail_url` text,
	`thumbnail_path` text,
	`published_at` integer,
	`saved_order` integer NOT NULL,
	`imported_at` integer NOT NULL,
	`deleted_at` integer,
	`raw_json` text NOT NULL,
	`adapter_version` integer NOT NULL,
	`embedding` blob,
	`embedding_model` text
);
--> statement-breakpoint
CREATE INDEX `posts_saved_order_idx` ON `posts` (`saved_order`);--> statement-breakpoint
CREATE INDEX `posts_author_handle_idx` ON `posts` (`author_handle`);--> statement-breakpoint
CREATE INDEX `posts_media_type_idx` ON `posts` (`media_type`);--> statement-breakpoint
CREATE TABLE `sync_state` (
	`source` text PRIMARY KEY NOT NULL,
	`watermark_external_id` text,
	`backfill_complete` integer DEFAULT false NOT NULL,
	`last_run_at` integer,
	`last_status` text,
	`last_error` text
);
