// Dirección de la API. Con "npm run dev" el backend sirve el frontend, así que queda vacía (mismo origen).
// Si abres el frontend con Live Server (puerto 5500) apunta al backend en el puerto 3000.
window.API_BASE = (location.port === '5500' || location.port === '5501') ? 'http://localhost:3000' : '';
