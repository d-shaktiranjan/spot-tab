# Keep this image aligned with the Playwright version in pnpm-lock.yaml.
FROM mcr.microsoft.com/playwright:v1.66.0-noble@sha256:34fd38488e4367bb217f88795119f8f07eb2822ee8684d7f24d3430945319bbe

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
    && pnpm install --frozen-lockfile --ignore-scripts

COPY manifest.json ./
COPY src/ src/
COPY test/ test/
COPY e2e/ e2e/
COPY scripts/run-tests.sh scripts/
ENTRYPOINT ["sh", "scripts/run-tests.sh"]
CMD ["all"]
