---
name: desplegar
description: Disciplina de despliegue en cuatro pasos, independiente de la plataforma. Úsala cuando el usuario pida "despliega", "deploy", "sam deploy", "publica a producción", "npm publish", "sube el build" o invoque /desplegar. Identifica el mecanismo del repo, construye desde un worktree limpio del commit exacto, verifica el build antes de publicar y deja los lotes multi-repo para el final. No la uses si el cambio no se despliega o solo exploras.
version: 0.1.0
---

# Desplegar

Una forma de publicar que evita tres fallas reales: publicar lo que no era (árbol de trabajo sucio), publicar un build roto (artefactos vacíos) y publicar a pedazos (clientes antes que la API).

**Precedencia:** el CLAUDE.md del proyecto y el usuario mandan sobre esta guía. Si dicen que el usuario despliega, o que hace falta confirmar, se respeta.

## Cuándo NO usarla
Cambios que no se despliegan (docs, ramas de trabajo sin publicar), exploración, preguntas sobre cómo se despliega. Ahí solo responde.

## Paso 1. Qué se despliega y con qué
Lee, en este orden y sin volcar archivos enteros: CLAUDE.md, README, `template.yaml` / `samconfig.toml`, `amplify.yml`, `package.json` (scripts y `version`), `Dockerfile`, `fastlane/` o `ExportOptions.plist`, `build.gradle`.

| Mecanismo | Despliegue | Verificación |
|---|---|---|
| API con SAM | `sam build` y luego `sam deploy` (con el perfil de AWS que diga el proyecto) | `curl` acotado a `/health` y 2-3 rutas; Lambdas sin errores de módulo |
| SPA en Amplify | `git push` a la rama conectada | Estado del job de Amplify; abrir la ruta nueva |
| Paquete npm | `npm publish` | `npm view <paquete> version` |
| Docker / ECR | build, `docker push`, forzar nuevo despliegue del servicio | Tareas del servicio con la imagen nueva; `curl` |
| iOS / TestFlight | archive, export y subida con `altool` | Build visible en App Store Connect |
| Android / Play | `./gradlew bundleRelease` y subida a un track | `versionCode` nuevo en el track |

Reglas:
- Si el mecanismo no está en el repo, **pregunta**. No inventes comandos ni perfiles.
- Si el proyecto fija un perfil o cuenta (por ejemplo de AWS), úsalo siempre; el predeterminado puede apuntar a otra cuenta.
- Dilo en una línea antes de seguir: "Voy a desplegar X con Y, desde el commit Z".

## Paso 2. Worktree limpio
Con sesiones en paralelo, el árbol de trabajo puede traer commits ajenos o archivos a medio editar. Muchos scripts etiquetan con el sha de HEAD pero construyen lo que hay en disco; así la etiqueta miente.

1. Define el sha exacto a publicar (el ligado a la tarea o el que dio el usuario).
2. `git worktree add <ruta-temporal> <sha>`.
3. Comprueba ahí: `git status --porcelain` vacío y `git rev-parse HEAD` igual al sha.
4. Construye y despliega **desde esa ruta**, no desde la carpeta principal.
5. Si en la carpeta principal había commits o cambios que no son tuyos, dile al usuario qué lleva y qué no lleva el despliegue.
6. Al terminar: `git worktree remove <ruta-temporal>`.

## Paso 3. Build verificado antes de publicar
Nunca encadenes `build && deploy` a ciegas. Primero mira el resultado del build.

1. Antes de construir: `df -h` del disco de trabajo. Con poco espacio, libera caché y artefactos viejos antes.
2. Corre las pruebas y el build con su salida visible (nunca a `/dev/null`); para acotar usa `| tail -20`.
3. El build debe terminar con código 0 **y** el artefacto debe verse bien: `ls -la` del output, tamaño distinto de cero y razonable (por ejemplo, cada carpeta de función con su `.js`/`.mjs`, o el zip/bundle con un tamaño parecido al anterior).
4. Solo si ambas cosas pasan, publica.

Incidente de referencia: con el disco lleno, el build falló a medias y dejó bundles vacíos; un `deploy` simple los publicó. La plataforma dijo "completado" mientras las funciones fallaban con "Cannot find module": unos 8 minutos de errores 500.

## Paso 4. Lote multi-repo
Si el trabajo toca varios repos:
1. Valida **todo** en local primero: lint, pruebas y build de cada repo. Nada de desplegar por commit.
2. Espera la señal de que el lote completo está validado.
3. Despliega al final y en orden de dependencias: primero la API, después SDK, MCP o paquetes que la consumen, y al final las apps (web, móviles).
4. Si un paso falla, detente: no sigas con los repos que dependen de él.

## Después de desplegar
1. **Verifica en vivo**: `curl -s -o /dev/null -w '%{http_code}'` de la ruta nueva, `npm view <paquete> version`, versión visible en la app. Una ruta nueva puede quedar tapada por otra genérica; pruébala de verdad.
2. **Registra**: si el proyecto usa el MCP de Orquestra, `mark_deployed` por distribución, commit (sha, mensaje, url) en la tarea y entrada de changelog. Si no, en el sistema que use el proyecto.
3. **Si falla**: revierte con el mecanismo del proyecto (redeploy del sha anterior, `npm deprecate`, revertir el commit y push) y anótalo.

## Qué pedir al usuario
- Confirmación antes de tocar producción, salvo que las reglas del proyecto digan lo contrario.
- Credenciales: nunca por el chat. Que las configure él en su entorno; no las imprimas.
- Pasos que solo existen en consolas web (invitar cuentas, revisión de tienda): detente y dilo claro.

## Reglas
- Salida acotada: no vuelques logs de build completos; `tail -20` o `grep`.
- No inventes comandos, rutas ni perfiles: si falta algo, pregunta.
- Responde en el idioma del usuario.

**Señal de que funciona:** lo publicado coincide con el commit anunciado, ningún build roto llega a producción y los clientes nunca quedan por delante de su API.
