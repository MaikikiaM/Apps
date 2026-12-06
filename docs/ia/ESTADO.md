# ESTADO DEL PROYECTO: Apps (Aplicaciones Web y Móviles)

**Última actualización:** 06/12/2026
**Responsable:** MaikikiaM / Antigravity AI

## 1. Misión y Alcance
Monorrepo de aplicaciones autónomas para Android y Web, orientadas al rendimiento local, herramientas de referencia y sincronización cooperativa en la nube.

## 2. Aplicaciones y Componentes
- `pz-craft/`: Cuaderno de recetas recursivas desde cero y sin spoilers (Project Zomboid / genérico), con categorías estilo PZ (`Building`, `Crafting`, `Blacksmithing`, etc.), constructor visual interactivo en **Mapa de Ramas** (ramificación directa sobre cada nodo, conexión entre ramas y vista de red completa), árbol recursivo con cálculo de lotes, finalidad de **Output** e **Input**, modo Local offline-first y sincronización 24/7 Coop vía Firebase (Hosting + Firestore + Auth Google, Plan Spark $0/mes).
- `spotilocal/`: Reproductor de música offline nativo Android / PWA (versión v1.8.7 activa). Servidor local Node.js (`server.js`), motor de audio HTML5/ExoPlayer, IndexedDB transaccional, copia nativa durable (`NativeBackupStore`) y persistencia exacta por canción.
- `entrena-offline/`: Aplicación de seguimiento de entrenamientos (natación por estilos, calistenia y pesas), horario semanal recurrente, Accuracy por categoría y evento, motivos de incumplimiento, transporte (`Ida`/`Vuelta`) y backup nativo Android (v2.2).
- `tabla-periodica/`: Aplicación interactiva de la tabla periódica de los elementos, con vista adaptada para paneles OLED y fondos de pantalla interactivos.
- `registro.txt`: Historial técnico unificado de las aplicaciones del monorrepo.

## 3. Estado de Compilación y Builds
- `pz-craft`: v1.5.3 verificada (`npm test`: 12/12 tests Vitest en 4 archivos `craftGraph.test.ts` + `visualGraph.test.ts` + `notebookService.test.ts` + `changelog.test.ts`, `npm run build` `tsc -b && vite build` PWA limpio, verificada E2E en navegador real sin errores, desplegada en `https://project-zomboid-7812f.web.app`).
- `spotilocal`: v1.8.7 empaquetada (`SpotiLocal_v1.8.7.apk` / `SpotiLocal.apk`, versionCode 29) y sincronizada desde `Proyectos IA varios\SpotiLocal` (`tests/spotilocal.test.mjs` + tests JUnit4 Android).
- `entrena-offline`: v2.2 verificada (`npm test`: 25/25 tests Vitest en 4 archivos, `npm run build` Vite PWA, `EntrenaOffline_v2.2.apk` / `EntrenaOffline.apk` versionCode 13 firmado v2/v3).
- `tabla-periodica`: Web app pura estática sin dependencias externas.

## 4. Tareas Prioritarias
- [x] Configurar proyecto Firebase Spark (`.env.local`) y desplegar `pz-craft/` en `https://project-zomboid-7812f.web.app` para uso Coop 24/7.
- [ ] Mantener sincronización del monorrepo con GitHub `Apps`.
