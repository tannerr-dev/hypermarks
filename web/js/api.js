// API client for hypermarks backend
const API_BASE = '';  // Same origin

class APIClient {
    constructor() {
        this.token = null;
    }

    setToken(token) {
        this.token = token;
    }

    getHeaders() {
        const headers = {
            'Content-Type': 'application/json'
        };
        if (this.token) {
            headers['Authorization'] = `Bearer ${this.token}`;
        }
        return headers;
    }

    async request(endpoint, options = {}) {
        const url = `${API_BASE}${endpoint}`;
        const response = await fetch(url, {
            ...options,
            headers: {
                ...this.getHeaders(),
                ...options.headers
            }
        });

        if (!response.ok) {
            const error = await response.json().catch(() => ({ error: 'Unknown error' }));
            throw new Error(error.error || `HTTP ${response.status}`);
        }

        return response.json();
    }

    // Auth
    async register(email, password) {
        return this.request('/api/v1/auth/register', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
    }

    async login(email, password) {
        return this.request('/api/v1/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
    }

    async getMe() {
        return this.request('/api/v1/auth/me');
    }

    // Bookmarks
    async getBookmarks(folderId = null) {
        const query = folderId ? `?folder_id=${folderId}` : '';
        return this.request(`/api/v1/bookmarks${query}`);
    }

    async createBookmark(data) {
        return this.request('/api/v1/bookmarks', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }

    async updateBookmark(id, data) {
        return this.request(`/api/v1/bookmarks/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    async deleteBookmark(id) {
        return this.request(`/api/v1/bookmarks/${id}`, {
            method: 'DELETE'
        });
    }

    // Folders
    async getFolders() {
        return this.request('/api/v1/folders');
    }

    async createFolder(data) {
        return this.request('/api/v1/folders', {
            method: 'POST',
            body: JSON.stringify(data)
        });
    }

    async updateFolder(id, data) {
        return this.request(`/api/v1/folders/${id}`, {
            method: 'PUT',
            body: JSON.stringify(data)
        });
    }

    async deleteFolder(id) {
        return this.request(`/api/v1/folders/${id}`, {
            method: 'DELETE'
        });
    }

    // Sync
    async pushChanges(changes) {
        return this.request('/api/v1/sync', {
            method: 'POST',
            body: JSON.stringify({ changes })
        });
    }

    async pullChanges(since = null) {
        const query = since ? `?since=${encodeURIComponent(since)}` : '';
        return this.request(`/api/v1/sync${query}`);
    }
}

// Global instance
const api = new APIClient();
