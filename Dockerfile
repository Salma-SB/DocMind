# Single-container image of DocMind (frontend + backend + RAG service).
# Built for Hugging Face Spaces (Docker SDK, port 7860) but runs anywhere:
#   docker build -t docmind .
#   docker run -p 7860:7860 -e GROQ_API_KEY=... -e JWT_SECRET=... docmind

# --- 1. Frontend build -------------------------------------------------------
FROM node:22-slim AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# --- 2. Python services --------------------------------------------------------
FROM python:3.10-slim

# System dependencies of unstructured hi_res parsing (Poppler, Tesseract OCR, OpenCV libs).
RUN apt-get update \
 && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr libmagic1 libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

# Hugging Face Spaces runs containers as uid 1000.
RUN useradd -m -u 1000 user
WORKDIR /app

# CPU-only PyTorch + torchvision first, from the same index so their builds match
# (a torchvision from PyPI breaks with "operator torchvision::nms does not exist").
RUN pip install --no-cache-dir torch torchvision --extra-index-url https://download.pytorch.org/whl/cpu
COPY rag-service/requirements.txt rag-service/requirements.txt
COPY backend/requirements.txt backend/requirements.txt
RUN pip install --no-cache-dir -r rag-service/requirements.txt -r backend/requirements.txt

COPY --chown=user rag-service/app rag-service/app
COPY --chown=user backend/app backend/app
COPY --chown=user --from=frontend /fe/dist frontend-dist
COPY --chown=user deploy/start.sh start.sh

USER user
ENV HOME=/home/user \
    HF_HOME=/home/user/.cache/huggingface \
    DATA_ROOT=/home/user/data \
    STATIC_DIR=/app/frontend-dist \
    PORT=7860 \
    PYTHONUNBUFFERED=1

# Bake the embedding model into the image so the first upload is not slowed by a download.
RUN python -c "from sentence_transformers import SentenceTransformer; SentenceTransformer('sentence-transformers/all-MiniLM-L6-v2')"

EXPOSE 7860
CMD ["bash", "start.sh"]
