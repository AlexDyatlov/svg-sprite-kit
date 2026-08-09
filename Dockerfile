# Runs the tests on the minimum supported Node version.
# Local development happens on a newer one, so an incompatibility with Node 18
# would otherwise surface only for a consumer.
ARG NODE_VERSION=18

FROM node:${NODE_VERSION}-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
COPY test ./test

CMD ["npm", "test"]
