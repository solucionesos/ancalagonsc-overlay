export interface CabinEventMeta {
  id: string;
  label: string;
  sample: string;
}

export const CABIN_EVENTS: readonly CabinEventMeta[] = [
  { id: 'piloto_sentado', label: 'Piloto en asiento', sample: 'Neural link established.' },
  { id: 'energia_principal_en_linea', label: 'Energía principal en línea', sample: 'Main power online.' },
  { id: 'energia_principal_fuera_de_linea', label: 'Energía principal apagada', sample: 'Main power offline.' },
  { id: 'motores_encendidos', label: 'Motores encendidos', sample: 'Engines online.' },
  { id: 'motores_apagados', label: 'Motores apagados', sample: 'Engines offline.' },
  { id: 'nave_lista_para_volar', label: 'Arca lista para volar', sample: 'Vessel ready for deployment.' },
  { id: 'tren_desplegado', label: 'Tren desplegado', sample: 'Landing gear deployed.' },
  { id: 'tren_recogido', label: 'Tren recogido', sample: 'Landing gear retracted.' },
  { id: 'despegue', label: 'Despegue confirmado', sample: 'Liftoff confirmed.' },
  { id: 'aterrizaje', label: 'Aterrizaje confirmado', sample: 'Touchdown confirmed.' },
  { id: 'modo_acoplado', label: 'Modo acoplado', sample: 'Coupled mode active.' },
  { id: 'modo_desacoplado', label: 'Modo desacoplado', sample: 'Decoupled mode active.' },
  { id: 'luces_encendidas', label: 'Luces encendidas', sample: 'Exterior lights online.' },
  { id: 'luces_apagadas', label: 'Luces apagadas', sample: 'Exterior lights offline.' },
  { id: 'solicitud_hangar_enviada', label: 'Solicitud de hangar', sample: 'Docking request transmitted.' },
  { id: 'solicitud_hangar_completada', label: 'Hangar concedido', sample: 'Hangar bay assigned.' },
  { id: 'cola_hangar', label: 'Cola de hangar', sample: 'Hangar queue active.' },
  { id: 'escudos_50', label: 'Escudos al 50%', sample: 'Shields at fifty percent.' },
  { id: 'escudos_25', label: 'Escudos al 25%', sample: 'Warning: shields at twenty-five percent.' },
  { id: 'escudos_15', label: 'Escudos al 15% (Crítico)', sample: 'Critical: shields at fifteen percent.' },
  { id: 'armisticio_entrada', label: 'Entrada a Armisticio', sample: 'Armistice zone entered. Weapons locked.' },
  { id: 'armisticio_salida', label: 'Salida de Armisticio', sample: 'Leaving armistice. Weapons free.' },
  { id: 'monitorizado_entrada', label: 'Espacio monitorizado', sample: 'Monitored space entered.' },
  { id: 'monitorizado_salida', label: 'Fuera de vigilancia', sample: 'Leaving monitored space.' },
  { id: 'muerte_pj', label: 'Disolución en el Vacío', sample: 'Void dissolution confirmed.' },
  { id: 'hermano_caido', label: 'Alerta Vigilia (Hermano caído)', sample: 'Medical alert: Brother down.' },
  { id: 'gpws_pull_up', label: 'GPWS — Pull Up (Impacto inminente)', sample: 'Terrain! Pull up!' },
  { id: 'gpws_sink_rate', label: 'GPWS — Sink Rate (Descenso rápido)', sample: 'Warning: sink rate.' },
  { id: 'gpws_too_low', label: 'GPWS — Too Low (Altitud crítica)', sample: 'Caution: terrain too low.' },
  { id: 'ubicacion_registrada', label: 'Ubicación /showlocation registrada', sample: 'Coordinates locked.' },
];
