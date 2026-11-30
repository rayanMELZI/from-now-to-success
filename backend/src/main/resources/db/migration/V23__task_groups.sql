-- Task groups: a named bundle of tasks that belong to the same problem
-- ("move flat", "fix the car"), so everything to do about it is in one place.
-- Unlike tags a task sits in one group at most. Deleting a group only takes
-- its tasks out of it.
CREATE TABLE task_groups (
    id         BIGSERIAL   PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- Encrypted free text, like task titles.
    name       TEXT        NOT NULL,
    -- Optional encrypted note: what the problem is about.
    note       TEXT,
    -- One of the app's palette names ("red", "sky"…), like tags.
    color      VARCHAR(16) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_task_groups_user ON task_groups (user_id);

ALTER TABLE tasks
    ADD COLUMN group_id BIGINT REFERENCES task_groups (id) ON DELETE SET NULL;

CREATE INDEX idx_tasks_group ON tasks (group_id);
