const selectProjectBtn = document.getElementById("selectProject");
const generateBtn = document.getElementById("generate");
const decryptBtn = document.getElementById("decryptResources");
const projectPathEl = document.getElementById("projectPath");
const outputPathEl = document.getElementById("outputPath");
const statusTextEl = document.getElementById("statusText");
const logEl = document.getElementById("log");
const mapListEl = document.getElementById("mapList");
const mapMetaEl = document.getElementById("mapMeta");
const zoomRangeEl = document.getElementById("zoomRange");
const zoomLabelEl = document.getElementById("zoomLabel");
const zoomResetBtn = document.getElementById("zoomReset");
const mapCanvasWrapperEl = document.getElementById("mapCanvasWrapper");
const mapZoomSizerEl = document.getElementById("mapZoomSizer");
const mapZoomContentEl = document.getElementById("mapZoomContent");
const mapImageEl = document.getElementById("mapImage");
const linkOverlayEl = document.getElementById("linkOverlay");
const linkListEl = document.getElementById("linkList");
const linkTooltipEl = document.getElementById("linkTooltip");
const linkTooltipTitleEl = linkTooltipEl?.querySelector(".link-tooltip__title");
const linkTooltipImageEl = linkTooltipEl?.querySelector(".link-tooltip__image");
const saveSelectEl = document.getElementById("saveSelect");
const loadSaveBtn = document.getElementById("loadSave");
const writeSaveBtn = document.getElementById("writeSave");
const savePathEl = document.getElementById("savePath");
const saveNoticeEl = document.getElementById("saveNotice");
const saveContentEl = document.getElementById("saveContent");
const diffBaseEl = document.getElementById("diffBase");
const diffTargetEl = document.getElementById("diffTarget");
const diffSaveBtn = document.getElementById("diffSave");
const diffResultEl = document.getElementById("diffResult");

const tileSize = 48;

const state = {
  projectDir: null,
  projectRoot: null,
  outputRoot: null,
  mapInfos: [],
  tilesets: [],
  maps: new Map(),
  linksByMap: new Map(),
  mapImages: new Map(),
  tileImageCache: new Map(),
  characterImageCache: new Map(),
  appPath: null,
  userDataPath: null,
  projectType: "unknown",
  saveDirCandidates: [],
  zoom: 1,
  encryptionKeyBytes: null,
  hasEncryptedImages: false,
  hiddenPassageRegions: new Set(),
  overpassRegions: new Set(),
  projectData: {
    system: null,
    items: [],
    weapons: [],
    armors: [],
    actors: [],
    classes: [],
    states: []
  },
  saveDir: null,
  saveFiles: [],
  currentSavePath: null,
  currentSaveType: null,
  saveEncoding: "lz",
  saveData: null,
  saveJsonText: "",
  showAllSwitches: false,
  showAllVariables: false
};

const log = (message) => {
  const now = new Date().toLocaleTimeString();
  logEl.value += `[${now}] ${message}\n`;
  logEl.scrollTop = logEl.scrollHeight;
};

const setStatus = (text) => {
  statusTextEl.textContent = text;
};

const applyZoom = () => {
  if (!mapZoomSizerEl || !mapZoomContentEl) return;
  const scale = state.zoom;
  const width = mapImageEl?.naturalWidth || 0;
  const height = mapImageEl?.naturalHeight || 0;
  if (!width || !height) return;
  mapZoomContentEl.style.transform = `scale(${scale})`;
  mapZoomContentEl.style.width = `${width}px`;
  mapZoomContentEl.style.height = `${height}px`;
  mapZoomSizerEl.style.width = `${width * scale}px`;
  mapZoomSizerEl.style.height = `${height * scale}px`;
  if (zoomLabelEl) {
    zoomLabelEl.textContent = `${Math.round(scale * 100)}%`;
  }
};

const fitZoomToView = () => {
  if (!mapCanvasWrapperEl) return;
  const width = mapImageEl?.naturalWidth || 0;
  const height = mapImageEl?.naturalHeight || 0;
  if (!width || !height) return;
  const availableWidth = mapCanvasWrapperEl.clientWidth || width;
  const availableHeight = mapCanvasWrapperEl.clientHeight || height;
  const scale = Math.min(availableWidth / width, availableHeight / height);
  const clamped = Math.min(2, Math.max(0.25, scale));
  state.zoom = clamped;
  if (zoomRangeEl) {
    zoomRangeEl.value = String(Math.round(clamped * 100));
  }
  applyZoom();
};

const showLinkTooltip = (link, event) => {
  if (!linkTooltipEl || !linkTooltipTitleEl || !linkTooltipImageEl) return;
  if (!link || link.type !== "direct" || !link.targetMapId) {
    linkTooltipTitleEl.textContent = "変数遷移";
    linkTooltipImageEl.style.display = "none";
  } else {
    const targetInfo = state.mapInfos[link.targetMapId];
    const targetName = targetInfo?.name || "(不明)";
    linkTooltipTitleEl.textContent = `${padNumber(link.targetMapId)} ${targetName}`;
    const imagePath = state.mapImages.get(link.targetMapId);
    if (imagePath) {
      linkTooltipImageEl.src = window.api.toFileUrl(imagePath);
      linkTooltipImageEl.style.display = "block";
    } else {
      linkTooltipImageEl.style.display = "none";
    }
  }
  linkTooltipEl.hidden = false;
  moveLinkTooltip(event);
};

const moveLinkTooltip = (event) => {
  if (!linkTooltipEl || linkTooltipEl.hidden) return;
  const offset = 14;
  const x = Math.min(window.innerWidth - 20, event.clientX + offset);
  const y = Math.min(window.innerHeight - 20, event.clientY + offset);
  linkTooltipEl.style.left = `${x}px`;
  linkTooltipEl.style.top = `${y}px`;
};

const hideLinkTooltip = () => {
  if (!linkTooltipEl) return;
  linkTooltipEl.hidden = true;
  if (linkTooltipImageEl) {
    linkTooltipImageEl.style.display = "none";
    linkTooltipImageEl.removeAttribute("src");
  }
};

const padNumber = (num, length = 3) => String(num).padStart(length, "0");

const sanitizeName = (value) => {
  return value.replace(/[\\/:*?"<>|]/g, "_").trim();
};

const buildMapFileName = (mapId) => `Map${padNumber(mapId)}.json`;

const resetUi = () => {
  mapListEl.innerHTML = "";
  mapMetaEl.textContent = "マップを選択してください";
  mapImageEl.src = "";
  linkOverlayEl.innerHTML = "";
  linkListEl.innerHTML = "";
};

const ensureAppPath = async () => {
  if (!state.appPath) {
    state.appPath = await window.api.getAppPath();
  }
};

const ensureUserDataPath = async () => {
  if (!state.userDataPath) {
    state.userDataPath = await window.api.getUserDataPath();
  }
};

const updateEncryptionInfo = (systemData) => {
  const key = systemData?.encryptionKey || "";
  if (typeof key === "string" && key.length >= 16) {
    const bytes = [];
    for (let i = 0; i < key.length; i += 2) {
      const hex = key.slice(i, i + 2);
      const value = Number.parseInt(hex, 16);
      if (Number.isNaN(value)) break;
      bytes.push(value);
    }
    state.encryptionKeyBytes = bytes.length ? bytes : null;
  } else {
    state.encryptionKeyBytes = null;
  }
  state.hasEncryptedImages = !!systemData?.hasEncryptedImages;
};

const PROJECT_TYPES = {
  MV: "mv",
  MZ: "mz",
  UNKNOWN: "unknown"
};

const SAVE_EXTENSIONS = {
  mv: ".rpgsave",
  mz: ".rmmzsave"
};

const ENCRYPTED_EXTENSIONS = {
  mv: [".rpgmvp", ".rpgmvo", ".rpgmvm"],
  mz: ["_"]
};

const detectProjectType = async (projectDir) => {
  if (!projectDir) return PROJECT_TYPES.UNKNOWN;
  const mzCore = window.api.pathJoin(projectDir, "js", "rmmz_core.js");
  const mvCore = window.api.pathJoin(projectDir, "js", "rpg_core.js");
  const [hasMz, hasMv] = await Promise.all([
    window.api.fileExists(mzCore),
    window.api.fileExists(mvCore)
  ]);
  if (hasMz) return PROJECT_TYPES.MZ;
  if (hasMv) return PROJECT_TYPES.MV;
  return PROJECT_TYPES.UNKNOWN;
};

const getSaveExtensions = () => {
  if (state.projectType === PROJECT_TYPES.MV) return [SAVE_EXTENSIONS.mv];
  if (state.projectType === PROJECT_TYPES.MZ) return [SAVE_EXTENSIONS.mz];
  return [SAVE_EXTENSIONS.mz, SAVE_EXTENSIONS.mv];
};

const parseSaveFileName = (fileName) => {
  const lower = fileName.toLowerCase();
  for (const ext of [SAVE_EXTENSIONS.mz, SAVE_EXTENSIONS.mv]) {
    if (lower.endsWith(ext)) {
      return { base: lower.slice(0, -ext.length), ext };
    }
  }
  return null;
};

const getSaveSlotNumber = (fileName) => {
  const info = parseSaveFileName(fileName);
  if (!info) return null;
  const match = info.base.match(/^file(\d+)$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
};

const isEncryptedResourceName = (name) => {
  const lower = name.toLowerCase();
  if (lower.endsWith("_")) return true;
  return ENCRYPTED_EXTENSIONS.mv.some((ext) => lower.endsWith(ext));
};

const getDecryptedResourcePath = (relativePath) => {
  const lower = relativePath.toLowerCase();
  if (lower.endsWith("_")) return relativePath.slice(0, -1);
  if (lower.endsWith(".rpgmvp")) return relativePath.slice(0, -7) + ".png";
  if (lower.endsWith(".rpgmvo")) return relativePath.slice(0, -7) + ".ogg";
  if (lower.endsWith(".rpgmvm")) return relativePath.slice(0, -7) + ".m4a";
  return relativePath;
};

const resolveProjectPaths = async (selectedDir) => {
  const rootDir = selectedDir;
  const rootData = window.api.pathJoin(selectedDir, "data", "System.json");
  const wwwDir = window.api.pathJoin(selectedDir, "www");
  const wwwData = window.api.pathJoin(wwwDir, "data", "System.json");
  const hasRootData = await window.api.fileExists(rootData);
  const hasWwwData = await window.api.fileExists(wwwData);
  const contentDir = hasWwwData ? wwwDir : selectedDir;

  const candidates = [];
  const addCandidate = (dir) => {
    if (dir && !candidates.includes(dir)) candidates.push(dir);
  };

  const baseName = window.api.pathBasename(selectedDir);
  if (baseName.toLowerCase() === "www") {
    const parent = window.api.pathDirname(selectedDir);
    addCandidate(window.api.pathJoin(parent, "save"));
  }
  addCandidate(window.api.pathJoin(rootDir, "save"));
  if (contentDir !== rootDir) {
    addCandidate(window.api.pathJoin(contentDir, "save"));
  }
  if (!hasRootData && !hasWwwData) {
    addCandidate(window.api.pathJoin(selectedDir, "save"));
  }

  return {
    rootDir,
    contentDir,
    saveDirCandidates: candidates
  };
};

const loadProjectDatabase = async () => {
  if (!state.projectDir) return;
  const dataDir = window.api.pathJoin(state.projectDir, "data");
  const readJsonSafe = async (fileName, fallback) => {
    const filePath = window.api.pathJoin(dataDir, fileName);
    if (await window.api.fileExists(filePath)) {
      return window.api.readJson(filePath);
    }
    return fallback;
  };

  const applyLabelOverrides = (list, overrides) => {
    if (!overrides) return list;
    const result = Array.isArray(list) ? [...list] : [];
    if (Array.isArray(overrides)) {
      overrides.forEach((name, index) => {
        if (name) result[index] = name;
      });
    } else if (typeof overrides === "object") {
      for (const [key, name] of Object.entries(overrides)) {
        const index = Number(key);
        if (!Number.isFinite(index) || !name) continue;
        result[index] = name;
      }
    }
    return result;
  };

  state.projectData.system = await readJsonSafe("System.json", null);
  const labelOverrides = await readJsonSafe("LabelOverrides.json", null);
  if (state.projectData.system && labelOverrides) {
    const system = { ...state.projectData.system };
    system.switches = applyLabelOverrides(system.switches || [], labelOverrides.switches || labelOverrides.switch || labelOverrides.S);
    system.variables = applyLabelOverrides(system.variables || [], labelOverrides.variables || labelOverrides.variable || labelOverrides.V);
    state.projectData.system = system;
    log("LabelOverrides.json を読み込みました。");
  }
  updateEncryptionInfo(state.projectData.system);
  state.projectData.items = await readJsonSafe("Items.json", []);
  state.projectData.weapons = await readJsonSafe("Weapons.json", []);
  state.projectData.armors = await readJsonSafe("Armors.json", []);
  state.projectData.actors = await readJsonSafe("Actors.json", []);
  state.projectData.classes = await readJsonSafe("Classes.json", []);
  state.projectData.states = await readJsonSafe("States.json", []);
};

const detectSaveType = (fileName) => {
  const info = parseSaveFileName(fileName);
  if (!info) return "save";
  if (info.base === "global") return "global";
  if (info.base === "config") return "config";
  return "save";
};

const parseSaveFileInfo = (fileName) => {
  const info = parseSaveFileName(fileName);
  if (!info) return { priority: 3, type: "other", name: fileName.toLowerCase() };
  if (info.base === "global") return { priority: 0, type: "global" };
  if (info.base === "config") return { priority: 1, type: "config" };
  const match = info.base.match(/^file(\d+)$/);
  if (match) {
    const num = Number(match[1]);
    return { priority: 2, type: "file", num: Number.isFinite(num) ? num : null };
  }
  return { priority: 3, type: "other", name: info.base };
};

const getSaveFileLabel = (fileName) => {
  const info = parseSaveFileName(fileName);
  if (!info) return fileName;
  if (info.base === "global") return `${fileName} (グローバル)`;
  if (info.base === "config") return `${fileName} (設定)`;
  const match = info.base.match(/^file(\d+)$/);
  if (match) {
    const num = Number(match[1]);
    if (Number.isFinite(num)) {
      return `${fileName} (スロット ${num + 1})`;
    }
  }
  return fileName;
};

const tryParseJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const normalizeBase64 = (text) => {
  const cleaned = text.replace(/\s+/g, "");
  const base = cleaned.replace(/-/g, "+").replace(/_/g, "/").replace(/\./g, "=");
  const pad = (4 - (base.length % 4)) % 4;
  return base + "=".repeat(pad);
};

const normalizeJsonExArray = (value, fallback = []) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object" && Array.isArray(value["@a"])) {
    return value["@a"];
  }
  return fallback;
};

const ensureJsonExArray = (container, key, fallback) => {
  if (!container) return fallback;
  const current = container[key];
  if (Array.isArray(current)) return current;
  if (current && typeof current === "object" && Array.isArray(current["@a"])) {
    return current["@a"];
  }
  container[key] = fallback;
  return fallback;
};

const getJsonExArrayOrObject = (value, fallback) => {
  if (Array.isArray(value)) return value;
  if (value && typeof value === "object") {
    if (Array.isArray(value["@a"])) return value["@a"];
    return value;
  }
  return fallback;
};

const pickDefaultDiffFiles = (files) => {
  const file9 = files.find((file) => getSaveSlotNumber(file) === 9);
  const file10 = files.find((file) => getSaveSlotNumber(file) === 10);
  if (file9 && file10) return [file9, file10];
  const saveFiles = files.filter((file) => getSaveSlotNumber(file) !== null);
  if (saveFiles.length >= 2) return [saveFiles[0], saveFiles[1]];
  if (saveFiles.length === 1) {
    const fallback = files.find((file) => file !== saveFiles[0]) || saveFiles[0];
    return [saveFiles[0], fallback];
  }
  if (files.length >= 2) return [files[0], files[1]];
  return [files[0] || "", files[0] || ""];
};

const populateSaveSelect = (selectEl, files, selectedValue, emptyLabel) => {
  if (!selectEl) return;
  selectEl.innerHTML = "";
  if (files.length === 0) {
    selectEl.appendChild(new Option(emptyLabel || "セーブファイルなし", ""));
    return;
  }
  for (const file of files) {
    selectEl.appendChild(new Option(getSaveFileLabel(file), file));
  }
  if (selectedValue && files.includes(selectedValue)) {
    selectEl.value = selectedValue;
  }
};

const decodeSaveTextWithEncoding = (text, arrayBuffer) => {
  const trimmed = text.trim();
  const direct = tryParseJson(trimmed);
  if (direct) {
    return { data: direct, encoding: "plain" };
  }

  if (window.pako?.inflate) {
    try {
      const inflated = window.pako.inflate(trimmed, { to: "string" });
      const parsed = tryParseJson(inflated);
      if (parsed) {
        return { data: parsed, encoding: "pako" };
      }
    } catch {
      // ignore
    }
  }

  const cleaned = trimmed.replace(/\s+/g, "");
  const base64Candidates = [cleaned, normalizeBase64(cleaned)];
  for (const candidate of base64Candidates) {
    const decompressed = window.LZString?.decompressFromBase64(candidate);
    if (decompressed) {
      const parsed = tryParseJson(decompressed);
      if (parsed) {
        return { data: parsed, encoding: "lz-base64" };
      }
    }
  }

  if (window.LZString?.decompressFromEncodedURIComponent) {
    const decompressed = window.LZString.decompressFromEncodedURIComponent(cleaned);
    if (decompressed) {
      const parsed = tryParseJson(decompressed);
      if (parsed) {
        return { data: parsed, encoding: "lz-uri" };
      }
    }
  }

  if (arrayBuffer && window.LZString?.decompressFromUint8Array) {
    const decompressed = window.LZString.decompressFromUint8Array(new Uint8Array(arrayBuffer));
    if (decompressed) {
      const parsed = tryParseJson(decompressed);
      if (parsed) {
        return { data: parsed, encoding: "lz-uint8" };
      }
    }
  }

  throw new Error("セーブデータの復号に失敗しました。");
};

const decodeSaveText = (text, arrayBuffer) => {
  const result = decodeSaveTextWithEncoding(text, arrayBuffer);
  state.saveEncoding = result.encoding;
  return result.data;
};

const encodeSaveText = (data) => {
  const json = JSON.stringify(data);
  if (state.saveEncoding === "plain") {
    return json;
  }
  if (state.saveEncoding === "pako" && window.pako?.deflate) {
    return window.pako.deflate(json, { to: "string", level: 1 });
  }
  if (state.saveEncoding === "lz-uri" && window.LZString?.compressToEncodedURIComponent) {
    return window.LZString.compressToEncodedURIComponent(json);
  }
  if (state.saveEncoding === "lz-uint8" && window.LZString?.compressToUint8Array) {
    return window.LZString.compressToUint8Array(json);
  }
  return window.LZString?.compressToBase64(json) || "";
};

const loadSaveFileContents = async (fileName) => {
  if (!fileName) {
    throw new Error("セーブファイルが選択されていません。");
  }
  const baseDir = state.saveDir || window.api.pathJoin(state.projectDir, "save");
  const filePath = window.api.pathJoin(baseDir, fileName);
  let text = "";
  let buffer = null;
  try {
    text = await window.api.readText(filePath);
  } catch {
    text = "";
  }
  try {
    buffer = await window.api.readBinary(filePath);
  } catch {
    buffer = null;
  }
  if (!text && !buffer) {
    throw new Error("セーブファイルを読み込めませんでした。");
  }
  const result = decodeSaveTextWithEncoding(text, buffer);
  return { filePath, data: result.data, encoding: result.encoding };
};

const makeBackupPath = (filePath) => {
  const dir = window.api.pathDirname(filePath);
  const base = window.api.pathBasename(filePath);
  const now = new Date();
  const stamp = `${now.getFullYear()}${padNumber(now.getMonth() + 1, 2)}${padNumber(
    now.getDate(),
    2
  )}-${padNumber(now.getHours(), 2)}${padNumber(now.getMinutes(), 2)}${padNumber(
    now.getSeconds(),
    2
  )}`;
  return window.api.pathJoin(dir, `${base}.bak-${stamp}`);
};

const ensureSaveStructure = () => {
  if (!state.saveData) return;
  if (!state.saveData.party) state.saveData.party = { _gold: 0, _items: {}, _weapons: {}, _armors: {} };
  if (!state.saveData.party._items) state.saveData.party._items = {};
  if (!state.saveData.party._weapons) state.saveData.party._weapons = {};
  if (!state.saveData.party._armors) state.saveData.party._armors = {};
  if (!state.saveData.switches) state.saveData.switches = { _data: [] };
  ensureJsonExArray(state.saveData.switches, "_data", []);
  if (!state.saveData.variables) state.saveData.variables = { _data: [] };
  ensureJsonExArray(state.saveData.variables, "_data", []);
};

const renderDiffSection = (title, rows) => {
  if (!diffResultEl) return;
  const section = document.createElement("div");
  section.className = "save-diff__section";
  const heading = document.createElement("h4");
  heading.textContent = `${title} (${rows.length}件)`;
  section.appendChild(heading);
  const list = document.createElement("div");
  list.className = "save-diff__list";
  if (rows.length === 0) {
    const empty = document.createElement("div");
    empty.textContent = "変更なし";
    list.appendChild(empty);
  } else {
    for (const row of rows) {
      const item = document.createElement("div");
      item.textContent = row;
      list.appendChild(item);
    }
  }
  section.appendChild(list);
  diffResultEl.appendChild(section);
};

const buildSaveDiffSections = (baseData, targetData) => {
  const sections = [];
  const switchNames = state.projectData.system?.switches || [];
  const variableNames = state.projectData.system?.variables || [];

  const switchRows = [];
  const baseSwitches = normalizeJsonExArray(baseData?.switches?._data, []);
  const targetSwitches = normalizeJsonExArray(targetData?.switches?._data, []);
  const maxSwitch = Math.max(baseSwitches.length, targetSwitches.length, switchNames.length);
  for (let i = 1; i < maxSwitch; i++) {
    const before = Boolean(baseSwitches[i]);
    const after = Boolean(targetSwitches[i]);
    if (before === after) continue;
    const name = switchNames[i] ? ` ${switchNames[i]}` : "";
    switchRows.push(`S${i}${name}: ${before ? "ON" : "OFF"} -> ${after ? "ON" : "OFF"}`);
  }
  sections.push({ title: "スイッチ", rows: switchRows });

  const variableRows = [];
  const baseVariables = normalizeJsonExArray(baseData?.variables?._data, []);
  const targetVariables = normalizeJsonExArray(targetData?.variables?._data, []);
  const maxVariable = Math.max(baseVariables.length, targetVariables.length, variableNames.length);
  for (let i = 1; i < maxVariable; i++) {
    const before = Number(baseVariables[i] ?? 0);
    const after = Number(targetVariables[i] ?? 0);
    if (before === after) continue;
    const name = variableNames[i] ? ` ${variableNames[i]}` : "";
    const delta = after - before;
    const deltaText = Number.isFinite(delta) ? ` (Δ${delta >= 0 ? "+" : ""}${delta})` : "";
    variableRows.push(`V${i}${name}: ${before} -> ${after}${deltaText}`);
  }
  sections.push({ title: "変数", rows: variableRows });

  const goldRows = [];
  const goldBefore = Number(baseData?.party?._gold ?? 0);
  const goldAfter = Number(targetData?.party?._gold ?? 0);
  if (goldBefore !== goldAfter) {
    const delta = goldAfter - goldBefore;
    goldRows.push(`所持金: ${goldBefore} -> ${goldAfter} (Δ${delta >= 0 ? "+" : ""}${delta})`);
  }
  sections.push({ title: "所持金", rows: goldRows });

  const diffCountMap = (baseMap, targetMap, nameResolver) => {
    const rows = [];
    const keys = new Set([...Object.keys(baseMap || {}), ...Object.keys(targetMap || {})]);
    for (const key of keys) {
      const id = Number(key);
      if (!Number.isFinite(id)) continue;
      const before = Number(baseMap?.[key] ?? 0);
      const after = Number(targetMap?.[key] ?? 0);
      if (before === after) continue;
      const name = nameResolver?.(id) || "";
      const label = name ? `${id} ${name}` : `${id}`;
      rows.push(`${label}: ${before} -> ${after}`);
    }
    rows.sort((a, b) => a.localeCompare(b, "en"));
    return rows;
  };

  const itemRows = diffCountMap(baseData?.party?._items, targetData?.party?._items, (id) => state.projectData.items?.[id]?.name);
  sections.push({ title: "アイテム", rows: itemRows });

  const weaponRows = diffCountMap(baseData?.party?._weapons, targetData?.party?._weapons, (id) => state.projectData.weapons?.[id]?.name);
  sections.push({ title: "武器", rows: weaponRows });

  const armorRows = diffCountMap(baseData?.party?._armors, targetData?.party?._armors, (id) => state.projectData.armors?.[id]?.name);
  sections.push({ title: "防具", rows: armorRows });

  const actorRows = [];
  const baseActorsRaw = getJsonExArrayOrObject(baseData?.actors?._data, []);
  const targetActorsRaw = getJsonExArrayOrObject(targetData?.actors?._data, []);
  const normalizeActorArray = (value) => {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== "object") return [];
    const normalized = [];
    for (const [key, actor] of Object.entries(value)) {
      const index = Number(key);
      if (Number.isFinite(index)) normalized[index] = actor;
    }
    return normalized;
  };
  const baseActors = normalizeActorArray(baseActorsRaw);
  const targetActors = normalizeActorArray(targetActorsRaw);
  const maxActors = Math.max(baseActors.length, targetActors.length);
  for (let i = 1; i < maxActors; i++) {
    const before = baseActors[i];
    const after = targetActors[i];
    if (!before && !after) continue;
    const actorName = after?._name || before?._name || state.projectData.actors?.[i]?.name || `Actor${i}`;
    const fields = [
      ["_level", "Lv"],
      ["_hp", "HP"],
      ["_mp", "MP"],
      ["_tp", "TP"]
    ];
    for (const [key, label] of fields) {
      const beforeVal = Number(before?.[key] ?? 0);
      const afterVal = Number(after?.[key] ?? 0);
      if (beforeVal === afterVal) continue;
      actorRows.push(`${actorName} (${i}) ${label}: ${beforeVal} -> ${afterVal}`);
    }
  }
  sections.push({ title: "アクター", rows: actorRows });

  return sections;
};

const parseRegionList = (value) => {
  if (!value) return [];
  return value
    .split(",")
    .flatMap((item) => {
      const trimmed = item.trim();
      if (!trimmed) return [];
      const range = trimmed.split("-");
      if (range.length === 2) {
        const start = Number(range[0]);
        const end = Number(range[1]);
        if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
        const [min, max] = start <= end ? [start, end] : [end, start];
        return Array.from({ length: max - min + 1 }, (_, i) => min + i);
      }
      const num = Number(trimmed);
      return Number.isFinite(num) ? [num] : [];
    })
    .filter((num) => num > 0);
};

const loadPluginSettings = async () => {
  if (!state.projectDir) return;
  state.hiddenPassageRegions = new Set();
  state.overpassRegions = new Set();
  const pluginsPath = window.api.pathJoin(state.projectDir, "js", "plugins.js");
  if (!(await window.api.fileExists(pluginsPath))) return;
  try {
    const content = await window.api.readText(pluginsPath);
    const match = content.match(/var\\s+\\$plugins\\s*=\\s*(\\[[\\s\\S]*?\\]);/);
    if (!match) return;
    const plugins = JSON.parse(match[1]);
    const hiddenPassage = plugins.find((p) => p && p.name === "MPP_HiddenPassage" && p.status);
    if (hiddenPassage?.parameters) {
      const passable = parseRegionList(hiddenPassage.parameters["Passable Region Ids"]);
      const impassable = parseRegionList(hiddenPassage.parameters["Impassable Region Ids"]);
      state.hiddenPassageRegions = new Set([...passable, ...impassable]);
    }

    const overpass = plugins.find((p) => p && p.name === "OverpassTile" && p.status);
    if (overpass?.parameters) {
      const overRegion = Number(overpass.parameters.overPathRegion || 0);
      if (overRegion > 0) state.overpassRegions.add(overRegion);
    }
  } catch (error) {
    log(`プラグイン設定の読込に失敗しました: ${error.message}`);
  }
};

const expForLevel = (classId, level) => {
  const klass = state.projectData.classes?.[classId];
  if (!klass || !klass.expParams) return 0;
  const [basis, extra, accA, accB] = klass.expParams;
  const lv = Math.max(1, Number(level) || 1);
  const lv1 = lv - 1;
  const exp =
    (basis * Math.pow(lv1, 0.9 + accA / 250) * lv1 * lv) / 2 +
    lv1 * extra +
    (lv1 * lv1 * accB) / 2;
  return Math.round(exp);
};
const loadImage = (filePath) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`画像を読み込めません: ${filePath}`));
    img.src = window.api.toFileUrl(filePath);
  });
};

const loadImageFromBuffer = (buffer) => {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: "image/png" });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("画像を読み込めません: decrypted buffer"));
    };
    img.src = url;
  });
};

const hasSignature = (bytes, signature, offset = 0) => {
  if (bytes.length < offset + signature.length) return false;
  for (let i = 0; i < signature.length; i++) {
    if (bytes[offset + i] !== signature[i]) return false;
  }
  return true;
};

const xorBytes = (bytes, keyBytes, offset = 0, length = 16) => {
  for (let i = 0; i < length && offset + i < bytes.length; i++) {
    bytes[offset + i] ^= keyBytes[i % keyBytes.length];
  }
};

const decryptPngBuffer = (arrayBuffer, keyBytes) => {
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const headerLength = 16;
  const bytes = new Uint8Array(arrayBuffer);
  if (hasSignature(bytes, pngSignature)) return bytes;

  const rpgmvHeader = [
    0x52, 0x50, 0x47, 0x4d, 0x56, 0x00, 0x00, 0x00,
    0x00, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00
  ];
  const rpgmzHeader = [
    0x52, 0x50, 0x47, 0x4d, 0x5a, 0x00, 0x00, 0x00,
    0x00, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00
  ];

  const headerMatches = hasSignature(bytes, rpgmvHeader) || hasSignature(bytes, rpgmzHeader);

  const tryDecrypt = (sourceBytes) => {
    const candidate = new Uint8Array(sourceBytes);
    xorBytes(candidate, keyBytes, 0, headerLength);
    return hasSignature(candidate, pngSignature) ? candidate : null;
  };

  if (headerMatches && bytes.length > headerLength) {
    const stripped = bytes.slice(headerLength);
    const decrypted = tryDecrypt(stripped);
    if (decrypted) return decrypted;
  }

  const direct = tryDecrypt(bytes);
  if (direct) return direct;

  if (!headerMatches && bytes.length > headerLength) {
    const stripped = bytes.slice(headerLength);
    const decrypted = tryDecrypt(stripped);
    if (decrypted) return decrypted;
  }

  return bytes;
};

const decryptResourceBuffer = (arrayBuffer, keyBytes) => {
  const headerLength = 16;
  const bytes = new Uint8Array(arrayBuffer);
  const rpgmvHeader = [
    0x52, 0x50, 0x47, 0x4d, 0x56, 0x00, 0x00, 0x00,
    0x00, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00
  ];
  const rpgmzHeader = [
    0x52, 0x50, 0x47, 0x4d, 0x5a, 0x00, 0x00, 0x00,
    0x00, 0x03, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00
  ];
  let payload = bytes;
  if (hasSignature(bytes, rpgmvHeader) || hasSignature(bytes, rpgmzHeader)) {
    payload = bytes.slice(headerLength);
  }
  const output = new Uint8Array(payload);
  xorBytes(output, keyBytes, 0, headerLength);
  return output;
};

const resolveImagePath = async (baseDir, imageName) => {
  const pngPath = window.api.pathJoin(baseDir, `${imageName}.png`);
  if (await window.api.fileExists(pngPath)) return { path: pngPath, encrypted: false };
  const encPath = window.api.pathJoin(baseDir, `${imageName}.png_`);
  if (await window.api.fileExists(encPath)) return { path: encPath, encrypted: true };
  const mvEncPath = window.api.pathJoin(baseDir, `${imageName}.rpgmvp`);
  if (await window.api.fileExists(mvEncPath)) return { path: mvEncPath, encrypted: true };
  return null;
};

const loadProjectImage = async (projectDir, subDir, imageName) => {
  const baseDir = window.api.pathJoin(projectDir, "img", subDir);
  const resolved = await resolveImagePath(baseDir, imageName);
  if (!resolved) {
    log(`画像が見つかりません: ${imageName}`);
    return null;
  }
  if (!resolved.encrypted) {
    return loadImage(resolved.path);
  }
  if (!state.encryptionKeyBytes) {
    log(`暗号化画像の鍵が見つかりません: ${resolved.path}`);
    return null;
  }
  const buffer = await window.api.readBinary(resolved.path);
  const decrypted = decryptPngBuffer(buffer, state.encryptionKeyBytes);
  return loadImageFromBuffer(decrypted);
};

const drawParallax = (ctx, img, mapWidthPx, mapHeightPx, loopX, loopY) => {
  if (!img) return;
  if (!loopX && !loopY) {
    ctx.drawImage(img, 0, 0);
    return;
  }
  const tileW = img.width || mapWidthPx;
  const tileH = img.height || mapHeightPx;
  for (let y = 0; y < mapHeightPx; y += tileH) {
    for (let x = 0; x < mapWidthPx; x += tileW) {
      ctx.drawImage(img, x, y);
    }
    if (!loopX) break;
  }
};
const getTilesetImage = async (projectDir, imageName) => {
  if (!imageName) return null;
  if (state.tileImageCache.has(imageName)) {
    return state.tileImageCache.get(imageName);
  }
  const img = await loadProjectImage(projectDir, "tilesets", imageName);
  if (!img) return null;
  state.tileImageCache.set(imageName, img);
  return img;
};

const getCharacterImage = async (projectDir, imageName) => {
  if (!imageName) return null;
  if (state.characterImageCache.has(imageName)) {
    return state.characterImageCache.get(imageName);
  }
  const img = await loadProjectImage(projectDir, "characters", imageName);
  if (!img) return null;
  state.characterImageCache.set(imageName, img);
  return img;
};

const getTilesetImagesForMap = async (projectDir, tileset) => {
  const names = tileset?.tilesetNames || [];
  const images = [];
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  for (const index of order) {
    const name = names[index] || "";
    images[index] = await getTilesetImage(projectDir, name);
  }
  return images;
};

const createCanvas = (width, height) => {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
};

const Tilemap = {
  TILE_ID_A1: 2048,
  TILE_ID_A2: 2816,
  TILE_ID_A3: 4352,
  TILE_ID_A4: 5888,
  TILE_ID_A5: 1536,
  TILE_ID_B: 0,
  TILE_ID_C: 256,
  TILE_ID_D: 512,
  TILE_ID_E: 768,
  TILE_ID_MAX: 8192,

  isVisibleTile(tileId) {
    return tileId > 0 && tileId < this.TILE_ID_MAX;
  },
  isAutotile(tileId) {
    return tileId >= this.TILE_ID_A1;
  },
  getAutotileKind(tileId) {
    return Math.floor((tileId - this.TILE_ID_A1) / 48);
  },
  getAutotileShape(tileId) {
    return (tileId - this.TILE_ID_A1) % 48;
  },
  isTileA1(tileId) {
    return tileId >= this.TILE_ID_A1 && tileId < this.TILE_ID_A2;
  },
  isTileA2(tileId) {
    return tileId >= this.TILE_ID_A2 && tileId < this.TILE_ID_A3;
  },
  isTileA3(tileId) {
    return tileId >= this.TILE_ID_A3 && tileId < this.TILE_ID_A4;
  },
  isTileA4(tileId) {
    return tileId >= this.TILE_ID_A4 && tileId < this.TILE_ID_A5;
  },
  isTileA5(tileId) {
    return tileId >= this.TILE_ID_A5 && tileId < this.TILE_ID_A1;
  },
  isTileB(tileId) {
    return tileId >= this.TILE_ID_B && tileId < this.TILE_ID_C;
  },
  isTileC(tileId) {
    return tileId >= this.TILE_ID_C && tileId < this.TILE_ID_D;
  },
  isTileD(tileId) {
    return tileId >= this.TILE_ID_D && tileId < this.TILE_ID_E;
  },
  isTileE(tileId) {
    return tileId >= this.TILE_ID_E && tileId < this.TILE_ID_MAX;
  },
  isTableTile(tileId, flags) {
    return this.isTileA2(tileId) && ((flags[tileId] || 0) & 0x80) !== 0;
  },
  isShadowingTile(tileId) {
    return this.isTileA3(tileId) || this.isTileA4(tileId);
  },
  isHigherTile(tileId, flags) {
    return ((flags[tileId] || 0) & 0x10) !== 0;
  },
  FLOOR_AUTOTILE_TABLE: [
    [[2, 4], [1, 4], [2, 3], [1, 3]],
    [[2, 0], [1, 4], [2, 3], [1, 3]],
    [[2, 4], [3, 0], [2, 3], [1, 3]],
    [[2, 0], [3, 0], [2, 3], [1, 3]],
    [[2, 4], [1, 4], [2, 3], [3, 1]],
    [[2, 0], [1, 4], [2, 3], [3, 1]],
    [[2, 4], [3, 0], [2, 3], [3, 1]],
    [[2, 0], [3, 0], [2, 3], [3, 1]],
    [[2, 4], [1, 4], [2, 1], [1, 3]],
    [[2, 0], [1, 4], [2, 1], [1, 3]],
    [[2, 4], [3, 0], [2, 1], [1, 3]],
    [[2, 0], [3, 0], [2, 1], [1, 3]],
    [[2, 4], [1, 4], [2, 1], [3, 1]],
    [[2, 0], [1, 4], [2, 1], [3, 1]],
    [[2, 4], [3, 0], [2, 1], [3, 1]],
    [[2, 0], [3, 0], [2, 1], [3, 1]],
    [[0, 4], [1, 4], [0, 3], [1, 3]],
    [[0, 4], [3, 0], [0, 3], [1, 3]],
    [[0, 4], [1, 4], [0, 3], [3, 1]],
    [[0, 4], [3, 0], [0, 3], [3, 1]],
    [[2, 2], [1, 2], [2, 3], [1, 3]],
    [[2, 2], [1, 2], [2, 3], [3, 1]],
    [[2, 2], [1, 2], [2, 1], [1, 3]],
    [[2, 2], [1, 2], [2, 1], [3, 1]],
    [[2, 4], [3, 4], [2, 3], [3, 3]],
    [[2, 4], [3, 4], [2, 1], [3, 3]],
    [[2, 0], [3, 4], [2, 3], [3, 3]],
    [[2, 0], [3, 4], [2, 1], [3, 3]],
    [[2, 4], [1, 4], [2, 5], [1, 5]],
    [[2, 0], [1, 4], [2, 5], [1, 5]],
    [[2, 4], [3, 0], [2, 5], [1, 5]],
    [[2, 0], [3, 0], [2, 5], [1, 5]],
    [[0, 4], [3, 4], [0, 3], [3, 3]],
    [[2, 2], [1, 2], [2, 5], [1, 5]],
    [[0, 2], [1, 2], [0, 3], [1, 3]],
    [[0, 2], [1, 2], [0, 3], [3, 1]],
    [[2, 2], [3, 2], [2, 3], [3, 3]],
    [[2, 2], [3, 2], [2, 1], [3, 3]],
    [[2, 4], [3, 4], [2, 5], [3, 5]],
    [[2, 0], [3, 4], [2, 5], [3, 5]],
    [[0, 4], [1, 4], [0, 5], [1, 5]],
    [[0, 4], [3, 0], [0, 5], [1, 5]],
    [[0, 2], [3, 2], [0, 3], [3, 3]],
    [[0, 2], [1, 2], [0, 5], [1, 5]],
    [[0, 4], [3, 4], [0, 5], [3, 5]],
    [[2, 2], [3, 2], [2, 5], [3, 5]],
    [[0, 2], [3, 2], [0, 5], [3, 5]],
    [[0, 0], [1, 0], [0, 1], [1, 1]]
  ],
  WALL_AUTOTILE_TABLE: [
    [[2, 2], [1, 2], [2, 1], [1, 1]],
    [[0, 2], [1, 2], [0, 1], [1, 1]],
    [[2, 0], [1, 0], [2, 1], [1, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[2, 2], [3, 2], [2, 1], [3, 1]],
    [[0, 2], [3, 2], [0, 1], [3, 1]],
    [[2, 0], [3, 0], [2, 1], [3, 1]],
    [[0, 0], [3, 0], [0, 1], [3, 1]],
    [[2, 2], [1, 2], [2, 3], [1, 3]],
    [[0, 2], [1, 2], [0, 3], [1, 3]],
    [[2, 0], [1, 0], [2, 3], [1, 3]],
    [[0, 0], [1, 0], [0, 3], [1, 3]],
    [[2, 2], [3, 2], [2, 3], [3, 3]],
    [[0, 2], [3, 2], [0, 3], [3, 3]],
    [[2, 0], [3, 0], [2, 3], [3, 3]],
    [[0, 0], [3, 0], [0, 3], [3, 3]]
  ],
  WATERFALL_AUTOTILE_TABLE: [
    [[2, 0], [1, 0], [2, 1], [1, 1]],
    [[0, 0], [1, 0], [0, 1], [1, 1]],
    [[2, 0], [3, 0], [2, 1], [3, 1]],
    [[0, 0], [3, 0], [0, 1], [3, 1]]
  ]
};

const getMapData = (map, x, y, z) => {
  if (x < 0 || y < 0 || x >= map.width || y >= map.height) return 0;
  return map.data[(z * map.height + y) * map.width + x] || 0;
};

const addRect = (ops, setNumber, sx, sy, dx, dy, w, h) => {
  ops.push({ setNumber, sx, sy, dx, dy, w, h });
};

const addShadowRect = (ops, dx, dy, w, h) => {
  ops.push({ setNumber: -1, sx: 0, sy: 0, dx, dy, w, h });
};

const resolveExportRoot = async (gameTitle) => {
  await ensureAppPath();
  let resolvedRoot = window.api.pathJoin(state.appPath, "exports", gameTitle);
  try {
    await window.api.ensureDir(resolvedRoot);
  } catch (error) {
    await ensureUserDataPath();
    resolvedRoot = window.api.pathJoin(state.userDataPath, "mzMapping", "exports", gameTitle);
    await window.api.ensureDir(resolvedRoot);
    log("アプリ配下に書き込めないため、ユーザーデータ領域へ出力します。");
  }
  return resolvedRoot;
};

const addNormalTile = (ops, tileId, dx, dy) => {
  let setNumber = 0;
  if (Tilemap.isTileA5(tileId)) {
    setNumber = 4;
  } else {
    setNumber = 5 + Math.floor(tileId / 256);
  }
  const w = tileSize;
  const h = tileSize;
  const sx = (Math.floor(tileId / 128) % 2) * 8 + (tileId % 8);
  const sy = Math.floor((tileId % 256) / 8) % 16;
  addRect(ops, setNumber, sx * w, sy * h, dx, dy, w, h);
};

const addAutotile = (ops, tileId, dx, dy, flags) => {
  let autotileTable = Tilemap.FLOOR_AUTOTILE_TABLE;
  const kind = Tilemap.getAutotileKind(tileId);
  const shape = Tilemap.getAutotileShape(tileId);
  const tx = kind % 8;
  const ty = Math.floor(kind / 8);
  let setNumber = 0;
  let bx = 0;
  let by = 0;
  let isTable = false;
  const animationFrame = 0;

  if (Tilemap.isTileA1(tileId)) {
    const waterSurfaceIndex = [0, 1, 2, 1][animationFrame % 4];
    setNumber = 0;
    if (kind === 0) {
      bx = waterSurfaceIndex * 2;
      by = 0;
    } else if (kind === 1) {
      bx = waterSurfaceIndex * 2;
      by = 3;
    } else if (kind === 2) {
      bx = 6;
      by = 0;
    } else if (kind === 3) {
      bx = 6;
      by = 3;
    } else {
      bx = Math.floor(tx / 4) * 8;
      by = ty * 6 + (Math.floor(tx / 2) % 2) * 3;
      if (kind % 2 === 0) {
        bx += waterSurfaceIndex * 2;
      } else {
        bx += 6;
        autotileTable = Tilemap.WATERFALL_AUTOTILE_TABLE;
        by += animationFrame % 3;
      }
    }
  } else if (Tilemap.isTileA2(tileId)) {
    setNumber = 1;
    bx = tx * 2;
    by = (ty - 2) * 3;
    isTable = Tilemap.isTableTile(tileId, flags);
  } else if (Tilemap.isTileA3(tileId)) {
    setNumber = 2;
    bx = tx * 2;
    by = (ty - 6) * 2;
    autotileTable = Tilemap.WALL_AUTOTILE_TABLE;
  } else if (Tilemap.isTileA4(tileId)) {
    setNumber = 3;
    bx = tx * 2;
    by = Math.floor((ty - 10) * 2.5 + (ty % 2 === 1 ? 0.5 : 0));
    if (ty % 2 === 1) {
      autotileTable = Tilemap.WALL_AUTOTILE_TABLE;
    }
  }

  const table = autotileTable[shape];
  if (!table) return;
  const w1 = tileSize / 2;
  const h1 = tileSize / 2;

  for (let i = 0; i < 4; i++) {
    const qsx = table[i][0];
    const qsy = table[i][1];
    const sx1 = (bx * 2 + qsx) * w1;
    const sy1 = (by * 2 + qsy) * h1;
    const dx1 = dx + (i % 2) * w1;
    const dy1 = dy + Math.floor(i / 2) * h1;
    if (isTable && (qsy === 1 || qsy === 5)) {
      const qsx2 = qsy === 1 ? (4 - qsx) % 4 : qsx;
      const qsy2 = 3;
      const sx2 = (bx * 2 + qsx2) * w1;
      const sy2 = (by * 2 + qsy2) * h1;
      addRect(ops, setNumber, sx2, sy2, dx1, dy1, w1, h1);
      addRect(ops, setNumber, sx1, sy1, dx1, dy1 + h1 / 2, w1, h1 / 2);
    } else {
      addRect(ops, setNumber, sx1, sy1, dx1, dy1, w1, h1);
    }
  }
};

const addTableEdge = (ops, tileId, dx, dy) => {
  if (!Tilemap.isTileA2(tileId)) return;
  const autotileTable = Tilemap.FLOOR_AUTOTILE_TABLE;
  const kind = Tilemap.getAutotileKind(tileId);
  const shape = Tilemap.getAutotileShape(tileId);
  const tx = kind % 8;
  const ty = Math.floor(kind / 8);
  const setNumber = 1;
  const bx = tx * 2;
  const by = (ty - 2) * 3;
  const table = autotileTable[shape];
  const w1 = tileSize / 2;
  const h1 = tileSize / 2;
  for (let i = 0; i < 2; i++) {
    const qsx = table[2 + i][0];
    const qsy = table[2 + i][1];
    const sx1 = (bx * 2 + qsx) * w1;
    const sy1 = (by * 2 + qsy) * h1 + h1 / 2;
    const dx1 = dx + (i % 2) * w1;
    const dy1 = dy + Math.floor(i / 2) * h1;
    addRect(ops, setNumber, sx1, sy1, dx1, dy1, w1, h1 / 2);
  }
};

const addShadow = (ops, shadowBits, dx, dy) => {
  if (shadowBits === 0) return;
  const w1 = tileSize / 2;
  const h1 = tileSize / 2;
  for (let i = 0; i < 4; i++) {
    if (shadowBits & (1 << i)) {
      const dx1 = dx + (i % 2) * w1;
      const dy1 = dy + Math.floor(i / 2) * h1;
      addShadowRect(ops, dx1, dy1, w1, h1);
    }
  }
};

const addSpotTile = (lowerOps, upperOps, tileId, dx, dy, flags, forceHigher = false) => {
  if (Tilemap.isAutotile(tileId)) {
    if (forceHigher || Tilemap.isHigherTile(tileId, flags)) {
      addAutotile(upperOps, tileId, dx, dy, flags);
    } else {
      addAutotile(lowerOps, tileId, dx, dy, flags);
    }
  } else {
    if (forceHigher || Tilemap.isHigherTile(tileId, flags)) {
      addNormalTile(upperOps, tileId, dx, dy);
    } else {
      addNormalTile(lowerOps, tileId, dx, dy);
    }
  }
};

const renderMapToCanvas = async (projectDir, map, tileset, tilesetImages) => {
  const canvas = createCanvas(map.width * tileSize, map.height * tileSize);
  const ctx = canvas.getContext("2d");
  const lowerOps = [];
  const upperOps = [];
  const flags = tileset?.flags || [];

  if (map.parallaxName && map.parallaxName.length > 0 && map.parallaxShow !== false) {
    const parallax = await loadProjectImage(projectDir, "parallaxes", map.parallaxName);
    drawParallax(
      ctx,
      parallax,
      canvas.width,
      canvas.height,
      !!map.parallaxLoopX,
      !!map.parallaxLoopY
    );
  }

  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const dx = x * tileSize;
      const dy = y * tileSize;

      const tileId0 = getMapData(map, x, y, 0);
      const tileId1 = getMapData(map, x, y, 1);
      const tileId2 = getMapData(map, x, y, 2);
      const tileId3 = getMapData(map, x, y, 3);
      const shadowBits = getMapData(map, x, y, 4);
      const regionId = getMapData(map, x, y, 5);
      const forceHigher = state.hiddenPassageRegions?.has(regionId);
      const isOverpass = state.overpassRegions?.has(regionId);
      const upperTileId1 = getMapData(map, x, y - 1, 1);

      if (Tilemap.isVisibleTile(tileId0)) {
        addSpotTile(lowerOps, upperOps, tileId0, dx, dy, flags, forceHigher);
      }
      if (Tilemap.isVisibleTile(tileId1)) {
        addSpotTile(lowerOps, upperOps, tileId1, dx, dy, flags, forceHigher);
      }

      addShadow(lowerOps, shadowBits, dx, dy);

      if (
        Tilemap.isTableTile(upperTileId1, flags) &&
        !Tilemap.isTableTile(tileId1, flags) &&
        !Tilemap.isShadowingTile(tileId0)
      ) {
        addTableEdge(lowerOps, upperTileId1, dx, dy);
      }

      if (Tilemap.isVisibleTile(tileId2)) {
        addSpotTile(lowerOps, upperOps, tileId2, dx, dy, flags, forceHigher || isOverpass);
      }
      if (Tilemap.isVisibleTile(tileId3)) {
        addSpotTile(lowerOps, upperOps, tileId3, dx, dy, flags, forceHigher || isOverpass);
      }
    }
  }

  const drawOps = (ops) => {
    for (const op of ops) {
      if (op.setNumber === -1) {
        ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
        ctx.fillRect(op.dx, op.dy, op.w, op.h);
        continue;
      }
      const img = tilesetImages[op.setNumber];
      if (!img) continue;
      ctx.drawImage(img, op.sx, op.sy, op.w, op.h, op.dx, op.dy, op.w, op.h);
    }
  };

  drawOps(lowerOps);
  drawOps(upperOps);

  return canvas;
};

const renderTileToCanvas = (tileId, tileset, tilesetImages) => {
  const canvas = createCanvas(tileSize, tileSize);
  const ctx = canvas.getContext("2d");
  const ops = [];
  const flags = tileset?.flags || [];
  if (Tilemap.isAutotile(tileId)) {
    addAutotile(ops, tileId, 0, 0, flags);
  } else if (Tilemap.isVisibleTile(tileId)) {
    addNormalTile(ops, tileId, 0, 0);
  }
  for (const op of ops) {
    if (op.setNumber === -1) continue;
    const img = tilesetImages[op.setNumber];
    if (!img) continue;
    ctx.drawImage(img, op.sx, op.sy, op.w, op.h, op.dx, op.dy, op.w, op.h);
  }
  return canvas;
};

const renderEventImage = async (projectDir, event, tileset, tilesetImages) => {
  const page = event?.pages?.[0];
  if (!page) return null;
  const image = page.image;
  if (!image) return null;
  if (image.tileId && image.tileId > 0) {
    const canvas = renderTileToCanvas(image.tileId, tileset, tilesetImages);
    return canvas.toDataURL("image/png");
  }
  if (!image.characterName) return null;
  const img = await getCharacterImage(projectDir, image.characterName);
  if (!img) return null;

  const isBig = image.characterName.startsWith("$");
  const frameWidth = img.width / (isBig ? 3 : 12);
  const frameHeight = img.height / (isBig ? 4 : 8);
  const characterIndex = image.characterIndex || 0;
  const pattern = image.pattern || 0;
  const direction = image.direction || 2;

  const characterCols = isBig ? 1 : 4;
  const characterRows = isBig ? 1 : 2;
  const charCol = isBig ? 0 : characterIndex % characterCols;
  const charRow = isBig ? 0 : Math.floor(characterIndex / characterCols);

  const directionRow = direction === 2 ? 0 : direction === 4 ? 1 : direction === 6 ? 2 : 3;

  const sx = (charCol * 3 + pattern) * frameWidth;
  const sy = (charRow * 4 + directionRow) * frameHeight;

  const canvas = createCanvas(tileSize, tileSize);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, sx, sy, frameWidth, frameHeight, 0, 0, tileSize, tileSize);
  return canvas.toDataURL("image/png");
};

const isRandomPlacementEvent = (event) => {
  if (!event?.pages) return false;
  for (const page of event.pages) {
    for (const command of page.list || []) {
      if (command.code !== 203) continue;
      const params = command.parameters || [];
      const locationType = params[1];
      // 203: イベント位置の設定 / locationType=2 が「ランダム」
      if (locationType === 2) return true;
    }
  }
  return false;
};

const parseTransferLinks = (event, mapId, mapInfos) => {
  const links = [];
  if (!event?.pages) return links;
  event.pages.forEach((page, pageIndex) => {
    page.list?.forEach((command) => {
      if (command.code !== 201) return;
      const params = command.parameters || [];
      const isVariable = params[0] === 1;
      if (isVariable) {
        links.push({
          fromMapId: mapId,
          fromEventId: event.id,
          fromEventName: event.name || "",
          x: event.x,
          y: event.y,
          pageIndex,
          type: "variable",
          targetMapId: null,
          targetX: null,
          targetY: null
        });
        return;
      }
      const targetMapId = params[1] ?? null;
      const targetX = params[2] ?? null;
      const targetY = params[3] ?? null;
      const targetName = mapInfos[targetMapId]?.name || "";
      links.push({
        fromMapId: mapId,
        fromEventId: event.id,
        fromEventName: event.name || "",
        x: event.x,
        y: event.y,
        pageIndex,
        type: "direct",
        targetMapId,
        targetName,
        targetX,
        targetY
      });
    });
  });
  return links;
};

const renderMapList = () => {
  mapListEl.innerHTML = "";
  for (const mapInfo of state.mapInfos) {
    if (!mapInfo) continue;
    const mapId = mapInfo.id;
    if (!mapId) continue;
    const button = document.createElement("button");
    button.textContent = `${padNumber(mapId)} ${mapInfo.name || "(無名)"}`;
    button.addEventListener("click", () => selectMap(mapId));
    button.dataset.mapId = mapId;
    mapListEl.appendChild(button);
  }
};

const collectEncryptedFiles = async (rootDir) => {
  const results = [];
  const skipDirs = new Set([".git", "node_modules", "dist", "exports", "save"]);
  const walk = async (currentDir, relativeDir) => {
    const entries = await window.api.listDir(currentDir);
    for (const entry of entries) {
      if (skipDirs.has(entry)) continue;
      const fullPath = window.api.pathJoin(currentDir, entry);
      const info = await window.api.stat(fullPath);
      const relativePath = relativeDir ? window.api.pathJoin(relativeDir, entry) : entry;
      if (info.isDirectory) {
        await walk(fullPath, relativePath);
      } else if (info.isFile && isEncryptedResourceName(entry)) {
        results.push({ fullPath, relativePath });
      }
    }
  };
  await walk(rootDir, "");
  return results;
};

const decryptEncryptedResources = async () => {
  if (!state.projectDir) return;
  await loadProjectDatabase();
  const systemData = state.projectData.system;
  if (!state.encryptionKeyBytes) {
    log("暗号化キーが見つかりません。System.json を確認してください。");
    return;
  }
  const gameTitle = sanitizeName(systemData?.gameTitle || window.api.pathBasename(state.projectDir));
  const exportRoot = await resolveExportRoot(gameTitle);
  const outputRoot = window.api.pathJoin(exportRoot, "decrypted");
  await window.api.ensureDir(outputRoot);

  setStatus("暗号化ファイルを復号中...");
  log("暗号化ファイルを検索します。");

  const encryptedFiles = await collectEncryptedFiles(state.projectDir);
  if (!encryptedFiles.length) {
    log("暗号化ファイルが見つかりませんでした。");
    setStatus("完了");
    return;
  }

  let processed = 0;
  for (const file of encryptedFiles) {
    const relativeOut = getDecryptedResourcePath(file.relativePath);
    const outPath = window.api.pathJoin(outputRoot, relativeOut);
    const outDir = window.api.pathDirname(outPath);
    await window.api.ensureDir(outDir);
    const buffer = await window.api.readBinary(file.fullPath);
    const decrypted = decryptResourceBuffer(buffer, state.encryptionKeyBytes);
    await window.api.writeBinary(outPath, decrypted.buffer.slice(decrypted.byteOffset, decrypted.byteOffset + decrypted.byteLength));
    processed++;
  }

  log(`復号完了: ${processed} ファイル`);
  setStatus("完了");
};

const refreshSaveFileList = async () => {
  if (!state.projectDir) return;
  const candidateDirs = state.saveDirCandidates?.length
    ? state.saveDirCandidates
    : [window.api.pathJoin(state.projectDir, "save")];
  let files = [];
  let activeSaveDir = null;
  for (const candidate of candidateDirs) {
    try {
      files = await window.api.listDir(candidate);
      activeSaveDir = candidate;
      break;
    } catch {
      // try next candidate
    }
  }
  state.saveDir = activeSaveDir || candidateDirs[0];
  if (!activeSaveDir) {
    saveSelectEl.innerHTML = "";
    saveSelectEl.appendChild(new Option("saveフォルダが見つかりません", ""));
    loadSaveBtn.disabled = true;
    log(`saveフォルダが見つかりません: ${state.saveDir}`);
    return;
  }
  if (activeSaveDir && state.projectRoot && activeSaveDir !== window.api.pathJoin(state.projectDir, "save")) {
    log(`saveフォルダ: ${activeSaveDir}`);
  }
  const extensions = getSaveExtensions();
  const filtered = files.filter((name) => {
    const lower = name.toLowerCase();
    return extensions.some((ext) => lower.endsWith(ext));
  });
  filtered.sort((a, b) => {
    const pa = parseSaveFileInfo(a);
    const pb = parseSaveFileInfo(b);
    if (pa.priority !== pb.priority) return pa.priority - pb.priority;
    if (pa.type === "file" && pb.type === "file") {
      if (pa.num !== pb.num) return (pa.num ?? 0) - (pb.num ?? 0);
    }
    return a.localeCompare(b, "en");
  });
  state.saveFiles = filtered;
  const previousSave = saveSelectEl?.value || "";
  populateSaveSelect(saveSelectEl, filtered, previousSave, "セーブファイルなし");
  if (filtered.length === 0) {
    loadSaveBtn.disabled = true;
    if (diffSaveBtn) diffSaveBtn.disabled = true;
    log(`セーブファイルが見つかりません: ${saveDir}`);
    return;
  }
  loadSaveBtn.disabled = false;
  if (diffSaveBtn) diffSaveBtn.disabled = false;
  if (diffBaseEl && diffTargetEl) {
    const [defaultBase, defaultTarget] = pickDefaultDiffFiles(filtered);
    const baseValue = filtered.includes(diffBaseEl.value) ? diffBaseEl.value : defaultBase;
    const targetValue = filtered.includes(diffTargetEl.value) ? diffTargetEl.value : defaultTarget;
    populateSaveSelect(diffBaseEl, filtered, baseValue);
    populateSaveSelect(diffTargetEl, filtered, targetValue);
  }
  log(`セーブファイルを検出: ${filtered.length}件`);
};

const renderSaveContent = () => {
  saveContentEl.innerHTML = "";
  if (!state.saveData) {
    const placeholder = document.createElement("div");
    placeholder.className = "save-placeholder";
    placeholder.textContent = "セーブファイルを読み込んでください。";
    saveContentEl.appendChild(placeholder);
    return;
  }

  if (state.currentSaveType !== "save") {
    const section = document.createElement("div");
    section.className = "save-section";
    const title = document.createElement("h3");
    title.textContent = "JSON編集";
    section.appendChild(title);
    const textarea = document.createElement("textarea");
    textarea.className = "save-json";
    textarea.value = JSON.stringify(state.saveData, null, 2);
    textarea.addEventListener("input", () => {
      state.saveJsonText = textarea.value;
    });
    const applyBtn = document.createElement("button");
    applyBtn.textContent = "JSONを反映";
    applyBtn.addEventListener("click", () => {
      try {
        state.saveData = JSON.parse(textarea.value);
        state.saveJsonText = textarea.value;
        log("JSONを反映しました。");
      } catch (error) {
        log(`JSON解析エラー: ${error.message}`);
      }
    });
    section.appendChild(textarea);
    section.appendChild(applyBtn);
    saveContentEl.appendChild(section);
    return;
  }

  ensureSaveStructure();

  const basicSection = document.createElement("div");
  basicSection.className = "save-section";
  const basicTitle = document.createElement("h3");
  basicTitle.textContent = "基本";
  basicSection.appendChild(basicTitle);
  const basicGrid = document.createElement("div");
  basicGrid.className = "save-grid";
  const goldRow = document.createElement("div");
  goldRow.className = "save-row";
  const goldLabel = document.createElement("div");
  goldLabel.className = "label";
  goldLabel.textContent = "所持金";
  const goldInput = document.createElement("input");
  goldInput.type = "number";
  goldInput.value = Number(state.saveData.party._gold || 0);
  goldInput.addEventListener("input", () => {
    state.saveData.party._gold = Number(goldInput.value || 0);
  });
  goldRow.appendChild(goldLabel);
  goldRow.appendChild(goldInput);
  basicGrid.appendChild(goldRow);
  basicSection.appendChild(basicGrid);
  saveContentEl.appendChild(basicSection);

  const renderSwitchList = (container, filterText) => {
    container.innerHTML = "";
    const switches = state.projectData.system?.switches || [];
    const data = ensureJsonExArray(state.saveData.switches, "_data", []);
    const normalizedFilter = filterText.trim().toLowerCase();
    for (let i = 1; i < switches.length; i++) {
      const name = switches[i] || "";
      const value = !!data[i];
      const labelText = name ? `${i}: ${name}` : `${i}`;
      const haystack = labelText.toLowerCase();
      if (normalizedFilter && !haystack.includes(normalizedFilter)) continue;
      if (!normalizedFilter && !state.showAllSwitches && !name && !value) continue;
      const row = document.createElement("div");
      row.className = "save-row";
      const label = document.createElement("div");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = value;
      input.addEventListener("change", () => {
        data[i] = input.checked;
      });
      const hint = document.createElement("div");
      hint.className = "muted";
      hint.textContent = value ? "ON" : "OFF";
      input.addEventListener("change", () => {
        hint.textContent = input.checked ? "ON" : "OFF";
      });
      row.appendChild(label);
      row.appendChild(input);
      row.appendChild(hint);
      container.appendChild(row);
    }
    if (!container.children.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "条件に一致するスイッチがありません。";
      container.appendChild(empty);
    }
  };

  const switchesSection = document.createElement("div");
  switchesSection.className = "save-section";
  const switchesTitle = document.createElement("h3");
  switchesTitle.textContent = "スイッチ";
  switchesSection.appendChild(switchesTitle);
  const switchesData = state.projectData.system?.switches || [];
  const hasAnySwitchName = switchesData.some((name, index) => index > 0 && name);
  if (!hasAnySwitchName) {
    state.showAllSwitches = true;
  }
  const switchFilter = document.createElement("div");
  switchFilter.className = "save-filter";
  const switchInput = document.createElement("input");
  switchInput.type = "text";
  switchInput.placeholder = "名前またはIDで検索";
  const switchToggleLabel = document.createElement("label");
  switchToggleLabel.className = "muted";
  const switchToggle = document.createElement("input");
  switchToggle.type = "checkbox";
  switchToggle.checked = state.showAllSwitches;
  switchToggle.addEventListener("change", () => {
    state.showAllSwitches = switchToggle.checked;
    renderSwitchList(switchList, switchInput.value);
  });
  switchToggleLabel.appendChild(switchToggle);
  switchToggleLabel.append(" 未設定も表示");
  switchFilter.appendChild(switchInput);
  switchFilter.appendChild(switchToggleLabel);
  switchesSection.appendChild(switchFilter);
  const switchList = document.createElement("div");
  switchList.className = "save-grid scroll-grid";
  switchesSection.appendChild(switchList);
  switchInput.addEventListener("input", () => {
    renderSwitchList(switchList, switchInput.value);
  });
  renderSwitchList(switchList, "");
  saveContentEl.appendChild(switchesSection);

  const renderVariableList = (container, filterText) => {
    container.innerHTML = "";
    const variables = state.projectData.system?.variables || [];
    const data = ensureJsonExArray(state.saveData.variables, "_data", []);
    const normalizedFilter = filterText.trim().toLowerCase();
    for (let i = 1; i < variables.length; i++) {
      const name = variables[i] || "";
      const value = data[i] ?? 0;
      const labelText = name ? `${i}: ${name}` : `${i}`;
      const haystack = labelText.toLowerCase();
      if (normalizedFilter && !haystack.includes(normalizedFilter)) continue;
      if (!normalizedFilter && !state.showAllVariables && !name && !value) continue;
      const row = document.createElement("div");
      row.className = "save-row";
      const label = document.createElement("div");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = "number";
      input.value = Number(value || 0);
      input.addEventListener("input", () => {
        data[i] = Number(input.value || 0);
      });
      row.appendChild(label);
      row.appendChild(input);
      row.appendChild(document.createElement("div"));
      container.appendChild(row);
    }
    if (!container.children.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "条件に一致する変数がありません。";
      container.appendChild(empty);
    }
  };

  const variablesSection = document.createElement("div");
  variablesSection.className = "save-section";
  const variablesTitle = document.createElement("h3");
  variablesTitle.textContent = "変数";
  variablesSection.appendChild(variablesTitle);
  const variablesData = state.projectData.system?.variables || [];
  const hasAnyVariableName = variablesData.some((name, index) => index > 0 && name);
  if (!hasAnyVariableName) {
    state.showAllVariables = true;
  }
  const variableFilter = document.createElement("div");
  variableFilter.className = "save-filter";
  const variableInput = document.createElement("input");
  variableInput.type = "text";
  variableInput.placeholder = "名前またはIDで検索";
  const variableToggleLabel = document.createElement("label");
  variableToggleLabel.className = "muted";
  const variableToggle = document.createElement("input");
  variableToggle.type = "checkbox";
  variableToggle.checked = state.showAllVariables;
  variableToggle.addEventListener("change", () => {
    state.showAllVariables = variableToggle.checked;
    renderVariableList(variableList, variableInput.value);
  });
  variableToggleLabel.appendChild(variableToggle);
  variableToggleLabel.append(" 未設定も表示");
  variableFilter.appendChild(variableInput);
  variableFilter.appendChild(variableToggleLabel);
  variablesSection.appendChild(variableFilter);
  const variableList = document.createElement("div");
  variableList.className = "save-grid scroll-grid";
  variablesSection.appendChild(variableList);
  variableInput.addEventListener("input", () => {
    renderVariableList(variableList, variableInput.value);
  });
  renderVariableList(variableList, "");
  saveContentEl.appendChild(variablesSection);

  const renderInventorySection = (titleText, dataKey, database) => {
    const section = document.createElement("div");
    section.className = "save-section";
    const title = document.createElement("h3");
    title.textContent = titleText;
    section.appendChild(title);

    const list = document.createElement("div");
    list.className = "save-grid scroll-grid";
    const data = state.saveData.party[dataKey];
    const entries = Object.entries(data)
      .map(([id, count]) => [Number(id), Number(count)])
      .filter(([id, count]) => Number.isFinite(id) && Number.isFinite(count) && count > 0)
      .sort((a, b) => a[0] - b[0]);

    for (const [id, count] of entries) {
      const item = database[id];
      const name = item?.name || "(不明)";
      const row = document.createElement("div");
      row.className = "save-row";
      const label = document.createElement("div");
      label.textContent = `${id}: ${name}`;
      const input = document.createElement("input");
      input.type = "number";
      input.value = count;
      input.min = 0;
      input.addEventListener("input", () => {
        const next = Number(input.value || 0);
        if (next <= 0) {
          delete data[id];
          row.remove();
        } else {
          data[id] = next;
        }
      });
      const remove = document.createElement("button");
      remove.className = "small";
      remove.textContent = "削除";
      remove.addEventListener("click", () => {
        delete data[id];
        row.remove();
      });
      row.appendChild(label);
      row.appendChild(input);
      row.appendChild(remove);
      list.appendChild(row);
    }

    if (!entries.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "所持データがありません。";
      list.appendChild(empty);
    }

    const addRow = document.createElement("div");
    addRow.className = "save-row";
    const select = document.createElement("select");
    select.style.padding = "6px 8px";
    select.style.borderRadius = "8px";
    select.style.border = "1px solid var(--border)";
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "追加する項目を選択";
    select.appendChild(placeholder);
    database.forEach((item, index) => {
      if (!item || !item.name) return;
      select.appendChild(new Option(`${index}: ${item.name}`, String(index)));
    });
    const countInput = document.createElement("input");
    countInput.type = "number";
    countInput.value = 1;
    countInput.min = 1;
    const addBtn = document.createElement("button");
    addBtn.className = "small";
    addBtn.textContent = "追加";
    addBtn.addEventListener("click", () => {
      const id = Number(select.value);
      const count = Number(countInput.value || 0);
      if (!id || count <= 0) return;
      data[id] = (data[id] || 0) + count;
      renderSaveContent();
    });
    addRow.appendChild(select);
    addRow.appendChild(countInput);
    addRow.appendChild(addBtn);

    section.appendChild(list);
    section.appendChild(addRow);
    return section;
  };

  saveContentEl.appendChild(
    renderInventorySection("アイテム", "_items", state.projectData.items || [])
  );
  saveContentEl.appendChild(
    renderInventorySection("武器", "_weapons", state.projectData.weapons || [])
  );
  saveContentEl.appendChild(
    renderInventorySection("防具", "_armors", state.projectData.armors || [])
  );

  const renderActorStatusSection = () => {
    const section = document.createElement("div");
    section.className = "save-section";
    const title = document.createElement("h3");
    title.textContent = "アクター(レベル/ステータス)";
    section.appendChild(title);

    const stateData = state.projectData.states || [];
    const rawActors = getJsonExArrayOrObject(state.saveData.actors?._data ?? state.saveData.actors, []);
    const partyActorIds = normalizeJsonExArray(state.saveData.party?._actors, []);
    const lookupActor = (actorId) => {
      if (Array.isArray(rawActors)) return rawActors[actorId];
      if (rawActors && typeof rawActors === "object") {
        return rawActors[actorId] ?? rawActors[String(actorId)] ?? null;
      }
      return null;
    };

    let actorList = [];
    if (Array.isArray(rawActors)) {
      actorList = rawActors.map((actor, index) => ({ actor, index }));
    } else if (rawActors && typeof rawActors === "object") {
      actorList = Object.entries(rawActors)
        .map(([key, actor]) => ({ actor, index: Number(key) }))
        .filter(({ index }) => Number.isFinite(index));
    }
    actorList = actorList
      .filter(({ actor, index }) => actor && (actor._actorId || index))
      .sort((a, b) => a.index - b.index);

    if (!actorList.length && Array.isArray(partyActorIds) && partyActorIds.length) {
      actorList = partyActorIds
        .map((actorId) => Number(actorId))
        .filter((actorId) => Number.isFinite(actorId) && actorId > 0)
        .map((actorId) => ({
          actor: lookupActor(actorId) || { _actorId: actorId },
          index: actorId
        }));
    }

    if (!actorList.length) {
      const empty = document.createElement("div");
      empty.className = "muted";
      empty.textContent = "アクター情報が見つかりません。";
      section.appendChild(empty);
      return section;
    }

    const statusGrid = document.createElement("div");
    statusGrid.className = "save-grid scroll-grid";

    const makeRow = (labelText, value, onChange, type = "number") => {
      const row = document.createElement("div");
      row.className = "save-row";
      const label = document.createElement("div");
      label.textContent = labelText;
      const input = document.createElement("input");
      input.type = type;
      input.value = value ?? 0;
      input.addEventListener("input", () => onChange(input.value));
      row.appendChild(label);
      row.appendChild(input);
      row.appendChild(document.createElement("div"));
      return row;
    };

    for (const { actor, index } of actorList) {
      const actorId = actor._actorId || index;
      const master = state.projectData.actors?.[actorId];
      const name = master?.name || actor._name || `Actor${actorId}`;
      const isParty = partyActorIds.includes(actorId);
      const header = document.createElement("div");
      header.className = "label";
      header.textContent = `${actorId}: ${name}${isParty ? " (パーティ)" : ""}`;
      statusGrid.appendChild(header);
      statusGrid.appendChild(document.createElement("div"));
      statusGrid.appendChild(document.createElement("div"));

      const classId = actor._classId || 1;
      const expValue = actor._exp?.[classId] ?? actor._exp?.[1] ?? 0;
      let expInputRef = null;

      statusGrid.appendChild(
        makeRow("レベル", actor._level ?? 1, (value) => {
          const nextLevel = Math.max(1, Number(value || 1));
          actor._level = nextLevel;
          if (!actor._exp) actor._exp = {};
          const nextExp = expForLevel(classId, nextLevel);
          actor._exp[classId] = nextExp;
          if (expInputRef) expInputRef.value = nextExp;
        })
      );
      const expRow = makeRow("経験値", expValue, (value) => {
        if (!actor._exp) actor._exp = {};
        actor._exp[classId] = Number(value || 0);
      });
      expInputRef = expRow.querySelector("input");
      statusGrid.appendChild(expRow);
      statusGrid.appendChild(
        makeRow("現在HP", actor._hp ?? actor._mhp ?? 1, (value) => {
          actor._hp = Number(value || 0);
        })
      );
      statusGrid.appendChild(
        makeRow("現在MP", actor._mp ?? actor._mmp ?? 0, (value) => {
          actor._mp = Number(value || 0);
        })
      );
      if (typeof actor._tp !== "undefined") {
        statusGrid.appendChild(
          makeRow("TP", actor._tp ?? 0, (value) => {
            actor._tp = Number(value || 0);
          })
        );
      }

      const paramPlus = ensureJsonExArray(actor, "_paramPlus", Array(8).fill(0));
      const paramLabels = ["最大HP+", "最大MP+", "攻撃+", "防御+", "魔力+", "魔防+", "敏捷+", "運+"];
      paramPlus.forEach((val, paramId) => {
        statusGrid.appendChild(
          makeRow(paramLabels[paramId], val ?? 0, (value) => {
            paramPlus[paramId] = Number(value || 0);
          })
        );
      });

      const stateList = ensureJsonExArray(actor, "_states", []);
      if (!actor._stateTurns) actor._stateTurns = {};
      const stateSectionTitle = document.createElement("div");
      stateSectionTitle.className = "label";
      stateSectionTitle.textContent = "状態異常/ステート";
      statusGrid.appendChild(stateSectionTitle);
      statusGrid.appendChild(document.createElement("div"));
      statusGrid.appendChild(document.createElement("div"));

      const activeStates = stateList
        .map((stateId) => Number(stateId))
        .filter((stateId) => stateId > 0);

      if (!activeStates.length) {
        const empty = document.createElement("div");
        empty.className = "muted";
        empty.textContent = "付与中のステートはありません。";
        statusGrid.appendChild(empty);
        statusGrid.appendChild(document.createElement("div"));
        statusGrid.appendChild(document.createElement("div"));
      } else {
        for (const stateId of activeStates) {
          const state = stateData[stateId];
          const stateName = state?.name || "(不明)";
          const row = document.createElement("div");
          row.className = "save-row";
          const label = document.createElement("div");
          label.textContent = `${stateId}: ${stateName}`;
          const turnsInput = document.createElement("input");
          turnsInput.type = "number";
          turnsInput.value = Number(actor._stateTurns[stateId] ?? 0);
          turnsInput.addEventListener("input", () => {
            actor._stateTurns[stateId] = Number(turnsInput.value || 0);
          });
          const remove = document.createElement("button");
          remove.className = "small";
          remove.textContent = "解除";
          remove.addEventListener("click", () => {
            const nextStates = stateList.filter((id) => Number(id) !== stateId);
            if (actor._states && typeof actor._states === "object" && Array.isArray(actor._states["@a"])) {
              actor._states["@a"] = nextStates;
            } else {
              actor._states = nextStates;
            }
            delete actor._stateTurns[stateId];
            renderSaveContent();
          });
          row.appendChild(label);
          row.appendChild(turnsInput);
          row.appendChild(remove);
          statusGrid.appendChild(row);
        }
      }

      const addStateRow = document.createElement("div");
      addStateRow.className = "save-row";
      const stateSelect = document.createElement("select");
      stateSelect.style.padding = "6px 8px";
      stateSelect.style.borderRadius = "8px";
      stateSelect.style.border = "1px solid var(--border)";
      const defaultOption = document.createElement("option");
      defaultOption.value = "";
      defaultOption.textContent = "ステートを追加";
      stateSelect.appendChild(defaultOption);
      stateData.forEach((state, id) => {
        if (!state || !state.name) return;
        stateSelect.appendChild(new Option(`${id}: ${state.name}`, String(id)));
      });
      const stateTurns = document.createElement("input");
      stateTurns.type = "number";
      stateTurns.value = 1;
      const addStateBtn = document.createElement("button");
      addStateBtn.className = "small";
      addStateBtn.textContent = "追加";
      addStateBtn.addEventListener("click", () => {
        const stateId = Number(stateSelect.value);
        if (!stateId) return;
        if (!stateList.some((id) => Number(id) === stateId)) {
          stateList.push(stateId);
        }
        actor._stateTurns[stateId] = Number(stateTurns.value || 1);
        renderSaveContent();
      });
      addStateRow.appendChild(stateSelect);
      addStateRow.appendChild(stateTurns);
      addStateRow.appendChild(addStateBtn);
      statusGrid.appendChild(addStateRow);
    }

    section.appendChild(statusGrid);
    return section;
  };

  saveContentEl.appendChild(renderActorStatusSection());

  const jsonSection = document.createElement("div");
  jsonSection.className = "save-section";
  const jsonTitle = document.createElement("h3");
  jsonTitle.textContent = "JSON編集";
  jsonSection.appendChild(jsonTitle);
  const jsonArea = document.createElement("textarea");
  jsonArea.className = "save-json";
  jsonArea.value = JSON.stringify(state.saveData, null, 2);
  jsonArea.addEventListener("input", () => {
    state.saveJsonText = jsonArea.value;
  });
  const jsonApply = document.createElement("button");
  jsonApply.textContent = "JSONを反映";
  jsonApply.addEventListener("click", () => {
    try {
      state.saveData = JSON.parse(jsonArea.value);
      state.saveJsonText = jsonArea.value;
      renderSaveContent();
      log("JSONを反映しました。");
    } catch (error) {
      log(`JSON解析エラー: ${error.message}`);
    }
  });
  jsonSection.appendChild(jsonArea);
  jsonSection.appendChild(jsonApply);
  saveContentEl.appendChild(jsonSection);
};

const selectMap = (mapId) => {
  const mapInfo = state.mapInfos[mapId];
  const mapData = state.maps.get(mapId);
  if (!mapInfo || !mapData) return;
  hideLinkTooltip();

  const buttons = mapListEl.querySelectorAll("button");
  buttons.forEach((btn) => {
    btn.classList.toggle("active", Number(btn.dataset.mapId) === mapId);
  });

  mapMetaEl.textContent = `${padNumber(mapId)} ${mapInfo.name} (${mapData.width}x${mapData.height})`;
  const imagePath = state.mapImages.get(mapId);
  if (imagePath) {
    mapImageEl.src = window.api.toFileUrl(imagePath);
  }

  linkOverlayEl.innerHTML = "";
  linkListEl.innerHTML = "";
  const links = state.linksByMap.get(mapId) || [];
  if (links.length === 0) {
    linkListEl.textContent = "このマップからの遷移は見つかりませんでした。";
    return;
  }

  for (const link of links) {
    const marker = document.createElement("div");
    marker.className = "link-marker";
    marker.style.left = `${link.x * tileSize + tileSize / 2}px`;
    marker.style.top = `${link.y * tileSize + tileSize / 2}px`;
    marker.title = link.type === "direct" ? `${link.targetName || "(不明)"}` : "変数遷移";
    marker.addEventListener("click", (event) => {
      event.stopPropagation();
      if (link.type === "direct" && link.targetMapId) {
        selectMap(link.targetMapId);
      }
    });
    marker.addEventListener("mouseenter", (event) => showLinkTooltip(link, event));
    marker.addEventListener("mousemove", moveLinkTooltip);
    marker.addEventListener("mouseleave", hideLinkTooltip);
    linkOverlayEl.appendChild(marker);

    const chip = document.createElement("div");
    chip.className = "link-chip";
    if (link.type === "direct") {
      chip.textContent = `${link.fromEventName || "イベント"} → ${padNumber(link.targetMapId)} ${link.targetName || "(不明)"}`;
      chip.addEventListener("click", () => selectMap(link.targetMapId));
    } else {
      chip.textContent = `${link.fromEventName || "イベント"} → (変数遷移)`;
    }
    chip.addEventListener("mouseenter", (event) => showLinkTooltip(link, event));
    chip.addEventListener("mousemove", moveLinkTooltip);
    chip.addEventListener("mouseleave", hideLinkTooltip);
    linkListEl.appendChild(chip);
  }
};

const generateExports = async () => {
  if (!state.projectDir) return;
  resetUi();
  setStatus("プロジェクト読み込み中...");
  log("プロジェクトを読み込みます。");
  state.maps.clear();
  state.linksByMap.clear();
  state.mapImages.clear();
  state.tileImageCache.clear();
  state.characterImageCache.clear();

  const systemPath = window.api.pathJoin(state.projectDir, "data", "System.json");
  const systemExists = await window.api.fileExists(systemPath);
  if (!systemExists) {
    setStatus("System.json が見つかりません。");
    log("System.json が見つかりません。ツクールMZプロジェクトか確認してください。");
    return;
  }

  const systemData = await window.api.readJson(systemPath);
  updateEncryptionInfo(systemData);
  const gameTitle = sanitizeName(systemData.gameTitle || window.api.pathBasename(state.projectDir));
  const resolvedRoot = await resolveExportRoot(gameTitle);
  state.outputRoot = resolvedRoot;
  const mapsDir = window.api.pathJoin(resolvedRoot, "maps");
  const itemsDir = window.api.pathJoin(resolvedRoot, "items");
  await window.api.ensureDir(mapsDir);
  await window.api.ensureDir(itemsDir);

  outputPathEl.textContent = state.outputRoot;

  const mapInfosPath = window.api.pathJoin(state.projectDir, "data", "MapInfos.json");
  const tilesetsPath = window.api.pathJoin(state.projectDir, "data", "Tilesets.json");

  const rawMapInfos = await window.api.readJson(mapInfosPath);
  state.mapInfos = rawMapInfos.map((info, index) => {
    if (!info) return null;
    return { ...info, id: typeof info.id === "number" ? info.id : index };
  });
  state.tilesets = await window.api.readJson(tilesetsPath);

  renderMapList();

  const mapIds = state.mapInfos
    .map((info) => info?.id)
    .filter((id) => typeof id === "number");

  await loadPluginSettings();

  for (const mapId of mapIds) {
    const mapFile = buildMapFileName(mapId);
    const mapPath = window.api.pathJoin(state.projectDir, "data", mapFile);
    const exists = await window.api.fileExists(mapPath);
    if (!exists) {
      log(`マップファイルが見つかりません: ${mapFile}`);
      continue;
    }
    const mapData = await window.api.readJson(mapPath);
    state.maps.set(mapId, mapData);

    const tileset = state.tilesets[mapData.tilesetId];
    if (!tileset) {
      log(`タイルセットが見つかりません: tilesetId=${mapData.tilesetId}`);
    }
    const tilesetImages = await getTilesetImagesForMap(
      state.projectDir,
      tileset || { tilesetNames: [], flags: [] }
    );

    const canvas = await renderMapToCanvas(state.projectDir, mapData, tileset, tilesetImages);
    const mapInfo = state.mapInfos[mapId];
    const mapImageName = `Map${padNumber(mapId)}_${sanitizeName(mapInfo?.name || "map")}.png`;
    const mapOutputPath = window.api.pathJoin(mapsDir, mapImageName);
    await window.api.writePngDataUrl(mapOutputPath, canvas.toDataURL("image/png"));
    state.mapImages.set(mapId, mapOutputPath);

    log(`マップ画像を書き出しました: ${mapImageName}`);

    const links = [];
    if (mapData.events) {
      for (const event of mapData.events) {
        if (!event) continue;
        const eventLinks = parseTransferLinks(event, mapId, state.mapInfos);
        links.push(...eventLinks);

        if (!isRandomPlacementEvent(event)) {
          const eventImage = await renderEventImage(state.projectDir, event, tileset, tilesetImages);
          if (eventImage) {
            const eventName = sanitizeName(event.name || "event");
            const eventFileName = `Map${padNumber(mapId)}_Event${padNumber(event.id)}_${eventName}.png`;
            const eventOutputPath = window.api.pathJoin(itemsDir, eventFileName);
            await window.api.writePngDataUrl(eventOutputPath, eventImage);
          }
        } else {
          log(`ランダム配置イベントを除外: ${event.name || "event"} (Map${padNumber(mapId)})`);
        }
      }
    }

    state.linksByMap.set(mapId, links);
  }

  const metadata = {
    generatedAt: new Date().toISOString(),
    title: gameTitle,
    maps: state.mapInfos.filter(Boolean).map((info) => ({
      id: info.id,
      name: info.name,
      imagePath: state.mapImages.get(info.id) || null
    })),
    links: Object.fromEntries(
      [...state.linksByMap.entries()].map(([id, links]) => [id, links])
    )
  };

  await window.api.writeFile(
    window.api.pathJoin(state.outputRoot, "metadata.json"),
    JSON.stringify(metadata, null, 2)
  );

  setStatus("完了");
  log("書き出しが完了しました。");
  renderMapList();
  if (mapIds.length > 0) {
    selectMap(mapIds[0]);
  }
};

const loadSaveFile = async () => {
  log("セーブ読み込み開始");
  if (!state.projectDir) {
    log("プロジェクトが未選択です。");
    return;
  }
  const fileName = saveSelectEl.value;
  if (!fileName) {
    log("セーブファイルが選択されていません。");
    return;
  }
  await loadProjectDatabase();
  try {
    const { filePath, data, encoding } = await loadSaveFileContents(fileName);
    log(`セーブパス: ${filePath}`);
    state.currentSavePath = filePath;
    state.currentSaveType = detectSaveType(fileName);
    state.saveData = data;
    state.saveEncoding = encoding;
    state.saveJsonText = JSON.stringify(state.saveData, null, 2);
    savePathEl.textContent = filePath;
    saveNoticeEl.textContent = "書き込み時にバックアップを作成します";
    writeSaveBtn.disabled = false;
    renderSaveContent();
    log(`セーブを読み込みました: ${fileName}`);
  } catch (error) {
    log(`セーブ読込エラー: ${error.message}`);
  }
};

const saveCurrentSaveFile = async () => {
  if (!state.currentSavePath || !state.saveData) return;
  try {
    const backupPath = makeBackupPath(state.currentSavePath);
    await window.api.copyFile(state.currentSavePath, backupPath);
    const encoded = encodeSaveText(state.saveData);
    if (state.saveEncoding === "lz-uint8" && encoded instanceof Uint8Array && window.api.writeBinary) {
      const slice = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
      await window.api.writeBinary(state.currentSavePath, slice);
    } else {
      await window.api.writeFile(state.currentSavePath, encoded);
    }
    log(`保存しました。バックアップ: ${backupPath}`);
  } catch (error) {
    log(`保存エラー: ${error.message}`);
  }
};

const renderSaveDiff = async () => {
  if (!diffResultEl || !diffBaseEl || !diffTargetEl) return;
  const baseFile = diffBaseEl.value;
  const targetFile = diffTargetEl.value;
  if (!baseFile || !targetFile) {
    diffResultEl.textContent = "セーブファイルを選択してください。";
    return;
  }
  diffResultEl.textContent = "差分を読み込み中...";
  try {
    await loadProjectDatabase();
    const [base, target] = await Promise.all([
      loadSaveFileContents(baseFile),
      loadSaveFileContents(targetFile)
    ]);
    const sections = buildSaveDiffSections(base.data, target.data);
    diffResultEl.innerHTML = "";
    const heading = document.createElement("div");
    heading.textContent = `比較: ${getSaveFileLabel(baseFile)} → ${getSaveFileLabel(targetFile)}`;
    diffResultEl.appendChild(heading);
    sections.forEach((section) => renderDiffSection(section.title, section.rows));
    log(`セーブ差分を表示: ${baseFile} -> ${targetFile}`);
  } catch (error) {
    diffResultEl.textContent = `差分取得エラー: ${error.message}`;
    log(`セーブ差分エラー: ${error.message}`);
  }
};

selectProjectBtn.addEventListener("click", async () => {
  const dir = await window.api.selectProject();
  if (!dir) return;
  const resolved = await resolveProjectPaths(dir);
  state.projectRoot = resolved.rootDir;
  state.projectDir = resolved.contentDir;
  state.saveDirCandidates = resolved.saveDirCandidates;
  state.projectType = await detectProjectType(state.projectDir);
  state.projectData = { system: null, items: [], weapons: [], armors: [], actors: [], classes: [], states: [] };
  state.saveData = null;
  state.currentSavePath = null;
  state.currentSaveType = null;
  state.saveJsonText = "";
  state.showAllSwitches = false;
  state.showAllVariables = false;
  state.encryptionKeyBytes = null;
  state.hasEncryptedImages = false;
  state.hiddenPassageRegions = new Set();
  state.overpassRegions = new Set();
  state.saveDir = null;
  writeSaveBtn.disabled = true;
  savePathEl.textContent = "-";
  saveContentEl.innerHTML = "<div class=\"save-placeholder\">セーブファイルを読み込んでください。</div>";
  if (diffResultEl) {
    diffResultEl.textContent = "差分を表示するとここに出ます。";
  }
  projectPathEl.textContent = state.projectRoot || state.projectDir;
  generateBtn.disabled = false;
  decryptBtn.disabled = false;
  resetUi();
  if (state.projectType !== PROJECT_TYPES.UNKNOWN) {
    log(`プロジェクト種別: ${state.projectType.toUpperCase()}`);
  } else {
    log("プロジェクト種別を判別できませんでした。");
  }
  if (state.projectDir && state.projectRoot && state.projectDir !== state.projectRoot) {
    log(`コンテンツフォルダ: ${state.projectDir}`);
  }
  log("プロジェクトが選択されました。");
  await refreshSaveFileList();
});

generateBtn.addEventListener("click", async () => {
  generateBtn.disabled = true;
  try {
    await generateExports();
  } catch (error) {
    console.error(error);
    log(`エラー: ${error.message}`);
    setStatus("エラーが発生しました。");
  } finally {
    generateBtn.disabled = false;
  }
});

loadSaveBtn.addEventListener("click", async () => {
  log("読み込みボタン押下");
  loadSaveBtn.disabled = true;
  try {
    await loadSaveFile();
  } finally {
    loadSaveBtn.disabled = false;
  }
});

if (diffSaveBtn) {
  diffSaveBtn.addEventListener("click", async () => {
    diffSaveBtn.disabled = true;
    try {
      await renderSaveDiff();
    } finally {
      diffSaveBtn.disabled = false;
    }
  });
}

if (saveSelectEl) {
  saveSelectEl.addEventListener("change", () => {
    const fileName = saveSelectEl.value;
    if (fileName) {
      savePathEl.textContent = window.api.pathJoin(state.saveDir || "", fileName);
      loadSaveBtn.disabled = false;
    } else {
      savePathEl.textContent = "-";
      loadSaveBtn.disabled = true;
    }
  });
}

writeSaveBtn.addEventListener("click", async () => {
  writeSaveBtn.disabled = true;
  await saveCurrentSaveFile();
  writeSaveBtn.disabled = false;
});

if (zoomRangeEl) {
  zoomRangeEl.addEventListener("input", () => {
    const value = Number(zoomRangeEl.value || 100);
    state.zoom = Math.min(3, Math.max(0.25, value / 100));
    applyZoom();
  });
}

if (zoomResetBtn) {
  zoomResetBtn.addEventListener("click", () => {
    fitZoomToView();
  });
}

decryptBtn.addEventListener("click", async () => {
  decryptBtn.disabled = true;
  try {
    await decryptEncryptedResources();
  } finally {
    decryptBtn.disabled = false;
  }
});

mapImageEl.addEventListener("load", () => {
  linkOverlayEl.style.width = `${mapImageEl.naturalWidth}px`;
  linkOverlayEl.style.height = `${mapImageEl.naturalHeight}px`;
  fitZoomToView();
});

if (mapCanvasWrapperEl) {
  mapCanvasWrapperEl.addEventListener("mouseleave", hideLinkTooltip);
}

if (linkListEl) {
  linkListEl.addEventListener("mouseleave", hideLinkTooltip);
}
