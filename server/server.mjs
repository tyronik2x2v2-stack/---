// Мини-Фронт — свой сервер: раздача файлов игры + сигнальный сервер PeerJS на одном порту.
//
// Зачем свой сервер: раньше матчмейкинг («По сети») зависел от бесплатного облака
// 0.peerjs.com. Теперь владелец может поднять этот сервер, вставить его адрес в
// панель владельца (Dashboard → «Сервер», кнопка «ВСЕМ ИГРОКАМ») — и вся игра
// начнёт ходить через него: moderation.json разнесёт адрес всем игрокам.
//
// Сервер только сигналит (знакомит браузеры) и раздаёт статику. Сама игра —
// WebRTC напрямую между игроками + публичные STUN/TURN, уже прописанные в игре.
//
// Запуск:  npm install && npm start        (порт: PORT, по умолчанию 9000)
// Адрес для dashboard:  ws://<твой-домен>:9000/mfpeer   (если игра по HTTPS — нужен wss://, см. README.md)
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ExpressPeerServer } from 'peer';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 9000);
const HOST = process.env.HOST || '0.0.0.0';
const PEER_PATH = (process.env.MF_PEER_PATH || '/mfpeer').replace(/\/+$/, '') || '/mfpeer';
const STATIC_DIR = process.env.MF_STATIC_DIR || path.resolve(here, '..');
const started = Date.now();

const app = express();
app.disable('x-powered-by');

// Проверка живости: открой http://твой-домен:9000/health — должен быть {"ok":true,...}
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    name: 'Мини-Фронт · свой сервер',
    v: '0.60.0',
    peerPath: PEER_PATH,
    uptimeSec: Math.round((Date.now() - started) / 1000),
  });
});

const server = http.createServer(app);

// Сигнальный сервер PeerJS. Клиент игры ходит на ws://хост:порт/mfpeer/peerjs?...
app.use(PEER_PATH, ExpressPeerServer(server, { path: '/' }));

// Раздача файлов игры (корень репозитория). HTML — без кэша, чтобы обновления долетали сразу.
app.use(express.static(STATIC_DIR, {
  index: 'index.html',
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
  },
}));

app.use((req, res) => res.status(404).send('Мини-Фронт: такого адреса нет. Игра — на корневом адресе сервера.'));

server.on('error', (e) => {
  console.error('Сервер не стартовал:', e.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log('Мини-Фронт · свой сервер запущен');
  console.log('  Игра:      http://' + HOST + ':' + PORT + '/');
  console.log('  Проверка:  http://' + HOST + ':' + PORT + '/health');
  console.log('  Сигналинг: ws://<твой-домен>:' + PORT + PEER_PATH + '   <- этот адрес вставить в Dashboard игры');
  console.log('  HTTPS-игре нужен wss:// — поставь прокси с TLS (Caddy/nginx), см. server/README.md');
});
