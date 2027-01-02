# TTP Intelligence Hub

App web privada para el marketing de Time to Pack: varios modelos de IA (vía OpenRouter), agentes con instrucciones propias, contexto de empresa compartido, historial, prompts, comparación de modelos, exportación y control de gasto.

Detalles técnicos en [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

> **Antes de desplegar:** esta carpeta vive hoy dentro de un repositorio **público** (tu app de finanzas). No contiene claves ni datos de la empresa, pero conviene moverla a un repositorio **privado**.

## Qué necesitas

| Servicio | Para qué | Costo a revisar |
|---|---|---|
| [Node.js](https://nodejs.org) 20.9 o superior | Correr la app en tu computadora | Gratis |
| [Supabase](https://supabase.com) | Usuarios y base de datos | Plan gratuito; pausa proyectos sin uso |
| [OpenRouter](https://openrouter.ai) | Modelos de IA | Pagas por uso |
| [Vercel](https://vercel.com) | Publicar la app | El plan Hobby es para uso no comercial; para la empresa usa Pro |

Revisa los precios y condiciones vigentes de cada uno.

## 1. Supabase (una sola vez)

1. Crea un proyecto nuevo.
2. **SQL Editor** → pega todo `supabase/migrations/20270101000000_init.sql` → **Run**.
3. **Authentication** → ajustes de registro → **desactiva** "Allow new users to sign up".
4. **Authentication → Users → Add user**: tu correo y una contraseña larga, marcando el correo como confirmado.
5. En **SQL Editor**, autoriza tu cuenta (cambia el correo):

```sql
insert into public.members (user_id)
select id from auth.users where email = 'tu-correo@ejemplo.com';
```

6. En **Project Settings → API Keys** copia la URL, la llave *publishable* y la llave *secret*.

Para sumar a otra persona repite los pasos 4 y 5. Para quitarle acceso: `delete from public.members where user_id = (select id from auth.users where email = '...');`

## 2. OpenRouter

Crea una API key en **Keys** y ponle **límite de crédito a la key**. Es tu freno de emergencia, independiente de los límites de la app.

Revisa también la configuración de privacidad de tu cuenta: lo que escribas (incluido el contexto de la empresa) se envía a los proveedores de los modelos.

## 3. Correr en tu computadora

```bash
cd ttp-intelligence-hub
npm install
cp .env.example .env.local   # en Windows: copy .env.example .env.local
# abre .env.local y pega tus llaves
npm run dev
```

Abre http://localhost:3000.

## 4. Publicar en Vercel

1. Sube el código a GitHub. `.env.local` está excluido y **no debe subirse**.
2. En Vercel: **Add New → Project** → elige el repositorio.
3. **Root Directory:** `ttp-intelligence-hub` (solo si sigue dentro de otra carpeta).
4. En **Environment Variables** agrega las mismas de `.env.example` con tus valores.
5. **Deploy**. Cada vez que cambies una variable, vuelve a desplegar.

## Variables de entorno

| Variable | Secreta | Descripción |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | No | URL del proyecto |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | No | Llave pública (protegida por los permisos de la base) |
| `SUPABASE_SECRET_KEY` | **Sí** | Registro de consumo |
| `OPENROUTER_API_KEY` | **Sí** | Llamadas a los modelos |
| `MAX_DAILY_USD` / `MAX_MONTHLY_USD` | No | Topes de gasto (3 y 30 por defecto) |
| `MAX_OUTPUT_TOKENS` | No | Largo máximo de respuesta (4000) |
| `MAX_REQUESTS_PER_MINUTE` | No | Solicitudes por minuto (20) |

Nunca pongas el prefijo `NEXT_PUBLIC_` a una variable secreta.

## Cómo usarla

1. **Contexto:** describe la empresa (productos, clientes, márgenes, competidores, tono, objetivos). Sin esto los agentes dan consejos genéricos.
2. **Agentes:** ajusta instrucciones y modelo. "Automático" usa el alias vigente de OpenRouter para la familia (GPT Sol, Claude Sonnet, Grok, Gemini Pro, DeepSeek Pro); el modelo real y su precio pueden cambiar sin aviso. Fija uno si quieres estabilidad.
3. **Proyectos:** contexto adicional para una campaña o iniciativa.
4. **Chat:** elige agente y proyecto; marca **Comparar** para ver 2 a 4 modelos lado a lado (cada uno se cobra).
5. **Oficina (Jarvis):** das una orden; Jarvis elige hasta 3 agentes, trabajan en orden y te entrega un reporte. Son hasta 5 llamadas por orden (cada una se cobra y cuenta para tus límites). No ve Meta ni Google y no publica nada.
6. **Consumo:** revisa gasto por conversación. Los días y meses usan la hora de Monterrey.

## Pruebas

```bash
npm run typecheck
npm test               # lógica; las pruebas de base de datos se omiten sin variables TEST_*
npm run build
```

Con Docker puedes probar permisos y el recorrido completo contra un Supabase local:

```bash
npx supabase start
npx supabase status    # muestra URL y llaves locales
TEST_SUPABASE_URL=... TEST_SUPABASE_PUBLISHABLE_KEY=... TEST_SUPABASE_SECRET_KEY=... npm test
npm run build          # con NEXT_PUBLIC_SUPABASE_* apuntando al local
node tests/e2e/run.mjs # requiere Playwright instalado
```

El recorrido usa un OpenRouter **simulado**: no gasta dinero ni demuestra que tu key funcione.

## Problemas comunes

| Síntoma | Solución |
|---|---|
| "Tu cuenta existe pero no está autorizada" | Ejecuta el paso 1.5 |
| "Falta la variable de entorno…" | Revisa `.env.local` o las variables en Vercel |
| "La API key de OpenRouter no es válida" | Genera otra y actualiza la variable |
| "No tiene saldo suficiente" | Recarga créditos en OpenRouter |
| "El modelo … ya no está disponible" | Elige otro en el agente |
| "Alcanzaste el límite…" | Sube el tope del servidor o espera |
