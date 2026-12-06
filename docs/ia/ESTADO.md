# ESTADO DEL PROYECTO: Apps (Aplicaciones Web y Móviles)

**Última actualización:** 06/12/2026
**Responsable:** MaikikiaM / Antigravity AI

## 1. Misión y Alcance
Monorrepo de aplicaciones autónomas para Android y Web, orientadas al rendimiento local, herramientas de referencia y sincronización cooperativa en la nube.

## 2. Aplicaciones y Componentes
- `pz-craft/`: Cuaderno de recetas recursivas desde cero y sin spoilers (Project Zomboid / genérico), con categorías estilo PZ, **Mapa de Ramas** (stock reflejado en nodos, buscador con auto-centrado, colapso +/-, resumen en inspector, edición directa de `inputUses` y Deshacer), **Objetivos** compartidos, **Base y Libros** (stock y volúmenes 1–5 de habilidades), **Supervivientes** (habilidades Coop 0–10 editables solo por su dueño, muerte con tiempo de supervivencia y personajes pasados), multi-cuaderno Local/Coop 24/7 en Firebase Spark e historial `x.x.0`.
- `spotilocal/`: Reproductor de música offline nativo Android / PWA (versión v1.8.7 activa). Servidor local Node.js (`server.js`), motor de audio HTML5/ExoPlayer, IndexedDB transaccional, copia nativa durable (`NativeBackupStore`) y persistencia exacta por canción.
- `entrena-offline/`: Aplicación de seguimiento de entrenamientos (natación por estilos, calistenia y pesas), horario semanal recurrente, Accuracy por categoría y evento, motivos de incumplimiento, transporte (`Ida`/`Vuelta`) y backup nativo Android (v2.2).
- `tabla-periodica/`: Aplicación interactiva de la tabla periódica de los elementos, con vista adaptada para paneles OLED y fondos de pantalla interactivos.
- `registro.txt`: Historial técnico unificado de las aplicaciones del monorrepo.

## 3. Estado de Compilación y Builds
- `pz-craft`: v1.6.1 verificada (`npm test`: 16/16 tests Vitest en 5 archivos, `npm run build` `tsc -b && vite build` PWA limpio, desplegada en `https://project-zomboid-7812f.web.app`).
- `spotilocal`: v1.8.7 empaquetada (`SpotiLocal_v1.8.7.apk` / `SpotiLocal.apk`, versionCode 29) y sincronizada desde `Proyectos IA varios\SpotiLocal` (`tests/spotilocal.test.mjs` + tests JUnit4 Android).
- `entrena-offline`: v2.2 verificada (`npm test`: 25/25 tests Vitest en 4 archivos, `npm run build` Vite PWA, `EntrenaOffline_v2.2.apk` / `EntrenaOffline.apk` versionCode 13 firmado v2/v3).
- `tabla-periodica`: Web app pura estática sin dependencias externas.

## 4. Tareas Prioritarias y Reglas de Versionado (`pz-craft`)
- **Regla estricta de versionado (`pz-craft`):** Incrementar siempre la centésima (`1.6.0 -> 1.6.1 -> ... -> 1.6.9`) hasta llenar el ciclo `0..9` antes de pasar a la siguiente décima (`1.7.0`). El historial en app (`src/constants/changelog.ts`) solo se actualiza en saltos `x.x.0`.
- [x] Configurar proyecto Firebase Spark (`.env.local`) y desplegar `pz-craft/` en `https://project-zomboid-7812f.web.app` para uso Coop 24/7.
- [ ] Mantener sincronización del monorrepo con GitHub `Apps`.
