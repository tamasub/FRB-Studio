CREATE VIEW IF NOT EXISTS ga_access_history AS
SELECT s.id AS snapshot_id,
       date(s.fetched_at, '+9 hours') AS snapshot_date,
       count(d.snapshot_id) AS record_count,
       coalesce(sum(d.screenPageViews),0) AS views,
       coalesce(sum(d.userEngagementDuration),0)/3600.0 AS eng_hours
FROM ga_access_snapshot AS s
LEFT JOIN ga_access_detail AS d ON d.snapshot_id=s.id
GROUP BY s.id, s.fetched_at;
