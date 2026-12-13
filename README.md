# YouTube para MP4

## Requisitos
- Node.js 18+
- yt-dlp (https://github.com/yt-dlp/yt-dlp) — no PATH
- ffmpeg (https://ffmpeg.org) — no PATH

Instalação rápida:
- Windows: `winget install yt-dlp.yt-dlp Gyan.FFmpeg`
- macOS: `brew install yt-dlp ffmpeg`
- Linux: `sudo apt install ffmpeg && pip install -U yt-dlp`

## Rodar
```
npm install
npm start
```
Abra http://localhost:3000

## Como funciona
- `GET /api/info?url=` → título, miniatura, duração e qualidades
- `GET /api/download?url=&quality=` → converte para MP4 e envia o arquivo

## Configurações (server.js)
`MAX_CONCURRENT`, `MAX_DURATION`, `QUALITIES`, rate limit (10 req/min por IP).

## Observação
Mantenha o yt-dlp atualizado (`yt-dlp -U`): o YouTube muda com frequência.
Baixar vídeos pode violar os Termos de Serviço do YouTube e direitos autorais;
use apenas com conteúdo seu, livre ou com permissão.

## Deploy no Render
1. Suba o projeto para um repositório no GitHub.
2. Render > New > Web Service > conecte o repositório.
3. Runtime: Docker (o Dockerfile instala ffmpeg e yt-dlp). Plano: Free.
4. Create Web Service e aguarde o build.
