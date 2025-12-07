// popup.js

// CONFIG: point this to your backend
const API_BASE_URL = "http://localhost:4000"; // change in production

/**
 * Initialize the popup once DOM is ready.
 */
document.addEventListener("DOMContentLoaded", () => {
  const profileUrlInput = document.getElementById("profile-url");
  const emailInput = document.getElementById("email");
  const tagSelect = document.getElementById("tag-select");
  const customTagInput = document.getElementById("custom-tag-input");
  const addTagBtn = document.getElementById("add-tag-btn");
  const form = document.getElementById("ledger-form");
  const saveBtn = document.getElementById("save-btn");
  const statusText = document.getElementById("status-text");

  if (
    !profileUrlInput ||
    !emailInput ||
    !tagSelect ||
    !customTagInput ||
    !addTagBtn ||
    !form ||
    !saveBtn ||
    !statusText
  ) {
    console.error("Popup DOM elements not found. Check popup.html");
    return;
  }

  // 1. Populate the current tab's URL
  loadCurrentTabUrl(profileUrlInput, statusText);

  // 2. Setup custom tag addition
  addTagBtn.addEventListener("click", () => {
    handleAddCustomTag(customTagInput, tagSelect, statusText);
  });

  // 3. Handle form submission
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    await handleSave({
      profileUrlInput,
      emailInput,
      tagSelect,
      saveBtn,
      statusText
    });
  });
});

/**
 * Loads the active tab URL into the profile URL input.
 */
function loadCurrentTabUrl(profileUrlInput, statusText) {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs[0];

    if (!activeTab || !activeTab.url) {
      setStatus(statusText, "Could not detect current tab URL.", "error");
      return;
    }

    // Optional: ensure it's a LinkedIn profile URL
    if (!activeTab.url.startsWith("https://www.linkedin.com/")) {
      setStatus(statusText, "Not on LinkedIn. URL still loaded.", "error");
    }

    profileUrlInput.value = activeTab.url;
  });
}

/**
 * Adds a custom tag from the input into the tag dropdown.
 */
function handleAddCustomTag(customTagInput, tagSelect, statusText) {
  const newTag = customTagInput.value.trim();
  if (!newTag) {
    setStatus(statusText, "Custom tag is empty.", "error");
    return;
  }

  // Avoid duplicates (case-insensitive)
  const exists = Array.from(tagSelect.options).some(
    (opt) => opt.value.toLowerCase() === newTag.toLowerCase()
  );

  if (exists) {
    setStatus(statusText, "Tag already exists.", "error");
    return;
  }

  const option = document.createElement("option");
  option.value = newTag;
  option.textContent = newTag;
  tagSelect.appendChild(option);
  tagSelect.value = newTag;
  customTagInput.value = "";

  setStatus(statusText, `Added tag "${newTag}".`, "success");
}

/**
 * Handles saving the contact to the backend.
 */
async function handleSave({
  profileUrlInput,
  emailInput,
  tagSelect,
  saveBtn,
  statusText
}) {
  const profileUrl = profileUrlInput.value.trim();
  const email = emailInput.value.trim();
  const tag = tagSelect.value;

  if (!profileUrl) {
    setStatus(statusText, "Profile URL is missing.", "error");
    return;
  }

  if (!isValidEmail(email)) {
    setStatus(statusText, "Please enter a valid email address.", "error");
    return;
  }

  const payload = {
    profileUrl,
    email,
    tags: [tag]
  };

  setLoadingState(saveBtn, statusText, true, "Saving...");

  try {
    const response = await fetch(`${API_BASE_URL}/api/contacts`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errorResponse = await response.json().catch(() => ({}));
      const message =
        errorResponse.message || "Failed to save. Please try again.";
      throw new Error(message);
    }

    setStatus(statusText, "Saved successfully ✅", "success");
  } catch (error) {
    console.error("Error saving contact:", error);
    setStatus(statusText, error.message || "Unexpected error occurred.", "error");
  } finally {
    setLoadingState(saveBtn, statusText, false);
  }
}

/**
 * Basic email validation.
 */
function isValidEmail(email) {
  // Very simple regex; you can improve if needed.
  const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return pattern.test(email);
}

/**
 * Updates the status text with optional type (success/error).
 */
function setStatus(element, message, type = "info") {
  element.textContent = message || "";

  element.classList.remove("status-text--success", "status-text--error");

  if (type === "success") {
    element.classList.add("status-text--success");
  } else if (type === "error") {
    element.classList.add("status-text--error");
  }
}

/**
 * Sets loading / disabled state on the Save button.
 */
function setLoadingState(button, statusText, isLoading, loadingMessage) {
  if (isLoading) {
    button.disabled = true;
    if (loadingMessage) {
      setStatus(statusText, loadingMessage);
    }
  } else {
    button.disabled = false;
  }
}
