fn main() {
    tonic_build::configure()
        .build_server(false)
        .compile_protos(
            &[
                "proto/sc/game/telemetry/v1/api.proto",
                "proto/sc/game/telemetry/v1/types.proto",
            ],
            &["proto"],
        )
        .expect("No se pudieron compilar los .proto de Telemetría de Star Citizen");

    tauri_build::build();
}
