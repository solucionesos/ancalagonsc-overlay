export interface CabinEventMeta {
  id: string;
  label: string;
  sample: string;
}

export const CABIN_EVENTS: readonly CabinEventMeta[] = [
  { id: 'piloto_sentado', label: 'Piloto en asiento', sample: 'El trono de mando responde. Que el Vacío guíe tu pulso.' },
  { id: 'energia_principal_en_linea', label: 'Energía principal en línea', sample: 'Núcleo despierto. Los sistemas beben de la oscuridad.' },
  { id: 'energia_principal_fuera_de_linea', label: 'Energía principal apagada', sample: 'Sistemas en silencio. El Arca descansa.' },
  { id: 'motores_encendidos', label: 'Motores encendidos', sample: 'Propulsores encendidos. Lista para quebrar el horizonte.' },
  { id: 'motores_apagados', label: 'Motores apagados', sample: 'Propulsores apagados. Silencio en los conductos.' },
  { id: 'nave_lista_para_volar', label: 'Arca lista para volar', sample: 'Todos los sellos verificados. El Arca está lista para el Vacío.' },
  { id: 'tren_desplegado', label: 'Tren desplegado', sample: 'Tren de aterrizaje desplegado.' },
  { id: 'tren_recogido', label: 'Tren recogido', sample: 'Tren recogido. Suelta la tierra.' },
  { id: 'despegue', label: 'Despegue confirmado', sample: 'Ascenso confirmado. Abandonamos la superficie.' },
  { id: 'aterrizaje', label: 'Aterrizaje confirmado', sample: 'Contacto en plataforma. El Arca ha descendido.' },
  { id: 'modo_acoplado', label: 'Modo acoplado', sample: 'Vuelo acoplado. Control estabilizado.' },
  { id: 'modo_desacoplado', label: 'Modo desacoplado', sample: 'Vuelo desacoplado. Cabalga la entropía.' },
  { id: 'luces_encendidas', label: 'Luces encendidas', sample: 'Focos proyectados sobre la penumbra.' },
  { id: 'luces_apagadas', label: 'Luces apagadas', sample: 'Luces extintas. Regresamos a la sombra.' },
  { id: 'solicitud_hangar_enviada', label: 'Solicitud de hangar', sample: 'Llamado enviado al control de plataforma.' },
  { id: 'solicitud_hangar_completada', label: 'Hangar concedido', sample: 'Puertas del hangar concedidas. Procede al descenso.' },
  { id: 'cola_hangar', label: 'Cola de hangar', sample: 'Espera en turno de hangar. Mantén la calma en el umbral.' },
  { id: 'escudos_50', label: 'Escudos al 50%', sample: 'Escudos a la mitad. La presión aumenta.' },
  { id: 'escudos_25', label: 'Escudos al 25%', sample: 'Alerta: escudos al veinticinco por ciento. El blindaje queda expuesto.' },
  { id: 'escudos_15', label: 'Escudos al 15% (Crítico)', sample: 'Crítico: escudos en fallo inminente. Maniobra evasiva.' },
  { id: 'armisticio_entrada', label: 'Entrada a Armisticio', sample: 'Entrando en zona de armisticio. Armas selladas.' },
  { id: 'armisticio_salida', label: 'Salida de Armisticio', sample: 'Abandonas el armisticio. El orden ya no finge protegerte.' },
  { id: 'monitorizado_entrada', label: 'Espacio monitorizado', sample: 'Sector vigilado por los Custodios del Orden.' },
  { id: 'monitorizado_salida', label: 'Fuera de vigilancia', sample: 'Fuera de vigilancia. El espacio es nuestro.' },
  { id: 'muerte_pj', label: 'Disolución en el Vacío', sample: 'Disolución en el Vacío confirmada. La ceniza recuerda tu nombre.' },
  { id: 'hermano_caido', label: 'Alerta Vigilia (Hermano caído)', sample: 'Un Hermano roza la Disolución. Vigilia de la Sangre Viva, responde.' },
];
