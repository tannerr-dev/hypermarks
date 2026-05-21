package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"time"

	"github.com/lib/pq"
	"github.com/tannerr/hypermarks/internal/models"
)

func (h *Handler) HandleBookmarks(w http.ResponseWriter, r *http.Request, userID string) {
	switch r.Method {
	case http.MethodGet:
		h.listBookmarks(w, r, userID)
	case http.MethodPost:
		h.createBookmark(w, r, userID)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h *Handler) HandleBookmark(w http.ResponseWriter, r *http.Request, userID string) {
	// Extract ID from path /api/v1/bookmarks/{id}
	id := r.URL.Path[len("/api/v1/bookmarks/"):]

	switch r.Method {
	case http.MethodGet:
		h.getBookmark(w, r, userID, id)
	case http.MethodPut:
		h.updateBookmark(w, r, userID, id)
	case http.MethodDelete:
		h.deleteBookmark(w, r, userID, id)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h *Handler) listBookmarks(w http.ResponseWriter, r *http.Request, userID string) {
	folderID := r.URL.Query().Get("folder_id")

	var rows *sql.Rows
	var err error

	if folderID != "" {
		rows, err = h.DB.Conn.Query(
			"SELECT id, folder_id, url, title, description, favicon_url, tags, created_at, modified_at FROM bookmarks WHERE user_id = $1 AND folder_id = $2 AND deleted_at IS NULL ORDER BY created_at DESC",
			userID, folderID,
		)
	} else {
		rows, err = h.DB.Conn.Query(
			"SELECT id, folder_id, url, title, description, favicon_url, tags, created_at, modified_at FROM bookmarks WHERE user_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC",
			userID,
		)
	}

	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to query bookmarks"})
		return
	}
	defer rows.Close()

	var bookmarks []models.Bookmark
	for rows.Next() {
		var b models.Bookmark
		var folderID sql.NullString
		var desc sql.NullString
		var favicon sql.NullString

		err := rows.Scan(&b.ID, &folderID, &b.URL, &b.Title, &desc, &favicon, pq.Array(&b.Tags), &b.CreatedAt, &b.ModifiedAt)
		if err != nil {
			continue
		}

		b.FolderID = folderID
		b.Description = desc
		b.FaviconURL = favicon
		b.UserID = userID
		bookmarks = append(bookmarks, b)
	}

	respondJSON(w, http.StatusOK, bookmarks)
}

func (h *Handler) getBookmark(w http.ResponseWriter, r *http.Request, userID, id string) {
	var b models.Bookmark
	var folderID sql.NullString
	var desc sql.NullString
	var favicon sql.NullString

	err := h.DB.Conn.QueryRow(
		"SELECT id, folder_id, url, title, description, favicon_url, tags, created_at, modified_at FROM bookmarks WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
		id, userID,
	).Scan(&b.ID, &folderID, &b.URL, &b.Title, &desc, &favicon, pq.Array(&b.Tags), &b.CreatedAt, &b.ModifiedAt)

	if err == sql.ErrNoRows {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "bookmark not found"})
		return
	}
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to get bookmark"})
		return
	}

	b.FolderID = folderID
	b.Description = desc
	b.FaviconURL = favicon
	b.UserID = userID

	respondJSON(w, http.StatusOK, b)
}

func (h *Handler) createBookmark(w http.ResponseWriter, r *http.Request, userID string) {
	var req struct {
		URL         string   `json:"url"`
		Title       string   `json:"title"`
		Description string   `json:"description"`
		FaviconURL  string   `json:"favicon_url"`
		FolderID    string   `json:"folder_id"`
		Tags        []string `json:"tags"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	// Set defaults
	if req.Title == "" {
		req.Title = req.URL
	}
	if req.Tags == nil {
		req.Tags = []string{}
	}

	var folderID interface{}
	if req.FolderID != "" {
		folderID = req.FolderID
	} else {
		folderID = nil
	}

	var id string
	err := h.DB.Conn.QueryRow(
		"INSERT INTO bookmarks (user_id, folder_id, url, title, description, favicon_url, tags) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id",
		userID, folderID, req.URL, req.Title, req.Description, req.FaviconURL, pq.Array(req.Tags),
	).Scan(&id)

	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to create bookmark"})
		return
	}

	// Fetch the created bookmark
	h.getBookmark(w, r, userID, id)
}

func (h *Handler) updateBookmark(w http.ResponseWriter, r *http.Request, userID, id string) {
	var req struct {
		URL         string   `json:"url"`
		Title       string   `json:"title"`
		Description string   `json:"description"`
		FaviconURL  string   `json:"favicon_url"`
		FolderID    string   `json:"folder_id"`
		Tags        []string `json:"tags"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	// Build update query
	query := "UPDATE bookmarks SET updated_at = NOW()"
	args := []interface{}{}
	argCount := 0

	if req.URL != "" {
		argCount++
		query += ", url = $" + string(rune('0'+argCount))
		args = append(args, req.URL)
	}
	if req.Title != "" {
		argCount++
		query += ", title = $" + string(rune('0'+argCount))
		args = append(args, req.Title)
	}
	if req.Description != "" {
		argCount++
		query += ", description = $" + string(rune('0'+argCount))
		args = append(args, req.Description)
	}
	if req.FaviconURL != "" {
		argCount++
		query += ", favicon_url = $" + string(rune('0'+argCount))
		args = append(args, req.FaviconURL)
	}
	if req.Tags != nil {
		argCount++
		query += ", tags = $" + string(rune('0'+argCount))
		args = append(args, pq.Array(req.Tags))
	}

	argCount++
	query += ", folder_id = $" + string(rune('0'+argCount))
	if req.FolderID != "" {
		args = append(args, req.FolderID)
	} else {
		args = append(args, nil)
	}

	argCount++
	query += " WHERE id = $" + string(rune('0'+argCount)) + " AND user_id = $" + string(rune('0'+argCount+1))
	args = append(args, id, userID)

	result, err := h.DB.Conn.Exec(query, args...)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update bookmark"})
		return
	}

	rows, _ := result.RowsAffected()
	if rows == 0 {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "bookmark not found"})
		return
	}

	h.getBookmark(w, r, userID, id)
}

func (h *Handler) deleteBookmark(w http.ResponseWriter, r *http.Request, userID, id string) {
	result, err := h.DB.Conn.Exec(
		"UPDATE bookmarks SET deleted_at = $1 WHERE id = $2 AND user_id = $3",
		time.Now(), id, userID,
	)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to delete bookmark"})
		return
	}

	rows, _ := result.RowsAffected()
	if rows == 0 {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "bookmark not found"})
		return
	}

	respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}
