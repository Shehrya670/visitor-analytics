-- Visitor Signal seed data (safe to run more than once in a fresh environment)
INSERT INTO tracking_sites (siteKey, name, domain)
VALUES ('site_demo_8f3c2a', 'Northstar Properties', 'northstarproperties.com')
ON DUPLICATE KEY UPDATE name = VALUES(name), domain = VALUES(domain);

INSERT IGNORE INTO visitors (anonymousId, name, email, company, firstSeenAt, lastSeenAt, totalSessions, totalPageViews, totalEvents)
VALUES
  ('v_8f3c2a', 'Avery Morgan', 'avery@northstarholdings.com', 'Northstar Holdings', NOW() - INTERVAL 17 HOUR, NOW() - INTERVAL 5 MINUTE, 4, 18, 42),
  ('v_31a9e4', 'Jordan Lee', 'jordan.lee@gmail.com', NULL, NOW() - INTERVAL 24 MINUTE, NOW() - INTERVAL 24 MINUTE, 1, 6, 12),
  ('v_b1e7d0', 'Priya Shah', 'priya@harborview.co', 'Harborview Capital', NOW() - INTERVAL 42 HOUR, NOW() - INTERVAL 2 HOUR, 7, 31, 68);

INSERT IGNORE INTO sessions (visitorId, sessionKey, startedAt, endedAt, durationSeconds, pageViews, events, entryPage, exitPage, deviceType, browser, os, country, city, landingReferrer, isActive)
SELECT id, 'sess_seed_avery', NOW() - INTERVAL 5 MINUTE, NULL, 412, 6, 12, '/', '/contact', 'Desktop', 'Chrome', 'macOS', 'US', 'Austin', 'google.com', true
FROM visitors WHERE anonymousId = 'v_8f3c2a';

INSERT IGNORE INTO sessions (visitorId, sessionKey, startedAt, endedAt, durationSeconds, pageViews, events, entryPage, exitPage, deviceType, browser, os, country, city, landingReferrer, isActive)
SELECT id, 'sess_seed_jordan', NOW() - INTERVAL 24 MINUTE, NOW() - INTERVAL 18 MINUTE, 288, 4, 8, '/pricing', '/properties', 'Mobile', 'Safari', 'iOS', 'US', 'Denver', 'instagram.com', false
FROM visitors WHERE anonymousId = 'v_31a9e4';

INSERT INTO page_views (sessionId, visitorId, url, path, title, referrer, durationSeconds, scrollDepth, isEntry, isExit)
SELECT s.id, s.visitorId, 'https://northstarproperties.com/properties', '/properties', 'Properties', 'https://google.com', 168, 82, true, false
FROM sessions s WHERE s.sessionKey = 'sess_seed_avery'
  AND NOT EXISTS (SELECT 1 FROM page_views p WHERE p.sessionId = s.id AND p.path = '/properties');

INSERT INTO events (sessionId, visitorId, name, category, path, properties)
SELECT s.id, s.visitorId, 'schedule_demo', 'conversion', '/contact', '{"source":"seed","propertyType":"multifamily"}'
FROM sessions s WHERE s.sessionKey = 'sess_seed_avery'
  AND NOT EXISTS (SELECT 1 FROM events e WHERE e.sessionId = s.id AND e.name = 'schedule_demo');
