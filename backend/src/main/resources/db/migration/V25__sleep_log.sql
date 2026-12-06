-- Sleep log: an opt-in page where each morning gets one line — when the
-- lights went out, when you got up — so the app can read your body clock
-- from it and tell how hard an earlier wake-up will be. Hidden until the
-- user turns it on, like the daily plan and tasks.
ALTER TABLE users
    ADD COLUMN sleep_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    -- Sleep the user needs a night, in minutes (adults: 7 to 9 hours).
    ADD COLUMN sleep_need_minutes INT NOT NULL DEFAULT 480,
    -- The wake-up time aimed for, in minutes after midnight; null for none.
    ADD COLUMN sleep_target_wake INT,
    -- The first morning that wake-up time applies to.
    ADD COLUMN sleep_target_from DATE;

CREATE TABLE sleep_entries (
    id           BIGSERIAL   PRIMARY KEY,
    user_id      BIGINT      NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The morning the night ended on: a night is filed under its wake-up day.
    wake_date    DATE        NOT NULL,
    -- Local clock times, minutes after midnight. A bedtime later than the
    -- wake-up time was on the evening before.
    bed_minute   INT         NOT NULL CHECK (bed_minute BETWEEN 0 AND 1439),
    wake_minute  INT         NOT NULL CHECK (wake_minute BETWEEN 0 AND 1439),
    -- How rested you felt, 1 (wrecked) to 5 (great); null when not said.
    quality      SMALLINT    CHECK (quality BETWEEN 1 AND 5),
    -- Woken by an alarm rather than on your own.
    alarm        BOOLEAN     NOT NULL DEFAULT FALSE,
    -- Encrypted free text, like task titles.
    note         TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, wake_date)
);
