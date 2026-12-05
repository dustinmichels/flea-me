-- Old rows were placeholder names with no owner, photo or location; they can't become listings.
DROP TABLE `items`;--> statement-breakpoint
CREATE TABLE `items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`ownerEmail` text NOT NULL,
	`photoKey` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`approxLat` real NOT NULL,
	`approxLng` real NOT NULL,
	`createdAt` integer DEFAULT (unixepoch()) NOT NULL
);
