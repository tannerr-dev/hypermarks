// Sync engine for hypermarks
// Handles bidirectional sync between local IndexedDB and server

class SyncEngine {
    constructor() {
        this.syncing = false;
        this.syncInterval = null;
        this.onStatusChange = null;
    }

    setStatus(status, message = '') {
        if (this.onStatusChange) {
            this.onStatusChange(status, message);
        }
    }

    async init() {
        // Load auth token from IndexedDB
        const token = await hypermarksDB.getAuthToken();
        if (token) {
            api.setToken(token);
        }

        // Start periodic sync
        this.startPeriodicSync();

        // Listen for online/offline events
        window.addEventListener('online', () => this.handleOnline());
        window.addEventListener('offline', () => this.handleOffline());
    }

    startPeriodicSync() {
        // Sync every 30 seconds when online
        this.syncInterval = setInterval(() => {
            if (navigator.onLine) {
                this.sync();
            }
        }, 30000);
    }

    stopPeriodicSync() {
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }
    }

    async handleOnline() {
        this.setStatus('online', 'Back online');
        await this.sync();
    }

    handleOffline() {
        this.setStatus('offline', 'Offline - changes saved locally');
    }

    async sync() {
        if (this.syncing) return;
        
        const token = await hypermarksDB.getAuthToken();
        if (!token) return;

        this.syncing = true;
        this.setStatus('syncing', 'Syncing...');

        try {
            // Step 1: Push local changes to server
            await this.pushChanges();

            // Step 2: Pull server changes
            await this.pullChanges();

            this.setStatus('synced', 'Synced');
        } catch (error) {
            console.error('Sync failed:', error);
            this.setStatus('error', 'Sync failed');
        } finally {
            this.syncing = false;
        }
    }

    async pushChanges() {
        const pendingChanges = await hypermarksDB.getPendingChanges();
        
        if (pendingChanges.length === 0) return;

        // Convert pending changes to sync format
        const changes = pendingChanges.map(pc => ({
            type: pc.type,
            id: pc.data.id,
            action: pc.action,
            data: pc.data,
            timestamp: pc.timestamp
        }));

        try {
            await api.pushChanges(changes);
            
            // Clear successfully pushed changes
            await hypermarksDB.clearPendingChanges();
        } catch (error) {
            throw new Error(`Push failed: ${error.message}`);
        }
    }

    async pullChanges() {
        const lastSync = await hypermarksDB.getLastSyncTime();
        
        try {
            const response = await api.pullChanges(lastSync);

            // Apply changes to local DB
            for (const change of response.changes) {
                await this.applyChange(change);
            }

            // Update last sync time
            await hypermarksDB.setLastSyncTime(response.server_time);

        } catch (error) {
            throw new Error(`Pull failed: ${error.message}`);
        }
    }

    async applyChange(change) {
        switch (change.type) {
            case 'bookmark':
                await this.applyBookmarkChange(change);
                break;
            case 'folder':
                await this.applyFolderChange(change);
                break;
        }
    }

    async applyBookmarkChange(change) {
        const existing = await hypermarksDB.getBookmark(change.id);
        
        // Only apply if server change is newer
        if (existing && existing.modified_at > change.timestamp) {
            return; // Local is newer, skip
        }

        switch (change.action) {
            case 'create':
            case 'update':
                await hypermarksDB.saveBookmark(change.data);
                break;
            case 'delete':
                await hypermarksDB.deleteBookmark(change.id);
                break;
        }
    }

    async applyFolderChange(change) {
        const existing = await hypermarksDB.getFolder(change.id);
        
        if (existing && existing.modified_at > change.timestamp) {
            return;
        }

        switch (change.action) {
            case 'create':
            case 'update':
                await hypermarksDB.saveFolder(change.data);
                break;
            case 'delete':
                await hypermarksDB.deleteFolder(change.id);
                break;
        }
    }

    // Queue a local change for sync
    async queueChange(type, action, data) {
        await hypermarksDB.queueChange({
            type,
            action,
            data
        });

        // Try to sync immediately if online
        if (navigator.onLine) {
            this.sync();
        }
    }

    // Initial sync for new device
    async initialSync() {
        const token = await hypermarksDB.getAuthToken();
        if (!token) return;

        this.setStatus('syncing', 'Loading your bookmarks...');

        try {
            // Pull all data from server
            const response = await api.pullChanges(null);

            // Apply to local DB
            for (const change of response.changes) {
                await this.applyChange(change);
            }

            await hypermarksDB.setLastSyncTime(response.server_time);
            this.setStatus('synced', 'Synced');

        } catch (error) {
            this.setStatus('error', 'Failed to load bookmarks');
            throw error;
        }
    }
}

// Global instance
const syncEngine = new SyncEngine();
