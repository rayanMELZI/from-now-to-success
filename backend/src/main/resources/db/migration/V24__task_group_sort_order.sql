-- Task groups get a user-chosen order, like habits.
ALTER TABLE task_groups
    ADD COLUMN sort_order INT NOT NULL DEFAULT 0;

-- Seed it with the creation order each user already sees.
UPDATE task_groups g
SET sort_order = ranked.rn
FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY id) AS rn FROM task_groups) ranked
WHERE g.id = ranked.id;
