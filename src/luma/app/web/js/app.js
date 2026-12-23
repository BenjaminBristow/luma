(() => {
  "use strict";

  const $ = (selector) => document.querySelector(selector);
  const elements = {
    connection: $("#connection-label"),
    category: $("#category-select"),
    preset: $("#preset-select"),
    chooseFolder: $("#choose-folder"),
    addPhotos: $("#add-photos"),
    emptyAddPhotos: $("#empty-add-photos"),
    refreshFolder: $("#refresh-folder"),
    clearPhotos: $("#clear-photos"),
    photoCountChip: $("#photo-count-chip"),
    previewStatus: $("#preview-status"),
    stage: $("#comparison-stage"),
    emptyState: $("#comparison-empty"),
    beforeImage: $("#before-image"),
    afterImage: $("#after-image"),
    afterClip: $("#after-clip"),
    divider: $("#comparison-divider"),
    range: $("#comparison-range"),
    beforeLabel: $("#before-label"),
    afterLabel: $("#after-label"),
    filename: $("#preview-filename"),
    fileFormat: $("#file-format"),
    previewIndex: $("#preview-index"),
    filmstrip: $("#filmstrip"),
    filmstripSubtitle: $("#filmstrip-subtitle"),
    filmstripCount: $("#filmstrip-count"),
    carouselPrev: $("#carousel-prev"),
    carouselNext: $("#carousel-next"),
    activeCategory: $("#active-category"),
    activePresetName: $("#active-preset-name"),
    activePresetDescription: $("#active-preset-description"),
    folderName: $("#folder-name"),
    selectedImageName: $("#selected-image-name"),
    loadedImageCount: $("#loaded-image-count"),
    exportButton: $("#export-photos"),
    exportProgressWrap: $("#export-progress-wrap"),
    exportStatus: $("#export-status"),
    exportPercent: $("#export-percent"),
    exportProgressBar: $("#export-progress-bar"),
    openOutput: $("#open-output"),
    footerMessage: $("#footer-message"),
    toastRegion: $("#toast-region"),
    presetTab: $("#preset-tab"),
    manualTab: $("#manual-tab"),
    manageTab: $("#manage-tab"),
    helpTab: $("#help-tab"),
    manualWorkspace: $("#manual-workspace"),
    manageWorkspace: $("#manage-workspace"),
    helpWorkspace: $("#help-workspace"),
    presetWorkspace: $(".workspace-grid"),
    presetControls: $(".preset-controls"),
    toolbarSeparator: $(".toolbar-separator"),
    manualCategory: $("#manual-category"),
    manualPreset: $("#manual-preset"),
    manualSliders: $("#manual-sliders"),
    manualBefore: $("#manual-before"),
    manualAfter: $("#manual-after"),
    manualDivider: $("#manual-divider"),
    manualPreviewEmpty: $("#manual-preview-empty"),
    manualPreviewStatus: $("#manual-preview-status"),
    manualPreviewStage: $("#manual-preview-stage"),
    manualPhotoName: $("#manual-photo-name"),
    manualExportBottom: $("#manual-export-bottom"),
    exportFolderInputs: [
      $("#preset-export-folder-input"),
      $("#export-folder-input"),
    ].filter(Boolean),
    exportFolderNameInputs: [
      $("#preset-export-folder-name-input"),
      $("#export-folder-name-input"),
    ].filter(Boolean),
    exportNameInputs: [
      $("#preset-export-name-input"),
      $("#export-name-input"),
    ].filter(Boolean),
    exportPathHints: [
      $("#preset-export-path-hint"),
      $("#export-path-hint"),
    ].filter(Boolean),
    chooseExportFolderBtns: [
      $("#preset-choose-export-folder"),
      $("#choose-export-folder"),
    ].filter(Boolean),
    clearExportFolderBtns: [
      $("#preset-clear-export-folder"),
      $("#clear-export-folder"),
    ].filter(Boolean),
    // Preset manager & modal
    openSavePreset: $("#open-save-preset"),
    savePresetModal: $("#save-preset-modal"),
    closeSavePreset: $("#close-save-preset"),
    cancelSavePreset: $("#cancel-save-preset"),
    savePresetForm: $("#save-preset-form"),
    savePresetName: $("#save-preset-name"),
    savePresetFolder: $("#save-preset-folder"),
    modalNewFolderName: $("#modal-new-folder-name"),
    modalCreateFolderBtn: $("#modal-create-folder-btn"),
    newFolderInput: $("#new-folder-input"),
    createFolderBtn: $("#create-folder-btn"),
    manageFoldersGrid: $("#manage-folders-grid"),
    userPresetsPathBanner: $("#user-presets-path-banner"),
    // Help live paths
    helpLiveInput: $("#help-live-input"),
    helpLiveOutput: $("#help-live-output"),
    helpLivePresets: $("#help-live-presets"),
  };

  const state = {
    inputFolder: { name: "Not selected", path: "" },
    defaultOutputFolder: "",
    photos: [],
    selectedIndex: 0,
    categories: [],
    presets: {},
    userFolders: [],
    userPresets: [],
    userPresetsPath: "",
    selectedPreset: null,
    processing: false,
    lastPreview: null,
    activeWorkspace: "preset",
    manualPreset: null,
    manualSettings: {},
    manualComparePosition: 50,
    manualPreviewTimer: null,
    manualPreviewSequence: 0,
    manualExporting: false,
    selectedExportFolder: "",
    customExportFolderName: "",
    customExportName: "",
    draggedPresetName: null,
  };

  let previewRequestId = 0;
  let statusPollHandle = null;

  const api = () => {
    if (!window.pywebview || !window.pywebview.api) {
      throw new Error("Luma's desktop bridge is not ready yet.");
    }
    return window.pywebview.api;
  };

  async function callApi(method, ...args) {
    const bridge = api();
    if (typeof bridge[method] !== "function") {
      throw new Error(`The Python bridge does not provide "${method}".`);
    }
    return bridge[method](...args);
  }

  function displayName(value) {
    return String(value || "")
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function showToast(message, isError = false) {
    const toast = document.createElement("div");
    toast.className = `toast${isError ? " is-error" : ""}`;
    toast.textContent = message;
    elements.toastRegion.appendChild(toast);
    window.setTimeout(() => toast.remove(), 3600);
  }

  function setConnection(connected, message) {
    elements.connection.textContent = message;
    const dot = document.querySelector(".topbar-center .live-dot");
    if (dot) {
      dot.style.background = connected ? "var(--accent)" : "var(--danger)";
      dot.style.boxShadow = connected ? "0 0 12px rgba(213,255,95,.35)" : "none";
    }
  }

  function setPreviewStatus(message, mode = "") {
    elements.previewStatus.classList.remove("is-rendering", "is-ready");
    if (mode) elements.previewStatus.classList.add(mode);
    elements.previewStatus.innerHTML = "";
    const dot = document.createElement("span");
    dot.className = "status-dot";
    const label = document.createElement("span");
    label.textContent = message;
    elements.previewStatus.append(dot, label);
  }

  function selectedPhoto() {
    return state.photos[state.selectedIndex] || null;
  }

  function currentPreset() {
    for (const category of state.categories) {
      const match = (state.presets[category] || []).find(
        (preset) => preset.name === state.selectedPreset
      );
      if (match) return match;
    }
    return null;
  }

  function inferSelectedCategory() {
    const matchingCategory = state.categories.find((category) =>
      (state.presets[category] || []).some(
        (preset) => preset.name === state.selectedPreset
      )
    );
    return matchingCategory || state.categories[0] || "";
  }

  function updateHelpPaths() {
    if (elements.helpLiveInput) {
      elements.helpLiveInput.textContent = state.inputFolder?.path || "Not selected";
    }
    if (elements.helpLiveOutput) {
      elements.helpLiveOutput.textContent = state.selectedExportFolder.trim()
        || state.defaultOutputFolder
        || "Default (Luma_Output/)";
    }
    if (elements.helpLivePresets) {
      elements.helpLivePresets.textContent = state.userPresetsPath || "Pictures/Luma/user_presets.json";
    }
  }

  function applyPresetsPayload(payload) {
    if (!payload) return;
    if (Array.isArray(payload.categories)) state.categories = payload.categories;
    if (payload.presets) state.presets = payload.presets;
    if (Array.isArray(payload.user_folders)) state.userFolders = payload.user_folders;
    if (Array.isArray(payload.user_presets)) state.userPresets = payload.user_presets;
    if (payload.user_presets_path) state.userPresetsPath = payload.user_presets_path;

    renderPresetControls();
    populateManualSelectors();
    renderManageWorkspace();
    populateSavePresetFolders();
    updateHelpPaths();
  }

  function syncExportInputs() {
    const baseFolder = state.selectedExportFolder.trim()
      || state.defaultOutputFolder
      || "Luma_Output/";
    const folderName = state.customExportFolderName.trim();
    const previewPath = folderName
      ? `${baseFolder}/${folderName}`
      : `${baseFolder}/<auto-generated folder>`;

    elements.exportFolderInputs.forEach((input) => {
      input.value = state.selectedExportFolder;
    });
    elements.exportFolderNameInputs.forEach((input) => {
      if (input.value !== state.customExportFolderName) {
        input.value = state.customExportFolderName;
      }
    });
    elements.exportNameInputs.forEach((input) => {
      if (input.value !== state.customExportName) {
        input.value = state.customExportName;
      }
    });
    elements.exportPathHints.forEach((hint) => {
      hint.textContent = `Saving to: ${previewPath}`;
    });
    updateHelpPaths();
  }

  function getExportOptions() {
    return {
      customOutputDir: state.selectedExportFolder.trim() || null,
      customFolderName: state.customExportFolderName.trim() || null,
      customName: state.customExportName.trim() || null,
    };
  }

  function setSelectOptions(select, items, valueOf, labelOf, selectedValue) {
    select.replaceChildren();
    for (const item of items) {
      const option = document.createElement("option");
      option.value = valueOf(item);
      option.textContent = labelOf(item);
      select.appendChild(option);
    }
    if (selectedValue != null && [...select.options].some((option) => option.value === selectedValue)) {
      select.value = selectedValue;
    }
    select.disabled = items.length === 0 || state.processing;
  }

  function renderPresetControls() {
    setSelectOptions(
      elements.category,
      state.categories,
      (category) => category,
      (category) => displayName(category),
      inferSelectedCategory()
    );

    const category = elements.category.value;
    const categoryPresets = state.presets[category] || [];
    setSelectOptions(
      elements.preset,
      categoryPresets,
      (preset) => preset.name,
      (preset) => preset.display_name || displayName(preset.name),
      state.selectedPreset
    );

    const active = currentPreset();
    elements.activeCategory.textContent = active
      ? `${displayName(active.category).toUpperCase()} COLLECTION`
      : "PRESET COLLECTION";
    elements.activePresetName.textContent = active
      ? (active.display_name || displayName(active.name))
      : "Choose your look";
    elements.activePresetDescription.textContent = active
      ? "This look is ready to preview. Compare the original and edited image using the slider."
      : "Select a preset to see its effect on your photograph.";
  }

  function renderPhotoDetails() {
    const photo = selectedPhoto();
    const count = state.photos.length;
    elements.photoCountChip.textContent = `${count} ${count === 1 ? "photo" : "photos"}`;
    elements.filmstripCount.textContent = `${String(count).padStart(2, "0")} FRAMES`;
    elements.loadedImageCount.textContent = String(count);
    elements.folderName.textContent = state.inputFolder?.name || "Not selected";
    elements.selectedImageName.textContent = photo?.name || "—";
    elements.filename.textContent = photo ? photo.name.toUpperCase() : "NO IMAGE SELECTED";
    elements.fileFormat.textContent = photo?.name?.includes(".")
      ? photo.name.split(".").pop().toUpperCase()
      : "—";
    elements.previewIndex.textContent = photo
      ? `FRAME ${String(state.selectedIndex + 1).padStart(2, "0")} / ${String(count).padStart(2, "0")}`
      : "FRAME — / —";
    elements.filmstripSubtitle.textContent = state.inputFolder?.path
      ? state.inputFolder.path
      : "Your input folder, all in one place";
    elements.exportButton.disabled = count === 0 || !state.selectedPreset || state.processing;
    elements.clearPhotos.disabled = count === 0 || state.processing;
    updateHelpPaths();
  }

  function renderFilmstrip() {
    elements.filmstrip.replaceChildren();
    if (!state.photos.length) {
      const empty = document.createElement("div");
      empty.className = "filmstrip-empty";
      empty.textContent = "Your imported images will appear here.";
      elements.filmstrip.appendChild(empty);
      return;
    }

    state.photos.forEach((photo, index) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = `photo-card${index === state.selectedIndex ? " is-selected" : ""}`;
      card.setAttribute("aria-label", `Select photo ${index + 1}: ${photo.name}`);
      card.setAttribute("aria-pressed", index === state.selectedIndex ? "true" : "false");

      const image = document.createElement("img");
      image.className = "photo-thumb";
      image.src = photo.uri;
      image.alt = "";
      image.draggable = false;

      const selectedMark = document.createElement("span");
      selectedMark.className = "photo-selected-mark";
      selectedMark.textContent = "✓";

      const bottom = document.createElement("span");
      bottom.className = "photo-card-bottom";
      const number = document.createElement("span");
      number.className = "photo-number";
      number.textContent = String(index + 1).padStart(2, "0");
      const name = document.createElement("span");
      name.className = "photo-name";
      name.textContent = photo.name;
      bottom.append(number, name);
      card.append(image, selectedMark, bottom);
      card.addEventListener("click", () => choosePhoto(index));
      elements.filmstrip.appendChild(card);
    });

    const selected = elements.filmstrip.querySelector(".photo-card.is-selected");
    if (selected) {
      const strip = elements.filmstrip;
      const stripRect = strip.getBoundingClientRect();
      const cardRect = selected.getBoundingClientRect();
      const visibleLeft = stripRect.left + strip.clientLeft;
      const visibleRight = visibleLeft + strip.clientWidth;

      if (cardRect.left < visibleLeft) {
        strip.scrollTo({ left: strip.scrollLeft + cardRect.left - visibleLeft, behavior: "smooth" });
      } else if (cardRect.right > visibleRight) {
        strip.scrollTo({ left: strip.scrollLeft + cardRect.right - visibleRight, behavior: "smooth" });
      }
    }
  }

  function setComparisonPosition(value) {
    const clamped = Math.max(0, Math.min(100, Number(value) || 0));
    elements.afterClip.style.clipPath = `inset(0 0 0 ${clamped}%)`;
    elements.divider.style.left = `${clamped}%`;
    elements.range.value = String(clamped);
  }

  function resetComparison() {
    state.lastPreview = null;
    elements.beforeImage.removeAttribute("src");
    elements.afterImage.removeAttribute("src");
    elements.beforeImage.style.display = "none";
    elements.afterClip.style.display = "none";
    elements.divider.style.display = "none";
    elements.range.style.display = "none";
    elements.beforeLabel.style.display = "none";
    elements.afterLabel.style.display = "none";
    elements.emptyState.classList.remove("is-hidden");
    setPreviewStatus(state.photos.length ? "Preparing preview" : "Waiting for a photo");
  }

  async function renderPreview() {
    const photo = selectedPhoto();
    const preset = currentPreset();
    const requestId = ++previewRequestId;

    if (!photo || !preset) {
      resetComparison();
      return;
    }

    elements.emptyState.classList.add("is-hidden");
    elements.beforeImage.style.display = "block";
    elements.afterClip.style.display = "block";
    elements.divider.style.display = "block";
    elements.range.style.display = "block";
    elements.beforeLabel.style.display = "flex";
    elements.afterLabel.style.display = "flex";

    elements.beforeImage.src = photo.uri;
    elements.afterImage.removeAttribute("src");
    setComparisonPosition(elements.range.value || 50);
    setPreviewStatus("Rendering selected look", "is-rendering");

    try {
      const result = await callApi("generate_preview");
      if (requestId !== previewRequestId) return;
      if (!result || !result.success) {
        setPreviewStatus("Preview unavailable");
        showToast(result?.error || "Could not generate the preview.", true);
        return;
      }
      elements.beforeImage.src = result.before || photo.uri;
      elements.afterImage.src = result.after;
      state.lastPreview = result;
      setPreviewStatus("Preview ready", "is-ready");
    } catch (error) {
      if (requestId !== previewRequestId) return;
      setPreviewStatus("Preview unavailable");
      showToast(error.message || "Could not generate the preview.", true);
    }
  }

  async function choosePhoto(index) {
    if (state.processing || index < 0 || index >= state.photos.length) return;
    state.selectedIndex = index;
    try {
      const result = await callApi("select_photo", index);
      if (result?.photos) state.photos = result.photos;
      if (Number.isInteger(result?.selected_index)) state.selectedIndex = result.selected_index;
      renderFilmstrip();
      renderPhotoDetails();
      if (state.activeWorkspace === "manual") {
        requestManualPreview();
      } else {
        await renderPreview();
      }
    } catch (error) {
      showToast(error.message || "Could not select that photo.", true);
    }
  }

  async function changePreset(presetName) {
    if (!presetName || state.processing) return;
    try {
      const result = await callApi("select_preset", presetName);
      if (!result?.success) throw new Error(result?.error || "Could not select preset.");
      state.selectedPreset = result.preset?.name || presetName;
      renderPresetControls();
      renderPhotoDetails();
      if (state.activeWorkspace === "manual") {
        await loadManualPreset(state.selectedPreset);
      }
      await renderPreview();
    } catch (error) {
      showToast(error.message || "Could not select that preset.", true);
    }
  }

  async function handleCategoryChange() {
    const category = elements.category.value;
    const options = state.presets[category] || [];
    if (!options.length) {
      state.selectedPreset = null;
      renderPresetControls();
      renderPhotoDetails();
      resetComparison();
      return;
    }
    await changePreset(options[0].name);
  }

  function hydrateFromInitialState(initial) {
    state.inputFolder = initial.input_folder || state.inputFolder;
    state.defaultOutputFolder = initial.output_folder || state.defaultOutputFolder;
    state.photos = Array.isArray(initial.photos) ? initial.photos : [];
    state.selectedIndex = Number.isInteger(initial.selected_index) ? initial.selected_index : 0;
    state.selectedPreset = initial.selected_preset || null;

    if (initial.processing) updateProcessingUI(initial.processing);
    applyPresetsPayload(initial);
    renderFilmstrip();
    renderPhotoDetails();
    syncExportInputs();

    if (state.photos.length && state.selectedPreset) {
      renderPreview();
    } else {
      resetComparison();
    }
  }

  async function initialise() {
    try {
      setConnection(true, "Connected to Luma engine");
      const version = await callApi("get_version");
      const versionEl = document.getElementById("app-version");
      if (versionEl && version) versionEl.textContent = `v${version}`;

      const initial = await callApi("get_initial_state");
      hydrateFromInitialState(initial);
      if (elements.manualPreset.value) {
        await loadManualPreset(elements.manualPreset.value);
      }
      if (initial.input_folder?.path) {
        elements.footerMessage.textContent = "Your images stay on your machine.";
      }
      showToast("Luma is ready. Choose a look and start editing.");
      startStatusPolling();
    } catch (error) {
      setConnection(false, "Could not connect to Luma engine");
      showToast(error.message || "Could not initialise Luma.", true);
    }
  }

  // ---------------------------------------------------------
  // Workspace Switching (Preset editor / Fine Tune / Presets & folders / Help)
  // ---------------------------------------------------------

  const tabOrder = ["preset", "manual", "manage", "help"];

  function workspaceElementFor(name) {
    if (name === "manual") return elements.manualWorkspace;
    if (name === "manage") return elements.manageWorkspace;
    if (name === "help") return elements.helpWorkspace;
    return elements.presetWorkspace;
  }

  async function switchWorkspace(destination) {
    if (!tabOrder.includes(destination) || state.activeWorkspace === destination) return;

    const currentName = state.activeWorkspace;
    const outgoing = workspaceElementFor(currentName);
    const incoming = workspaceElementFor(destination);
    const movingForward = tabOrder.indexOf(destination) > tabOrder.indexOf(currentName);

    state.activeWorkspace = destination;

    // Move filmstrip and progress bar to whichever editing tab is active
    const filmstrip = document.querySelector(".filmstrip-section");
    const manualColumn = document.querySelector(".manual-editor-column");
    const presetPreview = document.querySelector(".preview-panel");
    if (filmstrip && manualColumn && presetPreview) {
      if (destination === "manual") {
        manualColumn.appendChild(filmstrip);
      } else if (destination === "preset") {
        presetPreview.insertAdjacentElement("afterend", filmstrip);
      }
    }

    const progress = elements.exportProgressWrap;
    const manualExportArea = document.querySelector(".manual-sidebar-export");
    if (progress && manualExportArea) {
      if (destination === "manual") {
        manualExportArea.appendChild(progress);
        manualExportArea.insertBefore(progress, elements.manualExportBottom.nextElementSibling);
      } else if (destination === "preset") {
        elements.exportButton.parentElement.insertBefore(progress, elements.exportButton);
      }
    }

    elements.presetTab.classList.toggle("is-active", destination === "preset");
    elements.manualTab.classList.toggle("is-active", destination === "manual");
    elements.manageTab.classList.toggle("is-active", destination === "manage");
    elements.helpTab.classList.toggle("is-active", destination === "help");
    elements.presetTab.setAttribute("aria-selected", String(destination === "preset"));
    elements.manualTab.setAttribute("aria-selected", String(destination === "manual"));
    elements.manageTab.setAttribute("aria-selected", String(destination === "manage"));
    elements.helpTab.setAttribute("aria-selected", String(destination === "help"));

    incoming.hidden = false;

    const stage = document.querySelector("#workspace-stage");
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canAnimate = stage
      && typeof incoming.animate === "function"
      && typeof outgoing.animate === "function"
      && !reduceMotion;

    if (canAnimate) {
      stage.dataset.transitioning = "true";
      elements.presetTab.disabled = true;
      elements.manualTab.disabled = true;
      elements.manageTab.disabled = true;
      elements.helpTab.disabled = true;

      const enterFrom = movingForward ? "translateX(100%)" : "translateX(-100%)";
      const leaveTo = movingForward ? "translateX(-100%)" : "translateX(100%)";

      const entering = incoming.animate(
        [{ transform: enterFrom, opacity: 0 }, { transform: "translateX(0)", opacity: 1 }],
        { duration: 360, easing: "cubic-bezier(0.22, 0.75, 0.25, 1)" }
      );
      const leaving = outgoing.animate(
        [{ transform: "translateX(0)", opacity: 1 }, { transform: leaveTo, opacity: 0 }],
        { duration: 360, easing: "cubic-bezier(0.22, 0.75, 0.25, 1)" }
      );

      await Promise.all([
        entering.finished.catch(() => {}),
        leaving.finished.catch(() => {}),
      ]);

      outgoing.hidden = true;
      entering.cancel();
      leaving.cancel();
      stage.dataset.transitioning = "false";
      elements.presetTab.disabled = false;
      elements.manualTab.disabled = false;
      elements.manageTab.disabled = false;
      elements.helpTab.disabled = false;
    } else {
      outgoing.hidden = true;
    }

    if (destination === "manual") {
      bindManualImageComparison();
      requestManualPreview();
    } else if (destination === "manage") {
      renderManageWorkspace();
    } else if (destination === "help") {
      updateHelpPaths();
    }
  }

  // ---------------------------------------------------------
  // User Presets Manager & Drag-and-Drop
  // ---------------------------------------------------------

  function populateSavePresetFolders(selectedFolder = null) {
    if (!elements.savePresetFolder) return;
    elements.savePresetFolder.replaceChildren();
    if (!state.userFolders.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Create a folder below first…";
      elements.savePresetFolder.appendChild(opt);
      elements.savePresetFolder.disabled = true;
      return;
    }
    elements.savePresetFolder.disabled = false;
    state.userFolders.forEach((folder) => {
      const opt = document.createElement("option");
      opt.value = folder;
      opt.textContent = folder;
      elements.savePresetFolder.appendChild(opt);
    });
    if (selectedFolder && state.userFolders.includes(selectedFolder)) {
      elements.savePresetFolder.value = selectedFolder;
    }
  }

  function openSavePresetModal() {
    populateSavePresetFolders();
    const active = currentPreset();
    elements.savePresetName.value = active ? `${active.display_name || displayName(active.name)} Edit` : "";
    elements.modalNewFolderName.value = "";
    elements.savePresetModal.hidden = false;
    window.setTimeout(() => elements.savePresetName.focus(), 30);
  }

  function closeSavePresetModal() {
    elements.savePresetModal.hidden = true;
  }

  async function createUserFolderByName(name) {
    const cleaned = String(name || "").trim();
    if (!cleaned) {
      showToast("Enter a folder name first.", true);
      return null;
    }
    try {
      const result = await callApi("create_user_folder", cleaned);
      if (!result?.success) {
        showToast(result?.error || "Could not create folder.", true);
        return null;
      }
      applyPresetsPayload(result);
      showToast(`Created folder "${result.folder}".`);
      return result.folder;
    } catch (error) {
      showToast(error.message || "Could not create folder.", true);
      return null;
    }
  }

  async function handleSavePresetSubmit(event) {
    event.preventDefault();
    const name = elements.savePresetName.value.trim();
    const folder = elements.savePresetFolder.value;
    if (!name) {
      showToast("Please enter a preset name.", true);
      return;
    }
    if (!folder) {
      showToast("Please create or select a user-made folder first.", true);
      return;
    }

    try {
      const result = await callApi(
        "save_user_preset",
        name,
        folder,
        JSON.parse(JSON.stringify(state.manualSettings || {}))
      );
      if (!result?.success) {
        showToast(result?.error || "Could not save preset.", true);
        return;
      }
      state.selectedPreset = result.preset_name;
      applyPresetsPayload(result);
      closeSavePresetModal();
      showToast(`Saved "${name}" to ${folder}.`);
    } catch (error) {
      showToast(error.message || "Could not save preset.", true);
    }
  }

  function renderManageWorkspace() {
    if (!elements.manageFoldersGrid) return;
    if (elements.userPresetsPathBanner && state.userPresetsPath) {
      elements.userPresetsPathBanner.textContent = `Stored locally at: ${state.userPresetsPath}`;
    }

    elements.manageFoldersGrid.replaceChildren();

    if (!state.userFolders.length) {
      const empty = document.createElement("div");
      empty.className = "manage-empty-state";
      const h3 = document.createElement("h3");
      h3.textContent = "No custom folders yet";
      const p = document.createElement("p");
      p.textContent = "Create a folder above, then save edits from Fine Tune or drag presets between folders to organise your looks.";
      empty.append(h3, p);
      elements.manageFoldersGrid.appendChild(empty);
      return;
    }

    state.userFolders.forEach((folderName) => {
      const card = document.createElement("section");
      card.className = "folder-card panel";
      card.dataset.folder = folderName;

      // Drag-over / drop handlers on the folder card
      card.addEventListener("dragover", (event) => {
        if (!state.draggedPresetName) return;
        event.preventDefault();
        card.classList.add("is-drop-target");
      });
      card.addEventListener("dragleave", (event) => {
        if (!card.contains(event.relatedTarget)) {
          card.classList.remove("is-drop-target");
        }
      });
      card.addEventListener("drop", async (event) => {
        event.preventDefault();
        card.classList.remove("is-drop-target");
        const presetKey = state.draggedPresetName || event.dataTransfer?.getData("text/plain");
        state.draggedPresetName = null;
        if (!presetKey) return;
        try {
          const result = await callApi("move_user_preset", presetKey, folderName);
          if (!result?.success) {
            showToast(result?.error || "Could not move preset.", true);
            return;
          }
          applyPresetsPayload(result);
          showToast(`Moved preset to "${folderName}".`);
        } catch (error) {
          showToast(error.message || "Could not move preset.", true);
        }
      });

      const items = state.userPresets.filter((p) => p.folder === folderName);

      const header = document.createElement("div");
      header.className = "folder-card-header";

      const titleWrap = document.createElement("div");
      titleWrap.className = "folder-card-title";
      const h3 = document.createElement("h3");
      h3.textContent = folderName;
      const badge = document.createElement("span");
      badge.className = "folder-count-badge";
      badge.textContent = `${items.length}`;
      titleWrap.append(h3, badge);

      const actions = document.createElement("div");
      actions.className = "folder-card-actions";

      const renameBtn = document.createElement("button");
      renameBtn.type = "button";
      renameBtn.className = "icon-button";
      renameBtn.title = "Rename folder";
      renameBtn.textContent = "✎";
      renameBtn.addEventListener("click", async () => {
        const nextName = window.prompt(`Rename folder "${folderName}":`, folderName);
        if (!nextName || nextName.trim() === folderName) return;
        try {
          const result = await callApi("rename_user_folder", folderName, nextName.trim());
          if (!result?.success) {
            showToast(result?.error || "Could not rename folder.", true);
            return;
          }
          applyPresetsPayload(result);
          showToast(`Renamed folder to "${nextName.trim()}".`);
        } catch (error) {
          showToast(error.message || "Could not rename folder.", true);
        }
      });

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "icon-button";
      delBtn.title = "Delete folder";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", async () => {
        const msg = items.length
          ? `Delete "${folderName}" and its ${items.length} preset(s)?`
          : `Delete empty folder "${folderName}"?`;
        if (!window.confirm(msg)) return;
        try {
          const result = await callApi("delete_user_folder", folderName);
          if (!result?.success) {
            showToast(result?.error || "Could not delete folder.", true);
            return;
          }
          applyPresetsPayload(result);
          showToast(`Deleted folder "${folderName}".`);
        } catch (error) {
          showToast(error.message || "Could not delete folder.", true);
        }
      });

      actions.append(renameBtn, delBtn);
      header.append(titleWrap, actions);

      const list = document.createElement("div");
      list.className = "preset-drop-list";

      if (!items.length) {
        const dropHint = document.createElement("div");
        dropHint.className = "folder-empty-drop";
        dropHint.textContent = "Drop presets here";
        list.appendChild(dropHint);
      } else {
        items.forEach((preset) => {
          const chip = document.createElement("div");
          chip.className = "user-preset-chip";
          chip.draggable = true;
          chip.dataset.preset = preset.name;

          chip.addEventListener("dragstart", (event) => {
            state.draggedPresetName = preset.name;
            chip.classList.add("is-dragging");
            event.dataTransfer?.setData("text/plain", preset.name);
            event.dataTransfer.effectAllowed = "move";
          });
          chip.addEventListener("dragend", () => {
            state.draggedPresetName = null;
            chip.classList.remove("is-dragging");
            document.querySelectorAll(".folder-card.is-drop-target").forEach((el) => {
              el.classList.remove("is-drop-target");
            });
          });

          const info = document.createElement("div");
          info.className = "user-preset-chip-info";
          const grip = document.createElement("span");
          grip.className = "drag-grip";
          grip.textContent = "⋮⋮";
          const nameSpan = document.createElement("span");
          nameSpan.className = "user-preset-chip-name";
          nameSpan.textContent = preset.display_name;
          info.append(grip, nameSpan);

          const chipActions = document.createElement("div");
          chipActions.className = "user-preset-chip-actions";

          const useBtn = document.createElement("button");
          useBtn.type = "button";
          useBtn.textContent = "Use";
          useBtn.title = "Apply this preset";
          useBtn.addEventListener("click", async () => {
            await changePreset(preset.name);
            await switchWorkspace("preset");
          });

          const removeBtn = document.createElement("button");
          removeBtn.type = "button";
          removeBtn.className = "delete-chip-btn";
          removeBtn.textContent = "×";
          removeBtn.title = "Delete preset";
          removeBtn.addEventListener("click", async () => {
            if (!window.confirm(`Delete preset "${preset.display_name}"?`)) return;
            try {
              const result = await callApi("delete_user_preset", preset.name);
              if (!result?.success) {
                showToast(result?.error || "Could not delete preset.", true);
                return;
              }
              applyPresetsPayload(result);
              showToast(`Deleted "${preset.display_name}".`);
            } catch (error) {
              showToast(error.message || "Could not delete preset.", true);
            }
          });

          chipActions.append(useBtn, removeBtn);
          chip.append(info, chipActions);
          list.appendChild(chip);
        });
      }

      card.append(header, list);
      elements.manageFoldersGrid.appendChild(card);
    });
  }

  // ---------------------------------------------------------
  // Existing actions
  // ---------------------------------------------------------

  async function chooseFolder() {
    if (state.processing) return;
    try {
      const result = await callApi("select_folder");
      if (!result) return;
      state.inputFolder = { name: result.name, path: result.path };
      state.photos = result.photos || [];
      state.selectedIndex = 0;
      renderFilmstrip();
      renderPhotoDetails();
      if (state.photos.length) {
        await renderPreview();
      } else {
        resetComparison();
        showToast("Folder selected. No supported images were found.");
      }
    } catch (error) {
      showToast(error.message || "Could not select that folder.", true);
    }
  }

  async function chooseExportFolder() {
    if (state.processing) return;
    try {
      const folder = await callApi("select_output_folder");
      if (folder) {
        state.selectedExportFolder = folder;
        syncExportInputs();
      }
    } catch (error) {
      showToast(error.message || "Could not select an export folder.", true);
    }
  }

  function clearExportFolder() {
    if (state.processing) return;
    state.selectedExportFolder = "";
    syncExportInputs();
  }

  async function addPhotos() {
    if (state.processing) return;
    try {
      const result = await callApi("select_images");
      if (!result) return;
      state.photos = result.photos || [];
      state.selectedIndex = Number.isInteger(result.selected_index) ? result.selected_index : 0;
      renderFilmstrip();
      renderPhotoDetails();
      if (state.photos.length) await renderPreview();
    } catch (error) {
      showToast(error.message || "Could not add photos.", true);
    }
  }

  async function refreshFolder() {
    if (state.processing) return;
    try {
      await callApi("sync_input_folder");
      const initial = await callApi("get_initial_state");
      hydrateFromInitialState(initial);
      showToast("Input folder refreshed.");
    } catch (error) {
      showToast(error.message || "Could not refresh the input folder.", true);
    }
  }

  async function clearPhotos() {
    if (state.processing) return;
    try {
      const result = await callApi("clear_photos");
      state.photos = result?.photos || [];
      state.selectedIndex = result?.selected_index || 0;
      renderFilmstrip();
      renderPhotoDetails();
      resetComparison();
      showToast("Photo selection cleared.");
    } catch (error) {
      showToast(error.message || "Could not clear photos.", true);
    }
  }

  function updateProcessingUI(status = {}) {
    const isProcessing = Boolean(status.processing);
    state.processing = isProcessing;

    elements.exportButton.disabled = isProcessing || state.photos.length === 0 || !state.selectedPreset;
    elements.exportButton.querySelector("span").textContent = isProcessing ? "Exporting photos…" : "Export photos";
    elements.manualExportBottom.disabled = isProcessing || state.photos.length === 0 || !state.manualPreset;
    elements.manualExportBottom.textContent = isProcessing ? "Exporting photos…" : "Export photos";
    elements.chooseFolder.disabled = isProcessing;
    elements.addPhotos.disabled = isProcessing;
    elements.refreshFolder.disabled = isProcessing;
    elements.clearPhotos.disabled = isProcessing || state.photos.length === 0;
    elements.category.disabled = isProcessing || state.categories.length === 0;
    elements.preset.disabled = isProcessing || !currentPreset();
    elements.chooseExportFolderBtns.forEach((btn) => { btn.disabled = isProcessing; });
    elements.clearExportFolderBtns.forEach((btn) => { btn.disabled = isProcessing; });
    elements.exportFolderNameInputs.forEach((input) => { input.disabled = isProcessing; });
    elements.exportNameInputs.forEach((input) => { input.disabled = isProcessing; });

    if (isProcessing || (status.total && status.progress != null && status.progress >= 1)) {
      elements.exportProgressWrap.hidden = false;
    } else if (!status.status || status.status === "Ready") {
      elements.exportProgressWrap.hidden = true;
    }

    const progress = Math.max(0, Math.min(1, Number(status.progress) || 0));
    elements.exportProgressBar.style.width = `${Math.round(progress * 100)}%`;
    elements.exportPercent.textContent = `${Math.round(progress * 100)}%`;
    elements.exportStatus.textContent = status.status || (isProcessing ? "Exporting photos…" : "Ready");
    if (!isProcessing && status.total && progress >= 1) {
      elements.exportButton.querySelector("span").textContent = "Export complete";
      elements.manualExportBottom.textContent = "Export complete";
    }
  }

  async function exportPhotos() {
    if (state.processing || !state.photos.length || !state.selectedPreset) return;
    try {
      const { customOutputDir, customName, customFolderName } = getExportOptions();
      const result = await callApi("process_photos", customOutputDir, customName, customFolderName);
      if (!result?.success) throw new Error(result?.error || "Could not start export.");
      elements.exportProgressWrap.hidden = false;
      elements.exportButton.querySelector("span").textContent = "Exporting photos…";
      showToast("Export started. You can follow its progress here.");
      startStatusPolling(true);
    } catch (error) {
      showToast(error.message || "Could not start export.", true);
    }
  }

  async function pollProcessingStatus() {
    try {
      const status = await callApi("get_processing_status");
      if (!status) return;
      const wasProcessing = state.processing;
      updateProcessingUI(status);
      if (wasProcessing && !status.processing) {
        renderPhotoDetails();
        if (status.failed > 0) {
          showToast(`Export finished: ${status.successful} succeeded, ${status.failed} failed.`, true);
        } else if (status.total) {
          showToast(`Export complete — ${status.successful} ${status.successful === 1 ? "photo" : "photos"} saved.`);
        }
      }
    } catch (_) {
      // ignore transient hiccups
    }
  }

  function startStatusPolling(immediate = false) {
    if (statusPollHandle) window.clearInterval(statusPollHandle);
    if (immediate) pollProcessingStatus();
    statusPollHandle = window.setInterval(pollProcessingStatus, 700);
  }

  async function openOutputFolder() {
    try {
      const result = await callApi("open_output_folder");
      if (!result?.success) throw new Error(result?.error || "Could not open export folder.");
      showToast("Opening export folder.");
    } catch (error) {
      showToast(error.message || "Could not open export folder.", true);
    }
  }

  const manualGroups = [
    {
      title: "Light and colour",
      items: [
        ["contrast", "Contrast", -100, 100],
        ["saturation", "Saturation", -100, 100],
        ["exposure", "Exposure", -100, 100],
        ["highlights", "Highlights", -100, 100],
        ["shadows", "Shadows", -100, 100],
        ["warmth", "Warmth", -100, 100],
        ["hue_shift", "Hue shift", -180, 180],
      ],
    },
    {
      title: "Colour grading",
      items: [
        ["red", "Red", -100, 100],
        ["orange", "Orange", -100, 100],
        ["yellow", "Yellow", -100, 100],
        ["green", "Green", -100, 100],
        ["cyan", "Cyan", -100, 100],
        ["blue", "Blue", -100, 100],
        ["purple", "Purple", -100, 100],
        ["magenta", "Magenta", -100, 100],
      ],
      colour: true,
    },
    {
      title: "Effects",
      items: [
        ["fade", "Fade", 0, 100],
        ["sepia", "Sepia", 0, 100],
        ["blur", "Blur", 0, 100],
        ["sharpen", "Sharpen", 0, 100],
        ["grain", "Grain", 0, 100],
        ["vignette", "Vignette", -100, 100],
      ],
    },
  ];

  function populateManualSelectors() {
    const oldCategory = elements.manualCategory.value;
    const active = currentPreset();
    const selectedCategory = state.categories.includes(oldCategory)
      ? oldCategory
      : (active?.category || state.categories[0] || "");

    elements.manualCategory.replaceChildren();
    state.categories.forEach((category) => {
      const option = document.createElement("option");
      option.value = category;
      option.textContent = displayName(category);
      elements.manualCategory.appendChild(option);
    });
    elements.manualCategory.value = selectedCategory;

    const options = state.presets[selectedCategory] || [];
    const wanted = options.some((item) => item.name === state.manualPreset)
      ? state.manualPreset
      : (options.some((item) => item.name === state.selectedPreset)
        ? state.selectedPreset : options[0]?.name);

    elements.manualPreset.replaceChildren();
    options.forEach((preset) => {
      const option = document.createElement("option");
      option.value = preset.name;
      option.textContent = preset.display_name || displayName(preset.name);
      elements.manualPreset.appendChild(option);
    });
    elements.manualPreset.value = wanted || "";
    elements.manualCategory.disabled = state.processing || !state.categories.length;
    elements.manualPreset.disabled = state.processing || !options.length;
  }

  function renderManualSliders(settings = {}) {
    elements.manualSliders.replaceChildren();

    manualGroups.forEach((group) => {
      const section = document.createElement("section");
      section.className = "manual-slider-group";
      const heading = document.createElement("h3");
      heading.textContent = group.title;
      section.appendChild(heading);

      group.items.forEach(([key, label, min, max]) => {
        const value = group.colour
          ? Number(settings.colour_grading?.[key] ?? 0)
          : Number(settings[key] ?? 0);

        const row = document.createElement("div");
        row.className = "manual-slider-row";

        const top = document.createElement("div");
        top.className = "manual-slider-top";
        const caption = document.createElement("label");
        caption.htmlFor = `manual-slider-${key}`;
        caption.textContent = label;
        const number = document.createElement("output");
        number.id = `manual-value-${key}`;
        number.textContent = String(value);
        top.append(caption, number);

        const slider = document.createElement("input");
        slider.type = "range";
        slider.id = `manual-slider-${key}`;
        slider.min = String(min);
        slider.max = String(max);
        slider.step = "1";
        slider.value = String(Math.max(min, Math.min(max, value)));
        slider.disabled = state.processing;
        slider.addEventListener("input", () => {
          const next = Number(slider.value);
          number.textContent = String(next);
          if (group.colour) {
            if (!state.manualSettings.colour_grading) {
              state.manualSettings.colour_grading = {};
            }
            state.manualSettings.colour_grading[key] = next;
          } else {
            state.manualSettings[key] = next;
          }
          requestManualPreview();
        });

        row.append(top, slider);
        section.appendChild(row);
      });

      elements.manualSliders.appendChild(section);
    });
  }

  async function loadManualPreset(presetName) {
    if (!presetName) return;
    try {
      const result = await callApi("get_manual_preset_settings", presetName);
      if (!result?.success) {
        throw new Error(result?.error || "Could not load preset settings.");
      }
      state.manualPreset = presetName;
      state.manualSettings = JSON.parse(JSON.stringify(result.settings || {}));
      populateManualSelectors();
      renderManualSliders(state.manualSettings);
      requestManualPreview();
    } catch (error) {
      showToast(error.message || "Could not load manual preset.", true);
    }
  }

  function requestManualPreview() {
    if (state.activeWorkspace !== "manual") return;
    if (state.manualPreviewTimer) window.clearTimeout(state.manualPreviewTimer);

    const photo = selectedPhoto();
    elements.manualPhotoName.textContent = photo?.name || "No image selected";
    elements.manualExportBottom.disabled = !state.photos.length || state.processing;

    if (!photo || !state.manualPreset) {
      elements.manualPreviewEmpty.hidden = false;
      elements.manualPreviewStatus.textContent = "Waiting for a photo";
      elements.manualBefore.removeAttribute("src");
      elements.manualAfter.removeAttribute("src");
      return;
    }

    elements.manualPreviewEmpty.hidden = true;
    elements.manualPreviewStatus.textContent = "Rendering preview…";
    const sequence = ++state.manualPreviewSequence;
    const presetName = state.manualPreset;
    const adjustments = JSON.parse(JSON.stringify(state.manualSettings));

    state.manualPreviewTimer = window.setTimeout(async () => {
      try {
        const result = await callApi("generate_manual_preview", presetName, adjustments);
        if (sequence !== state.manualPreviewSequence) return;
        if (!result?.success) throw new Error(result?.error || "Manual preview failed.");
        elements.manualBefore.src = result.before;
        elements.manualAfter.src = result.after;
        setManualCompare(state.manualComparePosition ?? 50);
        elements.manualPreviewStatus.textContent = "Preview up to date";
      } catch (error) {
        if (sequence !== state.manualPreviewSequence) return;
        elements.manualPreviewStatus.textContent = "Preview failed";
        showToast(error.message || "Could not render manual preview.", true);
      }
    }, 35);
  }

  function setManualCompare(value) {
    const percent = Math.max(0, Math.min(100, Number(value)));
    state.manualComparePosition = percent;
    elements.manualAfter.style.clipPath = `inset(0 0 0 ${percent}%)`;
    elements.manualDivider.style.left = `${percent}%`;
  }

  function bindManualImageComparison() {
    const stage = elements.manualPreviewStage;
    if (!stage || stage.dataset.dragBound === "true") return;
    stage.dataset.dragBound = "true";

    let dragging = false;
    const updateFromPointer = (event) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width) return;
      const percent = ((event.clientX - rect.left) / rect.width) * 100;
      setManualCompare(percent);
    };

    stage.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      dragging = true;
      stage.setPointerCapture?.(event.pointerId);
      updateFromPointer(event);
      event.preventDefault();
    });
    stage.addEventListener("pointermove", (event) => {
      if (dragging) updateFromPointer(event);
    });
    const stopDragging = () => { dragging = false; };
    stage.addEventListener("pointerup", stopDragging);
    stage.addEventListener("pointercancel", stopDragging);
    stage.addEventListener("lostpointercapture", stopDragging);
  }

  async function manualExportPhotos() {
    if (state.processing || !state.photos.length || !state.manualPreset) return;
    try {
      const { customOutputDir, customName, customFolderName } = getExportOptions();
      const result = await callApi(
        "process_manual_photos",
        state.manualPreset,
        JSON.parse(JSON.stringify(state.manualSettings)),
        customOutputDir,
        customName,
        customFolderName
      );
      if (!result?.success) throw new Error(result?.error || "Could not start manual export.");
      state.manualExporting = true;
      showToast(result.message || "Manual export started.");
      startStatusPolling(true);
    } catch (error) {
      showToast(error.message || "Could not export photos.", true);
    }
  }

  function bindEvents() {
    elements.presetTab.addEventListener("click", () => switchWorkspace("preset"));
    elements.manualTab.addEventListener("click", () => switchWorkspace("manual"));
    elements.manageTab.addEventListener("click", () => switchWorkspace("manage"));
    elements.helpTab.addEventListener("click", () => switchWorkspace("help"));

    // Save Preset modal
    elements.openSavePreset?.addEventListener("click", openSavePresetModal);
    elements.closeSavePreset?.addEventListener("click", closeSavePresetModal);
    elements.cancelSavePreset?.addEventListener("click", closeSavePresetModal);
    elements.savePresetModal?.addEventListener("click", (event) => {
      if (event.target === elements.savePresetModal) closeSavePresetModal();
    });
    elements.modalCreateFolderBtn?.addEventListener("click", async () => {
      const created = await createUserFolderByName(elements.modalNewFolderName.value);
      if (created) {
        elements.modalNewFolderName.value = "";
        populateSavePresetFolders(created);
      }
    });
    elements.savePresetForm?.addEventListener("submit", handleSavePresetSubmit);

    // Manage tab folder creation
    elements.createFolderBtn?.addEventListener("click", async () => {
      const created = await createUserFolderByName(elements.newFolderInput.value);
      if (created) elements.newFolderInput.value = "";
    });
    elements.newFolderInput?.addEventListener("keydown", async (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        const created = await createUserFolderByName(elements.newFolderInput.value);
        if (created) elements.newFolderInput.value = "";
      }
    });

    elements.manualCategory.addEventListener("change", () => {
      const options = state.presets[elements.manualCategory.value] || [];
      populateManualSelectors();
      if (options.length) loadManualPreset(options[0].name);
    });
    elements.manualPreset.addEventListener("change", () => {
      loadManualPreset(elements.manualPreset.value);
    });
    bindManualImageComparison();
    elements.manualExportBottom.addEventListener("click", manualExportPhotos);
    elements.category.addEventListener("change", handleCategoryChange);
    elements.preset.addEventListener("change", () => changePreset(elements.preset.value));
    elements.chooseFolder.addEventListener("click", chooseFolder);
    elements.addPhotos.addEventListener("click", addPhotos);
    elements.emptyAddPhotos.addEventListener("click", addPhotos);
    elements.refreshFolder.addEventListener("click", refreshFolder);
    elements.clearPhotos.addEventListener("click", clearPhotos);
    elements.exportButton.addEventListener("click", exportPhotos);
    elements.openOutput.addEventListener("click", openOutputFolder);

    elements.chooseExportFolderBtns.forEach((btn) => {
      btn.addEventListener("click", chooseExportFolder);
    });
    elements.clearExportFolderBtns.forEach((btn) => {
      btn.addEventListener("click", clearExportFolder);
    });
    elements.exportFolderNameInputs.forEach((input) => {
      input.addEventListener("input", () => {
        state.customExportFolderName = input.value;
        syncExportInputs();
      });
    });
    elements.exportNameInputs.forEach((input) => {
      input.addEventListener("input", () => {
        state.customExportName = input.value;
        syncExportInputs();
      });
    });

    elements.range.addEventListener("input", () => setComparisonPosition(elements.range.value));
    elements.carouselPrev.addEventListener("click", () => elements.filmstrip.scrollBy({ left: -330, behavior: "smooth" }));
    elements.carouselNext.addEventListener("click", () => elements.filmstrip.scrollBy({ left: 330, behavior: "smooth" }));

    elements.filmstrip.addEventListener("wheel", (event) => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        elements.filmstrip.scrollLeft += event.deltaY;
      }
    }, { passive: false });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && elements.savePresetModal && !elements.savePresetModal.hidden) {
        closeSavePresetModal();
        return;
      }

      const target = event.target;
      const tag = target?.tagName?.toLowerCase();
      const isInteractive = target?.isContentEditable
        || ["input", "textarea", "select", "button", "a"].includes(tag);

      if (
        isInteractive
        || event.altKey
        || event.ctrlKey
        || event.metaKey
        || event.shiftKey
        || !state.photos.length
      ) return;

      if (event.key === "ArrowRight") {
        event.preventDefault();
        choosePhoto(Math.min(state.photos.length - 1, state.selectedIndex + 1));
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        choosePhoto(Math.max(0, state.selectedIndex - 1));
      }
    });

    elements.stage.addEventListener("dragover", (event) => {
      event.preventDefault();
      elements.stage.classList.add("is-dragging");
    });
    elements.stage.addEventListener("dragleave", () => elements.stage.classList.remove("is-dragging"));
    elements.stage.addEventListener("drop", async (event) => {
      event.preventDefault();
      elements.stage.classList.remove("is-dragging");
      const paths = [...(event.dataTransfer?.files || [])]
        .map((file) => file.path)
        .filter(Boolean);
      if (!paths.length) {
        showToast("Use “Add photos” or “Input folder” to import images.");
        return;
      }
      try {
        const result = await callApi("add_dropped_paths", paths);
        state.photos = result?.photos || [];
        state.selectedIndex = Number.isInteger(result?.selected_index) ? result.selected_index : 0;
        renderFilmstrip();
        renderPhotoDetails();
        if (state.photos.length) await renderPreview();
      } catch (error) {
        showToast(error.message || "Could not import dropped files.", true);
      }
    });
  }

  bindEvents();
  setComparisonPosition(50);

  if (window.pywebview && window.pywebview.api) {
    initialise();
  } else {
    window.addEventListener("pywebviewready", initialise, { once: true });
    window.setTimeout(() => {
      if (!(window.pywebview && window.pywebview.api)) {
        setConnection(false, "Open this window from the Luma desktop app");
      }
    }, 1600);
  }
})();