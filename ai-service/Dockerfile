FROM python:3.11-bookworm
WORKDIR /app
ENV PIP_NO_CACHE_DIR=1 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
COPY requirements.txt .
RUN python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
RUN sed '/^opencv-python-headless/d' requirements.txt > /tmp/lab-requirements.txt && python -m pip install -r /tmp/lab-requirements.txt && python -m pip check
RUN python -m spacy download en_core_web_sm
COPY app ./app
RUN useradd --create-home worker
USER worker
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
