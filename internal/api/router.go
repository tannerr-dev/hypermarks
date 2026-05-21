package api

import (
	"encoding/json"
	"net/http"
	"strings"

	"github.com/tannerr/hypermarks/internal/auth"
	"github.com/tannerr/hypermarks/internal/db"
)

type Handler struct {
	DB *db.DB
}

func NewRouter(database *db.DB) http.Handler {
	h := &Handler{DB: database}

	mux := http.NewServeMux()

	// Static files
	fs := http.FileServer(http.Dir("web"))
	mux.Handle("/", fs)

	// API routes
	mux.HandleFunc("/api/v1/auth/register", h.Register)
	mux.HandleFunc("/api/v1/auth/login", h.Login)
	mux.HandleFunc("/api/v1/auth/me", h.WithAuth(h.GetMe))

	mux.HandleFunc("/api/v1/bookmarks", h.WithAuth(h.HandleBookmarks))
	mux.HandleFunc("/api/v1/bookmarks/", h.WithAuth(h.HandleBookmark))

	mux.HandleFunc("/api/v1/folders", h.WithAuth(h.HandleFolders))
	mux.HandleFunc("/api/v1/folders/", h.WithAuth(h.HandleFolder))

	mux.HandleFunc("/api/v1/sync", h.WithAuth(h.HandleSync))

	// CORS middleware
	return corsMiddleware(mux)
}

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")

		if r.Method == "OPTIONS" {
			w.WriteHeader(http.StatusOK)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (h *Handler) WithAuth(next func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := r.Header.Get("Authorization")
		if authHeader == "" {
			http.Error(w, `{"error":"missing authorization header"}`, http.StatusUnauthorized)
			return
		}

		parts := strings.Split(authHeader, " ")
		if len(parts) != 2 || parts[0] != "Bearer" {
			http.Error(w, `{"error":"invalid authorization header"}`, http.StatusUnauthorized)
			return
		}

		claims, err := auth.ValidateToken(parts[1])
		if err != nil {
			http.Error(w, `{"error":"invalid token"}`, http.StatusUnauthorized)
			return
		}

		next(w, r, claims.UserID)
	}
}

func respondJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(data)
}
