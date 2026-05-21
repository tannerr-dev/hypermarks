.PHONY: all build run dev clean test db-up db-down migrate

# Default target
all: build

# Build the application
build:
	go build -o bin/hypermarks ./cmd/server

# Run the application (requires postgres)
run: build
	./bin/hypermarks

# Development mode with hot reload (requires air)
dev:
	air

# Clean build artifacts
clean:
	rm -rf bin/

# Run tests
test:
	go test ./...

# Start PostgreSQL
db-up:
	docker-compose up -d

# Stop PostgreSQL
db-down:
	docker-compose down

# Reset database
db-reset:
	docker-compose down -v
	docker-compose up -d

# View logs
logs:
	docker-compose logs -f postgres

# Install dependencies
deps:
	go mod download
	go mod tidy

# Create necessary directories
setup:
	mkdir -p bin data web/icons

# Full setup for new developer
init: setup deps db-up
	@echo "Waiting for postgres to be ready..."
	@sleep 3
	@echo "hypermarks is ready to run!"
	@echo "Run 'make run' to start the server"

# Package extension for distribution
package-extension:
	cd extension/chrome && zip -r ../../hypermarks-chrome.zip .
	cd extension/firefox && zip -r ../../hypermarks-firefox.zip .
