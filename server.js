const express = require("express");
const multer = require("multer");
const fs = require("fs");
const fsp = require("fs/promises");
const path = require("path");
const crypto = require("crypto");
const { spawn, spawnSync } = require("child_process");
const db = require("./db");

const app = express();
const port = process.env.PORT || 3000;

const rootDir = __dirname;
const publicDir = path.join(rootDir, "public");
const dataRootDir = process.env.DATA_ROOT_DIR || path.join("/tmp", "file_converter");
const uploadsDir = path.join(dataRootDir, "uploads");
const outputDir = path.join(dataRootDir, "output");
const transcriptsDir = path.join(dataRootDir, "transcripts");
const whisperScriptPath = path.join(rootDir, "scripts", "transcribe.py");

app.use(express.json());

function logInfo(event, details = {}) {
  console.log(
    JSON.stringify({
      level: "info",
      event,
      timestamp: new Date().toISOString(),
      ...details,
    })
  );
}

function logError(event, details = {}) {
  console.error(
    JSON.stringify({
      level: "error",
      event,
      timestamp: new Date().toISOString(),
      ...details,
    })
  );
}

function runDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function onRun(error) {
      if (error) {
        reject(error);
        return;
      }

      resolve({
        lastID: this.lastID,
        changes: this.changes,
      });
    });
  });
}

function getDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (error, row) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(row);
    });
  });
}

function allDb(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (error, rows) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(rows);
    });
  });
}

const CATEGORY_LABELS = {
  audio: "Audio",
  video: "Video",
  image: "Image",
  subtitle: "Subtitle",
  other: "Other",
};

const WHISPER_MODELS = ["tiny", "base", "small", "medium", "large"];
const WHISPER_LANGUAGES = [
  { value: "", label: "Auto detect" },
  { value: "en", label: "English" },
  { value: "es", label: "Spanish" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "it", label: "Italian" },
  { value: "pt", label: "Portuguese" },
  { value: "nl", label: "Dutch" },
  { value: "ja", label: "Japanese" },
  { value: "ko", label: "Korean" },
  { value: "zh", label: "Chinese" },
  { value: "hi", label: "Hindi" },
];

const COMMON_FORMAT_SUGGESTIONS = {
  audio: [
    "aac",
    "ac3",
    "aiff",
    "alac",
    "amr",
    "au",
    "flac",
    "m4a",
    "mka",
    "mp2",
    "mp3",
    "oga",
    "ogg",
    "opus",
    "wav",
    "wma",
  ],
  video: [
    "3gp",
    "avi",
    "flv",
    "m2ts",
    "m4v",
    "mkv",
    "mov",
    "mp4",
    "mpeg",
    "mpg",
    "mts",
    "mxf",
    "ogv",
    "ts",
    "webm",
    "wmv",
  ],
  image: [
    "apng",
    "bmp",
    "gif",
    "jpg",
    "jpeg",
    "jxl",
    "png",
    "ppm",
    "tif",
    "tiff",
    "webp",
  ],
  subtitle: [
    "ass",
    "srt",
    "ssa",
    "sup",
    "vtt",
  ],
  other: [
    "3g2",
    "dv",
    "f4v",
    "ismv",
    "mjpeg",
    "nut",
    "swf",
  ],
};

const IMAGE_EXTENSIONS = new Set(COMMON_FORMAT_SUGGESTIONS.image);
const VIRTUAL_OR_STREAMING_FORMATS = new Set([
  "alp",
  "chromaprint",
  "crc",
  "dash",
  "data",
  "fifo",
  "framecrc",
  "framehash",
  "framemd5",
  "hds",
  "hls",
  "ico",
  "image2pipe",
  "latm",
  "md5",
  "null",
  "psp",
  "rtp",
  "rtsp",
  "sap",
  "segment",
  "stream_segment",
  "streamhash",
  "tee",
  "uncodedframecrc",
  "webm_chunk",
  "webm_dash_manifest",
]);

const MUXER_EXTENSION_OVERRIDES = {
  adts: ["aac"],
  aiff: ["aiff"],
  alaw: ["alaw"],
  amr: ["amr"],
  apng: ["apng"],
  asf: ["asf", "wmv", "wma"],
  ass: ["ass"],
  ast: ["ast"],
  au: ["au"],
  avi: ["avi"],
  chromaprint: [],
  codec2: ["c2"],
  crc: [],
  dash: [],
  dv: ["dv"],
  eac3: ["eac3"],
  f4v: ["f4v"],
  ffmetadata: ["ffmeta"],
  fifo: [],
  filmstrip: ["flm"],
  fits: ["fits"],
  flac: ["flac"],
  flv: ["flv"],
  framecrc: [],
  framehash: [],
  framemd5: [],
  gif: ["gif"],
  gxf: ["gxf"],
  h261: ["h261"],
  h263: ["h263"],
  h264: ["h264"],
  hash: [],
  hds: [],
  hevc: ["hevc", "h265"],
  hls: [],
  ico: ["ico"],
  ilbc: ["lbc"],
  image2: Array.from(IMAGE_EXTENSIONS),
  image2pipe: [],
  ipod: ["m4a", "m4v", "ipod"],
  ircam: ["sf"],
  ismv: ["ismv"],
  ivf: ["ivf"],
  jacosub: ["jss"],
  latm: [],
  matroska: ["mkv", "mka"],
  md5: [],
  microdvd: ["sub"],
  mjpeg: ["mjpeg"],
  mlp: ["mlp"],
  mov: ["mov"],
  mp2: ["mp2"],
  mp3: ["mp3"],
  mp4: ["mp4"],
  mpeg: ["mpeg", "mpg"],
  mpeg1video: ["m1v"],
  mpeg2video: ["m2v"],
  mpegts: ["ts", "m2ts", "mts"],
  mpjpeg: ["mjpg"],
  mxf: ["mxf"],
  null: [],
  nut: ["nut"],
  oga: ["oga"],
  ogg: ["ogg", "ogv", "opus"],
  oma: ["oma"],
  opus: ["opus"],
  psp: [],
  rawvideo: ["yuv"],
  rm: ["rm"],
  roq: ["roq"],
  rso: ["rso"],
  rtp: [],
  rtsp: [],
  s16be: ["s16be"],
  s16le: ["s16le"],
  s24be: ["s24be"],
  s24le: ["s24le"],
  s32be: ["s32be"],
  s32le: ["s32le"],
  s8: ["s8"],
  sap: [],
  segment: [],
  smjpeg: ["mjpg"],
  sox: ["sox"],
  spx: ["spx"],
  srt: ["srt"],
  stream_segment: [],
  streamhash: [],
  sup: ["sup"],
  swf: ["swf"],
  tee: [],
  truehd: ["thd"],
  tta: ["tta"],
  uncodedframecrc: [],
  vc1: ["vc1"],
  vc1test: ["rcv"],
  voc: ["voc"],
  w64: ["w64"],
  wav: ["wav"],
  webm: ["webm"],
  webm_chunk: [],
  webm_dash_manifest: [],
  webp: ["webp"],
  webvtt: ["vtt"],
  wtv: ["wtv"],
  wv: ["wv"],
  yuv4mpegpipe: ["y4m"],
};

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const extension = path.extname(file.originalname);
      cb(null, `${Date.now()}-${crypto.randomUUID()}${extension}`);
    },
  }),
  limits: {
    fileSize: 1024 * 1024 * 500,
  },
});

function ensureDirectories() {
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });
  fs.mkdirSync(transcriptsDir, { recursive: true });
}

function ffmpegVersionCheck() {
  return spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
}

function ffmpegAvailable() {
  return ffmpegVersionCheck().status === 0;
}

function pythonVersionCheck() {
  return spawnSync("python3", ["--version"], { stdio: "ignore" });
}

function pythonAvailable() {
  return pythonVersionCheck().status === 0;
}

function whisperAvailabilityCheck() {
  return spawnSync("python3", ["-c", "import whisper"], { stdio: "ignore" });
}

function whisperAvailable() {
  return whisperAvailabilityCheck().status === 0;
}

function sanitizeFormat(value) {
  return (value || "").trim().toLowerCase().replace(/^\.+/, "");
}

function isSafeFormat(value) {
  return /^[a-z0-9][a-z0-9._+-]{0,19}$/.test(value);
}

function getOutputPath(originalName, targetFormat) {
  const baseName = path.parse(originalName).name.replace(/[^a-zA-Z0-9-_]+/g, "-") || "converted-file";
  return path.join(outputDir, `${baseName}-${Date.now()}.${targetFormat}`);
}

function deleteIfExists(filePath) {
  if (!filePath) {
    return Promise.resolve();
  }

  return fsp.unlink(filePath).catch(() => {});
}

function sanitizeWhisperModel(value) {
  return (value || "").trim().toLowerCase();
}

function sanitizeWhisperTask(value) {
  const normalized = (value || "").trim().toLowerCase();
  return normalized === "translate" ? "translate" : "transcribe";
}

function sanitizeWhisperLanguage(value) {
  return (value || "").trim().toLowerCase();
}

function sanitizeBoolean(value) {
  return value === true || value === "true" || value === "on" || value === "1";
}

function normalizeSegments(segments) {
  if (!Array.isArray(segments)) {
    return [];
  }

  return segments
    .map((segment, index) => ({
      segmentIndex: Number.isFinite(Number(segment.id)) ? Number(segment.id) : index,
      start: Number(segment.start),
      end: Number(segment.end),
      text: String(segment.text || "").trim(),
    }))
    .filter((segment) => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end >= segment.start && segment.text);
}

function classifyFormat(extension) {
  const value = extension.toLowerCase();

  if (COMMON_FORMAT_SUGGESTIONS.audio.includes(value)) {
    return "audio";
  }

  if (COMMON_FORMAT_SUGGESTIONS.video.includes(value)) {
    return "video";
  }

  if (COMMON_FORMAT_SUGGESTIONS.image.includes(value)) {
    return "image";
  }

  if (COMMON_FORMAT_SUGGESTIONS.subtitle.includes(value)) {
    return "subtitle";
  }

  return "other";
}

function buildFallbackFormats() {
  const categories = {};

  for (const [category, values] of Object.entries(COMMON_FORMAT_SUGGESTIONS)) {
    categories[category] = values.map((value) => ({
      value,
      label: value.toUpperCase(),
      description: `${CATEGORY_LABELS[category]} output`,
    }));
  }

  return {
    ffmpegInstalled: false,
    source: "fallback",
    customFormatsAllowed: true,
    categories,
  };
}

function extractExtensionsFromMuxerName(muxerName) {
  const aliases = muxerName.split(",").map((part) => part.trim()).filter(Boolean);
  const collected = new Set();

  for (const alias of aliases) {
    if (VIRTUAL_OR_STREAMING_FORMATS.has(alias)) {
      continue;
    }

    const override = MUXER_EXTENSION_OVERRIDES[alias];
    if (override) {
      override.forEach((entry) => collected.add(entry));
      continue;
    }

    collected.add(alias);
  }

  return Array.from(collected);
}

function parseMuxers(stdout) {
  const lines = stdout.split("\n");
  const discovered = new Map();

  for (const line of lines) {
    const match = line.match(/^\s([D ])([E ])\s+([^\s]+)\s+(.*)$/);
    if (!match) {
      continue;
    }

    const canMux = match[2] === "E";
    if (!canMux) {
      continue;
    }

    const muxerName = match[3].trim();
    const description = match[4].trim();
    const extensions = extractExtensionsFromMuxerName(muxerName);

    for (const extension of extensions) {
      if (!extension || !isSafeFormat(extension)) {
        continue;
      }

      if (!discovered.has(extension)) {
        discovered.set(extension, {
          value: extension,
          label: extension.toUpperCase(),
          description: description || "FFmpeg output format",
          category: classifyFormat(extension),
        });
      }
    }
  }

  return discovered;
}

function getAvailableFormats() {
  if (!ffmpegAvailable()) {
    return buildFallbackFormats();
  }

  const result = spawnSync("ffmpeg", ["-hide_banner", "-muxers"], {
    encoding: "utf8",
    maxBuffer: 1024 * 1024 * 8,
  });

  if (result.status !== 0 || !result.stdout) {
    return {
      ...buildFallbackFormats(),
      ffmpegInstalled: true,
      source: "fallback",
    };
  }

  const discovered = parseMuxers(result.stdout);

  for (const [category, defaults] of Object.entries(COMMON_FORMAT_SUGGESTIONS)) {
    for (const value of defaults) {
      if (!discovered.has(value)) {
        discovered.set(value, {
          value,
          label: value.toUpperCase(),
          description: `${CATEGORY_LABELS[category]} output`,
          category,
        });
      }
    }
  }

  const categories = {
    audio: [],
    video: [],
    image: [],
    subtitle: [],
    other: [],
  };

  for (const item of discovered.values()) {
    categories[item.category].push({
      value: item.value,
      label: item.label,
      description: item.description,
    });
  }

  for (const list of Object.values(categories)) {
    list.sort((left, right) => left.value.localeCompare(right.value));
  }

  return {
    ffmpegInstalled: true,
    source: "ffmpeg",
    customFormatsAllowed: true,
    categories,
  };
}

function getConversionArgs(category, outputPath) {
  const args = [];

  if (category === "audio") {
    args.push("-vn");
  } else if (category === "image") {
    args.push("-frames:v", "1");
  } else if (category === "subtitle") {
    args.push("-map", "0:s:0?");
  }

  args.push(outputPath);
  return args;
}

app.use((req, _res, next) => {
  req.requestId = crypto.randomUUID();
  next();
});

app.use(express.static(publicDir));

app.get("/api/formats", (_req, res) => {
  res.json(getAvailableFormats());
});

app.get("/api/transcribe/options", (_req, res) => {
  res.json({
    pythonInstalled: pythonAvailable(),
    whisperInstalled: whisperAvailable(),
    models: WHISPER_MODELS,
    tasks: [
      { value: "transcribe", label: "Transcribe" },
      { value: "translate", label: "Translate to English" },
    ],
    languages: WHISPER_LANGUAGES,
  });
});

app.get("/api/transcriptions", async (req, res) => {
  try {
    const rows = await allDb(
      `
        SELECT
          t.id,
          t.text,
          t.language,
          t.model,
          t.task,
          t.source_file_name AS sourceFileName,
          t.created_at AS createdAt,
          COUNT(s.id) AS segmentCount
        FROM transcriptions t
        LEFT JOIN saved_segments s ON s.transcription_id = t.id
        GROUP BY t.id
        ORDER BY t.created_at DESC, t.id DESC
      `
    );

    res.json(
      rows.map((row) => ({
        ...row,
        segmentCount: Number(row.segmentCount || 0),
      }))
    );
  } catch (error) {
    logError("saved_transcriptions_list_failed", {
      requestId: req.requestId,
      message: error.message,
    });
    res.status(500).json({ error: "Unable to load saved transcriptions." });
  }
});

app.get("/api/transcriptions/:id", async (req, res) => {
  try {
    const transcription = await getDb(
      `
        SELECT
          id,
          text,
          language,
          model,
          task,
          source_file_name AS sourceFileName,
          created_at AS createdAt
        FROM transcriptions
        WHERE id = ?
      `,
      [req.params.id]
    );

    if (!transcription) {
      return res.status(404).json({ error: "Saved transcription not found." });
    }

    const segments = await allDb(
      `
        SELECT
          id,
          segment_index AS segmentIndex,
          start,
          end,
          text
        FROM saved_segments
        WHERE transcription_id = ?
        ORDER BY start ASC, id ASC
      `,
      [req.params.id]
    );

    return res.json({
      ...transcription,
      segments,
    });
  } catch (error) {
    logError("saved_transcription_load_failed", {
      requestId: req.requestId,
      transcriptionId: req.params.id,
      message: error.message,
    });
    return res.status(500).json({ error: "Unable to load the saved transcription." });
  }
});

app.post("/api/transcriptions", async (req, res) => {
  const text = String(req.body.text || "").trim();
  const language = String(req.body.language || "").trim() || null;
  const model = sanitizeWhisperModel(req.body.model);
  const task = sanitizeWhisperTask(req.body.task);
  const sourceFileName = String(req.body.sourceFileName || "").trim() || null;
  const saveSegments = sanitizeBoolean(req.body.saveSegments);
  const segments = normalizeSegments(req.body.segments);

  if (!text) {
    return res.status(400).json({ error: "Missing transcription text." });
  }

  try {
    const result = await runDb(
      `
        INSERT INTO transcriptions (text, language, model, task, source_file_name)
        VALUES (?, ?, ?, ?, ?)
      `,
      [text, language, model || null, task || null, sourceFileName]
    );

    if (saveSegments && segments.length > 0) {
      for (const segment of segments) {
        await runDb(
          `
            INSERT INTO saved_segments (transcription_id, segment_index, start, end, text)
            VALUES (?, ?, ?, ?, ?)
          `,
          [result.lastID, segment.segmentIndex, segment.start, segment.end, segment.text]
        );
      }
    }

    logInfo("transcription_saved", {
      requestId: req.requestId,
      transcriptionId: result.lastID,
      sourceFileName,
      saveSegments,
      segmentCount: saveSegments ? segments.length : 0,
    });

    return res.status(201).json({
      id: result.lastID,
      savedSegments: saveSegments ? segments.length : 0,
    });
  } catch (error) {
    logError("transcription_save_failed", {
      requestId: req.requestId,
      sourceFileName,
      saveSegments,
      message: error.message,
    });
    return res.status(500).json({ error: "Unable to save the transcription." });
  }
});

app.post("/api/convert", upload.single("file"), async (req, res) => {
  const uploadedFile = req.file;
  const category = req.body.category || "other";
  const targetFormat = sanitizeFormat(req.body.targetFormat);

  logInfo("conversion_requested", {
    requestId: req.requestId,
    category,
    targetFormat,
    originalName: uploadedFile?.originalname || null,
    mimeType: uploadedFile?.mimetype || null,
    sizeBytes: uploadedFile?.size || null,
  });

  if (!uploadedFile) {
    logError("upload_missing_file", {
      requestId: req.requestId,
      category,
      targetFormat,
    });
    return res.status(400).json({ error: "Choose a file to convert." });
  }

  if (!ffmpegAvailable()) {
    await deleteIfExists(uploadedFile.path);
    logError("ffmpeg_unavailable", {
      requestId: req.requestId,
      originalName: uploadedFile.originalname,
      category,
      targetFormat,
    });
    return res.status(503).json({
      error: "ffmpeg is not installed on this machine yet. Install ffmpeg, then try again.",
    });
  }

  if (!isSafeFormat(targetFormat)) {
    await deleteIfExists(uploadedFile.path);
    logError("invalid_target_format", {
      requestId: req.requestId,
      originalName: uploadedFile.originalname,
      category,
      targetFormat,
    });
    return res.status(400).json({
      error: "Enter a valid target file extension such as mp3, mp4, mov, png, srt, or mkv.",
    });
  }

  const outputPath = getOutputPath(uploadedFile.originalname, targetFormat);
  const args = [
    "-y",
    "-i",
    uploadedFile.path,
    ...getConversionArgs(category, outputPath),
  ];
  const ffmpeg = spawn("ffmpeg", args);
  let stderr = "";

  ffmpeg.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  ffmpeg.on("error", async (error) => {
    await Promise.all([deleteIfExists(uploadedFile.path), deleteIfExists(outputPath)]);
    logError("ffmpeg_spawn_failed", {
      requestId: req.requestId,
      originalName: uploadedFile.originalname,
      outputPath,
      category,
      targetFormat,
      message: error.message,
    });
    if (!res.headersSent) {
      res.status(500).json({ error: "Unable to start ffmpeg." });
    }
  });

  ffmpeg.on("close", async (code) => {
    if (res.headersSent) {
      return;
    }

    if (code !== 0) {
      await Promise.all([deleteIfExists(uploadedFile.path), deleteIfExists(outputPath)]);
      logError("conversion_failed", {
        requestId: req.requestId,
        originalName: uploadedFile.originalname,
        outputPath,
        category,
        targetFormat,
        exitCode: code,
        ffmpegStderr: stderr.trim().slice(-1200),
      });
      return res.status(500).json({
        error: "Conversion failed for that output type. Try a different extension or output family.",
        details: stderr.trim().slice(-600),
      });
    }

    res.download(outputPath, path.basename(outputPath), async () => {
      await Promise.all([deleteIfExists(uploadedFile.path), deleteIfExists(outputPath)]);
      logInfo("conversion_completed", {
        requestId: req.requestId,
        originalName: uploadedFile.originalname,
        outputPath,
        category,
        targetFormat,
      });
    });
  });
});

app.post("/api/transcribe", upload.single("file"), async (req, res) => {
  const uploadedFile = req.file;
  const model = sanitizeWhisperModel(req.body.model);
  const task = sanitizeWhisperTask(req.body.task);
  const language = sanitizeWhisperLanguage(req.body.language);

  logInfo("transcription_requested", {
    requestId: req.requestId,
    model,
    task,
    language: language || null,
    originalName: uploadedFile?.originalname || null,
    mimeType: uploadedFile?.mimetype || null,
    sizeBytes: uploadedFile?.size || null,
  });

  if (!uploadedFile) {
    logError("transcription_missing_file", {
      requestId: req.requestId,
      model,
      task,
      language: language || null,
    });
    return res.status(400).json({ error: "Choose an audio or video file to transcribe." });
  }

  if (!pythonAvailable() || !whisperAvailable()) {
    await deleteIfExists(uploadedFile.path);
    logError("transcription_runtime_unavailable", {
      requestId: req.requestId,
      pythonInstalled: pythonAvailable(),
      whisperInstalled: whisperAvailable(),
      originalName: uploadedFile.originalname,
    });
    return res.status(503).json({
      error: "Python Whisper is not installed in this environment yet. Rebuild the Docker image and try again.",
    });
  }

  if (!WHISPER_MODELS.includes(model)) {
    await deleteIfExists(uploadedFile.path);
    logError("transcription_invalid_model", {
      requestId: req.requestId,
      originalName: uploadedFile.originalname,
      model,
    });
    return res.status(400).json({
      error: "Choose a valid Whisper model before transcribing.",
    });
  }

  const selectedLanguage = WHISPER_LANGUAGES.some((entry) => entry.value === language) ? language : "";
  const args = [
    whisperScriptPath,
    "--input",
    uploadedFile.path,
    "--model",
    model,
    "--task",
    task,
  ];

  if (selectedLanguage) {
    args.push("--language", selectedLanguage);
  }

  const whisperProcess = spawn("python3", args);
  let stdout = "";
  let stderr = "";

  whisperProcess.stdout.on("data", (chunk) => {
    stdout += chunk.toString();
  });

  whisperProcess.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  whisperProcess.on("error", async (error) => {
    await deleteIfExists(uploadedFile.path);
    logError("transcription_spawn_failed", {
      requestId: req.requestId,
      originalName: uploadedFile.originalname,
      model,
      task,
      language: selectedLanguage || null,
      message: error.message,
    });

    if (!res.headersSent) {
      res.status(500).json({ error: "Unable to start the Whisper transcription process." });
    }
  });

  whisperProcess.on("close", async (code) => {
    await deleteIfExists(uploadedFile.path);

    if (res.headersSent) {
      return;
    }

    if (code !== 0) {
      logError("transcription_failed", {
        requestId: req.requestId,
        originalName: uploadedFile.originalname,
        model,
        task,
        language: selectedLanguage || null,
        exitCode: code,
        whisperStderr: stderr.trim().slice(-2000),
      });

      return res.status(500).json({
        error: "Transcription failed. Try a smaller file, a different model, or rebuild the Docker image if Whisper has not been installed yet.",
        details: stderr.trim().slice(-800),
      });
    }

    try {
      const transcript = JSON.parse(stdout);

      logInfo("transcription_completed", {
        requestId: req.requestId,
        originalName: uploadedFile.originalname,
        model,
        task,
        language: transcript.language || selectedLanguage || null,
        characters: transcript.text?.length || 0,
        segments: Array.isArray(transcript.segments) ? transcript.segments.length : 0,
      });

      return res.json(transcript);
    } catch (error) {
      logError("transcription_parse_failed", {
        requestId: req.requestId,
        originalName: uploadedFile.originalname,
        model,
        task,
        message: error.message,
        rawOutput: stdout.slice(0, 2000),
      });

      return res.status(500).json({
        error: "Whisper returned an unexpected response.",
      });
    }
  });
});

app.use(async (error, req, res, _next) => {
  if (req.file?.path) {
    await deleteIfExists(req.file.path);
  }

  logError("request_failed", {
    requestId: req.requestId || null,
    path: req.path,
    method: req.method,
    message: error.message,
    stack: error.stack,
    code: error.code || null,
    name: error.name || null,
  });

  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    return res.status(400).json({ error: "File is too large. The current limit is 500 MB." });
  }

  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.message });
  }

  if (!res.headersSent) {
    return res.status(500).json({ error: "Unexpected server error." });
  }
});

ensureDirectories();

if (!ffmpegAvailable()) {
  logError("startup_ffmpeg_unavailable", {
    message: "ffmpeg is not installed or not available in PATH. Conversions will fail until it is installed.",
  });
}

if (!pythonAvailable()) {
  logError("startup_python_unavailable", {
    message: "python3 is not installed or not available in PATH. Transcriptions will fail until it is installed.",
  });
} else if (!whisperAvailable()) {
  logError("startup_whisper_unavailable", {
    message: "The whisper Python package is not installed yet. Transcriptions will fail until the image is rebuilt.",
  });
}

process.on("uncaughtException", (error) => {
  logError("uncaught_exception", {
    message: error.message,
    stack: error.stack,
  });
});

process.on("unhandledRejection", (reason) => {
  logError("unhandled_rejection", {
    reason: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : null,
  });
});

app.listen(port, () => {
  logInfo("server_started", {
    port,
    url: `http://localhost:${port}`,
  });
});
