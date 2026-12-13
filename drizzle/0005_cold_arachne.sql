CREATE TABLE `passwordResetRequests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`userId` int NOT NULL,
	`codeHash` varchar(128) NOT NULL,
	`codeForAdmin` varchar(32) NOT NULL,
	`status` enum('pending','approved','used','expired') NOT NULL DEFAULT 'pending',
	`requestedAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp NOT NULL,
	`processedAt` timestamp,
	`processedBy` varchar(64),
	CONSTRAINT `passwordResetRequests_id` PRIMARY KEY(`id`)
);
