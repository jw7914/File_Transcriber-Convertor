FROM node:24-bookworm-slim

ENV PORT=3000
ENV PATH="/opt/venv/bin:${PATH}"

WORKDIR /app

RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv \
  && rm -rf /var/lib/apt/lists/*

RUN python3 -m venv /opt/venv

COPY package.json package-lock.json ./
COPY requirements-whisper.txt ./requirements-whisper.txt

RUN npm ci \
  && pip install --no-cache-dir -r requirements-whisper.txt \
  && npm cache clean --force

COPY public ./public
COPY scripts ./scripts
COPY db.js ./db.js
COPY server.js ./server.js
COPY README.md ./README.md
COPY nodemon.json ./nodemon.json

RUN mkdir -p /data /app/uploads /app/output /app/transcripts \
  && chown -R node:node /app /data

USER node

EXPOSE 3000

CMD ["npm", "run", "dev"]
