FROM debian:trixie-slim

RUN apt-get update && \
    apt-get install -y --no-install-recommends calibre python3 libreoffice-writer fonts-dejavu fonts-liberation fonts-noto-core fonts-noto-cjk && \
    rm -rf /var/lib/apt/lists/* && \
    useradd --system --uid 10001 --no-create-home converter

COPY server.py /app/server.py

ENV PYTHONUNBUFFERED=1 \
    PORT=8090 \
    QT_QPA_PLATFORM=offscreen \
    QTWEBENGINE_DISABLE_SANDBOX=1 \
    QTWEBENGINE_CHROMIUM_FLAGS="--no-sandbox --disable-gpu"

USER converter
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python3 -c "import os,urllib.request;urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ['PORT'])"

CMD ["python3", "/app/server.py"]
