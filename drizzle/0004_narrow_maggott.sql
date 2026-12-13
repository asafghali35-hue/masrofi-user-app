ALTER TABLE `activationRequests` MODIFY COLUMN `plan` enum('monthly','quarterly','yearly');--> statement-breakpoint
ALTER TABLE `activationRequests` MODIFY COLUMN `priceUsd` varchar(12);--> statement-breakpoint
ALTER TABLE `activationRequests` ADD `durationDays` int DEFAULT 30 NOT NULL;