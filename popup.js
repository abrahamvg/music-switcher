function refreshList(tabs) {
  const list = document.getElementById("tabsList");
  list.innerHTML = "";

  if (tabs.length === 0) {
    const li = document.createElement("li");
    li.textContent = "No tabs are playing audio.";
    list.appendChild(li);
    return;
  }

  tabs.forEach(tab => {
    const li = document.createElement("li");
    li.textContent = tab.title;

    const btn = document.createElement("button");
    btn.textContent = "Pause";
    btn.addEventListener("click", () => {
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => {
          const audios = document.querySelectorAll("audio, video");
          audios.forEach(media => media.pause());
        }
      });
    });

    li.appendChild(btn);
    list.appendChild(li);
  });
}

function fetchAudioTabs() {
  chrome.runtime.sendMessage({ type: "GET_PLAYING_TABS" }, (tabs) => {
    refreshList(tabs);
  });
}

document.addEventListener("DOMContentLoaded", fetchAudioTabs);
