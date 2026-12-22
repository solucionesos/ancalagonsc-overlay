export interface CabinEventMeta {
  id: string;
  label: string;
  sample: string;
}

export const CABIN_EVENTS: readonly CabinEventMeta[] = [
  { id: 'piloto_sentado', label: 'Piloto en asiento', sample: 'Enlace neural activo.' },
  { id: 'energia_principal_en_linea', label: 'Energía principal en línea', sample: 'Energía principal en línea.' },
  { id: 'energia_principal_fuera_de_linea', label: 'Energía principal apagada', sample: 'Energía fuera de línea.' },
  { id: 'motores_encendidos', label: 'Motores encendidos', sample: 'Propulsores en línea.' },
  { id: 'motores_apagados', label: 'Motores apagados', sample: 'Propulsores apagados.' },
  { id: 'nave_lista_para_volar', label: 'Arca lista para volar', sample: 'Arca lista para el Vacío.' },
  { id: 'tren_desplegado', label: 'Tren desplegado', sample: 'Tren desplegado.' },
  { id: 'tren_recogido', label: 'Tren recogido', sample: 'Tren recogido.' },
  { id: 'despegue', label: 'Despegue confirmado', sample: 'Despegue confirmado.' },
  { id: 'aterrizaje', label: 'Aterrizaje confirmado', sample: 'Aterrizaje confirmado.' },
  { id: 'modo_acoplado', label: 'Modo acoplado', sample: 'Modo acoplado.' },
  { id: 'modo_desacoplado', label: 'Modo desacoplado', sample: 'Modo desacoplado.' },
  { id: 'luces_encendidas', label: 'Luces encendidas', sample: 'Luces encendidas.' },
  { id: 'luces_apagadas', label: 'Luces apagadas', sample: 'Luces apagadas.' },
  { id: 'solicitud_hangar_enviada', label: 'Solicitud de hangar', sample: 'Solicitud de hangar enviada.' },
  { id: 'solicitud_hangar_completada', label: 'Hangar concedido', sample: 'Hangar concedido.' },
  { id: 'cola_hangar', label: 'Cola de hangar', sample: 'En cola de hangar.' },
  { id: 'escudos_50', label: 'Escudos al 50%', sample: 'Escudos al cincuenta.' },
  { id: 'escudos_25', label: 'Escudos al 25%', sample: 'Alerta: escudos al veinticinco.' },
  { id: 'escudos_15', label: 'Escudos al 15% (Crítico)', sample: 'Crítico: escudos al quince.' },
  { id: 'armisticio_entrada', label: 'Entrada a Armisticio', sample: 'Zona de armisticio. Armas selladas.' },
  { id: 'armisticio_salida', label: 'Salida de Armisticio', sample: 'Fuera de armisticio. Armas libres.' },
  { id: 'monitorizado_entrada', label: 'Espacio monitorizado', sample: 'Espacio monitorizado.' },
  { id: 'monitorizado_salida', label: 'Fuera de vigilancia', sample: 'Fuera de vigilancia.' },
  { id: 'muerte_pj', label: 'Disolución en el Vacío', sample: 'Disolución confirmada.' },
  { id: 'hermano_caido', label: 'Alerta Vigilia (Hermano caído)', sample: 'Alerta Vigilia: Hermano caído.' },
];
