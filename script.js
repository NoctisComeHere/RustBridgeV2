const menuToggle = document.querySelector("#menuToggle");
const navLinks = document.querySelector("#navLinks");
menuToggle?.addEventListener("click", () => {
  const open = navLinks.classList.toggle("open");
  menuToggle.setAttribute("aria-expanded", String(open));
});
navLinks?.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  navLinks.classList.remove("open");
  menuToggle?.setAttribute("aria-expanded", "false");
}));

const jarInput = document.querySelector("#jarInput");
const chooseFile = document.querySelector("#chooseFile");
const dropZone = document.querySelector("#dropZone");
const selectedFile = document.querySelector("#selectedFile");
const reportPanel = document.querySelector("#reportPanel");

chooseFile?.addEventListener("click", () => jarInput?.click());
jarInput?.addEventListener("change", () => analyzeFile(jarInput.files?.[0]));

function formatSize(bytes) {
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
}
function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}
function prettyDep(dep, idKey = "modId") {
  if (typeof dep === "string") return dep;
  if (!dep || typeof dep !== "object") return JSON.stringify(dep);
  const id = dep[idKey] ?? dep.id ?? dep.name ?? "dependency";
  const version = dep.version ?? dep.versionRange ?? dep.range ?? "";
  return version ? `${id} (${version})` : String(id);
}
async function readText(zip, path) {
  const entry = zip.file(path);
  return entry ? await entry.async("string") : null;
}
async function analyzeFile(file) {
  if (!file) return;
  reportPanel.hidden = true;
  selectedFile.hidden = false;
  selectedFile.textContent = `Selected: ${file.name} · ${formatSize(file.size)} · analyzing…`;
  selectedFile.style.color = "#c8b6ff";

  if (!file.name.toLowerCase().endsWith(".jar")) {
    selectedFile.textContent = "Please choose a .jar file.";
    selectedFile.style.color = "#ffd166";
    return;
  }
  if (typeof JSZip === "undefined") {
    selectedFile.textContent = "Could not load the archive reader. Check your internet connection and reload.";
    selectedFile.style.color = "#ffd166";
    return;
  }
  try {
    const zip = await JSZip.loadAsync(file);
    const paths = Object.keys(zip.files).filter(path => !zip.files[path].dir);
    const fabricPath = paths.find(path => path === "fabric.mod.json");
    const quiltPath = paths.find(path => path === "quilt.mod.json");
    const forgePath = paths.find(path => path === "META-INF/mods.toml");
    const neoforgePath = paths.find(path => path === "META-INF/neoforge.mods.toml");
    const manifestPath = paths.find(path => path.toUpperCase() === "META-INF/MANIFEST.MF");
    let metadata = null, loader = "Unknown / metadata not found", metadataFile = "";
    let modName = file.name.replace(/\.jar$/i, ""), modId = "Not detected", version = "Not detected", mcVersion = "Not declared";
    let description = "", entrypoints = [], dependencies = [], mixins = [], warnings = [];

    if (fabricPath) {
      metadataFile = fabricPath;
      metadata = JSON.parse(await readText(zip, fabricPath));
      loader = "Fabric";
      modName = metadata.name || modName; modId = metadata.id || modId; version = metadata.version || version;
      description = metadata.description || "";
      entrypoints = Object.keys(metadata.entrypoints || {});
      const depends = metadata.depends || {};
      dependencies = Object.entries(depends).map(([id, range]) => `${id} (${Array.isArray(range) ? range.join(" OR ") : range})`);
      const recommends = metadata.recommends || {};
      Object.entries(recommends).forEach(([id, range]) => dependencies.push(`${id} (recommended: ${Array.isArray(range) ? range.join(" OR ") : range})`));
      mixins.push(...asArray(metadata.mixins).map(item => typeof item === "string" ? item : item.config).filter(Boolean));
      const env = metadata.environment;
      if (env) warnings.push(`Declared environment: ${env}`);
    } else if (quiltPath) {
      metadataFile = quiltPath;
      metadata = JSON.parse(await readText(zip, quiltPath));
      const q = metadata.quilt_loader || metadata;
      loader = "Quilt";
      modName = q.metadata?.name || q.name || modName; modId = q.id || modId; version = q.version || version;
      description = q.metadata?.description || "";
      entrypoints = Object.keys(q.entrypoints || {});
      dependencies = asArray(q.depends).map(dep => prettyDep(dep, "id"));
      mixins.push(...asArray(q.mixins).map(item => typeof item === "string" ? item : item.config).filter(Boolean));
    } else if (forgePath || neoforgePath) {
      metadataFile = forgePath || neoforgePath;
      const toml = await readText(zip, metadataFile) || "";
      loader = neoforgePath ? "NeoForge (TOML detected)" : "Forge (TOML detected)";
      const getToml = key => (toml.match(new RegExp(`^\\s*${key}\\s*=\\s*["']([^"']+)["']`, "mi")) || [])[1];
      modId = getToml("modId") || modId;
      modName = getToml("displayName") || modName;
      version = getToml("version") || version;
      const ids = [...toml.matchAll(/modId\s*=\s*["']([^"']+)["']/g)].map(m => m[1]);
      dependencies = [...new Set(ids)].filter(id => id !== modId).map(id => `${id} (declared in TOML)`);
      warnings.push("TOML metadata parsing is basic; inspect the original file for full dependency rules.");
    } else {
      warnings.push("No supported loader metadata file was found at the archive root.");
    }

    const mixinFiles = paths.filter(path => /(?:^|\/)[^/]*mixins?[^/]*\.json$/i.test(path) || /(?:^|\/)[^/]*\.mixins\.json$/i.test(path));
    mixins = [...new Set([...mixins, ...mixinFiles])];
    if (manifestPath) {
      const manifest = await readText(zip, manifestPath) || "";
      const manifestVersion = (manifest.match(/^Implementation-Version:\s*(.+)$/mi) || [])[1];
      if (manifestVersion && version === "Not detected") version = manifestVersion.trim();
    }
    const likelyMcVersions = new Set();
    for (const [id, range] of Object.entries(metadata?.depends || {})) {
      if (id === "minecraft") asArray(range).forEach(v => likelyMcVersions.add(v));
    }
    if (likelyMcVersions.size) mcVersion = [...likelyMcVersions].join(" OR ");
    else if (metadata?.minecraft?.version) mcVersion = String(metadata.minecraft.version);

    const totalClasses = paths.filter(path => path.endsWith(".class")).length;
    const totalMixins = mixins.length;
    const status = metadata ? "Metadata detected" : "Limited information";
    selectedFile.textContent = `Selected: ${file.name} · ${formatSize(file.size)} · analysis complete`;
    renderReport({fileName:file.name,size:formatSize(file.size),loader,metadataFile,modName,modId,version,mcVersion,description,entrypoints,dependencies,mixins,warnings,totalClasses,status,pathsCount:paths.length});
  } catch (error) {
    selectedFile.textContent = `Could not read this JAR: ${error.message || "invalid archive"}`;
    selectedFile.style.color = "#ffd166";
    reportPanel.hidden = false;
    reportPanel.innerHTML = `<div class="report-header"><div><div class="section-kicker">ANALYSIS FAILED</div><h3>Could not inspect this archive.</h3></div><span class="report-badge badge-warn">ERROR</span></div><p class="report-note">Check that the file is a valid JAR and try again. This tool reads archive metadata only; it does not execute code inside the JAR.</p>`;
  }
}
function renderList(items, emptyText) {
  if (!items.length) return `<li class="empty-item">${escapeHTML(emptyText)}</li>`;
  return items.map(item => `<li>${escapeHTML(item)}</li>`).join("");
}
function renderReport(data) {
  reportPanel.hidden = false;
  reportPanel.innerHTML = `
    <div class="report-header"><div><div class="section-kicker">ANALYSIS REPORT</div><h3>${escapeHTML(data.modName)}</h3><p class="report-subtitle">${escapeHTML(data.fileName)} · ${escapeHTML(data.size)}</p></div><span class="report-badge ${data.metadataFile ? "badge-good" : "badge-warn"}">${escapeHTML(data.status)}</span></div>
    <div class="stat-grid"><div class="stat"><small>LOADER</small><b>${escapeHTML(data.loader)}</b></div><div class="stat"><small>MOD ID</small><b>${escapeHTML(data.modId)}</b></div><div class="stat"><small>VERSION</small><b>${escapeHTML(data.version)}</b></div><div class="stat"><small>MINECRAFT</small><b>${escapeHTML(data.mcVersion)}</b></div><div class="stat"><small>CLASS FILES</small><b>${data.totalClasses}</b></div><div class="stat"><small>ARCHIVE FILES</small><b>${data.pathsCount}</b></div></div>
    ${data.description ? `<p class="report-description">${escapeHTML(data.description)}</p>` : ""}
    <div class="report-lists"><div class="report-list"><h4>Dependencies <span>${data.dependencies.length}</span></h4><ul>${renderList(data.dependencies,"No dependencies detected in supported metadata.")}</ul></div><div class="report-list"><h4>Mixin configs <span>${data.mixins.length}</span></h4><ul>${renderList(data.mixins,"No mixin config files detected.")}</ul></div><div class="report-list"><h4>Entrypoint groups <span>${data.entrypoints.length}</span></h4><ul>${renderList(data.entrypoints,"No entrypoint groups detected.")}</ul></div></div>
    ${data.warnings.length ? `<div class="report-warnings"><b>Notes to review</b><ul>${renderList(data.warnings,"")}</ul></div>` : ""}
    <p class="report-note">This report reflects detectable archive metadata only. It does not execute the mod, verify every dependency, or guarantee compatibility with Horizon or another runtime.</p>
    <button class="button button-ghost report-reset" id="resetAnalyzer" type="button">Analyze another JAR ↻</button>`;
  document.querySelector("#resetAnalyzer")?.addEventListener("click", () => {
    jarInput.value = ""; selectedFile.hidden = true; reportPanel.hidden = true; jarInput.click();
  });
}
["dragenter","dragover"].forEach(name => dropZone?.addEventListener(name, event => {event.preventDefault();dropZone.classList.add("dragover");}));
["dragleave","drop"].forEach(name => dropZone?.addEventListener(name, event => {event.preventDefault();dropZone.classList.remove("dragover");}));
dropZone?.addEventListener("drop", event => { const file = event.dataTransfer?.files?.[0]; if (file) analyzeFile(file); });
