let player;
let isPlaying = false;
let currentVideoId = null;
let shouldLoop = true;
let iframe;
let playerReady = false;

function createPlayer(videoId) {
    if (iframe) {
        iframe.remove();
    }
    
    currentVideoId = videoId;
    playerReady = false;
    
    // Create YouTube iframe directly with enablejsapi for postMessage communication
    iframe = document.createElement('iframe');
    iframe.id = 'youtube-player';
    iframe.width = '100%';
    iframe.height = '100%';
    iframe.frameBorder = '0';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    
    // Load with autoplay=0 initially, enablejsapi=1 for postMessage control
    iframe.src = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=0&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&rel=0&showinfo=0&loop=1&playlist=${videoId}&origin=${window.location.origin}`;
    
    const playerContainer = document.getElementById('player');
    playerContainer.innerHTML = '';
    playerContainer.appendChild(iframe);
    
    // Listen for iframe load
    iframe.onload = () => {
        console.log('Iframe loaded');
        // Wait a bit for YouTube player to initialize
        setTimeout(() => {
            playerReady = true;
            chrome.runtime.sendMessage({
                type: 'PLAYER_READY',
                videoId: currentVideoId
            });
        }, 2000);
    };
}

function playVideo() {
    if (iframe && currentVideoId && playerReady) {
        // Use postMessage to control the YouTube player
        iframe.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
        isPlaying = true;
        
        chrome.runtime.sendMessage({
            type: 'PLAYER_STATE_CHANGE',
            state: 1, // Playing state
            isPlaying: true
        });
    }
}

function pauseVideo() {
    if (iframe && currentVideoId && playerReady) {
        // Use postMessage to pause the YouTube player
        iframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        isPlaying = false;
        
        chrome.runtime.sendMessage({
            type: 'PLAYER_STATE_CHANGE',
            state: 2, // Paused state
            isPlaying: false
        });
    }
}

function stopVideo() {
    if (iframe && playerReady) {
        // Use postMessage to stop the YouTube player
        iframe.contentWindow.postMessage('{"event":"command","func":"stopVideo","args":""}', '*');
        isPlaying = false;
        
        chrome.runtime.sendMessage({
            type: 'PLAYER_STATE_CHANGE',
            state: 5, // Stopped state
            isPlaying: false
        });
    }
}

function seekToBeginning() {
    if (iframe && playerReady) {
        // Seek to beginning and play
        iframe.contentWindow.postMessage('{"event":"command","func":"seekTo","args":[0, true]}', '*');
        setTimeout(() => {
            playVideo();
        }, 100);
    }
}

// Listen for messages from the YouTube iframe
window.addEventListener('message', (event) => {
    if (event.origin !== 'https://www.youtube.com') return;
    
    try {
        const data = JSON.parse(event.data);
        if (data.event === 'video-progress') {
            // Video is playing, update state
            isPlaying = true;
        } else if (data.event === 'onStateChange') {
            // Handle state changes
            const state = data.info;
            switch (state) {
                case 0: // ended
                    if (shouldLoop) {
                        seekToBeginning();
                    }
                    break;
                case 1: // playing
                    isPlaying = true;
                    break;
                case 2: // paused
                case 5: // stopped
                    isPlaying = false;
                    break;
            }
            
            chrome.runtime.sendMessage({
                type: 'PLAYER_STATE_CHANGE',
                state: state,
                isPlaying: isPlaying
            });
        }
    } catch (e) {
        // Ignore parsing errors
    }
});

// Listen for messages from background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    console.log('Player received message:', request);
    
    switch (request.type) {
        case 'LOAD_VIDEO':
            createPlayer(request.videoId);
            sendResponse({ success: true });
            break;
            
        case 'PLAY_VIDEO':
            if (playerReady) {
                playVideo();
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: 'Player not ready' });
            }
            break;
            
        case 'PAUSE_VIDEO':
            if (playerReady) {
                pauseVideo();
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: 'Player not ready' });
            }
            break;
            
        case 'STOP_VIDEO':
            if (playerReady) {
                stopVideo();
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: 'Player not ready' });
            }
            break;
            
        case 'GET_PLAYER_STATE':
            sendResponse({
                isPlaying: isPlaying,
                currentVideoId: currentVideoId,
                playerReady: playerReady
            });
            break;
    }
});

// Initialize when page loads
window.addEventListener('load', () => {
    chrome.runtime.sendMessage({
        type: 'PLAYER_PAGE_LOADED'
    });
    
    // Force the page to stay active even in background
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && iframe && isPlaying) {
            // Keep playing even when tab is hidden
            console.log('Tab hidden but keeping video playing');
        }
    });
});
