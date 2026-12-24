FROM mcr.microsoft.com/playwright:v1.66.1-noble

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY matches.playwright.mjs matches.watch.mjs ./
COPY matches.html matches.js matches.css members.css signups.css firebase-config.js ./

CMD ["npm", "run", "test:matches:watch"]
