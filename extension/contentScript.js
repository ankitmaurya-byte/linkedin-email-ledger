// contentScript.js

// CONFIG: point this to your backend (behind nginx later)
const API_BASE_URL = "http://localhost:4000"; // update when using nginx reverse proxy

const POSITION_KEY = "linkedin-ledger-panel-position";

(() => {
  let currentProfileUrl = null;

  function init() {
    createPanelIfNeeded();
    handleUrlChange(window.location.href);

    // LinkedIn is SPA → URL changes without full reload.
    let lastHref = window.location.href;
    setInterval(() => {
      const href = window.location.href;
      if (href !== lastHref) {
        lastHref = href;
        handleUrlChange(href);
      }
    }, 1000);
  }

  /**
   * Only respond when we're on a profile URL (linkedin.com/in/...).
   */
  function handleUrlChange(href) {
    if (!href.startsWith("https://www.linkedin.com/in/")) {
      updatePanelVisibility(false);
      return;
    }

    updatePanelVisibility(true);

    // Only react if profile URL actually changed.
    if (href === currentProfileUrl) return;
    currentProfileUrl = href;

    const elements = getPanelElements();
    if (!elements) return;

    const {
      profileUrlInput,
      nameInput,
      bioInput,
      companyInput,
      emailInput,
      phoneInput,
      tagSelect,
      customFieldInput
    } = elements;

    profileUrlInput.value = currentProfileUrl;

    // Reset fields for new profile
    nameInput.value = "";
    bioInput.value = "";
    companyInput.value = "";
    emailInput.value = "";
    phoneInput.value = "";
    tagSelect.value = "Founder";
    customFieldInput.value = "";
    renderCustomFields([]);

    // Try to extract data from LinkedIn DOM
    const profileData = extractProfileData();
    if (profileData.name) nameInput.value = profileData.name;
    if (profileData.bio) bioInput.value = profileData.bio;
    if (profileData.company) companyInput.value = profileData.company;

    setStatus("Ready for this profile.", "info");
  }

  /**
   * Create panel root + inner HTML once.
   */
  function createPanelIfNeeded() {
    if (document.getElementById("le-panel-root")) return;

    const root = document.createElement("div");
    root.id = "le-panel-root";
    root.style.position = "fixed";

    // Default position; may be overridden by saved position
    root.style.top = "88px";
    root.style.left = "20px";

    root.innerHTML = `
      <div class="le-panel">
        <header class="le-panel-header">
          <div>
            <div class="le-panel-title">LinkedIn Ledger</div>
            <div class="le-panel-subtitle">Save profile, contacts & notes</div>
          </div>
        </header>

        <div class="le-field">
          <span class="le-field-label">Name</span>
          <input id="le-name" type="text" class="le-input" placeholder="Person's name" />
        </div>

        <div class="le-field">
          <span class="le-field-label">Bio / Headline</span>
          <input id="le-bio" type="text" class="le-input" placeholder="e.g. Founder at X, ex-Y" />
        </div>

        <div class="le-field">
          <span class="le-field-label">Company</span>
          <input id="le-company" type="text" class="le-input" placeholder="Current company" />
        </div>

        <div class="le-field">
          <span class="le-field-label">Profile URL</span>
          <input id="le-profile-url" type="text" class="le-input" readonly />
        </div>

        <div class="le-field">
          <span class="le-field-label">Email</span>
          <input id="le-email" type="email" class="le-input" placeholder="name@example.com" />
        </div>

        <div class="le-field">
          <span class="le-field-label">Phone number</span>
          <input id="le-phone" type="text" class="le-input" placeholder="+91 98765 43210" />
        </div>

        <div class="le-field">
          <span class="le-field-label">Tag</span>
          <select id="le-tag-select" class="le-select">
            <option value="Founder">Founder</option>
            <option value="HR">HR</option>
            <option value="Developer">Developer</option>
          </select>

          <div class="le-custom-tag-row">
            <input id="le-custom-tag-input" type="text" class="le-input" placeholder="Custom tag (e.g. Investor)" />
            <button id="le-add-tag-btn" type="button" class="le-btn le-btn-secondary">Add</button>
          </div>
        </div>

        <div class="le-field">
          <span class="le-field-label">Custom fields / notes</span>
          <div class="le-custom-field-row">
            <input id="le-custom-field-input" type="text" class="le-input" placeholder="Note or extra info" />
            <button id="le-add-custom-field-btn" type="button" class="le-btn le-btn-secondary">Add</button>
          </div>
          <div id="le-custom-fields-list" class="le-custom-fields-list"></div>
        </div>

        <div class="le-actions">
          <button id="le-save-btn" type="button" class="le-btn le-btn-primary">Save</button>
          <span id="le-status" class="le-status"></span>
        </div>
      </div>
    `;

    document.body.appendChild(root);

    restorePanelPosition(root);
    makePanelDraggable(root);
    attachPanelEventHandlers();
  }

  /**
   * Make the root draggable; persist position in localStorage.
   */
  function makePanelDraggable(root) {
    const panel = root.querySelector(".le-panel");
    const header = panel.querySelector(".le-panel-header") || panel;

    header.style.cursor = "move";

    let isDragging = false;
    let offsetX = 0;
    let offsetY = 0;

    header.addEventListener("mousedown", (event) => {
      isDragging = true;
      const rect = root.getBoundingClientRect();
      offsetX = event.clientX - rect.left;
      offsetY = event.clientY - rect.top;

      document.addEventListener("mousemove", onMouseMove);
      document.addEventListener("mouseup", onMouseUp);

      event.preventDefault();
    });

    function onMouseMove(event) {
      if (!isDragging) return;

      let left = event.clientX - offsetX;
      let top = event.clientY - offsetY;

      const maxLeft = window.innerWidth - panel.offsetWidth - 8;
      const maxTop = window.innerHeight - panel.offsetHeight - 8;

      left = Math.max(8, Math.min(left, maxLeft));
      top = Math.max(8, Math.min(top, maxTop));

      root.style.left = `${left}px`;
      root.style.top = `${top}px`;

      savePanelPosition(top, left);
    }

    function onMouseUp() {
      if (!isDragging) return;
      isDragging = false;
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
    }
  }

  function savePanelPosition(top, left) {
    try {
      localStorage.setItem(POSITION_KEY, JSON.stringify({ top, left }));
    } catch (e) {
      // ignore
    }
  }

  function restorePanelPosition(root) {
    try {
      const raw = localStorage.getItem(POSITION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.top === "number" &&
        typeof parsed.left === "number"
      ) {
        root.style.top = `${parsed.top}px`;
        root.style.left = `${parsed.left}px`;
      }
    } catch (e) {
      // ignore
    }
  }

  function updatePanelVisibility(visible) {
    const root = document.getElementById("le-panel-root");
    if (!root) return;
    root.style.display = visible ? "block" : "none";
  }

  /**
   * Grab DOM refs.
   */
  function getPanelElements() {
    const nameInput = document.getElementById("le-name");
    const bioInput = document.getElementById("le-bio");
    const companyInput = document.getElementById("le-company");
    const profileUrlInput = document.getElementById("le-profile-url");
    const emailInput = document.getElementById("le-email");
    const phoneInput = document.getElementById("le-phone");
    const tagSelect = document.getElementById("le-tag-select");
    const customTagInput = document.getElementById("le-custom-tag-input");
    const addTagBtn = document.getElementById("le-add-tag-btn");
    const customFieldInput = document.getElementById("le-custom-field-input");
    const addCustomFieldBtn = document.getElementById("le-add-custom-field-btn");
    const customFieldsList = document.getElementById("le-custom-fields-list");
    const saveBtn = document.getElementById("le-save-btn");
    const status = document.getElementById("le-status");

    if (
      !nameInput ||
      !bioInput ||
      !companyInput ||
      !profileUrlInput ||
      !emailInput ||
      !phoneInput ||
      !tagSelect ||
      !customTagInput ||
      !addTagBtn ||
      !customFieldInput ||
      !addCustomFieldBtn ||
      !customFieldsList ||
      !saveBtn ||
      !status
    ) {
      console.error("[LinkedIn Ledger] Panel elements missing");
      return null;
    }

    return {
      nameInput,
      bioInput,
      companyInput,
      profileUrlInput,
      emailInput,
      phoneInput,
      tagSelect,
      customTagInput,
      addTagBtn,
      customFieldInput,
      addCustomFieldBtn,
      customFieldsList,
      saveBtn,
      status
    };
  }

  /**
   * Events: add tag, add custom field, save.
   */
  function attachPanelEventHandlers() {
    const elements = getPanelElements();
    if (!elements) return;

    const {
      customTagInput,
      tagSelect,
      addTagBtn,
      customFieldInput,
      addCustomFieldBtn,
      saveBtn
    } = elements;

    addTagBtn.addEventListener("click", () => {
      const newTag = customTagInput.value.trim();
      if (!newTag) {
        setStatus("Custom tag is empty.", "error");
        return;
      }

      const exists = Array.from(tagSelect.options).some(
        (opt) => opt.value.toLowerCase() === newTag.toLowerCase()
      );

      if (exists) {
        setStatus("Tag already exists.", "error");
        return;
      }

      const option = document.createElement("option");
      option.value = newTag;
      option.textContent = newTag;
      tagSelect.appendChild(option);
      tagSelect.value = newTag;
      customTagInput.value = "";
      setStatus(`Added tag "${newTag}".`, "success");
    });

    addCustomFieldBtn.addEventListener("click", () => {
      const text = customFieldInput.value.trim();
      if (!text) {
        setStatus("Custom field is empty.", "error");
        return;
      }
      const fields = getCustomFields();
      fields.push(text);
      customFieldInput.value = "";
      renderCustomFields(fields);
      setStatus("Added custom field.", "success");
    });

    saveBtn.addEventListener("click", () => {
      handleSave();
    });
  }

  /**
   * Extract name, headline, company from LinkedIn DOM (best-effort).
   */
  function extractProfileData() {
    const text = (el) => (el ? el.innerText.trim() : "");

    // Name
    let name =
      text(document.querySelector("h1.text-heading-xlarge")) ||
      text(document.querySelector("h1"));

    // Headline / bio
    let bio =
      text(
        document.querySelector(
          ".pv-text-details__left-panel .text-body-medium.break-words"
        )
      ) ||
      text(document.querySelector("div.text-body-medium.break-words"));

    // Company (very heuristic – you can tune it)
    let company = "";
    const possibleCompanySelectors = [
      'section[id*="experience"] li div span[aria-hidden="true"]',
      '.pv-entity__summary-info h3 span[aria-hidden="true"]',
      '.pv-top-card--experience-list li span[aria-hidden="true"]'
    ];
    for (const selector of possibleCompanySelectors) {
      const el = document.querySelector(selector);
      if (el && el.innerText.trim()) {
        company = el.innerText.trim();
        break;
      }
    }

    return { name, bio, company };
  }

  /**
   * Render custom fields list.
   */
  function renderCustomFields(fields) {
    const elements = getPanelElements();
    if (!elements) return;

    const { customFieldsList } = elements;
    customFieldsList.innerHTML = "";

    fields.forEach((textValue, index) => {
      const item = document.createElement("div");
      item.className = "le-custom-field-item";

      const span = document.createElement("span");
      span.className = "le-custom-field-text";
      span.textContent = textValue;

      const btn = document.createElement("button");
      btn.className = "le-custom-field-remove";
      btn.textContent = "×";
      btn.title = "Remove";
      btn.addEventListener("click", () => {
        const current = getCustomFields();
        current.splice(index, 1);
        renderCustomFields(current);
      });

      item.appendChild(span);
      item.appendChild(btn);
      customFieldsList.appendChild(item);
    });

    customFieldsList.dataset.fields = JSON.stringify(fields);
  }

  function getCustomFields() {
    const elements = getPanelElements();
    if (!elements) return [];
    const { customFieldsList } = elements;

    try {
      const raw = customFieldsList.dataset.fields || "[]";
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
      return [];
    } catch {
      return [];
    }
  }

  /**
   * Save current data to backend.
   * No loader: just quick success/error message.
   */
  async function handleSave() {
    const elements = getPanelElements();
    if (!elements) return;

    const {
      nameInput,
      bioInput,
      companyInput,
      profileUrlInput,
      emailInput,
      phoneInput,
      tagSelect
    } = elements;

    const profileUrl = profileUrlInput.value.trim();
    const name = nameInput.value.trim();
    const bio = bioInput.value.trim();
    const company = companyInput.value.trim();
    const email = emailInput.value.trim();
    const phoneNumber = phoneInput.value.trim();
    const tag = tagSelect.value;
    const customFields = getCustomFields();

    if (!profileUrl) {
      setStatus("Profile URL is missing.", "error");
      return;
    }

    if (!isValidEmail(email)) {
      setStatus("Please enter a valid email address.", "error");
      return;
    }

    const payload = {
      profileUrl,
      name,
      bio,
      company,
      email,
      phoneNumber,
      tags: [tag],
      customFields
    };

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

      // No loader, just quick success message
      setStatus("Saved successfully ✅", "success");
    } catch (error) {
      console.error("[LinkedIn Ledger] Error saving contact:", error);
      setStatus(error.message || "Unexpected error occurred.", "error");
    }
  }

  function isValidEmail(email) {
    if (!email) return false;
    const pattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return pattern.test(email);
  }

  function setStatus(message, type = "info") {
    const elements = getPanelElements();
    if (!elements) return;
    const { status } = elements;

    status.textContent = message || "";

    status.classList.remove("le-status--success", "le-status--error");
    if (type === "success") {
      status.classList.add("le-status--success");
    } else if (type === "error") {
      status.classList.add("le-status--error");
    }
  }

  init();
})();
