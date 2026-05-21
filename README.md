# hypermarks
#personalproject

https://hypermarks.net

---

My goal for this is to make a cross platform bookmark manager. 
First, I will build a parser that can read, and write bookmark html.
Then, I will save to a database and add functionality to create folders, add tags and reorganize the bookmarks.
I might try to make this a browser extension as well but for now it will be a copy pasta website.


A local-first, cross-platform bookmark manager with cloud sync.

## Features

- 📱 **Works Everywhere**: Web app (PWA), browser extensions (Chrome/Firefox)
- 💾 **Local-First**: Your data lives on your device, works offline
- ☁️ **Cloud Sync**: Automatic sync across all your devices
- 🔍 **Fast Search**: Instantly find your bookmarks
- 📂 **Organize**: Folders and tags for your bookmarks
- 🔐 **Private**: Your data, your control

## Quick Start

### Prerequisites

- Go 1.25+
- PostgreSQL 14+
- Node.js (for extension development only)

### Development Setup

```bash
# Clone the repository
git clone https://github.com/tannerr/hypermarks
cd hypermarks

# Start PostgreSQL
make db-up

# Install dependencies
make deps

# Run the server
make run
```

The server will start on `http://localhost:8787`

### Browser Extension

1. Open Chrome/Edge and go to `chrome://extensions`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select the `extension/chrome` folder

For Firefox:
1. Go to `about:debugging`
2. Click "This Firefox"
3. Click "Load Temporary Add-on"
4. Select `extension/firefox/manifest.json`

## Architecture

### Tech Stack

- **Backend**: Go + PostgreSQL
- **Frontend**: Vanilla JavaScript (no frameworks)
- **Storage**: IndexedDB (client), PostgreSQL (server)
- **Sync**: Custom delta-sync engine

### Data Flow

```
┌──────────────┐      ┌──────────────┐      ┌──────────────┐
│   Browser    │◄────►│   Go API     │◄────►│  PostgreSQL  │
│  Extension   │      │   Server     │      │   Database   │
└──────────────┘      └──────────────┘      └──────────────┘
        │
        │ POST /bookmarks
        ▼
┌──────────────┐
│     PWA      │
│  (IndexedDB) │
└──────────────┘
```

## API Endpoints

### Auth
- `POST /api/v1/auth/register` - Create account
- `POST /api/v1/auth/login` - Sign in
- `GET /api/v1/auth/me` - Get current user

### Bookmarks
- `GET /api/v1/bookmarks` - List bookmarks
- `POST /api/v1/bookmarks` - Create bookmark
- `PUT /api/v1/bookmarks/:id` - Update bookmark
- `DELETE /api/v1/bookmarks/:id` - Delete bookmark

### Folders
- `GET /api/v1/folders` - List folders
- `POST /api/v1/folders` - Create folder
- `PUT /api/v1/folders/:id` - Update folder
- `DELETE /api/v1/folders/:id` - Delete folder

### Sync
- `POST /api/v1/sync` - Push changes
- `GET /api/v1/sync?since=...` - Pull changes

## Deployment

### Self-Hosted

```bash
# Build binary
make build

# Set environment variables
export DATABASE_URL="postgres://user:pass@localhost/hypermarks"
export PORT="8787"

# Run
./bin/hypermarks
```

### Docker

```bash
docker build -t hypermarks .
docker run -p 8787:8787 hypermarks
```

## License

MIT
