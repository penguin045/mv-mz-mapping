const { contextBridge, ipcRenderer } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const readFileUtf8 = async (filePath) => {
  return fs.promises.readFile(filePath, "utf8");
};

const fileExists = async (filePath) => {
  try {
    await fs.promises.access(filePath, fs.constants.F_OK);
    return true;
  } catch {
    return false;
  }
};

contextBridge.exposeInMainWorld("api", {
  selectProject: () => ipcRenderer.invoke("select-project"),
  getUserDataPath: () => ipcRenderer.invoke("get-user-data-path"),
  getAppPath: () => ipcRenderer.invoke("get-app-path"),
  readJson: async (filePath) => JSON.parse(await readFileUtf8(filePath)),
  readText: readFileUtf8,
  fileExists,
  ensureDir: async (dirPath) => fs.promises.mkdir(dirPath, { recursive: true }),
  writeFile: async (filePath, data) => fs.promises.writeFile(filePath, data),
  copyFile: async (src, dest) => fs.promises.copyFile(src, dest),
  readBinary: async (filePath) => {
    const buffer = await fs.promises.readFile(filePath);
    return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  },
  writeBinary: async (filePath, arrayBuffer) => {
    const buffer = Buffer.from(arrayBuffer);
    await fs.promises.writeFile(filePath, buffer);
  },
  writePngDataUrl: async (filePath, dataUrl) => {
    const base64 = dataUrl.split(",")[1] || "";
    const buffer = Buffer.from(base64, "base64");
    await fs.promises.writeFile(filePath, buffer);
  },
  listDir: async (dirPath) => fs.promises.readdir(dirPath),
  stat: async (targetPath) => {
    const stats = await fs.promises.stat(targetPath);
    return { isDirectory: stats.isDirectory(), isFile: stats.isFile() };
  },
  pathJoin: (...parts) => path.join(...parts),
  pathBasename: (filePath) => path.basename(filePath),
  pathDirname: (filePath) => path.dirname(filePath),
  pathExtname: (filePath) => path.extname(filePath),
  toFileUrl: (filePath) => pathToFileURL(filePath).href
});
