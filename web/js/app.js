// Main app logic for hypermarks PWA

class App {
    constructor() {
        this.currentFolder = null;
        this.currentUser = null;
        this.folders = [];
        this.bookmarks = [];
        this.searchQuery = '';
    }

    async init() {
        // Initialize IndexedDB
        await hypermarksDB.init();

        // Initialize sync engine
        syncEngine.onStatusChange = (status, message) => this.updateSyncStatus(status, message);
        await syncEngine.init();

        // Check if logged in
        const token = await hypermarksDB.getAuthToken();
        if (token) {
            await this.loadUser();
            this.showMainScreen();
        } else {
            this.showAuthScreen();
        }

        // Setup event listeners
        this.setupEventListeners();
    }

    setupEventListeners() {
        // Auth tabs
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.switchAuthTab(e.target.dataset.tab));
        });

        // Auth forms
        document.getElementById('login-form').addEventListener('submit', (e) => this.handleLogin(e));
        document.getElementById('register-form').addEventListener('submit', (e) => this.handleRegister(e));

        // Main app actions
        document.getElementById('add-bookmark-btn').addEventListener('click', () => this.showAddModal());
        document.getElementById('add-folder-btn').addEventListener('click', () => this.showFolderModal());
        document.getElementById('user-menu-btn').addEventListener('click', () => this.handleLogout());

        // Search
        const searchInput = document.getElementById('search-input');
        searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        document.getElementById('clear-search').addEventListener('click', () => {
            searchInput.value = '';
            this.handleSearch('');
        });

        // Modals
        document.getElementById('cancel-add').addEventListener('click', () => this.hideModal('add-modal'));
        document.getElementById('cancel-folder').addEventListener('click', () => this.hideModal('folder-modal'));
        
        document.getElementById('add-bookmark-form').addEventListener('submit', (e) => this.handleAddBookmark(e));
        document.getElementById('add-folder-form').addEventListener('submit', (e) => this.handleAddFolder(e));

        // Close modals on background click
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    modal.classList.add('hidden');
                }
            });
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            if (e.ctrlKey && e.key === 'd') {
                e.preventDefault();
                this.showAddModal();
            }
            if (e.key === 'Escape') {
                document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
            }
        });
    }

    // ===== Auth =====

    switchAuthTab(tab) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelector(`[data-tab="${tab}"]`).classList.add('active');

        if (tab === 'login') {
            document.getElementById('login-form').classList.remove('hidden');
            document.getElementById('register-form').classList.add('hidden');
        } else {
            document.getElementById('login-form').classList.add('hidden');
            document.getElementById('register-form').classList.remove('hidden');
        }
        
        document.getElementById('auth-error').textContent = '';
    }

    async handleLogin(e) {
        e.preventDefault();
        const form = e.target;
        const email = form.email.value;
        const password = form.password.value;

        try {
            const response = await api.login(email, password);
            await this.setAuth(response.token, response.user);
            this.showMainScreen();
        } catch (error) {
            document.getElementById('auth-error').textContent = error.message;
        }
    }

    async handleRegister(e) {
        e.preventDefault();
        const form = e.target;
        const email = form.email.value;
        const password = form.password.value;
        const confirm = form.confirm.value;

        if (password !== confirm) {
            document.getElementById('auth-error').textContent = 'Passwords do not match';
            return;
        }

        try {
            const response = await api.register(email, password);
            await this.setAuth(response.token, response.user);
            this.showMainScreen();
        } catch (error) {
            document.getElementById('auth-error').textContent = error.message;
        }
    }

    async setAuth(token, user) {
        this.currentUser = user;
        api.setToken(token);
        await hypermarksDB.setAuthToken(token);
        await hypermarksDB.setSetting('user_id', user.id);
    }

    async handleLogout() {
        if (!confirm('Log out?')) return;

        await hypermarksDB.clearAuth();
        api.setToken(null);
        this.currentUser = null;
        this.showAuthScreen();
    }

    // ===== Screens =====

    showAuthScreen() {
        document.getElementById('auth-screen').classList.remove('hidden');
        document.getElementById('main-screen').classList.add('hidden');
        document.getElementById('login-form').reset();
        document.getElementById('register-form').reset();
    }

    async showMainScreen() {
        document.getElementById('auth-screen').classList.add('hidden');
        document.getElementById('main-screen').classList.remove('hidden');

        // Load initial data
        if (navigator.onLine) {
            await syncEngine.initialSync();
        }

        await this.loadFolders();
        await this.loadBookmarks();
    }

    async loadUser() {
        try {
            const user = await api.getMe();
            this.currentUser = user;
        } catch (error) {
            console.error('Failed to load user:', error);
        }
    }

    // ===== Data Loading =====

    async loadFolders() {
        if (!this.currentUser) return;

        this.folders = await hypermarksDB.getAllFolders(this.currentUser.id);
        this.renderFolders();
        this.updateFolderSelects();
    }

    async loadBookmarks() {
        if (!this.currentUser) return;

        if (this.searchQuery) {
            this.bookmarks = await hypermarksDB.searchBookmarks(this.currentUser.id, this.searchQuery);
        } else if (this.currentFolder) {
            this.bookmarks = await hypermarksDB.getAllBookmarks(this.currentUser.id, this.currentFolder);
        } else {
            this.bookmarks = await hypermarksDB.getAllBookmarks(this.currentUser.id);
        }

        this.renderBookmarks();
    }

    // ===== Rendering =====

    renderFolders() {
        const container = document.getElementById('folder-tree');
        container.innerHTML = '';

        // All Bookmarks item
        const allItem = document.createElement('div');
        allItem.className = `folder-item ${this.currentFolder === null ? 'active' : ''}`;
        allItem.innerHTML = `<span class="folder-icon">📑</span> All Bookmarks`;
        allItem.addEventListener('click', () => this.selectFolder(null));
        container.appendChild(allItem);

        // Folder items
        this.folders.forEach(folder => {
            const item = document.createElement('div');
            item.className = `folder-item ${this.currentFolder === folder.id ? 'active' : ''}`;
            item.innerHTML = `<span class="folder-icon">📁</span> ${this.escapeHtml(folder.name)}`;
            item.addEventListener('click', () => this.selectFolder(folder.id));
            container.appendChild(item);
        });
    }

    renderBookmarks() {
        const container = document.getElementById('bookmark-list');
        container.innerHTML = '';

        if (this.bookmarks.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="empty-state-icon">🔖</div>
                    <h3>No bookmarks yet</h3>
                    <p>Add your first bookmark with the + button</p>
                </div>
            `;
            return;
        }

        this.bookmarks.forEach(bookmark => {
            const card = this.createBookmarkCard(bookmark);
            container.appendChild(card);
        });
    }

    createBookmarkCard(bookmark) {
        const card = document.createElement('div');
        card.className = 'bookmark-card';

        const favicon = bookmark.favicon_url || `https://www.google.com/s2/favicons?domain=${new URL(bookmark.url).hostname}`;
        const tags = bookmark.tags || [];

        card.innerHTML = `
            <div class="bookmark-header">
                <img class="bookmark-favicon" src="${favicon}" alt="" onerror="this.style.display='none'">
                <div class="bookmark-title">${this.escapeHtml(bookmark.title)}</div>
            </div>
            <div class="bookmark-url">${this.escapeHtml(new URL(bookmark.url).hostname)}</div>
            ${bookmark.description ? `<div class="bookmark-description">${this.escapeHtml(bookmark.description)}</div>` : ''}
            ${tags.length > 0 ? `
                <div class="bookmark-tags">
                    ${tags.map(tag => `<span class="bookmark-tag">${this.escapeHtml(tag)}</span>`).join('')}
                </div>
            ` : ''}
            <div class="bookmark-actions">
                <button class="btn-open" data-id="${bookmark.id}">Open</button>
                <button class="btn-delete" data-id="${bookmark.id}">Delete</button>
            </div>
        `;

        // Click to open
        card.addEventListener('click', (e) => {
            if (!e.target.classList.contains('btn-open') && !e.target.classList.contains('btn-delete')) {
                window.open(bookmark.url, '_blank');
            }
        });

        // Open button
        card.querySelector('.btn-open').addEventListener('click', () => {
            window.open(bookmark.url, '_blank');
        });

        // Delete button
        card.querySelector('.btn-delete').addEventListener('click', async () => {
            if (confirm('Delete this bookmark?')) {
                await this.deleteBookmark(bookmark.id);
            }
        });

        return card;
    }

    updateFolderSelects() {
        // Update folder selects in modals
        const selects = [document.getElementById('folder-select'), document.getElementById('parent-folder-select')];
        
        selects.forEach(select => {
            if (!select) return;
            
            const currentValue = select.value;
            select.innerHTML = '<option value="">No Folder</option>';
            
            this.folders.forEach(folder => {
                const option = document.createElement('option');
                option.value = folder.id;
                option.textContent = folder.name;
                select.appendChild(option);
            });
            
            select.value = currentValue;
        });
    }

    // ===== Actions =====

    selectFolder(folderId) {
        this.currentFolder = folderId;
        this.searchQuery = '';
        document.getElementById('search-input').value = '';
        document.getElementById('clear-search').classList.add('hidden');

        const folderName = folderId 
            ? this.folders.find(f => f.id === folderId)?.name 
            : 'All Bookmarks';
        document.getElementById('current-folder-name').textContent = folderName;

        this.loadBookmarks();
        this.renderFolders();
    }

    handleSearch(query) {
        this.searchQuery = query.trim();
        document.getElementById('clear-search').classList.toggle('hidden', !this.searchQuery);
        this.loadBookmarks();
    }

    // ===== Modals =====

    showAddModal() {
        document.getElementById('add-modal').classList.remove('hidden');
        document.querySelector('#add-modal input[name="url"]').focus();
    }

    showFolderModal() {
        document.getElementById('folder-modal').classList.remove('hidden');
        document.querySelector('#folder-modal input[name="name"]').focus();
    }

    hideModal(id) {
        document.getElementById(id).classList.add('hidden');
        document.querySelector(`#${id} form`).reset();
    }

    // ===== CRUD Operations =====

    async handleAddBookmark(e) {
        e.preventDefault();
        const form = e.target;
        const data = {
            id: crypto.randomUUID(),
            user_id: this.currentUser.id,
            url: form.url.value,
            title: form.title.value || form.url.value,
            description: form.description.value,
            folder_id: form.folder_id.value || null,
            tags: form.tags.value.split(',').map(t => t.trim()).filter(t => t),
            favicon_url: `https://www.google.com/s2/favicons?domain=${new URL(form.url.value).hostname}`
        };

        // Save locally
        await hypermarksDB.saveBookmark(data);

        // Queue for sync
        await syncEngine.queueChange('bookmark', 'create', data);

        this.hideModal('add-modal');
        await this.loadBookmarks();
    }

    async handleAddFolder(e) {
        e.preventDefault();
        const form = e.target;
        const data = {
            id: crypto.randomUUID(),
            user_id: this.currentUser.id,
            name: form.name.value,
            parent_id: form.parent_id.value || null,
            position: this.folders.length
        };

        // Save locally
        await hypermarksDB.saveFolder(data);

        // Queue for sync
        await syncEngine.queueChange('folder', 'create', data);

        this.hideModal('folder-modal');
        await this.loadFolders();
    }

    async deleteBookmark(id) {
        await hypermarksDB.deleteBookmark(id);
        await syncEngine.queueChange('bookmark', 'delete', { id });
        await this.loadBookmarks();
    }

    // ===== Sync Status =====

    updateSyncStatus(status, message) {
        const statusEl = document.getElementById('sync-status');
        const iconEl = statusEl.querySelector('.status-icon');
        const textEl = statusEl.querySelector('.status-text');

        statusEl.className = 'sync-status ' + status;
        textEl.textContent = message;

        switch (status) {
            case 'synced':
                iconEl.textContent = '✓';
                break;
            case 'syncing':
                iconEl.textContent = '⟳';
                break;
            case 'offline':
                iconEl.textContent = '⚠';
                break;
            case 'error':
                iconEl.textContent = '✗';
                break;
            default:
                iconEl.textContent = '•';
        }
    }

    // ===== Utilities =====

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Initialize app when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    const app = new App();
    app.init();
});
