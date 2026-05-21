// hypermarks Extension Background Script

const DEFAULT_SERVER = 'http://localhost:8787';

// Initialize
chrome.runtime.onInstalled.addListener(() => {
    // Create context menu
    chrome.contextMenus.create({
        id: 'saveToHypermarks',
        title: 'Save to hypermarks',
        contexts: ['page', 'link']
    });
});

// Context menu click
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId === 'saveToHypermarks') {
        const url = info.linkUrl || tab.url;
        const title = tab.title;
        await saveBookmark(url, title);
    }
});

// Extension icon click
chrome.action.onClicked.addListener(async (tab) => {
    // Open popup manually if no popup is set
    await saveBookmark(tab.url, tab.title);
});

// Listen for messages from popup
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === 'saveBookmark') {
        saveBookmark(request.url, request.title, request.folderId)
            .then(result => sendResponse({ success: true, result }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true; // Keep channel open for async
    }
    
    if (request.action === 'getFolders') {
        getFolders()
            .then(folders => sendResponse({ success: true, folders }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
    }
    
    if (request.action === 'login') {
        login(request.email, request.password)
            .then(result => sendResponse({ success: true, result }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
    }
    
    if (request.action === 'checkAuth') {
        checkAuth()
            .then(authed => sendResponse({ success: true, authenticated: authed }))
            .catch(() => sendResponse({ success: true, authenticated: false }));
        return true;
    }
    
    if (request.action === 'logout') {
        logout()
            .then(() => sendResponse({ success: true }))
            .catch(error => sendResponse({ success: false, error: error.message }));
        return true;
    }
});

async function getServerUrl() {
    const result = await chrome.storage.local.get('serverUrl');
    return result.serverUrl || DEFAULT_SERVER;
}

async function getToken() {
    const result = await chrome.storage.local.get('token');
    return result.token;
}

async function checkAuth() {
    const token = await getToken();
    return !!token;
}

async function login(email, password) {
    const serverUrl = await getServerUrl();
    
    const response = await fetch(`${serverUrl}/api/v1/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
    });
    
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Login failed');
    }
    
    const data = await response.json();
    await chrome.storage.local.set({ 
        token: data.token,
        user: data.user 
    });
    
    return data;
}

async function logout() {
    await chrome.storage.local.remove(['token', 'user']);
}

async function getFolders() {
    const serverUrl = await getServerUrl();
    const token = await getToken();
    
    if (!token) {
        throw new Error('Not authenticated');
    }
    
    const response = await fetch(`${serverUrl}/api/v1/folders`, {
        headers: { 'Authorization': `Bearer ${token}` }
    });
    
    if (!response.ok) {
        throw new Error('Failed to fetch folders');
    }
    
    return response.json();
}

async function saveBookmark(url, title, folderId = null) {
    const serverUrl = await getServerUrl();
    const token = await getToken();
    
    if (!token) {
        // Show notification to log in
        await chrome.notifications.create({
            type: 'basic',
            iconUrl: 'icons/icon128.png',
            title: 'hypermarks',
            message: 'Please log in to save bookmarks'
        });
        throw new Error('Not authenticated');
    }
    
    const faviconUrl = `https://www.google.com/s2/favicons?domain=${new URL(url).hostname}`;
    
    const response = await fetch(`${serverUrl}/api/v1/bookmarks`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
            url,
            title: title || url,
            folder_id: folderId,
            favicon_url: faviconUrl
        })
    });
    
    if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save bookmark');
    }
    
    // Show success notification
    await chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon128.png',
        title: 'hypermarks',
        message: 'Bookmark saved!'
    });
    
    return response.json();
}
