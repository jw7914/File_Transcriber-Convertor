# File Converter + Whisper Transcriber

A small web app for:

- converting files with `ffmpeg`
- transcribing audio and video with Python Whisper
- saving selected transcripts and timed segments to SQLite

The app runs as a Node.js server with a browser UI, and the Docker setup includes `ffmpeg`, Python, Whisper, and SQLite persistence.

## Features

- Drag-and-drop or browse file upload
- File conversion for audio, video, image, subtitle, and other formats
- Output format dropdowns based on available `ffmpeg` muxers
- Whisper transcription page for audio and video
- Choose Whisper model, task, and language
- Copy or download transcript text
- Save transcripts to SQLite
- Optionally save timed Whisper segments with each transcript
- Load saved transcripts back into the UI
- Structured Docker logs for startup, conversion, and transcription errors

## Project Structure

```text
.
├── public/
│   ├── index.html
│   ├── app.js
│   ├── transcribe.html
│   ├── transcribe.js
│   └── styles.css
├── scripts/
│   └── transcribe.py
├── db.js
├── server.js
├── Dockerfile
├── docker-compose.yml
└── requirements-whisper.txt
```

## Requirements

### Local runtime

- Node.js 24+
- `ffmpeg`
- Python 3

### Recommended runtime

- Docker
- Docker Compose

Docker is the easiest way to run this project because it installs the full stack for you.

## Run Locally

1. Install Node dependencies:

```bash
npm install
```

2. Install Python dependencies for Whisper:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements-whisper.txt
```

3. Make sure `ffmpeg` is installed and available in `PATH`.

4. Start the app:

```bash
npm start
```

5. Open:

- `http://localhost:3000` for file conversion
- `http://localhost:3000/transcribe.html` for transcription

## Run with Docker Compose

Build and start:

```bash
docker compose up -d --build
```

Stop:

```bash
docker compose down
```

View logs:

```bash
docker compose logs -f app
```

Open:

- `http://localhost:3000`
- `http://localhost:3000/transcribe.html`

## Docker Notes

- The container installs:
  - Node.js
  - `ffmpeg`
  - Python 3
  - `openai-whisper`
- Docker Compose mounts a persistent volume at `/data`
- Runtime files are stored under `DATA_ROOT_DIR=/data/file_converter`
- SQLite is stored there too, so saved transcripts survive container restarts and rebuilds

## Saved Data

The app stores runtime and persisted data separately:

- temporary uploads: `/data/file_converter/uploads`
- converted files: `/data/file_converter/output`
- transcript runtime data: `/data/file_converter/transcripts`
- SQLite database: `/data/file_converter/transcriptions.sqlite`

Saved transcript data includes:

- transcript text
- detected language
- model
- task
- source filename
- optional timed Whisper segments

## Transcription Workflow

1. Open `/transcribe.html`
2. Upload an audio or video file
3. Select:
   - Whisper model
   - task: `transcribe` or `translate`
   - language or auto-detect
4. Click `Transcribe File`
5. Copy, download, or save the transcript
6. Enable `Save timed sections with the transcript` if you want Whisper segment timestamps stored in SQLite

## Conversion Workflow

1. Open `/`
2. Upload a file
3. Choose an output family
4. Choose a target format from the dropdown
5. Click `Convert File`
6. Download the converted file

## Database

SQLite is used for saved transcription data.

Tables:

- `transcriptions`
- `saved_segments`

The database file is created automatically on startup.

## Logging

The app logs structured JSON events for:

- server startup
- missing dependencies
- conversion requests and failures
- transcription requests and failures
- save/load failures for transcripts
- uncaught exceptions and unhandled rejections

Useful command:

```bash
docker compose logs -f app
```

## Limits and Notes

- Max upload size is `500 MB`
- First-time Whisper use may take longer because model weights may need to download
- Larger Whisper models are slower and use more memory
- `ffmpeg` compatibility still depends on codec/container support for the chosen output
- This app is designed for simple single-container deployment, not distributed processing

## Deployment Tips

- Use Docker Compose for the simplest deployment path
- Keep the `/data` volume persistent
- Do not commit local runtime folders or SQLite artifacts; see `.gitignore`
- If you change Python dependencies or the Dockerfile, rebuild:

```bash
docker compose up -d --build
```

## Development

For local container-based development with live reload:

```bash
docker compose up --build
```

The container runs `nodemon`, so changes to app files restart the server automatically.

## Troubleshooting

### Transcription page says Whisper is unavailable

Rebuild the image:

```bash
docker compose up -d --build
```

Then inspect logs:

```bash
docker compose logs -f app
```

### Permission errors on app data

This project is configured to store runtime files in `/data/file_converter` inside Docker. If you change that path, make sure the container user can write to it.

### Container starts but transcription fails

Check:

- `docker compose logs -f app`
- whether Whisper installed successfully during build
- whether the file is too large or the selected model is too heavy for available memory
