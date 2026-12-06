const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const DEFAULT_PORT = 3000;
const MAX_AUDIO_UPLOAD_BYTES = 250 * 1024 * 1024;
const MAX_LYRICS_UPLOAD_BYTES = 2 * 1024 * 1024;
const AUDIO_EXT_REGEX = /\.(flac|mp3|wav|m4a|ogg|aac|webm|opus)$/i;
const ALLOWED_AUDIO_EXTS = new Set(['.flac', '.mp3', '.wav', '.m4a', '.ogg', '.aac', '.webm', '.opus']);

const MIME_TO_EXT = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
  'audio/opus': '.opus',
  'audio/webm': '.webm'
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.m4a': 'audio/mp4',
  '.ogg': 'audio/ogg',
  '.webm': 'audio/webm',
  '.aac': 'audio/aac',
  '.opus': 'audio/ogg',
  '.lrc': 'text/plain; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function sanitizePathSegment(value, fallback = 'audio') {
  const cleaned = String(value || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '');
  return cleaned || fallback;
}

function decodeHeaderValue(raw) {
  if (!raw || typeof raw !== 'string') return '';
  try {
    return decodeURIComponent(raw).trim();
  } catch (e) {
    return raw.trim();
  }
}

function isGenericNameOrArtist(val) {
  const s = String(val || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return !s ||
    s === 'artista local' ||
    s === 'artista desconocido' ||
    s === 'desconocido' ||
    s === 'unknown' ||
    s === 'unknown artist' ||
    s === 'album desconocido' ||
    s === 'musica en movil' ||
    s === 'sin titulo' ||
    s === 'untitled' ||
    /^song_\d+/.test(s) ||
    /^audio_\d+/.test(s);
}

function buildSafeUploadFilename({ rawFileName = '', title = '', artist = '', ext = '', contentType = '' } = {}) {
  const cleanRawBase = path.basename(String(rawFileName || '').trim());
  const rawExt = path.extname(cleanRawBase).toLowerCase();
  const explicitExt = ext ? (ext.startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`) : '';
  const mimeExt = MIME_TO_EXT[String(contentType || '').split(';')[0].trim().toLowerCase()] || '';

  let finalExt = '.mp3';
  if (ALLOWED_AUDIO_EXTS.has(rawExt)) finalExt = rawExt;
  else if (ALLOWED_AUDIO_EXTS.has(explicitExt)) finalExt = explicitExt;
  else if (ALLOWED_AUDIO_EXTS.has(mimeExt)) finalExt = mimeExt;

  const rawStem = rawExt ? cleanRawBase.slice(0, -rawExt.length) : cleanRawBase;
  let stem = '';
  if (rawStem && !isGenericNameOrArtist(rawStem) && !/^folder_/i.test(rawStem)) {
    stem = sanitizePathSegment(rawStem, '');
  }
  if (!stem) {
    const cleanTitle = sanitizePathSegment(title, '');
    const cleanArtist = sanitizePathSegment(artist, '');
    if (cleanTitle && cleanArtist && !isGenericNameOrArtist(cleanArtist)) {
      stem = `${cleanTitle} - ${cleanArtist}`;
    } else if (cleanTitle) {
      stem = cleanTitle;
    } else {
      stem = `Cancion_${Date.now()}`;
    }
  }
  if (stem.length > 140) {
    stem = stem.slice(0, 140).trim();
  }
  return `${stem}${finalExt}`;
}

function hashFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return fallback;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch (e) {
    return fallback;
  }
}

function writeJsonAtomic(filePath, data) {
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function resolveInsideDir(baseDir, targetRelative) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetRelative);
  if (resolvedTarget !== resolvedBase && !resolvedTarget.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return resolvedTarget;
}

function findSidecarLyricsFile(songsDir, lyricsDir, audioFileName) {
  if (!audioFileName) return null;
  const safeName = path.basename(audioFileName);
  const stem = safeName.replace(/\.[^/.]+$/, '');
  const candidates = [
    path.join(songsDir, `${stem}.lrc`),
    path.join(songsDir, `${safeName}.lrc`),
    path.join(lyricsDir, `${stem}.lrc`),
    path.join(lyricsDir, `${safeName}.lrc`)
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (e) {}
  }
  return null;
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    'Pragma': 'no-cache',
    'Expires': '0',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(payload));
}

function createSpotiLocalServer(options = {}) {
  const rootDir = path.resolve(options.rootDir || __dirname);
  const songsDir = path.resolve(options.songsDir || path.join(rootDir, 'songs'));
  const lyricsDir = path.resolve(options.lyricsDir || path.join(rootDir, 'lyrics'));
  const metadataFile = path.resolve(options.metadataFile || path.join(rootDir, 'songs-metadata.json'));

  if (!fs.existsSync(songsDir)) {
    fs.mkdirSync(songsDir, { recursive: true });
  }

  return http.createServer((req, res) => {
    // Global CORS Headers for WebViews & Mobile APK
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, HEAD');
    res.setHeader('Access-Control-Allow-Headers', '*');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    const rawUrl = req.url || '/';
    const qIndex = rawUrl.indexOf('?');
    const rawPath = qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl;
    const rawQuery = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '';
    let parsedUrl = '/';
    try {
      parsedUrl = decodeURIComponent(rawPath);
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain' });
      res.end('Bad Request');
      return;
    }
    const searchParams = new URLSearchParams(rawQuery);

    // API endpoint to auto-scan songs folder (with sidecar lyrics & metadata)
    if (req.method === 'GET' && parsedUrl === '/api/songs') {
      fs.readdir(songsDir, (err, files) => {
        if (err) {
          sendJson(res, 500, { error: err.message });
          return;
        }

        const metaRegistry = readJsonSafe(metadataFile, {});
        const audioFiles = files.filter(file => AUDIO_EXT_REGEX.test(file) && !file.endsWith('.part'));
        const songList = audioFiles.map(file => {
          const fullAudioPath = path.join(songsDir, file);
          let stats = null;
          try { stats = fs.statSync(fullAudioPath); } catch (e) {}
          const entry = {
            name: file,
            url: `/songs/${encodeURIComponent(file)}`,
            size: stats ? stats.size : 0,
            mtimeMs: stats ? stats.mtimeMs : 0
          };
          const lrcPath = findSidecarLyricsFile(songsDir, lyricsDir, file);
          if (lrcPath) {
            try {
              const lrcStat = fs.statSync(lrcPath);
              entry.lrcUrl = `/api/lyrics?file=${encodeURIComponent(file)}`;
              entry.lrcUpdatedAt = Math.round(lrcStat.mtimeMs);
            } catch (e) {}
          }
          if (metaRegistry && metaRegistry[file]) {
            entry.meta = metaRegistry[file];
          }
          return entry;
        });

        sendJson(res, 200, songList);
      });
      return;
    }

    // API endpoint to fetch sidecar .lrc lyrics for a song file
    if (req.method === 'GET' && parsedUrl === '/api/lyrics') {
      const requestedFile = searchParams.get('file') || '';
      const lrcPath = findSidecarLyricsFile(songsDir, lyricsDir, requestedFile);
      if (!lrcPath) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Lyrics not found');
        return;
      }
      fs.readFile(lrcPath, 'utf8', (err, content) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Error reading lyrics');
          return;
        }
        res.writeHead(200, {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
        });
        res.end(content);
      });
      return;
    }

    // API endpoint to upload a song binary from mobile device to PC central songs/ folder
    if (req.method === 'POST' && (parsedUrl === '/api/songs/upload' || parsedUrl === '/api/upload-song')) {
      const rawFileName = decodeHeaderValue(req.headers['x-file-name']) || searchParams.get('filename') || '';
      const songTitle = decodeHeaderValue(req.headers['x-song-title']);
      const songArtist = decodeHeaderValue(req.headers['x-song-artist']);
      const songAlbum = decodeHeaderValue(req.headers['x-song-album']);
      const songExt = decodeHeaderValue(req.headers['x-song-ext']);
      const songId = decodeHeaderValue(req.headers['x-song-id']);
      const overwrite = decodeHeaderValue(req.headers['x-overwrite']) === '1';

      const parseOptNum = (raw) => {
        if (!raw) return undefined;
        const n = Number(raw);
        return Number.isFinite(n) ? n : undefined;
      };
      const trimStart = parseOptNum(req.headers['x-trim-start']);
      const trimEnd = parseOptNum(req.headers['x-trim-end']);
      const gainDb = parseOptNum(req.headers['x-gain-db']);
      const rawDuration = parseOptNum(req.headers['x-raw-duration']);
      const trimEnabledRaw = decodeHeaderValue(req.headers['x-trim-enabled']);
      const trimEnabled = trimEnabledRaw === '' ? undefined : (trimEnabledRaw !== '0' && trimEnabledRaw !== 'false');

      const targetBaseName = buildSafeUploadFilename({
        rawFileName,
        title: songTitle,
        artist: songArtist,
        ext: songExt,
        contentType: req.headers['content-type']
      });

      const partPath = path.join(songsDir, `.upload_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.part`);
      const writeStream = fs.createWriteStream(partPath);
      const hash = crypto.createHash('sha256');
      let receivedBytes = 0;
      let aborted = false;

      const cleanupPart = () => {
        try { writeStream.destroy(); } catch (e) {}
        try { if (fs.existsSync(partPath)) fs.unlinkSync(partPath); } catch (e) {}
      };

      req.on('aborted', () => {
        aborted = true;
        cleanupPart();
      });

      req.on('error', () => {
        aborted = true;
        cleanupPart();
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'Upload stream error' });
      });

      writeStream.on('error', (err) => {
        aborted = true;
        cleanupPart();
        if (!res.headersSent) sendJson(res, 500, { ok: false, error: err.message });
      });

      req.on('data', (chunk) => {
        if (aborted) return;
        receivedBytes += chunk.length;
        if (receivedBytes > MAX_AUDIO_UPLOAD_BYTES) {
          aborted = true;
          cleanupPart();
          if (!res.headersSent) sendJson(res, 413, { ok: false, error: 'File exceeds 250 MB limit' });
          req.destroy();
          return;
        }
        hash.update(chunk);
        if (!writeStream.write(chunk)) {
          req.pause();
          writeStream.once('drain', () => {
            if (!aborted) req.resume();
          });
        }
      });

      req.on('end', () => {
        if (aborted) return;
        writeStream.end(async () => {
          if (aborted) return;
          if (receivedBytes <= 0) {
            cleanupPart();
            sendJson(res, 400, { ok: false, error: 'Empty audio payload' });
            return;
          }

          try {
            const uploadedHash = hash.digest('hex');
            const existingFiles = fs.readdirSync(songsDir).filter(f => AUDIO_EXT_REGEX.test(f) && !f.endsWith('.part'));

            // Deduplicate by exact file size + SHA-256 against songs already in songs/
            let matchedExisting = null;
            for (const existing of existingFiles) {
              const candidatePath = path.join(songsDir, existing);
              let st = null;
              try { st = fs.statSync(candidatePath); } catch (e) {}
              if (st && st.isFile() && st.size === receivedBytes) {
                const existingHash = await hashFileSha256(candidatePath);
                if (existingHash === uploadedHash) {
                  matchedExisting = existing;
                  break;
                }
              }
            }

            const saveMetaEntry = (fileNameKey) => {
              if (!songTitle && !songArtist && !songAlbum && trimStart === undefined && trimEnd === undefined && gainDb === undefined && rawDuration === undefined) {
                return;
              }
              const registry = readJsonSafe(metadataFile, {});
              const prev = registry[fileNameKey] || {};
              registry[fileNameKey] = {
                ...prev,
                ...(songId ? { mobileId: songId } : {}),
                ...(songTitle ? { title: songTitle } : {}),
                ...(songArtist ? { artist: songArtist } : {}),
                ...(songAlbum ? { album: songAlbum } : {}),
                ...(trimStart !== undefined ? { trimStart } : {}),
                ...(trimEnd !== undefined ? { trimEnd } : {}),
                ...(trimEnabled !== undefined ? { trimEnabled } : {}),
                ...(gainDb !== undefined ? { gainDb } : {}),
                ...(rawDuration !== undefined ? { rawDuration } : {}),
                sha256: uploadedHash,
                size: receivedBytes,
                updatedAt: new Date().toISOString()
              };
              writeJsonAtomic(metadataFile, registry);
            };

            if (matchedExisting) {
              cleanupPart();
              saveMetaEntry(matchedExisting);
              sendJson(res, 200, {
                ok: true,
                alreadyExists: true,
                name: matchedExisting,
                url: `/songs/${encodeURIComponent(matchedExisting)}`,
                size: receivedBytes,
                sha256: uploadedHash
              });
              return;
            }

            let finalFileName = targetBaseName;
            let finalPath = path.join(songsDir, finalFileName);
            if (!overwrite && fs.existsSync(finalPath)) {
              const extPart = path.extname(targetBaseName);
              const stemPart = targetBaseName.slice(0, -extPart.length);
              let counter = 2;
              while (fs.existsSync(finalPath)) {
                finalFileName = `${stemPart} (${counter})${extPart}`;
                finalPath = path.join(songsDir, finalFileName);
                counter++;
              }
            }

            fs.renameSync(partPath, finalPath);
            saveMetaEntry(finalFileName);

            sendJson(res, 200, {
              ok: true,
              alreadyExists: false,
              name: finalFileName,
              url: `/songs/${encodeURIComponent(finalFileName)}`,
              size: receivedBytes,
              sha256: uploadedHash
            });
          } catch (err) {
            cleanupPart();
            sendJson(res, 500, { ok: false, error: err.message });
          }
        });
      });
      return;
    }

    // API endpoint to upload/save a .lrc lyrics file alongside the song in songs/
    if (req.method === 'POST' && (parsedUrl === '/api/lyrics/upload' || parsedUrl === '/api/upload-lyrics')) {
      const chunks = [];
      let total = 0;
      let tooBig = false;
      req.on('data', (chunk) => {
        total += chunk.length;
        if (total > MAX_LYRICS_UPLOAD_BYTES) {
          tooBig = true;
          sendJson(res, 413, { ok: false, error: 'Lyrics payload too large' });
          req.destroy();
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (tooBig) return;
        try {
          const rawBody = Buffer.concat(chunks).toString('utf8');
          let songFileName = decodeHeaderValue(req.headers['x-file-name']) || searchParams.get('file') || '';
          let lrcContent = '';
          const ctype = String(req.headers['content-type'] || '').toLowerCase();
          if (ctype.includes('application/json') || rawBody.trim().startsWith('{')) {
            const body = JSON.parse(rawBody);
            songFileName = body.songFileName || songFileName;
            lrcContent = typeof body.lrcContent === 'string' ? body.lrcContent : '';
          } else {
            lrcContent = rawBody;
          }

          if (!songFileName || !lrcContent.trim()) {
            sendJson(res, 400, { ok: false, error: 'Missing songFileName or lrcContent' });
            return;
          }

          const safeAudioName = path.basename(songFileName);
          const stem = sanitizePathSegment(safeAudioName.replace(/\.[^/.]+$/, ''), 'lyrics');
          const lrcFileName = `${stem}.lrc`;
          const targetLrcPath = resolveInsideDir(songsDir, lrcFileName);
          if (!targetLrcPath) {
            sendJson(res, 400, { ok: false, error: 'Invalid lyrics target path' });
            return;
          }

          const tmpLrcPath = `${targetLrcPath}.${process.pid}.${Date.now()}.tmp`;
          fs.writeFileSync(tmpLrcPath, lrcContent, 'utf8');
          fs.renameSync(tmpLrcPath, targetLrcPath);

          sendJson(res, 200, {
            ok: true,
            name: lrcFileName,
            lrcUrl: `/api/lyrics?file=${encodeURIComponent(safeAudioName)}`
          });
        } catch (err) {
          sendJson(res, 500, { ok: false, error: err.message });
        }
      });
      return;
    }

    // API endpoint for version check
    if (req.method === 'GET' && parsedUrl === '/api/version') {
      let currentVer = '1.8.7';
      try {
        const vData = JSON.parse(fs.readFileSync(path.join(rootDir, 'app-version.json'), 'utf8'));
        if (vData && vData.version) currentVer = vData.version;
      } catch (e) {}
      sendJson(res, 200, {
        version: currentVer,
        fileName: `SpotiLocal_v${currentVer}.apk`,
        downloadUrl: `/SpotiLocal_v${currentVer}.apk`,
        timestamp: Date.now(),
        updateTime: new Date().toISOString()
      });
      return;
    }

    // Serve APK with versioned filename (Supports SpotiPirata and SpotiLocal)
    if (parsedUrl === '/SpotiPirata.apk' || parsedUrl.match(/^\/SpotiPirata_v[\d.]+\.apk$/) || parsedUrl === '/SpotiLocal.apk' || parsedUrl.match(/^\/SpotiLocal_v[\d.]+\.apk$/)) {
      const reqFileName = path.basename(parsedUrl);
      let apkPath = path.join(rootDir, reqFileName);
      if (!fs.existsSync(apkPath)) {
        const versionCandidate = path.join(rootDir, 'versions', reqFileName);
        if (fs.existsSync(versionCandidate)) {
          apkPath = versionCandidate;
        } else if (reqFileName.startsWith('SpotiPirata')) {
          apkPath = path.join(rootDir, 'versions', 'SpotiPirata_alias_v1.5.1.apk');
        } else {
          apkPath = path.join(rootDir, 'SpotiLocal.apk');
        }
      }
      fs.stat(apkPath, (err, stats) => {
        if (err || !stats.isFile()) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('APK not found');
          return;
        }
        const outName = reqFileName === 'SpotiPirata.apk' ? 'SpotiPirata_v1.6.apk' : reqFileName;
        res.writeHead(200, {
          'Content-Type': 'application/vnd.android.package-archive',
          'Content-Length': stats.size,
          'Content-Disposition': `attachment; filename="${outName}"`,
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0'
        });
        fs.createReadStream(apkPath).pipe(res);
      });
      return;
    }

    // Static files & /songs/* streaming (strictly confined inside rootDir / songsDir)
    let filePath = null;
    if (parsedUrl.startsWith('/songs/')) {
      const relSong = parsedUrl.slice('/songs/'.length);
      filePath = resolveInsideDir(songsDir, relSong);
    } else {
      const relStatic = parsedUrl === '/' ? 'index.html' : parsedUrl.replace(/^\/+/, '');
      filePath = resolveInsideDir(rootDir, relStatic);
    }

    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stats) => {
      if (err || !stats.isFile()) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('404 Not Found');
        return;
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const fileSize = stats.size;
      const range = req.headers.range;

      // HTTP Range Request Handling (206 Partial Content) for FLAC & Audio Streaming
      if (range) {
        const parts = range.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
        if (isNaN(start) || isNaN(end) || start > end || start < 0 || end >= fileSize) {
          res.writeHead(416, { 'Content-Range': `bytes */${fileSize}` });
          res.end();
          return;
        }
        const chunkSize = (end - start) + 1;

        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunkSize,
          'Content-Type': contentType,
          'Access-Control-Allow-Origin': '*'
        });

        fs.createReadStream(filePath, { start, end }).pipe(res);
      } else {
        res.writeHead(200, {
          'Content-Length': fileSize,
          'Content-Type': contentType,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache',
          'Access-Control-Allow-Origin': '*'
        });

        fs.createReadStream(filePath).pipe(res);
      }
    });
  });
}

function getLocalIps() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips.length > 0 ? ips : ['127.0.0.1'];
}

if (require.main === module) {
  const server = createSpotiLocalServer();
  const localIps = getLocalIps();
  server.listen(DEFAULT_PORT, '0.0.0.0', () => {
    console.log('\n==================================================');
    console.log('🎵 SpotiLocal Server en ejecución con soporte HTTP Range & Subida Bidireccional!');
    console.log('==================================================');
    console.log(`💻 Desde este ordenador:   http://localhost:${DEFAULT_PORT}`);
    localIps.forEach(ip => {
      console.log(`📱 Desde tu teléfono móvil: http://${ip}:${DEFAULT_PORT}`);
    });
    console.log('==================================================\n');
  });
}

module.exports = {
  createSpotiLocalServer,
  buildSafeUploadFilename,
  hashFileSha256,
  sanitizePathSegment
};
