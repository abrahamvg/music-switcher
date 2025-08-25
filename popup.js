function refreshList(tabs) {
  const list = document.getElementById("tabsList");
  list.innerHTML = "";

  if (tabs.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No tabs are playing audio.";
    list.appendChild(li);
    return;
  }

  tabs.forEach((tab) => {
    const li = document.createElement("li");
    li.textContent = tab.title;

    const btn = document.createElement("button");
    btn.textContent = "Pause";
    btn.addEventListener("click", () => {
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const audios = document.querySelectorAll("audio, video");
          audios.forEach((media) => media.pause());
        },
      });
    });

    li.appendChild(btn);
    list.appendChild(li);
  });
}

function fetchAudioTabs() {
  chrome.runtime.sendMessage({ type: "GET_PLAYING_TABS" }, (tabs) => {
    if (chrome.runtime.lastError) {
      console.error("Runtime error:", chrome.runtime.lastError);
      refreshList([]);
      return;
    }

    if (tabs) {
      refreshList(tabs);
    } else {
      refreshList([]);
    }
  });
}

function updateVideoStatus() {
  chrome.runtime.sendMessage({ type: "GET_VIDEO_STATUS" }, (response) => {
    const statusElement = document.getElementById("videoStatus");
    const statusDot = document.getElementById("statusDot");
    const thumbnailImage = document.getElementById("thumbnailImage");
    const playBtn = document.getElementById("playBtn");
    const pauseBtn = document.getElementById("pauseBtn");
    const stopBtn = document.getElementById("stopBtn");
    const seekBackBtn = document.getElementById("seekBackBtn");
    const seekForwardBtn = document.getElementById("seekForwardBtn");

    // Check for chrome.runtime.lastError
    if (chrome.runtime.lastError) {
      console.error("Runtime error:", chrome.runtime.lastError);
      statusElement.textContent = "ERROR CONNECTING";
      statusElement.classList.remove("playing");
      statusDot.classList.remove("playing");
      return;
    }

    // Check if response is valid
    if (!response) {
      console.error("No response received");
      statusElement.textContent = "NO RESPONSE";
      statusElement.classList.remove("playing");
      statusDot.classList.remove("playing");
      return;
    }

    // Update control buttons state
    playBtn.disabled = !response.loaded;
    pauseBtn.disabled = !response.loaded;
    stopBtn.disabled = !response.loaded;
    seekBackBtn.disabled = !response.loaded;
    seekForwardBtn.disabled = !response.loaded;

    // Sync button selection states with actual video state
    if (response.loaded) {
      // Clear all button selections first
      playBtn.classList.remove("selected");
      pauseBtn.classList.remove("selected");
      
      // Set button selection based on actual video state
      if (response.state === "Playing") {
        playBtn.classList.add("selected");
      } else if (response.state === "Paused") {
        pauseBtn.classList.add("selected");
      }
      // If stopped or other state, no buttons are selected
    } else {
      // No video loaded, clear all selections
      playBtn.classList.remove("selected");
      pauseBtn.classList.remove("selected");
    }

    // Update status based on response
    if (response.loaded) {
      const title = response.title || "UNKNOWN VIDEO";
      statusElement.textContent = `${response.state.toUpperCase()} - ${title.substring(0, 30)}${title.length > 30 ? '...' : ''}`;

      // Update status styling based on playing state
      if (response.playing) {
        statusElement.classList.add("playing");
        statusDot.classList.add("playing");
      } else {
        statusElement.classList.remove("playing");
        statusDot.classList.remove("playing");
      }

      // Set thumbnail image
      if (response.videoId) {
        thumbnailImage.style.backgroundImage = `url(https://img.youtube.com/vi/${response.videoId}/0.jpg)`;

        // Always add rotation class when video is loaded, but control play state
        if (!thumbnailImage.classList.contains("rotate")) {
          thumbnailImage.classList.add("rotate");
        }
        
        // Control animation play state based on playing status
        if (response.playing) {
          thumbnailImage.classList.remove("paused");
        } else {
          thumbnailImage.classList.add("paused");
        }
      }
    } else {
      statusElement.textContent = "NO VIDEO LOADED";
      statusElement.classList.remove("playing");
      statusDot.classList.remove("playing");
      thumbnailImage.style.backgroundImage = "none";
      thumbnailImage.classList.remove("rotate");
      thumbnailImage.classList.remove("paused");
    }
  });
}

function extractVideoId(url) {
  const regex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
  const match = url.match(regex);
  return match ? match[1] : null;
}

document.addEventListener("DOMContentLoaded", () => {
  fetchAudioTabs();
  updateVideoStatus();

  // Background video controls
  document.getElementById("loadVideoBtn").addEventListener("click", () => {
    const url = document.getElementById("youtubeUrl").value.trim();
    if (!url) {
      alert("Please enter a YouTube URL");
      return;
    }

    const videoId = extractVideoId(url);
    if (!videoId) {
      alert("Please enter a valid YouTube URL");
      return;
    }

    chrome.runtime.sendMessage(
      {
        type: "LOAD_VIDEO",
        videoId: videoId,
        url: url,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          console.error("Runtime error:", chrome.runtime.lastError);
          alert("Error loading video: " + chrome.runtime.lastError.message);
          return;
        }

        if (response && response.success) {
          updateVideoStatus();
        } else {
          alert("Failed to load video: " + (response ? response.error : "Unknown error"));
        }
      }
    );
  });

  document.getElementById("playBtn").addEventListener("click", () => {
    const playBtn = document.getElementById("playBtn");
    const pauseBtn = document.getElementById("pauseBtn");
    
    // Unselect pause button and toggle play button
    pauseBtn.classList.remove("selected");
    
    if (playBtn.classList.contains("selected")) {
      playBtn.classList.remove("selected");
    } else {
      playBtn.classList.add("selected");
    }
    
    chrome.runtime.sendMessage({ type: "PLAY_VIDEO" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Runtime error:", chrome.runtime.lastError);
        return;
      }

      if (response && !response.success) {
        alert("Failed to play video: " + (response.error || "Unknown error"));
        // Revert button state on failure
        playBtn.classList.remove("selected");
      }
      updateVideoStatus();
    });
  });

  document.getElementById("pauseBtn").addEventListener("click", () => {
    const playBtn = document.getElementById("playBtn");
    const pauseBtn = document.getElementById("pauseBtn");
    
    // Unselect play button and toggle pause button
    playBtn.classList.remove("selected");
    
    if (pauseBtn.classList.contains("selected")) {
      pauseBtn.classList.remove("selected");
    } else {
      pauseBtn.classList.add("selected");
    }
    
    chrome.runtime.sendMessage({ type: "PAUSE_VIDEO" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Runtime error:", chrome.runtime.lastError);
        return;
      }

      if (response && !response.success) {
        alert("Failed to pause video: " + (response.error || "Unknown error"));
        // Revert button state on failure
        pauseBtn.classList.remove("selected");
      }
      updateVideoStatus();
    });
  });

  document.getElementById("stopBtn").addEventListener("click", () => {
    const playBtn = document.getElementById("playBtn");
    const pauseBtn = document.getElementById("pauseBtn");
    
    // Stop always unselects both play and pause buttons
    playBtn.classList.remove("selected");
    pauseBtn.classList.remove("selected");
    
    chrome.runtime.sendMessage({ type: "STOP_VIDEO" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Runtime error:", chrome.runtime.lastError);
        return;
      }

      if (response && !response.success) {
        alert("Failed to stop video: " + (response.error || "Unknown error"));
      } else {
        document.getElementById("youtubeUrl").value = "";
      }
      updateVideoStatus();
    });
  });

  document.getElementById("seekForwardBtn").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "SEEK_FORWARD" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Runtime error:", chrome.runtime.lastError);
        return;
      }

      if (response && !response.success) {
        alert("Failed to seek forward: " + (response.error || "Unknown error"));
      }
    });
  });

  document.getElementById("seekBackBtn").addEventListener("click", () => {
    chrome.runtime.sendMessage({ type: "SEEK_BACKWARD" }, (response) => {
      if (chrome.runtime.lastError) {
        console.error("Runtime error:", chrome.runtime.lastError);
        return;
      }

      if (response && !response.success) {
        alert("Failed to seek backward: " + (response.error || "Unknown error"));
      }
    });
  });

  // Listen for background script notifications about tab changes
  // This replaces constant polling with event-driven updates
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === "TABS_UPDATED") {
      // Refresh the tabs list when background notifies us of changes
      refreshList(message.tabs);
    } else if (message.type === "VIDEO_STATUS_UPDATED") {
      // Update video status when background notifies us of changes
      updateVideoStatus();
    }
  });
});
