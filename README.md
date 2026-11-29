# Escúchame — Plataforma Editorial y Blog Padre

Aplicación web SPA (zero-build) estilo Medium desarrollada en **HTML5, CSS3 y Vanilla JS (ES Modules)** conectada a **Supabase** (`PostgreSQL`, `Auth`, `Storage` y `RLS`).

## Estructura del Proyecto

```text
escuchame-blog-padre/
├── index.html                 # Estructura SPA completa (Feed, Lector, Autor, Categoría, Configuración, Panel Admin/Creador)
├── css/
│   └── styles.css             # Diseño editorial minimalista, responsivo y accesible
├── js/
│   ├── config.example.js      # Plantilla de credenciales de Supabase (copiar a js/config.js)
│   ├── supabaseClient.js      # Inicialización del cliente Supabase
│   ├── api.js                 # Capa de datos, consultas, vistas SQL, Storage y moderación
│   └── app.js                 # Lógica de vistas, eventos, editor enriquecido y exportación CSV
├── sql/
│   ├── 01_schema.sql          # 13 tablas, restricciones únicas, trigger de perfiles y datos semilla
│   ├── 02_views_analytics.sql # Vistas SQL metricas_historias y comparativa_creadores
│   ├── 03_storage.sql         # Bucket portadas-historias y políticas de acceso
│   └── 04_rls_hardening.sql   # Endurecimiento de seguridad RLS y protección de columna admin
└── .gitignore
```

## Despliegue en Supabase + GitHub Pages

1. Crea un proyecto nuevo en [Supabase](https://supabase.com/).
2. En el **SQL Editor**, ejecuta los scripts en orden numérico:
   - `sql/01_schema.sql`
   - `sql/02_views_analytics.sql`
   - `sql/03_storage.sql`
   - `sql/04_rls_hardening.sql`
3. Duplica `js/config.example.js` como `js/config.js` y completa tu `SUPABASE_URL` y `SUPABASE_ANON_KEY`.
4. Sube el repositorio a GitHub y activa **GitHub Pages** desde la rama principal (`main` / `root`).
5. Para otorgar permisos de administración a tu cuenta, actualiza `admin = true` en tu fila de `public.usuarios` directamente desde el **Table Editor** de Supabase.
