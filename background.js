let playingTabs = {}; // key = tabId, value = tab info

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (typeof changeInfo.audible !== "undefined") {
    if (changeInfo.audible) {
      // Tab started playing audio
      playingTabs[tabId] = {
        id: tab.id,
        title: tab.title,
        url: tab.url
      };
    } else {
      // Tab stopped playing audio
      delete playingTabs[tabId];
    }
  }
});

// Remove closed tabs from our list
chrome.tabs.onRemoved.addListener(tabId => {
  delete playingTabs[tabId];
});

// Allow popup.js to request current list
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "GET_PLAYING_TABS") {
    sendResponse(Object.values(playingTabs));
  }
});
