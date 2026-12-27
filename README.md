# Ludoteca · Mis Juegos de Mesa

Aplicación web con backend fijo (**.NET 10 + PostgreSQL 17 + React/Vite + Docker/Nginx**) para catalogar, filtrar, compartir y gestionar tu colección personal de juegos de mesa.

Incluye los **62 juegos iniciales** importados y enriquecidos desde el Excel (con sus **62 portadas oficiales**, categorías/mood, duraciones, expansiones y descripciones), sembrados automáticamente la primera vez que arranca el servidor.

---

## Características principales

- **Plataforma multiusuario con URLs personalizadas**:
  - La raíz `/` muestra el directorio de ludotecas + login rápido (si ya estás logueado te redirige a tu propia ludoteca; visitar la web de otro usuario nunca te redirige).
  - Cada usuario define su propia URL (ej. `mesa.wirzt.com.ar/santi`) para compartir su catálogo público sin login.
- **Registro solo por invitación**:
  - El `SuperAdmin` genera códigos de 8 letras (`XXXX-XXXX`), válidos por 7 días y de un solo uso, para compartir manualmente (código/link directo) o enviar por SMTP si está configurado.
- **Tres niveles de visibilidad por juego**:
  - **Público**: visible en tu web y copiable por otros usuarios (al importar se crea una copia independiente modificable sin alterar el original).
  - **Normal**: visible en tu web personalizada, sin opción de copia pública.
  - **Privado**: oculto para visitantes; solo visible para el dueño con el Modo Admin activo.
  - **Notas personales**: siempre ocultas para terceros y visibles solo en Modo Admin.
- **Filtros combinables e instantáneos** (reflejados en la URL para compartir búsquedas):
  - Buscador por nombre, editorial, descripción, categoría o expansión (insensible a tildes).
  - Selector rápido **¿Cuántos son?** (`1` a `12`, respetando juegos sin límite máximo `N+`).
  - **Categorías / Mood** múltiples con conteo en vivo (`Party`, `Casual`, `Familiar`, `Estrategia`, `Cartas`, `Palabras`, `Trivia`, `Deducción`, `Rapidez`, `Picante +18` + cualquier categoría nueva que agregues).
  - Duración máxima, edad (apto chicos / sin +18 / solo +18), editorial, solo con expansiones, solo favoritos y ordenamiento.
- **Ruleta "¿Qué jugamos hoy?"**: sortea un juego al azar respetando los filtros activos.
- **Modo Administrador integrado (sin volver a pedir contraseña)**:
  - Al iniciar sesión navegás tu ludoteca normalmente y activás/desactivás el **Modo Admin** en 1 click para editar fichas, gestionar expansiones, notas privadas, favoritos y contador de partidas.
  - **Subida de portadas desde PC o celular** con compresión automática a WebP y guardado persistente en volumen Docker (`/uploads/covers`), o pegado de URL externa / importación desde BoardGameGeek o Comunidad.
  - **Ajustes -> Developer**: generación y revocación de API tokens (`jm_pat_...`), overview de `/api/v1/games` y `/api/v1/games/bulk`, y prompt listo para pasarle a un agente IA.
- **Tema oscuro y claro**.

---

## Stack tecnológico

| Capa | Tecnología |
|---|---|
| **Frontend** | React 19 · TypeScript · Vite · Lucide Icons · Nginx (unprivileged) |
| **Backend** | .NET 10 (ASP.NET Core Web API) · EF Core 10 · JWT Auth · Scalar/OpenAPI |
| **Base de datos** | PostgreSQL 17 |
| **Infraestructura** | Docker Compose (puerto local `8086`) · Nginx reverse proxy · CI/CD vía GHCR |

---

## Estructura del repositorio

```text
juegos-mesa/
├── backend/       # API .NET 10, seed de 62 juegos + 62 portadas, tests xUnit y Dockerfile
├── frontend/      # App React + Vite + TypeScript, tests Vitest y Dockerfile
├── docker/        # docker-compose (dev y prod), nginx, .env.example y deploy.sh
└── .github/       # CI y release automático de imágenes a GHCR
```

---

## Cómo ejecutar localmente

### Opción 1 — Todo con Docker Compose (recomendado)

```bash
cd docker
docker compose up -d --build
# Abrir http://127.0.0.1:8086
# Login admin dev por defecto: usuario "admin" / clave "admin1234"
```

### Opción 2 — Desarrollo sin PostgreSQL (modo en memoria rápido)

```bash
# Terminal 1: Backend (.NET 10) en http://localhost:5180
cd backend
ASPNETCORE_URLS=http://localhost:5180 Database__UseInMemory=true dotnet run --project src/JuegosMesa.Api

# Terminal 2: Frontend (Vite) en http://localhost:5173
cd frontend
pnpm install
pnpm dev
```

### Tests

```bash
# Backend (.NET 10)
cd backend && dotnet test JuegosMesa.slnx --configuration Release

# Frontend (Vitest + TypeScript + Build)
cd frontend && pnpm test && pnpm run build
```

---

## Despliegue y flujo de release en producción (GHCR + actualizador automático)

### Cómo publicar una nueva versión

1. **Crear y empujar un tag semver nuevo (`vX.Y.Z`)** desde `main`:
   ```bash
   git tag v0.2.1
   git push origin v0.2.1
   ```
2. GitHub Actions ejecuta `.github/workflows/release.yml`, corre los tests y publica `ghcr.io/swirzt/juegos-mesa-api:v0.2.1` y `ghcr.io/swirzt/juegos-mesa-web:v0.2.1`.
3. **Producción toma la versión nueva sola en ~5 minutos** a través del actualizador automático del servidor (ejecutando `docker/deploy.sh <tag>` con backup previo de PostgreSQL y verificación de salud).

> **Regla importante:** **nunca re-etiquetar ni mover tags ya publicados.** Si hay que corregir algo tras un release, siempre avanzar a un nuevo tag `vX.Y.Z`.

### Contratos que usa el actualizador automático (no romper)

- **`GET /api/health`** debe seguir devolviendo JSON compacto con `"version":"vX.Y.Z"` exactamente igual al nombre del tag publicado.
- **Etiqueta OCI de imágenes**: las imágenes construidas por `.github/workflows/release.yml` deben mantener la etiqueta `org.opencontainers.image.version`.
- **`docker/deploy.sh <tag>`**: debe mantenerse en `docker/deploy.sh` aceptando el tag como primer argumento.
- **`name: juegos-mesa`**: ambos archivos `docker/docker-compose*.yml` fijan el nombre de proyecto Compose `juegos-mesa` para no colisionar con otros proyectos que también usan la carpeta `docker/` y servicios `db/api/web` (como `gastos`).

### Base de datos, migraciones y rollback

Actualmente el backend inicializa el esquema con `EnsureCreated` y ajustes aditivos idempotentes (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`), lo que mantiene seguro el **rollback automático** del actualizador a versiones anteriores.

> Si en el futuro se introducen migraciones de EF Core (especialmente cambios destructivos de esquema), hay que actualizar también la estrategia de rollback del servidor porque volver a una imagen anterior podría dejar la base incompatible.

### Instalación inicial manual en servidor

1. **Configurar secretos una única vez en el servidor:**
   ```bash
   cd docker
   cp .env.example .env && chmod 600 .env
   # Completar POSTGRES_PASSWORD, JWT_KEY (openssl rand -base64 48) y ADMIN_PASSWORD
   ```
2. **Desplegar explícitamente un tag:**
   ```bash
   cd docker
   ./deploy.sh v0.2.0
   ```

### Analytics (opcional)

Para activar Cloudflare Web Analytics, definir `CF_BEACON_TOKEN` en `docker/.env` y recrear el contenedor `web`. El script se inyecta al servir el HTML, así que el token no queda en el repo ni en las imágenes.

En producción el reverse proxy del host se publica con **Caddy** apuntando a `http://127.0.0.1:8086`. El archivo [`docker/nginx.host.example.conf`](docker/nginx.host.example.conf) se mantiene únicamente como ejemplo de referencia para Nginx.
