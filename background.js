let playingTabs = {}; // key = tabId, value = tab info
let backgroundVideo = {
  offscreenDocumentId: null,
  isLoaded: false,
  isPlaying: false,
  isPaused: false,
  videoId: null,
  title: null,
  url: null,
  wasPlayingBeforePause: false
};

// Create or get the background video offscreen document
async function ensureBackgroundVideoOffscreen() {
  try {
    // Check if offscreen document already exists
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT']
    });
    
    if (existingContexts.length > 0) {
      console.log('Offscreen document already exists');
      return true;
    }
  } catch (error) {
    // getContexts might not be available in all Chrome versions
    console.log('Could not check existing contexts:', error);
  }

  try {
    // Create new offscreen document
    await chrome.offscreen.createDocument({
      url: chrome.runtime.getURL('player.html'),
      reasons: ['AUDIO_PLAYBACK'],
      justification: 'Background YouTube video playback'
    });
    
    console.log('Created offscreen document for background video');
    return true;
  } catch (error) {
    console.error('Error creating offscreen document:', error);
    return false;
  }
}

// Notify popup about tab changes
async function notifyPopupTabsUpdated() {
  try {
    // Send message to popup if it's open
    await chrome.runtime.sendMessage({
      type: "TABS_UPDATED",
      tabs: Object.values(playingTabs)
    });
  } catch (error) {
    // Popup might not be open, that's fine
    console.log('Popup not available for notification');
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (typeof changeInfo.audible !== "undefined") {
    if (changeInfo.audible) {
      // Tab started playing audio
      playingTabs[tabId] = {
        id: tab.id,
        title: tab.title,
        url: tab.url
      };
      
      // Notify popup about the change
      notifyPopupTabsUpdated();
      
      // Pause background video if it's playing
      if (backgroundVideo.isPlaying && !backgroundVideo.isPaused) {
        pauseBackgroundVideo();
        backgroundVideo.wasPlayingBeforePause = true;
      }
    } else {
      // Tab stopped playing audio
      delete playingTabs[tabId];
      
      // Notify popup about the change
      notifyPopupTabsUpdated();
      
      // Resume background video if no other tabs are playing and it was playing before
      if (Object.keys(playingTabs).length === 0 && backgroundVideo.wasPlayingBeforePause) {
        // Resume immediately but still double check to avoid race conditions
        resumeBackgroundVideo();
        backgroundVideo.wasPlayingBeforePause = false;
      }
    }
  }
});

// Remove closed tabs from our list
chrome.tabs.onRemoved.addListener(tabId => {
  if (playingTabs[tabId]) {
    delete playingTabs[tabId];
    // Notify popup about the change
    notifyPopupTabsUpdated();
  }
});

// Notify popup about video status changes
async function notifyPopupVideoStatusUpdated() {
  try {
    await chrome.runtime.sendMessage({
      type: "VIDEO_STATUS_UPDATED"
    });
  } catch (error) {
    // Popup might not be open, that's fine
    console.log('Popup not available for video status notification');
  }
}

async function pauseBackgroundVideo() {
  if (backgroundVideo.isLoaded && backgroundVideo.isPlaying) {
    try {
      await chrome.runtime.sendMessage({ type: 'PAUSE_VIDEO' });
      backgroundVideo.isPaused = true;
    } catch (error) {
      console.error('Error pausing background video:', error);
    }
  }
}

async function resumeBackgroundVideo() {
  if (backgroundVideo.isLoaded && backgroundVideo.isPaused) {
    try {
      // Send the play command immediately
      chrome.runtime.sendMessage({ type: 'PLAY_VIDEO' });
      backgroundVideo.isPaused = false;
    } catch (error) {
      console.error('Error resuming background video:', error);
    }
  }
}

// Allow popup.js to request current list and control background video
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background received message:', request.type);
  
  (async () => {
    try {
      switch (request.type) {
        case "GET_PLAYING_TABS":
          sendResponse(Object.values(playingTabs));
          return true; // Keep message channel open
          break;
          
        case "GET_VIDEO_STATUS":
          let state = "Stopped";
          if (backgroundVideo.isLoaded) {
            if (backgroundVideo.isPlaying && !backgroundVideo.isPaused) {
              state = "Playing";
            } else if (backgroundVideo.isPaused || !backgroundVideo.isPlaying) {
              state = "Paused";
            }
          }
          
          const statusResponse = {
            loaded: backgroundVideo.isLoaded || false,
            playing: (backgroundVideo.isPlaying && !backgroundVideo.isPaused) || false,
            paused: backgroundVideo.isPaused || false,
            state: state,
            title: backgroundVideo.title || null,
            videoId: backgroundVideo.videoId || null
          };
          
          sendResponse(statusResponse);
          return true; // Keep message channel open
          break;
          
        case "LOAD_VIDEO":
          const success = await ensureBackgroundVideoOffscreen();
          if (!success) {
            sendResponse({ success: false, error: 'Could not create offscreen document' });
            return true;
          }
          
          // Try to load immediately, then retry if needed
          try {
            await chrome.runtime.sendMessage({
              type: 'LOAD_VIDEO',
              videoId: request.videoId
            });
            
            backgroundVideo.videoId = request.videoId;
            backgroundVideo.url = request.url;
            backgroundVideo.isLoaded = true;
            backgroundVideo.isPlaying = false;
            backgroundVideo.isPaused = false;
            backgroundVideo.title = `YouTube Video ${request.videoId}`;
            
            notifyPopupVideoStatusUpdated();
            sendResponse({ success: true });
          } catch (error) {
            console.error('Error loading video after retry:', retryError);
            sendResponse({ success: false, error: retryError.message });
          }
          return true; // Keep message channel open for async response
          
        case "PLAY_VIDEO":
          if (backgroundVideo.isLoaded) {
            try {
              backgroundVideo.isPlaying = true;
              backgroundVideo.isPaused = false;
              notifyPopupVideoStatusUpdated();
              sendResponse({ success: true });
            } catch (error) {
              sendResponse({ success: false, error: error.message });
            }
          } else {
            sendResponse({ success: false, error: 'Video not loaded' });
          }
          return true; // Keep message channel open
          break;
          
        case "PAUSE_VIDEO":
          if (backgroundVideo.isLoaded) {
            try {
              backgroundVideo.isPlaying = false;
              backgroundVideo.isPaused = true;
              backgroundVideo.wasPlayingBeforePause = false; // Manual pause
              notifyPopupVideoStatusUpdated();
              sendResponse({ success: true });
            } catch (error) {
              sendResponse({ success: false, error: error.message });
            }
          } else {
            sendResponse({ success: false, error: 'Video not loaded' });
          }
          return true; // Keep message channel open
          break;
          
        case "STOP_VIDEO":
          try {
            await chrome.runtime.sendMessage({ type: 'STOP_VIDEO' });
            backgroundVideo.isLoaded = false;
            backgroundVideo.isPlaying = false;
            backgroundVideo.isPaused = false;
            backgroundVideo.videoId = null;
            backgroundVideo.title = null;
            backgroundVideo.url = null;
            backgroundVideo.wasPlayingBeforePause = false;
            notifyPopupVideoStatusUpdated();  
            sendResponse({ success: true });
          } catch (error) {
            sendResponse({ success: false, error: error.message });
          }
          return true; // Keep message channel open
          break;
          
        case "SEEK_FORWARD":
          if (backgroundVideo.isLoaded) {
            try {
              await chrome.runtime.sendMessage({ type: 'SEEK_FORWARD' });
              sendResponse({ success: true });
            } catch (error) {
              sendResponse({ success: false, error: error.message });
            }
          } else {
            sendResponse({ success: false, error: 'Video not loaded' });
          }
          return true; // Keep message channel open
          break;
          
        case "SEEK_BACKWARD":
          if (backgroundVideo.isLoaded) {
            try {
              await chrome.runtime.sendMessage({ type: 'SEEK_BACKWARD' });
              sendResponse({ success: true });
            } catch (error) {
              sendResponse({ success: false, error: error.message });
            }
          } else {
            sendResponse({ success: false, error: 'Video not loaded' });
          }
          return true; // Keep message channel open
          break;
          
        case "PLAYER_READY":
          backgroundVideo.isLoaded = true;
          break;
          
        case "PLAYER_STATE_CHANGE":
          backgroundVideo.isPlaying = request.isPlaying;
          console.log('Player state changed:', request.state, 'isPlaying:', request.isPlaying);
          notifyPopupVideoStatusUpdated();
          break;
          
        case "PLAYER_PAGE_LOADED":
          console.log('Background video page loaded');
          break;
      }
    } catch (error) {
      console.error('Error in message handler:', error);
      sendResponse({ success: false, error: error.message });
    }
  })();
  
  return true; // Keep message channel open for async responses
});
