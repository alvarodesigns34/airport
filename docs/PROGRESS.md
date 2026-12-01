# Diario de progreso

## Estado actual
- Fase 0 en curso: infraestructura, PWA mínima, CI/Pages.

## Siguiente tarea concreta
- Verificar despliegue en Pages; después núcleo de simulación (grafo de tierra, vuelos, economía) en worker.

## Sin verificar en dispositivo (iPad físico)
- Todo lo relativo a rendimiento real en A16, Safari iPadOS 26, instalación en pantalla de inicio, Wake Lock y audio en iOS.

## Diario
### 2026-12-01
- Auditoría: repo con solo README de 9 bytes; se crea desde cero.
- Entorno: sin GPU (SwiftShader). WebGPU disponible solo con flags + localhost. Ver DECISIONS.
- Docs fundacionales: CLAUDE.md, GDD, ARCHITECTURE, ART_BIBLE, PERF_BUDGET, DOD, DECISIONS.
- Infra: Vite 8 + TS 6 strict + ESLint (prohíbe TODO/FIXME) + Vitest; SW propio generado en build; manifest + iconos generados con Chromium; workflows CI y Deploy.
  - Verificado: `npm run typecheck`, `npm run lint`, `npm test` (4/4), `npm run build` → `dist/sw.js` con precaché de 6 archivos.
