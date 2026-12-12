CREATE TABLE IF NOT EXISTS scores (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    score INTEGER NOT NULL CHECK (score BETWEEN 1 AND 50000),
    cleared INTEGER NOT NULL CHECK (cleared BETWEEN 0 AND 5),
    submitted_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS scores_rank ON scores (score DESC, cleared DESC, submitted_at ASC, id ASC);
