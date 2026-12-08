'use strict';
const express = require('express');
const cors = require('cors');
const path = require('path');
const api = require('./api');

const PORT = process.env.PORT || 3000;
const FRONTEND = path.join(__dirname, '..', '..', 'frontend');

const app = express();
app.use(cors());
app.use(express.json({ limit: '100kb' }));

app.use('/api', api);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

// El mismo servidor entrega el frontend: http://localhost:3000
app.use(express.static(FRONTEND));

app.listen(PORT, () => {
  console.log(`Archivo/Rentas listo en http://localhost:${PORT}`);
});
