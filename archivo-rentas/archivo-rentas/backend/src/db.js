'use strict';
/**
 * Base de datos SQLite (módulo integrado de Node: node:sqlite, requiere Node 22.13+).
 * El archivo se guarda en backend/data/rentas.db (o en DB_DIR si se define).
 */
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');

const dir = process.env.DB_DIR
  ? path.resolve(process.env.DB_DIR)
  : path.join(__dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });

const db = new DatabaseSync(path.join(dir, 'rentas.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('archivo','atencion','jefatura')),
  activo INTEGER NOT NULL DEFAULT 1,
  creado TEXT NOT NULL,
  ejemplo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS expedientes (
  id TEXT PRIMARY KEY,
  nroExp TEXT NOT NULL UNIQUE,
  contribuyente TEXT NOT NULL,
  codigo TEXT NOT NULL DEFAULT '',
  tributo TEXT NOT NULL,
  periodo TEXT NOT NULL DEFAULT '',
  folios INTEGER NOT NULL DEFAULT 0,
  ubicacion TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'archivo' CHECK (estado IN ('archivo','prestado')),
  prestadoA TEXT NOT NULL DEFAULT '',
  prestadoDesde TEXT NOT NULL DEFAULT '',
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL DEFAULT '',
  ejemplo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL,
  expId TEXT NOT NULL REFERENCES expedientes(id) ON DELETE CASCADE,
  expRef TEXT NOT NULL DEFAULT '',
  solicitante TEXT NOT NULL DEFAULT '',
  prioridad TEXT NOT NULL DEFAULT 'normal',
  detalle TEXT NOT NULL DEFAULT '',
  estado TEXT NOT NULL DEFAULT 'abierto' CHECK (estado IN ('abierto','en_proceso','cerrado')),
  creado TEXT NOT NULL,
  actualizado TEXT NOT NULL DEFAULT '',
  cerradoEn TEXT NOT NULL DEFAULT '',
  atendidoPor TEXT NOT NULL DEFAULT '',
  creadoPor TEXT NOT NULL DEFAULT '',
  ejemplo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS historial (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,
  accion TEXT NOT NULL,
  expId TEXT NOT NULL DEFAULT '',
  expRef TEXT NOT NULL DEFAULT '',
  usuario TEXT NOT NULL DEFAULT '',
  usuarioId TEXT NOT NULL DEFAULT '',
  detalle TEXT NOT NULL DEFAULT '',
  ejemplo INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_exp_estado ON expedientes(estado);
CREATE INDEX IF NOT EXISTS idx_tix_estado ON tickets(estado);
CREATE INDEX IF NOT EXISTS idx_hist_fecha ON historial(fecha);
CREATE INDEX IF NOT EXISTS idx_hist_exp ON historial(expId);
`);

/** Ejecuta fn dentro de una transacción (todo o nada). */
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

/** Convierte 0/1 de SQLite a booleanos y objetos planos para el JSON. */
function clean(r) {
  if (!r) return r;
  const o = { ...r };
  if ('ejemplo' in o) o.ejemplo = !!o.ejemplo;
  if ('activo' in o) o.activo = !!o.activo;
  return o;
}

module.exports = { db, tx, clean };
