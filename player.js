let player;
let isPlaying = false;
let currentVideoId = null;
let shouldLoop = true;
let iframe;
let playerReady = false;
let currentTime = 0; // Variable to store current time (needed for seeking)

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
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    
    // Set to priority loading and reduce buffering to improve responsiveness
    iframe.loading = 'eager';

    // Load with enablejsapi=1 for postMessage control, reduced player features for better performance
    iframe.src = `https://www.youtube.com/embed/${videoId}?enablejsapi=1&autoplay=0&controls=0&disablekb=1&fs=0&iv_load_policy=3&modestbranding=1&rel=0&showinfo=0&loop=1&playlist=${videoId}&origin=${window.location.origin}&mute=0&playsinline=1&vq=small`;
    
    const playerContainer = document.getElementById('player');
    playerContainer.innerHTML = '';
    playerContainer.appendChild(iframe);
    
    // Preload the iframe immediately
    iframe.style.pointerEvents = 'none'; // Disable interactions to prevent issues
    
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

function seekForward() {
    if (iframe && playerReady) {
        console.log(`Attempting to seek forward from current time: ${currentTime}s`);
        
        // First try to get the most current time, then seek
        iframe.contentWindow.postMessage('{"event":"command","func":"getCurrentTime","args":""}', '*');
        
        // Give more time for the response and use a more reliable approach
        setTimeout(() => {
            // Seek 10 seconds forward from the stored current time
            const newTime = Math.max(0, currentTime + 10);
            console.log(`Seeking forward from ${currentTime}s to ${newTime}s`);
            iframe.contentWindow.postMessage(`{"event":"command","func":"seekTo","args":[${newTime}, true]}`, '*');
            
            // Update our local current time immediately for responsiveness
            currentTime = newTime;
        }, 100);
    } else {
        console.error('Cannot seek forward: iframe or playerReady not available', { iframe: !!iframe, playerReady });
    }
}

function seekBackward() {
    if (iframe && playerReady) {
        console.log(`Attempting to seek backward from current time: ${currentTime}s`);
        
        // First try to get the most current time, then seek
        iframe.contentWindow.postMessage('{"event":"command","func":"getCurrentTime","args":""}', '*');
        
        // Give more time for the response and use a more reliable approach
        setTimeout(() => {
            // Seek 10 seconds backward, but not below 0
            const newTime = Math.max(0, currentTime - 10);
            console.log(`Seeking backward from ${currentTime}s to ${newTime}s`);
            iframe.contentWindow.postMessage(`{"event":"command","func":"seekTo","args":[${newTime}, true]}`, '*');
            
            // Update our local current time immediately for responsiveness
            currentTime = newTime;
        }, 100);
    } else {
        console.error('Cannot seek backward: iframe or playerReady not available', { iframe: !!iframe, playerReady });
    }
}

// Listen for messages from the YouTube iframe
window.addEventListener('message', (event) => {
    if (event.origin !== 'https://www.youtube.com') return;
    
    try {
        const data = JSON.parse(event.data);
        
        // Store current time when available
        if (data.event === 'infoDelivery' && data.info && typeof data.info.currentTime !== 'undefined') {
            currentTime = data.info.currentTime;
            console.log('Current time updated:', currentTime);
        }
        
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
            
        case 'SEEK_FORWARD':
            if (playerReady) {
                seekForward();
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: 'Player not ready' });
            }
            break;
            
        case 'SEEK_BACKWARD':
            if (playerReady) {
                seekBackward();
                sendResponse({ success: true });
            } else {
                sendResponse({ success: false, error: 'Player not ready' });
            }
            break;
    }
});

// Initialize when page loads
window.addEventListener('load', () => {
    chrome.runtime.sendMessage({
        type: 'PLAYER_PAGE_LOADED'
    });
});
