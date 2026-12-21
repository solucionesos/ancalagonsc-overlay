use serde::Serialize;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tonic::metadata::MetadataValue;
use tonic::Request;

use crate::audio::CabinAudioEngine;
use crate::config::OverlayConfig;
use crate::gamelog::read_telemetry_passphrase;

pub mod sc_telemetry {
    tonic::include_proto!("sc.game.telemetry.v1");
}

use sc_telemetry::game_telemetry_service_client::GameTelemetryServiceClient;
use sc_telemetry::TelemetryStreamRequest;

#[derive(Debug, Clone, Serialize, Default)]
pub struct TelemetrySnapshot {
    pub connected: bool,
    pub ship_name: String,
    pub manufacturer: String,
    pub speed: f32,
    pub altitude: f32,
    pub heading: f32,
    pub hydrogen_fuel: f32,
    pub quantum_fuel: f32,
    pub shield_pct: f32,
    pub power_on: bool,
    pub engines_on: bool,
    pub gear_down: bool,
    pub is_landed: bool,
    pub coupled: bool,
    pub lights_on: bool,
    pub in_combat: bool,
    pub pilot_seated: bool,
    pub health_pct: f32,
    pub oxygen_pct: f32,
    pub last_error: String,
}

#[derive(Default)]
struct PrevFlags {
    initialized: bool,
    pilot_seated: bool,
    power_on: bool,
    engines_on: bool,
    gear_down: bool,
    is_landed: bool,
    coupled: bool,
    lights_on: bool,
    shield_bucket: u8, // 100, 50, 25, 15
}

pub fn start_telemetry_worker(
    app: AppHandle,
    config: Arc<Mutex<OverlayConfig>>,
    audio: Arc<CabinAudioEngine>,
) {
    tauri::async_runtime::spawn(async move {
        let mut prev = PrevFlags::default();

        loop {
            let (endpoint, manual_key, sc_folder) = {
                config
                    .lock()
                    .map(|c| {
                        (
                            c.telemetry_endpoint.clone(),
                            c.telemetry_key.clone(),
                            c.sc_folder.clone(),
                        )
                    })
                    .unwrap_or_else(|_| {
                        (
                            "http://127.0.0.1:2942".to_string(),
                            String::new(),
                            String::new(),
                        )
                    })
            };

            let key = if !manual_key.trim().is_empty() {
                manual_key
            } else {
                read_telemetry_passphrase(&sc_folder).unwrap_or_default()
            };

            match GameTelemetryServiceClient::connect(endpoint.clone()).await {
                Ok(mut client) => {
                    let mut req = Request::new(TelemetryStreamRequest {});
                    if !key.trim().is_empty() {
                        if let Ok(val) = MetadataValue::try_from(format!("Bearer {}", key.trim())) {
                            req.metadata_mut().insert("authorization", val);
                        }
                    }

                    match client.telemetry_stream(req).await {
                        Ok(resp) => {
                            let mut stream = resp.into_inner();
                            while let Ok(Some(frame)) = stream.message().await {
                                let mut snap = TelemetrySnapshot {
                                    connected: true,
                                    ..Default::default()
                                };

                                if let Some(actor) = frame.actor {
                                    if let Some(v) = actor.vitals {
                                        if let Some(h) = v.health {
                                            snap.health_pct = if h.max > 0.0 {
                                                (h.current / h.max * 100.0).clamp(0.0, 100.0)
                                            } else {
                                                100.0
                                            };
                                        }
                                        if let Some(o) = v.oxygen {
                                            snap.oxygen_pct = if o.max > 0.0 {
                                                (o.current / o.max * 100.0).clamp(0.0, 100.0)
                                            } else {
                                                100.0
                                            };
                                        }
                                    }
                                    if let Some(st) = actor.state {
                                        snap.pilot_seated = !st.seat_name.trim().is_empty();
                                    }
                                }

                                if let Some(ff) = frame.force_feedback {
                                    if ff.gunfire {
                                        snap.in_combat = true;
                                    }
                                }

                                if let Some(vehicle) = frame.vehicle {
                                    if let Some(vs) = vehicle.state {
                                        snap.ship_name = vs.name;
                                        snap.manufacturer = vs.manufacturer;
                                        snap.lights_on = vs.lights_enabled;

                                        if let Some(ann) = vs.annunciators {
                                            if ann.hit || ann.misl {
                                                snap.in_combat = true;
                                            }
                                        }
                                        if let Some(pw) = vs.power {
                                            snap.power_on = pw.powerplants > 0.0;
                                            snap.engines_on = pw.engines > 0.0;
                                            snap.shield_pct = (pw.shield_emitters * 100.0).clamp(0.0, 100.0);
                                        }
                                        if let Some(fl) = vs.flight {
                                            if let Some(fs) = fl.state {
                                                snap.is_landed = fs.is_landed;
                                                snap.gear_down = fs.gear;
                                            }
                                            if let Some(fset) = fl.settings {
                                                if let Some(c) = fset.ifcs_coupled {
                                                    snap.coupled = c.active || c.enabled;
                                                }
                                            }
                                            if let Some(inst) = fl.instruments {
                                                snap.speed = inst.speed;
                                                snap.altitude = inst.altitude;
                                                snap.heading = inst.heading;
                                                snap.hydrogen_fuel = inst.hydrogen_fuel;
                                                snap.quantum_fuel = inst.quantum_fuel;
                                            }
                                        }
                                    }
                                }

                                detect_transitions(&app, &config, &audio, &mut prev, &snap);
                                let _ = app.emit("telemetry:frame", &snap);
                            }
                        }
                        Err(err) => {
                            let snap = TelemetrySnapshot {
                                connected: false,
                                last_error: format!("Stream gRPC no disponible: {}", err.message()),
                                ..Default::default()
                            };
                            let _ = app.emit("telemetry:frame", &snap);
                        }
                    }
                }
                Err(_) => {
                    let snap = TelemetrySnapshot {
                        connected: false,
                        last_error: "Esperando Telemetría gRPC de Star Citizen…".to_string(),
                        ..Default::default()
                    };
                    let _ = app.emit("telemetry:frame", &snap);
                }
            }

            prev.initialized = false;
            tokio::time::sleep(Duration::from_secs(4)).await;
        }
    });
}

fn detect_transitions(
    app: &AppHandle,
    config: &Arc<Mutex<OverlayConfig>>,
    audio: &Arc<CabinAudioEngine>,
    prev: &mut PrevFlags,
    snap: &TelemetrySnapshot,
) {
    if !prev.initialized {
        prev.initialized = true;
        prev.pilot_seated = snap.pilot_seated;
        prev.power_on = snap.power_on;
        prev.engines_on = snap.engines_on;
        prev.gear_down = snap.gear_down;
        prev.is_landed = snap.is_landed;
        prev.coupled = snap.coupled;
        prev.lights_on = snap.lights_on;
        prev.shield_bucket = 100;
        return;
    }

    let fire = |event_id: &str| {
        let _ = app.emit("cabin:event", event_id);
        if let Ok(cfg) = config.lock() {
            if cfg.voice_enabled && !cfg.disabled_events.contains(event_id) {
                let _ = audio.play_event(&cfg.voice_pack, event_id, cfg.master_volume, 4);
            }
        }
    };

    if snap.pilot_seated && !prev.pilot_seated {
        fire("piloto_sentado");
    }
    if snap.power_on != prev.power_on {
        fire(if snap.power_on {
            "energia_principal_en_linea"
        } else {
            "energia_principal_fuera_de_linea"
        });
    }
    if snap.engines_on != prev.engines_on {
        fire(if snap.engines_on {
            "motores_encendidos"
        } else {
            "motores_apagados"
        });
        if snap.engines_on && snap.power_on {
            fire("nave_lista_para_volar");
        }
    }
    if snap.gear_down != prev.gear_down {
        fire(if snap.gear_down {
            "tren_desplegado"
        } else {
            "tren_recogido"
        });
    }
    if snap.is_landed != prev.is_landed {
        fire(if snap.is_landed { "aterrizaje" } else { "despegue" });
    }
    if snap.coupled != prev.coupled {
        fire(if snap.coupled {
            "modo_acoplado"
        } else {
            "modo_desacoplado"
        });
    }
    if snap.lights_on != prev.lights_on {
        fire(if snap.lights_on {
            "luces_encendidas"
        } else {
            "luces_apagadas"
        });
    }

    if snap.power_on && snap.shield_pct > 0.0 {
        if snap.shield_pct <= 15.0 && prev.shield_bucket > 15 {
            prev.shield_bucket = 15;
            fire("escudos_15");
        } else if snap.shield_pct <= 25.0 && prev.shield_bucket > 25 {
            prev.shield_bucket = 25;
            fire("escudos_25");
        } else if snap.shield_pct <= 50.0 && prev.shield_bucket > 50 {
            prev.shield_bucket = 50;
            fire("escudos_50");
        } else if snap.shield_pct >= 75.0 {
            prev.shield_bucket = 100;
        }
    }

    prev.pilot_seated = snap.pilot_seated;
    prev.power_on = snap.power_on;
    prev.engines_on = snap.engines_on;
    prev.gear_down = snap.gear_down;
    prev.is_landed = snap.is_landed;
    prev.coupled = snap.coupled;
    prev.lights_on = snap.lights_on;
}
