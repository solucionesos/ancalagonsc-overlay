#!/usr/bin/env node
/**
 * Generador reproducible de packs de voces Ancalagon Fleet con ElevenLabs.
 *
 * Uso:
 *   ELEVENLABS_API_KEY="sk_..." npm run voices:catalog
 *   ELEVENLABS_API_KEY="sk_..." npm run voices:generate
 *   ELEVENLABS_API_KEY="sk_..." node tools/generate-voices.mjs --pack=masculina --voice-id=XXXX
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function applyEvaFx(filePath) {
  const tmpOut = `${filePath}.eva.mp3`;
  // Filtro sutil estilo NOD EVA: banda de intercomunicador táctico + leve modulación metálica limpia
  const filter =
    'highpass=f=210,lowpass=f=5200,acompressor=threshold=-16dB:ratio=3.5:attack=5:release=60,chorus=0.75:0.85:16:0.12:0.25:1.1,volume=1.15';
  execFileSync(
    'ffmpeg',
    ['-y', '-i', filePath, '-af', filter, '-codec:a', 'libmp3lame', '-b:a', '128k', tmpOut],
    { stdio: 'ignore' },
  );
  fs.renameSync(tmpOut, filePath);
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRIPT_PATH = path.join(ROOT, 'tools', 'voices-script.json');
const OUT_ROOT = path.join(ROOT, 'src-tauri', 'resources', 'voices');
const CACHE_PATH = path.join(OUT_ROOT, '.voices-cache.json');

const API_KEY = process.env.ELEVENLABS_API_KEY || '';
const args = process.argv.slice(2);
const listCatalogOnly = args.includes('--list-catalog');
const packArg = args.find((a) => a.startsWith('--pack='))?.split('=')[1];
const voiceIdOverride = args.find((a) => a.startsWith('--voice-id='))?.split('=')[1];

async function elevenFetch(endpoint, init = {}) {
  const res = await fetch(`https://api.elevenlabs.io/v1${endpoint}`, {
    ...init,
    headers: {
      'xi-api-key': API_KEY,
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`ElevenLabs ${endpoint} -> HTTP ${res.status}: ${body.slice(0, 240)}`);
  }
  return res;
}

async function resolveVoiceId(profileKey, profileCfg, accountVoices) {
  if (voiceIdOverride) return voiceIdOverride;
  const envKey = `ELEVENLABS_VOICE_${profileKey.toUpperCase()}`;
  if (process.env[envKey]) return process.env[envKey];

  for (const preferred of profileCfg.preferred_catalog_names || []) {
    const found = accountVoices.find((v) =>
      String(v.name || '').toLowerCase().includes(preferred.toLowerCase()),
    );
    if (found?.voice_id) {
      return found.voice_id;
    }
  }
  return profileCfg.fallback_voice_id;
}

async function main() {
  if (!API_KEY) {
    console.error('Falta ELEVENLABS_API_KEY en el entorno.');
    console.error('Ejemplo PowerShell: $env:ELEVENLABS_API_KEY="sk_..."; npm run voices:generate');
    process.exit(1);
  }

  const manifest = JSON.parse(fs.readFileSync(SCRIPT_PATH, 'utf8'));
  let accountVoices = [];
  try {
    const voicesRes = await elevenFetch('/voices');
    const voicesJson = await voicesRes.json();
    accountVoices = voicesJson.voices || [];
  } catch (err) {
    if (listCatalogOnly) {
      throw err;
    }
    console.warn(`[Aviso] Sin permiso voices_read en la API key; usando voice_id preconfigurados (${err.message.slice(0, 90)})`);
  }

  if (listCatalogOnly) {
    console.log('\n=== Voces disponibles en tu cuenta ElevenLabs ===');
    for (const v of accountVoices) {
      console.log(`- ${v.name} | id=${v.voice_id} | labels=${JSON.stringify(v.labels || {})}`);
    }
    try {
      const sharedRes = await elevenFetch('/shared-voices?language=es&page_size=15');
      const shared = await sharedRes.json();
      console.log('\n=== Voces recomendadas en español (Biblioteca ElevenLabs) ===');
      for (const v of shared.voices || []) {
        console.log(`- ${v.name} (${v.gender || '?'}, ${v.accent || 'es'}) | id=${v.voice_id} | ${v.description?.slice(0, 70) || ''}`);
      }
    } catch {
      console.log('(No se pudo consultar /shared-voices con esta clave)');
    }
    return;
  }

  fs.mkdirSync(OUT_ROOT, { recursive: true });
  let cache = {};
  if (fs.existsSync(CACHE_PATH)) {
    try {
      cache = JSON.parse(fs.readFileSync(CACHE_PATH, 'utf8'));
    } catch {
      cache = {};
    }
  }

  const ffmpegAvailable = hasFfmpeg();
  if (ffmpegAvailable) {
    console.log('[Audio FX] ffmpeg detectado: se aplicará filtro táctico NOD EVA al perfil con eva_fx=true.');
  }

  const targetPacks = packArg ? [packArg] : Object.keys(manifest.profiles);
  let generated = 0;
  let skipped = 0;

  for (const pack of targetPacks) {
    const profileCfg = manifest.profiles[pack];
    if (!profileCfg) {
      throw new Error(`Perfil desconocido: ${pack}`);
    }
    const voiceId = await resolveVoiceId(pack, profileCfg, accountVoices);
    console.log(`\n[Pack: ${pack} — ${profileCfg.title}] usando voice_id=${voiceId}`);

    for (const [eventId, lines] of Object.entries(manifest.events)) {
      const eventDir = path.join(OUT_ROOT, pack, eventId);
      fs.mkdirSync(eventDir, { recursive: true });

      for (let i = 0; i < lines.length; i += 1) {
        const text = lines[i];
        const fileName = `${eventId}_${String(i + 1).padStart(2, '0')}.mp3`;
        const filePath = path.join(eventDir, fileName);
        const relKey = `${pack}/${eventId}/${fileName}`;
        const hash = crypto
          .createHash('sha256')
          .update(
            JSON.stringify({
              voiceId,
              model: manifest.model_id,
              text,
              settings: profileCfg.voice_settings,
              eva_fx: Boolean(profileCfg.eva_fx && ffmpegAvailable),
            }),
          )
          .digest('hex');

        if (cache[relKey] === hash && fs.existsSync(filePath)) {
          skipped += 1;
          continue;
        }

        console.log(`  Generando ${relKey}…`);
        const audioRes = await elevenFetch(`/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
          body: JSON.stringify({
            text,
            model_id: manifest.model_id,
            voice_settings: profileCfg.voice_settings,
          }),
        });

        const buf = Buffer.from(await audioRes.arrayBuffer());
        fs.writeFileSync(filePath, buf);
        if (profileCfg.eva_fx && ffmpegAvailable) {
          applyEvaFx(filePath);
        }
        cache[relKey] = hash;
        generated += 1;
        fs.writeFileSync(CACHE_PATH, JSON.stringify(cache, null, 2));
      }
    }
  }

  console.log(`\nListo. Clips generados: ${generated} | Reutilizados desde caché: ${skipped}`);
}

main().catch((err) => {
  console.error('[Error]', err.message);
  process.exit(1);
});
