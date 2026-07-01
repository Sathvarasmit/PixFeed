// Global State
let currentUser = null;
let selectedFile = null;

// DOM Elements
const guestNav = document.getElementById('guest-nav');
const userNav = document.getElementById('user-nav');
const userEmailDisplay = document.getElementById('user-email-display');
const userAvatarInitials = document.getElementById('user-avatar-initials');
const btnLogout = document.getElementById('btn-logout');
const postsGrid = document.getElementById('posts-grid');
const emptyState = document.getElementById('empty-state');
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const uploadPromptView = document.getElementById('upload-prompt-view');
const uploadPreviewView = document.getElementById('upload-preview-view');
const imagePreviewElement = document.getElementById('image-preview-element');
const uploadForm = document.getElementById('upload-form');
const postCaption = document.getElementById('post-caption');

// Initialize App
document.addEventListener('DOMContentLoaded', () => {
    checkAuthStatus();
    fetchFeed();
    setupDragAndDrop();
    setupModalClickOutside();
});

// Toast Notification System
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    // Choose icon based on type
    let iconSvg = '';
    if (type === 'success') {
        iconSvg = `<svg class="toast-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>`;
    } else if (type === 'error') {
        iconSvg = `<svg class="toast-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`;
    } else {
        iconSvg = `<svg class="toast-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }
    
    toast.innerHTML = `
        ${iconSvg}
        <span class="toast-message">${message}</span>
    `;
    
    container.appendChild(toast);
    
    // Slide in
    setTimeout(() => toast.classList.add('active'), 50);
    
    // Slide out and remove
    setTimeout(() => {
        toast.classList.remove('active');
        setTimeout(() => toast.remove(), 400);
    }, 4000);
}

// Modal Toggle Helpers
function openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
    document.body.style.overflow = 'hidden';
}

// Close Modal helper
function closeModal(modalId) {
    document.getElementById(modalId).classList.remove('active');
    if (!document.querySelector('.modal-overlay.active')) {
        document.body.style.overflow = '';
    }
}

function switchModal(fromId, toId) {
    closeModal(fromId);
    setTimeout(() => openModal(toId), 250);
}

function setupModalClickOutside() {
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                closeModal(overlay.id);
            }
        });
    });
}

// Check Authentication Status
async function checkAuthStatus() {
    try {
        const response = await fetch('/auth/me');
        if (response.ok) {
            currentUser = await response.json();
            updateUIForUser(true);
        } else {
            currentUser = null;
            updateUIForUser(false);
        }
    } catch (err) {
        console.error('Error checking authentication status:', err);
        currentUser = null;
        updateUIForUser(false);
    }
}

function updateUIForUser(isAuthenticated) {
    if (isAuthenticated && currentUser) {
        guestNav.classList.add('hidden');
        userNav.classList.remove('hidden');
        
        userEmailDisplay.textContent = currentUser.email;
        userAvatarInitials.textContent = currentUser.email.substring(0, 2).toUpperCase();
        
        // Hide hero call to actions if logged in
        document.getElementById('hero-banner').classList.add('hidden');
    } else {
        guestNav.classList.remove('hidden');
        userNav.classList.add('hidden');
        
        // Show hero banner
        document.getElementById('hero-banner').classList.remove('hidden');
    }
}

// Login Handler
async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    setLoadingState('login-submit-btn', true);
    
    // FastAPI-Users login takes URLSearchParams (OAuth2 request format)
    const params = new URLSearchParams();
    params.append('username', email);
    params.append('password', password);
    
    try {
        const response = await fetch('/auth/jwt/login', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: params
        });
        
        if (response.ok) {
            showToast('Welcome back! Successfully logged in.', 'success');
            closeModal('login-modal');
            await checkAuthStatus();
            fetchFeed(); // Reload feed to show delete buttons if applicable
            
            // Clear inputs
            document.getElementById('login-form').reset();
        } else {
            const data = await response.json().catch(() => ({ detail: 'Invalid credentials' }));
            showToast(data.detail || 'Login failed. Please check your credentials.', 'error');
        }
    } catch (err) {
        showToast('A network error occurred. Please try again.', 'error');
        console.error(err);
    } finally {
        setLoadingState('login-submit-btn', false);
    }
}

// Register Handler
async function handleRegister(e) {
    e.preventDefault();
    const email = document.getElementById('register-email').value;
    const password = document.getElementById('register-password').value;
    
    if (password.length < 6) {
        showToast('Password must be at least 6 characters long.', 'error');
        return;
    }
    
    setLoadingState('register-submit-btn', true);
    
    try {
        const response = await fetch('/auth/register', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email, password })
        });
        
        if (response.ok) {
            showToast('Registration successful! Logging you in...', 'success');
            closeModal('register-modal');
            
            // Auto login after registration
            const loginParams = new URLSearchParams();
            loginParams.append('username', email);
            loginParams.append('password', password);
            
            const loginResponse = await fetch('/auth/jwt/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: loginParams
            });
            
            if (loginResponse.ok) {
                await checkAuthStatus();
                fetchFeed();
                document.getElementById('register-form').reset();
            } else {
                // If auto-login fails, redirect to sign in modal manually
                openModal('login-modal');
            }
        } else {
            const data = await response.json().catch(() => ({ detail: 'Registration failed' }));
            showToast(data.detail || 'Registration failed. Email might already be taken.', 'error');
        }
    } catch (err) {
        showToast('A network error occurred. Please try again.', 'error');
        console.error(err);
    } finally {
        setLoadingState('register-submit-btn', false);
    }
}

// Logout Handler
btnLogout.addEventListener('click', async () => {
    try {
        const response = await fetch('/auth/jwt/logout', {
            method: 'POST'
        });
        
        if (response.ok) {
            showToast('Successfully logged out. See you soon!', 'success');
            currentUser = null;
            updateUIForUser(false);
            fetchFeed(); // Refresh feed to remove delete options
        } else {
            showToast('Logout failed.', 'error');
        }
    } catch (err) {
        console.error(err);
        showToast('A network error occurred during logout.', 'error');
    }
});

// Fetch and Render Feed
async function fetchFeed() {
    showFeedSkeleton();
    
    try {
        const response = await fetch('/feed');
        if (response.ok) {
            const data = await response.json();
            const posts = data.posts || [];
            renderFeed(posts);
        } else {
            showToast('Failed to load feed posts.', 'error');
            postsGrid.innerHTML = '';
        }
    } catch (err) {
        console.error(err);
        showToast('Unable to connect to server for feed updates.', 'error');
        postsGrid.innerHTML = '';
    }
}

function showFeedSkeleton() {
    postsGrid.innerHTML = `
        <div class="post-card skeleton-card">
            <div class="skeleton-header">
                <div class="skeleton-avatar"></div>
                <div class="skeleton-info">
                    <div class="skeleton-line short"></div>
                    <div class="skeleton-line shorter"></div>
                </div>
            </div>
            <div class="skeleton-image"></div>
            <div class="skeleton-footer"><div class="skeleton-line"></div></div>
        </div>
        <div class="post-card skeleton-card">
            <div class="skeleton-header">
                <div class="skeleton-avatar"></div>
                <div class="skeleton-info">
                    <div class="skeleton-line short"></div>
                    <div class="skeleton-line shorter"></div>
                </div>
            </div>
            <div class="skeleton-image"></div>
            <div class="skeleton-footer"><div class="skeleton-line"></div></div>
        </div>
        <div class="post-card skeleton-card">
            <div class="skeleton-header">
                <div class="skeleton-avatar"></div>
                <div class="skeleton-info">
                    <div class="skeleton-line short"></div>
                    <div class="skeleton-line shorter"></div>
                </div>
            </div>
            <div class="skeleton-image"></div>
            <div class="skeleton-footer"><div class="skeleton-line"></div></div>
        </div>
    `;
    emptyState.classList.add('hidden');
}

function renderFeed(posts) {
    postsGrid.innerHTML = '';
    
    if (posts.length === 0) {
        emptyState.classList.remove('hidden');
        return;
    }
    
    emptyState.classList.add('hidden');
    
    posts.forEach(post => {
        const postCard = document.createElement('article');
        postCard.className = 'post-card';
        
        // Setup ownership check
        const isOwner = currentUser && post.user_id === currentUser.id;
        const deleteButtonHtml = isOwner 
            ? `<div class="post-actions">
                 <button class="btn btn-delete" onclick="handleDeletePost('${post.id}')">
                   <svg class="icon-inline" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path><line x1="10" y1="11" x2="10" y2="17"></line><line x1="14" y1="11" x2="14" y2="17"></line></svg>
                   <span>Delete</span>
                 </button>
               </div>`
            : '';
            
        // Formatting time
        const formattedDate = formatTime(post.created_at);
        
        // Fallback user text
        const authorLabel = post.user_email || (post.user_id ? `User...${post.user_id.substring(0, 4)}` : 'Anonymous');
        const avatarLetter = authorLabel.substring(0, 1).toUpperCase();
        
        postCard.innerHTML = `
            <div class="post-header">
                <div class="post-author-info">
                    <div class="post-author-avatar">${avatarLetter}</div>
                    <div class="post-meta">
                        <span class="post-author-email" title="${authorLabel}">${authorLabel}</span>
                        <span class="post-time">${formattedDate}</span>
                    </div>
                </div>
            </div>
            <div class="post-img-container">
                <img class="post-img" src="${post.url}" alt="${post.caption || 'PixFeed Post'}" loading="lazy">
            </div>
            <div class="post-footer">
                <p class="post-caption">${styleCaption(post.caption)}</p>
                ${deleteButtonHtml}
            </div>
        `;
        
        postsGrid.appendChild(postCard);
    });
}

function formatTime(isoString) {
    if (!isoString) return 'Just now';
    try {
        const date = new Date(isoString);
        const now = new Date();
        const diffMs = now - date;
        const diffSec = Math.floor(diffMs / 1000);
        const diffMin = Math.floor(diffSec / 60);
        const diffHr = Math.floor(diffMin / 60);
        const diffDays = Math.floor(diffHr / 24);
        
        if (diffSec < 60) return 'Just now';
        if (diffMin < 60) return `${diffMin}m ago`;
        if (diffHr < 24) return `${diffHr}h ago`;
        if (diffDays === 1) return 'Yesterday';
        if (diffDays < 7) return `${diffDays} days ago`;
        
        return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch (e) {
        return 'Recently';
    }
}

function styleCaption(caption) {
    if (!caption) return '';
    // Safely encode text and highlight hashtags
    const div = document.createElement('div');
    div.textContent = caption;
    let safeText = div.innerHTML;
    
    return safeText.replace(/#(\w+)/g, '<span class="hashtag">#$1</span>');
}

// Drag & Drop Configuration
function setupDragAndDrop() {
    ['dragenter', 'dragover'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('dragover');
        }, false);
    });
    
    ['dragleave', 'drop'].forEach(eventName => {
        dropZone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('dragover');
        }, false);
    });
    
    dropZone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files.length > 0) {
            handleSelectedFile(files[0]);
        }
    }, false);
    
    fileInput.addEventListener('change', (e) => {
        if (fileInput.files.length > 0) {
            handleSelectedFile(fileInput.files[0]);
        }
    });
}

function triggerFileInput() {
    fileInput.click();
}

function handleSelectedFile(file) {
    if (!file.type.startsWith('image/')) {
        showToast('Please select a valid image file.', 'error');
        return;
    }
    
    if (file.size > 5 * 1024 * 1024) {
        showToast('Image is too large. Max limit is 5MB.', 'error');
        return;
    }
    
    selectedFile = file;
    
    const reader = new FileReader();
    reader.onload = (e) => {
        imagePreviewElement.src = e.target.result;
        uploadPromptView.classList.add('hidden');
        uploadPreviewView.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
}

function clearSelectedFile() {
    selectedFile = null;
    fileInput.value = '';
    imagePreviewElement.src = '';
    uploadPromptView.classList.remove('hidden');
    uploadPreviewView.classList.add('hidden');
}

// Create Post Upload Handler
async function handleUpload(e) {
    e.preventDefault();
    if (!selectedFile) {
        showToast('Please select or drop an image first.', 'error');
        return;
    }
    
    setLoadingState('upload-submit-btn', true);
    
    const formData = new FormData();
    formData.append('file', selectedFile);
    formData.append('caption', postCaption.value);
    
    try {
        const response = await fetch('/upload', {
            method: 'POST',
            body: formData
        });
        
        if (response.ok) {
            showToast('Post published successfully!', 'success');
            closeModal('upload-modal');
            clearSelectedFile();
            uploadForm.reset();
            fetchFeed();
        } else {
            const data = await response.json().catch(() => ({ detail: 'Failed to upload photo' }));
            showToast(data.detail || 'Failed to publish post.', 'error');
        }
    } catch (err) {
        showToast('A network error occurred while uploading. Please check connection.', 'error');
        console.error(err);
    } finally {
        setLoadingState('upload-submit-btn', false);
    }
}

// Delete Post Handler
async function handleDeletePost(postId) {
    if (!confirm('Are you sure you want to delete this post?')) return;
    
    try {
        const response = await fetch(`/posts/${postId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showToast('Post deleted successfully.', 'success');
            fetchFeed();
        } else {
            const data = await response.json().catch(() => ({ detail: 'Delete failed' }));
            showToast(data.detail || 'Could not delete post. Permission denied.', 'error');
        }
    } catch (err) {
        console.error(err);
        showToast('A network error occurred while deleting the post.', 'error');
    }
}

// UI Loading Spinners
function setLoadingState(buttonId, isLoading) {
    const btn = document.getElementById(buttonId);
    if (!btn) return;
    
    const textSpan = btn.querySelector('.btn-text');
    const spinnerSpan = btn.querySelector('.btn-spinner');
    
    if (isLoading) {
        btn.disabled = true;
        if (textSpan) textSpan.classList.add('hidden');
        if (spinnerSpan) spinnerSpan.classList.remove('hidden');
    } else {
        btn.disabled = false;
        if (textSpan) textSpan.classList.remove('hidden');
        if (spinnerSpan) spinnerSpan.classList.add('hidden');
    }
}

// Empty State Upload trigger
function triggerUploadFromEmpty() {
    if (currentUser) {
        openModal('upload-modal');
    } else {
        showToast('Please sign in to upload photos.', 'info');
        openModal('login-modal');
    }
}

// Navigation Helper
function scrollToFeed() {
    document.getElementById('feed-anchor').scrollIntoView({ behavior: 'smooth' });
}
