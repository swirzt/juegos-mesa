# Ludoteca · Mis Juegos de Mesa

Aplicación web con backend fijo (**.NET 10 + PostgreSQL 17 + React/Vite + Docker/Nginx**) para catalogar, filtrar, compartir y gestionar tu colección personal de juegos de mesa.

Incluye los **62 juegos iniciales** importados y enriquecidos desde el Excel (con sus **62 portadas oficiales**, categorías/mood, duraciones, expansiones y descripciones), sembrados automáticamente la primera vez que arranca el servidor.

---

## Características principales

- **Catálogo público sin login**: compartí el link con tus amigos para que exploren la colección antes de una juntada.
- **Filtros combinables e instantáneos** (reflejados en la URL para compartir búsquedas):
  - Buscador por nombre, editorial, descripción, categoría o expansión (insensible a tildes).
  - Selector rápido **¿Cuántos son?** (`1` a `12`, respetando juegos sin límite máximo `N+`).
  - **Categorías / Mood** múltiples con conteo en vivo (`Party`, `Casual`, `Familiar`, `Estrategia`, `Cartas`, `Palabras`, `Trivia`, `Deducción`, `Rapidez`, `Picante +18` + cualquier categoría nueva que agregues).
  - Duración máxima, edad (apto chicos / sin +18 / solo +18), editorial, solo con expansiones, solo favoritos y ordenamiento.
- **Ruleta "¿Qué jugamos hoy?"**: sortea un juego al azar respetando los filtros activos.
- **Modo Administrador con JWT**:
  - Agregá juegos nuevos, editá fichas, gestioná expansiones, notas personales, favoritos y contador de partidas.
  - **Subida de portadas desde PC o celular** con compresión automática a WebP y guardado persistente en volumen Docker (`/uploads/covers`), o pegado de URL externa.
  - Exportación de backup completo en JSON y cambio de contraseña desde la web.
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

## Despliegue en producción (igual que `gastos`, Pull desde GHCR)

1. **Publicar release en GitHub** (dispara `.github/workflows/release.yml` → publica `juegos-mesa-api` y `juegos-mesa-web` en GHCR):
   ```bash
   git tag v0.1.0
   git push origin v0.1.0
   ```
2. **Configurar secretos una única vez en el servidor:**
   ```bash
   cd docker
   cp .env.example .env && chmod 600 .env
   # Completar POSTGRES_PASSWORD, JWT_KEY (openssl rand -base64 48) y ADMIN_PASSWORD
   ```
3. **Desplegar en el servidor** (hace backup automático de PostgreSQL + pull desde GHCR + healthcheck):
   ```bash
   cd docker
   ./deploy.sh v0.1.0
   ```

Ejemplo de configuración para el Nginx reverse proxy del host en [`docker/nginx.host.example.conf`](docker/nginx.host.example.conf) (puerto local `127.0.0.1:8086`).
