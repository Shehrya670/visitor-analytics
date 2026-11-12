CREATE TABLE `insights` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kind` varchar(80) NOT NULL,
	`severity` enum('info','watch','critical') NOT NULL DEFAULT 'info',
	`title` varchar(255) NOT NULL,
	`summary` text NOT NULL,
	`evidence` text NOT NULL,
	`recommendation` text NOT NULL,
	`model` varchar(120),
	`generatedAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp,
	CONSTRAINT `insights_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `webhook_deliveries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`endpointId` int NOT NULL,
	`eventType` varchar(120) NOT NULL,
	`payload` text NOT NULL,
	`status` enum('pending','delivered','failed') NOT NULL DEFAULT 'pending',
	`attempts` int NOT NULL DEFAULT 0,
	`responseStatus` int,
	`responseBody` text,
	`nextAttemptAt` timestamp,
	`deliveredAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `webhook_deliveries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `webhook_endpoints` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(160) NOT NULL,
	`url` varchar(1024) NOT NULL,
	`secret` varchar(255) NOT NULL,
	`eventTypes` varchar(512) NOT NULL DEFAULT 'visitor.*,event.*',
	`enabled` boolean NOT NULL DEFAULT true,
	`lastDeliveryAt` timestamp,
	`lastStatus` int,
	`failureCount` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `webhook_endpoints_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `insights_generated_idx` ON `insights` (`generatedAt`);--> statement-breakpoint
CREATE INDEX `webhook_deliveries_status_idx` ON `webhook_deliveries` (`status`,`nextAttemptAt`);--> statement-breakpoint
CREATE INDEX `webhook_endpoints_enabled_idx` ON `webhook_endpoints` (`enabled`);