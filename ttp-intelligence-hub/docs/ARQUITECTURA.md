# Arquitectura

## Flujo de un mensaje

1. `components/chat.tsx` envía `POST /api/chat`.
2. `app/api/chat/route.ts` valida origen, sesión, membresía y datos.
3. `lib/chat-service.ts` (`prepareTurn`) arma instrucciones + contexto + proyecto + historial y guarda tu mensaje.
4. Por cada modelo (`runModel`): reserva el costo máximo (`reserve_usage`), llama a OpenRouter, transmite el texto, cierra el consumo y guarda la respuesta.

La respuesta al navegador es NDJSON: una línea JSON por evento (`StreamEvent` en `lib/types.ts`).

## Componentes

| Archivo | Responsabilidad |
|---|---|
| `src/proxy.ts` | Renueva la sesión y manda al login a quien no la tiene. |
| `src/lib/auth.ts` | Exige sesión **y** membresía. Toda página, acción y API lo usa. |
| `src/lib/openrouter.ts` | Catálogo de modelos (caché de 1 h) y streaming. Único lugar que usa la API key. |
| `src/lib/chat-service.ts` | Orquesta un turno de chat o comparación. |
| `src/lib/prompt.ts` | Instrucciones de sistema e historial que ve cada modelo. |
| `src/lib/models.ts` | Elección automática por familia y cálculo de costos. |
| `src/lib/limits.ts` | Topes de gasto y de solicitudes. |
| `src/lib/sse.ts` | Lector del streaming de OpenRouter. |
| `src/lib/export.ts` | Exportación a Markdown. |
| `src/lib/seed.ts`, `agents-defaults.ts` | Agentes iniciales (se crean una sola vez). |
| `src/lib/integrations/` | Contrato y compuerta de aprobación para integraciones futuras. |
| `src/lib/supabase/` | `server.ts` respeta permisos; `admin.ts` los salta y solo registra consumo. |
| `src/app/actions.ts` | Guardar y borrar agentes, proyectos, prompts, contexto y ajustes. |
| `src/app/api/` | Chat, catálogo y exportación. |
| `src/app/(app)/` | Pantallas. |
| `src/components/` | Chat, selector de modelos, sidebar y piezas estilo shadcn/ui en `ui/`. |
| `supabase/migrations/` | Tablas, permisos (RLS), vistas y función de límites. |
| `tests/` | Lógica, permisos de base de datos y recorrido en navegador. |

## Seguridad

- Row Level Security en todas las tablas: solo miembros y solo sus propios datos.
- El consumo es de solo lectura para el usuario; lo escribe el servidor.
- La reserva de gasto es atómica, así que solicitudes simultáneas no rebasan el límite.
- Las respuestas de IA se muestran sin HTML ni imágenes.
- Los modelos no reciben herramientas: no pueden actuar fuera de la app.

## Cómo agregar una integración

1. Crea `src/lib/integrations/<nombre>.ts` con sus acciones (`IntegrationAction`), marcando `effect: "read"` o `"write"`.
2. Ejecútalas solo con `executeAction`.
3. Para escrituras: guarda la propuesta en `action_requests`, muestra una pantalla de aprobación y, al ejecutar, marca la fila como `executed` en la misma operación para que no se repita.
4. Guarda sus credenciales como variables de entorno del servidor.

Empieza por integraciones de **solo lectura**. Para tareas programadas usa Vercel Cron; para colaboración entre agentes, un servicio nuevo que llame a `runModel` en secuencia y comparta los mismos límites.

## Limitaciones conocidas (v1)

- Sin búsqueda web, archivos adjuntos ni imágenes.
- Pensada para pocos usuarios: cada quien tiene sus propios agentes y contexto.
- Las respuestas detenidas o interrumpidas tienen costo estimado.
- El historial enviado al modelo se recorta a unos 80,000 caracteres.
