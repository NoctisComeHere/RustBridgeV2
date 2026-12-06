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

chooseFile?.addEventListener("click", () => jarInput?.click());
jarInput?.addEventListener("change", () => showSelectedFile(jarInput.files?.[0]));

function showSelectedFile(file) {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".jar")) {
    selectedFile.hidden = false;
    selectedFile.textContent = "Please choose a .jar file.";
    selectedFile.style.color = "#ffd166";
    return;
  }
  selectedFile.hidden = false;
  selectedFile.style.color = "#c8b6ff";
  const size = file.size < 1024 * 1024
    ? `${(file.size / 1024).toFixed(1)} KB`
    : `${(file.size / (1024 * 1024)).toFixed(2)} MB`;
  selectedFile.textContent = `Selected: ${file.name} · ${size} — UI preview only; no analysis yet.`;
}

["dragenter", "dragover"].forEach(eventName => dropZone?.addEventListener(eventName, event => {
  event.preventDefault();
  dropZone.classList.add("dragover");
}));
["dragleave", "drop"].forEach(eventName => dropZone?.addEventListener(eventName, event => {
  event.preventDefault();
  dropZone.classList.remove("dragover");
}));
dropZone?.addEventListener("drop", event => {
  const file = event.dataTransfer?.files?.[0];
  if (file) showSelectedFile(file);
});
