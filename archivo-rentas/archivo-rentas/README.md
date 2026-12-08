# Archivo / Rentas

Sistema para controlar el archivo de expedientes de Rentas: registro, préstamos y devoluciones,
tickets, historial de movimientos, usuarios por rol y reportes en CSV.

```
archivo-rentas/
├── backend/            API REST (Node + Express + SQLite)
│   └── src/
│       ├── server.js   arranque y entrega del frontend
│       ├── api.js      rutas, reglas de negocio y permisos
│       ├── db.js       esquema SQLite
│       └── seed.js     datos de ejemplo
├── frontend/           interfaz web (HTML + CSS + JS, sin build)
│   ├── index.html
│   ├── css/styles.css
│   └── js/ (config.js, api.js, app.js)
└── .vscode/            tareas y depuración
```

## Requisitos
- **Node.js 22.13 o superior** (usa el SQLite que ya trae Node: no hay que compilar nada).

## Puesta en marcha
Abre la carpeta en VS Code y, en la terminal (`Ctrl+Ñ` / `Ctrl+\``):

```bash
npm run setup     # instala Express y CORS (solo la primera vez)
npm run seed      # opcional: carga datos de ejemplo
npm run dev       # inicia el sistema con recarga automática
```

Abre **http://localhost:3000**. El mismo servidor entrega el frontend y la API.
Cambia el puerto con la variable `PORT` (`PORT=4000 npm run dev`).

En VS Code también puedes usar `Ctrl+Shift+B` (inicia el sistema) o `F5` (depurar el backend).

La base de datos queda en `backend/data/rentas.db`. Para empezar de cero, borra ese archivo.
Los datos de ejemplo se eliminan desde el aviso amarillo del sistema (rol Jefatura)
o con `npm run seed:reset` para reponerlos.

## Roles
| Rol | Puede |
|---|---|
| **Archivo** | Registrar, editar, prestar y recibir expedientes; atender tickets |
| **Atención** | Consultar el archivo y crear tickets |
| **Jefatura** | Todo lo anterior, administrar usuarios y descargar reportes |

No hay contraseñas: el usuario elegido arriba a la derecha identifica quién hace cada movimiento.
El servidor valida el rol en cada operación. Mientras no exista ningún usuario, el sistema
funciona como «Sin identificar» con permisos de Jefatura para que puedas crear el primero.

> Si luego necesitas acceso real, el punto de entrada es el middleware de `backend/src/api.js`
> (hoy lee el header `X-Usuario-Id`): ahí se cambia por login con contraseña o sesión/JWT.

## API
Todas bajo `/api`. Envían `X-Usuario-Id` con el usuario activo.

| Método y ruta | Descripción | Rol |
|---|---|---|
| `GET /snapshot` | Expedientes, tickets, historial y usuarios | cualquiera |
| `POST /expedientes` · `PUT /expedientes/:id` | Crear / editar | Archivo, Jefatura |
| `POST /expedientes/:id/prestar` · `/devolver` | Préstamo y recepción | Archivo, Jefatura |
| `POST /tickets` | Crear ticket | cualquier usuario activo |
| `POST /tickets/:id/accion` | `tomar`, `entregar`, `devolver`, `cerrar` | Archivo, Jefatura |
| `POST /usuarios` · `PATCH /usuarios/:id` | Agregar / activar-desactivar | Jefatura |
| `GET /export/{expedientes,tickets,historial}` | Reporte CSV | Jefatura |
| `DELETE /ejemplos` | Borra los datos de ejemplo | Jefatura |

## Reglas del sistema
- Un expediente prestado no se puede prestar de nuevo hasta recibirlo.
- Préstamos con más de **7 días** y tickets abiertos hace más de **3 días** se marcan como atrasados
  (constantes `DIAS_PREST` y `DIAS_TIX` en `frontend/js/app.js`).
- Cada préstamo, devolución, edición y ticket queda en el historial con fecha y usuario.
- La pantalla se actualiza sola cada 5 segundos con los cambios de otros usuarios.
