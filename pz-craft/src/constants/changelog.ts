export interface ChangelogEntry {
  /** Solo versiones mayores o de décima (estructura X.Y.0). Nunca centésimas (X.Y.n con n > 0). */
  version: `${number}.${number}.0`;
  title: string;
  changes: string[];
}

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: '1.7.0',
    title: 'Cuadro completo de habilidades estilo Project Zomboid',
    changes: [
      'Todas las habilidades de Project Zomboid (Build 41/42) organizadas en sus 6 categorías (Pasivas, Agilidad, Combate, Artesanía, Armas de fuego y Supervivencia).',
      'Interfaz fiel estilo PZ con barra de 10 casillas doradas y flechas ▼ / ▲ en cada habilidad para subir o bajar niveles fácilmente.',
    ],
  },
  {
    version: '1.6.0',
    title: 'Objetivos, Stock en Base, Libros de Habilidades y Supervivientes Coop',
    changes: [
      'Nueva pestaña Objetivos: fija recetas o checklists manuales y registra cuánto lleváis recolectado en tiempo real.',
      'Nueva pestaña Base y Libros: gestión rápida de stock en base (reflejado con colores en el Mapa de Ramas) y matriz de volúmenes 1–5 de libros de habilidades.',
      'Nueva pestaña Supervivientes: registra las habilidades (0–10) de tu personaje actual, consulta en solo lectura los personajes actuales y pasados de tu colega Coop, y exige registrar el tiempo de supervivencia al marcar como muerto antes de crear uno nuevo.',
      'Mapa de Ramas mejorado: mini-resumen de materiales base en el inspector, buscador de nodos con auto-centrado, colapso de sub-ramas (+/-), edición directa de inputUses y botón Deshacer (Ctrl+Z).',
    ],
  },
  {
    version: '1.5.0',
    title: 'Creador multi-ingrediente e Inspector lateral',
    changes: [
      'Nuevo creador unificado (+ Nuevo Ítem / Receta) para definir nombre, categoría, usos y múltiples ingredientes a la vez.',
      'Inspector lateral fijo a la derecha del Mapa de Ramas (sin tapar nodos ni cables) con steppers de cantidad/rol, salto directo a ramificar hijos, entrada rápida por Enter y modo "Pegar varios".',
      'Botón "Ajustar" en el mapa, cola secuencial anti-carreras para escrituras rápidas y actualización inmediata de caché PWA.',
    ],
  },
  {
    version: '1.4.0',
    title: 'Múltiples cuadernos Locales y Cooperativos',
    changes: [
      'Soporte para crear, renombrar y eliminar varios cuadernos Locales independientes además de múltiples Cooperativos 24/7.',
      'Selector directo en la cabecera superior para cambiar entre cualquier cuaderno en un clic.',
      'Reorganización de la pestaña Cuadernos y Backup con copias JSON dentro del cuaderno activo.',
    ],
  },
  {
    version: '1.3.0',
    title: 'Ramificación rápida "+" en nodos',
    changes: [
      'Botón "+" directo en el borde derecho de cada nodo del mapa.',
      'Centrado vertical automático de nodos raíz cuando despliegan múltiples ramas salientes.',
    ],
  },
  {
    version: '1.2.0',
    title: 'Borrado y desconexión de ramas',
    changes: [
      'Selección interactiva de cables en el mapa para desconectar una rama concreta sin borrar el objeto.',
      'Opciones para borrar solo una receta o eliminar un nodo completo en cascada limpia.',
    ],
  },
  {
    version: '1.1.0',
    title: 'Mapa de Ramas y categorías estilo Project Zomboid',
    changes: [
      'Categorías de receta estilo PZ (Building, Crafting, Carpentry, Blacksmithing, Pottery, etc.) con colores y filtros.',
      'Vista interactiva Mapa de Ramas con modos "Rama enfocada" y "Red completa", zoom y arrastre.',
    ],
  },
  {
    version: '1.0.0',
    title: 'Lanzamiento inicial desde 0 y sin spoilers',
    changes: [
      'Cuaderno vacío sin datos precargados del juego para evitar spoilers.',
      'Árbol recursivo de recetas con cálculo de lotes, materiales base totales y herramientas únicas.',
      'Documentación de finalidad de Output e Input (usos directos, uso en receta e impacto en cadena) y sincronización Coop 24/7 en Firebase Spark.',
    ],
  },
];
