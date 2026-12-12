-- Visit counts per Bangladesh day, for the admin Insights page.
-- The website's Worker writes every page view and "time on page" report to
-- Cloudflare Workers Analytics Engine (web/worker/events.ts). The hourly
-- sweep reads the totals for yesterday and today from there and stores them
-- here (internal/visits), so the history stays after Cloudflare drops old
-- raw events, and the Insights page reads only this small table.
-- No personal data: only counts per page, source, device and city.
--
-- kind  'total'  key ''        the whole site
--       'page'   key a path    /product/flame-set
--       'source' key a source  google, whatsapp, direct, tag:<src of a shared link>
--       'device' key           phone, tablet, desktop
--       'city'   key           a city name from Cloudflare ('' = unknown)
-- views        page views
-- visitors     browsers whose first page of the day it was (no id kept)
-- visible_ms   time the pages were on screen
-- time_reports how many "time on page" reports that time came from
-- scroll_sum   sum of their deepest scroll % (average = scroll_sum / time_reports)
-- Never edit this file after it has been applied. Make a new migration instead.

-- +goose Up
CREATE TABLE daily_stats (
    day          DATE        NOT NULL,
    kind         TEXT        NOT NULL CHECK (kind IN ('total', 'page', 'source', 'device', 'city')),
    key          TEXT        NOT NULL CHECK (char_length(key) <= 120),
    views        BIGINT      NOT NULL DEFAULT 0 CHECK (views >= 0),
    visitors     BIGINT      NOT NULL DEFAULT 0 CHECK (visitors >= 0),
    visible_ms   BIGINT      NOT NULL DEFAULT 0 CHECK (visible_ms >= 0),
    time_reports BIGINT      NOT NULL DEFAULT 0 CHECK (time_reports >= 0),
    scroll_sum   BIGINT      NOT NULL DEFAULT 0 CHECK (scroll_sum >= 0),
    updated_at   TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (day, kind, key)
);

-- +goose Down
DROP TABLE daily_stats;
