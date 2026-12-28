FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=8080
LABEL org.opencontainers.image.licenses="GPL-3.0-only"
WORKDIR /app
RUN apk add --no-cache zip unzip tesseract-ocr tesseract-ocr-data-pol tesseract-ocr-data-eng poppler-utils
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY --chown=node:node src/ ./src/
COPY --chown=node:node public/ ./public/
COPY --chown=node:node LICENSE NOTICE.md ./
COPY --chown=node:node docs/third-party/ ./licenses/
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:8080/api/v1/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","src/server.mjs"]
