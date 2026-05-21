package models

import (
	"database/sql"
	"encoding/json"
	"time"
)

type User struct {
	ID           string    `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type Folder struct {
	ID         string         `json:"id"`
	UserID     string         `json:"user_id"`
	ParentID   sql.NullString `json:"parent_id,omitempty"`
	Name       string         `json:"name"`
	Position   int            `json:"position"`
	CreatedAt  time.Time      `json:"created_at"`
	UpdatedAt  time.Time      `json:"updated_at"`
	DeletedAt  sql.NullTime   `json:"deleted_at,omitempty"`
	ModifiedAt time.Time      `json:"modified_at"`
}

type Bookmark struct {
	ID          string         `json:"id"`
	UserID      string         `json:"user_id"`
	FolderID    sql.NullString `json:"folder_id,omitempty"`
	URL         string         `json:"url"`
	Title       string         `json:"title"`
	Description sql.NullString `json:"description,omitempty"`
	FaviconURL  sql.NullString `json:"favicon_url,omitempty"`
	Tags        []string       `json:"tags"`
	CreatedAt   time.Time      `json:"created_at"`
	UpdatedAt   time.Time      `json:"updated_at"`
	DeletedAt   sql.NullTime   `json:"deleted_at,omitempty"`
	ModifiedAt  time.Time      `json:"modified_at"`
}

type Change struct {
	Type      string          `json:"type"`
	ID        string          `json:"id"`
	Action    string          `json:"action"` // create, update, delete
	Data      json.RawMessage `json:"data"`
	Timestamp time.Time       `json:"timestamp"`
}
