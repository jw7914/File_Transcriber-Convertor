const form = document.getElementById("transcribe-form");
const fileInput = document.getElementById("transcribe-file");
const dropZone = document.getElementById("transcribe-drop-zone");
const selectedFile = document.getElementById("transcribe-selected-file");
const modelSelect = document.getElementById("transcribe-model");
const taskSelect = document.getElementById("transcribe-task");
const languageSelect = document.getElementById("transcribe-language");
const modelHint = document.getElementById("transcribe-model-hint");
const statusMessage = document.getElementById("transcribe-status-message");
const submitButton = document.getElementById("transcribe-submit-button");
const transcriptOutput = document.getElementById("transcript-output");
const transcriptMeta = document.getElementById("transcript-meta");
const segmentsOutput = document.getElementById("segments-output");
const copyButton = document.getElementById("copy-transcript-button");
const downloadButton = document.getElementById("download-transcript-button");
const saveButton = document.getElementById("save-transcript-button");
const saveSegmentsCheckbox = document.getElementById("save-timed-sections");
const savedList = document.getElementById("saved-transcriptions-list");
const savedEmptyState = document.getElementById("saved-transcriptions-empty");

let transcriptState = null;

function setStatus(message, isError = false) {
  statusMessage.textContent = message;
  statusMessage.classList.toggle("error", isError);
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
    selectedFile.textContent = `Selected: ${files[0].name}`;
    setStatus(`Ready to transcribe ${files[0].name}.`);
    return;
  }

  const dataTransfer = new DataTransfer();
  dataTransfer.items.add(files[0]);
  fileInput.files = dataTransfer.files;
  updateSelectedFileLabel();
  setStatus(`Ready to transcribe ${files[0].name}.`);
}

function setTranscriptState(payload) {
  transcriptState = payload;
  transcriptOutput.value = payload?.text || "";

  if (!payload) {
    transcriptMeta.textContent = "No transcript yet.";
    segmentsOutput.textContent = "No segments yet.";
    copyButton.disabled = true;
    downloadButton.disabled = true;
    saveButton.disabled = true;
    return;
  }

  const segmentCount = Array.isArray(payload.segments) ? payload.segments.length : 0;
  transcriptMeta.textContent = `Language: ${payload.language || "unknown"} | Model: ${payload.model || "n/a"} | Task: ${payload.task || "n/a"} | Segments: ${segmentCount}`;
  segmentsOutput.textContent = segmentCount > 0
    ? payload.segments.map((segment) => `[${formatSeconds(segment.start)} - ${formatSeconds(segment.end)}] ${segment.text}`).join("\n")
    : "No segment timestamps were returned.";

  copyButton.disabled = payload.text.length === 0;
  downloadButton.disabled = payload.text.length === 0;
  saveButton.disabled = payload.text.length === 0;
}

function clearTranscript() {
  setTranscriptState(null);
}

function populateSelect(select, options, getLabel) {
  select.innerHTML = "";

  options.forEach((optionValue, index) => {
    const option = document.createElement("option");
    const value = typeof optionValue === "string" ? optionValue : optionValue.value;
    option.value = value;
    option.textContent = getLabel(optionValue);
    if (index === 0) {
      option.selected = true;
    }
    select.appendChild(option);
  });
}

function formatSeconds(value) {
  const total = Math.max(0, Math.floor(Number(value) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function summarizeText(text) {
  if (!text) {
    return "";
  }

  return text.length > 110 ? `${text.slice(0, 107)}...` : text;
}

function buildSavedListItem(item) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "saved-item";
  button.innerHTML = `
    <strong>${item.sourceFileName || `Transcript #${item.id}`}</strong>
    <span>${item.language || "unknown language"} | ${item.model || "n/a"} | ${item.segmentCount} saved segments</span>
    <span>${summarizeText(item.text)}</span>
  `;

  button.addEventListener("click", async () => {
    setStatus(`Loading saved transcript ${item.id}...`);

    try {
      const response = await fetch(`/api/transcriptions/${item.id}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load the saved transcription.");
      }

      setTranscriptState({
        text: data.text || "",
        language: data.language || "",
        model: data.model || "",
        task: data.task || "",
        sourceFileName: data.sourceFileName || "",
        segments: Array.isArray(data.segments) ? data.segments : [],
      });
      setStatus(`Loaded saved transcript ${item.id}.`);
    } catch (error) {
      setStatus(error.message, true);
    }
  });

  return button;
}

async function loadSavedTranscriptions() {
  try {
    const response = await fetch("/api/transcriptions");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Unable to load saved transcriptions.");
    }

    savedList.innerHTML = "";
    const items = Array.isArray(data) ? data : [];

    if (items.length === 0) {
      savedEmptyState.textContent = "No saved transcriptions yet.";
      savedEmptyState.classList.remove("is-hidden");
      return;
    }

    savedEmptyState.classList.add("is-hidden");
    items.forEach((item) => savedList.appendChild(buildSavedListItem(item)));
  } catch (error) {
    savedList.innerHTML = "";
    savedEmptyState.classList.remove("is-hidden");
    savedEmptyState.textContent = error.message;
  }
}

async function loadOptions() {
  const response = await fetch("/api/transcribe/options");
  const data = await response.json();

  populateSelect(modelSelect, data.models, (model) => model);
  populateSelect(taskSelect, data.tasks, (task) => task.label);
  populateSelect(languageSelect, data.languages, (language) => language.label);

  modelHint.textContent = data.whisperInstalled
    ? "Tiny is fastest. Larger models are slower but usually more accurate."
    : "Whisper is not installed in the current container yet. Rebuild Docker before using this page.";

  if (!data.pythonInstalled || !data.whisperInstalled) {
    setStatus("Transcription is not available yet. Rebuild the Docker image to install Python Whisper.", true);
    submitButton.disabled = true;
  }
}

fileInput.addEventListener("change", () => {
  clearTranscript();
  updateSelectedFileLabel();

  if (fileInput.files.length > 0) {
    setStatus(`Ready to transcribe ${fileInput.files[0].name}.`);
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
  clearTranscript();
  syncDroppedFiles(event.dataTransfer.files);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (fileInput.files.length === 0) {
    setStatus("Choose or drop a file before transcribing.", true);
    return;
  }

  clearTranscript();
  submitButton.disabled = true;
  setStatus("Transcribing your file...");

  try {
    const response = await fetch("/api/transcribe", {
      method: "POST",
      body: new FormData(form),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Transcription failed.");
    }

    setTranscriptState({
      text: data.text || "",
      language: data.language || "",
      model: data.model || modelSelect.value,
      task: data.task || taskSelect.value,
      sourceFileName: fileInput.files[0]?.name || "",
      segments: Array.isArray(data.segments) ? data.segments : [],
    });
    setStatus("Transcription complete. Copy it, download it, or save it to SQLite.");
  } catch (error) {
    setStatus(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

copyButton.addEventListener("click", async () => {
  if (!transcriptState?.text) {
    return;
  }

  try {
    await navigator.clipboard.writeText(transcriptState.text);
    setStatus("Transcript copied to your clipboard.");
  } catch {
    setStatus("Unable to copy automatically. You can still select the transcript manually.", true);
  }
});

downloadButton.addEventListener("click", () => {
  if (!transcriptState?.text) {
    return;
  }

  const blob = new Blob([transcriptState.text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "transcript.txt";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
});

saveButton.addEventListener("click", async () => {
  if (!transcriptState?.text) {
    return;
  }

  setStatus("Saving transcript...");

  try {
    const response = await fetch("/api/transcriptions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: transcriptState.text,
        language: transcriptState.language,
        model: transcriptState.model,
        task: transcriptState.task,
        sourceFileName: transcriptState.sourceFileName,
        segments: transcriptState.segments,
        saveSegments: saveSegmentsCheckbox.checked,
      }),
    });

    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "Unable to save transcript.");
    }

    setStatus(
      data.savedSegments > 0
        ? `Transcript saved with ${data.savedSegments} timed sections.`
        : "Transcript saved."
    );
    await loadSavedTranscriptions();
  } catch (error) {
    setStatus(error.message, true);
  }
});

Promise.all([loadOptions(), loadSavedTranscriptions()]).catch(() => {
  setStatus("Unable to initialize the transcription page.", true);
  submitButton.disabled = true;
});
