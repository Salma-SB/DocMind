# DocMind RAG service – unstructured hi_res needs Tesseract, Poppler and OpenGL libs.
FROM python:3.10-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 \
    DATA_DIR=/data HF_HOME=/hf-cache

RUN apt-get update && apt-get install -y --no-install-recommends \
        tesseract-ocr poppler-utils libgl1 libglib2.0-0 libmagic1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
# CPU-only PyTorch wheels keep the image several GB smaller.
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch torchvision \
    && pip install -r requirements.txt

COPY app ./app
RUN useradd --create-home docmind && mkdir -p /data /hf-cache && chown -R docmind /data /hf-cache
USER docmind

EXPOSE 8001
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8001/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
