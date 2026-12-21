use rand::seq::SliceRandom;
use rodio::{Decoder, OutputStream, Sink};
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::BufReader;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub struct CabinAudioEngine {
    voices_root: PathBuf,
    last_played: Mutex<HashMap<String, Instant>>,
    last_file: Mutex<HashMap<String, PathBuf>>,
}

impl CabinAudioEngine {
    pub fn new(voices_root: PathBuf) -> Self {
        Self {
            voices_root,
            last_played: Mutex::new(HashMap::new()),
            last_file: Mutex::new(HashMap::new()),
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
            if let Some(prev) = guard.get(event_id) {
                if now.duration_since(*prev) < Duration::from_secs(cooldown_secs) {
                    return Ok(false);
                }
            }
            guard.insert(event_id.to_string(), now);
        }

        let dir = self.voices_root.join(pack).join(event_id);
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

        let clamped_vol = volume.clamp(0.0, 1.0);
        std::thread::spawn(move || {
            if let Ok((_stream, handle)) = OutputStream::try_default() {
                if let Ok(sink) = Sink::try_new(&handle) {
                    if let Ok(file) = File::open(&chosen) {
                        if let Ok(source) = Decoder::new(BufReader::new(file)) {
                            sink.set_volume(clamped_vol);
                            sink.append(source);
                            sink.sleep_until_end();
                        }
                    }
                }
            }
        });

        Ok(true)
    }
}
