package api

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"time"

	"github.com/tannerr/hypermarks/internal/models"
)

func (h *Handler) HandleFolders(w http.ResponseWriter, r *http.Request, userID string) {
	switch r.Method {
	case http.MethodGet:
		h.listFolders(w, r, userID)
	case http.MethodPost:
		h.createFolder(w, r, userID)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h *Handler) HandleFolder(w http.ResponseWriter, r *http.Request, userID string) {
	id := r.URL.Path[len("/api/v1/folders/"):]

	switch r.Method {
	case http.MethodGet:
		h.getFolder(w, r, userID, id)
	case http.MethodPut:
		h.updateFolder(w, r, userID, id)
	case http.MethodDelete:
		h.deleteFolder(w, r, userID, id)
	default:
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
	}
}

func (h *Handler) listFolders(w http.ResponseWriter, r *http.Request, userID string) {
	rows, err := h.DB.Conn.Query(
		"SELECT id, parent_id, name, position, created_at, modified_at FROM folders WHERE user_id = $1 AND deleted_at IS NULL ORDER BY position, name",
		userID,
	)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to query folders"})
		return
	}
	defer rows.Close()

	var folders []models.Folder
	for rows.Next() {
		var f models.Folder
		var parentID sql.NullString

		err := rows.Scan(&f.ID, &parentID, &f.Name, &f.Position, &f.CreatedAt, &f.ModifiedAt)
		if err != nil {
			continue
		}

		f.ParentID = parentID
		f.UserID = userID
		folders = append(folders, f)
	}

	respondJSON(w, http.StatusOK, folders)
}

func (h *Handler) getFolder(w http.ResponseWriter, r *http.Request, userID, id string) {
	var f models.Folder
	var parentID sql.NullString

	err := h.DB.Conn.QueryRow(
		"SELECT id, parent_id, name, position, created_at, modified_at FROM folders WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL",
		id, userID,
	).Scan(&f.ID, &parentID, &f.Name, &f.Position, &f.CreatedAt, &f.ModifiedAt)

	if err == sql.ErrNoRows {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "folder not found"})
		return
	}
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to get folder"})
		return
	}

	f.ParentID = parentID
	f.UserID = userID

	respondJSON(w, http.StatusOK, f)
}

func (h *Handler) createFolder(w http.ResponseWriter, r *http.Request, userID string) {
	var req struct {
		Name     string `json:"name"`
		ParentID string `json:"parent_id"`
		Position int    `json:"position"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	if req.Name == "" {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "name is required"})
		return
	}

	var parentID interface{}
	if req.ParentID != "" {
		parentID = req.ParentID
	} else {
		parentID = nil
	}

	var id string
	err := h.DB.Conn.QueryRow(
		"INSERT INTO folders (user_id, parent_id, name, position) VALUES ($1, $2, $3, $4) RETURNING id",
		userID, parentID, req.Name, req.Position,
	).Scan(&id)

	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to create folder"})
		return
	}

	h.getFolder(w, r, userID, id)
}

func (h *Handler) updateFolder(w http.ResponseWriter, r *http.Request, userID, id string) {
	var req struct {
		Name     string `json:"name"`
		ParentID string `json:"parent_id"`
		Position int    `json:"position"`
	}

	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		respondJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid request"})
		return
	}

	query := "UPDATE folders SET updated_at = NOW()"
	args := []interface{}{}
	argCount := 0

	if req.Name != "" {
		argCount++
		query += ", name = $" + string(rune('0'+argCount))
		args = append(args, req.Name)
	}
	if req.ParentID != "" {
		argCount++
		query += ", parent_id = $" + string(rune('0'+argCount))
		args = append(args, req.ParentID)
	} else {
		argCount++
		query += ", parent_id = $" + string(rune('0'+argCount))
		args = append(args, nil)
	}

	argCount++
	query += ", position = $" + string(rune('0'+argCount))
	args = append(args, req.Position)

	argCount++
	query += " WHERE id = $" + string(rune('0'+argCount)) + " AND user_id = $" + string(rune('0'+argCount+1))
	args = append(args, id, userID)

	result, err := h.DB.Conn.Exec(query, args...)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to update folder"})
		return
	}

	rows, _ := result.RowsAffected()
	if rows == 0 {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "folder not found"})
		return
	}

	h.getFolder(w, r, userID, id)
}

func (h *Handler) deleteFolder(w http.ResponseWriter, r *http.Request, userID, id string) {
	// Soft delete the folder and all bookmarks in it
	tx, err := h.DB.Conn.Begin()
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to start transaction"})
		return
	}
	defer tx.Rollback()

	now := time.Now()

	// Delete bookmarks in folder
	_, err = tx.Exec("UPDATE bookmarks SET deleted_at = $1 WHERE folder_id = $2 AND user_id = $3", now, id, userID)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to delete bookmarks"})
		return
	}

	// Delete folder
	result, err := tx.Exec("UPDATE folders SET deleted_at = $1 WHERE id = $2 AND user_id = $3", now, id, userID)
	if err != nil {
		respondJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to delete folder"})
		return
	}

	rows, _ := result.RowsAffected()
	if rows == 0 {
		respondJSON(w, http.StatusNotFound, map[string]string{"error": "folder not found"})
		return
	}

	tx.Commit()
	respondJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}
