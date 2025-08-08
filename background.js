let playingTabs = {}; // key = tabId, value = tab info
let backgroundVideo = {
  tabId: null,
  isLoaded: false,
  isPlaying: false,
  isPaused: false,
  videoId: null,
  title: null,
  url: null,
  wasPlayingBeforePause: false
};

// Create or get the background video tab
async function ensureBackgroundVideoTab() {
  if (backgroundVideo.tabId) {
    try {
      await chrome.tabs.get(backgroundVideo.tabId);
      return backgroundVideo.tabId;
    } catch (error) {
      // Tab doesn't exist anymore
      backgroundVideo.tabId = null;
    }
  }

  // Create new background tab
  const tab = await chrome.tabs.create({
    url: chrome.runtime.getURL('player.html'),
    active: false,
    pinned: true
  });
  
  backgroundVideo.tabId = tab.id;
  
  // Briefly activate the tab to ensure it loads properly, then deactivate
  setTimeout(async () => {
    try {
      await chrome.tabs.update(tab.id, { active: true });
      setTimeout(async () => {
        // Switch back to the original tab
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs.length > 0 && tabs[0].id !== tab.id) {
          await chrome.tabs.update(tabs[0].id, { active: true });
        }
      }, 500);
    } catch (error) {
      console.log('Could not briefly activate background tab:', error);
    }
  }, 100);
  
  return tab.id;
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (typeof changeInfo.audible !== "undefined") {
    if (changeInfo.audible) {
      // Tab started playing audio
      if (tabId !== backgroundVideo.tabId) {
        playingTabs[tabId] = {
          id: tab.id,
          title: tab.title,
          url: tab.url
        };
        
        // Pause background video if it's playing
        if (backgroundVideo.isPlaying && !backgroundVideo.isPaused) {
          pauseBackgroundVideo();
          backgroundVideo.wasPlayingBeforePause = true;
        }
      }
    } else {
      // Tab stopped playing audio
      if (tabId !== backgroundVideo.tabId) {
        delete playingTabs[tabId];
        
        // Resume background video if no other tabs are playing and it was playing before
        if (Object.keys(playingTabs).length === 0 && backgroundVideo.wasPlayingBeforePause) {
          setTimeout(() => {
            // Double check no tabs are playing after a short delay
            if (Object.keys(playingTabs).length === 0) {
              resumeBackgroundVideo();
              backgroundVideo.wasPlayingBeforePause = false;
            }
          }, 500);
        }
      }
    }
  }
});

// Remove closed tabs from our list
chrome.tabs.onRemoved.addListener(tabId => {
  delete playingTabs[tabId];
  
  if (tabId === backgroundVideo.tabId) {
    // Background video tab was closed, reset state
    backgroundVideo = {
      tabId: null,
      isLoaded: false,
      isPlaying: false,
      isPaused: false,
      videoId: null,
      title: null,
      url: null,
      wasPlayingBeforePause: false
    };
  }
});

async function pauseBackgroundVideo() {
  if (backgroundVideo.tabId && backgroundVideo.isPlaying) {
    try {
      await chrome.tabs.sendMessage(backgroundVideo.tabId, { type: 'PAUSE_VIDEO' });
      backgroundVideo.isPaused = true;
    } catch (error) {
      console.error('Error pausing background video:', error);
    }
  }
}

async function resumeBackgroundVideo() {
  if (backgroundVideo.tabId && backgroundVideo.isLoaded && backgroundVideo.isPaused) {
    try {
      await chrome.tabs.sendMessage(backgroundVideo.tabId, { type: 'PLAY_VIDEO' });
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
          const tabId = await ensureBackgroundVideoTab();
          
          // Wait a bit for the tab to load
          setTimeout(async () => {
            try {
              await chrome.tabs.sendMessage(tabId, {
                type: 'LOAD_VIDEO',
                videoId: request.videoId
              });
              
              backgroundVideo.videoId = request.videoId;
              backgroundVideo.url = request.url;
              backgroundVideo.isLoaded = true;
              backgroundVideo.isPlaying = false;
              backgroundVideo.isPaused = false;
              backgroundVideo.title = `YouTube Video ${request.videoId}`;
              
              sendResponse({ success: true });
            } catch (error) {
              console.error('Error loading video:', error);
              sendResponse({ success: false, error: error.message });
            }
          }, 1000);
          
          return true; // Keep message channel open for async response
          
        case "PLAY_VIDEO":
          if (backgroundVideo.tabId && backgroundVideo.isLoaded) {
            try {
              await chrome.tabs.sendMessage(backgroundVideo.tabId, { type: 'PLAY_VIDEO' });
              backgroundVideo.isPlaying = true;
              backgroundVideo.isPaused = false;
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
          if (backgroundVideo.tabId && backgroundVideo.isLoaded) {
            try {
              await chrome.tabs.sendMessage(backgroundVideo.tabId, { type: 'PAUSE_VIDEO' });
              backgroundVideo.isPlaying = false;
              backgroundVideo.isPaused = true;
              backgroundVideo.wasPlayingBeforePause = false; // Manual pause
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
          if (backgroundVideo.tabId) {
            try {
              await chrome.tabs.sendMessage(backgroundVideo.tabId, { type: 'STOP_VIDEO' });
              backgroundVideo.isLoaded = false;
              backgroundVideo.isPlaying = false;
              backgroundVideo.isPaused = false;
              backgroundVideo.videoId = null;
              backgroundVideo.title = null;
              backgroundVideo.url = null;
              backgroundVideo.wasPlayingBeforePause = false;
              sendResponse({ success: true });
            } catch (error) {
              sendResponse({ success: false, error: error.message });
            }
          } else {
            sendResponse({ success: false, error: 'No video tab' });
          }
          return true; // Keep message channel open
          break;
          
        case "PLAYER_READY":
          backgroundVideo.isLoaded = true;
          console.log('Background video player ready');
          break;
          
        case "PLAYER_STATE_CHANGE":
          backgroundVideo.isPlaying = request.isPlaying;
          console.log('Player state changed:', request.state, 'isPlaying:', request.isPlaying);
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
