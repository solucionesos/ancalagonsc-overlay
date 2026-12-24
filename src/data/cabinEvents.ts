export interface CabinEventMeta {
  id: string;
  label: string;
  sample: string;
  sampleEs: string;
}

export const CABIN_EVENTS: readonly CabinEventMeta[] = [
  { id: 'piloto_sentado', label: 'Piloto en asiento', sample: 'Neural link established.', sampleEs: 'Enlace neural activo.' },
  { id: 'energia_principal_en_linea', label: 'Energía principal en línea', sample: 'Main power online.', sampleEs: 'Energía principal en línea.' },
  { id: 'energia_principal_fuera_de_linea', label: 'Energía principal apagada', sample: 'Main power offline.', sampleEs: 'Energía fuera de línea.' },
  { id: 'motores_encendidos', label: 'Motores encendidos', sample: 'Engines online.', sampleEs: 'Motores en línea.' },
  { id: 'motores_apagados', label: 'Motores apagados', sample: 'Engines offline.', sampleEs: 'Motores fuera de línea.' },
  { id: 'nave_lista_para_volar', label: 'Arca lista para volar', sample: 'Vessel ready for deployment.', sampleEs: 'Arca lista para despliegue.' },
  { id: 'tren_desplegado', label: 'Tren desplegado', sample: 'Landing gear deployed.', sampleEs: 'Tren desplegado.' },
  { id: 'tren_recogido', label: 'Tren recogido', sample: 'Landing gear retracted.', sampleEs: 'Tren recogido.' },
  { id: 'despegue', label: 'Despegue confirmado', sample: 'Liftoff confirmed.', sampleEs: 'Despegue confirmado.' },
  { id: 'aterrizaje', label: 'Aterrizaje confirmado', sample: 'Touchdown confirmed.', sampleEs: 'Aterrizaje confirmado.' },
  { id: 'modo_acoplado', label: 'Modo acoplado', sample: 'Coupled mode active.', sampleEs: 'Modo acoplado activo.' },
  { id: 'modo_desacoplado', label: 'Modo desacoplado', sample: 'Decoupled mode active.', sampleEs: 'Modo desacoplado activo.' },
  { id: 'luces_encendidas', label: 'Luces encendidas', sample: 'Exterior lights online.', sampleEs: 'Luces encendidas.' },
  { id: 'luces_apagadas', label: 'Luces apagadas', sample: 'Exterior lights offline.', sampleEs: 'Luces apagadas.' },
  { id: 'solicitud_hangar_enviada', label: 'Solicitud de hangar', sample: 'Docking request transmitted.', sampleEs: 'Solicitud de hangar enviada.' },
  { id: 'solicitud_hangar_completada', label: 'Hangar concedido', sample: 'Hangar bay assigned.', sampleEs: 'Hangar asignado.' },
  { id: 'cola_hangar', label: 'Cola de hangar', sample: 'Hangar queue active.', sampleEs: 'Cola de hangar activa.' },
  { id: 'escudos_50', label: 'Escudos al 50%', sample: 'Shields at fifty percent.', sampleEs: 'Escudos al cincuenta por ciento.' },
  { id: 'escudos_25', label: 'Escudos al 25%', sample: 'Warning: shields at twenty-five percent.', sampleEs: 'Alerta: escudos al veinticinco por ciento.' },
  { id: 'escudos_15', label: 'Escudos al 15% (Crítico)', sample: 'Critical: shields at fifteen percent.', sampleEs: 'Crítico: escudos al quince por ciento.' },
  { id: 'armisticio_entrada', label: 'Entrada a Armisticio', sample: 'Armistice zone entered. Weapons locked.', sampleEs: 'Zona de armisticio. Armas bloqueadas.' },
  { id: 'armisticio_salida', label: 'Salida de Armisticio', sample: 'Leaving armistice. Weapons free.', sampleEs: 'Fuera de armisticio. Armas libres.' },
  { id: 'monitorizado_entrada', label: 'Espacio monitorizado', sample: 'Monitored space entered.', sampleEs: 'Espacio monitorizado.' },
  { id: 'monitorizado_salida', label: 'Fuera de vigilancia', sample: 'Leaving monitored space.', sampleEs: 'Fuera de vigilancia.' },
  { id: 'muerte_pj', label: 'Disolución en el Vacío', sample: 'Void dissolution confirmed.', sampleEs: 'Disolución en el Vacío confirmada.' },
  { id: 'hermano_caido', label: 'Alerta Vigilia (Hermano caído)', sample: 'Medical alert: Brother down.', sampleEs: 'Alerta médica: Hermano caído.' },
  { id: 'gpws_pull_up', label: 'GPWS: ¡Asciende! (Crítico)', sample: 'Terrain! Pull up!', sampleEs: '¡Terreno! ¡Asciende!' },
  { id: 'gpws_sink_rate', label: 'GPWS: Tasa de descenso', sample: 'Warning: sink rate.', sampleEs: 'Alerta: tasa de descenso.' },
  { id: 'gpws_too_low', label: 'GPWS: Altitud baja', sample: 'Caution: terrain too low.', sampleEs: 'Precaución: terreno muy bajo.' },
  { id: 'ubicacion_registrada', label: 'Coordenadas /showlocation', sample: 'Coordinates locked.', sampleEs: 'Coordenadas fijadas.' },
  { id: 'nav_5km', label: 'Nav: 5 km al destino', sample: 'Five kilometers to destination.', sampleEs: 'Cinco kilómetros al destino.' },
  { id: 'nav_1km', label: 'Nav: 1 km al destino', sample: 'One kilometer to destination. Prepare approach.', sampleEs: 'Un kilómetro al destino. Preparar aproximación.' },
  { id: 'nav_llegada', label: 'Nav: Destino alcanzado', sample: 'Destination reached.', sampleEs: 'Destino alcanzado.' },
  { id: 'nav_recalibrar', label: 'Nav: Recalibrar posición', sample: 'Position stale. Recalibrate coordinates.', sampleEs: 'Posición desactualizada. Recalibrar coordenadas.' },
  { id: 'nav_desvio', label: 'Nav: Fuera de curso', sample: 'Off course. Correct heading.', sampleEs: 'Fuera de curso. Corregir rumbo.' },
];
