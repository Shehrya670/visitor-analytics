CREATE TABLE `events` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`visitorId` int NOT NULL,
	`name` varchar(160) NOT NULL,
	`category` varchar(80) NOT NULL DEFAULT 'custom',
	`path` varchar(512),
	`properties` text,
	`occurredAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `events_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `page_views` (
	`id` int AUTO_INCREMENT NOT NULL,
	`sessionId` int NOT NULL,
	`visitorId` int NOT NULL,
	`url` varchar(1024) NOT NULL,
	`path` varchar(512) NOT NULL,
	`title` varchar(255),
	`referrer` varchar(1024),
	`viewedAt` timestamp NOT NULL DEFAULT (now()),
	`durationSeconds` int NOT NULL DEFAULT 0,
	`scrollDepth` int NOT NULL DEFAULT 0,
	`isEntry` boolean NOT NULL DEFAULT false,
	`isExit` boolean NOT NULL DEFAULT false,
	CONSTRAINT `page_views_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`visitorId` int NOT NULL,
	`sessionKey` varchar(160) NOT NULL,
	`startedAt` timestamp NOT NULL DEFAULT (now()),
	`endedAt` timestamp,
	`durationSeconds` int NOT NULL DEFAULT 0,
	`pageViews` int NOT NULL DEFAULT 0,
	`events` int NOT NULL DEFAULT 0,
	`entryPage` varchar(512),
	`exitPage` varchar(512),
	`deviceType` varchar(64),
	`browser` varchar(80),
	`os` varchar(80),
	`country` varchar(80),
	`city` varchar(120),
	`landingReferrer` varchar(512),
	`isActive` boolean NOT NULL DEFAULT true,
	CONSTRAINT `sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `sessions_sessionKey_unique` UNIQUE(`sessionKey`)
);
--> statement-breakpoint
CREATE TABLE `tracking_sites` (
	`id` int AUTO_INCREMENT NOT NULL,
	`siteKey` varchar(128) NOT NULL,
	`name` varchar(160) NOT NULL,
	`domain` varchar(255),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `tracking_sites_id` PRIMARY KEY(`id`),
	CONSTRAINT `tracking_sites_siteKey_unique` UNIQUE(`siteKey`)
);
--> statement-breakpoint
CREATE TABLE `visitors` (
	`id` int AUTO_INCREMENT NOT NULL,
	`anonymousId` varchar(128) NOT NULL,
	`email` varchar(320),
	`name` varchar(160),
	`company` varchar(160),
	`firstSeenAt` timestamp NOT NULL DEFAULT (now()),
	`lastSeenAt` timestamp NOT NULL DEFAULT (now()),
	`totalSessions` int NOT NULL DEFAULT 0,
	`totalPageViews` int NOT NULL DEFAULT 0,
	`totalEvents` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `visitors_id` PRIMARY KEY(`id`),
	CONSTRAINT `visitors_anonymousId_unique` UNIQUE(`anonymousId`)
);
--> statement-breakpoint
CREATE INDEX `events_occurred_at_idx` ON `events` (`occurredAt`);--> statement-breakpoint
CREATE INDEX `page_views_viewed_at_idx` ON `page_views` (`viewedAt`);--> statement-breakpoint
CREATE INDEX `sessions_visitor_idx` ON `sessions` (`visitorId`);--> statement-breakpoint
CREATE INDEX `tracking_sites_site_key_idx` ON `tracking_sites` (`siteKey`);--> statement-breakpoint
CREATE INDEX `visitors_last_seen_idx` ON `visitors` (`lastSeenAt`);