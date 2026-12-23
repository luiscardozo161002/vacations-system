## Qué cambia

<!-- Qué problema resuelve y qué se ve distinto. Una o dos frases. -->

## Por qué

<!-- Ticket, petición o decisión que lo motiva. -->

## Cómo se probó

- [ ] Pruebas automáticas nuevas o actualizadas
- [ ] Probado a mano en local o en staging (qué pantalla o endpoint)
- [ ] Lint, typecheck y pruebas en verde

## Base de datos y datos

- [ ] No toca la base de datos
- [ ] Incluye migración (es la única fuente del esquema) y es compatible con los datos que ya hay
- [ ] Requiere cargar o corregir datos en staging o producción (indicar qué comando y en qué orden)

## Interfaz

- [ ] No cambia la interfaz
- [ ] Reutiliza los componentes y estilos del design system, sin crear estilos propios
- [ ] Se añadió un componente nuevo y quedó documentado en `docs/DESIGN_SYSTEM.md`

## Despliegue y reversión

- [ ] Se puede desplegar sin pasos manuales
- [ ] Necesita variables de entorno nuevas o cambiadas (indicar cuáles)

**Cómo se revierte:**

<!-- Revertir el commit, o los pasos adicionales si hay migración o datos. -->
