// Popup script for hypermarks extension

document.addEventListener('DOMContentLoaded', async () => {
    // Check auth state
    const response = await chrome.runtime.sendMessage({ action: 'checkAuth' });
    
    if (response.authenticated) {
        showSaveView();
    } else {
        showLoginView();
    }

    // Setup tab switching
    document.querySelectorAll('.tab').forEach(tab => {
        tab.addEventListener('click', () => switchTab(tab.dataset.tab));
    });

    // Login form
    document.getElementById('login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        
        showMessage('login', 'Signing in...');
        
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'login',
                email,
                password
            });
            
            if (response.success) {
                showSaveView();
            } else {
                showMessage('login', response.error, true);
            }
        } catch (error) {
            showMessage('login', error.message, true);
        }
    });

    // Register form
    document.getElementById('register-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('register-email').value;
        const password = document.getElementById('register-password').value;
        const confirm = document.getElementById('register-confirm').value;
        
        if (password !== confirm) {
            showMessage('login', 'Passwords do not match', true);
            return;
        }
        
        showMessage('login', 'Creating account...');
        
        // Register then login
        try {
            const serverUrl = await getServerUrl();
            const res = await fetch(`${serverUrl}/api/v1/auth/register`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            });
            
            if (!res.ok) {
                const error = await res.json();
                throw new Error(error.error);
            }
            
            // Auto-login
            const loginRes = await chrome.runtime.sendMessage({
                action: 'login',
                email,
                password
            });
            
            if (loginRes.success) {
                showSaveView();
            } else {
                showMessage('login', 'Account created. Please sign in.', false);
                switchTab('login');
            }
        } catch (error) {
            showMessage('login', error.message, true);
        }
    });

    // Save form
    document.getElementById('save-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const folderId = document.getElementById('folder-select').value;
        const url = document.getElementById('page-url').textContent;
        const title = document.getElementById('page-title').textContent;
        
        showMessage('save', 'Saving...');
        
        try {
            const response = await chrome.runtime.sendMessage({
                action: 'saveBookmark',
                url,
                title,
                folderId: folderId || null
            });
            
            if (response.success) {
                showMessage('save', 'Bookmark saved!', false);
                setTimeout(() => window.close(), 1000);
            } else {
                showMessage('save', response.error, true);
            }
        } catch (error) {
            showMessage('save', error.message, true);
        }
    });

    // Open app button
    document.getElementById('open-app').addEventListener('click', () => {
        chrome.tabs.create({ url: 'http://localhost:8787' });
    });

    // Logout
    document.getElementById('logout-btn').addEventListener('click', async () => {
        await chrome.runtime.sendMessage({ action: 'logout' });
        showLoginView();
    });
});

function switchTab(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
    document.querySelector(`[data-tab="${tab}"]`).classList.add('active');
    
    if (tab === 'login') {
        document.getElementById('login-form').classList.remove('hidden');
        document.getElementById('register-form').classList.add('hidden');
    } else {
        document.getElementById('login-form').classList.add('hidden');
        document.getElementById('register-form').classList.remove('hidden');
    }
    
    document.getElementById('message').textContent = '';
}

function showLoginView() {
    document.getElementById('login-view').classList.remove('hidden');
    document.getElementById('save-view').classList.add('hidden');
}

async function showSaveView() {
    document.getElementById('login-view').classList.add('hidden');
    document.getElementById('save-view').classList.remove('hidden');
    
    // Load current tab info
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    document.getElementById('page-title').textContent = tab.title || 'Untitled';
    document.getElementById('page-url').textContent = tab.url;
    
    // Load folders
    try {
        const response = await chrome.runtime.sendMessage({ action: 'getFolders' });
        if (response.success) {
            const select = document.getElementById('folder-select');
            select.innerHTML = '<option value="">No Folder</option>';
            
            response.folders.forEach(folder => {
                const option = document.createElement('option');
                option.value = folder.id;
                option.textContent = folder.name;
                select.appendChild(option);
            });
        }
    } catch (error) {
        console.error('Failed to load folders:', error);
    }
}

function showMessage(view, message, isError = false) {
    const el = document.getElementById(view === 'login' ? 'message' : 'save-message');
    el.textContent = message;
    el.className = isError ? 'error' : 'success';
}

async function getServerUrl() {
    const result = await chrome.storage.local.get('serverUrl');
    return result.serverUrl || 'http://localhost:8787';
}
