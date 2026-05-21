// IndexedDB wrapper for hypermarks
// No external libraries - native IndexedDB API

const DB_NAME = 'hypermarks';
const DB_VERSION = 1;

class HypermarksDB {
    constructor() {
        this.db = null;
    }

    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Bookmarks store
                if (!db.objectStoreNames.contains('bookmarks')) {
                    const bookmarksStore = db.createObjectStore('bookmarks', { keyPath: 'id' });
                    bookmarksStore.createIndex('folder_id', 'folder_id', { unique: false });
                    bookmarksStore.createIndex('modified_at', 'modified_at', { unique: false });
                    bookmarksStore.createIndex('user_id', 'user_id', { unique: false });
                }

                // Folders store
                if (!db.objectStoreNames.contains('folders')) {
                    const foldersStore = db.createObjectStore('folders', { keyPath: 'id' });
                    foldersStore.createIndex('parent_id', 'parent_id', { unique: false });
                    foldersStore.createIndex('modified_at', 'modified_at', { unique: false });
                    foldersStore.createIndex('user_id', 'user_id', { unique: false });
                }

                // Pending changes queue
                if (!db.objectStoreNames.contains('pending_changes')) {
                    db.createObjectStore('pending_changes', { 
                        keyPath: 'id', 
                        autoIncrement: true 
                    });
                }

                // Sync metadata
                if (!db.objectStoreNames.contains('sync_meta')) {
                    db.createObjectStore('sync_meta', { keyPath: 'key' });
                }

                // Settings
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }
            };
        });
    }

    // Generic get method
    async get(storeName, id) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            const store = transaction.objectStore(storeName);
            const request = store.get(id);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Generic get all method
    async getAll(storeName, indexName = null, query = null) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readonly');
            let source = transaction.objectStore(storeName);
            
            if (indexName) {
                source = source.index(indexName);
            }
            
            const request = query ? source.getAll(query) : source.getAll();

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Generic put method
    async put(storeName, data) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.put(data);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    // Generic delete method
    async delete(storeName, id) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.delete(id);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    // Clear store
    async clear(storeName) {
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction([storeName], 'readwrite');
            const store = transaction.objectStore(storeName);
            const request = store.clear();

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
    }

    // ===== Bookmarks =====
    
    async getBookmark(id) {
        return this.get('bookmarks', id);
    }

    async getAllBookmarks(userId, folderId = null) {
        const all = await this.getAll('bookmarks', 'user_id', userId);
        
        // Filter by folder if specified
        if (folderId !== null) {
            return all.filter(b => b.folder_id === folderId);
        }
        
        // Exclude deleted bookmarks
        return all.filter(b => !b.deleted_at);
    }

    async saveBookmark(bookmark) {
        bookmark.modified_at = new Date().toISOString();
        if (!bookmark.created_at) {
            bookmark.created_at = bookmark.modified_at;
        }
        return this.put('bookmarks', bookmark);
    }

    async deleteBookmark(id) {
        const bookmark = await this.getBookmark(id);
        if (bookmark) {
            bookmark.deleted_at = new Date().toISOString();
            bookmark.modified_at = bookmark.deleted_at;
            await this.put('bookmarks', bookmark);
        }
    }

    async searchBookmarks(userId, query) {
        const all = await this.getAll('bookmarks', 'user_id', userId);
        const lowerQuery = query.toLowerCase();
        
        return all.filter(b => {
            if (b.deleted_at) return false;
            return (
                b.title?.toLowerCase().includes(lowerQuery) ||
                b.url?.toLowerCase().includes(lowerQuery) ||
                b.description?.toLowerCase().includes(lowerQuery) ||
                b.tags?.some(tag => tag.toLowerCase().includes(lowerQuery))
            );
        });
    }

    // ===== Folders =====

    async getFolder(id) {
        return this.get('folders', id);
    }

    async getAllFolders(userId) {
        const all = await this.getAll('folders', 'user_id', userId);
        return all.filter(f => !f.deleted_at);
    }

    async saveFolder(folder) {
        folder.modified_at = new Date().toISOString();
        if (!folder.created_at) {
            folder.created_at = folder.modified_at;
        }
        return this.put('folders', folder);
    }

    async deleteFolder(id) {
        const folder = await this.getFolder(id);
        if (folder) {
            folder.deleted_at = new Date().toISOString();
            folder.modified_at = folder.deleted_at;
            await this.put('folders', folder);
        }
    }

    // ===== Pending Changes =====

    async queueChange(change) {
        change.timestamp = new Date().toISOString();
        return this.put('pending_changes', change);
    }

    async getPendingChanges() {
        return this.getAll('pending_changes');
    }

    async clearPendingChanges() {
        return this.clear('pending_changes');
    }

    async removePendingChange(id) {
        return this.delete('pending_changes', id);
    }

    // ===== Settings =====

    async getSetting(key) {
        const result = await this.get('settings', key);
        return result?.value;
    }

    async setSetting(key, value) {
        return this.put('settings', { key, value });
    }

    // ===== Sync Meta =====

    async getLastSyncTime() {
        const result = await this.get('sync_meta', 'last_sync');
        return result?.value || null;
    }

    async setLastSyncTime(time) {
        return this.put('sync_meta', { key: 'last_sync', value: time });
    }

    async getAuthToken() {
        const result = await this.get('sync_meta', 'auth_token');
        return result?.value || null;
    }

    async setAuthToken(token) {
        return this.put('sync_meta', { key: 'auth_token', value: token });
    }

    async clearAuth() {
        await this.delete('sync_meta', 'auth_token');
        await this.delete('sync_meta', 'last_sync');
    }

    // ===== Import/Export =====

    async exportData() {
        const bookmarks = await this.getAll('bookmarks');
        const folders = await this.getAll('folders');
        return { bookmarks, folders, exported_at: new Date().toISOString() };
    }

    async importData(data) {
        const transaction = this.db.transaction(
            ['bookmarks', 'folders'], 
            'readwrite'
        );

        if (data.bookmarks) {
            const store = transaction.objectStore('bookmarks');
            for (const bookmark of data.bookmarks) {
                store.put(bookmark);
            }
        }

        if (data.folders) {
            const store = transaction.objectStore('folders');
            for (const folder of data.folders) {
                store.put(folder);
            }
        }

        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }
}

// Global instance
const hypermarksDB = new HypermarksDB();
