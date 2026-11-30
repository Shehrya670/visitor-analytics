ALTER TABLE `sessions` ADD `siteId` int;--> statement-breakpoint
ALTER TABLE `sessions` ADD `channel` varchar(32) DEFAULT 'Direct' NOT NULL;--> statement-breakpoint
CREATE INDEX `events_session_idx` ON `events` (`sessionId`);--> statement-breakpoint
CREATE INDEX `events_visitor_idx` ON `events` (`visitorId`);--> statement-breakpoint
CREATE INDEX `page_views_session_idx` ON `page_views` (`sessionId`);--> statement-breakpoint
CREATE INDEX `page_views_visitor_idx` ON `page_views` (`visitorId`);--> statement-breakpoint
CREATE INDEX `sessions_started_idx` ON `sessions` (`startedAt`);--> statement-breakpoint
CREATE INDEX `sessions_site_idx` ON `sessions` (`siteId`);--> statement-breakpoint
CREATE INDEX `visitors_first_seen_idx` ON `visitors` (`firstSeenAt`);