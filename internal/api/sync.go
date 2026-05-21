package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"time"

	"github.com/lib/pq"
	"github.com/tannerr/hypermarks/internal/models"
)

// Change represents a single change for sync
type Change struct {
	Type      string          `json:"type"`
	ID        string          `json:"id"`
	Action    string          `json:"action"`
	Data      json.RawMessage `json:"data"`
	Timestamp time.Time       `json:"timestamp"`
}

// SyncPushRequest is sent from client to push changes
type SyncPushRequest struct {
	Changes []Change `json:"changes"`
}

// SyncPullResponse is sent from server with changes
type SyncPullResponse struct {
	ServerTime time.Time `json:"server_time"`
	Changes    []Change  `json:"changes"`
}

func (h *Handler) HandleSync(w http.ResponseWriter, r *http.Request, userID string) {
	switch r.Method {
	case http.MethodPost:
		h.pushChanges(w, r, userID)
	case http.MethodGet:
		h.pullChanges(w, r, userID)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h *Handler) pushChanges(w http.ResponseWriter, r *http.Request, userID string) {
	var req SyncPushRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	for _, change := range req.Changes {
		switch change.Type {
		case "bookmark":
			h.applyBookmarkChange(userID, change)
		case "folder":
			h.applyFolderChange(userID, change)
		}
	}

	respondJSON(w, http.StatusOK, map[string]string{"status": "synced"})
}

func (h *Handler) applyBookmarkChange(userID string, change Change) {
	switch change.Action {
	case "create":
		var b models.Bookmark
		json.Unmarshal(change.Data, &b)

		h.DB.Conn.Exec(
			"INSERT INTO bookmarks (id, user_id, folder_id, url, title, description, favicon_url, tags, created_at, modified_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT (id) DO UPDATE SET modified_at = EXCLUDED.modified_at WHERE bookmarks.modified_at < EXCLUDED.modified_at",
			change.ID, userID, b.FolderID, b.URL, b.Title, b.Description, b.FaviconURL, pq.Array(b.Tags), change.Timestamp, change.Timestamp,
		)

	case "update":
		var b models.Bookmark
		json.Unmarshal(change.Data, &b)

		h.DB.Conn.Exec(
			"UPDATE bookmarks SET folder_id = $1, url = $2, title = $3, description = $4, favicon_url = $5, tags = $6, modified_at = $7 WHERE id = $8 AND user_id = $9 AND modified_at < $7",
			b.FolderID, b.URL, b.Title, b.Description, b.FaviconURL, pq.Array(b.Tags), change.Timestamp, change.ID, userID,
		)

	case "delete":
		h.DB.Conn.Exec(
			"UPDATE bookmarks SET deleted_at = $1, modified_at = $1 WHERE id = $2 AND user_id = $3 AND (deleted_at IS NULL OR deleted_at > $1)",
			change.Timestamp, change.ID, userID,
		)
	}
}

func (h *Handler) applyFolderChange(userID string, change Change) {
	switch change.Action {
	case "create":
		var f models.Folder
		json.Unmarshal(change.Data, &f)

		h.DB.Conn.Exec(
			"INSERT INTO folders (id, user_id, parent_id, name, position, created_at, modified_at) VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO UPDATE SET modified_at = EXCLUDED.modified_at WHERE folders.modified_at < EXCLUDED.modified_at",
			change.ID, userID, f.ParentID, f.Name, f.Position, change.Timestamp, change.Timestamp,
		)

	case "update":
		var f models.Folder
		json.Unmarshal(change.Data, &f)

		h.DB.Conn.Exec(
			"UPDATE folders SET parent_id = $1, name = $2, position = $3, modified_at = $4 WHERE id = $5 AND user_id = $6 AND modified_at < $4",
			f.ParentID, f.Name, f.Position, change.Timestamp, change.ID, userID,
		)

	case "delete":
		h.DB.Conn.Exec(
			"UPDATE folders SET deleted_at = $1, modified_at = $1 WHERE id = $2 AND user_id = $3 AND (deleted_at IS NULL OR deleted_at > $1)",
			change.Timestamp, change.ID, userID,
		)
	}
}

func (h *Handler) pullChanges(w http.ResponseWriter, r *http.Request, userID string) {
	sinceStr := r.URL.Query().Get("since")

	var since time.Time
	if sinceStr != "" {
		since, _ = time.Parse(time.RFC3339, sinceStr)
	}

	var changes []Change

	// Get bookmark changes
	bookmarkRows, err := h.DB.Conn.Query(
		`SELECT id, folder_id, url, title, description, favicon_url, tags, modified_at, deleted_at 
		 FROM bookmarks 
		 WHERE user_id = $1 AND modified_at > $2`,
		userID, since,
	)
	if err == nil {
		defer bookmarkRows.Close()

		for bookmarkRows.Next() {
			var b models.Bookmark
			var folderID sql.NullString
			var desc sql.NullString
			var favicon sql.NullString
			var deletedAt sql.NullTime

			err := bookmarkRows.Scan(&b.ID, &folderID, &b.URL, &b.Title, &desc, &favicon, pq.Array(&b.Tags), &b.ModifiedAt, &deletedAt)
			if err != nil {
				continue
			}

			b.FolderID = folderID
			b.Description = desc
			b.FaviconURL = favicon

			action := "update"
			if deletedAt.Valid {
				action = "delete"
			} else if b.CreatedAt.Equal(b.ModifiedAt) || b.CreatedAt.After(since) {
				action = "create"
			}

			data, _ := json.Marshal(b)
			changes = append(changes, Change{
				Type:      "bookmark",
				ID:        b.ID,
				Action:    action,
				Data:      data,
				Timestamp: b.ModifiedAt,
			})
		}
	}

	// Get folder changes
	folderRows, err := h.DB.Conn.Query(
		`SELECT id, parent_id, name, position, modified_at, deleted_at 
		 FROM folders 
		 WHERE user_id = $1 AND modified_at > $2`,
		userID, since,
	)
	if err == nil {
		defer folderRows.Close()

		for folderRows.Next() {
			var f models.Folder
			var parentID sql.NullString
			var deletedAt sql.NullTime

			err := folderRows.Scan(&f.ID, &parentID, &f.Name, &f.Position, &f.ModifiedAt, &deletedAt)
			if err != nil {
				continue
			}

			f.ParentID = parentID

			action := "update"
			if deletedAt.Valid {
				action = "delete"
			} else if f.CreatedAt.Equal(f.ModifiedAt) || f.CreatedAt.After(since) {
				action = "create"
			}

			data, _ := json.Marshal(f)
			changes = append(changes, Change{
				Type:      "folder",
				ID:        f.ID,
				Action:    action,
				Data:      data,
				Timestamp: f.ModifiedAt,
			})
		}
	}

	respondJSON(w, http.StatusOK, SyncPullResponse{
		ServerTime: time.Now().UTC(),
		Changes:    changes,
	})
}
