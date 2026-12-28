-- More than one sleep in a night: a nap, or a night broken in two (asleep at
-- 23:00, awake at 2, back to sleep from 4 to 7). The entry keeps its main
-- sleep; the other ones hang off it, in the order they were typed.
CREATE TABLE sleep_extra_sessions (
    entry_id     BIGINT NOT NULL REFERENCES sleep_entries (id) ON DELETE CASCADE,
    position     INT    NOT NULL,
    bed_minute   INT    NOT NULL CHECK (bed_minute BETWEEN 0 AND 1439),
    wake_minute  INT    NOT NULL CHECK (wake_minute BETWEEN 0 AND 1439),
    PRIMARY KEY (entry_id, position)
);
