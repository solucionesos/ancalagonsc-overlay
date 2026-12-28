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
use sc_telemetry::{
    ListTriggerableActionsRequest, TelemetryStreamRequest, TriggerGameActionRequest,
};

/// Dispara una acción nativa del juego mediante la API oficial gRPC `TriggerGameAction`
/// de Star Citizen Alpha 5.0 (`127.0.0.1:2942`) sin robar foco ni mover el cursor.
pub async fn trigger_game_action_grpc(
    endpoint: &str,
    manual_key: &str,
    sc_folder: &str,
    action_name: &str,
    hold_ms: Option<u32>,
) -> Result<(i32, String), String> {
    let ep = if endpoint.trim().is_empty() {
        "http://127.0.0.1:2942".to_string()
    } else if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
        endpoint.trim().to_string()
    } else {
        format!("http://{}", endpoint.trim())
    };

    let token = if !manual_key.trim().is_empty() {
        manual_key.trim().to_string()
    } else {
        read_telemetry_passphrase(sc_folder).unwrap_or_default()
    };

    let mut client = GameTelemetryServiceClient::connect(ep)
        .await
        .map_err(|e| format!("gRPC connect error: {}", e))?;

    let mut req = Request::new(TriggerGameActionRequest {
        action_name: action_name.to_string(),
        hold_ms,
    });
    if !token.is_empty() {
        if let Ok(val) = MetadataValue::try_from(format!("Bearer {}", token)) {
            req.metadata_mut().insert("authorization", val);
        }
    }

    let resp = client
        .trigger_game_action(req)
        .await
        .map_err(|e| format!("TriggerGameAction RPC error: {}", e))?
        .into_inner();

    Ok((resp.status, resp.message))
}

#[allow(dead_code)]
pub async fn list_triggerable_actions_grpc(
    endpoint: &str,
    manual_key: &str,
    sc_folder: &str,
) -> Result<Vec<(String, String, bool)>, String> {
    let ep = if endpoint.trim().is_empty() {
        "http://127.0.0.1:2942".to_string()
    } else if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
        endpoint.trim().to_string()
    } else {
        format!("http://{}", endpoint.trim())
    };
    let token = if !manual_key.trim().is_empty() {
        manual_key.trim().to_string()
    } else {
        read_telemetry_passphrase(sc_folder).unwrap_or_default()
    };
    let mut client = GameTelemetryServiceClient::connect(ep)
        .await
        .map_err(|e| format!("gRPC connect error: {}", e))?;
    let mut req = Request::new(ListTriggerableActionsRequest {});
    if !token.is_empty() {
        if let Ok(val) = MetadataValue::try_from(format!("Bearer {}", token)) {
            req.metadata_mut().insert("authorization", val);
        }
    }
    let resp = client
        .list_triggerable_actions(req)
        .await
        .map_err(|e| format!("ListTriggerableActions RPC error: {}", e))?
        .into_inner();
    Ok(resp
        .actions
        .into_iter()
        .map(|a| (a.action_name, a.category, a.holdable))
        .collect())
}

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
    pub weapons_on: bool,
    pub shields_on: bool,
    pub gear_down: bool,
    pub is_landed: bool,
    pub coupled: bool,
    pub esp_enabled: bool,
    pub gimbals_locked: bool,
    pub weapons_count: u32,
    pub weapons_powered_count: u32,
    pub lights_on: bool,
    pub in_combat: bool,
    pub in_quantum: bool,
    pub pilot_seated: bool,
    pub health_pct: f32,
    pub oxygen_pct: f32,
    pub heart_rate: f32,
    pub hunger_pct: f32,
    pub thirst_pct: f32,
    pub body_temp_c: f32,
    pub external_temp_c: f32,
    pub radiation_rate: f32,
    pub breathable_atmosphere: bool,
    pub uec_balance: Option<i64>,
    pub missile_alert: String, // "none" | "lock" | "incoming"
    pub under_fire: bool,
    pub proximity_warn: bool,
    pub decoy_count: Option<u32>,
    pub noise_count: Option<u32>,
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
    missile_level: u8,      // 0=none, 1=lock, 2=incoming
    cm_low: bool,
    rad_alert: bool,
    thirst_alert: bool,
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
                                hunger_pct: 100.0,
                                thirst_pct: 100.0,
                                body_temp_c: 37.0,
                                external_temp_c: 20.0,
                                breathable_atmosphere: true,
                                shield_pct: 100.0,
                                missile_alert: "none".to_string(),
                                gpws_warning: "none".to_string(),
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
                                                if let Some(hu) = v.hunger {
                                                    if hu.max > 0.0 {
                                                        snap.hunger_pct = (hu.current / hu.max * 100.0).clamp(0.0, 100.0);
                                                    }
                                                }
                                                if let Some(th) = v.thirst {
                                                    if th.max > 0.0 {
                                                        snap.thirst_pct = (th.current / th.max * 100.0).clamp(0.0, 100.0);
                                                    }
                                                }
                                                if let Some(bt) = v.body_temperature {
                                                    if bt.current.is_finite() {
                                                        snap.body_temp_c = bt.current;
                                                    }
                                                }
                                                if v.heart_rate.is_finite() && v.heart_rate > 0.0 {
                                                    snap.heart_rate = v.heart_rate;
                                                }
                                            }
                                            if let Some(env) = actor.environment {
                                                if env.external_temperature.is_finite() {
                                                    snap.external_temp_c = env.external_temperature;
                                                }
                                                if env.ambient_radiation_rate.is_finite() {
                                                    snap.radiation_rate = env.ambient_radiation_rate.max(0.0);
                                                }
                                                snap.breathable_atmosphere = env.breathable_atmosphere;
                                            }
                                            if let Some(st) = actor.state {
                                                // 3 = ACTOR_LOCOMOTION_STATE_SEATED
                                                snap.pilot_seated = st.locomotion == 3 || !st.seat_name.trim().is_empty();
                                                if st.uec_balance > 0 {
                                                    snap.uec_balance = Some(st.uec_balance);
                                                }
                                            }
                                        }

                                        if let Some(wpn) = frame.weapons {
                                            let mut dec: Option<u32> = None;
                                            let mut noi: Option<u32> = None;
                                            for cm in wpn.countermeasures {
                                                match cm.r#type {
                                                    1 => dec = Some(dec.unwrap_or(0) + cm.amount),
                                                    2 => noi = Some(noi.unwrap_or(0) + cm.amount),
                                                    _ => {}
                                                }
                                            }
                                            if dec.is_some() {
                                                snap.decoy_count = dec;
                                            }
                                            if noi.is_some() {
                                                snap.noise_count = noi;
                                            }
                                            if let Some(wset) = wpn.settings {
                                                snap.gimbals_locked = wset.gimbals_locked;
                                            }
                                            snap.weapons_count = wpn.weapons.len() as u32;
                                            snap.weapons_powered_count =
                                                wpn.weapons.iter().filter(|w| w.is_powered).count() as u32;
                                        }

                                        if let Some(ff) = frame.force_feedback {
                                            if ff.gunfire > 0.05 {
                                                snap.in_combat = true;
                                            }
                                        }

                                        let mut shield_alert: u8 = 0;
                                        let mut missile_lvl: u8 = 0;
                                        snap.under_fire = false;
                                        snap.proximity_warn = false;
                                        snap.missile_alert = "none".to_string();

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
                                                    snap.under_fire = ann.hit >= 3;
                                                    snap.proximity_warn = ann.prox >= 3;
                                                    missile_lvl = match ann.misl {
                                                        5 | 6 => 2,
                                                        3 | 4 => 1,
                                                        _ => 0,
                                                    };
                                                    snap.missile_alert = match missile_lvl {
                                                        2 => "incoming".to_string(),
                                                        1 => "lock".to_string(),
                                                        _ => "none".to_string(),
                                                    };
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
                                                    snap.weapons_on = pw.weapons;
                                                    snap.shields_on = pw.shield_generators || pw.shield_emitters;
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
                                                        if let Some(e) = fset.ifcs_esp {
                                                            snap.esp_enabled = e.active || e.enabled;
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
                                            missile_lvl,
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
    missile_lvl: u8,
) {
    let cm_low = snap.pilot_seated
        && snap.vehicle_type == "spaceship"
        && snap.decoy_count.map(|c| c <= 4).unwrap_or(false);
    let rad_alert = snap.radiation_rate > 0.15;
    let thirst_alert = snap.thirst_pct > 0.0 && snap.thirst_pct <= 20.0;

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
        prev.missile_level = missile_lvl;
        prev.cm_low = cm_low;
        prev.rad_alert = rad_alert;
        prev.thirst_alert = thirst_alert;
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
    if missile_lvl > prev.missile_level {
        match missile_lvl {
            2 => fire_event(app, config, audio, "misil_entrante"),
            1 => fire_event(app, config, audio, "misil_bloqueo"),
            _ => {}
        }
    }
    if cm_low && !prev.cm_low {
        fire_event(app, config, audio, "contramedidas_bajas");
    }
    if rad_alert && !prev.rad_alert {
        fire_event(app, config, audio, "radiacion_detectada");
    }
    if thirst_alert && !prev.thirst_alert {
        fire_event(app, config, audio, "hidratacion_baja");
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
    prev.missile_level = missile_lvl;
    prev.cm_low = cm_low;
    prev.rad_alert = rad_alert;
    prev.thirst_alert = thirst_alert;
}
