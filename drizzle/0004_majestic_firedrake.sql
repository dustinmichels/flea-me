PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`kind` text NOT NULL,
	`ownerEmail` text NOT NULL,
	`photoKey` text,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`approxLat` real NOT NULL,
	`approxLng` real NOT NULL,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_items`("id", "name", "description", "kind", "ownerEmail", "photoKey", "lat", "lng", "approxLat", "approxLng", "createdAt") SELECT "id", "name", "description", coalesce("kind", 'other'), "ownerEmail", "photoKey", "lat", "lng", "approxLat", "approxLng", "createdAt" FROM `items`;--> statement-breakpoint
DROP TABLE `items`;--> statement-breakpoint
ALTER TABLE `__new_items` RENAME TO `items`;--> statement-breakpoint
PRAGMA foreign_keys=ON;