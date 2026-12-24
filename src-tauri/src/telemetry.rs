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
    pub vehicle_type: String, // "spaceship" | "ground" | "gravlev" | "boat" | "unknown"
    pub speed: f32,
    pub altitude: f32,
    pub radar_altitude: Option<f32>,
    pub vertical_speed: f32,
    pub heading: f32,
    pub gpws_warning: String, // "none" | "too_low" | "sink_rate" | "pull_up"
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
    pub in_quantum: bool,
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
    shield_alert_level: u8, // 0=nominal, 1=minor(25/50), 2=major(15)
    gpws_level: u8,         // 0=none, 1=too_low, 2=sink_rate, 3=pull_up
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

            // Priorizar la clave real de attributes.xml si existe; usar manual_key como respaldo
            let auto_key = read_telemetry_passphrase(&sc_folder).unwrap_or_default();
            let key = if !auto_key.is_empty() {
                auto_key
            } else {
                manual_key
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
                            let mut snap = TelemetrySnapshot {
                                connected: true,
                                health_pct: 100.0,
                                oxygen_pct: 100.0,
                                shield_pct: 100.0,
                                ..Default::default()
                            };
                            let _ = app.emit("telemetry:frame", &snap);

                            loop {
                                match stream.message().await {
                                    Ok(Some(frame)) => {
                                        snap.connected = true;
                                        snap.last_error.clear();
                                        snap.in_combat = false;
                                        // Ninguna nave en vuelo normal supera ~1,500 m/s; >1,600 m/s incluye Spline QT orbital
                                        snap.in_quantum = snap.speed > 1_600.0;

                                        // Eventos discretos nativos de Star Citizen
                                        if let Some(ev_frame) = frame.events {
                                            for ev in ev_frame.events {
                                                match ev.r#type {
                                                    2 => fire_event(&app, &config, &audio, "muerte_pj"),
                                                    3 => fire_event(&app, &config, &audio, "piloto_sentado"),
                                                    6 => fire_event(&app, &config, &audio, "hermano_caido"),
                                                    _ => {}
                                                }
                                            }
                                        }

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
                                                // 3 = ACTOR_LOCOMOTION_STATE_SEATED
                                                snap.pilot_seated = st.locomotion == 3 || !st.seat_name.trim().is_empty();
                                            }
                                        }

                                        if let Some(ff) = frame.force_feedback {
                                            if ff.gunfire > 0.05 {
                                                snap.in_combat = true;
                                            }
                                        }

                                        let mut shield_alert: u8 = 0;

                                        if let Some(vehicle) = frame.vehicle {
                                            if let Some(vs) = vehicle.state {
                                                snap.ship_name = vs.name;
                                                snap.manufacturer = vs.manufacturer;
                                                snap.vehicle_type = match vs.r#type {
                                                    1 => "spaceship",
                                                    2 => "ground",
                                                    3 => "gravlev",
                                                    4 => "boat",
                                                    _ => "unknown",
                                                }
                                                .to_string();
                                                snap.lights_on = vs.lights_enabled;

                                                if let Some(ann) = vs.annunciators {
                                                    // 3/4 = MINOR, 5/6 = MAJOR
                                                    if ann.hit >= 3 || ann.misl >= 3 {
                                                        snap.in_combat = true;
                                                    }
                                                    shield_alert = match ann.shld {
                                                        5 | 6 => 2,
                                                        3 | 4 => 1,
                                                        _ => 0,
                                                    };
                                                    snap.shield_pct = match ann.shld {
                                                        1 => 100.0,
                                                        2 => 0.0,
                                                        3 | 4 => 35.0,
                                                        5 | 6 => 15.0,
                                                        _ => snap.shield_pct,
                                                    };
                                                }
                                                if let Some(pw) = vs.power {
                                                    snap.power_on = pw.powerplants;
                                                    snap.engines_on = pw.engines;
                                                }
                                                if let Some(fl) = vs.flight {
                                                    if let Some(fs) = fl.state {
                                                        snap.is_landed = fs.is_landed;
                                                        // 2 = DEPLOYING, 3 = DEPLOYED
                                                        snap.gear_down = fs.gear == 2 || fs.gear == 3;
                                                    }
                                                    if let Some(fset) = fl.settings {
                                                        if let Some(c) = fset.ifcs_coupled {
                                                            snap.coupled = c.active || c.enabled;
                                                        }
                                                    }
                                                    if let Some(inst) = fl.instruments {
                                                        snap.speed = inst.speed;
                                                        snap.altitude = inst.altitude;
                                                        snap.radar_altitude = if inst.radar_altitude.is_finite()
                                                            && inst.radar_altitude >= 0.0
                                                            && inst.radar_altitude < 1e9
                                                        {
                                                            Some(inst.radar_altitude)
                                                        } else {
                                                            None
                                                        };
                                                        snap.vertical_speed = if inst.vertical_speed_indicator.is_finite() {
                                                            inst.vertical_speed_indicator
                                                        } else {
                                                            0.0
                                                        };
                                                        snap.heading = inst.heading;
                                                        snap.hydrogen_fuel = inst.hydrogen_fuel;
                                                        snap.quantum_fuel = inst.quantum_fuel;
                                                    }
                                                }
                                            }
                                        }

                                        let gpws_lvl = compute_gpws_level(&snap);
                                        snap.gpws_warning = match gpws_lvl {
                                            3 => "pull_up".to_string(),
                                            2 => "sink_rate".to_string(),
                                            1 => "too_low".to_string(),
                                            _ => "none".to_string(),
                                        };

                                        detect_transitions(
                                            &app,
                                            &config,
                                            &audio,
                                            &mut prev,
                                            &snap,
                                            shield_alert,
                                            gpws_lvl,
                                        );
                                        let _ = app.emit("telemetry:frame", &snap);
                                    }
                                    Ok(None) => break,
                                    Err(err) => {
                                        snap.connected = false;
                                        snap.last_error = format!("Stream interrumpido: {}", err.message());
                                        let _ = app.emit("telemetry:frame", &snap);
                                        break;
                                    }
                                }
                            }
                        }
                        Err(err) => {
                            let snap = TelemetrySnapshot {
                                connected: false,
                                last_error: format!("gRPC auth/stream: {}", err.message()),
                                ..Default::default()
                            };
                            let _ = app.emit("telemetry:frame", &snap);
                        }
                    }
                }
                Err(_) => {
                    let snap = TelemetrySnapshot {
                        connected: false,
                        last_error: "Esperando Telemetría gRPC (127.0.0.1:2942)…".to_string(),
                        ..Default::default()
                    };
                    let _ = app.emit("telemetry:frame", &snap);
                }
            }

            prev.initialized = false;
            tokio::time::sleep(Duration::from_secs(3)).await;
        }
    });
}

fn fire_event(
    app: &AppHandle,
    config: &Arc<Mutex<OverlayConfig>>,
    audio: &Arc<CabinAudioEngine>,
    event_id: &str,
) {
    let _ = app.emit("cabin:event", event_id);
    if let Ok(cfg) = config.lock() {
        if cfg.voice_enabled && !cfg.disabled_events.contains(event_id) {
            let _ = audio.play_event(&cfg.voice_pack, event_id, cfg.master_volume, 3);
        }
    }
}

fn compute_gpws_level(snap: &TelemetrySnapshot) -> u8 {
    if !snap.connected
        || !snap.pilot_seated
        || snap.is_landed
        || snap.vehicle_type == "ground"
        || snap.vehicle_type == "gravlev"
    {
        return 0;
    }
    let Some(radar_alt) = snap.radar_altitude else {
        return 0;
    };
    if radar_alt >= 1500.0 {
        return 0;
    }
    let vs = snap.vertical_speed;
    if vs < -3.0 {
        let tti = radar_alt / (-vs);
        let (pull_s, sink_s, pull_alt, sink_alt) = if snap.gear_down {
            (2.5, 5.0, 400.0, 600.0)
        } else {
            (5.0, 10.0, 800.0, 1200.0)
        };
        if tti <= pull_s && radar_alt < pull_alt {
            return 3; // pull_up
        }
        if tti <= sink_s && radar_alt < sink_alt {
            return 2; // sink_rate
        }
    }
    if !snap.gear_down && radar_alt < 120.0 && snap.speed > 120.0 && radar_alt < snap.speed * 0.85 {
        return 1; // too_low
    }
    0
}

fn detect_transitions(
    app: &AppHandle,
    config: &Arc<Mutex<OverlayConfig>>,
    audio: &Arc<CabinAudioEngine>,
    prev: &mut PrevFlags,
    snap: &TelemetrySnapshot,
    shield_alert: u8,
    gpws_lvl: u8,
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
        prev.shield_alert_level = shield_alert;
        prev.gpws_level = gpws_lvl;
        return;
    }

    if snap.power_on != prev.power_on {
        fire_event(
            app,
            config,
            audio,
            if snap.power_on {
                "energia_principal_en_linea"
            } else {
                "energia_principal_fuera_de_linea"
            },
        );
    }
    if snap.engines_on != prev.engines_on {
        fire_event(
            app,
            config,
            audio,
            if snap.engines_on {
                "motores_encendidos"
            } else {
                "motores_apagados"
            },
        );
    }
    if snap.gear_down != prev.gear_down {
        fire_event(
            app,
            config,
            audio,
            if snap.gear_down {
                "tren_desplegado"
            } else {
                "tren_recogido"
            },
        );
    }
    if snap.is_landed != prev.is_landed {
        fire_event(
            app,
            config,
            audio,
            if snap.is_landed { "aterrizaje" } else { "despegue" },
        );
    }
    if snap.coupled != prev.coupled {
        fire_event(
            app,
            config,
            audio,
            if snap.coupled {
                "modo_acoplado"
            } else {
                "modo_desacoplado"
            },
        );
    }
    if snap.lights_on != prev.lights_on {
        fire_event(
            app,
            config,
            audio,
            if snap.lights_on {
                "luces_encendidas"
            } else {
                "luces_apagadas"
            },
        );
    }
    if shield_alert > prev.shield_alert_level {
        if shield_alert == 2 {
            fire_event(app, config, audio, "escudos_15");
        } else if shield_alert == 1 {
            fire_event(app, config, audio, "escudos_25");
        }
    }
    if gpws_lvl > prev.gpws_level {
        match gpws_lvl {
            3 => fire_event(app, config, audio, "gpws_pull_up"),
            2 => fire_event(app, config, audio, "gpws_sink_rate"),
            1 => fire_event(app, config, audio, "gpws_too_low"),
            _ => {}
        }
    }

    prev.pilot_seated = snap.pilot_seated;
    prev.power_on = snap.power_on;
    prev.engines_on = snap.engines_on;
    prev.gear_down = snap.gear_down;
    prev.is_landed = snap.is_landed;
    prev.coupled = snap.coupled;
    prev.lights_on = snap.lights_on;
    prev.shield_alert_level = shield_alert;
    prev.gpws_level = gpws_lvl;
}
