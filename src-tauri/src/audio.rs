use rand::seq::SliceRandom;
use rodio::{Decoder, OutputStream, Sink};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufReader;
use std::path::PathBuf;
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};

struct PlayRequest {
    path: PathBuf,
    volume: f32,
    interrupt: bool,
}

pub struct CabinAudioEngine {
    voices_root: PathBuf,
    last_played: Mutex<HashMap<String, Instant>>,
    last_file: Mutex<HashMap<String, PathBuf>>,
    tx: Sender<PlayRequest>,
}

fn should_interrupt_current(event_id: &str) -> bool {
    matches!(
        event_id,
        "escudos_15"
            | "escudos_25"
            | "muerte_pj"
            | "hermano_caido"
            | "motores_encendidos"
            | "motores_apagados"
            | "energia_principal_en_linea"
            | "energia_principal_fuera_de_linea"
            | "luces_encendidas"
            | "luces_apagadas"
            | "tren_desplegado"
            | "tren_recogido"
            | "modo_acoplado"
            | "modo_desacoplado"
    )
}

impl CabinAudioEngine {
    pub fn new(voices_root: PathBuf) -> Self {
        let (tx, rx) = mpsc::channel::<PlayRequest>();

        // Un único hilo y Sink de audio garantiza que JAMÁS se solapen 2 voces al mismo tiempo
        std::thread::spawn(move || {
            let Ok((_stream, handle)) = OutputStream::try_default() else {
                return;
            };
            let Ok(sink) = Sink::try_new(&handle) else {
                return;
            };

            while let Ok(req) = rx.recv() {
                // Si es un toggle rápido (ej. apagar -> encender motores), alerta crítica o prueba manual,
                // detenemos el audio anterior para que suene limpio el estado más reciente.
                if req.interrupt {
                    sink.stop();
                } else if sink.len() >= 2 {
                    // Evita acumular cola larga de mensajes obsoletos
                    continue;
                }

                if let Ok(file) = File::open(&req.path) {
                    if let Ok(source) = Decoder::new(BufReader::new(file)) {
                        sink.set_volume(req.volume);
                        sink.append(source);
                        sink.play();
                    }
                }
            }
        });

        Self {
            voices_root,
            last_played: Mutex::new(HashMap::new()),
            last_file: Mutex::new(HashMap::new()),
            tx,
        }
    }

    pub fn play_event(
        &self,
        pack: &str,
        event_id: &str,
        volume: f32,
        cooldown_secs: u64,
    ) -> Result<bool, String> {
        let now = Instant::now();
        {
            let mut guard = self.last_played.lock().map_err(|e| e.to_string())?;
            if cooldown_secs > 0 {
                if let Some(prev) = guard.get(event_id) {
                    if now.duration_since(*prev) < Duration::from_secs(cooldown_secs) {
                        return Ok(false);
                    }
                }
            }
            guard.insert(event_id.to_string(), now);
        }

        let pack_folder = if pack == "eva_es" { "eva_es" } else { "eva" };
        let dir = self.voices_root.join(pack_folder).join(event_id);
        if !dir.is_dir() {
            return Ok(false);
        }

        let mut clips: Vec<PathBuf> = fs::read_dir(&dir)
            .map_err(|e| e.to_string())?
            .filter_map(|entry| entry.ok().map(|e| e.path()))
            .filter(|p| {
                p.extension()
                    .and_then(|s| s.to_str())
                    .map(|ext| matches!(ext.to_lowercase().as_str(), "mp3" | "ogg"))
                    .unwrap_or(false)
            })
            .collect();

        if clips.is_empty() {
            return Ok(false);
        }

        let chosen = {
            let mut last_guard = self.last_file.lock().map_err(|e| e.to_string())?;
            let prev = last_guard.get(event_id).cloned();
            if clips.len() > 1 {
                if let Some(p) = prev {
                    clips.retain(|c| c != &p);
                }
            }
            let mut rng = rand::thread_rng();
            let picked = clips.choose(&mut rng).cloned().unwrap_or_else(|| clips[0].clone());
            last_guard.insert(event_id.to_string(), picked.clone());
            picked
        };

        let interrupt = cooldown_secs == 0 || should_interrupt_current(event_id);
        let _ = self.tx.send(PlayRequest {
            path: chosen,
            volume: volume.clamp(0.0, 1.0),
            interrupt,
        });

        Ok(true)
    }
}
