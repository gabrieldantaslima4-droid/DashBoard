FROM node:24-slim
ENV NODE_ENV=production TZ=America/Sao_Paulo HOST=0.0.0.0 DADOS_DIR=/app/dados
WORKDIR /app
COPY package.json ./
COPY servidor ./servidor
COPY site ./site
RUN mkdir -p dados
EXPOSE 8090
# O disco da hospedagem pode chegar como root: ajusta o dono e liga o CRM sem privilégios.
CMD ["sh", "-c", "chown -R node:node /app/dados && exec setpriv --reuid=node --regid=node --init-groups node servidor/local.mjs"]
