package db

import (
	"fmt"
)

func Migrate(db *DB) error {
	sql := `CREATE TABLE IF NOT EXISTS users (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		email TEXT UNIQUE NOT NULL,
		password_hash TEXT NOT NULL,
		created_at TIMESTAMPTZ DEFAULT NOW(),
		updated_at TIMESTAMPTZ DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS folders (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		user_id UUID REFERENCES users(id) ON DELETE CASCADE,
		parent_id UUID REFERENCES folders(id) ON DELETE CASCADE,
		name TEXT NOT NULL,
		position INTEGER DEFAULT 0,
		created_at TIMESTAMPTZ DEFAULT NOW(),
		updated_at TIMESTAMPTZ DEFAULT NOW(),
		deleted_at TIMESTAMPTZ,
		modified_at TIMESTAMPTZ DEFAULT NOW()
	);

	CREATE TABLE IF NOT EXISTS bookmarks (
		id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
		user_id UUID REFERENCES users(id) ON DELETE CASCADE,
		folder_id UUID REFERENCES folders(id) ON DELETE SET NULL,
		url TEXT NOT NULL,
		title TEXT NOT NULL,
		description TEXT,
		favicon_url TEXT,
		tags TEXT[],
		created_at TIMESTAMPTZ DEFAULT NOW(),
		updated_at TIMESTAMPTZ DEFAULT NOW(),
		deleted_at TIMESTAMPTZ,
		modified_at TIMESTAMPTZ DEFAULT NOW()
	);

	CREATE INDEX IF NOT EXISTS idx_folders_user ON folders(user_id) WHERE deleted_at IS NULL;
	CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id) WHERE deleted_at IS NULL;
	CREATE INDEX IF NOT EXISTS idx_folders_modified ON folders(user_id, modified_at);
	CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON bookmarks(user_id) WHERE deleted_at IS NULL;
	CREATE INDEX IF NOT EXISTS idx_bookmarks_folder ON bookmarks(folder_id) WHERE deleted_at IS NULL;
	CREATE INDEX IF NOT EXISTS idx_bookmarks_modified ON bookmarks(user_id, modified_at);

	CREATE OR REPLACE FUNCTION update_modified_at()
	RETURNS TRIGGER AS $$
	BEGIN
		NEW.modified_at = NOW();
		RETURN NEW;
	END;
	$$ LANGUAGE plpgsql;

	DROP TRIGGER IF EXISTS bookmarks_modified_at ON bookmarks;
	CREATE TRIGGER bookmarks_modified_at
		BEFORE UPDATE ON bookmarks
		FOR EACH ROW
		EXECUTE FUNCTION update_modified_at();

	DROP TRIGGER IF EXISTS folders_modified_at ON folders;
	CREATE TRIGGER folders_modified_at
		BEFORE UPDATE ON folders
		FOR EACH ROW
		EXECUTE FUNCTION update_modified_at();`

	return executeMigration(db, sql)
}

func executeMigration(db *DB, sql string) error {
	_, err := db.Conn.Exec(sql)
	if err != nil {
		return fmt.Errorf("failed to execute migration: %w", err)
	}
	return nil
}
