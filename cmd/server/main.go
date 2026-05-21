package main

import (
	"log"
	"net/http"
	"os"

	"github.com/tannerr/hypermarks/internal/api"
	"github.com/tannerr/hypermarks/internal/db"
)

func main() {
	// Initialize database
	database, err := db.New()
	if err != nil {
		log.Fatalf("Failed to connect to database: %v", err)
	}
	defer database.Close()

	// Run migrations
	if err := db.Migrate(database); err != nil {
		log.Fatalf("Failed to run migrations: %v", err)
	}

	// Setup router
	router := api.NewRouter(database)

	// Get port from env or default
	port := os.Getenv("PORT")
	if port == "" {
		port = "8787"
	}

	log.Printf("hypermarks server starting on port %s", port)
	log.Fatal(http.ListenAndServe(":"+port, router))
}
