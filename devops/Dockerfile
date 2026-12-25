FROM python:3.11-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends chromium chromium-driver fonts-liberation && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir selenium pytest locust
WORKDIR /work
ENV HOME=/tmp PYTHONDONTWRITEBYTECODE=1
COPY smoke.py dashboard.py locustfile.py ./
