const categorySelect = document.getElementById("category");
const targetFormatSelect = document.getElementById("targetFormat");
const form = document.getElementById("convert-form");
const fileInput = document.getElementById("file");
const dropZone = document.getElementById("drop-zone");
const selectedFile = document.getElementById("selected-file");
const statusMessage = document.getElementById("status-message");
const formatHint = document.getElementById("format-hint");
const downloadButton = document.getElementById("download-button");
const submitButton = document.getElementById("submit-button");

let formats = { categories: {} };
let activeDownloadUrl = null;

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
}

function resetDownloadButton() {
  if (activeDownloadUrl) {
    URL.revokeObjectURL(activeDownloadUrl);
    activeDownloadUrl = null;
  }

  downloadButton.href = "#";
  downloadButton.removeAttribute("download");
  downloadButton.classList.add("is-hidden");
}

function showDownloadButton(url, filename) {
  resetDownloadButton();
  activeDownloadUrl = url;
  downloadButton.href = url;
  downloadButton.download = filename;
  downloadButton.classList.remove("is-hidden");
}

function updateSelectedFileLabel() {
  const [file] = fileInput.files;
  selectedFile.textContent = file ? `Selected: ${file.name}` : "No file selected yet.";
}

function syncDroppedFiles(files) {
  if (!files || files.length === 0) {
    return;
  }

  if (typeof DataTransfer === "undefined") {
    setStatus(`Ready to convert ${files[0].name}.`);
    selectedFile.textContent = `Selected: ${files[0].name}`;
    return;
  }

  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(files[0]);
  fileInput.files = dataTransfer.files;
  resetDownloadButton();
  updateSelectedFileLabel();
  setStatus(`Ready to convert ${files[0].name}.`);
}

function renderSuggestions(category) {
  const options = formats.categories[category] || [];
  targetFormatSelect.innerHTML = "";

  if (options.length === 0) {
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "No formats available";
    targetFormatSelect.appendChild(emptyOption);
    targetFormatSelect.disabled = true;
    formatHint.textContent = "No output formats are available for this family right now.";
    return;
  }

  options.forEach((format) => {
    const option = document.createElement("option");
    option.value = format.value;
    option.textContent = `${format.label} - ${format.description}`;
    targetFormatSelect.appendChild(option);
  });

  targetFormatSelect.disabled = false;
  targetFormatSelect.selectedIndex = 0;

  const preview = options.slice(0, 8).map((format) => format.value.toUpperCase());
  if (preview.length > 0) {
    formatHint.textContent = `Available formats: ${preview.join(", ")}${options.length > 8 ? ", and more" : ""}.`;
  } else {
    formatHint.textContent = "Choose an output format from the list.";
  }
}

async function loadFormats() {
  const response = await fetch("/api/formats");
  formats = await response.json();
  renderSuggestions(categorySelect.value);

  if (!formats.ffmpegInstalled) {
    setStatus("The converter is not fully available yet. Format suggestions are shown, but conversions cannot run right now.", true);
  }
}

categorySelect.addEventListener("change", () => {
  renderSuggestions(categorySelect.value);
  resetDownloadButton();
});

fileInput.addEventListener("change", () => {
  resetDownloadButton();
  updateSelectedFileLabel();

  if (fileInput.files.length > 0) {
    setStatus(`Ready to convert ${fileInput.files[0].name}.`);
  }
});

dropZone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    fileInput.click();
  }
});

["dragenter", "dragover"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add("is-dragging");
  });
});

["dragleave", "dragend", "drop"].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove("is-dragging");
  });
});

dropZone.addEventListener("drop", (event) => {
  syncDroppedFiles(event.dataTransfer.files);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (fileInput.files.length === 0) {
    setStatus("Choose or drop a file before converting.", true);
    return;
  }

  const selectedFormat = targetFormatSelect.value;
  if (!selectedFormat) {
    setStatus("Choose a target file extension before converting.", true);
    return;
  }

  resetDownloadButton();
  const formData = new FormData(form);
  submitButton.disabled = true;
  setStatus("Converting your file...");

  try {
    const response = await fetch("/api/convert", {
      method: "POST",
      body: formData,
    });

    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "Conversion failed.");
    }

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const contentDisposition = response.headers.get("Content-Disposition") || "";
    const match = contentDisposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `converted.${selectedFormat}`;

    showDownloadButton(url, filename);
    setStatus("Conversion complete. Use the download button below to save your file.");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

loadFormats().catch(() => {
  setStatus("Unable to load available formats.", true);
});
