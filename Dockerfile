FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates && rm -rf /var/lib/apt/lists/*
RUN python3 -m venv /opt/yt && /opt/yt/bin/pip install --no-cache-dir --upgrade "yt-dlp[default]"
ENV PATH="/opt/yt/bin:${PATH}"
RUN yt-dlp --version && node --version && ffmpeg -version
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
RUN printf '%s\n' '--js-runtimes node' '--socket-timeout 20' > /etc/yt-dlp.conf
ENV PORT=10000
EXPOSE 10000
CMD ["node", "server.js"]
