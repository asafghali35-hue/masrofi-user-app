CREATE TABLE `syncMembers` (
	`id` int AUTO_INCREMENT NOT NULL,
	`spaceId` varchar(36) NOT NULL,
	`openId` varchar(64) NOT NULL,
	`role` enum('owner','member') NOT NULL DEFAULT 'member',
	`joinedAt` timestamp NOT NULL DEFAULT (now()),
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `syncMembers_id` PRIMARY KEY(`id`),
	CONSTRAINT `syncMembers_space_open_unique` UNIQUE(`spaceId`,`openId`)
);
--> statement-breakpoint
CREATE TABLE `syncSnapshots` (
	`spaceId` varchar(36) NOT NULL,
	`version` int NOT NULL DEFAULT 0,
	`payload` text NOT NULL,
	`updatedBy` varchar(64) NOT NULL,
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syncSnapshots_spaceId` PRIMARY KEY(`spaceId`)
);
--> statement-breakpoint
CREATE TABLE `syncSpaces` (
	`id` varchar(36) NOT NULL,
	`inviteCode` varchar(12) NOT NULL,
	`name` varchar(120) NOT NULL,
	`ownerOpenId` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `syncSpaces_id` PRIMARY KEY(`id`),
	CONSTRAINT `syncSpaces_inviteCode_unique` UNIQUE(`inviteCode`)
);
