FROM node:22-bookworm-slim AS lab
WORKDIR /app/backend
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force && chown node:node /app/backend
COPY src ./src
ENV PORT=5000 AI_SERVICE_URL=http://ai-service:8000
USER node
EXPOSE 5000
CMD ["node", "src/server.js"]

FROM lab AS with-ocr
USER root
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr-eng tesseract-ocr poppler-utils ca-certificates python3-opencv python3-numpy && rm -rf /var/lib/apt/lists/*
COPY scripts/diagram_ocr.py ./scripts/
ENV OCR_PYTHON=/usr/bin/python3 TESSERACT_CMD=/usr/bin/tesseract
USER node
