FROM node:24-slim
# ffmpeg is only used to make the single mixed file when a recording stops.
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# npm install (not npm ci): tolerates lockfile differences between npm versions
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
# Files copied from the NAS share can arrive readable only by root; Todd runs as the NAS user.
RUN chmod -R a+rX /app
ENV NODE_ENV=production RECORDINGS_DIR=/recordings
CMD ["node", "src/index.js"]
